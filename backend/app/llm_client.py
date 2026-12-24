"""Configurable LLM client supporting OpenAI-compatible APIs, native Gemini, and local Ollama."""

from __future__ import annotations

import json
import re
from typing import Any

import httpx
from pydantic import ValidationError

from .config import Settings
from .pdf_parser import format_document_for_llm, format_pages_for_llm
from .schemas import (
    DeadlineItem,
    EligibilityRuleItem,
    NoticeExtraction,
    ParsedDocument,
    ParsedPage,
    RequiredDocumentItem,
    WatchoutItem,
)

CHUNK_THRESHOLD_PAGES = 6
CHUNK_SIZE_PAGES = 5
CHUNK_OVERLAP_PAGES = 1


class LLMConfigurationError(RuntimeError):
    """Raised when the configured LLM provider is missing required credentials or settings."""


class LLMExtractionError(RuntimeError):
    """Raised when the LLM call fails or returns invalid structured JSON."""


SYSTEM_PROMPT = """You are CLAUSIQ, a thorough, precise plain-language analyst for government, legal, tax, regulatory notices, AND financial receipts, invoices, bills, and transaction records.

Your job is to read ALL provided page-tagged text and return ONLY a valid JSON object matching this exact schema (no markdown, no commentary, no extra keys):

{
  "summary": "2-4 clear plain-language sentences explaining what this document is, who/which merchant or agency issued it, key amounts or decisions, and the main thing the reader needs to do.",
  "deadlines": [
    {
      "date": "Exact date, timestamp, or timeframe (e.g., March 15, 2027, Within 30 days, or Transaction date)",
      "action": "Plain-language action, payment, return window, or milestone tied to this date",
      "consequence_if_missed": "What happens if this deadline is missed, or record-keeping/dispute impact stated plainly",
      "page_number": 1,
      "exact_quote": "Verbatim short quote copied from the cited page supporting this item"
    }
  ],
  "required_documents": [
    {
      "doc_name": "Document, form, receipt, invoice, or reference/transaction ID needed",
      "notes": "Plain-language details including exact reference numbers, amounts, account/order IDs, or where to submit/keep it",
      "page_number": 1,
      "exact_quote": "Verbatim short quote copied from the cited page"
    }
  ],
  "eligibility_or_rules": [
    {
      "rule": "Plain-language statement of each key rule, threshold, charge/tax breakdown, payment method, or line-item condition",
      "status_check_question": "Direct yes/no or factual verification question the reader can check against their records",
      "page_number": 1,
      "exact_quote": "Verbatim short quote copied from the cited page"
    }
  ],
  "watchouts": [
    {
      "warning": "Important pitfall, penalty, fee, tax/surcharge, non-refundable clause, discrepancy, or dispute caveat",
      "page_number": 1,
      "exact_quote": "Verbatim short quote copied from the cited page"
    }
  ],
  "action_checklist": [
    "Step 1 in plain language, ordered chronologically from first to last",
    "Step 2 ..."
  ]
}

Rules:
- Be thorough and extract ALL concrete details present in the document (amounts, taxes, fees, dates, reference/transaction IDs, merchant/agency names, payment status, return/dispute terms, and itemized rules). Never collapse a detailed receipt, invoice, or notice into only 1-2 generic points.
- Every page_number MUST be an integer matching the "=== PAGE N OF M ===" header where exact_quote appears.
- Every exact_quote MUST be copied verbatim from the document text on that page.
- Never invent dates, dollar amounts, penalties, or rules not present in the document.
- If a category truly has no items in the document, return an empty array [].
- Keep tone calm, objective, and easy for a non-lawyer to act on.
- Output ONLY raw JSON. Do NOT wrap in code fences.
"""


def _strip_code_fences(raw: str) -> str:
    text = raw.strip()
    match = re.match(r"^```(?:json)?\s*\n?(.*?)\n?```$", text, flags=re.DOTALL | re.IGNORECASE)
    if match:
        return match.group(1).strip()
    # Fallback: extract outermost JSON object if leading/trailing prose slipped in
    start = text.find("{")
    end = text.rfind("}")
    if start != -1 and end != -1 and end > start:
        return text[start : end + 1]
    return text


def _validate_extraction(raw_text: str, page_count: int) -> NoticeExtraction:
    cleaned = _strip_code_fences(raw_text)
    try:
        data: Any = json.loads(cleaned)
    except json.JSONDecodeError as exc:
        raise LLMExtractionError(
            f"LLM returned invalid JSON: {exc.msg} at line {exc.lineno}."
        ) from exc

    try:
        extraction = NoticeExtraction.model_validate(data)
    except ValidationError as exc:
        raise LLMExtractionError(
            f"LLM JSON did not match the strict NoticePlain schema: {exc}"
        ) from exc

    # Verify page numbers are within document bounds
    out_of_bounds: list[str] = []
    for section_name, items in [
        ("deadlines", extraction.deadlines),
        ("required_documents", extraction.required_documents),
        ("eligibility_or_rules", extraction.eligibility_or_rules),
        ("watchouts", extraction.watchouts),
    ]:
        for idx, item in enumerate(items):
            if item.page_number < 1 or item.page_number > page_count:
                out_of_bounds.append(
                    f"{section_name}[{idx}].page_number={item.page_number} (valid: 1..{page_count})"
                )

    if out_of_bounds:
        raise LLMExtractionError(
            "LLM cited out-of-range page numbers: " + ", ".join(out_of_bounds)
        )

    return extraction


async def _call_openai_compatible(
    user_prompt: str, settings: Settings
) -> str:
    if not settings.openai_api_key:
        raise LLMConfigurationError(
            "LLM_PROVIDER is set to 'openai', but OPENAI_API_KEY is missing. "
            "Set OPENAI_API_KEY in backend/.env (or switch LLM_PROVIDER=ollama)."
        )

    url = f"{settings.openai_base_url}/chat/completions"
    headers = {
        "Authorization": f"Bearer {settings.openai_api_key}",
        "Content-Type": "application/json",
    }
    payload = {
        "model": settings.openai_model,
        "temperature": 0.1,
        "response_format": {"type": "json_object"},
        "messages": [
            {"role": "system", "content": SYSTEM_PROMPT},
            {"role": "user", "content": user_prompt},
        ],
    }

    async with httpx.AsyncClient(timeout=settings.llm_timeout_seconds) as client:
        try:
            resp = await client.post(url, headers=headers, json=payload)
        except httpx.RequestError as exc:
            raise LLMExtractionError(
                f"Could not reach OpenAI-compatible endpoint ({url}): {exc}"
            ) from exc

    if resp.status_code >= 400:
        raise LLMExtractionError(
            f"OpenAI-compatible API returned HTTP {resp.status_code}: {resp.text[:500]}"
        )

    try:
        body = resp.json()
        return str(body["choices"][0]["message"]["content"])
    except (KeyError, IndexError, ValueError) as exc:
        raise LLMExtractionError(
            f"Unexpected response structure from OpenAI-compatible API: {exc}"
        ) from exc


async def _call_gemini(user_prompt: str, settings: Settings) -> str:
    if not settings.gemini_api_key:
        raise LLMConfigurationError(
            "LLM_PROVIDER is set to 'gemini', but GEMINI_API_KEY is missing. "
            "Set GEMINI_API_KEY in backend/.env (or switch LLM_PROVIDER=ollama)."
        )

    url = (
        f"https://generativelanguage.googleapis.com/v1beta/models/"
        f"{settings.gemini_model}:generateContent"
    )
    params = {"key": settings.gemini_api_key}
    payload = {
        "systemInstruction": {"parts": [{"text": SYSTEM_PROMPT}]},
        "contents": [{"role": "user", "parts": [{"text": user_prompt}]}],
        "generationConfig": {
            "temperature": 0.1,
            "responseMimeType": "application/json",
        },
    }

    async with httpx.AsyncClient(timeout=settings.llm_timeout_seconds) as client:
        try:
            resp = await client.post(url, params=params, json=payload)
        except httpx.RequestError as exc:
            raise LLMExtractionError(
                f"Could not reach Gemini API: {exc}"
            ) from exc

    if resp.status_code >= 400:
        raise LLMExtractionError(
            f"Gemini API returned HTTP {resp.status_code}: {resp.text[:500]}"
        )

    try:
        body = resp.json()
        return str(body["candidates"][0]["content"]["parts"][0]["text"])
    except (KeyError, IndexError, ValueError) as exc:
        raise LLMExtractionError(
            f"Unexpected response structure from Gemini API: {exc}"
        ) from exc


async def _call_ollama(user_prompt: str, settings: Settings) -> str:
    url = f"{settings.ollama_base_url}/api/chat"
    payload = {
        "model": settings.ollama_model,
        "stream": False,
        "format": "json",
        "options": {"temperature": 0.1},
        "messages": [
            {"role": "system", "content": SYSTEM_PROMPT},
            {"role": "user", "content": user_prompt},
        ],
    }

    async with httpx.AsyncClient(timeout=settings.llm_timeout_seconds) as client:
        try:
            resp = await client.post(url, json=payload)
        except httpx.RequestError as exc:
            raise LLMExtractionError(
                f"Could not reach local Ollama at {settings.ollama_base_url}. "
                f"Make sure Ollama is running (`ollama serve`) or configure a cloud API in backend/.env. ({exc})"
            ) from exc

    if resp.status_code >= 400:
        raise LLMExtractionError(
            f"Ollama returned HTTP {resp.status_code}: {resp.text[:500]}"
        )

    try:
        body = resp.json()
        return str(body["message"]["content"])
    except (KeyError, ValueError) as exc:
        raise LLMExtractionError(
            f"Unexpected response structure from Ollama: {exc}"
        ) from exc


LANGUAGE_NAMES = {
    "en": "English",
    "hi": "Hindi",
    "es": "Spanish",
    "ta": "Tamil",
    "kn": "Kannada",
}

TRANSLATE_SYSTEM_PROMPT = """You are NoticePlain, a precise plain-language translator for government and legal notices.

Translate ONLY the provided JSON fields (`summary`, `watchouts`, `action_checklist`) into the requested target language.

CRITICAL RULES:
- Return ONLY a valid JSON object with exact keys: `summary` (string), `watchouts` (array of strings, same length as input), `action_checklist` (array of strings, same length as input).
- Preserve ALL official legal terms, statutory references, form names, notice numbers, dates, and dollar/currency amounts verbatim inside brackets or parentheses (e.g., "(Form MBL-REC)", "(Municipal Code § 14-802(c))", "(Section 138 Notice)", "(January 15, 2027)").
- Keep any redaction placeholder tokens like [PERSON_1], [ID_1], [PHONE_1], [EMAIL_1], [CASE_1] completely unchanged.
- Do NOT add commentary, markdown, or extra keys.
"""


async def translate_notice_sections(
    *,
    target_language: str,
    summary: str,
    watchouts: list[str],
    action_checklist: list[str],
    settings: Settings,
) -> dict[str, Any]:
    """Translate plain-language sections while preserving legal/statutory terms in brackets."""
    lang_name = LANGUAGE_NAMES.get(target_language, target_language)
    if target_language == "en":
        return {
            "summary": summary,
            "watchouts": watchouts,
            "action_checklist": action_checklist,
        }

    provider = settings.llm_provider
    if provider == "none":
        raise LLMConfigurationError(
            "LLM_PROVIDER is set to 'none'. Configure a live LLM provider in backend/.env to translate uploaded PDFs."
        )

    payload_in = json.dumps(
        {
            "summary": summary,
            "watchouts": watchouts,
            "action_checklist": action_checklist,
        },
        ensure_ascii=False,
    )
    user_prompt = (
        f"Target language: {lang_name} ({target_language}).\n"
        f"Input JSON:\n{payload_in}"
    )

    if provider == "openai":
        raw = await _call_openai_compatible_with_prompt(
            TRANSLATE_SYSTEM_PROMPT, user_prompt, settings
        )
    elif provider == "gemini":
        raw = await _call_gemini_with_prompt(
            TRANSLATE_SYSTEM_PROMPT, user_prompt, settings
        )
    elif provider == "ollama":
        raw = await _call_ollama_with_prompt(
            TRANSLATE_SYSTEM_PROMPT, user_prompt, settings
        )
    else:
        raise LLMConfigurationError(f"Unsupported LLM_PROVIDER '{provider}'.")

    cleaned = _strip_code_fences(raw)
    try:
        parsed = json.loads(cleaned)
    except json.JSONDecodeError as exc:
        raise LLMExtractionError(f"Translation returned invalid JSON: {exc.msg}") from exc

    if (
        not isinstance(parsed, dict)
        or not isinstance(parsed.get("summary"), str)
        or not isinstance(parsed.get("watchouts"), list)
        or not isinstance(parsed.get("action_checklist"), list)
    ):
        raise LLMExtractionError("Translation JSON did not match expected schema.")

    return {
        "summary": parsed["summary"],
        "watchouts": [str(x) for x in parsed["watchouts"]],
        "action_checklist": [str(x) for x in parsed["action_checklist"]],
    }


async def _call_openai_compatible_with_prompt(
    system_prompt: str, user_prompt: str, settings: Settings
) -> str:
    if not settings.openai_api_key:
        raise LLMConfigurationError(
            "LLM_PROVIDER is set to 'openai', but OPENAI_API_KEY is missing. "
            "Set OPENAI_API_KEY in backend/.env (or switch LLM_PROVIDER=ollama)."
        )
    url = f"{settings.openai_base_url}/chat/completions"
    headers = {
        "Authorization": f"Bearer {settings.openai_api_key}",
        "Content-Type": "application/json",
    }
    payload = {
        "model": settings.openai_model,
        "temperature": 0.1,
        "response_format": {"type": "json_object"},
        "messages": [
            {"role": "system", "content": system_prompt},
            {"role": "user", "content": user_prompt},
        ],
    }
    async with httpx.AsyncClient(timeout=settings.llm_timeout_seconds) as client:
        try:
            resp = await client.post(url, headers=headers, json=payload)
        except httpx.RequestError as exc:
            raise LLMExtractionError(
                f"Could not reach OpenAI-compatible endpoint ({url}): {exc}"
            ) from exc
    if resp.status_code >= 400:
        raise LLMExtractionError(
            f"OpenAI-compatible API returned HTTP {resp.status_code}: {resp.text[:500]}"
        )
    return str(resp.json()["choices"][0]["message"]["content"])


async def _call_gemini_with_prompt(
    system_prompt: str, user_prompt: str, settings: Settings
) -> str:
    if not settings.gemini_api_key:
        raise LLMConfigurationError(
            "LLM_PROVIDER is set to 'gemini', but GEMINI_API_KEY is missing."
        )
    url = (
        f"https://generativelanguage.googleapis.com/v1beta/models/"
        f"{settings.gemini_model}:generateContent"
    )
    payload = {
        "systemInstruction": {"parts": [{"text": system_prompt}]},
        "contents": [{"role": "user", "parts": [{"text": user_prompt}]}],
        "generationConfig": {
            "temperature": 0.1,
            "responseMimeType": "application/json",
        },
    }
    async with httpx.AsyncClient(timeout=settings.llm_timeout_seconds) as client:
        try:
            resp = await client.post(url, params={"key": settings.gemini_api_key}, json=payload)
        except httpx.RequestError as exc:
            raise LLMExtractionError(f"Could not reach Gemini API: {exc}") from exc
    if resp.status_code >= 400:
        raise LLMExtractionError(
            f"Gemini API returned HTTP {resp.status_code}: {resp.text[:500]}"
        )
    return str(resp.json()["candidates"][0]["content"]["parts"][0]["text"])


async def _call_ollama_with_prompt(
    system_prompt: str, user_prompt: str, settings: Settings
) -> str:
    url = f"{settings.ollama_base_url}/api/chat"
    payload = {
        "model": settings.ollama_model,
        "stream": False,
        "format": "json",
        "options": {"temperature": 0.1},
        "messages": [
            {"role": "system", "content": system_prompt},
            {"role": "user", "content": user_prompt},
        ],
    }
    async with httpx.AsyncClient(timeout=settings.llm_timeout_seconds) as client:
        try:
            resp = await client.post(url, json=payload)
        except httpx.RequestError as exc:
            raise LLMExtractionError(
                f"Could not reach local Ollama at {settings.ollama_base_url}. ({exc})"
            ) from exc
    if resp.status_code >= 400:
        raise LLMExtractionError(
            f"Ollama returned HTTP {resp.status_code}: {resp.text[:500]}"
        )
    return str(resp.json()["message"]["content"])


def split_pages_into_chunks(
    pages: list[ParsedPage],
    chunk_size: int = CHUNK_SIZE_PAGES,
    overlap: int = CHUNK_OVERLAP_PAGES,
) -> list[list[ParsedPage]]:
    """Split long PDFs into overlapping page chunks (5 pages per chunk, 1-page overlap)."""
    if len(pages) <= CHUNK_THRESHOLD_PAGES:
        return [pages]

    stride = max(1, chunk_size - overlap)
    chunks: list[list[ParsedPage]] = []
    start = 0

    while start < len(pages):
        end = min(len(pages), start + chunk_size)
        chunks.append(pages[start:end])
        if end >= len(pages):
            break
        start += stride

    return chunks


def _norm_key(text: str) -> str:
    return re.sub(r"\s+", " ", re.sub(r"[^a-z0-9$%]+", " ", text.lower())).strip()


def merge_extractions(chunks: list[NoticeExtraction]) -> NoticeExtraction:
    """Merge per-chunk extractions cleanly while deduplicating identical items."""
    if len(chunks) == 1:
        return chunks[0]

    # Deduplicate deadlines by (normalized date, normalized action)
    seen_deadlines: set[tuple[str, str]] = set()
    deadlines: list[DeadlineItem] = []
    for chunk in chunks:
        for item in chunk.deadlines:
            key = (_norm_key(item.date), _norm_key(item.action)[:80])
            if key in seen_deadlines:
                continue
            seen_deadlines.add(key)
            deadlines.append(item)

    # Deduplicate required documents by normalized doc_name
    seen_docs: set[str] = set()
    required_documents: list[RequiredDocumentItem] = []
    for chunk in chunks:
        for item in chunk.required_documents:
            key = _norm_key(item.doc_name)
            if key in seen_docs:
                continue
            seen_docs.add(key)
            required_documents.append(item)

    # Deduplicate eligibility rules by normalized rule prefix
    seen_rules: set[str] = set()
    eligibility_or_rules: list[EligibilityRuleItem] = []
    for chunk in chunks:
        for item in chunk.eligibility_or_rules:
            key = _norm_key(item.rule)[:90]
            if key in seen_rules:
                continue
            seen_rules.add(key)
            eligibility_or_rules.append(item)

    # Deduplicate watchouts by normalized warning prefix
    seen_watchouts: set[str] = set()
    watchouts: list[WatchoutItem] = []
    for chunk in chunks:
        for item in chunk.watchouts:
            key = _norm_key(item.warning)[:90]
            if key in seen_watchouts:
                continue
            seen_watchouts.add(key)
            watchouts.append(item)

    # Deduplicate action checklist while preserving order
    seen_steps: set[str] = set()
    action_checklist: list[str] = []
    for chunk in chunks:
        for step in chunk.action_checklist:
            key = _norm_key(step)[:100]
            if not key or key in seen_steps:
                continue
            seen_steps.add(key)
            action_checklist.append(step)

    # Merge summary cleanly (keep distinct sentences, cap at 3 sentences)
    summary_sentences: list[str] = []
    seen_sent: set[str] = set()
    for chunk in chunks:
        for sent in re.split(r"(?<=[.!?])\s+", chunk.summary.strip()):
            cleaned = sent.strip()
            if not cleaned:
                continue
            s_key = _norm_key(cleaned)[:80]
            if s_key in seen_sent:
                continue
            seen_sent.add(s_key)
            summary_sentences.append(cleaned)
            if len(summary_sentences) >= 3:
                break
        if len(summary_sentences) >= 3:
            break

    summary = " ".join(summary_sentences) if summary_sentences else chunks[0].summary

    return NoticeExtraction(
        summary=summary,
        deadlines=deadlines,
        required_documents=required_documents,
        eligibility_or_rules=eligibility_or_rules,
        watchouts=watchouts,
        action_checklist=action_checklist,
    )


async def extract_notice_insights(
    document: ParsedDocument, settings: Settings
) -> tuple[NoticeExtraction, int]:
    """Send page-tagged PDF text to the configured LLM, chunking documents over 6 pages.

    Returns `(merged_extraction, chunk_count)`.
    """
    if document.total_characters == 0:
        raise LLMExtractionError(
            "This PDF appears to have no extractable text even after OCR fallback."
        )

    provider = settings.llm_provider
    if provider == "none":
        raise LLMConfigurationError(
            "LLM_PROVIDER is set to 'none'. Configure 'ollama', 'openai', or 'gemini' "
            "in backend/.env to analyze uploaded PDFs."
        )

    chunks = split_pages_into_chunks(document.pages)
    results: list[NoticeExtraction] = []

    for chunk_idx, chunk_pages in enumerate(chunks, start=1):
        if len(chunks) == 1:
            doc_text = format_document_for_llm(document)
            user_prompt = (
                f"Analyze the following notice PDF ({document.filename}, {document.page_count} pages) "
                "and return strictly valid JSON matching the schema.\n\n"
                f"{doc_text}"
            )
        else:
            chunk_text = format_pages_for_llm(chunk_pages, document.page_count)
            user_prompt = (
                f"Analyze chunk {chunk_idx} of {len(chunks)} (pages "
                f"{chunk_pages[0].page_number}–{chunk_pages[-1].page_number} of {document.page_count}) "
                f"from {document.filename} and return strictly valid JSON matching the schema.\n\n"
                f"{chunk_text}"
            )

        if provider == "openai":
            raw = await _call_openai_compatible(user_prompt, settings)
        elif provider == "gemini":
            raw = await _call_gemini(user_prompt, settings)
        elif provider == "ollama":
            raw = await _call_ollama(user_prompt, settings)
        else:
            raise LLMConfigurationError(
                f"Unsupported LLM_PROVIDER '{provider}'. Expected 'openai', 'gemini', 'ollama', or 'none'."
            )

        results.append(_validate_extraction(raw, page_count=document.page_count))

    return merge_extractions(results), len(chunks)
