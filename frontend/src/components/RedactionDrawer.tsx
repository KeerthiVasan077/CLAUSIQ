"use client";

import { AnimatePresence, motion } from "framer-motion";
import {
  Check,
  Lock,
  Send,
  ShieldCheck,
  X,
} from "lucide-react";
import type { PiiCategory, RedactionEntry } from "@/lib/piiRedactor";
import { NP_SPRING } from "@/lib/motion";

const CATEGORY_LABEL: Record<PiiCategory, string> = {
  PERSON: "Name / Entity",
  ID: "PAN / SSN / Aadhaar",
  PHONE: "Phone",
  EMAIL: "Email",
  CASE: "Case / Ref #",
};

interface RedactionDrawerProps {
  open: boolean;
  filename: string;
  entries: RedactionEntry[];
  onToggleEntry: (id: string) => void;
  onToggleAll: (enabled: boolean) => void;
  onConfirmSend: () => void;
  onCancel: () => void;
}

export function RedactionDrawer({
  open,
  filename,
  entries,
  onToggleEntry,
  onToggleAll,
  onConfirmSend,
  onCancel,
}: RedactionDrawerProps) {
  const enabledCount = entries.filter((e) => e.enabled).length;

  return (
    <AnimatePresence>
      {open && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-end sm:items-stretch"
          role="dialog"
          aria-modal="true"
          aria-label="Redaction Preview Drawer"
        >
          {/* Backdrop */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onCancel}
            className="absolute inset-0 bg-black/55 backdrop-blur-xs"
          />

          {/* Slide-over drawer */}
          <motion.aside
            initial={{ x: "100%" }}
            animate={{ x: 0 }}
            exit={{ x: "100%" }}
            transition={NP_SPRING}
            className="relative z-10 flex h-full w-full max-w-md flex-col border-l border-border bg-surface shadow-2xl"
          >
            {/* Header */}
            <div className="flex items-start justify-between gap-3 border-b border-border bg-surface-elevated px-5 py-4">
              <div className="flex items-start gap-2.5">
                <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-success/35 bg-success/10 text-success">
                  <ShieldCheck className="h-4 w-4" />
                </div>
                <div>
                  <h2 className="text-sm font-semibold text-ink">
                    Redaction Preview
                  </h2>
                  <p className="mt-0.5 font-mono text-[11px] text-ink-muted">
                    {filename}
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={onCancel}
                aria-label="Close redaction drawer"
                className="rounded-lg p-1 text-ink-muted transition hover:bg-surface hover:text-ink"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Info banner */}
            <div className="border-b border-border bg-canvas/60 px-5 py-3 text-xs leading-relaxed text-ink-muted">
              <div className="flex items-center gap-1.5 font-medium text-ink">
                <Lock className="h-3.5 w-3.5 text-success" />
                <span>Client-side masking active</span>
              </div>
              <p className="mt-1">
                Checked items are replaced with reversible tokens (e.g.{" "}
                <span className="font-mono text-ink">[PERSON_1]</span>) before
                any text leaves your browser, then restored locally in your
                results.
              </p>
            </div>

            {/* Bulk toggles */}
            {entries.length > 0 && (
              <div className="flex items-center justify-between border-b border-border px-5 py-2.5 text-xs">
                <span className="font-mono text-ink-muted">
                  {enabledCount} of {entries.length} masked
                </span>
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => onToggleAll(true)}
                    className="font-medium text-accent transition hover:underline"
                  >
                    Mask all
                  </button>
                  <button
                    type="button"
                    onClick={() => onToggleAll(false)}
                    className="text-ink-muted transition hover:text-ink"
                  >
                    Clear all
                  </button>
                </div>
              </div>
            )}

            {/* Detected PII items list */}
            <div className="np-scroll flex-1 overflow-auto p-4 space-y-2">
              {entries.length === 0 ? (
                <div className="rounded-xl border border-border bg-canvas p-5 text-center text-xs text-ink-muted">
                  No common PII patterns (names, PAN/SSN/Aadhaar, phone, email,
                  case numbers) were detected in this PDF. You can proceed
                  safely.
                </div>
              ) : (
                entries.map((entry) => (
                  <button
                    key={entry.id}
                    type="button"
                    onClick={() => onToggleEntry(entry.id)}
                    className={`flex w-full items-start gap-3 rounded-xl border p-3 text-left transition ${
                      entry.enabled
                        ? "border-success/35 bg-success/5 hover:border-success/55"
                        : "border-border bg-canvas opacity-70 hover:opacity-100"
                    }`}
                  >
                    <span
                      className={`mt-0.5 flex h-4.5 w-4.5 shrink-0 items-center justify-center rounded border transition ${
                        entry.enabled
                          ? "border-success bg-success text-white"
                          : "border-ink-muted/50 bg-transparent text-transparent"
                      }`}
                      style={{ width: 18, height: 18 }}
                    >
                      <Check className="h-3 w-3" />
                    </span>

                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="rounded bg-surface-elevated px-1.5 py-0.5 font-mono text-[11px] font-semibold text-accent">
                          {entry.token}
                        </span>
                        <span className="text-[10px] uppercase tracking-wider text-ink-muted">
                          {CATEGORY_LABEL[entry.category]} · p.{" "}
                          {entry.pageNumbers.join(", ")}
                        </span>
                      </div>
                      <p className="mt-1.5 truncate font-mono text-xs text-ink">
                        {entry.originalValue}
                      </p>
                    </div>
                  </button>
                ))
              )}
            </div>

            {/* Footer actions */}
            <div className="flex items-center justify-end gap-2.5 border-t border-border bg-surface-elevated px-5 py-3.5">
              <button
                type="button"
                onClick={onCancel}
                className="rounded-lg border border-border bg-surface px-4 py-2 text-xs font-medium text-ink-muted transition hover:text-ink"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={onConfirmSend}
                className="inline-flex items-center gap-1.5 rounded-lg bg-accent px-4 py-2 text-xs font-medium text-white transition hover:opacity-90"
              >
                <Send className="h-3.5 w-3.5" />
                <span>
                  {enabledCount > 0
                    ? `Send Redacted (${enabledCount} masked)`
                    : "Continue to Analysis"}
                </span>
              </button>
            </div>
          </motion.aside>
        </div>
      )}
    </AnimatePresence>
  );
}
