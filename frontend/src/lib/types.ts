export interface BoundingBox {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

export interface TextLine {
  text: string;
  bbox: BoundingBox;
}

export interface TextBlock {
  block_number: number;
  bbox: BoundingBox;
  text: string;
  lines: TextLine[];
}

export interface ParsedPage {
  page_number: number;
  width: number;
  height: number;
  text: string;
  blocks: TextBlock[];
  ocr_used?: boolean;
}

export interface ParsedDocument {
  filename: string;
  page_count: number;
  total_characters: number;
  pages: ParsedPage[];
}

export interface DeadlineItem {
  date: string;
  action: string;
  consequence_if_missed: string;
  page_number: number;
  exact_quote: string;
}

export interface RequiredDocumentItem {
  doc_name: string;
  notes: string;
  page_number: number;
  exact_quote: string;
}

export interface EligibilityRuleItem {
  rule: string;
  status_check_question: string;
  page_number: number;
  exact_quote: string;
}

export interface WatchoutItem {
  warning: string;
  page_number: number;
  exact_quote: string;
}

export interface NoticeExtraction {
  summary: string;
  deadlines: DeadlineItem[];
  required_documents: RequiredDocumentItem[];
  eligibility_or_rules: EligibilityRuleItem[];
  watchouts: WatchoutItem[];
  action_checklist: string[];
}

export interface AnalysisMeta {
  source: string;
  provider: string;
  model: string;
  duration_ms: number;
  used_fallback_fixture: boolean;
}

export interface AnalysisResponse {
  document: ParsedDocument;
  extraction: NoticeExtraction;
  meta: AnalysisMeta;
}

export interface HealthResponse {
  status: string;
  llm_provider: string;
  llm_model: string;
  cloud_key_configured: boolean;
  ollama_base_url: string | null;
  sample_fixture_available: boolean;
}
