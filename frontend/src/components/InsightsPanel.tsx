"use client";

import { useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  AlertTriangle,
  CalendarClock,
  CalendarPlus,
  ChevronDown,
  ChevronRight,
  FileCheck2,
  ListChecks,
  Loader2,
  Printer,
  Scale,
} from "lucide-react";
import type { SupportedLanguage } from "@/lib/api";
import type { ActiveCitation } from "@/lib/citationMatch";
import { generateDeadlinesIcs, triggerIcsDownload } from "@/lib/icsExport";
import { CASCADE_CONTAINER, NP_SPRING } from "@/lib/motion";
import type { AnalysisResponse } from "@/lib/types";
import { CitationBadge } from "./CitationBadge";
import { SpotlightCard } from "./SpotlightCard";

type SectionFilter = "all" | "deadlines" | "watchouts" | "checklist";

const FILTER_TABS: { id: SectionFilter; label: string }[] = [
  { id: "all", label: "All" },
  { id: "deadlines", label: "Deadlines" },
  { id: "watchouts", label: "Watchouts" },
  { id: "checklist", label: "Checklist" },
];

export interface TranslatedOverlay {
  summary: string;
  watchouts: string[];
  action_checklist: string[];
}

interface InsightsPanelProps {
  analysis: AnalysisResponse;
  currentPage: number;
  activeCitation: ActiveCitation | null;
  language: SupportedLanguage;
  translated: TranslatedOverlay | null;
  isTranslating: boolean;
  translationError: string | null;
  onSelectCitation: (citation: Omit<ActiveCitation, "triggeredAt">) => void;
}

function QuoteDisclosure({
  quote,
  pageNumber,
}: {
  quote: string;
  pageNumber: number;
}) {
  const [open, setOpen] = useState(false);
  return (
    <div className="mt-2.5 np-no-print" onClick={(e) => e.stopPropagation()}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="inline-flex items-center gap-1 text-[11px] font-medium text-ink-muted transition hover:text-ink"
      >
        {open ? (
          <ChevronDown className="h-3 w-3" />
        ) : (
          <ChevronRight className="h-3 w-3" />
        )}
        <span>
          {open ? "Hide exact quote" : `View exact quote (p. ${pageNumber})`}
        </span>
      </button>
      <AnimatePresence initial={false}>
        {open && (
          <motion.blockquote
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: "auto" }}
            exit={{ opacity: 0, height: 0 }}
            transition={{ duration: 0.2 }}
            className="mt-1.5 overflow-hidden rounded-md border-l-2 border-indigo-500/60 bg-surface-elevated px-3 py-2 font-mono text-[11px] leading-relaxed text-ink-muted"
          >
            &ldquo;{quote}&rdquo;
          </motion.blockquote>
        )}
      </AnimatePresence>
    </div>
  );
}

/** Spring-drawn SVG checkmark path */
function SpringCheckmark({ checked }: { checked: boolean }) {
  return (
    <span
      className={`mt-0.5 flex shrink-0 items-center justify-center rounded-[5px] border transition-colors ${
        checked
          ? "border-success bg-success/15 text-success"
          : "border-ink-muted/40 bg-transparent text-transparent"
      }`}
      style={{ width: 18, height: 18 }}
    >
      <svg
        viewBox="0 0 16 16"
        className="h-3 w-3"
        fill="none"
        stroke="currentColor"
        strokeWidth={2.2}
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <motion.path
          d="M3.2 8.4L6.4 11.6L12.8 4.8"
          initial={false}
          animate={{
            pathLength: checked ? 1 : 0,
            opacity: checked ? 1 : 0,
          }}
          transition={NP_SPRING}
        />
      </svg>
    </span>
  );
}

export function InsightsPanel({
  analysis,
  currentPage,
  activeCitation,
  language,
  translated,
  isTranslating,
  translationError,
  onSelectCitation,
}: InsightsPanelProps) {
  const { extraction, document: doc, meta } = analysis;
  const [checkedSteps, setCheckedSteps] = useState<Record<number, boolean>>({});
  const [filter, setFilter] = useState<SectionFilter>("all");
  const [exportNotice, setExportNotice] = useState<string | null>(null);

  const displaySummary =
    language !== "en" && translated ? translated.summary : extraction.summary;
  const displayWatchouts = extraction.watchouts.map((item, idx) => ({
    ...item,
    warning:
      language !== "en" && translated?.watchouts[idx]
        ? translated.watchouts[idx]
        : item.warning,
  }));
  const displayChecklist = extraction.action_checklist.map((step, idx) =>
    language !== "en" && translated?.action_checklist[idx]
      ? translated.action_checklist[idx]
      : step
  );

  const toggleStep = (index: number) => {
    setCheckedSteps((prev) => ({ ...prev, [index]: !prev[index] }));
  };

  const completedCount = displayChecklist.filter(
    (_, idx) => checkedSteps[idx]
  ).length;

  const showSection = (name: SectionFilter | "docs" | "rules" | "summary") => {
    if (filter === "all") return true;
    return filter === name;
  };

  const cite = (
    id: string,
    pageNumber: number,
    exactQuote: string,
    tone: "indigo" | "amber" = "indigo"
  ) => {
    onSelectCitation({ id, pageNumber, exactQuote, tone });
  };

  const handleDownloadIcs = () => {
    const { icsContent, eventCount, skippedCount } = generateDeadlinesIcs(
      doc.filename,
      extraction.deadlines
    );
    if (eventCount === 0) {
      setExportNotice("No parseable calendar dates found to export.");
    } else {
      triggerIcsDownload(doc.filename, icsContent);
      const skippedText =
        skippedCount > 0 ? ` (${skippedCount} relative deadline skipped)` : "";
      setExportNotice(
        `Exported ${eventCount} reminder events (T-7 & T-2 days)${skippedText}.`
      );
    }
    window.setTimeout(() => setExportNotice(null), 4500);
  };

  const handlePrint = () => {
    setFilter("all");
    window.setTimeout(() => window.print(), 60);
  };

  const checklistItems = displayChecklist.map((step, idx) => ({
    step,
    idx,
    done: Boolean(checkedSteps[idx]),
  }));
  const orderedChecklist = [
    ...checklistItems.filter((item) => !item.done),
    ...checklistItems.filter((item) => item.done),
  ];

  return (
    <section
      aria-label="Extracted Notice Insights"
      className="np-print-panel flex h-full min-h-0 flex-col bg-canvas"
    >
      {/* Print-only 1-page office-visit header */}
      <div className="np-print-only mb-4 border-b border-gray-300 pb-3">
        <div className="flex items-baseline justify-between gap-4">
          <h1 className="text-lg font-bold text-gray-900">
            NoticePlain — Office-Visit Action Sheet
          </h1>
          <span className="font-mono text-xs text-gray-600">
            {doc.filename} · {doc.page_count} pages
          </span>
        </div>
        <p className="mt-1 text-[11px] text-gray-600">
          Informational tool only — not legal or tax advice. Bring the original
          notice and verify every date and form number.
        </p>
      </div>

      {/* Insights Subheader + Exports */}
      <div className="np-no-print flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-border bg-surface px-4 py-2">
        <div className="flex items-center gap-2 text-xs font-medium text-ink">
          <span>Extracted Insights</span>
          <span className="rounded border border-border bg-surface-elevated px-1.5 py-0.5 font-mono text-[10px] text-ink-muted">
            {doc.page_count} {doc.page_count === 1 ? "page" : "pages"}
          </span>
          {meta.used_fallback_fixture ? (
            <span className="rounded-md border border-warning/30 bg-warning/10 px-2 py-0.5 font-mono text-[10px] text-warning">
              Sample fixture
            </span>
          ) : (
            <span className="rounded-md border border-success/30 bg-success/10 px-2 py-0.5 font-mono text-[10px] text-success">
              {meta.provider} · {meta.model}
            </span>
          )}
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={handleDownloadIcs}
            title="Download T-7 and T-2 day calendar reminders (.ics)"
            className="inline-flex items-center gap-1.5 rounded-md border border-border bg-surface-elevated px-2.5 py-1 text-[11px] font-medium text-ink transition hover:border-accent/50 hover:text-accent"
          >
            <CalendarPlus className="h-3.5 w-3.5" />
            <span>Download .ics</span>
          </button>

          <button
            type="button"
            onClick={handlePrint}
            title="Print a clean 1-page office-visit checklist"
            className="inline-flex items-center gap-1.5 rounded-md border border-border bg-surface-elevated px-2.5 py-1 text-[11px] font-medium text-ink transition hover:border-accent/50 hover:text-accent"
          >
            <Printer className="h-3.5 w-3.5" />
            <span>Print Checklist</span>
          </button>
        </div>
      </div>

      {/* layoutId Sliding Pill Section Filter Bar */}
      <div className="np-no-print flex shrink-0 items-center justify-between gap-2 border-b border-border bg-surface/60 px-4 py-2">
        <div
          role="tablist"
          aria-label="Filter insights sections"
          className="inline-flex items-center gap-1 rounded-lg border border-border bg-surface-elevated p-0.5"
        >
          {FILTER_TABS.map((tab) => {
            const active = filter === tab.id;
            const count =
              tab.id === "deadlines"
                ? extraction.deadlines.length
                : tab.id === "watchouts"
                  ? extraction.watchouts.length
                  : tab.id === "checklist"
                    ? extraction.action_checklist.length
                    : null;

            return (
              <button
                key={tab.id}
                role="tab"
                type="button"
                aria-selected={active}
                onClick={() => setFilter(tab.id)}
                className={`relative rounded-md px-3 py-1 text-xs font-medium transition-colors ${
                  active ? "text-ink" : "text-ink-muted hover:text-ink"
                }`}
              >
                {active && (
                  <motion.span
                    layoutId="insights-filter-pill"
                    transition={NP_SPRING}
                    className="absolute inset-0 rounded-md border border-border bg-surface shadow-sm"
                  />
                )}
                <span className="relative z-10 inline-flex items-center gap-1.5">
                  <span>{tab.label}</span>
                  {count !== null && (
                    <span className="font-mono text-[10px] text-ink-muted">
                      {count}
                    </span>
                  )}
                </span>
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-2 text-[11px] text-ink-muted">
          {isTranslating ? (
            <span className="inline-flex items-center gap-1 text-accent">
              <Loader2 className="h-3 w-3 animate-spin" />
              <span>Translating…</span>
            </span>
          ) : (
            <span className="hidden sm:inline">
              Click any card to spotlight on PDF
            </span>
          )}
        </div>
      </div>

      {/* Inline status banners */}
      <AnimatePresence>
        {exportNotice && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: "auto" }}
            exit={{ opacity: 0, height: 0 }}
            className="np-no-print shrink-0 overflow-hidden border-b border-success/25 bg-success/10 px-4 py-1.5 text-xs text-success"
          >
            {exportNotice}
          </motion.div>
        )}
        {translationError && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: "auto" }}
            exit={{ opacity: 0, height: 0 }}
            className="np-no-print shrink-0 overflow-hidden border-b border-warning/30 bg-warning/10 px-4 py-1.5 text-xs text-warning"
          >
            {translationError}
          </motion.div>
        )}
      </AnimatePresence>

      {/* Scrollable Insights Body with Staggered Cascade Reveal */}
      <div className="np-scroll np-print-scroll flex-1 overflow-auto p-4 sm:p-6">
        <motion.div
          key={filter}
          variants={CASCADE_CONTAINER}
          initial="hidden"
          animate="visible"
          className="space-y-5 pb-4"
        >
          {/* 1. Plain-Language Summary */}
          {showSection("summary") && (
            <SpotlightCard className="p-4 sm:p-5" tone="indigo">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-xs font-semibold uppercase tracking-wider text-accent">
                  Plain-Language Summary
                </h2>
                {language !== "en" && (
                  <span className="rounded border border-border bg-surface-elevated px-1.5 py-0.5 font-mono text-[10px] uppercase text-ink-muted">
                    {language}
                  </span>
                )}
              </div>
              <AnimatePresence mode="wait">
                <motion.p
                  key={`${language}-summary`}
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.18 }}
                  className="mt-2.5 text-sm leading-relaxed text-ink"
                >
                  {displaySummary}
                </motion.p>
              </AnimatePresence>
            </SpotlightCard>
          )}

          {/* 2. Deadlines */}
          {showSection("deadlines") && (
            <div className="space-y-2.5">
              <div className="flex items-center gap-2">
                <CalendarClock className="h-4 w-4 text-danger" />
                <h2 className="text-sm font-semibold text-ink">
                  Key Deadlines
                </h2>
                <span className="font-mono text-xs text-ink-muted">
                  ({extraction.deadlines.length})
                </span>
              </div>

              {extraction.deadlines.length === 0 ? (
                <div className="rounded-xl border border-border bg-surface p-4 text-xs text-ink-muted">
                  No explicit deadlines found in this document.
                </div>
              ) : (
                <div className="space-y-2.5">
                  {extraction.deadlines.map((item, idx) => {
                    const id = `deadline-${idx}`;
                    const isCited = activeCitation?.id === id;
                    return (
                      <SpotlightCard
                        key={`${item.date}-${idx}`}
                        interactive
                        tone="indigo"
                        active={isCited}
                        className="p-4"
                        ariaLabel={`Jump to deadline on page ${item.page_number}`}
                        onClick={() =>
                          cite(id, item.page_number, item.exact_quote, "indigo")
                        }
                      >
                        <div className="flex items-start justify-between gap-3">
                          <span className="inline-flex rounded-md border border-danger/30 bg-danger/10 px-2 py-0.5 font-mono text-xs font-medium text-danger">
                            {item.date}
                          </span>
                          <div onClick={(e) => e.stopPropagation()} className="np-no-print">
                            <CitationBadge
                              pageNumber={item.page_number}
                              active={
                                isCited || currentPage === item.page_number
                              }
                              onJump={() =>
                                cite(
                                  id,
                                  item.page_number,
                                  item.exact_quote,
                                  "indigo"
                                )
                              }
                            />
                          </div>
                        </div>
                        <p className="mt-2.5 text-sm font-medium leading-snug text-ink">
                          {item.action}
                        </p>
                        <p className="mt-1.5 text-xs leading-relaxed text-ink-muted">
                          <span className="font-semibold text-ink/80">
                            If missed:
                          </span>{" "}
                          {item.consequence_if_missed}
                        </p>
                        <QuoteDisclosure
                          quote={item.exact_quote}
                          pageNumber={item.page_number}
                        />
                      </SpotlightCard>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* 3. Required Documents */}
          {showSection("docs") && (
            <div className="space-y-2.5">
              <div className="flex items-center gap-2">
                <FileCheck2 className="h-4 w-4 text-accent" />
                <h2 className="text-sm font-semibold text-ink">
                  Required Documents
                </h2>
                <span className="font-mono text-xs text-ink-muted">
                  ({extraction.required_documents.length})
                </span>
              </div>

              {extraction.required_documents.length === 0 ? (
                <div className="rounded-xl border border-border bg-surface p-4 text-xs text-ink-muted">
                  No specific documents listed as required.
                </div>
              ) : (
                <div className="space-y-2.5">
                  {extraction.required_documents.map((docItem, idx) => {
                    const id = `doc-${idx}`;
                    const isCited = activeCitation?.id === id;
                    return (
                      <SpotlightCard
                        key={`${docItem.doc_name}-${idx}`}
                        interactive
                        tone="indigo"
                        active={isCited}
                        className="p-4"
                        ariaLabel={`Jump to document on page ${docItem.page_number}`}
                        onClick={() =>
                          cite(
                            id,
                            docItem.page_number,
                            docItem.exact_quote,
                            "indigo"
                          )
                        }
                      >
                        <div className="flex items-start justify-between gap-3">
                          <h3 className="text-sm font-medium text-ink">
                            {docItem.doc_name}
                          </h3>
                          <div onClick={(e) => e.stopPropagation()} className="np-no-print">
                            <CitationBadge
                              pageNumber={docItem.page_number}
                              active={
                                isCited || currentPage === docItem.page_number
                              }
                              onJump={() =>
                                cite(
                                  id,
                                  docItem.page_number,
                                  docItem.exact_quote,
                                  "indigo"
                                )
                              }
                            />
                          </div>
                        </div>
                        <p className="mt-1.5 text-xs leading-relaxed text-ink-muted">
                          {docItem.notes}
                        </p>
                        <QuoteDisclosure
                          quote={docItem.exact_quote}
                          pageNumber={docItem.page_number}
                        />
                      </SpotlightCard>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* 4. Eligibility & Rules */}
          {showSection("rules") && (
            <div className="space-y-2.5">
              <div className="flex items-center gap-2">
                <Scale className="h-4 w-4 text-accent" />
                <h2 className="text-sm font-semibold text-ink">
                  Eligibility &amp; Rules
                </h2>
                <span className="font-mono text-xs text-ink-muted">
                  ({extraction.eligibility_or_rules.length})
                </span>
              </div>

              {extraction.eligibility_or_rules.length === 0 ? (
                <div className="rounded-xl border border-border bg-surface p-4 text-xs text-ink-muted">
                  No eligibility rules or thresholds extracted.
                </div>
              ) : (
                <div className="space-y-2.5">
                  {extraction.eligibility_or_rules.map((item, idx) => {
                    const id = `rule-${idx}`;
                    const isCited = activeCitation?.id === id;
                    return (
                      <SpotlightCard
                        key={idx}
                        interactive
                        tone="indigo"
                        active={isCited}
                        className="p-4"
                        ariaLabel={`Jump to rule on page ${item.page_number}`}
                        onClick={() =>
                          cite(id, item.page_number, item.exact_quote, "indigo")
                        }
                      >
                        <div className="flex items-start justify-between gap-3">
                          <p className="text-sm leading-snug text-ink">
                            {item.rule}
                          </p>
                          <div onClick={(e) => e.stopPropagation()} className="np-no-print">
                            <CitationBadge
                              pageNumber={item.page_number}
                              active={
                                isCited || currentPage === item.page_number
                              }
                              onJump={() =>
                                cite(
                                  id,
                                  item.page_number,
                                  item.exact_quote,
                                  "indigo"
                                )
                              }
                            />
                          </div>
                        </div>
                        <p className="mt-2 rounded-md border border-border bg-surface-elevated px-3 py-2 text-xs text-ink-muted">
                          <span className="font-semibold text-ink">
                            Check yourself:
                          </span>{" "}
                          {item.status_check_question}
                        </p>
                        <QuoteDisclosure
                          quote={item.exact_quote}
                          pageNumber={item.page_number}
                        />
                      </SpotlightCard>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* 5. Watchouts */}
          {showSection("watchouts") && (
            <div className="space-y-2.5">
              <div className="flex items-center gap-2">
                <AlertTriangle className="h-4 w-4 text-warning" />
                <h2 className="text-sm font-semibold text-ink">Watchouts</h2>
                <span className="font-mono text-xs text-ink-muted">
                  ({displayWatchouts.length})
                </span>
              </div>

              {displayWatchouts.length === 0 ? (
                <div className="rounded-xl border border-border bg-surface p-4 text-xs text-ink-muted">
                  No major watchouts or warnings flagged.
                </div>
              ) : (
                <div className="space-y-2.5">
                  {displayWatchouts.map((item, idx) => {
                    const id = `watchout-${idx}`;
                    const isCited = activeCitation?.id === id;
                    return (
                      <SpotlightCard
                        key={idx}
                        interactive
                        tone="amber"
                        active={isCited}
                        className="p-4"
                        ariaLabel={`Jump to watchout on page ${item.page_number}`}
                        onClick={() =>
                          cite(id, item.page_number, item.exact_quote, "amber")
                        }
                      >
                        <div className="flex items-start justify-between gap-3">
                          <AnimatePresence mode="wait">
                            <motion.p
                              key={`${language}-watchout-${idx}`}
                              initial={{ opacity: 0 }}
                              animate={{ opacity: 1 }}
                              exit={{ opacity: 0 }}
                              transition={{ duration: 0.16 }}
                              className="text-sm leading-snug text-ink"
                            >
                              {item.warning}
                            </motion.p>
                          </AnimatePresence>
                          <div onClick={(e) => e.stopPropagation()} className="np-no-print">
                            <CitationBadge
                              pageNumber={item.page_number}
                              active={
                                isCited || currentPage === item.page_number
                              }
                              onJump={() =>
                                cite(
                                  id,
                                  item.page_number,
                                  item.exact_quote,
                                  "amber"
                                )
                              }
                            />
                          </div>
                        </div>
                        <QuoteDisclosure
                          quote={item.exact_quote}
                          pageNumber={item.page_number}
                        />
                      </SpotlightCard>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* 6. Action Checklist (spring-drawn SVG checkmark + layout reflow) */}
          {showSection("checklist") && (
            <div className="space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <ListChecks className="h-4 w-4 text-success" />
                  <h2 className="text-sm font-semibold text-ink">
                    Action Checklist
                  </h2>
                </div>
                <span className="font-mono text-xs text-ink-muted">
                  {completedCount}/{displayChecklist.length} done
                </span>
              </div>

              <SpotlightCard className="divide-y divide-border overflow-hidden">
                {orderedChecklist.length === 0 ? (
                  <div className="p-4 text-xs text-ink-muted">
                    No action steps generated.
                  </div>
                ) : (
                  orderedChecklist.map(({ step, idx, done }) => (
                    <motion.button
                      key={idx}
                      layout
                      transition={NP_SPRING}
                      type="button"
                      onClick={() => toggleStep(idx)}
                      className={`flex w-full items-start gap-3 px-4 py-3 text-left transition-colors ${
                        done
                          ? "bg-surface-elevated/35"
                          : "hover:bg-surface-elevated/60"
                      }`}
                    >
                      <SpringCheckmark checked={done} />
                      <AnimatePresence mode="wait">
                        <motion.span
                          key={`${language}-step-${idx}`}
                          initial={{ opacity: 0 }}
                          animate={{ opacity: 1 }}
                          exit={{ opacity: 0 }}
                          transition={{ duration: 0.16 }}
                          className={`text-sm leading-relaxed transition-colors ${
                            done ? "text-ink-muted line-through" : "text-ink"
                          }`}
                        >
                          <span className="mr-1.5 font-mono text-xs text-ink-muted">
                            {idx + 1}.
                          </span>
                          {step}
                        </motion.span>
                      </AnimatePresence>
                    </motion.button>
                  ))
                )}
              </SpotlightCard>
            </div>
          )}
        </motion.div>
      </div>
    </section>
  );
}
