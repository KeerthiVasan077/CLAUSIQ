"""FastAPI entrypoint for NoticePlain (Phases 1–4)."""

from __future__ import annotations

import json
import time

from fastapi import FastAPI, File, HTTPException, Query, Request, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from slowapi import Limiter, _rate_limit_exceeded_handler
from slowapi.errors import RateLimitExceeded
from slowapi.util import get_remote_address

from .config import FIXTURES_DIR, get_settings
from .llm_client import (
    LANGUAGE_NAMES,
    LLMConfigurationError,
    LLMExtractionError,
    extract_notice_insights,
    translate_notice_sections,
)
from .pdf_parser import (
    PDFParseError,
    is_supported_image_upload,
    parse_image_bytes,
    parse_pdf_bytes,
    validate_pdf_magic_bytes,
)
from .schemas import (
    AnalysisResponse,
    NoticeExtraction,
    ParsedDocument,
    ParsedPage,
    RedactedExtractRequest,
    TranslateRequest,
    TranslateResponse,
)

settings = get_settings()

limiter = Limiter(key_func=get_remote_address)

app = FastAPI(
    title="NoticePlain API",
    description=(
        "Local-first PDF parsing (with 300 DPI OCR fallback), long-document chunking, "
        "strict JSON extraction, and clause-aware local language output."
    ),
    version="0.4.0",
)

app.state.limiter = limiter
app.add_exception_handler(RateLimitExceeded, _rate_limit_exceeded_handler)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/api/health")
async def health() -> dict[str, object]:
    cfg = get_settings()
    sample_pdf_exists = (FIXTURES_DIR / "sample_notice.pdf").is_file()
    return {
        "status": "ok",
        "llm_provider": cfg.llm_provider,
        "llm_model": cfg.active_model,
        "cloud_key_configured": cfg.is_cloud_configured,
        "ollama_base_url": cfg.ollama_base_url if cfg.llm_provider == "ollama" else None,
        "sample_fixture_available": sample_pdf_exists,
        "max_upload_mb": cfg.max_upload_mb,
        "rate_limit_extractions": cfg.rate_limit_extractions,
    }


@app.post("/api/extract", response_model=AnalysisResponse)
@limiter.limit(settings.rate_limit_extractions)
async def extract_uploaded_pdf(
    request: Request,
    file: UploadFile = File(...),
) -> AnalysisResponse:
    """Parse an uploaded PDF or image strictly in memory (zero disk persistence) with OCR fallback and chunking."""
    cfg = get_settings()
    filename = file.filename or "uploaded.pdf"
    is_pdf = filename.lower().endswith(".pdf") or file.content_type == "application/pdf"
    is_image = is_supported_image_upload(filename, file.content_type)
    if not is_pdf and not is_image and file.content_type != "application/octet-stream":
        raise HTTPException(
            status_code=400,
            detail="Only PDF and JPG/PNG/WEBP image files are supported.",
        )

    pdf_bytes = b""
    try:
        pdf_bytes = await file.read()
        max_bytes = cfg.max_upload_mb * 1024 * 1024
        if len(pdf_bytes) > max_bytes:
            raise HTTPException(
                status_code=413,
                detail=f"File exceeds the {cfg.max_upload_mb} MB upload limit.",
            )

        started = time.perf_counter()
        if is_image:
            try:
                parsed_doc = parse_image_bytes(
                    pdf_bytes,
                    filename=filename,
                    content_type=file.content_type,
                )
            except PDFParseError as exc:
                raise HTTPException(status_code=422, detail=str(exc)) from exc
        else:
            # Strict %PDF- magic-byte validation before PyMuPDF opens the stream
            try:
                validate_pdf_magic_bytes(pdf_bytes)
            except PDFParseError as exc:
                raise HTTPException(status_code=422, detail=str(exc)) from exc

            try:
                parsed_doc = parse_pdf_bytes(
                    pdf_bytes,
                    filename=filename,
                    enable_ocr=True,
                    ocr_min_chars=cfg.ocr_min_chars_threshold,
                )
            except PDFParseError as exc:
                raise HTTPException(status_code=422, detail=str(exc)) from exc

        try:
            extraction, chunk_count = await extract_notice_insights(
                parsed_doc, settings=cfg
            )
        except LLMConfigurationError as exc:
            raise HTTPException(status_code=503, detail=str(exc)) from exc
        except LLMExtractionError as exc:
            raise HTTPException(status_code=502, detail=str(exc)) from exc

        elapsed_ms = int((time.perf_counter() - started) * 1000)
        ocr_pages = sum(1 for p in parsed_doc.pages if p.ocr_used)
        return AnalysisResponse(
            document=parsed_doc,
            extraction=extraction,
            meta={
                "source": "live_llm",
                "provider": cfg.llm_provider,
                "model": cfg.active_model,
                "duration_ms": elapsed_ms,
                "used_fallback_fixture": False,
                "ocr_pages_count": ocr_pages,
                "chunk_count": chunk_count,
            },
        )
    finally:
        # Release uploaded bytes explicitly — never persisted to disk
        await file.close()
        pdf_bytes = b""


@app.get("/api/sample/pdf")
async def get_sample_pdf() -> FileResponse:
    """Serve the realistic mock government notice PDF from /fixtures."""
    sample_path = FIXTURES_DIR / "sample_notice.pdf"
    if not sample_path.is_file():
        raise HTTPException(
            status_code=404,
            detail="Sample fixture PDF not found. Run fixtures/generate_sample_pdf.py to create it.",
        )
    return FileResponse(
        path=str(sample_path),
        media_type="application/pdf",
        filename="sample_notice.pdf",
    )


@app.post("/api/sample", response_model=AnalysisResponse)
async def analyze_sample_notice(
    use_live_llm: bool = Query(
        default=False,
        description="When true, send the sample PDF text through the live configured LLM instead of using the verified fixture JSON.",
    ),
) -> AnalysisResponse:
    """Parse /fixtures/sample_notice.pdf with PyMuPDF and return verified structured JSON."""
    sample_path = FIXTURES_DIR / "sample_notice.pdf"
    fixture_json_path = FIXTURES_DIR / "sample_extraction.json"
    if not sample_path.is_file():
        raise HTTPException(
            status_code=404,
            detail="Sample fixture PDF not found in /fixtures/sample_notice.pdf.",
        )

    cfg = get_settings()
    started = time.perf_counter()
    pdf_bytes = sample_path.read_bytes()
    parsed_doc = parse_pdf_bytes(
        pdf_bytes,
        filename="sample_notice.pdf",
        enable_ocr=True,
        ocr_min_chars=cfg.ocr_min_chars_threshold,
    )
    ocr_pages = sum(1 for p in parsed_doc.pages if p.ocr_used)

    if use_live_llm:
        try:
            extraction, chunk_count = await extract_notice_insights(
                parsed_doc, settings=cfg
            )
        except LLMConfigurationError as exc:
            raise HTTPException(status_code=503, detail=str(exc)) from exc
        except LLMExtractionError as exc:
            raise HTTPException(status_code=502, detail=str(exc)) from exc
        elapsed_ms = int((time.perf_counter() - started) * 1000)
        return AnalysisResponse(
            document=parsed_doc,
            extraction=extraction,
            meta={
                "source": "live_llm",
                "provider": cfg.llm_provider,
                "model": cfg.active_model,
                "duration_ms": elapsed_ms,
                "used_fallback_fixture": False,
                "ocr_pages_count": ocr_pages,
                "chunk_count": chunk_count,
            },
        )

    if not fixture_json_path.is_file():
        raise HTTPException(
            status_code=404,
            detail="Sample extraction JSON fixture not found in /fixtures/sample_extraction.json.",
        )

    raw_fixture = json.loads(fixture_json_path.read_text(encoding="utf-8"))
    extraction = NoticeExtraction.model_validate(raw_fixture)
    elapsed_ms = int((time.perf_counter() - started) * 1000)
    return AnalysisResponse(
        document=parsed_doc,
        extraction=extraction,
        meta={
            "source": "sample_fixture",
            "provider": "fixture",
            "model": "verified-sample-v1",
            "duration_ms": elapsed_ms,
            "used_fallback_fixture": True,
            "ocr_pages_count": ocr_pages,
            "chunk_count": 1,
        },
    )


@app.post("/api/extract-redacted", response_model=AnalysisResponse)
@limiter.limit(settings.rate_limit_extractions)
async def extract_redacted_text(
    request: Request,
    payload: RedactedExtractRequest,
) -> AnalysisResponse:
    """Extract strict structured JSON from client-side PII-redacted text (rate-limited)."""
    cfg = get_settings()
    started = time.perf_counter()

    pages = [
        ParsedPage(
            page_number=p.page_number,
            width=p.width,
            height=p.height,
            text=p.text,
            blocks=[],
            ocr_used=False,
        )
        for p in sorted(payload.pages, key=lambda item: item.page_number)
    ]
    total_chars = sum(len(p.text) for p in pages)
    parsed_doc = ParsedDocument(
        filename=payload.filename,
        page_count=len(pages),
        total_characters=total_chars,
        pages=pages,
    )

    try:
        extraction, chunk_count = await extract_notice_insights(
            parsed_doc, settings=cfg
        )
    except LLMConfigurationError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc
    except LLMExtractionError as exc:
        raise HTTPException(status_code=502, detail=str(exc)) from exc

    elapsed_ms = int((time.perf_counter() - started) * 1000)
    return AnalysisResponse(
        document=parsed_doc,
        extraction=extraction,
        meta={
            "source": "live_llm_redacted",
            "provider": cfg.llm_provider,
            "model": cfg.active_model,
            "duration_ms": elapsed_ms,
            "used_fallback_fixture": False,
            "ocr_pages_count": 0,
            "chunk_count": chunk_count,
        },
    )


@app.post("/api/translate", response_model=TranslateResponse)
async def translate_notice(payload: TranslateRequest) -> TranslateResponse:
    """Translate summary, watchouts, and checklist while preserving official terms in brackets."""
    lang = payload.target_language
    lang_name = LANGUAGE_NAMES.get(lang, lang)

    if lang == "en":
        return TranslateResponse(
            target_language="en",
            language_name=lang_name,
            summary=payload.summary,
            watchouts=payload.watchouts,
            action_checklist=payload.action_checklist,
            source="original",
        )

    if payload.use_sample_fixture:
        translations_path = FIXTURES_DIR / "sample_translations.json"
        if translations_path.is_file():
            all_translations = json.loads(translations_path.read_text(encoding="utf-8"))
            entry = all_translations.get(lang)
            if entry:
                return TranslateResponse(
                    target_language=lang,
                    language_name=lang_name,
                    summary=entry["summary"],
                    watchouts=entry["watchouts"],
                    action_checklist=entry["action_checklist"],
                    source="sample_fixture",
                )

    cfg = get_settings()
    try:
        translated = await translate_notice_sections(
            target_language=lang,
            summary=payload.summary,
            watchouts=payload.watchouts,
            action_checklist=payload.action_checklist,
            settings=cfg,
        )
    except LLMConfigurationError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc
    except LLMExtractionError as exc:
        raise HTTPException(status_code=502, detail=str(exc)) from exc

    return TranslateResponse(
        target_language=lang,
        language_name=lang_name,
        summary=translated["summary"],
        watchouts=translated["watchouts"],
        action_checklist=translated["action_checklist"],
        source="live_llm",
    )
