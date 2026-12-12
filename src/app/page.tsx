"use client";

import Link from "next/link";
import { useEffect, useState, useCallback } from "react";
import {
  Search,
  Building2,
  CheckCircle2,
  CircleDashed,
  Circle,
  ArrowUpRight,
  ChevronLeft,
  ChevronRight,
  BrainCircuit,
} from "lucide-react";
import { cn } from "@/lib/utils";

interface ProblemItem {
  id: number;
  leetcodeId: number | null;
  slug: string;
  title: string;
  difficulty: string;
  url: string;
  acceptance: number | null;
  maxFrequency: number;
  status: string;
  bestScore: number;
  isGenerated: boolean;
  companies: { company: string; frequency: number }[];
}

interface CompanyOption {
  name: string;
  count: number;
}

export default function DashboardPage() {
  const [problems, setProblems] = useState<ProblemItem[]>([]);
  const [companies, setCompanies] = useState<CompanyOption[]>([]);
  const [statusSummary, setStatusSummary] = useState<Record<string, number>>({});
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);

  const [search, setSearch] = useState("");
  const [company, setCompany] = useState("All");
  const [difficulty, setDifficulty] = useState("All");
  const [status, setStatus] = useState("All");

  const fetchProblems = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams({
        page: String(page),
        limit: "25",
      });
      if (search.trim()) params.set("search", search.trim());
      if (company !== "All") params.set("company", company);
      if (difficulty !== "All") params.set("difficulty", difficulty);
      if (status !== "All") params.set("status", status);

      const res = await fetch(`/api/problems?${params.toString()}`);
      const data = await res.json();
      if (res.ok) {
        setProblems(data.problems || []);
        setCompanies(data.companies || []);
        setStatusSummary(data.statusSummary || {});
        setTotal(data.total || 0);
        setTotalPages(data.totalPages || 1);
      }
    } finally {
      setLoading(false);
    }
  }, [page, search, company, difficulty, status]);

  useEffect(() => {
    const timer = setTimeout(() => {
      fetchProblems();
    }, 150);
    return () => clearTimeout(timer);
  }, [fetchProblems]);

  const totalAll =
    (statusSummary.Todo || 0) + (statusSummary.Attempted || 0) + (statusSummary.Solved || 0);

  return (
    <div className="max-w-[1440px] w-full mx-auto px-4 sm:px-6 py-8 flex flex-col gap-6">
      {/* Hero / Header */}
      <section className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-[var(--border-subtle)] pb-6">
        <div className="max-w-2xl">
          <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-[var(--text-primary)]">
            Company-Wise Interview Prep
          </h1>
          <p className="mt-1.5 text-sm text-[var(--text-secondary)] leading-relaxed">
            Practice real company-tagged coding questions with hybrid execution, Gemini complexity
            analysis, and a Socratic AI tutor.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="px-3.5 py-2 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-xs">
            <span className="text-[var(--text-muted)]">Solved </span>
            <span className="font-mono font-semibold text-[var(--accent-primary)]">
              {statusSummary.Solved || 0}
            </span>
            <span className="text-[var(--text-muted)]"> / {totalAll}</span>
          </div>

          <Link
            href="/aptitude"
            className="flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-medium bg-[var(--bg-elevated)] text-[var(--text-primary)] border border-[var(--border-strong)] hover:border-[var(--accent-sky)] transition-colors"
          >
            <BrainCircuit className="w-4 h-4 text-[var(--accent-sky)]" />
            <span>Aptitude & Core CS Round</span>
          </Link>
        </div>
      </section>

      {/* Filters */}
      <section className="grid grid-cols-1 md:grid-cols-12 gap-3 bg-[var(--bg-surface)] p-3.5 rounded-xl border border-[var(--border-subtle)]">
        <div className="md:col-span-4 relative">
          <Search className="w-4 h-4 text-[var(--text-muted)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={search}
            onChange={(e) => {
              setPage(1);
              setSearch(e.target.value);
            }}
            placeholder="Search problem title..."
            className="w-full pl-9 pr-3 py-2 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent-sky)] focus:outline-none"
          />
        </div>

        <div className="md:col-span-3 relative">
          <Building2 className="w-4 h-4 text-[var(--text-muted)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <select
            value={company}
            onChange={(e) => {
              setPage(1);
              setCompany(e.target.value);
            }}
            aria-label="Filter by company"
            className="w-full pl-9 pr-3 py-2 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-sm text-[var(--text-primary)] focus:border-[var(--accent-sky)] focus:outline-none"
          >
            <option value="All">All Companies ({companies.length})</option>
            {companies.map((c) => (
              <option key={c.name} value={c.name}>
                {c.name} ({c.count})
              </option>
            ))}
          </select>
        </div>

        <div className="md:col-span-3 flex items-center gap-1 bg-[var(--bg-canvas)] p-1 rounded-lg border border-[var(--border-subtle)]">
          {["All", "Easy", "Medium", "Hard"].map((d) => (
            <button
              key={d}
              onClick={() => {
                setPage(1);
                setDifficulty(d);
              }}
              className={cn(
                "flex-1 py-1.5 px-2 rounded-md text-xs font-medium transition-colors cursor-pointer",
                difficulty === d
                  ? "bg-[var(--bg-elevated)] text-[var(--text-primary)] border border-[var(--border-strong)]"
                  : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              )}
            >
              {d}
            </button>
          ))}
        </div>

        <div className="md:col-span-2 flex items-center gap-1 bg-[var(--bg-canvas)] p-1 rounded-lg border border-[var(--border-subtle)]">
          {["All", "Solved", "Todo"].map((s) => (
            <button
              key={s}
              onClick={() => {
                setPage(1);
                setStatus(s);
              }}
              className={cn(
                "flex-1 py-1.5 px-2 rounded-md text-xs font-medium transition-colors cursor-pointer",
                status === s
                  ? "bg-[var(--bg-elevated)] text-[var(--text-primary)] border border-[var(--border-strong)]"
                  : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              )}
            >
              {s}
            </button>
          ))}
        </div>
      </section>

      {/* Problem Table */}
      <section className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-[var(--border-subtle)] bg-[var(--bg-elevated)]/60 text-xs text-[var(--text-secondary)] font-medium">
                <th className="py-3 px-4 w-12">Status</th>
                <th className="py-3 px-4">Problem</th>
                <th className="py-3 px-4">Top Companies</th>
                <th className="py-3 px-4 w-28">Difficulty</th>
                <th className="py-3 px-4 w-28">Acceptance</th>
                <th className="py-3 px-4 w-24 text-right">Score</th>
                <th className="py-3 px-4 w-28 text-right">Workspace</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-subtle)] text-sm">
              {loading ? (
                Array.from({ length: 8 }).map((_, idx) => (
                  <tr key={idx} className="animate-pulse">
                    <td colSpan={7} className="py-4 px-4">
                      <div className="h-4 bg-[var(--bg-elevated)] rounded w-full" />
                    </td>
                  </tr>
                ))
              ) : problems.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-12 text-center text-[var(--text-secondary)]">
                    No matching problems found. Try clearing filters or run{" "}
                    <code className="px-1.5 py-0.5 rounded bg-[var(--bg-elevated)] text-xs">
                      npm run ingest
                    </code>
                    .
                  </td>
                </tr>
              ) : (
                problems.map((p) => (
                  <tr
                    key={p.id}
                    className="hover:bg-[var(--bg-elevated)]/40 transition-colors group"
                  >
                    <td className="py-3.5 px-4">
                      {p.status === "Solved" ? (
                        <CheckCircle2 className="w-4 h-4 text-[var(--accent-primary)]" />
                      ) : p.status === "Attempted" ? (
                        <CircleDashed className="w-4 h-4 text-[var(--accent-amber)]" />
                      ) : (
                        <Circle className="w-4 h-4 text-[var(--text-muted)]" />
                      )}
                    </td>

                    <td className="py-3.5 px-4">
                      <Link
                        href={`/problems/${p.slug}`}
                        className="font-medium text-[var(--text-primary)] hover:text-[var(--accent-sky)] transition-colors flex items-center gap-2"
                      >
                        <span className="font-mono text-xs text-[var(--text-muted)]">
                          {p.leetcodeId ? `${p.leetcodeId}.` : ""}
                        </span>
                        <span>{p.title}</span>
                      </Link>
                    </td>

                    <td className="py-3.5 px-4">
                      <div className="flex flex-wrap gap-1.5">
                        {p.companies.slice(0, 3).map((c) => (
                          <span
                            key={c.company}
                            className="px-2 py-0.5 rounded text-xs bg-[var(--bg-canvas)] border border-[var(--border-subtle)] text-[var(--text-secondary)]"
                          >
                            {c.company}
                          </span>
                        ))}
                        {p.companies.length > 3 && (
                          <span className="px-1.5 py-0.5 text-xs text-[var(--text-muted)]">
                            +{p.companies.length - 3}
                          </span>
                        )}
                      </div>
                    </td>

                    <td className="py-3.5 px-4">
                      <span
                        className={cn(
                          "px-2 py-0.5 rounded text-xs font-medium",
                          p.difficulty === "Easy" &&
                            "bg-[var(--accent-primary)]/15 text-[var(--accent-primary)]",
                          p.difficulty === "Medium" &&
                            "bg-[var(--accent-amber)]/15 text-[var(--accent-amber)]",
                          p.difficulty === "Hard" &&
                            "bg-[var(--accent-rose)]/15 text-[var(--accent-rose)]"
                        )}
                      >
                        {p.difficulty}
                      </span>
                    </td>

                    <td className="py-3.5 px-4 font-mono text-xs text-[var(--text-secondary)]">
                      {p.acceptance ? `${p.acceptance.toFixed(1)}%` : "—"}
                    </td>

                    <td className="py-3.5 px-4 text-right font-mono text-xs">
                      {p.bestScore > 0 ? (
                        <span className="text-[var(--accent-primary)] font-semibold">
                          {p.bestScore}/100
                        </span>
                      ) : (
                        <span className="text-[var(--text-muted)]">—</span>
                      )}
                    </td>

                    <td className="py-3.5 px-4 text-right">
                      <Link
                        href={`/problems/${p.slug}`}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-md text-xs font-medium bg-[var(--bg-elevated)] text-[var(--text-primary)] border border-[var(--border-subtle)] hover:border-[var(--accent-primary)] transition-colors"
                      >
                        <span>Solve</span>
                        <ArrowUpRight className="w-3.5 h-3.5" />
                      </Link>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination */}
        <div className="flex items-center justify-between px-4 py-3 border-t border-[var(--border-subtle)] bg-[var(--bg-elevated)]/30 text-xs text-[var(--text-secondary)]">
          <span>
            Showing page <strong className="text-[var(--text-primary)]">{page}</strong> of{" "}
            <strong className="text-[var(--text-primary)]">{totalPages}</strong> ({total} problems)
          </span>
          <div className="flex items-center gap-2">
            <button
              disabled={page <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="flex items-center gap-1 px-2.5 py-1.5 rounded border border-[var(--border-subtle)] bg-[var(--bg-surface)] disabled:opacity-40 hover:border-[var(--border-strong)] cursor-pointer disabled:cursor-not-allowed"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
              <span>Prev</span>
            </button>
            <button
              disabled={page >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              className="flex items-center gap-1 px-2.5 py-1.5 rounded border border-[var(--border-subtle)] bg-[var(--bg-surface)] disabled:opacity-40 hover:border-[var(--border-strong)] cursor-pointer disabled:cursor-not-allowed"
            >
              <span>Next</span>
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </section>
    </div>
  );
}
