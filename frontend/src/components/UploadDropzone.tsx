"use client";

import { useRef, useState } from "react";
import { motion } from "framer-motion";
import {
  AlertCircle,
  FileText,
  Loader2,
  Server,
  ShieldCheck,
  Sparkles,
  Upload,
} from "lucide-react";
import { NP_SPRING } from "@/lib/motion";
import type { HealthResponse } from "@/lib/types";

interface UploadDropzoneProps {
  onFileSelected: (file: File) => void;
  onLoadSample: () => void;
  privacyMode: boolean;
  onTogglePrivacyMode: () => void;
  isLoading: boolean;
  loadingLabel: string;
  error: string | null;
  health: HealthResponse | null;
  healthError: string | null;
}

export function UploadDropzone({
  onFileSelected,
  onLoadSample,
  privacyMode,
  onTogglePrivacyMode,
  isLoading,
  loadingLabel,
  error,
  health,
  healthError,
}: UploadDropzoneProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [isDragging, setIsDragging] = useState(false);

  const handleFiles = (files: FileList | null) => {
    if (!files || files.length === 0 || isLoading) return;
    const file = files[0];
    onFileSelected(file);
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
    handleFiles(e.dataTransfer.files);
  };

  return (
    <main className="flex flex-1 flex-col items-center justify-center px-4 py-12 sm:px-6">
      <motion.div
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.25, ease: "easeOut" }}
        className="w-full max-w-2xl"
      >
        {/* Hero copy */}
        <div className="mb-8 text-center">
          <h2 className="text-2xl font-semibold tracking-tight text-ink sm:text-3xl">
            Turn dense notices into clear next steps.
          </h2>
          <p className="mx-auto mt-3 max-w-xl text-sm leading-relaxed text-ink-muted sm:text-base">
            Upload a government letter, tax notice, receipt, or compliance circular.
            CLAUSIQ parses every page locally with exact citations and
            extracts deadlines, required documents, rules, and watchouts.
          </p>
        </div>

        {/* Dropzone card (shared layoutId morphs into split-screen workspace) */}
        <motion.div
          layoutId="workspace-shell"
          transition={NP_SPRING}
          onDragOver={(e) => {
            e.preventDefault();
            if (!isLoading) setIsDragging(true);
          }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={handleDrop}
          className={`relative rounded-xl border p-8 text-center transition sm:p-12 ${
            isDragging
              ? "border-accent bg-accent-soft"
              : "border-dashed border-border bg-surface hover:border-accent/40"
          }`}
        >
          <input
            ref={inputRef}
            type="file"
            accept="application/pdf,.pdf,image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp"
            className="hidden"
            onChange={(e) => {
              handleFiles(e.target.files);
              e.target.value = "";
            }}
          />

          <div className="mx-auto mb-5 flex h-12 w-12 items-center justify-center rounded-xl border border-border bg-surface-elevated text-accent">
            {isLoading ? (
              <Loader2 className="h-6 w-6 animate-spin" />
            ) : (
              <Upload className="h-6 w-6" />
            )}
          </div>

          {isLoading ? (
            <div>
              <p className="text-sm font-medium text-ink">{loadingLabel}</p>
              <p className="mt-1.5 text-xs text-ink-muted">
                Extracting page coordinates and structured JSON schema…
              </p>
            </div>
          ) : (
            <>
              <p className="text-base font-medium text-ink">
                Drop your PDF or image here
              </p>
              <p className="mt-1.5 text-xs text-ink-muted">
                PDF, JPG, PNG, or WEBP · Local PyMuPDF + OCR parsing · Strict JSON
                extraction
              </p>

              <div className="mt-6 flex flex-col items-center justify-center gap-3 sm:flex-row">
                <button
                  type="button"
                  onClick={() => inputRef.current?.click()}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-accent px-5 py-2.5 text-sm font-medium text-white transition hover:opacity-90 sm:w-auto"
                >
                  <FileText className="h-4 w-4" />
                  <span>Choose PDF or Image</span>
                </button>

                <button
                  type="button"
                  onClick={onLoadSample}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-lg border border-border bg-surface-elevated px-5 py-2.5 text-sm font-medium text-ink transition hover:border-accent/50 hover:text-accent sm:w-auto"
                >
                  <Sparkles className="h-4 w-4" />
                  <span>Load Sample Notice</span>
                </button>
              </div>

              {/* Privacy Redaction Mode Toggle */}
              <div className="mt-6 flex items-center justify-center">
                <button
                  type="button"
                  role="switch"
                  aria-checked={privacyMode}
                  onClick={onTogglePrivacyMode}
                  className={`inline-flex items-center gap-2.5 rounded-full border px-3.5 py-1.5 text-xs transition ${
                    privacyMode
                      ? "border-success/45 bg-success/10 text-success"
                      : "border-border bg-surface-elevated text-ink-muted hover:text-ink"
                  }`}
                >
                  <ShieldCheck className="h-3.5 w-3.5 shrink-0" />
                  <span className="font-medium">Privacy Redaction Mode</span>
                  <span
                    className={`relative inline-flex h-4 w-7 items-center rounded-full transition-colors ${
                      privacyMode ? "bg-success" : "bg-ink-muted/35"
                    }`}
                  >
                    <motion.span
                      layout
                      transition={NP_SPRING}
                      className={`inline-block h-3 w-3 rounded-full bg-white shadow ${
                        privacyMode ? "translate-x-3.5" : "translate-x-0.5"
                      }`}
                    />
                  </span>
                </button>
              </div>
              {privacyMode && (
                <p className="mt-2 text-[11px] text-ink-muted">
                  Masks names, PAN/SSN/Aadhaar, phone numbers, emails, and case
                  numbers locally before sending text to the LLM.
                </p>
              )}
            </>
          )}
        </motion.div>

        {/* Error Banner */}
        {error && (
          <div className="mt-4 flex items-start gap-2.5 rounded-lg border border-danger/30 bg-danger/10 p-3.5 text-left text-xs leading-relaxed text-danger">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {/* Backend / LLM Status Strip */}
        <div className="mt-6 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-surface px-4 py-2.5 text-xs text-ink-muted">
          <div className="flex items-center gap-2">
            <Server className="h-3.5 w-3.5 text-ink-muted" />
            {health ? (
              <span>
                Backend connected · Provider:{" "}
                <span className="font-mono text-ink">{health.llm_provider}</span>{" "}
                (<span className="font-mono text-ink">{health.llm_model}</span>)
              </span>
            ) : healthError ? (
              <span className="text-warning">
                Backend offline — start FastAPI on port 8000 to analyze PDFs.
              </span>
            ) : (
              <span>Checking backend connection…</span>
            )}
          </div>
          {health?.sample_fixture_available && (
            <span className="font-mono text-[11px] text-success">
              Sample fixture ready
            </span>
          )}
        </div>
      </motion.div>
    </main>
  );
}
