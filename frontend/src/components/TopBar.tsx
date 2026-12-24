"use client";

import { useEffect, useRef, useState } from "react";
import { motion } from "framer-motion";
import {
  FileText,
  Globe,
  Moon,
  RotateCcw,
  Server,
  Settings,
  ShieldAlert,
  ShieldCheck,
  Sun,
} from "lucide-react";
import type { SupportedLanguage } from "@/lib/api";
import { NP_SPRING } from "@/lib/motion";
import type { HealthResponse } from "@/lib/types";

const LANGUAGES: { id: SupportedLanguage; label: string }[] = [
  { id: "en", label: "English" },
  { id: "hi", label: "Hindi" },
  { id: "es", label: "Spanish" },
  { id: "ta", label: "Tamil" },
  { id: "kn", label: "Kannada" },
];

interface TopBarProps {
  theme: "dark" | "light";
  onToggleTheme: () => void;
  privacyMode: boolean;
  onTogglePrivacyMode: () => void;
  health: HealthResponse | null;
  hasDocument: boolean;
  filename?: string;
  redactionCount?: number;
  language: SupportedLanguage;
  onLanguageChange: (lang: SupportedLanguage) => void;
  isTranslating?: boolean;
  onReset: () => void;
}

export function TopBar({
  theme,
  onToggleTheme,
  privacyMode,
  onTogglePrivacyMode,
  health,
  hasDocument,
  filename,
  redactionCount = 0,
  language,
  onLanguageChange,
  isTranslating = false,
  onReset,
}: TopBarProps) {
  const [settingsOpen, setSettingsOpen] = useState(false);
  const settingsRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!settingsOpen) return;
    const onPointerDown = (e: MouseEvent) => {
      if (settingsRef.current && !settingsRef.current.contains(e.target as Node)) {
        setSettingsOpen(false);
      }
    };
    document.addEventListener("mousedown", onPointerDown);
    return () => document.removeEventListener("mousedown", onPointerDown);
  }, [settingsOpen]);
  return (
    <header className="np-no-print sticky top-0 z-30 shrink-0 border-b border-border bg-surface/95 backdrop-blur-sm">
      {/* Top Disclaimer Bar */}
      <div className="flex items-center justify-center gap-2 border-b border-border bg-surface-elevated px-4 py-1.5 text-xs text-ink-muted">
        <ShieldAlert className="h-3.5 w-3.5 shrink-0 text-warning" />
        <span className="font-medium">
          Informational tool only — not legal or tax advice.
        </span>
      </div>

      {/* Main Navigation Row */}
      <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-2.5 sm:px-6">
        <div className="flex min-w-0 items-center gap-3">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-border bg-accent-soft text-accent">
            <FileText className="h-4 w-4" />
          </div>
          <div className="flex min-w-0 items-baseline gap-2.5">
            <h1 className="text-sm font-semibold tracking-tight text-ink sm:text-base">
              CLAUSIQ
            </h1>
            <span className="hidden text-xs text-ink-muted md:inline">
              Local-first document analyzer
            </span>
          </div>
          {hasDocument && filename && (
            <div className="hidden min-w-0 items-center gap-2 border-l border-border pl-3 xl:flex">
              <span className="max-w-[180px] truncate rounded-md border border-border bg-surface-elevated px-2 py-0.5 font-mono text-xs text-ink-muted">
                {filename}
              </span>
              {redactionCount > 0 && (
                <span className="inline-flex shrink-0 items-center gap-1 rounded-md border border-success/35 bg-success/10 px-2 py-0.5 font-mono text-[11px] text-success">
                  <ShieldCheck className="h-3 w-3" />
                  <span>{redactionCount} redacted</span>
                </span>
              )}
            </div>
          )}
        </div>

        {/* layoutId Clause-Aware Local Language Switcher */}
        {hasDocument && (
          <div
            role="radiogroup"
            aria-label="Output language"
            className="flex items-center gap-1 overflow-x-auto rounded-lg border border-border bg-surface-elevated p-0.5"
          >
            <Globe className="ml-1.5 mr-0.5 hidden h-3.5 w-3.5 shrink-0 text-ink-muted sm:block" />
            {LANGUAGES.map((lang) => {
              const active = language === lang.id;
              return (
                <button
                  key={lang.id}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  disabled={isTranslating && active}
                  onClick={() => onLanguageChange(lang.id)}
                  className={`relative whitespace-nowrap rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                    active ? "text-ink" : "text-ink-muted hover:text-ink"
                  }`}
                >
                  {active && (
                    <motion.span
                      layoutId="language-pill"
                      transition={NP_SPRING}
                      className="absolute inset-0 rounded-md border border-border bg-surface shadow-sm"
                    />
                  )}
                  <span className="relative z-10">{lang.label}</span>
                </button>
              );
            })}
          </div>
        )}

        <div className="flex shrink-0 items-center gap-2">
          {hasDocument && (
            <button
              type="button"
              onClick={onReset}
              className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-surface-elevated px-3 py-1.5 text-xs font-medium text-ink transition hover:border-accent/50 hover:text-accent"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">New File</span>
            </button>
          )}

          <button
            type="button"
            onClick={onToggleTheme}
            aria-label={
              theme === "dark"
                ? "Switch to archival paper light mode"
                : "Switch to dark mode"
            }
            title={
              theme === "dark"
                ? "Switch to archival paper light mode"
                : "Switch to dark mode"
            }
            className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-surface-elevated px-3 py-1.5 text-xs font-medium text-ink-muted transition hover:border-accent/50 hover:text-ink"
          >
            {theme === "dark" ? (
              <>
                <Sun className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Paper Light</span>
              </>
            ) : (
              <>
                <Moon className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Dark</span>
              </>
            )}
          </button>

          {/* App Settings Menu */}
          <div ref={settingsRef} className="relative">
            <button
              type="button"
              onClick={() => setSettingsOpen((open) => !open)}
              aria-label="Settings"
              aria-expanded={settingsOpen}
              title="Settings"
              className="inline-flex items-center justify-center rounded-lg border border-border bg-surface-elevated p-1.5 text-ink-muted transition hover:border-accent/50 hover:text-ink"
            >
              <Settings className="h-4 w-4" />
            </button>

            {settingsOpen && (
              <div className="absolute right-0 top-full z-40 mt-2 w-64 rounded-xl border border-border bg-surface p-3 shadow-xl">
                <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                  Preferences
                </p>

                <button
                  type="button"
                  onClick={onToggleTheme}
                  className="flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-xs text-ink transition hover:bg-surface-elevated"
                >
                  <span className="flex items-center gap-2">
                    {theme === "dark" ? (
                      <Sun className="h-3.5 w-3.5 text-ink-muted" />
                    ) : (
                      <Moon className="h-3.5 w-3.5 text-ink-muted" />
                    )}
                    <span>Appearance</span>
                  </span>
                  <span className="font-mono text-[11px] text-ink-muted">
                    {theme === "dark" ? "Dark" : "Paper Light"}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={onTogglePrivacyMode}
                  className="mt-1 flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-xs text-ink transition hover:bg-surface-elevated"
                >
                  <span className="flex items-center gap-2">
                    <ShieldCheck className="h-3.5 w-3.5 text-ink-muted" />
                    <span>Privacy Redaction</span>
                  </span>
                  <span
                    className={`font-mono text-[11px] ${
                      privacyMode ? "text-success" : "text-ink-muted"
                    }`}
                  >
                    {privacyMode ? "ON" : "OFF"}
                  </span>
                </button>

                <div className="mt-2 border-t border-border pt-2">
                  <div className="flex items-center gap-2 px-2.5 py-1 text-[11px] text-ink-muted">
                    <Server className="h-3.5 w-3.5 shrink-0" />
                    {health ? (
                      <span className="truncate font-mono">
                        {health.llm_provider} · {health.llm_model}
                      </span>
                    ) : (
                      <span>Backend offline</span>
                    )}
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </header>
  );
}
