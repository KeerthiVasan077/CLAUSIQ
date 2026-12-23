import { pdfjs } from "react-pdf";
import type { NoticeExtraction } from "./types";

export type PiiCategory = "PERSON" | "ID" | "PHONE" | "EMAIL" | "CASE";

export interface RedactionEntry {
  id: string;
  token: string;
  category: PiiCategory;
  originalValue: string;
  pageNumbers: number[];
  enabled: boolean;
}

export interface ClientParsedPage {
  page_number: number;
  width: number;
  height: number;
  text: string;
}

export interface RedactionScanResult {
  filename: string;
  pages: ClientParsedPage[];
  entries: RedactionEntry[];
}

const PATTERN_DEFS: {
  category: PiiCategory;
  regex: RegExp;
  captureGroup?: number;
}[] = [
  // Email addresses
  {
    category: "EMAIL",
    regex: /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g,
  },
  // Indian PAN (ABCDE1234F)
  {
    category: "ID",
    regex: /\b[A-Z]{5}[0-9]{4}[A-Z]\b/g,
  },
  // US SSN (123-45-6789)
  {
    category: "ID",
    regex: /\b\d{3}-\d{2}-\d{4}\b/g,
  },
  // Indian Aadhaar (12 digits, optionally grouped 4-4-4)
  {
    category: "ID",
    regex: /\b\d{4}\s\d{4}\s\d{4}\b/g,
  },
  // Phone numbers (US / IN / international)
  {
    category: "PHONE",
    regex: /(?:\+?\d{1,3}[\s.-]?)?\(?\d{3}\)?[\s.-]\d{3}[\s.-]\d{4}\b/g,
  },
  // Case / Notice / Reference numbers
  {
    category: "CASE",
    regex:
      /\b(?:NP|CASE|REF|APP|NOTICE|CERT)[-\s]?\d{2,4}[-\s]?\d{3,6}\b/gi,
  },
  // Explicit labeled recipient / person / organization names
  {
    category: "PERSON",
    regex:
      /(?:Recipient|Taxpayer|Applicant|Claimant|Name|Attn)\s*:\s*([A-Z][A-Za-z0-9.&,\-\s]{2,42}?)(?=\s+(?:Account|Authority|Tax|Issue|Notice|Suite|400|Municipal|$|\n))/g,
    captureGroup: 1,
  },
  // Titled personal names (Mr./Mrs./Ms./Dr. First Last)
  {
    category: "PERSON",
    regex: /\b(?:Mr\.|Mrs\.|Ms\.|Dr\.)\s+[A-Z][a-z]+(?:\s+[A-Z][a-z]+){1,2}\b/g,
  },
];

/**
 * Extract selectable text from a PDF completely client-side via PDF.js
 * so raw unredacted bytes never need to leave the browser.
 */
export async function extractPdfTextClientSide(
  source: File | string,
  fallbackFilename: string
): Promise<{ filename: string; pages: ClientParsedPage[] }> {
  pdfjs.GlobalWorkerOptions.workerSrc = `https://unpkg.com/pdfjs-dist@${pdfjs.version}/build/pdf.worker.min.mjs`;

  const loadingTask =
    typeof source === "string"
      ? pdfjs.getDocument(source)
      : pdfjs.getDocument({ data: await source.arrayBuffer() });

  const pdf = await loadingTask.promise;
  const pages: ClientParsedPage[] = [];

  for (let p = 1; p <= pdf.numPages; p++) {
    const page = await pdf.getPage(p);
    const viewport = page.getViewport({ scale: 1.0 });
    const textContent = await page.getTextContent();
    const joined = textContent.items
      .map((item) => ("str" in item ? item.str : ""))
      .join(" ")
      .replace(/\s+/g, " ")
      .trim();

    pages.push({
      page_number: p,
      width: Math.round(viewport.width * 100) / 100,
      height: Math.round(viewport.height * 100) / 100,
      text: joined,
    });
  }

  return {
    filename: typeof source === "string" ? fallbackFilename : source.name,
    pages,
  };
}

/**
 * Detect common PII values across extracted pages and assign reversible tokens.
 */
export function scanPagesForPii(
  filename: string,
  pages: ClientParsedPage[]
): RedactionScanResult {
  const seenByValue = new Map<string, RedactionEntry>();
  const counters: Record<PiiCategory, number> = {
    PERSON: 0,
    ID: 0,
    PHONE: 0,
    EMAIL: 0,
    CASE: 0,
  };

  for (const page of pages) {
    for (const def of PATTERN_DEFS) {
      def.regex.lastIndex = 0;
      let match: RegExpExecArray | null;
      while ((match = def.regex.exec(page.text)) !== null) {
        const raw = (def.captureGroup ? match[def.captureGroup] : match[0]).trim();
        if (!raw || raw.length < 3) continue;

        const key = `${def.category}::${raw.toLowerCase()}`;
        const existing = seenByValue.get(key);
        if (existing) {
          if (!existing.pageNumbers.includes(page.page_number)) {
            existing.pageNumbers.push(page.page_number);
          }
          continue;
        }

        counters[def.category] += 1;
        const token = `[${def.category}_${counters[def.category]}]`;
        seenByValue.set(key, {
          id: `${def.category.toLowerCase()}-${counters[def.category]}`,
          token,
          category: def.category,
          originalValue: raw,
          pageNumbers: [page.page_number],
          enabled: true,
        });
      }
    }
  }

  return {
    filename,
    pages,
    entries: Array.from(seenByValue.values()),
  };
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** Apply all enabled redaction tokens to the page text before sending to the LLM. */
export function applyRedactionsToPages(
  pages: ClientParsedPage[],
  entries: RedactionEntry[]
): ClientParsedPage[] {
  const active = entries
    .filter((e) => e.enabled)
    .sort((a, b) => b.originalValue.length - a.originalValue.length);

  if (active.length === 0) return pages;

  return pages.map((page) => {
    let text = page.text;
    for (const entry of active) {
      const re = new RegExp(escapeRegex(entry.originalValue), "g");
      text = text.replace(re, entry.token);
    }
    return { ...page, text };
  });
}

/** Re-hydrate reversible tokens locally inside any string. */
export function rehydrateText(
  text: string,
  entries: RedactionEntry[]
): string {
  if (!entries.length || !text) return text;
  let output = text;
  for (const entry of entries) {
    if (!entry.enabled) continue;
    output = output.split(entry.token).join(entry.originalValue);
  }
  return output;
}

/** Re-hydrate all text fields in an extraction result locally in the browser. */
export function rehydrateExtraction(
  extraction: NoticeExtraction,
  entries: RedactionEntry[]
): NoticeExtraction {
  const active = entries.filter((e) => e.enabled);
  if (active.length === 0) return extraction;

  const rh = (s: string) => rehydrateText(s, active);

  return {
    summary: rh(extraction.summary),
    deadlines: extraction.deadlines.map((d) => ({
      ...d,
      date: rh(d.date),
      action: rh(d.action),
      consequence_if_missed: rh(d.consequence_if_missed),
      exact_quote: rh(d.exact_quote),
    })),
    required_documents: extraction.required_documents.map((doc) => ({
      ...doc,
      doc_name: rh(doc.doc_name),
      notes: rh(doc.notes),
      exact_quote: rh(doc.exact_quote),
    })),
    eligibility_or_rules: extraction.eligibility_or_rules.map((rule) => ({
      ...rule,
      rule: rh(rule.rule),
      status_check_question: rh(rule.status_check_question),
      exact_quote: rh(rule.exact_quote),
    })),
    watchouts: extraction.watchouts.map((w) => ({
      ...w,
      warning: rh(w.warning),
      exact_quote: rh(w.exact_quote),
    })),
    action_checklist: extraction.action_checklist.map(rh),
  };
}
