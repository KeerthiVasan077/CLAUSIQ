"""Page-by-page PDF text and layout extraction powered by PyMuPDF (fitz) with 300 DPI OCR fallback."""

from __future__ import annotations

import logging
from functools import lru_cache

try:
    import pymupdf as fitz
except ImportError:  # pragma: no cover - fallback for older PyMuPDF releases
    import fitz

from .schemas import BoundingBox, ParsedDocument, ParsedPage, TextBlock, TextLine

logger = logging.getLogger(__name__)

OCR_DPI = 300
PDF_POINTS_PER_INCH = 72.0
DEFAULT_OCR_MIN_CHARS = 40
PDF_MAGIC_HEADER = b"%PDF-"
IMAGE_FILETYPES: dict[str, str] = {
    ".jpg": "jpeg",
    ".jpeg": "jpeg",
    ".png": "png",
    ".webp": "webp",
}


class PDFParseError(ValueError):
    """Raised when a file cannot be parsed as a valid PDF."""


def _round_bbox(raw_bbox: tuple[float, float, float, float]) -> BoundingBox:
    return BoundingBox(
        x0=round(float(raw_bbox[0]), 2),
        y0=round(float(raw_bbox[1]), 2),
        x1=round(float(raw_bbox[2]), 2),
        y1=round(float(raw_bbox[3]), 2),
    )


def validate_pdf_magic_bytes(pdf_bytes: bytes) -> None:
    """Reject empty or spoofed files that do not start with the %PDF- magic header."""
    if not pdf_bytes:
        raise PDFParseError("The uploaded PDF file is empty.")
    if not pdf_bytes[:1024].lstrip().startswith(PDF_MAGIC_HEADER):
        raise PDFParseError(
            "Invalid PDF header: file does not start with the '%PDF-' signature."
        )


@lru_cache(maxsize=1)
def _get_rapid_ocr():
    """Lazy-initialize RapidOCR once per process."""
    try:
        from rapidocr_onnxruntime import RapidOCR

        return RapidOCR()
    except Exception as exc:  # pragma: no cover - environment dependent
        logger.warning("RapidOCR unavailable: %s", exc)
        return None


def _run_ocr_on_page(page: fitz.Page, block_offset: int = 0) -> tuple[str, list[TextBlock]]:
    """Render a low-text/scanned PDF page to 300 DPI in memory and extract text + word bboxes."""
    pixmap = page.get_pixmap(dpi=OCR_DPI, alpha=False)
    png_bytes = pixmap.tobytes("png")
    scale_to_pts = PDF_POINTS_PER_INCH / float(OCR_DPI)

    lines: list[TextLine] = []
    line_texts: list[str] = []

    # Primary OCR engine: RapidOCR (ONNX Runtime, fast CPU, zero external binaries)
    engine = _get_rapid_ocr()
    if engine is not None:
        result, _ = engine(png_bytes)
        if result:
            for item in result:
                # RapidOCR item: [quad_points, text, confidence]
                quad, text, *_ = item
                cleaned = str(text).strip()
                if not cleaned:
                    continue
                xs = [float(pt[0]) for pt in quad]
                ys = [float(pt[1]) for pt in quad]
                bbox = _round_bbox(
                    (
                        min(xs) * scale_to_pts,
                        min(ys) * scale_to_pts,
                        max(xs) * scale_to_pts,
                        max(ys) * scale_to_pts,
                    )
                )
                lines.append(TextLine(text=cleaned, bbox=bbox))
                line_texts.append(cleaned)
    else:
        # Optional fallback: Tesseract if pytesseract + Pillow are installed
        try:
            import io
            from PIL import Image
            import pytesseract

            img = Image.open(io.BytesIO(png_bytes))
            data = pytesseract.image_to_data(img, output_type=pytesseract.Output.DICT)
            n = len(data.get("text", []))
            for i in range(n):
                word = str(data["text"][i]).strip()
                if not word:
                    continue
                x = float(data["left"][i])
                y = float(data["top"][i])
                w = float(data["width"][i])
                h = float(data["height"][i])
                bbox = _round_bbox(
                    (
                        x * scale_to_pts,
                        y * scale_to_pts,
                        (x + w) * scale_to_pts,
                        (y + h) * scale_to_pts,
                    )
                )
                lines.append(TextLine(text=word, bbox=bbox))
                line_texts.append(word)
        except Exception as exc:  # pragma: no cover
            logger.warning("Tesseract OCR fallback unavailable: %s", exc)
            return "", []

    if not lines:
        return "", []

    full_text = "\n".join(line_texts)
    min_x = min(ln.bbox.x0 for ln in lines)
    min_y = min(ln.bbox.y0 for ln in lines)
    max_x = max(ln.bbox.x1 for ln in lines)
    max_y = max(ln.bbox.y1 for ln in lines)

    block = TextBlock(
        block_number=block_offset,
        bbox=_round_bbox((min_x, min_y, max_x, max_y)),
        text=full_text,
        lines=lines,
    )
    return full_text, [block]


def parse_pdf_bytes(
    pdf_bytes: bytes,
    filename: str,
    *,
    enable_ocr: bool = True,
    ocr_min_chars: int = DEFAULT_OCR_MIN_CHARS,
) -> ParsedDocument:
    """Extract text page-by-page strictly in memory, preserving coordinates and running OCR on scanned pages."""
    validate_pdf_magic_bytes(pdf_bytes)

    try:
        doc = fitz.open(stream=pdf_bytes, filetype="pdf")
    except Exception as exc:
        raise PDFParseError(f"Could not open PDF file '{filename}': {exc}") from exc

    try:
        if doc.is_encrypted:
            raise PDFParseError(
                "This PDF is password-protected. Please upload an unlocked copy."
            )

        if doc.page_count == 0:
            raise PDFParseError("This PDF contains zero pages.")

        pages: list[ParsedPage] = []
        total_chars = 0

        for idx in range(doc.page_count):
            page = doc.load_page(idx)
            page_dict = page.get_text("dict", sort=True)
            blocks: list[TextBlock] = []
            page_text_parts: list[str] = []

            for raw_block in page_dict.get("blocks", []):
                # type 0 == text block; skip image/vector blocks
                if raw_block.get("type") != 0:
                    continue

                lines: list[TextLine] = []
                block_line_texts: list[str] = []

                for raw_line in raw_block.get("lines", []):
                    spans = raw_line.get("spans", [])
                    line_text = "".join(span.get("text", "") for span in spans).strip()
                    if not line_text:
                        continue
                    lines.append(
                        TextLine(
                            text=line_text,
                            bbox=_round_bbox(raw_line["bbox"]),
                        )
                    )
                    block_line_texts.append(line_text)

                if not lines:
                    continue

                block_text = "\n".join(block_line_texts)
                blocks.append(
                    TextBlock(
                        block_number=int(raw_block.get("number", len(blocks))),
                        bbox=_round_bbox(raw_block["bbox"]),
                        text=block_text,
                        lines=lines,
                    )
                )
                page_text_parts.append(block_text)

            page_text = "\n\n".join(page_text_parts)
            ocr_used = False

            # Scanned PDF OCR fallback: fewer than 40 selectable characters triggers 300 DPI OCR
            if enable_ocr and len(page_text.strip()) < ocr_min_chars:
                ocr_text, ocr_blocks = _run_ocr_on_page(page, block_offset=len(blocks))
                if len(ocr_text.strip()) > len(page_text.strip()):
                    page_text = ocr_text
                    blocks = ocr_blocks
                    ocr_used = True

            total_chars += len(page_text)
            rect = page.rect
            pages.append(
                ParsedPage(
                    page_number=idx + 1,
                    width=round(float(rect.width), 2),
                    height=round(float(rect.height), 2),
                    text=page_text,
                    blocks=blocks,
                    ocr_used=ocr_used,
                )
            )

        return ParsedDocument(
            filename=filename,
            page_count=doc.page_count,
            total_characters=total_chars,
            pages=pages,
        )
    finally:
        doc.close()


def is_supported_image_upload(filename: str, content_type: str | None = None) -> bool:
    """Return True if the uploaded filename or MIME type is a supported raster image."""
    lower = (filename or "").lower()
    if any(lower.endswith(ext) for ext in IMAGE_FILETYPES):
        return True
    return (content_type or "").lower() in {
        "image/jpeg",
        "image/jpg",
        "image/png",
        "image/webp",
    }


def _infer_image_filetype(filename: str, content_type: str | None = None) -> str:
    lower = (filename or "").lower()
    for ext, ftype in IMAGE_FILETYPES.items():
        if lower.endswith(ext):
            return ftype
    ct = (content_type or "").lower()
    if "png" in ct:
        return "png"
    if "webp" in ct:
        return "webp"
    return "jpeg"


def parse_image_bytes(
    image_bytes: bytes,
    filename: str,
    *,
    content_type: str | None = None,
) -> ParsedDocument:
    """Convert an uploaded JPG/PNG/WEBP image into a 1-page in-memory PDF and extract text via OCR."""
    if not image_bytes:
        raise PDFParseError("The uploaded image file is empty.")

    filetype = _infer_image_filetype(filename, content_type)
    try:
        img_doc = fitz.open(stream=image_bytes, filetype=filetype)
    except Exception as exc:
        raise PDFParseError(f"Could not open image file '{filename}': {exc}") from exc

    try:
        pdf_bytes = img_doc.convert_to_pdf()
    except Exception as exc:
        raise PDFParseError(f"Could not prepare image '{filename}' for OCR: {exc}") from exc
    finally:
        img_doc.close()

    return parse_pdf_bytes(
        pdf_bytes,
        filename=filename,
        enable_ocr=True,
        ocr_min_chars=10_000,
    )


def format_pages_for_llm(
    pages: list[ParsedPage],
    total_page_count: int,
    max_chars: int = 120_000,
) -> str:
    """Format a subset or full list of parsed pages with explicit page markers."""
    sections: list[str] = []
    running = 0

    for page in pages:
        header = f"=== PAGE {page.page_number} OF {total_page_count} ==="
        body = page.text.strip() or "[No extractable text on this page]"
        section = f"{header}\n{body}"
        if running + len(section) > max_chars:
            remaining = max(0, max_chars - running)
            if remaining > len(header) + 20:
                sections.append(section[:remaining] + "\n...[truncated due to length limit]")
            break
        sections.append(section)
        running += len(section)

    return "\n\n".join(sections)


def format_document_for_llm(document: ParsedDocument, max_chars: int = 120_000) -> str:
    """Format all parsed pages with explicit page markers for grounded quote extraction."""
    return format_pages_for_llm(document.pages, document.page_count, max_chars=max_chars)
