"use client";

import { useEffect, useState, useCallback, useRef } from "react";
import {
  Timer,
  Sparkles,
  CheckCircle2,
  XCircle,
  Play,
  RotateCcw,
  AlertTriangle,
  Pause,
  Lock,
  ArrowRight,
  Clock,
  Gauge,
  Flame,
  X,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { getGeminiHeaders, openApiKeyModal } from "@/lib/byok";

interface AptitudeItem {
  id: number;
  category: string;
  difficulty: string;
  question: string;
  options: string[];
  correctIndex: number;
  explanation: string | null;
}

interface CategoryCount {
  name: string;
  count: number;
}

interface GeminiExplanation {
  shortcutOrFormula: string;
  stepByStep: string;
  optionTraps: { option: string; whyWrong: string }[];
}

type TimerMode = "session" | "per_question" | "untimed";
type SessionDurationOption = "auto" | "600" | "900" | "1800";
type PerQuestionDurationOption = "45" | "60" | "90";

export default function AptitudePage() {
  const [questions, setQuestions] = useState<AptitudeItem[]>([]);
  const [categories, setCategories] = useState<CategoryCount[]>([]);
  const [selectedCategory, setSelectedCategory] = useState("All");
  const [loading, setLoading] = useState(true);

  const [answers, setAnswers] = useState<Record<number, number>>({});
  const [submitted, setSubmitted] = useState(false);
  const [scoreResult, setScoreResult] = useState<{
    score: number;
    total: number;
    totalTimeSec: number;
    avgTimeSec: number;
    slowest: { id: number; index: number; question: string; seconds: number; status: string }[];
  } | null>(null);

  // Timer configuration
  const [timerMode, setTimerMode] = useState<TimerMode>("session");
  const [sessionDurationOpt, setSessionDurationOpt] = useState<SessionDurationOption>("auto");
  const [perQuestionOpt, setPerQuestionOpt] = useState<PerQuestionDurationOption>("60");

  // Active quiz & countdown state
  const [quizActive, setQuizActive] = useState(false);
  const [pausedForExplain, setPausedForExplain] = useState(false);
  const [manualPaused, setManualPaused] = useState(false);
  const [totalInitialSec, setTotalInitialSec] = useState(0);
  const [secondsLeft, setSecondsLeft] = useState(0);
  const [elapsedSec, setElapsedSec] = useState(0);

  // Per-question mode & analytics state
  const [activeQuestionIdx, setActiveQuestionIdx] = useState(0);
  const [lockedQuestionIds, setLockedQuestionIds] = useState<Record<number, boolean>>({});
  const [timePerQuestion, setTimePerQuestion] = useState<Record<number, number>>({});

  // Gemini "Explain & Teach" state per question
  const [explainingId, setExplainingId] = useState<number | null>(null);
  const [aiExplanations, setAiExplanations] = useState<Record<number, GeminiExplanation>>({});
  const [openExplanationId, setOpenExplanationId] = useState<number | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const submittingRef = useRef(false);

  const loadQuestions = useCallback(async () => {
    setLoading(true);
    setSubmitted(false);
    setScoreResult(null);
    setAnswers({});
    setQuizActive(false);
    setPausedForExplain(false);
    setManualPaused(false);
    setSecondsLeft(0);
    setElapsedSec(0);
    setActiveQuestionIdx(0);
    setLockedQuestionIds({});
    setTimePerQuestion({});
    setOpenExplanationId(null);
    submittingRef.current = false;

    try {
      const params = new URLSearchParams({ limit: "25" });
      if (selectedCategory !== "All") params.set("category", selectedCategory);
      const res = await fetch(`/api/aptitude?${params.toString()}`);
      const data = await res.json();
      if (res.ok) {
        setQuestions(data.questions || []);
        setCategories(data.categories || []);
      }
    } finally {
      setLoading(false);
    }
  }, [selectedCategory]);

  useEffect(() => {
    loadQuestions();
  }, [loadQuestions]);

  const handleSubmitQuiz = useCallback(async () => {
    if (submitted || submittingRef.current || questions.length === 0) return;
    submittingRef.current = true;
    setQuizActive(false);
    setPausedForExplain(false);
    setManualPaused(false);

    const payload = questions.map((q) => ({
      questionId: q.id,
      selectedIndex: answers[q.id] ?? -1,
      timeSpentSec: timePerQuestion[q.id] ?? 0,
    }));

    const finalTotalTime = elapsedSec;

    try {
      const res = await fetch("/api/aptitude", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "submit",
          category: selectedCategory,
          timeSpentSec: finalTotalTime,
          answers: payload,
        }),
      });
      const data = await res.json();
      if (res.ok) {
        const slowest = questions
          .map((q, idx) => {
            const sec = timePerQuestion[q.id] ?? 0;
            const picked = answers[q.id];
            const status =
              picked === undefined || picked === -1
                ? "Skipped"
                : picked === q.correctIndex
                  ? "Correct"
                  : "Wrong";
            return {
              id: q.id,
              index: idx + 1,
              question: q.question,
              seconds: sec,
              status,
            };
          })
          .sort((a, b) => b.seconds - a.seconds)
          .slice(0, 3);

        setSubmitted(true);
        setScoreResult({
          score: data.score,
          total: data.total,
          totalTimeSec: finalTotalTime,
          avgTimeSec: questions.length > 0 ? Math.round(finalTotalTime / questions.length) : 0,
          slowest,
        });
      }
    } finally {
      submittingRef.current = false;
    }
  }, [answers, elapsedSec, questions, selectedCategory, submitted, timePerQuestion]);

  // Main 1-second tick loop
  useEffect(() => {
    if (!quizActive || submitted || pausedForExplain || manualPaused) return;

    const id = setInterval(() => {
      setElapsedSec((prev) => prev + 1);

      // Attribute 1s to the currently active question
      const activeQ = questions[activeQuestionIdx];
      if (activeQ) {
        setTimePerQuestion((prev) => ({
          ...prev,
          [activeQ.id]: (prev[activeQ.id] ?? 0) + 1,
        }));
      }

      if (timerMode === "untimed") return;

      setSecondsLeft((prev) => {
        if (prev <= 1) {
          if (timerMode === "session") {
            clearInterval(id);
            setTimeout(() => handleSubmitQuiz(), 0);
            return 0;
          }

          // per_question mode: lock current question and advance (or submit if last)
          if (activeQ) {
            setLockedQuestionIds((locked) => ({ ...locked, [activeQ.id]: true }));
          }
          if (activeQuestionIdx + 1 < questions.length) {
            setActiveQuestionIdx((idx) => idx + 1);
            return Number.parseInt(perQuestionOpt, 10);
          } else {
            clearInterval(id);
            setTimeout(() => handleSubmitQuiz(), 0);
            return 0;
          }
        }
        return prev - 1;
      });
    }, 1000);

    return () => clearInterval(id);
  }, [
    quizActive,
    submitted,
    pausedForExplain,
    manualPaused,
    timerMode,
    questions,
    activeQuestionIdx,
    perQuestionOpt,
    handleSubmitQuiz,
  ]);

  const startQuiz = () => {
    if (questions.length === 0) return;
    setAnswers({});
    setSubmitted(false);
    setScoreResult(null);
    setElapsedSec(0);
    setActiveQuestionIdx(0);
    setLockedQuestionIds({});
    setTimePerQuestion({});
    setPausedForExplain(false);
    setManualPaused(false);
    setOpenExplanationId(null);

    if (timerMode === "session") {
      const totalSec =
        sessionDurationOpt === "auto"
          ? Math.max(60, questions.length * 60)
          : Number.parseInt(sessionDurationOpt, 10);
      setTotalInitialSec(totalSec);
      setSecondsLeft(totalSec);
    } else if (timerMode === "per_question") {
      const qSec = Number.parseInt(perQuestionOpt, 10);
      setTotalInitialSec(qSec);
      setSecondsLeft(qSec);
    } else {
      setTotalInitialSec(0);
      setSecondsLeft(0);
    }

    setQuizActive(true);
  };

  const handleNextQuestion = () => {
    if (timerMode !== "per_question") return;
    const currentQ = questions[activeQuestionIdx];
    if (currentQ) {
      setLockedQuestionIds((prev) => ({ ...prev, [currentQ.id]: true }));
    }
    setPausedForExplain(false);
    setOpenExplanationId(null);

    if (activeQuestionIdx + 1 < questions.length) {
      setActiveQuestionIdx((idx) => idx + 1);
      setSecondsLeft(Number.parseInt(perQuestionOpt, 10));
    } else {
      handleSubmitQuiz();
    }
  };

  const handleExplain = async (q: AptitudeItem) => {
    setErrorMsg(null);

    // Pause timer automatically while reading/loading Explain & Teach
    if (quizActive && !submitted) {
      setPausedForExplain(true);
    }

    // If already cached, just open & pause
    if (aiExplanations[q.id]) {
      setOpenExplanationId(q.id);
      return;
    }

    setExplainingId(q.id);
    try {
      const res = await fetch("/api/aptitude", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...getGeminiHeaders(),
        },
        body: JSON.stringify({
          action: "explain",
          questionId: q.id,
          selectedIndex: answers[q.id],
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        if (res.status === 401 && data.error === "GEMINI_API_KEY_REQUIRED") {
          openApiKeyModal();
        }
        setErrorMsg(data.message || data.error || "Failed to get Gemini explanation");
        return;
      }
      setAiExplanations((prev) => ({
        ...prev,
        [q.id]: data.explanation,
      }));
      setOpenExplanationId(q.id);
    } finally {
      setExplainingId(null);
    }
  };

  const handleDismissExplanation = () => {
    setOpenExplanationId(null);
    setPausedForExplain(false);
  };

  const formatTime = (sec: number) => {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
  };

  // Visual alert state for countdown modes
  const isCountdown = timerMode !== "untimed";
  const pctRemaining = totalInitialSec > 0 ? secondsLeft / totalInitialSec : 1;
  const isCritical = isCountdown && quizActive && secondsLeft > 0 && secondsLeft < 30;
  const isWarning = isCountdown && quizActive && !isCritical && pctRemaining < 0.2;
  const isPaused = pausedForExplain || manualPaused;

  const displayedQuestions =
    quizActive && timerMode === "per_question" && !submitted
      ? questions.slice(activeQuestionIdx, activeQuestionIdx + 1)
      : questions;

  return (
    <div className="max-w-[1100px] w-full mx-auto px-4 sm:px-6 py-6 flex flex-col gap-6">
      {/* Sticky Countdown Header when Quiz is Active */}
      {quizActive && !submitted && (
        <div className="sticky top-14 z-30 -mx-4 sm:-mx-6 px-4 sm:px-6 py-3 bg-[var(--bg-surface)]/95 backdrop-blur-sm border-b border-[var(--border-subtle)] flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div
              className={cn(
                "flex items-center gap-2 px-3.5 py-1.5 rounded-lg border font-mono text-sm font-semibold transition-colors",
                isCritical
                  ? "bg-[var(--accent-rose)]/20 border-[var(--accent-rose)]/60 text-[var(--accent-rose)] animate-pulse"
                  : isWarning
                    ? "bg-[var(--accent-amber)]/15 border-[var(--accent-amber)]/50 text-[var(--accent-amber)]"
                    : "bg-[var(--bg-elevated)] border-[var(--border-strong)] text-[var(--text-primary)]"
              )}
            >
              <Timer className="w-4 h-4" />
              <span>{formatTime(isCountdown ? secondsLeft : elapsedSec)}</span>
              {isPaused && (
                <span className="text-[11px] font-sans font-medium px-1.5 py-0.5 rounded bg-[var(--accent-sky)]/20 text-[var(--accent-sky)]">
                  Paused
                </span>
              )}
            </div>

            <div className="text-xs text-[var(--text-secondary)]">
              {timerMode === "session" && "Full Session Countdown"}
              {timerMode === "per_question" &&
                `Question ${activeQuestionIdx + 1} of ${questions.length}`}
              {timerMode === "untimed" && "Untimed Practice Stopwatch"}
            </div>
          </div>

          <div className="flex items-center gap-2">
            {pausedForExplain ? (
              <button
                onClick={handleDismissExplanation}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium bg-[var(--accent-sky)] text-[#04121a] hover:opacity-90 cursor-pointer"
              >
                <Play className="w-3.5 h-3.5" />
                <span>Resume Timer</span>
              </button>
            ) : (
              <button
                onClick={() => setManualPaused((p) => !p)}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
              >
                {manualPaused ? <Play className="w-3.5 h-3.5" /> : <Pause className="w-3.5 h-3.5" />}
                <span>{manualPaused ? "Resume" : "Pause"}</span>
              </button>
            )}

            <button
              onClick={handleSubmitQuiz}
              className="px-4 py-1.5 rounded-md text-xs font-medium bg-[var(--accent-primary)] text-[#04120c] hover:bg-[var(--accent-primary-hover)] cursor-pointer"
            >
              Finish & Grade
            </button>
          </div>
        </div>
      )}

      {/* Header & Pre-Quiz Timer Mode Selector */}
      <section className="flex flex-col gap-5 border-b border-[var(--border-subtle)] pb-6">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div>
            <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-[var(--text-primary)]">
              Aptitude & Core CS Rounds
            </h1>
            <p className="mt-1.5 text-sm text-[var(--text-secondary)]">
              Exam-mode practice across Quantitative, Logical, Verbal, DBMS, OS, CN, OOPs, and SQL.
            </p>
          </div>

          {!quizActive && !submitted && (
            <button
              onClick={startQuiz}
              disabled={questions.length === 0}
              className="flex items-center gap-2 px-5 py-2.5 rounded-lg text-xs font-medium bg-[var(--accent-primary)] text-[#04120c] hover:bg-[var(--accent-primary-hover)] disabled:opacity-40 transition-colors cursor-pointer self-start sm:self-auto"
            >
              <Play className="w-3.5 h-3.5" />
              <span>Start Quiz ({questions.length} Qs)</span>
            </button>
          )}
        </div>

        {/* Timer Mode Selector (shown before starting) */}
        {!quizActive && !submitted && (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <div
              onClick={() => setTimerMode("session")}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => e.key === "Enter" && setTimerMode("session")}
              className={cn(
                "p-4 rounded-xl border transition-colors cursor-pointer space-y-2.5",
                timerMode === "session"
                  ? "bg-[var(--bg-elevated)] border-[var(--accent-primary)]"
                  : "bg-[var(--bg-surface)] border-[var(--border-subtle)] hover:border-[var(--border-strong)]"
              )}
            >
              <div className="flex items-center justify-between">
                <span className="text-sm font-semibold text-[var(--text-primary)]">
                  Full Session Timer
                </span>
                <Timer className="w-4 h-4 text-[var(--accent-primary)]" />
              </div>
              <p className="text-xs text-[var(--text-secondary)]">
                Single countdown for the entire round. Auto-submits at 00:00.
              </p>
              {timerMode === "session" && (
                <div className="flex flex-wrap gap-1.5 pt-1" onClick={(e) => e.stopPropagation()}>
                  {[
                    { val: "auto", label: `Auto (${questions.length}m)` },
                    { val: "600", label: "10m" },
                    { val: "900", label: "15m" },
                    { val: "1800", label: "30m" },
                  ].map((opt) => (
                    <button
                      key={opt.val}
                      onClick={() => setSessionDurationOpt(opt.val as SessionDurationOption)}
                      className={cn(
                        "px-2.5 py-1 rounded text-xs font-mono border cursor-pointer",
                        sessionDurationOpt === opt.val
                          ? "bg-[var(--accent-primary)]/20 border-[var(--accent-primary)] text-[var(--accent-primary)]"
                          : "bg-[var(--bg-canvas)] border-[var(--border-subtle)] text-[var(--text-secondary)]"
                      )}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div
              onClick={() => setTimerMode("per_question")}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => e.key === "Enter" && setTimerMode("per_question")}
              className={cn(
                "p-4 rounded-xl border transition-colors cursor-pointer space-y-2.5",
                timerMode === "per_question"
                  ? "bg-[var(--bg-elevated)] border-[var(--accent-sky)]"
                  : "bg-[var(--bg-surface)] border-[var(--border-subtle)] hover:border-[var(--border-strong)]"
              )}
            >
              <div className="flex items-center justify-between">
                <span className="text-sm font-semibold text-[var(--text-primary)]">
                  Per-Question Timer
                </span>
                <Gauge className="w-4 h-4 text-[var(--accent-sky)]" />
              </div>
              <p className="text-xs text-[var(--text-secondary)]">
                Locks each question and auto-advances when its countdown expires.
              </p>
              {timerMode === "per_question" && (
                <div className="flex flex-wrap gap-1.5 pt-1" onClick={(e) => e.stopPropagation()}>
                  {[
                    { val: "45", label: "45s / Q" },
                    { val: "60", label: "60s / Q" },
                    { val: "90", label: "90s / Q" },
                  ].map((opt) => (
                    <button
                      key={opt.val}
                      onClick={() => setPerQuestionOpt(opt.val as PerQuestionDurationOption)}
                      className={cn(
                        "px-2.5 py-1 rounded text-xs font-mono border cursor-pointer",
                        perQuestionOpt === opt.val
                          ? "bg-[var(--accent-sky)]/20 border-[var(--accent-sky)] text-[var(--accent-sky)]"
                          : "bg-[var(--bg-canvas)] border-[var(--border-subtle)] text-[var(--text-secondary)]"
                      )}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div
              onClick={() => setTimerMode("untimed")}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => e.key === "Enter" && setTimerMode("untimed")}
              className={cn(
                "p-4 rounded-xl border transition-colors cursor-pointer space-y-2.5",
                timerMode === "untimed"
                  ? "bg-[var(--bg-elevated)] border-[var(--accent-amber)]"
                  : "bg-[var(--bg-surface)] border-[var(--border-subtle)] hover:border-[var(--border-strong)]"
              )}
            >
              <div className="flex items-center justify-between">
                <span className="text-sm font-semibold text-[var(--text-primary)]">
                  Untimed Practice
                </span>
                <Clock className="w-4 h-4 text-[var(--accent-amber)]" />
              </div>
              <p className="text-xs text-[var(--text-secondary)]">
                Tracks total elapsed time with a stopwatch without auto-submitting.
              </p>
            </div>
          </div>
        )}
      </section>

      {/* Category Pills (locked during active quiz so user doesn't lose progress) */}
      {!quizActive && (
        <section className="flex flex-wrap gap-2">
          <button
            onClick={() => setSelectedCategory("All")}
            className={cn(
              "px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors cursor-pointer",
              selectedCategory === "All"
                ? "bg-[var(--bg-elevated)] text-[var(--text-primary)] border-[var(--border-strong)]"
                : "bg-[var(--bg-surface)] text-[var(--text-secondary)] border-[var(--border-subtle)] hover:text-[var(--text-primary)]"
            )}
          >
            All Categories
          </button>
          {categories.map((c) => (
            <button
              key={c.name}
              onClick={() => setSelectedCategory(c.name)}
              className={cn(
                "px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors cursor-pointer",
                selectedCategory === c.name
                  ? "bg-[var(--bg-elevated)] text-[var(--text-primary)] border-[var(--border-strong)]"
                  : "bg-[var(--bg-surface)] text-[var(--text-secondary)] border-[var(--border-subtle)] hover:text-[var(--text-primary)]"
              )}
            >
              {c.name} ({c.count})
            </button>
          ))}
        </section>
      )}

      {errorMsg && (
        <div className="p-3 rounded-lg bg-[var(--accent-amber)]/15 border border-[var(--accent-amber)]/30 text-xs text-[var(--accent-amber)] flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* Scorecard & Time Analytics */}
      {scoreResult && (
        <section className="p-5 rounded-xl bg-[var(--bg-elevated)] border border-[var(--accent-primary)]/40 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h2 className="text-lg font-semibold text-[var(--text-primary)]">
                Quiz Completed: {scoreResult.score} / {scoreResult.total} Correct
              </h2>
              <p className="text-xs text-[var(--text-secondary)] mt-0.5">
                Accuracy:{" "}
                <strong className="text-[var(--accent-primary)]">
                  {scoreResult.total > 0
                    ? Math.round((scoreResult.score / scoreResult.total) * 100)
                    : 0}
                  %
                </strong>
              </p>
            </div>
            <button
              onClick={loadQuestions}
              className="flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-medium bg-[var(--bg-surface)] border border-[var(--border-strong)] text-[var(--text-primary)] hover:border-[var(--accent-sky)] cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>New Session</span>
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
            <div className="p-3.5 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-subtle)]">
              <div className="text-[var(--text-muted)]">Total Time Taken</div>
              <div className="mt-1 font-mono text-lg font-semibold text-[var(--text-primary)]">
                {formatTime(scoreResult.totalTimeSec)}
              </div>
            </div>
            <div className="p-3.5 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-subtle)]">
              <div className="text-[var(--text-muted)]">Avg Time / Question</div>
              <div className="mt-1 font-mono text-lg font-semibold text-[var(--accent-sky)]">
                {scoreResult.avgTimeSec}s
              </div>
            </div>
            <div className="p-3.5 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-subtle)]">
              <div className="text-[var(--text-muted)]">Skipped Questions</div>
              <div className="mt-1 font-mono text-lg font-semibold text-[var(--accent-amber)]">
                {
                  questions.filter((q) => answers[q.id] === undefined || answers[q.id] === -1)
                    .length
                }
              </div>
            </div>
          </div>

          {scoreResult.slowest.length > 0 && (
            <div className="space-y-2">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-[var(--accent-amber)]">
                <Flame className="w-3.5 h-3.5" />
                <span>Slowest Questions (Speed Focus)</span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                {scoreResult.slowest.map((item) => (
                  <div
                    key={item.id}
                    className="p-3 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-xs space-y-1"
                  >
                    <div className="flex items-center justify-between font-mono">
                      <span className="text-[var(--text-muted)]">Q{item.index}</span>
                      <span className="text-[var(--accent-amber)] font-semibold">
                        {item.seconds}s · {item.status}
                      </span>
                    </div>
                    <p className="text-[var(--text-secondary)] line-clamp-2">{item.question}</p>
                  </div>
                ))}
              </div>
            </div>
          )}
        </section>
      )}

      {/* Questions List */}
      <section className="space-y-4">
        {loading ? (
          <div className="p-8 text-center text-sm text-[var(--text-secondary)]">
            Loading questions...
          </div>
        ) : (
          displayedQuestions.map((q) => {
            const globalIdx = questions.findIndex((item) => item.id === q.id);
            const selected = answers[q.id];
            const isLocked = Boolean(lockedQuestionIds[q.id]);
            const aiExp = aiExplanations[q.id];
            const isExpOpen = openExplanationId === q.id || (!quizActive && Boolean(aiExp));
            const isCorrect = submitted && selected === q.correctIndex;

            return (
              <div
                key={q.id}
                className={cn(
                  "p-5 rounded-xl bg-[var(--bg-surface)] border space-y-4 transition-colors",
                  quizActive && activeQuestionIdx === globalIdx
                    ? "border-[var(--accent-sky)]/50"
                    : "border-[var(--border-subtle)]"
                )}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs">
                    <span className="font-mono text-[var(--text-muted)]">Q{globalIdx + 1}</span>
                    <span className="px-2 py-0.5 rounded bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-[var(--text-secondary)]">
                      {q.category}
                    </span>
                    <span
                      className={cn(
                        "px-2 py-0.5 rounded font-medium",
                        q.difficulty === "Easy" &&
                          "bg-[var(--accent-primary)]/15 text-[var(--accent-primary)]",
                        q.difficulty === "Medium" &&
                          "bg-[var(--accent-amber)]/15 text-[var(--accent-amber)]",
                        q.difficulty === "Hard" &&
                          "bg-[var(--accent-rose)]/15 text-[var(--accent-rose)]"
                      )}
                    >
                      {q.difficulty}
                    </span>
                    {isLocked && (
                      <span className="flex items-center gap-1 px-2 py-0.5 rounded bg-[var(--accent-rose)]/15 text-[var(--accent-rose)]">
                        <Lock className="w-3 h-3" /> Time Locked
                      </span>
                    )}
                    {submitted && (
                      <span className="font-mono text-[var(--text-muted)]">
                        {timePerQuestion[q.id] ?? 0}s
                      </span>
                    )}
                  </div>

                  <button
                    onClick={() => handleExplain(q)}
                    disabled={explainingId === q.id}
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium bg-[var(--accent-sky)]/15 text-[var(--accent-sky)] border border-[var(--accent-sky)]/30 hover:bg-[var(--accent-sky)]/25 transition-colors cursor-pointer disabled:opacity-50"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>{explainingId === q.id ? "Explaining..." : "Explain & Teach"}</span>
                  </button>
                </div>

                <p className="text-sm sm:text-base font-medium text-[var(--text-primary)] leading-relaxed">
                  {q.question}
                </p>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {q.options.map((opt, optIdx) => {
                    const isPicked = selected === optIdx;
                    const showCorrect = submitted && optIdx === q.correctIndex;
                    const showWrong = submitted && isPicked && optIdx !== q.correctIndex;

                    return (
                      <button
                        key={optIdx}
                        disabled={submitted || isLocked}
                        onClick={() => {
                          setActiveQuestionIdx(globalIdx);
                          setAnswers((prev) => ({
                            ...prev,
                            [q.id]: optIdx,
                          }));
                        }}
                        className={cn(
                          "text-left px-3.5 py-2.5 rounded-lg border text-xs sm:text-sm transition-colors flex items-center justify-between gap-2 cursor-pointer disabled:cursor-default",
                          showCorrect
                            ? "bg-[var(--accent-primary)]/15 border-[var(--accent-primary)] text-[var(--text-primary)]"
                            : showWrong
                              ? "bg-[var(--accent-rose)]/15 border-[var(--accent-rose)] text-[var(--text-primary)]"
                              : isPicked
                                ? "bg-[var(--bg-elevated)] border-[var(--accent-sky)] text-[var(--text-primary)]"
                                : "bg-[var(--bg-canvas)] border-[var(--border-subtle)] text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]"
                        )}
                      >
                        <span>{opt}</span>
                        {showCorrect && (
                          <CheckCircle2 className="w-4 h-4 text-[var(--accent-primary)] shrink-0" />
                        )}
                        {showWrong && (
                          <XCircle className="w-4 h-4 text-[var(--accent-rose)] shrink-0" />
                        )}
                      </button>
                    );
                  })}
                </div>

                {quizActive && timerMode === "per_question" && !submitted && (
                  <div className="flex justify-end pt-1">
                    <button
                      onClick={handleNextQuestion}
                      className="flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-medium bg-[var(--accent-sky)] text-[#04121a] hover:opacity-90 cursor-pointer"
                    >
                      <span>
                        {activeQuestionIdx + 1 < questions.length
                          ? "Lock & Next Question"
                          : "Lock & Finish Quiz"}
                      </span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}

                {submitted && q.explanation && (
                  <div
                    className={cn(
                      "p-3 rounded-lg text-xs border",
                      isCorrect
                        ? "bg-[var(--accent-primary)]/5 border-[var(--accent-primary)]/25 text-[var(--text-secondary)]"
                        : "bg-[var(--bg-canvas)] border-[var(--border-subtle)] text-[var(--text-secondary)]"
                    )}
                  >
                    <strong className="text-[var(--text-primary)]">Answer Key: </strong>
                    {q.explanation}
                  </div>
                )}

                {aiExp && isExpOpen && (
                  <div className="p-4 rounded-lg bg-[var(--bg-code)] border border-[var(--accent-sky)]/30 space-y-2.5 text-xs">
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-[var(--accent-sky)]">
                        Gemini Coach Breakdown {pausedForExplain && "(Timer Paused)"}
                      </span>
                      {quizActive && !submitted && (
                        <button
                          onClick={handleDismissExplanation}
                          className="flex items-center gap-1 text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
                        >
                          <X className="w-3.5 h-3.5" />
                          <span>Close & Resume</span>
                        </button>
                      )}
                    </div>
                    <div>
                      <div className="font-semibold text-[var(--accent-sky)] mb-0.5">
                        Shortcut / Core Principle
                      </div>
                      <p className="text-[var(--text-primary)]">{aiExp.shortcutOrFormula}</p>
                    </div>
                    <div>
                      <div className="font-semibold text-[var(--text-secondary)] mb-0.5">
                        Step-by-Step Breakdown
                      </div>
                      <p className="text-[var(--text-secondary)] whitespace-pre-wrap">
                        {aiExp.stepByStep}
                      </p>
                    </div>
                    {aiExp.optionTraps?.length > 0 && (
                      <div>
                        <div className="font-semibold text-[var(--accent-amber)] mb-1">
                          Why Other Options Are Traps
                        </div>
                        <ul className="space-y-1 text-[var(--text-secondary)] list-disc pl-4">
                          {aiExp.optionTraps.map((t, tIdx) => (
                            <li key={tIdx}>
                              <strong className="text-[var(--text-primary)]">{t.option}:</strong>{" "}
                              {t.whyWrong}
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })
        )}
      </section>

      {!submitted && questions.length > 0 && timerMode !== "per_question" && (
        <div className="flex justify-end pt-2">
          <button
            onClick={handleSubmitQuiz}
            className="px-5 py-2.5 rounded-lg text-sm font-medium bg-[var(--accent-primary)] text-[#04120c] hover:bg-[var(--accent-primary-hover)] transition-colors cursor-pointer"
          >
            Submit Answers & View Score
          </button>
        </div>
      )}
    </div>
  );
}
