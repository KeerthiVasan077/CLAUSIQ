"use client";

import { FileSearch } from "lucide-react";

interface CitationBadgeProps {
  pageNumber: number;
  active?: boolean;
  onJump: (pageNumber: number) => void;
}

export function CitationBadge({
  pageNumber,
  active = false,
  onJump,
}: CitationBadgeProps) {
  return (
    <button
      type="button"
      onClick={() => onJump(pageNumber)}
      title={`Jump PDF viewer to page ${pageNumber}`}
      className={`inline-flex shrink-0 items-center gap-1 rounded-md border px-2 py-0.5 font-mono text-[11px] font-medium transition ${
        active
          ? "border-accent bg-accent-soft text-accent"
          : "border-border bg-surface-elevated text-ink-muted hover:border-accent/50 hover:text-accent"
      }`}
    >
      <FileSearch className="h-3 w-3" />
      <span>p. {pageNumber}</span>
    </button>
  );
}
