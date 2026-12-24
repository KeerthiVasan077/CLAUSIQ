"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Document, Page, pdfjs } from "react-pdf";
import {
  ChevronLeft,
  ChevronRight,
  Crosshair,
  Loader2,
  X,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import {
  findQuoteHighlightRects,
  unionHighlightRect,
  type ActiveCitation,
} from "@/lib/citationMatch";
import { NP_SPRING } from "@/lib/motion";
import type { ParsedDocument } from "@/lib/types";

import "react-pdf/dist/Page/AnnotationLayer.css";
import "react-pdf/dist/Page/TextLayer.css";

pdfjs.GlobalWorkerOptions.workerSrc = `https://unpkg.com/pdfjs-dist@${pdfjs.version}/build/pdf.worker.min.mjs`;

interface PdfViewerProps {
  fileUrl: string;
  filename: string;
  currentPage: number;
  onPageChange: (page: number) => void;
  totalPagesExpected: number;
  parsedDocument: ParsedDocument;
  activeCitation: ActiveCitation | null;
  onClearCitation: () => void;
}

export function PdfViewer({
  fileUrl,
  filename,
  currentPage,
  onPageChange,
  totalPagesExpected,
  parsedDocument,
  activeCitation,
  onClearCitation,
}: PdfViewerProps) {
  const [numPages, setNumPages] = useState<number>(totalPagesExpected);
  const [scale, setScale] = useState<number>(1.0);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [pageRenderedTick, setPageRenderedTick] = useState<number>(0);

  const pulseAnchorRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setLoadError(null);
  }, [fileUrl]);

  const highlightRects = useMemo(() => {
    if (!activeCitation || activeCitation.pageNumber !== currentPage) {
      return [];
    }
    return findQuoteHighlightRects(
      parsedDocument,
      currentPage,
      activeCitation.exactQuote
    );
  }, [activeCitation, currentPage, parsedDocument]);

  const pulseBox = useMemo(
    () => unionHighlightRect(highlightRects),
    [highlightRects]
  );

  // Smoothly scroll the cited highlight into the center of the PDF viewport
  useEffect(() => {
    if (!activeCitation || activeCitation.pageNumber !== currentPage || !pulseBox) {
      return;
    }
    const timer = window.setTimeout(() => {
      pulseAnchorRef.current?.scrollIntoView({
        behavior: "smooth",
        block: "center",
        inline: "nearest",
      });
    }, 90);
    return () => window.clearTimeout(timer);
  }, [activeCitation, currentPage, pulseBox, pageRenderedTick]);

  const handleDocumentLoadSuccess = ({ numPages: total }: { numPages: number }) => {
    setNumPages(total);
    setLoadError(null);
    if (currentPage > total) {
      onPageChange(1);
    }
  };

  const clampZoom = (next: number) =>
    Math.min(2.0, Math.max(0.6, Number(next.toFixed(2))));

  const isAmber = activeCitation?.tone === "amber";
  const isImage = /\.(jpe?g|png|webp)$/i.test(filename);

  return (
    <section
      aria-label="PDF Document Viewer"
      className="np-no-print flex h-full min-h-0 flex-col border-b border-border bg-canvas lg:border-b-0 lg:border-r"
    >
      {/* Viewer Toolbar */}
      <div className="flex shrink-0 items-center justify-between gap-2 border-b border-border bg-surface px-4 py-2">
        <div className="flex min-w-0 items-center gap-2">
          <span
            className="truncate font-mono text-xs text-ink-muted"
            title={filename}
          >
            {filename}
          </span>

          <AnimatePresence>
            {activeCitation && (
              <motion.span
                initial={{ opacity: 0, scale: 0.92 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.92 }}
                transition={NP_SPRING}
                className={`hidden items-center gap-1 rounded-full border px-2 py-0.5 font-mono text-[10px] font-medium xl:inline-flex ${
                  isAmber
                    ? "border-amber-500/40 bg-amber-500/10 text-amber-400"
                    : "border-indigo-500/40 bg-indigo-500/10 text-indigo-400"
                }`}
              >
                <Crosshair className="h-3 w-3" />
                <span>p. {activeCitation.pageNumber} highlighted</span>
                <button
                  type="button"
                  onClick={onClearCitation}
                  aria-label="Clear citation highlight"
                  className="ml-0.5 rounded-full p-0.5 transition hover:bg-white/10"
                >
                  <X className="h-2.5 w-2.5" />
                </button>
              </motion.span>
            )}
          </AnimatePresence>
        </div>

        <div className="flex shrink-0 items-center gap-3">
          {/* Page Controls */}
          <div className="flex items-center gap-1 rounded-lg border border-border bg-surface-elevated p-0.5">
            <button
              type="button"
              onClick={() => onPageChange(Math.max(1, currentPage - 1))}
              disabled={currentPage <= 1}
              aria-label="Previous page"
              className="rounded p-1 text-ink-muted transition hover:text-ink disabled:opacity-35"
            >
              <ChevronLeft className="h-3.5 w-3.5" />
            </button>
            <span className="min-w-[68px] text-center font-mono text-[11px] text-ink">
              {currentPage} / {numPages || totalPagesExpected}
            </span>
            <button
              type="button"
              onClick={() =>
                onPageChange(
                  Math.min(numPages || totalPagesExpected, currentPage + 1)
                )
              }
              disabled={currentPage >= (numPages || totalPagesExpected)}
              aria-label="Next page"
              className="rounded p-1 text-ink-muted transition hover:text-ink disabled:opacity-35"
            >
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </div>

          {/* Zoom Controls */}
          <div className="hidden items-center gap-1 rounded-lg border border-border bg-surface-elevated p-0.5 sm:flex">
            <button
              type="button"
              onClick={() => setScale((s) => clampZoom(s - 0.15))}
              disabled={scale <= 0.6}
              aria-label="Zoom out"
              className="rounded p-1 text-ink-muted transition hover:text-ink disabled:opacity-35"
            >
              <ZoomOut className="h-3.5 w-3.5" />
            </button>
            <span className="min-w-[42px] text-center font-mono text-[11px] text-ink-muted">
              {Math.round(scale * 100)}%
            </span>
            <button
              type="button"
              onClick={() => setScale((s) => clampZoom(s + 0.15))}
              disabled={scale >= 2.0}
              aria-label="Zoom in"
              className="rounded p-1 text-ink-muted transition hover:text-ink disabled:opacity-35"
            >
              <ZoomIn className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* PDF Canvas Area */}
      <div className="np-scroll flex-1 overflow-auto p-4 sm:p-6">
        {loadError ? (
          <div className="mx-auto max-w-md rounded-xl border border-danger/30 bg-danger/10 p-5 text-center text-xs text-danger">
            Could not render PDF preview: {loadError}
          </div>
        ) : (
          <div className="flex justify-center">
            {isImage ? (
              <motion.div
                key={fileUrl}
                initial={{ opacity: 0.72, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                transition={NP_SPRING}
                className="relative inline-block"
              >
                <img
                  src={fileUrl}
                  alt={filename}
                  style={{ width: `${Math.round(580 * scale)}px` }}
                  className="block h-auto max-w-none rounded shadow-md"
                  onLoad={() => setPageRenderedTick((t) => t + 1)}
                  onError={() => setLoadError("Could not render image preview.")}
                />

                {/* Quote Spotlight Overlay (positioned via PyMuPDF/OCR bbox percentages) */}
                <AnimatePresence>
                  {activeCitation &&
                    activeCitation.pageNumber === currentPage &&
                    pulseBox && (
                      <motion.div
                        key={`${activeCitation.id}-${activeCitation.triggeredAt}`}
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        exit={{ opacity: 0 }}
                        transition={{ duration: 0.2 }}
                        className="pointer-events-none absolute inset-0 z-20"
                      >
                        {highlightRects.map((rect, idx) => (
                          <motion.div
                            key={idx}
                            initial={{ opacity: 0, scaleX: 0.96 }}
                            animate={{ opacity: 1, scaleX: 1 }}
                            transition={{
                              ...NP_SPRING,
                              delay: idx * 0.025,
                            }}
                            style={{
                              left: `${rect.leftPct}%`,
                              top: `${rect.topPct}%`,
                              width: `${rect.widthPct}%`,
                              height: `${rect.heightPct}%`,
                              transformOrigin: "left center",
                            }}
                            className={`absolute rounded-[3px] mix-blend-multiply ${
                              isAmber
                                ? "bg-amber-300/45"
                                : "bg-indigo-300/45"
                            }`}
                          />
                        ))}
                        <div
                          ref={pulseAnchorRef}
                          style={{
                            left: `calc(${pulseBox.leftPct}% - 4px)`,
                            top: `calc(${pulseBox.topPct}% - 4px)`,
                            width: `calc(${pulseBox.widthPct}% + 8px)`,
                            height: `calc(${pulseBox.heightPct}% + 8px)`,
                          }}
                          className={`absolute rounded-md border-2 ${
                            isAmber
                              ? "border-amber-500 np-cite-pulse-amber"
                              : "border-indigo-500 np-cite-pulse-indigo"
                          }`}
                        />
                      </motion.div>
                    )}
                </AnimatePresence>
              </motion.div>
            ) : (
            <Document
              file={fileUrl}
              onLoadSuccess={handleDocumentLoadSuccess}
              onLoadError={(err) => setLoadError(err.message)}
              loading={
                <div className="flex items-center gap-2 py-16 text-xs text-ink-muted">
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>Loading PDF pages…</span>
                </div>
              }
            >
              <motion.div
                key={currentPage}
                initial={{ opacity: 0.72, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                transition={NP_SPRING}
                className="relative inline-block"
              >
                <Page
                  pageNumber={currentPage}
                  scale={scale}
                  renderTextLayer={true}
                  renderAnnotationLayer={true}
                  onRenderSuccess={() => setPageRenderedTick((t) => t + 1)}
                  loading={
                    <div className="flex items-center gap-2 py-16 text-xs text-ink-muted">
                      <Loader2 className="h-4 w-4 animate-spin" />
                      <span>Rendering page {currentPage}…</span>
                    </div>
                  }
                />

                {/* Quote Spotlight Overlay (positioned via PyMuPDF line bbox percentages) */}
                <AnimatePresence>
                  {activeCitation &&
                    activeCitation.pageNumber === currentPage &&
                    pulseBox && (
                      <motion.div
                        key={`${activeCitation.id}-${activeCitation.triggeredAt}`}
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        exit={{ opacity: 0 }}
                        transition={{ duration: 0.2 }}
                        className="pointer-events-none absolute inset-0 z-20"
                      >
                        {/* Per-line translucent highlight strips */}
                        {highlightRects.map((rect, idx) => (
                          <motion.div
                            key={idx}
                            initial={{ opacity: 0, scaleX: 0.96 }}
                            animate={{ opacity: 1, scaleX: 1 }}
                            transition={{
                              ...NP_SPRING,
                              delay: idx * 0.025,
                            }}
                            style={{
                              left: `${rect.leftPct}%`,
                              top: `${rect.topPct}%`,
                              width: `${rect.widthPct}%`,
                              height: `${rect.heightPct}%`,
                              transformOrigin: "left center",
                            }}
                            className={`absolute rounded-[3px] mix-blend-multiply ${
                              isAmber
                                ? "bg-amber-300/45"
                                : "bg-indigo-300/45"
                            }`}
                          />
                        ))}

                        {/* Animated Indigo / Amber pulse ring around the full cited span */}
                        <div
                          ref={pulseAnchorRef}
                          style={{
                            left: `calc(${pulseBox.leftPct}% - 4px)`,
                            top: `calc(${pulseBox.topPct}% - 4px)`,
                            width: `calc(${pulseBox.widthPct}% + 8px)`,
                            height: `calc(${pulseBox.heightPct}% + 8px)`,
                          }}
                          className={`absolute rounded-md border-2 ${
                            isAmber
                              ? "border-amber-500 np-cite-pulse-amber"
                              : "border-indigo-500 np-cite-pulse-indigo"
                          }`}
                        />
                      </motion.div>
                    )}
                </AnimatePresence>
              </motion.div>
            </Document>
            )}
          </div>
        )}
      </div>
    </section>
  );
}
