import type { BoundingBox, ParsedDocument } from "./types";

export interface CitationHighlightRect {
  leftPct: number;
  topPct: number;
  widthPct: number;
  heightPct: number;
}

export interface ActiveCitation {
  id: string;
  pageNumber: number;
  exactQuote: string;
  tone: "indigo" | "amber";
  triggeredAt: number;
}

function normalize(text: string): string {
  return text
    .toLowerCase()
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201c\u201d]/g, '"')
    .replace(/[\u2013\u2014]/g, "-")
    .replace(/[^a-z0-9$%.,'\-\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function tokenize(text: string): string[] {
  return normalize(text)
    .split(" ")
    .filter((t) => t.length >= 2);
}

/**
 * Find normalized bounding box percentages for an `exact_quote` on a specific page
 * using the PyMuPDF block/line coordinates already returned by the Phase 1 API.
 */
export function findQuoteHighlightRects(
  doc: ParsedDocument | null | undefined,
  pageNumber: number,
  exactQuote: string
): CitationHighlightRect[] {
  if (!doc || !exactQuote.trim()) return [];
  const page = doc.pages.find((p) => p.page_number === pageNumber);
  if (!page || page.width <= 0 || page.height <= 0) return [];

  const targetNorm = normalize(exactQuote);
  const targetTokens = new Set(tokenize(exactQuote));
  if (!targetNorm || targetTokens.size === 0) return [];

  const toPctRect = (bbox: BoundingBox): CitationHighlightRect => {
    const padX = 3;
    const padY = 1.5;
    const x0 = Math.max(0, bbox.x0 - padX);
    const y0 = Math.max(0, bbox.y0 - padY);
    const x1 = Math.min(page.width, bbox.x1 + padX);
    const y1 = Math.min(page.height, bbox.y1 + padY);
    return {
      leftPct: (x0 / page.width) * 100,
      topPct: (y0 / page.height) * 100,
      widthPct: Math.max(2, ((x1 - x0) / page.width) * 100),
      heightPct: Math.max(1.2, ((y1 - y0) / page.height) * 100),
    };
  };

  // Flatten all lines on the page in reading order
  const lines: { text: string; norm: string; bbox: BoundingBox }[] = [];
  for (const block of page.blocks) {
    for (const line of block.lines) {
      const norm = normalize(line.text);
      if (norm) {
        lines.push({ text: line.text, norm, bbox: line.bbox });
      }
    }
  }
  if (lines.length === 0) return [];

  // 1) Exact contiguous line-window substring match
  for (let start = 0; start < lines.length; start++) {
    let joined = "";
    for (let end = start; end < Math.min(lines.length, start + 10); end++) {
      joined = joined ? `${joined} ${lines[end].norm}` : lines[end].norm;
      if (joined.includes(targetNorm)) {
        // Trim leading lines that aren't needed to still contain targetNorm
        let tightStart = start;
        while (tightStart < end) {
          const candidate = lines
            .slice(tightStart + 1, end + 1)
            .map((l) => l.norm)
            .join(" ");
          if (candidate.includes(targetNorm)) {
            tightStart++;
          } else {
            break;
          }
        }
        return lines.slice(tightStart, end + 1).map((l) => toPctRect(l.bbox));
      }
    }
  }

  // 2) Fallback: best block overlap score using token intersection
  let bestScore = 0;
  let bestBlockLines: typeof lines = [];
  for (const block of page.blocks) {
    const blockNorm = normalize(block.text);
    const blockTokens = new Set(tokenize(blockNorm));
    if (blockTokens.size === 0) continue;
    let hits = 0;
    targetTokens.forEach((tok) => {
      if (blockTokens.has(tok)) hits++;
    });
    const score = hits / targetTokens.size;
    if (score > bestScore && score >= 0.45) {
      bestScore = score;
      bestBlockLines = block.lines
        .map((l) => ({ text: l.text, norm: normalize(l.text), bbox: l.bbox }))
        .filter((l) => {
          const lt = tokenize(l.norm);
          return lt.some((tok) => targetTokens.has(tok));
        });
    }
  }

  if (bestBlockLines.length > 0) {
    return bestBlockLines.map((l) => toPctRect(l.bbox));
  }

  return [];
}

/** Merge multiple line rectangles into one encompassing bbox for the pulse ring. */
export function unionHighlightRect(
  rects: CitationHighlightRect[]
): CitationHighlightRect | null {
  if (rects.length === 0) return null;
  let minLeft = Infinity;
  let minTop = Infinity;
  let maxRight = -Infinity;
  let maxBottom = -Infinity;
  for (const r of rects) {
    minLeft = Math.min(minLeft, r.leftPct);
    minTop = Math.min(minTop, r.topPct);
    maxRight = Math.max(maxRight, r.leftPct + r.widthPct);
    maxBottom = Math.max(maxBottom, r.topPct + r.heightPct);
  }
  return {
    leftPct: minLeft,
    topPct: minTop,
    widthPct: maxRight - minLeft,
    heightPct: maxBottom - minTop,
  };
}
