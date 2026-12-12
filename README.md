# CodeMentor AI — Interview Prep & Coding Platform

A full-stack, interactive AI Interview Prep & Coding Platform inspired by LeetCode and powered by **Google Gemini (`gemini-3.1-flash-lite`)**. Runs as a **Next.js web app**, an installable **PWA** (with offline caching), and a standalone **Electron desktop application**.

---

## Key Features

- **Company-Wise Coding Explorer:** Real company-tagged LeetCode problems ingested from [`snehasishroy/leetcode-companywise-interview-questions`](https://github.com/snehasishroy/leetcode-companywise-interview-questions), filterable by Company, Difficulty, Status (`Solved`, `Attempted`, `Todo`), and Search.
- **Interactive Split-Screen Workspace:**
  - **Left Pane:** Auto-generated and locally cached LeetCode-style problem descriptions, examples, constraints, submission history, and an **AI Teaching Session** tab.
  - **Right Pane:** `@monaco-editor/react` supporting **Python**, **JavaScript**, **C++**, and **Java** with **Run Code** (sample cases) and **Submit** (all 5 test cases including hidden edge cases).
- **Hybrid Code Execution Engine:**
  1. Uses `PISTON_COMPATIBLE_URL` if configured in `.env.local`.
  2. Executes directly via local system compilers/interpreters (`python`, `node`, `g++`, `javac`/`java`) with strict timeout isolation.
  3. Automatically falls back to the public **Wandbox API** (`https://wandbox.org/api/compile.json`) for any language whose local compiler is not installed.
- **LeetCode-Style Scoring & Complexity Analyzer:** Evaluates submissions (0–100) using test pass rate, runtime speed, and Gemini structured JSON analysis for **Time/Space Big-O**, **Optimal Complexity**, and **Percentile Simulation**.
- **Socratic AI Teaching Session (Tutor Mode):** Diagnoses what went wrong, explains optimal patterns/data structures without spoiling the full solution, provides targeted `codeDiff` hints, and supports follow-up chat.
- **Aptitude & Core CS Mock Rounds:** 56+ curated questions across **Quantitative**, **Logical Reasoning**, **Verbal**, **DBMS**, **OS**, **CN**, **OOPs**, and **SQL** with timed mock mode and a Gemini **"Explain & Teach"** breakdown on every question.
- **PWA & Desktop App Support:** Installable on mobile/desktop browsers with Service Worker offline caching, plus Electron packaging (`npm run build:app`).

---

## Tech Stack

- **Frontend:** Next.js 15 (App Router), React 19, Tailwind CSS v4, `@monaco-editor/react`, `lucide-react`
- **Database:** SQLite + Prisma ORM (`prisma/schema.prisma`)
- **AI Engine:** `@google/genai` (`gemini-3.1-flash-lite`)
- **Desktop Wrapper:** Electron + `electron-builder`

---

## Getting Started

### 1. Environment Setup

Copy `.env.example` to `.env.local` and add your Google Gemini API key:

```bash
cp .env.example .env.local
```

Edit `.env.local`:

```env
GEMINI_API_KEY=your_gemini_api_key_here
GEMINI_MODEL=gemini-3.1-flash-lite
DATABASE_URL="file:./dev.db"
# Optional: PISTON_COMPATIBLE_URL=http://localhost:2000/api/v2/piston/execute
```

### 2. Install Dependencies & Initialize Database

```bash
npm install
npm run db:push
npm run ingest
```

`npm run ingest` fetches company-wise CSVs from GitHub and seeds the 56+ Aptitude & Core CS questions into `prisma/dev.db`.

### 3. Run the Web App

```bash
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

---

## Building the Standalone Desktop App

Package the Next.js standalone server + local SQLite database into a native executable (`.exe` on Windows, `.dmg` on macOS, `.AppImage` on Linux):

```bash
npm run build:app
```

Artifacts are output to `dist-electron/`.

---

## Project Structure

```text
├── electron/               # Electron main, preload, and dev runner
├── prisma/                 # Prisma schema & SQLite database (dev.db)
├── public/                 # PWA manifest.json, service worker (sw.js), icons
├── scripts/                # Data ingestion pipeline (ingest-data.ts)
└── src/
    ├── app/
    │   ├── api/            # Next.js API routes (problems, execute, evaluate, tutor, aptitude)
    │   ├── aptitude/       # Timed Aptitude & Core CS quiz mode
    │   ├── problems/[slug] # Split-screen coding workspace & AI tutor
    │   └── page.tsx        # Company-wise problem explorer dashboard
    ├── components/         # Navbar & PWA registration
    └── lib/                # Prisma client, Gemini SDK wrapper, Hybrid executor
```
