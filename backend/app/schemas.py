"""Strict Pydantic schemas for PDF layout extraction and LLM notice analysis."""

from __future__ import annotations

from pydantic import BaseModel, ConfigDict, Field


class BoundingBox(BaseModel):
    model_config = ConfigDict(extra="forbid")

    x0: float = Field(..., description="Left coordinate in PDF points")
    y0: float = Field(..., description="Top coordinate in PDF points")
    x1: float = Field(..., description="Right coordinate in PDF points")
    y1: float = Field(..., description="Bottom coordinate in PDF points")


class TextLine(BaseModel):
    model_config = ConfigDict(extra="forbid")

    text: str
    bbox: BoundingBox


class TextBlock(BaseModel):
    model_config = ConfigDict(extra="forbid")

    block_number: int
    bbox: BoundingBox
    text: str
    lines: list[TextLine]


class ParsedPage(BaseModel):
    model_config = ConfigDict(extra="forbid")

    page_number: int = Field(..., ge=1)
    width: float
    height: float
    text: str
    blocks: list[TextBlock]
    ocr_used: bool = Field(
        default=False,
        description="True when 300 DPI OCR fallback was used due to fewer than 40 selectable characters",
    )


class ParsedDocument(BaseModel):
    model_config = ConfigDict(extra="forbid")

    filename: str
    page_count: int = Field(..., ge=1)
    total_characters: int = Field(..., ge=0)
    pages: list[ParsedPage]


class DeadlineItem(BaseModel):
    model_config = ConfigDict(extra="forbid")

    date: str = Field(..., min_length=1)
    action: str = Field(..., min_length=1)
    consequence_if_missed: str = Field(..., min_length=1)
    page_number: int = Field(..., ge=1)
    exact_quote: str = Field(..., min_length=1)


class RequiredDocumentItem(BaseModel):
    model_config = ConfigDict(extra="forbid")

    doc_name: str = Field(..., min_length=1)
    notes: str = Field(..., min_length=1)
    page_number: int = Field(..., ge=1)
    exact_quote: str = Field(..., min_length=1)


class EligibilityRuleItem(BaseModel):
    model_config = ConfigDict(extra="forbid")

    rule: str = Field(..., min_length=1)
    status_check_question: str = Field(..., min_length=1)
    page_number: int = Field(..., ge=1)
    exact_quote: str = Field(..., min_length=1)


class WatchoutItem(BaseModel):
    model_config = ConfigDict(extra="forbid")

    warning: str = Field(..., min_length=1)
    page_number: int = Field(..., ge=1)
    exact_quote: str = Field(..., min_length=1)


class NoticeExtraction(BaseModel):
    """Strict JSON contract returned by the LLM and verified before reaching the UI."""

    model_config = ConfigDict(extra="forbid")

    summary: str = Field(..., min_length=1, description="2-3 plain-language sentences")
    deadlines: list[DeadlineItem] = Field(default_factory=list)
    required_documents: list[RequiredDocumentItem] = Field(default_factory=list)
    eligibility_or_rules: list[EligibilityRuleItem] = Field(default_factory=list)
    watchouts: list[WatchoutItem] = Field(default_factory=list)
    action_checklist: list[str] = Field(default_factory=list)


class AnalysisResponse(BaseModel):
    model_config = ConfigDict(extra="forbid")

    document: ParsedDocument
    extraction: NoticeExtraction
    meta: dict[str, str | int | bool]


class RedactedPageInput(BaseModel):
    model_config = ConfigDict(extra="forbid")

    page_number: int = Field(..., ge=1)
    width: float = Field(default=612.0, gt=0)
    height: float = Field(default=792.0, gt=0)
    text: str


class RedactedExtractRequest(BaseModel):
    """Client-redacted page text submitted when Privacy Redaction Mode is enabled."""

    model_config = ConfigDict(extra="forbid")

    filename: str = Field(..., min_length=1)
    pages: list[RedactedPageInput] = Field(..., min_length=1)


class TranslateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    target_language: str = Field(..., pattern="^(en|hi|es|ta|kn)$")
    summary: str
    watchouts: list[str] = Field(default_factory=list)
    action_checklist: list[str] = Field(default_factory=list)
    use_sample_fixture: bool = Field(default=False)


class TranslateResponse(BaseModel):
    model_config = ConfigDict(extra="forbid")

    target_language: str
    language_name: str
    summary: str
    watchouts: list[str]
    action_checklist: list[str]
    source: str
