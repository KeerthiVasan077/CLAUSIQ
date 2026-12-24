"use client";

import { useEffect, useState } from "react";
import { motion, useReducedMotion } from "framer-motion";
import { Document, Page, pdfjs } from "react-pdf";
import { Check, ChevronRight, FileText, Loader2, ScanLine } from "lucide-react";
import { NP_SPRING } from "@/lib/motion";

import "react-pdf/dist/Page/AnnotationLayer.css";
import "react-pdf/dist/Page/TextLayer.css";

pdfjs.GlobalWorkerOptions.workerSrc = `https://unpkg.com/pdfjs-dist@${pdfjs.version}/build/pdf.worker.min.mjs`;

const TELEMETRY_STEPS = [
  "Reading Pages",
  "Extracting Clauses",
  "Verifying Deadlines",
] as const;

interface ScannerOverlayProps {
  previewUrl: string | null;
  filename: string;
  label: string;
}

export function ScannerOverlay({
  previewUrl,
  filename,
  label,
}: ScannerOverlayProps) {
  const prefersReducedMotion = useReducedMotion();
  const [activeStep, setActiveStep] = useState(0);

  useEffect(() => {
    const t1 = window.setTimeout(() => setActiveStep(1), 650);
    const t2 = window.setTimeout(() => setActiveStep(2), 1450);
    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
    };
  }, [previewUrl, filename]);

  return (
    <motion.div
      layoutId="workspace-shell"
      transition={NP_SPRING}
      className="mx-auto flex w-full max-w-4xl flex-1 flex-col items-center justify-center px-4 py-8 sm:px-6"
    >
      <div className="w-full overflow-hidden rounded-2xl border border-border bg-surface shadow-2xl">
        {/* Top status strip */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border bg-surface-elevated px-5 py-3">
          <div className="flex min-w-0 items-center gap-2.5">
            <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-indigo-500/30 bg-indigo-500/10 text-indigo-400">
              <ScanLine className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <p className="truncate text-xs font-semibold text-ink">{label}</p>
              <p className="truncate font-mono text-[11px] text-ink-muted">
                {filename}
              </p>
            </div>
          </div>

          {/* Live telemetry step pills */}
          <div
            className="flex flex-wrap items-center gap-1.5"
            aria-label="Extraction progress"
          >
            {TELEMETRY_STEPS.map((step, idx) => {
              const isDone = idx < activeStep;
              const isCurrent = idx === activeStep;
              return (
                <div key={step} className="flex items-center gap-1.5">
                  <motion.span
                    initial={{ opacity: 0.5, scale: 0.96 }}
                    animate={{
                      opacity: isDone || isCurrent ? 1 : 0.45,
                      scale: isCurrent ? 1.02 : 1,
                    }}
                    transition={NP_SPRING}
                    className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-medium ${
                      isDone
                        ? "border-success/35 bg-success/10 text-success"
                        : isCurrent
                          ? "border-indigo-500/50 bg-indigo-500/15 text-indigo-400"
                          : "border-border bg-surface text-ink-muted"
                    }`}
                  >
                    {isDone ? (
                      <Check className="h-3 w-3" />
                    ) : isCurrent ? (
                      <Loader2 className="h-3 w-3 animate-spin" />
                    ) : (
                      <span className="h-1.5 w-1.5 rounded-full bg-ink-muted/50" />
                    )}
                    <span>{step}</span>
                  </motion.span>
                  {idx < TELEMETRY_STEPS.length - 1 && (
                    <ChevronRight className="h-3 w-3 text-ink-muted/50" />
                  )}
                </div>
              );
            })}
          </div>
        </div>

        {/* First PDF page preview + animated vertical scanner beam */}
        <div className="relative flex min-h-[400px] items-center justify-center overflow-hidden bg-canvas px-4 py-8">
          <div className="relative overflow-hidden rounded-lg border border-border bg-white shadow-xl">
            {previewUrl ? (
              /\.(jpe?g|png|webp)$/i.test(filename) ? (
                <img
                  src={previewUrl}
                  alt={`Preview of ${filename}`}
                  className="max-h-[420px] w-[310px] object-contain"
                />
              ) : (
                <Document
                  file={previewUrl}
                  loading={
                    <div className="flex h-[380px] w-[294px] flex-col items-center justify-center gap-2 bg-surface-elevated text-xs text-ink-muted">
                      <FileText className="h-8 w-8 text-indigo-400/70" />
                      <span>Preparing page 1 preview…</span>
                    </div>
                  }
                  error={
                    <div className="flex h-[380px] w-[294px] flex-col items-center justify-center gap-2 bg-surface-elevated text-xs text-ink-muted">
                      <FileText className="h-8 w-8 text-indigo-400/70" />
                      <span>Scanning PDF content…</span>
                    </div>
                  }
                >
                  <Page
                    pageNumber={1}
                    width={310}
                    renderTextLayer={false}
                    renderAnnotationLayer={false}
                  />
                </Document>
              )
            ) : (
              <div className="flex h-[380px] w-[294px] flex-col items-center justify-center gap-2 bg-surface-elevated text-xs text-ink-muted">
                <FileText className="h-8 w-8 text-indigo-400/70" />
                <span>Scanning PDF content…</span>
              </div>
            )}

            {/* Subtle grid shimmer overlay */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 bg-gradient-to-b from-indigo-500/[0.06] via-transparent to-indigo-500/[0.06]"
            />

            {/* Animated vertical laser / shimmer scan beam */}
            {!prefersReducedMotion && (
              <motion.div
                aria-hidden="true"
                initial={{ top: "-8%" }}
                animate={{ top: "102%" }}
                transition={{
                  duration: 2.1,
                  repeat: Infinity,
                  repeatType: "reverse",
                  ease: "easeInOut",
                }}
                className="pointer-events-none absolute inset-x-0 z-20"
              >
                {/* Trailing vertical shimmer wash */}
                <div className="h-14 w-full -translate-y-full bg-gradient-to-t from-indigo-500/25 via-indigo-400/10 to-transparent" />
                {/* Sharp laser line */}
                <div className="h-[2px] w-full bg-gradient-to-r from-transparent via-indigo-400 to-transparent shadow-[0_0_18px_3px_rgba(99,102,241,0.75)]" />
                {/* Soft forward glow */}
                <div className="h-6 w-full bg-gradient-to-b from-indigo-500/20 to-transparent" />
              </motion.div>
            )}

            {/* Corner reticles */}
            <span className="pointer-events-none absolute left-2 top-2 h-4 w-4 border-l-2 border-t-2 border-indigo-500/80" />
            <span className="pointer-events-none absolute right-2 top-2 h-4 w-4 border-r-2 border-t-2 border-indigo-500/80" />
            <span className="pointer-events-none absolute bottom-2 left-2 h-4 w-4 border-b-2 border-l-2 border-indigo-500/80" />
            <span className="pointer-events-none absolute bottom-2 right-2 h-4 w-4 border-b-2 border-r-2 border-indigo-500/80" />
          </div>
        </div>

        {/* Bottom Loading Animation Strip */}
        <div className="border-t border-border bg-surface-elevated px-5 py-3">
          <div className="flex items-center justify-between gap-2 text-xs text-ink-muted">
            <span className="inline-flex items-center gap-2 font-medium text-ink">
              <Loader2 className="h-3.5 w-3.5 animate-spin text-indigo-400" />
              <span>
                {TELEMETRY_STEPS[activeStep]} — analyzing document details…
              </span>
            </span>
            <span className="font-mono text-[11px] text-indigo-400">
              {activeStep === 0 ? "30%" : activeStep === 1 ? "65%" : "90%"}
            </span>
          </div>
          <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-surface">
            <motion.div
              className="h-full w-1/3 rounded-full bg-gradient-to-r from-indigo-500 via-sky-400 to-indigo-500"
              initial={{ x: "-100%" }}
              animate={prefersReducedMotion ? { x: "100%" } : { x: ["-100%", "300%"] }}
              transition={
                prefersReducedMotion
                  ? { duration: 0 }
                  : { duration: 1.4, repeat: Infinity, ease: "easeInOut" }
              }
            />
          </div>
        </div>
      </div>
    </motion.div>
  );
}
