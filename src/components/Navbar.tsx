"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import {
  Code2,
  BrainCircuit,
  TerminalSquare,
  Download,
  AlertTriangle,
  CheckCircle2,
  KeyRound,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { API_KEY_CHANGED_EVENT, getStoredGeminiKey, openApiKeyModal } from "@/lib/byok";
import { ApiKeyModal } from "@/components/ApiKeyModal";

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

export function Navbar() {
  const pathname = usePathname();
  const [serverGeminiConfigured, setServerGeminiConfigured] = useState<boolean>(false);
  const [hasUserKey, setHasUserKey] = useState<boolean>(false);
  const [geminiModel, setGeminiModel] = useState<string>("gemini-3.1-flash-lite");
  const [installPrompt, setInstallPrompt] = useState<BeforeInstallPromptEvent | null>(null);

  useEffect(() => {
    setHasUserKey(Boolean(getStoredGeminiKey()));

    fetch("/api/health")
      .then((r) => r.json())
      .then((data) => {
        setServerGeminiConfigured(Boolean(data.geminiConfigured));
        if (data.geminiModel) setGeminiModel(data.geminiModel);
      })
      .catch(() => setServerGeminiConfigured(false));

    const onKeyChanged = () => {
      setHasUserKey(Boolean(getStoredGeminiKey()));
    };
    window.addEventListener(API_KEY_CHANGED_EVENT, onKeyChanged);

    const handler = (e: Event) => {
      e.preventDefault();
      setInstallPrompt(e as BeforeInstallPromptEvent);
    };
    window.addEventListener("beforeinstallprompt", handler);

    return () => {
      window.removeEventListener(API_KEY_CHANGED_EVENT, onKeyChanged);
      window.removeEventListener("beforeinstallprompt", handler);
    };
  }, []);

  const handleInstall = async () => {
    if (!installPrompt) return;
    await installPrompt.prompt();
    const { outcome } = await installPrompt.userChoice;
    if (outcome === "accepted") {
      setInstallPrompt(null);
    }
  };

  const keyReady = hasUserKey || serverGeminiConfigured;

  return (
    <>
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

          <div className="flex items-center gap-2.5">
            {installPrompt && (
              <button
                onClick={handleInstall}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium bg-[var(--accent-primary)] text-[#04120c] hover:bg-[var(--accent-primary-hover)] transition-colors cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Install App</span>
              </button>
            )}

            <button
              onClick={openApiKeyModal}
              title={
                hasUserKey
                  ? `Using your BYOK Gemini key (${geminiModel})`
                  : serverGeminiConfigured
                    ? `Using server Gemini key (${geminiModel}) — click to override`
                    : "Add your Gemini API key to enable AI features"
              }
              className={cn(
                "flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium border transition-colors cursor-pointer",
                keyReady
                  ? "bg-[var(--accent-primary)]/10 text-[var(--accent-primary)] border-[var(--accent-primary)]/30 hover:bg-[var(--accent-primary)]/20"
                  : "bg-[var(--accent-amber)]/15 text-[var(--accent-amber)] border-[var(--accent-amber)]/35 hover:bg-[var(--accent-amber)]/25"
              )}
            >
              {keyReady ? (
                <CheckCircle2 className="w-3.5 h-3.5" />
              ) : (
                <AlertTriangle className="w-3.5 h-3.5" />
              )}
              <KeyRound className="w-3.5 h-3.5" />
              <span>
                {hasUserKey
                  ? `API Key (${geminiModel})`
                  : serverGeminiConfigured
                    ? "API Key (Server)"
                    : "Add API Key"}
              </span>
            </button>
          </div>
        </div>
      </header>

      <ApiKeyModal />
    </>
  );
}
