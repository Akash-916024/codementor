"use client";

import { useEffect, useState } from "react";
import { KeyRound, Eye, EyeOff, CheckCircle2, AlertTriangle, Trash2, X, ExternalLink } from "lucide-react";
import {
  clearStoredGeminiKey,
  getStoredGeminiKey,
  OPEN_API_KEY_MODAL_EVENT,
  setStoredGeminiKey,
} from "@/lib/byok";

interface ApiKeyModalProps {
  open?: boolean;
  onClose?: () => void;
}

export function ApiKeyModal({ open: controlledOpen, onClose }: ApiKeyModalProps) {
  const [internalOpen, setInternalOpen] = useState(false);
  const [inputKey, setInputKey] = useState("");
  const [showKey, setShowKey] = useState(false);
  const [testing, setTesting] = useState(false);
  const [status, setStatus] = useState<{ type: "ok" | "error"; text: string } | null>(null);

  const isOpen = controlledOpen ?? internalOpen;

  const close = () => {
    setInternalOpen(false);
    setStatus(null);
    onClose?.();
  };

  useEffect(() => {
    const handleOpen = () => {
      setInputKey(getStoredGeminiKey());
      setStatus(null);
      setInternalOpen(true);
    };
    window.addEventListener(OPEN_API_KEY_MODAL_EVENT, handleOpen);
    return () => window.removeEventListener(OPEN_API_KEY_MODAL_EVENT, handleOpen);
  }, []);

  useEffect(() => {
    if (isOpen) {
      setInputKey(getStoredGeminiKey());
    }
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") close();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  });

  if (!isOpen) return null;

  const handleTestKey = async () => {
    const trimmed = inputKey.trim();
    if (!trimmed) {
      setStatus({ type: "error", text: "Please paste a Gemini API key first." });
      return;
    }

    setTesting(true);
    setStatus(null);
    try {
      const res = await fetch("/api/ai/validate-key", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-gemini-api-key": trimmed,
        },
      });
      const data = await res.json();
      if (res.ok && data.ok) {
        setStatus({
          type: "ok",
          text: `Valid key! Connected to ${data.model || "gemini-3.1-flash-lite"}.`,
        });
      } else {
        setStatus({
          type: "error",
          text: data.error || data.message || "Key validation failed.",
        });
      }
    } catch {
      setStatus({ type: "error", text: "Network error while validating key." });
    } finally {
      setTesting(false);
    }
  };

  const handleSave = () => {
    const trimmed = inputKey.trim();
    if (!trimmed) {
      setStatus({ type: "error", text: "Enter a key to save, or click Clear Key." });
      return;
    }
    setStoredGeminiKey(trimmed);
    setStatus({ type: "ok", text: "Saved to this device's localStorage." });
    setTimeout(() => close(), 400);
  };

  const handleClear = () => {
    clearStoredGeminiKey();
    setInputKey("");
    setStatus({ type: "ok", text: "Cleared saved API key from this device." });
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-xs p-4"
      onClick={close}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="byok-modal-title"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md rounded-xl bg-[var(--bg-surface)] border border-[var(--border-strong)] p-5 space-y-4 shadow-2xl"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <span className="w-8 h-8 rounded-lg bg-[var(--accent-sky)]/15 border border-[var(--accent-sky)]/30 flex items-center justify-center text-[var(--accent-sky)]">
              <KeyRound className="w-4 h-4" />
            </span>
            <div>
              <h2 id="byok-modal-title" className="text-sm font-semibold text-[var(--text-primary)]">
                Gemini API Key (BYOK)
              </h2>
              <p className="text-xs text-[var(--text-secondary)]">
                Stored locally in your browser. Sent only when calling AI routes.
              </p>
            </div>
          </div>

          <button
            onClick={close}
            aria-label="Close API Key settings"
            className="p-1 rounded-md text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="space-y-2">
          <label htmlFor="gemini-key-input" className="block text-xs font-medium text-[var(--text-secondary)]">
            Your Google Gemini API Key
          </label>
          <div className="relative">
            <input
              id="gemini-key-input"
              type={showKey ? "text" : "password"}
              value={inputKey}
              onChange={(e) => setInputKey(e.target.value)}
              placeholder="AIzaSy..."
              autoComplete="off"
              className="w-full pr-10 pl-3 py-2 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-xs font-mono text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent-sky)] focus:outline-none"
            />
            <button
              type="button"
              onClick={() => setShowKey((s) => !s)}
              aria-label={showKey ? "Hide API key" : "Show API key"}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
            >
              {showKey ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
            </button>
          </div>

          <a
            href="https://aistudio.google.com/apikey"
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1 text-xs text-[var(--accent-sky)] hover:underline"
          >
            <span>Get a free Gemini API key from Google AI Studio</span>
            <ExternalLink className="w-3 h-3" />
          </a>
        </div>

        {status && (
          <div
            className={
              status.type === "ok"
                ? "p-2.5 rounded-lg bg-[var(--accent-primary)]/10 border border-[var(--accent-primary)]/30 text-xs text-[var(--accent-primary)] flex items-center gap-2"
                : "p-2.5 rounded-lg bg-[var(--accent-rose)]/10 border border-[var(--accent-rose)]/30 text-xs text-[var(--accent-rose)] flex items-center gap-2"
            }
          >
            {status.type === "ok" ? (
              <CheckCircle2 className="w-4 h-4 shrink-0" />
            ) : (
              <AlertTriangle className="w-4 h-4 shrink-0" />
            )}
            <span>{status.text}</span>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[var(--border-subtle)]">
          <button
            type="button"
            onClick={handleClear}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs text-[var(--text-secondary)] hover:text-[var(--accent-rose)] hover:bg-[var(--bg-elevated)] cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>Clear Key</span>
          </button>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleTestKey}
              disabled={testing}
              className="px-3 py-1.5 rounded-lg text-xs font-medium bg-[var(--bg-elevated)] border border-[var(--border-strong)] text-[var(--text-primary)] hover:border-[var(--accent-sky)] disabled:opacity-50 cursor-pointer"
            >
              {testing ? "Testing..." : "Test Key"}
            </button>
            <button
              type="button"
              onClick={handleSave}
              className="px-4 py-1.5 rounded-lg text-xs font-medium bg-[var(--accent-primary)] text-[#04120c] hover:bg-[var(--accent-primary-hover)] cursor-pointer"
            >
              Save Key
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
