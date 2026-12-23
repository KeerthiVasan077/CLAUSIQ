"""Automated tests for NoticePlain Phase 1 backend."""

from __future__ import annotations

import json
import re
import sys
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

BACKEND_DIR = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(BACKEND_DIR))

from app.llm_client import (  # noqa: E402
    LLMExtractionError,
    _validate_extraction,
    merge_extractions,
    split_pages_into_chunks,
)
from app.main import app  # noqa: E402
from app.pdf_parser import (  # noqa: E402
    PDFParseError,
    parse_pdf_bytes,
    validate_pdf_magic_bytes,
)
from app.schemas import (  # noqa: E402
    DeadlineItem,
    NoticeExtraction,
    ParsedPage,
    RequiredDocumentItem,
    WatchoutItem,
)

client = TestClient(app)


def _norm(text: str) -> str:
    return re.sub(r"\s+", " ", text).strip()


def test_health_endpoint() -> None:
    res = client.get("/api/health")
    assert res.status_code == 200
    data = res.json()
    assert data["status"] == "ok"
    assert data["sample_fixture_available"] is True
    assert "llm_provider" in data
    assert "llm_model" in data


def test_cors_allows_localhost_3000() -> None:
    res = client.options(
        "/api/health",
        headers={
            "Origin": "http://localhost:3000",
            "Access-Control-Request-Method": "GET",
        },
    )
    assert res.status_code == 200
    assert res.headers.get("access-control-allow-origin") == "http://localhost:3000"


def test_sample_pdf_served() -> None:
    res = client.get("/api/sample/pdf")
    assert res.status_code == 200
    assert res.headers["content-type"].startswith("application/pdf")
    assert res.content.startswith(b"%PDF")


def test_sample_analysis_preserves_coordinates_and_quotes() -> None:
    res = client.post("/api/sample")
    assert res.status_code == 200
    payload = res.json()

    doc = payload["document"]
    assert doc["filename"] == "sample_notice.pdf"
    assert doc["page_count"] == 3
    assert doc["total_characters"] > 1000
    assert len(doc["pages"]) == 3

    page_text_by_num = {}
    for page in doc["pages"]:
        assert 1 <= page["page_number"] <= 3
        assert page["width"] > 0 and page["height"] > 0
        assert len(page["blocks"]) > 0
        for block in page["blocks"]:
            bbox = block["bbox"]
            assert bbox["x1"] >= bbox["x0"]
            assert bbox["y1"] >= bbox["y0"]
            assert len(block["lines"]) > 0
            for line in block["lines"]:
                assert line["text"]
                lb = line["bbox"]
                assert lb["x1"] >= lb["x0"]
                assert lb["y1"] >= lb["y0"]
        page_text_by_num[page["page_number"]] = _norm(page["text"])

    extraction = payload["extraction"]
    assert len(extraction["summary"]) > 20
    assert len(extraction["deadlines"]) == 3
    assert len(extraction["required_documents"]) == 5
    assert len(extraction["eligibility_or_rules"]) == 3
    assert len(extraction["watchouts"]) == 4
    assert len(extraction["action_checklist"]) >= 5

    # Every exact_quote must appear verbatim (whitespace-normalized) on its cited page
    for section in ("deadlines", "required_documents", "eligibility_or_rules", "watchouts"):
        for item in extraction[section]:
            page_num = item["page_number"]
            quote = _norm(item["exact_quote"])
            assert quote in page_text_by_num[page_num], (
                f"Quote not found on page {page_num} ({section}): {item['exact_quote']}"
            )


def test_extract_rejects_non_pdf() -> None:
    res = client.post(
        "/api/extract",
        files={"file": ("notes.txt", b"hello world", "text/plain")},
    )
    assert res.status_code == 400


def test_extract_rejects_corrupt_pdf() -> None:
    res = client.post(
        "/api/extract",
        files={"file": ("broken.pdf", b"not-a-real-pdf", "application/pdf")},
    )
    assert res.status_code == 422


def test_parse_empty_bytes_raises() -> None:
    with pytest.raises(PDFParseError):
        parse_pdf_bytes(b"", "empty.pdf")


def test_validate_extraction_rejects_bad_page_number() -> None:
    bad = {
        "summary": "Short summary.",
        "deadlines": [
            {
                "date": "Jan 1, 2027",
                "action": "Pay fee",
                "consequence_if_missed": "Penalty",
                "page_number": 9,
                "exact_quote": "Pay fee by Jan 1, 2027.",
            }
        ],
        "required_documents": [],
        "eligibility_or_rules": [],
        "watchouts": [],
        "action_checklist": ["Pay fee"],
    }
    with pytest.raises(LLMExtractionError, match="out-of-range"):
        _validate_extraction(json.dumps(bad), page_count=3)


def test_validate_extraction_rejects_extra_keys() -> None:
    bad = {
        "summary": "Short summary.",
        "deadlines": [],
        "required_documents": [],
        "eligibility_or_rules": [],
        "watchouts": [],
        "action_checklist": [],
        "unexpected_field": True,
    }
    with pytest.raises(LLMExtractionError, match="strict NoticePlain schema"):
        _validate_extraction(json.dumps(bad), page_count=2)


@pytest.mark.parametrize("lang", ["hi", "es", "ta", "kn"])
def test_translate_sample_fixture_preserves_terms(lang: str) -> None:
    sample = client.post("/api/sample").json()["extraction"]
    res = client.post(
        "/api/translate",
        json={
            "target_language": lang,
            "summary": sample["summary"],
            "watchouts": [w["warning"] for w in sample["watchouts"]],
            "action_checklist": sample["action_checklist"],
            "use_sample_fixture": True,
        },
    )
    assert res.status_code == 200
    data = res.json()
    assert data["target_language"] == lang
    assert data["source"] == "sample_fixture"
    assert "Form MBL-REC" in data["summary"]
    assert len(data["watchouts"]) == len(sample["watchouts"])
    assert len(data["action_checklist"]) == len(sample["action_checklist"])


def test_translate_english_returns_original() -> None:
    res = client.post(
        "/api/translate",
        json={
            "target_language": "en",
            "summary": "Original summary.",
            "watchouts": ["Watchout 1"],
            "action_checklist": ["Step 1"],
            "use_sample_fixture": False,
        },
    )
    assert res.status_code == 200
    data = res.json()
    assert data["source"] == "original"
    assert data["summary"] == "Original summary."


def test_translate_rejects_unsupported_language() -> None:
    res = client.post(
        "/api/translate",
        json={
            "target_language": "zz",
            "summary": "Test",
            "watchouts": [],
            "action_checklist": [],
        },
    )
    assert res.status_code == 422


def test_extract_redacted_rejects_empty_pages() -> None:
    res = client.post(
        "/api/extract-redacted",
        json={"filename": "redacted.pdf", "pages": []},
    )
    assert res.status_code == 422


def test_health_reports_phase4_limits() -> None:
    res = client.get("/api/health")
    assert res.status_code == 200
    data = res.json()
    assert data["max_upload_mb"] == 15
    assert data["rate_limit_extractions"] == "10/hour"


def test_validate_pdf_magic_bytes_rejects_spoofed_file() -> None:
    with pytest.raises(PDFParseError, match="%PDF-"):
        validate_pdf_magic_bytes(b"MZ-fake-executable-bytes")


def test_extract_rejects_oversized_upload() -> None:
    # 15 MB + 10 bytes starting with valid %PDF- header
    oversized = b"%PDF-1.4\n" + (b"0" * (15 * 1024 * 1024 + 10))
    res = client.post(
        "/api/extract",
        files={"file": ("huge.pdf", oversized, "application/pdf")},
    )
    assert res.status_code == 413


def test_split_pages_into_overlapping_chunks() -> None:
    def make_pages(count: int) -> list[ParsedPage]:
        return [
            ParsedPage(
                page_number=i,
                width=612.0,
                height=792.0,
                text=f"Sample text on page {i}.",
                blocks=[],
            )
            for i in range(1, count + 1)
        ]

    # 6 pages or fewer stay as a single chunk
    assert len(split_pages_into_chunks(make_pages(6))) == 1

    # 10 pages -> [1..5], [5..9], [9..10] (5 per chunk, 1-page overlap)
    chunks = split_pages_into_chunks(make_pages(10))
    assert len(chunks) == 3
    assert [p.page_number for p in chunks[0]] == [1, 2, 3, 4, 5]
    assert [p.page_number for p in chunks[1]] == [5, 6, 7, 8, 9]
    assert [p.page_number for p in chunks[2]] == [9, 10]


def test_merge_extractions_deduplicates_items() -> None:
    c1 = NoticeExtraction(
        summary="First summary sentence. Second context sentence.",
        deadlines=[
            DeadlineItem(
                date="January 15, 2027",
                action="Submit Form MBL-REC",
                consequence_if_missed="$250 penalty",
                page_number=1,
                exact_quote="Submit Form MBL-REC by January 15, 2027.",
            )
        ],
        required_documents=[
            RequiredDocumentItem(
                doc_name="Form MBL-REC",
                notes="Signed PDF",
                page_number=2,
                exact_quote="Form MBL-REC signed PDF",
            )
        ],
        eligibility_or_rules=[],
        watchouts=[
            WatchoutItem(
                warning="Do not send cash.",
                page_number=1,
                exact_quote="Do not send cash.",
            )
        ],
        action_checklist=["Step A", "Step B"],
    )
    c2 = NoticeExtraction(
        summary="First summary sentence. Third closing sentence.",
        deadlines=[
            DeadlineItem(
                date="January 15, 2027",
                action="Submit Form MBL-REC",
                consequence_if_missed="$250 penalty",
                page_number=1,
                exact_quote="Submit Form MBL-REC by January 15, 2027.",
            ),
            DeadlineItem(
                date="February 12, 2027",
                action="Clear license renewal",
                consequence_if_missed="Administrative Hold",
                page_number=6,
                exact_quote="Clear license renewal by February 12, 2027.",
            ),
        ],
        required_documents=[
            RequiredDocumentItem(
                doc_name="form mbl-rec",
                notes="Duplicate",
                page_number=2,
                exact_quote="Form MBL-REC",
            )
        ],
        eligibility_or_rules=[],
        watchouts=[
            WatchoutItem(
                warning="Do not send cash.",
                page_number=1,
                exact_quote="Do not send cash.",
            ),
            WatchoutItem(
                warning="Avoid scam payment links.",
                page_number=7,
                exact_quote="Avoid scam payment links.",
            ),
        ],
        action_checklist=["Step B", "Step C"],
    )

    merged = merge_extractions([c1, c2])
    assert len(merged.deadlines) == 2
    assert len(merged.required_documents) == 1
    assert len(merged.watchouts) == 2
    assert merged.action_checklist == ["Step A", "Step B", "Step C"]
