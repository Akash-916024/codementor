"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useState, useCallback } from "react";
import {
  ArrowLeft,
  Play,
  Send,
  Sparkles,
  RotateCcw,
  CheckCircle2,
  XCircle,
  Clock,
  Cpu,
  AlertTriangle,
  MessageSquare,
  FileText,
  History,
  Trash2,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { API_KEY_CHANGED_EVENT, getGeminiHeaders, openApiKeyModal } from "@/lib/byok";

const MonacoEditor = dynamic(() => import("@monaco-editor/react"), {
  ssr: false,
  loading: () => (
    <div className="h-full w-full flex items-center justify-center bg-[var(--bg-code)] text-xs text-[var(--text-muted)]">
      Loading Monaco Editor...
    </div>
  ),
});

type Lang = "python" | "javascript" | "cpp" | "java";

interface ExampleItem {
  input: string;
  output: string;
  explanation?: string;
}

interface SubmissionItem {
  id: number;
  language: string;
  status: string;
  passedTests: number;
  totalTests: number;
  score: number;
  runtimeMs: number;
  timeComplexity: string | null;
  spaceComplexity: string | null;
  optimalTime: string | null;
  optimalSpace: string | null;
  percentile: number | null;
  createdAt: string;
}

interface TutorMsg {
  id: number;
  role: string;
  content: string;
  codeDiff?: string | null;
}

interface ProblemDetail {
  id: number;
  leetcodeId: number | null;
  slug: string;
  title: string;
  difficulty: string;
  url: string;
  description: string | null;
  examplesJson: string | null;
  constraintsJson: string | null;
  starterCodeJson: string | null;
  optimalTime: string | null;
  optimalSpace: string | null;
  isGenerated: boolean;
  status: string;
  bestScore: number;
  companies: { company: string; frequency: number }[];
  submissions: SubmissionItem[];
  tutorMessages: TutorMsg[];
}

interface TestResult {
  id: number;
  isSample: boolean;
  input: string;
  expectedOutput: string;
  actualOutput: string;
  stderr: string;
  compileError: string;
  passed: boolean;
  runtimeMs: number;
  engine: string;
}

interface EvalResult {
  score: number;
  problemStatus: string;
  submission: SubmissionItem;
  evaluation?: {
    timeComplexity: string;
    spaceComplexity: string;
    optimalTime: string;
    optimalSpace: string;
    percentile: number;
    summary: string;
    strengths: string[];
    improvements: string[];
  } | null;
}

const MONACO_LANG_MAP: Record<Lang, string> = {
  python: "python",
  javascript: "javascript",
  cpp: "cpp",
  java: "java",
};

export default function ProblemWorkspacePage() {
  const params = useParams<{ slug: string }>();
  const slug = params?.slug || "";

  const [problem, setProblem] = useState<ProblemDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [generating, setGenerating] = useState(false);
  const [apiError, setApiError] = useState<string | null>(null);

  const [leftTab, setLeftTab] = useState<"description" | "tutor" | "submissions">("description");
  const [language, setLanguage] = useState<Lang>("python");
  const [codeByLang, setCodeByLang] = useState<Record<Lang, string>>({
    python: "",
    javascript: "",
    cpp: "",
    java: "",
  });

  const [running, setRunning] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [testResults, setTestResults] = useState<TestResult[]>([]);
  const [execMeta, setExecMeta] = useState<{
    passedCount: number;
    totalCount: number;
    avgRuntimeMs: number;
    engine: string;
  } | null>(null);
  const [evalResult, setEvalResult] = useState<EvalResult | null>(null);

  // Tutor state
  const [tutorMessages, setTutorMessages] = useState<TutorMsg[]>([]);
  const [tutorInput, setTutorInput] = useState("");
  const [tutorLoading, setTutorLoading] = useState(false);

  const loadProblem = useCallback(async () => {
    if (!slug) return;
    setLoading(true);
    setApiError(null);
    try {
      const res = await fetch(`/api/problems/${slug}`);
      const data = await res.json();
      if (!res.ok) {
        setApiError(data.error || "Failed to load problem");
        return;
      }

      let p: ProblemDetail = data.problem;
      if (!p.isGenerated || !p.description) {
        setGenerating(true);
        const genRes = await fetch("/api/problem/generate", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            ...getGeminiHeaders(),
          },
          body: JSON.stringify({ slug }),
        });
        const genData = await genRes.json();
        setGenerating(false);

        if (genRes.ok && genData.problem) {
          p = {
            ...p,
            ...genData.problem,
            submissions: p.submissions,
            tutorMessages: p.tutorMessages,
          };
        } else {
          if (genRes.status === 401 && genData.error === "GEMINI_API_KEY_REQUIRED") {
            openApiKeyModal();
          }
          setApiError(genData.message || genData.error || "Could not generate problem details.");
        }
      }

      setProblem(p);
      setTutorMessages(p.tutorMessages || []);

      if (p.starterCodeJson) {
        const starter = JSON.parse(p.starterCodeJson) as Partial<Record<Lang, string>>;
        setCodeByLang({
          python: starter.python || "# Write your Python solution here\n",
          javascript: starter.javascript || "// Write your JavaScript solution here\n",
          cpp: starter.cpp || "// Write your C++ solution here\n",
          java: starter.java || "// Write your Java solution here\n",
        });
      }
    } finally {
      setLoading(false);
    }
  }, [slug]);

  useEffect(() => {
    loadProblem();
  }, [loadProblem]);

  useEffect(() => {
    const onKeyChanged = () => {
      if (problem && !problem.isGenerated) {
        loadProblem();
      }
    };
    window.addEventListener(API_KEY_CHANGED_EVENT, onKeyChanged);
    return () => window.removeEventListener(API_KEY_CHANGED_EVENT, onKeyChanged);
  }, [problem, loadProblem]);

  const handleResetCode = () => {
    if (!problem?.starterCodeJson) return;
    const starter = JSON.parse(problem.starterCodeJson) as Partial<Record<Lang, string>>;
    setCodeByLang((prev) => ({
      ...prev,
      [language]: starter[language] || "",
    }));
  };

  const handleRunOrSubmit = async (mode: "run" | "submit") => {
    if (!problem) return;
    setApiError(null);
    setEvalResult(null);
    if (mode === "run") setRunning(true);
    else setSubmitting(true);

    try {
      const execRes = await fetch("/api/code/execute", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          slug: problem.slug,
          language,
          code: codeByLang[language],
          mode,
        }),
      });
      const execData = await execRes.json();
      if (!execRes.ok) {
        setApiError(execData.error || "Code execution failed");
        return;
      }

      setTestResults(execData.results || []);
      setExecMeta({
        passedCount: execData.passedCount ?? 0,
        totalCount: execData.totalCount ?? 0,
        avgRuntimeMs: execData.avgRuntimeMs ?? 0,
        engine: execData.engine || "local",
      });

      if (mode === "submit") {
        const hasCompileError = (execData.results || []).some((r: TestResult) =>
          Boolean(r.compileError)
        );
        const evalRes = await fetch("/api/ai/evaluate", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            ...getGeminiHeaders(),
          },
          body: JSON.stringify({
            slug: problem.slug,
            language,
            code: codeByLang[language],
            passedTests: execData.passedCount ?? 0,
            totalTests: execData.totalCount ?? 1,
            runtimeMs: execData.avgRuntimeMs ?? 0,
            hasCompileError,
          }),
        });
        const evalData = await evalRes.json();
        if (evalRes.ok) {
          setEvalResult(evalData);
          setProblem((prev) =>
            prev
              ? {
                  ...prev,
                  status: evalData.problemStatus,
                  bestScore: Math.max(prev.bestScore, evalData.score),
                  submissions: [evalData.submission, ...prev.submissions],
                }
              : prev
          );
        }
      }
    } finally {
      setRunning(false);
      setSubmitting(false);
    }
  };

  const handleAskTutor = async (customMessage?: string) => {
    if (!problem) return;
    setLeftTab("tutor");
    setTutorLoading(true);
    setApiError(null);

    const summary =
      testResults.length > 0
        ? testResults
            .map(
              (r) =>
                `Test ${r.id}: ${r.passed ? "PASS" : "FAIL"} | Input: ${r.input} | Expected: ${r.expectedOutput} | Actual: ${r.actualOutput}${r.compileError ? ` | CompileErr: ${r.compileError}` : ""}${r.stderr ? ` | Stderr: ${r.stderr}` : ""}`
            )
            .join("\n")
        : "No test execution run yet.";

    const msgText = customMessage ?? tutorInput;
    if (!customMessage) setTutorInput("");

    try {
      const res = await fetch("/api/ai/tutor", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...getGeminiHeaders(),
        },
        body: JSON.stringify({
          slug: problem.slug,
          language,
          code: codeByLang[language],
          userMessage: msgText,
          executionSummary: summary,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        if (res.status === 401 && data.error === "GEMINI_API_KEY_REQUIRED") {
          openApiKeyModal();
        }
        setApiError(data.message || data.error || "Tutor request failed");
        return;
      }

      const userBubble: TutorMsg = {
        id: Date.now(),
        role: "user",
        content:
          msgText?.trim() ||
          "Analyze my current code and test results. Guide me toward the optimal approach.",
      };
      setTutorMessages((prev) => [...prev, userBubble, data.message]);
    } finally {
      setTutorLoading(false);
    }
  };

  const handleClearTutor = async () => {
    if (!problem) return;
    await fetch(`/api/ai/tutor?slug=${encodeURIComponent(problem.slug)}`, { method: "DELETE" });
    setTutorMessages([]);
  };

  if (loading) {
    return (
      <div className="flex-1 flex items-center justify-center p-8 text-sm text-[var(--text-secondary)]">
        {generating
          ? "Generating problem statement, starter templates, and 5 test cases with Gemini..."
          : "Loading workspace..."}
      </div>
    );
  }

  if (!problem) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center p-8 gap-3">
        <p className="text-sm text-[var(--accent-rose)]">{apiError || "Problem not found"}</p>
        <Link href="/" className="text-xs text-[var(--accent-sky)] underline">
          Return to Dashboard
        </Link>
      </div>
    );
  }

  const examples: ExampleItem[] = problem.examplesJson ? JSON.parse(problem.examplesJson) : [];
  const constraints: string[] = problem.constraintsJson ? JSON.parse(problem.constraintsJson) : [];

  return (
    <div className="flex-1 flex flex-col lg:h-[calc(100vh-3.5rem)] overflow-hidden">
      {/* Workspace Sub-header */}
      <div className="px-4 py-2 border-b border-[var(--border-subtle)] bg-[var(--bg-surface)] flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Link
            href="/"
            className="p-1.5 rounded-md border border-[var(--border-subtle)] hover:bg-[var(--bg-elevated)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors"
            title="Back to Dashboard"
          >
            <ArrowLeft className="w-4 h-4" />
          </Link>
          <h1 className="text-sm sm:text-base font-semibold text-[var(--text-primary)]">
            {problem.leetcodeId ? `${problem.leetcodeId}. ` : ""}
            {problem.title}
          </h1>
          <span
            className={cn(
              "px-2 py-0.5 rounded text-xs font-medium",
              problem.difficulty === "Easy" &&
                "bg-[var(--accent-primary)]/15 text-[var(--accent-primary)]",
              problem.difficulty === "Medium" &&
                "bg-[var(--accent-amber)]/15 text-[var(--accent-amber)]",
              problem.difficulty === "Hard" &&
                "bg-[var(--accent-rose)]/15 text-[var(--accent-rose)]"
            )}
          >
            {problem.difficulty}
          </span>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={() => handleAskTutor("Teach me step-by-step without giving away the final code.")}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium bg-[var(--accent-sky)]/15 text-[var(--accent-sky)] border border-[var(--accent-sky)]/30 hover:bg-[var(--accent-sky)]/25 transition-colors cursor-pointer"
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>Teach Me</span>
          </button>
        </div>
      </div>

      {apiError && (
        <div className="px-4 py-2 bg-[var(--accent-amber)]/15 border-b border-[var(--accent-amber)]/30 text-xs text-[var(--accent-amber)] flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{apiError}</span>
        </div>
      )}

      {/* Split Screen */}
      <div className="flex-1 grid grid-cols-1 lg:grid-cols-12 min-h-0">
        {/* Left Pane: Description / Tutor / Submissions */}
        <section className="lg:col-span-5 border-b lg:border-b-0 lg:border-r border-[var(--border-subtle)] flex flex-col min-h-0 bg-[var(--bg-surface)]">
          <div className="flex items-center gap-1 px-3 py-2 border-b border-[var(--border-subtle)] bg-[var(--bg-elevated)]/40">
            <button
              onClick={() => setLeftTab("description")}
              className={cn(
                "flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer",
                leftTab === "description"
                  ? "bg-[var(--bg-elevated)] text-[var(--text-primary)] border border-[var(--border-strong)]"
                  : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              )}
            >
              <FileText className="w-3.5 h-3.5" />
              <span>Description</span>
            </button>
            <button
              onClick={() => setLeftTab("tutor")}
              className={cn(
                "flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer",
                leftTab === "tutor"
                  ? "bg-[var(--bg-elevated)] text-[var(--accent-sky)] border border-[var(--accent-sky)]/40"
                  : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              )}
            >
              <MessageSquare className="w-3.5 h-3.5" />
              <span>AI Teaching Session</span>
            </button>
            <button
              onClick={() => setLeftTab("submissions")}
              className={cn(
                "flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer",
                leftTab === "submissions"
                  ? "bg-[var(--bg-elevated)] text-[var(--text-primary)] border border-[var(--border-strong)]"
                  : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              )}
            >
              <History className="w-3.5 h-3.5" />
              <span>Submissions ({problem.submissions.length})</span>
            </button>
          </div>

          <div className="flex-1 overflow-y-auto p-5 space-y-5 text-sm">
            {leftTab === "description" && (
              <>
                <div className="flex flex-wrap gap-1.5">
                  {problem.companies.slice(0, 6).map((c) => (
                    <span
                      key={c.company}
                      className="px-2 py-0.5 rounded text-xs bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-[var(--text-secondary)]"
                    >
                      {c.company}
                    </span>
                  ))}
                </div>

                <div className="whitespace-pre-wrap leading-relaxed text-[var(--text-primary)]">
                  {problem.description || "Problem description not generated yet."}
                </div>

                {examples.length > 0 && (
                  <div className="space-y-3">
                    <h2 className="text-xs font-semibold text-[var(--text-secondary)]">
                      Examples
                    </h2>
                    {examples.map((ex, i) => (
                      <div
                        key={i}
                        className="p-3.5 rounded-lg bg-[var(--bg-code)] border border-[var(--border-subtle)] font-mono text-xs space-y-1.5"
                      >
                        <div>
                          <span className="text-[var(--text-muted)]">Input: </span>
                          <span className="text-[var(--text-primary)] whitespace-pre-wrap">
                            {ex.input}
                          </span>
                        </div>
                        <div>
                          <span className="text-[var(--text-muted)]">Output: </span>
                          <span className="text-[var(--accent-primary)] whitespace-pre-wrap">
                            {ex.output}
                          </span>
                        </div>
                        {ex.explanation && (
                          <div className="text-[var(--text-secondary)] font-sans pt-1">
                            {ex.explanation}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}

                {constraints.length > 0 && (
                  <div className="space-y-2">
                    <h2 className="text-xs font-semibold text-[var(--text-secondary)]">
                      Constraints
                    </h2>
                    <ul className="list-disc pl-5 space-y-1 text-xs font-mono text-[var(--text-secondary)]">
                      {constraints.map((c, idx) => (
                        <li key={idx}>{c}</li>
                      ))}
                    </ul>
                  </div>
                )}
              </>
            )}

            {leftTab === "tutor" && (
              <div className="flex flex-col h-full gap-4">
                <div className="flex items-center justify-between">
                  <p className="text-xs text-[var(--text-secondary)]">
                    Socratic coaching — diagnoses bugs, explains optimal patterns, and suggests
                    targeted diffs.
                  </p>
                  {tutorMessages.length > 0 && (
                    <button
                      onClick={handleClearTutor}
                      className="flex items-center gap-1 text-xs text-[var(--text-muted)] hover:text-[var(--accent-rose)] cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Clear</span>
                    </button>
                  )}
                </div>

                <div className="flex-1 space-y-3 overflow-y-auto pr-1">
                  {tutorMessages.length === 0 ? (
                    <div className="p-4 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-xs text-[var(--text-secondary)] space-y-3">
                      <p>
                        Click below to have Gemini review your current code and test results without
                        spoiling the full solution.
                      </p>
                      <button
                        onClick={() => handleAskTutor()}
                        disabled={tutorLoading}
                        className="px-3 py-1.5 rounded-md bg-[var(--accent-sky)] text-[#04121a] font-medium hover:opacity-90 cursor-pointer"
                      >
                        {tutorLoading ? "Analyzing..." : "Start Socratic Review"}
                      </button>
                    </div>
                  ) : (
                    tutorMessages.map((m) => (
                      <div
                        key={m.id}
                        className={cn(
                          "p-3.5 rounded-lg text-xs leading-relaxed border",
                          m.role === "user"
                            ? "bg-[var(--bg-elevated)] border-[var(--border-strong)] ml-6"
                            : "bg-[var(--bg-canvas)] border-[var(--border-subtle)] mr-2"
                        )}
                      >
                        <div className="font-semibold mb-1.5 text-[var(--text-secondary)]">
                          {m.role === "user" ? "You" : "Gemini Coach"}
                        </div>
                        <div className="whitespace-pre-wrap text-[var(--text-primary)]">
                          {m.content}
                        </div>
                        {m.codeDiff && (
                          <pre className="mt-2.5 p-2.5 rounded bg-[var(--bg-code)] border border-[var(--border-subtle)] font-mono text-[11px] overflow-x-auto text-[var(--accent-primary)]">
                            {m.codeDiff}
                          </pre>
                        )}
                      </div>
                    ))
                  )}
                </div>

                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (tutorInput.trim() && !tutorLoading) handleAskTutor();
                  }}
                  className="flex gap-2 pt-2 border-t border-[var(--border-subtle)]"
                >
                  <input
                    type="text"
                    value={tutorInput}
                    onChange={(e) => setTutorInput(e.target.value)}
                    placeholder="Ask a follow-up (e.g., Why is my loop O(n^2)?)"
                    className="flex-1 px-3 py-2 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-xs text-[var(--text-primary)] focus:border-[var(--accent-sky)] focus:outline-none"
                  />
                  <button
                    type="submit"
                    disabled={tutorLoading || !tutorInput.trim()}
                    className="px-3.5 py-2 rounded-lg bg-[var(--accent-sky)] text-[#04121a] text-xs font-medium disabled:opacity-40 cursor-pointer"
                  >
                    {tutorLoading ? "..." : "Ask"}
                  </button>
                </form>
              </div>
            )}

            {leftTab === "submissions" && (
              <div className="space-y-3">
                {problem.submissions.length === 0 ? (
                  <p className="text-xs text-[var(--text-muted)]">No submissions yet.</p>
                ) : (
                  problem.submissions.map((s) => (
                    <div
                      key={s.id}
                      className="p-3.5 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-subtle)] space-y-2 text-xs"
                    >
                      <div className="flex items-center justify-between">
                        <span
                          className={cn(
                            "font-semibold",
                            s.status === "Accepted"
                              ? "text-[var(--accent-primary)]"
                              : "text-[var(--accent-rose)]"
                          )}
                        >
                          {s.status} ({s.passedTests}/{s.totalTests})
                        </span>
                        <span className="font-mono font-semibold text-[var(--text-primary)]">
                          Score: {s.score}/100
                        </span>
                      </div>
                      <div className="flex flex-wrap gap-3 text-[var(--text-secondary)] font-mono">
                        <span>Lang: {s.language}</span>
                        <span>Runtime: {s.runtimeMs}ms</span>
                        {s.timeComplexity && <span>Time: {s.timeComplexity}</span>}
                        {s.spaceComplexity && <span>Space: {s.spaceComplexity}</span>}
                        {s.percentile !== null && <span>Percentile: {s.percentile}%</span>}
                      </div>
                    </div>
                  ))
                )}
              </div>
            )}
          </div>
        </section>

        {/* Right Pane: Monaco Editor + Test Results */}
        <section className="lg:col-span-7 flex flex-col min-h-0 bg-[var(--bg-code)]">
          {/* Editor Toolbar */}
          <div className="px-4 py-2 border-b border-[var(--border-subtle)] bg-[var(--bg-surface)] flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <select
                value={language}
                onChange={(e) => setLanguage(e.target.value as Lang)}
                aria-label="Select programming language"
                className="px-3 py-1.5 rounded-md bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-xs font-medium text-[var(--text-primary)] focus:border-[var(--accent-sky)] focus:outline-none"
              >
                <option value="python">Python 3</option>
                <option value="javascript">JavaScript (Node)</option>
                <option value="cpp">C++ 20</option>
                <option value="java">Java</option>
              </select>

              <button
                onClick={handleResetCode}
                className="flex items-center gap-1 px-2.5 py-1.5 rounded-md text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] transition-colors cursor-pointer"
                title="Reset to starter code"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Reset</span>
              </button>
            </div>

            <div className="flex items-center gap-2">
              <button
                onClick={() => handleRunOrSubmit("run")}
                disabled={running || submitting}
                className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-md text-xs font-medium bg-[var(--bg-elevated)] text-[var(--text-primary)] border border-[var(--border-strong)] hover:border-[var(--text-secondary)] disabled:opacity-50 transition-colors cursor-pointer"
              >
                <Play className="w-3.5 h-3.5" />
                <span>{running ? "Running..." : "Run Code"}</span>
              </button>

              <button
                onClick={() => handleRunOrSubmit("submit")}
                disabled={running || submitting}
                className="flex items-center gap-1.5 px-4 py-1.5 rounded-md text-xs font-medium bg-[var(--accent-primary)] text-[#04120c] hover:bg-[var(--accent-primary-hover)] disabled:opacity-50 transition-colors cursor-pointer"
              >
                <Send className="w-3.5 h-3.5" />
                <span>{submitting ? "Evaluating..." : "Submit"}</span>
              </button>
            </div>
          </div>

          {/* Editor Area */}
          <div className="flex-1 min-h-[280px]">
            <MonacoEditor
              height="100%"
              language={MONACO_LANG_MAP[language]}
              theme="vs-dark"
              value={codeByLang[language]}
              onChange={(val) =>
                setCodeByLang((prev) => ({
                  ...prev,
                  [language]: val ?? "",
                }))
              }
              options={{
                fontSize: 13,
                fontFamily: "var(--font-mono)",
                minimap: { enabled: false },
                scrollBeyondLastLine: false,
                automaticLayout: true,
                padding: { top: 12 },
              }}
            />
          </div>

          {/* Output & Complexity Drawer */}
          <div className="h-64 border-t border-[var(--border-subtle)] bg-[var(--bg-surface)] overflow-y-auto p-4 space-y-4">
            {evalResult && (
              <div className="p-3.5 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-strong)] space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span
                      className={cn(
                        "text-sm font-semibold",
                        evalResult.submission.status === "Accepted"
                          ? "text-[var(--accent-primary)]"
                          : "text-[var(--accent-rose)]"
                      )}
                    >
                      {evalResult.submission.status}
                    </span>
                    <span className="text-xs font-mono px-2 py-0.5 rounded bg-[var(--bg-canvas)] text-[var(--text-primary)]">
                      Score: {evalResult.score}/100
                    </span>
                  </div>

                  {evalResult.submission.status !== "Accepted" && (
                    <button
                      onClick={() => handleAskTutor()}
                      className="text-xs font-medium text-[var(--accent-sky)] hover:underline cursor-pointer"
                    >
                      Debug with AI Tutor
                    </button>
                  )}
                </div>

                {evalResult.evaluation && (
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs font-mono">
                    <div className="p-2 rounded bg-[var(--bg-canvas)] border border-[var(--border-subtle)]">
                      <div className="text-[var(--text-muted)] text-[10px]">Your Time</div>
                      <div className="text-[var(--text-primary)]">
                        {evalResult.evaluation.timeComplexity}
                      </div>
                    </div>
                    <div className="p-2 rounded bg-[var(--bg-canvas)] border border-[var(--border-subtle)]">
                      <div className="text-[var(--text-muted)] text-[10px]">Optimal Time</div>
                      <div className="text-[var(--accent-primary)]">
                        {evalResult.evaluation.optimalTime}
                      </div>
                    </div>
                    <div className="p-2 rounded bg-[var(--bg-canvas)] border border-[var(--border-subtle)]">
                      <div className="text-[var(--text-muted)] text-[10px]">Your Space</div>
                      <div className="text-[var(--text-primary)]">
                        {evalResult.evaluation.spaceComplexity}
                      </div>
                    </div>
                    <div className="p-2 rounded bg-[var(--bg-canvas)] border border-[var(--border-subtle)]">
                      <div className="text-[var(--text-muted)] text-[10px]">Est. Percentile</div>
                      <div className="text-[var(--accent-sky)]">
                        Top {Math.max(1, 100 - evalResult.evaluation.percentile)}%
                      </div>
                    </div>
                  </div>
                )}

                {evalResult.evaluation?.summary && (
                  <p className="text-xs text-[var(--text-secondary)]">
                    {evalResult.evaluation.summary}
                  </p>
                )}
              </div>
            )}

            {testResults.length === 0 ? (
              <div className="h-full flex items-center justify-center text-xs text-[var(--text-muted)]">
                Click &quot;Run Code&quot; to test sample cases, or &quot;Submit&quot; to evaluate
                all 5 test cases and analyze Big-O complexity.
              </div>
            ) : (
              <div className="space-y-3">
                {execMeta && (
                  <div className="flex flex-wrap items-center justify-between text-xs text-[var(--text-secondary)]">
                    <span>
                      Passed{" "}
                      <strong className="text-[var(--text-primary)]">
                        {execMeta.passedCount}/{execMeta.totalCount}
                      </strong>{" "}
                      test cases
                    </span>
                    <div className="flex items-center gap-3 font-mono">
                      <span className="flex items-center gap-1">
                        <Clock className="w-3.5 h-3.5" /> {execMeta.avgRuntimeMs}ms
                      </span>
                      <span className="flex items-center gap-1">
                        <Cpu className="w-3.5 h-3.5" /> {execMeta.engine}
                      </span>
                    </div>
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {testResults.map((r) => (
                    <div
                      key={r.id}
                      className={cn(
                        "p-3 rounded-lg border text-xs font-mono space-y-1",
                        r.passed
                          ? "bg-[var(--accent-primary)]/5 border-[var(--accent-primary)]/30"
                          : "bg-[var(--accent-rose)]/5 border-[var(--accent-rose)]/30"
                      )}
                    >
                      <div className="flex items-center justify-between font-sans font-medium">
                        <span className="flex items-center gap-1.5">
                          {r.passed ? (
                            <CheckCircle2 className="w-3.5 h-3.5 text-[var(--accent-primary)]" />
                          ) : (
                            <XCircle className="w-3.5 h-3.5 text-[var(--accent-rose)]" />
                          )}
                          <span>
                            Case {r.id} {r.isSample ? "(Sample)" : "(Hidden)"}
                          </span>
                        </span>
                        <span className="text-[11px] text-[var(--text-muted)]">{r.runtimeMs}ms</span>
                      </div>

                      {r.compileError ? (
                        <pre className="text-[11px] text-[var(--accent-rose)] whitespace-pre-wrap">
                          {r.compileError}
                        </pre>
                      ) : r.stderr ? (
                        <pre className="text-[11px] text-[var(--accent-rose)] whitespace-pre-wrap">
                          {r.stderr}
                        </pre>
                      ) : (
                        <>
                          <div className="text-[var(--text-secondary)] truncate">
                            Expected: {r.expectedOutput}
                          </div>
                          <div className="text-[var(--text-primary)] truncate">
                            Output: {r.actualOutput || "(empty)"}
                          </div>
                        </>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
