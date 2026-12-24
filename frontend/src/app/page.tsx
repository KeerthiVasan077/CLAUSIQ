"use client";

import { useEffect, useState } from "react";
import dynamic from "next/dynamic";
import { MotionConfig, motion } from "framer-motion";
import { Loader2 } from "lucide-react";

import { TopBar } from "@/components/TopBar";
import { UploadDropzone } from "@/components/UploadDropzone";
import {
  InsightsPanel,
  type TranslatedOverlay,
} from "@/components/InsightsPanel";
import { RedactionDrawer } from "@/components/RedactionDrawer";
import {
  checkBackendHealth,
  extractPdf,
  extractRedactedText,
  getSamplePdfUrl,
  loadSampleNotice,
  translateSections,
  type SupportedLanguage,
} from "@/lib/api";
import type { ActiveCitation } from "@/lib/citationMatch";
import { NP_SPRING } from "@/lib/motion";
import {
  applyRedactionsToPages,
  extractPdfTextClientSide,
  rehydrateExtraction,
  scanPagesForPii,
  type RedactionEntry,
  type RedactionScanResult,
} from "@/lib/piiRedactor";
import type { AnalysisResponse, HealthResponse } from "@/lib/types";

const PdfViewer = dynamic(
  () => import("@/components/PdfViewer").then((mod) => mod.PdfViewer),
  {
    ssr: false,
    loading: () => (
      <div className="flex h-full items-center justify-center border-r border-border bg-canvas text-xs text-ink-muted">
        <Loader2 className="mr-2 h-4 w-4 animate-spin" />
        <span>Initializing PDF viewer…</span>
      </div>
    ),
  }
);

const ScannerOverlay = dynamic(
  () =>
    import("@/components/ScannerOverlay").then((mod) => mod.ScannerOverlay),
  {
    ssr: false,
    loading: () => (
      <div className="flex flex-1 items-center justify-center text-xs text-ink-muted">
        <Loader2 className="mr-2 h-4 w-4 animate-spin" />
        <span>Preparing scanner preview…</span>
      </div>
    ),
  }
);

export default function HomePage() {
  const [theme, setTheme] = useState<"dark" | "light">("dark");
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [healthError, setHealthError] = useState<string | null>(null);

  const [analysis, setAnalysis] = useState<AnalysisResponse | null>(null);
  const [pdfUrl, setPdfUrl] = useState<string | null>(null);
  const [objectUrlToRevoke, setObjectUrlToRevoke] = useState<string | null>(null);
  const [currentPage, setCurrentPage] = useState<number>(1);
  const [activeCitation, setActiveCitation] = useState<ActiveCitation | null>(
    null
  );

  // Loading & error state
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [loadingLabel, setLoadingLabel] = useState<string>("");
  const [loadingFilename, setLoadingFilename] = useState<string>("");
  const [scanPreviewUrl, setScanPreviewUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Phase 3 & 4: Privacy Redaction Mode (defaults to ON for public visitors)
  const [privacyMode, setPrivacyMode] = useState<boolean>(true);
  const [pendingScan, setPendingScan] = useState<RedactionScanResult | null>(null);
  const [pendingKind, setPendingKind] = useState<"upload" | "sample" | null>(null);
  const [pendingPreviewUrl, setPendingPreviewUrl] = useState<string | null>(null);
  const [drawerOpen, setDrawerOpen] = useState<boolean>(false);
  const [appliedRedactionCount, setAppliedRedactionCount] = useState<number>(0);

  // Phase 3: Clause-Aware Local Language Switcher
  const [language, setLanguage] = useState<SupportedLanguage>("en");
  const [translations, setTranslations] = useState<
    Partial<Record<SupportedLanguage, TranslatedOverlay>>
  >({});
  const [isTranslating, setIsTranslating] = useState<boolean>(false);
  const [translationError, setTranslationError] = useState<string | null>(null);

  useEffect(() => {
    const attr = document.documentElement.getAttribute("data-theme");
    setTheme(attr === "light" ? "light" : "dark");

    checkBackendHealth()
      .then((data) => {
        setHealth(data);
        setHealthError(null);
      })
      .catch((err) => {
        setHealth(null);
        setHealthError(
          err instanceof Error ? err.message : "Backend unreachable"
        );
      });
  }, []);

  useEffect(() => {
    return () => {
      if (objectUrlToRevoke) {
        URL.revokeObjectURL(objectUrlToRevoke);
      }
    };
  }, [objectUrlToRevoke]);

  const toggleTheme = () => {
    const next = theme === "dark" ? "light" : "dark";
    setTheme(next);
    document.documentElement.setAttribute("data-theme", next);
    try {
      localStorage.setItem("noticeplain-theme", next);
    } catch {
      // ignore storage failure
    }
  };

  const resetTranslationState = () => {
    setLanguage("en");
    setTranslations({});
    setIsTranslating(false);
    setTranslationError(null);
  };

  const resetWorkspace = () => {
    if (objectUrlToRevoke) {
      URL.revokeObjectURL(objectUrlToRevoke);
      setObjectUrlToRevoke(null);
    }
    setAnalysis(null);
    setPdfUrl(null);
    setScanPreviewUrl(null);
    setCurrentPage(1);
    setActiveCitation(null);
    setAppliedRedactionCount(0);
    setError(null);
    resetTranslationState();
  };

  const handleSelectCitation = (
    citation: Omit<ActiveCitation, "triggeredAt">
  ) => {
    setCurrentPage(citation.pageNumber);
    setActiveCitation({
      ...citation,
      triggeredAt: Date.now(),
    });
  };

  const runDirectUpload = async (file: File, nextUrl: string) => {
    setScanPreviewUrl(nextUrl);
    setLoadingFilename(file.name);
    setError(null);
    setIsLoading(true);
    setLoadingLabel("Scanning & extracting notice…");

    try {
      const result = await extractPdf(file);
      resetTranslationState();
      setAppliedRedactionCount(0);
      setPdfUrl(nextUrl);
      setAnalysis(result);
      setCurrentPage(1);
      setActiveCitation(null);
    } catch (err) {
      URL.revokeObjectURL(nextUrl);
      setObjectUrlToRevoke(null);
      setScanPreviewUrl(null);
      setError(
        err instanceof Error
          ? err.message
          : "Something went wrong while analyzing the PDF."
      );
    } finally {
      setIsLoading(false);
      setLoadingLabel("");
    }
  };

  const runDirectSample = async (redactedCount = 0) => {
    const sampleUrl = getSamplePdfUrl();
    setScanPreviewUrl(sampleUrl);
    setLoadingFilename("sample_notice.pdf");
    setError(null);
    setIsLoading(true);
    setLoadingLabel("Scanning sample government notice…");

    try {
      const [result] = await Promise.all([
        loadSampleNotice(false),
        new Promise((resolve) => window.setTimeout(resolve, 1600)),
      ]);
      resetTranslationState();
      setAppliedRedactionCount(redactedCount);
      setPdfUrl(sampleUrl);
      setAnalysis(result);
      setCurrentPage(1);
      setActiveCitation(null);
    } catch (err) {
      setScanPreviewUrl(null);
      setError(
        err instanceof Error
          ? err.message
          : "Could not load sample notice from backend."
      );
    } finally {
      setIsLoading(false);
      setLoadingLabel("");
    }
  };

  const handleFileSelected = async (file: File) => {
    const lowerName = file.name.toLowerCase();
    const isPdf = lowerName.endsWith(".pdf") || file.type === "application/pdf";
    const isImage =
      /\.(jpe?g|png|webp)$/i.test(lowerName) ||
      ["image/jpeg", "image/jpg", "image/png", "image/webp"].includes(
        file.type.toLowerCase()
      );

    if (!isPdf && !isImage) {
      setError("Please select a valid .pdf, .jpg, .jpeg, .png, or .webp file.");
      return;
    }

    if (objectUrlToRevoke) {
      URL.revokeObjectURL(objectUrlToRevoke);
    }
    const nextUrl = URL.createObjectURL(file);
    setObjectUrlToRevoke(nextUrl);

    if (!privacyMode || isImage) {
      await runDirectUpload(file, nextUrl);
      return;
    }

    // Privacy Redaction Mode: scan completely client-side before sending anything
    setError(null);
    setIsLoading(true);
    setLoadingFilename(file.name);
    setScanPreviewUrl(nextUrl);
    setLoadingLabel("Scanning locally for PII…");

    try {
      const parsed = await extractPdfTextClientSide(file, file.name);
      const scan = scanPagesForPii(parsed.filename, parsed.pages);
      setPendingScan(scan);
      setPendingKind("upload");
      setPendingPreviewUrl(nextUrl);
      setIsLoading(false);
      setDrawerOpen(true);
    } catch (err) {
      URL.revokeObjectURL(nextUrl);
      setObjectUrlToRevoke(null);
      setScanPreviewUrl(null);
      setIsLoading(false);
      setError(
        err instanceof Error
          ? `Could not scan PDF locally: ${err.message}`
          : "Could not scan PDF locally for PII."
      );
    }
  };

  const handleLoadSample = async () => {
    if (objectUrlToRevoke) {
      URL.revokeObjectURL(objectUrlToRevoke);
      setObjectUrlToRevoke(null);
    }

    if (!privacyMode) {
      await runDirectSample(0);
      return;
    }

    const sampleUrl = getSamplePdfUrl();
    setError(null);
    setIsLoading(true);
    setLoadingFilename("sample_notice.pdf");
    setScanPreviewUrl(sampleUrl);
    setLoadingLabel("Scanning sample notice locally for PII…");

    try {
      const parsed = await extractPdfTextClientSide(
        sampleUrl,
        "sample_notice.pdf"
      );
      const scan = scanPagesForPii(parsed.filename, parsed.pages);
      setPendingScan(scan);
      setPendingKind("sample");
      setPendingPreviewUrl(sampleUrl);
      setIsLoading(false);
      setDrawerOpen(true);
    } catch (err) {
      setIsLoading(false);
      setScanPreviewUrl(null);
      setError(
        err instanceof Error
          ? `Could not scan sample PDF locally: ${err.message}`
          : "Could not scan sample PDF locally for PII."
      );
    }
  };

  const handleToggleRedactionEntry = (id: string) => {
    setPendingScan((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        entries: prev.entries.map((entry: RedactionEntry) =>
          entry.id === id ? { ...entry, enabled: !entry.enabled } : entry
        ),
      };
    });
  };

  const handleToggleAllRedactions = (enabled: boolean) => {
    setPendingScan((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        entries: prev.entries.map((entry: RedactionEntry) => ({
          ...entry,
          enabled,
        })),
      };
    });
  };

  const handleCancelRedaction = () => {
    setDrawerOpen(false);
    if (pendingKind === "upload" && pendingPreviewUrl) {
      URL.revokeObjectURL(pendingPreviewUrl);
      setObjectUrlToRevoke(null);
    }
    setPendingScan(null);
    setPendingKind(null);
    setPendingPreviewUrl(null);
    setScanPreviewUrl(null);
  };

  const handleConfirmRedaction = async () => {
    if (!pendingScan || !pendingPreviewUrl || !pendingKind) return;
    const scan = pendingScan;
    const kind = pendingKind;
    const previewUrl = pendingPreviewUrl;
    const activeCount = scan.entries.filter((e) => e.enabled).length;

    setDrawerOpen(false);
    setPendingScan(null);
    setPendingKind(null);
    setPendingPreviewUrl(null);

    if (kind === "sample") {
      await runDirectSample(activeCount);
      return;
    }

    // Real upload with Privacy Redaction Mode: ONLY redacted text leaves the browser
    const redactedPages = applyRedactionsToPages(scan.pages, scan.entries);
    setScanPreviewUrl(previewUrl);
    setLoadingFilename(scan.filename);
    setIsLoading(true);
    setLoadingLabel(
      activeCount > 0
        ? `Analyzing redacted text (${activeCount} masked)…`
        : "Analyzing extracted text…"
    );

    try {
      const result = await extractRedactedText(scan.filename, redactedPages);
      const rehydrated = rehydrateExtraction(result.extraction, scan.entries);
      resetTranslationState();
      setAppliedRedactionCount(activeCount);
      setPdfUrl(previewUrl);
      setAnalysis({ ...result, extraction: rehydrated });
      setCurrentPage(1);
      setActiveCitation(null);
    } catch (err) {
      URL.revokeObjectURL(previewUrl);
      setObjectUrlToRevoke(null);
      setScanPreviewUrl(null);
      setError(
        err instanceof Error
          ? err.message
          : "Could not analyze redacted PDF text."
      );
    } finally {
      setIsLoading(false);
      setLoadingLabel("");
    }
  };

  const handleLanguageChange = async (nextLang: SupportedLanguage) => {
    setLanguage(nextLang);
    setTranslationError(null);

    if (nextLang === "en" || !analysis) return;
    if (translations[nextLang]) return;

    setIsTranslating(true);
    try {
      const res = await translateSections({
        target_language: nextLang,
        summary: analysis.extraction.summary,
        watchouts: analysis.extraction.watchouts.map((w) => w.warning),
        action_checklist: analysis.extraction.action_checklist,
        use_sample_fixture: Boolean(analysis.meta.used_fallback_fixture),
      });
      setTranslations((prev) => ({
        ...prev,
        [nextLang]: {
          summary: res.summary,
          watchouts: res.watchouts,
          action_checklist: res.action_checklist,
        },
      }));
    } catch (err) {
      setTranslationError(
        err instanceof Error
          ? `Translation unavailable: ${err.message}`
          : "Could not translate sections."
      );
    } finally {
      setIsTranslating(false);
    }
  };

  return (
    <MotionConfig reducedMotion="user">
      <div className="np-print-root flex h-screen flex-col overflow-hidden bg-canvas text-ink">
        <TopBar
          theme={theme}
          onToggleTheme={toggleTheme}
          privacyMode={privacyMode}
          onTogglePrivacyMode={() => setPrivacyMode((v) => !v)}
          health={health}
          hasDocument={Boolean(analysis)}
          filename={analysis?.document.filename}
          redactionCount={appliedRedactionCount}
          language={language}
          onLanguageChange={handleLanguageChange}
          isTranslating={isTranslating}
          onReset={resetWorkspace}
        />

        {isLoading ? (
          <div className="np-scroll flex flex-1 overflow-auto">
            <ScannerOverlay
              previewUrl={scanPreviewUrl}
              filename={loadingFilename}
              label={loadingLabel}
            />
          </div>
        ) : !analysis || !pdfUrl ? (
          <div className="np-scroll flex flex-1 overflow-auto">
            <UploadDropzone
              onFileSelected={handleFileSelected}
              onLoadSample={handleLoadSample}
              privacyMode={privacyMode}
              onTogglePrivacyMode={() => setPrivacyMode((v) => !v)}
              isLoading={isLoading}
              loadingLabel={loadingLabel}
              error={error}
              health={health}
              healthError={healthError}
            />
          </div>
        ) : (
          <motion.main
            layoutId="workspace-shell"
            transition={NP_SPRING}
            className="np-print-root grid min-h-0 flex-1 grid-cols-1 lg:grid-cols-2"
          >
            <PdfViewer
              fileUrl={pdfUrl}
              filename={analysis.document.filename}
              currentPage={currentPage}
              onPageChange={setCurrentPage}
              totalPagesExpected={analysis.document.page_count}
              parsedDocument={analysis.document}
              activeCitation={activeCitation}
              onClearCitation={() => setActiveCitation(null)}
            />
            <InsightsPanel
              analysis={analysis}
              currentPage={currentPage}
              activeCitation={activeCitation}
              language={language}
              translated={translations[language] ?? null}
              isTranslating={isTranslating}
              translationError={translationError}
              onSelectCitation={handleSelectCitation}
            />
          </motion.main>
        )}

        {/* Phase 3: Interactive Redaction Preview Drawer */}
        <RedactionDrawer
          open={drawerOpen}
          filename={pendingScan?.filename ?? ""}
          entries={pendingScan?.entries ?? []}
          onToggleEntry={handleToggleRedactionEntry}
          onToggleAll={handleToggleAllRedactions}
          onConfirmSend={handleConfirmRedaction}
          onCancel={handleCancelRedaction}
        />
      </div>
    </MotionConfig>
  );
}
