import type { ClientParsedPage } from "./piiRedactor";
import type { AnalysisResponse, HealthResponse } from "./types";

export type SupportedLanguage = "en" | "hi" | "es" | "ta" | "kn";

export interface TranslateResponse {
  target_language: SupportedLanguage;
  language_name: string;
  summary: string;
  watchouts: string[];
  action_checklist: string[];
  source: string;
}

const API_BASE = (
  process.env.NEXT_PUBLIC_API_BASE_URL || "http://localhost:8000"
).replace(/\/$/, "");

export function getSamplePdfUrl(): string {
  return `${API_BASE}/api/sample/pdf`;
}

async function parseErrorMessage(response: Response): Promise<string> {
  try {
    const body = await response.json();
    if (typeof body?.detail === "string") return body.detail;
  } catch {
    // ignore JSON parse failure
  }
  return `Request failed with status ${response.status}.`;
}

export async function checkBackendHealth(): Promise<HealthResponse> {
  const response = await fetch(`${API_BASE}/api/health`, {
    method: "GET",
    cache: "no-store",
  });
  if (!response.ok) {
    throw new Error(await parseErrorMessage(response));
  }
  return response.json();
}

export async function extractPdf(file: File): Promise<AnalysisResponse> {
  const formData = new FormData();
  formData.append("file", file);

  const response = await fetch(`${API_BASE}/api/extract`, {
    method: "POST",
    body: formData,
  });

  if (!response.ok) {
    throw new Error(await parseErrorMessage(response));
  }

  return response.json();
}

export async function loadSampleNotice(
  useLiveLlm = false
): Promise<AnalysisResponse> {
  const url = useLiveLlm
    ? `${API_BASE}/api/sample?use_live_llm=true`
    : `${API_BASE}/api/sample`;

  const response = await fetch(url, {
    method: "POST",
  });

  if (!response.ok) {
    throw new Error(await parseErrorMessage(response));
  }

  return response.json();
}

export async function extractRedactedText(
  filename: string,
  pages: ClientParsedPage[]
): Promise<AnalysisResponse> {
  const response = await fetch(`${API_BASE}/api/extract-redacted`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ filename, pages }),
  });

  if (!response.ok) {
    throw new Error(await parseErrorMessage(response));
  }

  return response.json();
}

export async function translateSections(payload: {
  target_language: SupportedLanguage;
  summary: string;
  watchouts: string[];
  action_checklist: string[];
  use_sample_fixture: boolean;
}): Promise<TranslateResponse> {
  const response = await fetch(`${API_BASE}/api/translate`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });

  if (!response.ok) {
    throw new Error(await parseErrorMessage(response));
  }

  return response.json();
}
