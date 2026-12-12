"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { Code2, BrainCircuit, TerminalSquare, Download, AlertTriangle, CheckCircle2 } from "lucide-react";
import { cn } from "@/lib/utils";

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

export function Navbar() {
  const pathname = usePathname();
  const [geminiConfigured, setGeminiConfigured] = useState<boolean | null>(null);
  const [geminiModel, setGeminiModel] = useState<string>("gemini-3.1-flash-lite");
  const [installPrompt, setInstallPrompt] = useState<BeforeInstallPromptEvent | null>(null);

  useEffect(() => {
    fetch("/api/health")
      .then((r) => r.json())
      .then((data) => {
        setGeminiConfigured(Boolean(data.geminiConfigured));
        if (data.geminiModel) setGeminiModel(data.geminiModel);
      })
      .catch(() => setGeminiConfigured(null));

    const handler = (e: Event) => {
      e.preventDefault();
      setInstallPrompt(e as BeforeInstallPromptEvent);
    };
    window.addEventListener("beforeinstallprompt", handler);
    return () => window.removeEventListener("beforeinstallprompt", handler);
  }, []);

  const handleInstall = async () => {
    if (!installPrompt) return;
    await installPrompt.prompt();
    const { outcome } = await installPrompt.userChoice;
    if (outcome === "accepted") {
      setInstallPrompt(null);
    }
  };

  return (
    <header className="sticky top-0 z-40 border-b border-[var(--border-subtle)] bg-[var(--bg-surface)]/95 backdrop-blur-sm">
      <div className="max-w-[1440px] mx-auto px-4 sm:px-6 h-14 flex items-center justify-between gap-4">
        <div className="flex items-center gap-6">
          <Link
            href="/"
            className="flex items-center gap-2.5 text-[var(--text-primary)] font-semibold tracking-tight hover:opacity-90 transition-opacity"
          >
            <span className="w-8 h-8 rounded-md bg-[var(--accent-primary)]/15 border border-[var(--accent-primary)]/40 flex items-center justify-center text-[var(--accent-primary)]">
              <TerminalSquare className="w-4 h-4" />
            </span>
            <span className="text-base">CodeMentor AI</span>
          </Link>

          <nav className="flex items-center gap-1">
            <Link
              href="/"
              className={cn(
                "flex items-center gap-2 px-3 py-1.5 rounded-md text-sm font-medium transition-colors",
                pathname === "/" || pathname.startsWith("/problems")
                  ? "bg-[var(--bg-elevated)] text-[var(--text-primary)] border border-[var(--border-subtle)]"
                  : "text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-elevated)]/60"
              )}
            >
              <Code2 className="w-4 h-4" />
              <span>Coding Problems</span>
            </Link>

            <Link
              href="/aptitude"
              className={cn(
                "flex items-center gap-2 px-3 py-1.5 rounded-md text-sm font-medium transition-colors",
                pathname.startsWith("/aptitude")
                  ? "bg-[var(--bg-elevated)] text-[var(--text-primary)] border border-[var(--border-subtle)]"
                  : "text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-elevated)]/60"
              )}
            >
              <BrainCircuit className="w-4 h-4" />
              <span>Aptitude & Core CS</span>
            </Link>
          </nav>
        </div>

        <div className="flex items-center gap-3">
          {installPrompt && (
            <button
              onClick={handleInstall}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium bg-[var(--accent-primary)] text-[#04120c] hover:bg-[var(--accent-primary-hover)] transition-colors cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Install App</span>
            </button>
          )}

          {geminiConfigured === false && (
            <div
              title="Add GEMINI_API_KEY to .env.local to enable AI problem generation & Socratic tutor"
              className="flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium bg-[var(--accent-amber)]/15 text-[var(--accent-amber)] border border-[var(--accent-amber)]/30"
            >
              <AlertTriangle className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">GEMINI_API_KEY missing</span>
            </div>
          )}

          {geminiConfigured === true && (
            <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium bg-[var(--accent-primary)]/10 text-[var(--accent-primary)] border border-[var(--accent-primary)]/25">
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">{geminiModel}</span>
            </div>
          )}
        </div>
      </div>
    </header>
  );
}
