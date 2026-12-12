import { spawn } from "node:child_process";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";

export type SupportedLanguage = "python" | "javascript" | "cpp" | "java";

export interface ExecutionResult {
  stdout: string;
  stderr: string;
  compileError: string;
  exitCode: number;
  runtimeMs: number;
  engine: "piston" | "local" | "wandbox";
}

const TIMEOUT_MS = 5000;

const WANDBOX_COMPILER_MAP: Record<SupportedLanguage, { compiler: string; options?: string }> = {
  python: { compiler: "cpython-3.12.7" },
  javascript: { compiler: "nodejs-20.17.0" },
  cpp: { compiler: "gcc-head", options: "warning,gnu++20" },
  java: { compiler: "openjdk-head" },
};

const PISTON_LANG_MAP: Record<SupportedLanguage, { language: string; version: string }> = {
  python: { language: "python", version: "3.10.0" },
  javascript: { language: "javascript", version: "18.15.0" },
  cpp: { language: "c++", version: "10.2.0" },
  java: { language: "java", version: "15.0.2" },
};

/**
 * Execute code using a configured PISTON_COMPATIBLE_URL if set.
 */
async function executeWithPiston(
  url: string,
  language: SupportedLanguage,
  code: string,
  stdin: string
): Promise<ExecutionResult> {
  const mapped = PISTON_LANG_MAP[language];
  const fileName =
    language === "java"
      ? "Main.java"
      : language === "cpp"
        ? "main.cpp"
        : language === "python"
          ? "main.py"
          : "main.js";

  const start = Date.now();
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      language: mapped.language,
      version: mapped.version,
      files: [{ name: fileName, content: code }],
      stdin,
      run_timeout: TIMEOUT_MS,
    }),
  });

  if (!res.ok) {
    throw new Error(`Piston endpoint returned ${res.status}`);
  }

  const data = (await res.json()) as {
    compile?: { stderr?: string; code?: number };
    run?: { stdout?: string; stderr?: string; code?: number };
  };

  return {
    stdout: data.run?.stdout ?? "",
    stderr: data.run?.stderr ?? "",
    compileError: data.compile?.stderr ?? "",
    exitCode: data.run?.code ?? data.compile?.code ?? 1,
    runtimeMs: Date.now() - start,
    engine: "piston",
  };
}

function runProcess(
  command: string,
  args: string[],
  cwd: string,
  stdin: string
): Promise<{ stdout: string; stderr: string; exitCode: number; timedOut: boolean }> {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { cwd, stdio: ["pipe", "pipe", "pipe"] });
    let stdout = "";
    let stderr = "";
    let timedOut = false;

    const timer = setTimeout(() => {
      timedOut = true;
      child.kill("SIGKILL");
    }, TIMEOUT_MS);

    child.stdout.on("data", (chunk: Buffer) => {
      stdout += chunk.toString("utf-8");
    });

    child.stderr.on("data", (chunk: Buffer) => {
      stderr += chunk.toString("utf-8");
    });

    child.on("error", (err) => {
      clearTimeout(timer);
      reject(err);
    });

    child.on("close", (code) => {
      clearTimeout(timer);
      resolve({
        stdout,
        stderr: timedOut ? `${stderr}\nTime Limit Exceeded (${TIMEOUT_MS}ms)`.trim() : stderr,
        exitCode: timedOut ? 124 : (code ?? 1),
        timedOut,
      });
    });

    if (stdin) {
      child.stdin.write(stdin);
    }
    child.stdin.end();
  });
}

/**
 * Try running code with local system compilers/interpreters.
 * Throws ENOENT-style error if the compiler/runtime is not installed locally.
 */
async function executeLocally(
  language: SupportedLanguage,
  code: string,
  stdin: string
): Promise<ExecutionResult> {
  const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), "codementor-"));
  const start = Date.now();

  try {
    if (language === "python") {
      const file = path.join(tempDir, "solution.py");
      await fs.writeFile(file, code, "utf-8");
      const res = await runProcess("python", [file], tempDir, stdin);
      return {
        stdout: res.stdout,
        stderr: res.stderr,
        compileError: "",
        exitCode: res.exitCode,
        runtimeMs: Date.now() - start,
        engine: "local",
      };
    }

    if (language === "javascript") {
      const file = path.join(tempDir, "solution.js");
      await fs.writeFile(file, code, "utf-8");
      const res = await runProcess("node", [file], tempDir, stdin);
      return {
        stdout: res.stdout,
        stderr: res.stderr,
        compileError: "",
        exitCode: res.exitCode,
        runtimeMs: Date.now() - start,
        engine: "local",
      };
    }

    if (language === "cpp") {
      const src = path.join(tempDir, "main.cpp");
      const out = path.join(tempDir, process.platform === "win32" ? "main.exe" : "main");
      await fs.writeFile(src, code, "utf-8");
      const compile = await runProcess("g++", ["-O2", "-std=c++20", src, "-o", out], tempDir, "");
      if (compile.exitCode !== 0) {
        return {
          stdout: "",
          stderr: "",
          compileError: compile.stderr || compile.stdout,
          exitCode: compile.exitCode,
          runtimeMs: Date.now() - start,
          engine: "local",
        };
      }
      const runStart = Date.now();
      const res = await runProcess(out, [], tempDir, stdin);
      return {
        stdout: res.stdout,
        stderr: res.stderr,
        compileError: "",
        exitCode: res.exitCode,
        runtimeMs: Date.now() - runStart,
        engine: "local",
      };
    }

    // Java
    const src = path.join(tempDir, "Main.java");
    await fs.writeFile(src, code, "utf-8");
    const compile = await runProcess("javac", [src], tempDir, "");
    if (compile.exitCode !== 0) {
      return {
        stdout: "",
        stderr: "",
        compileError: compile.stderr || compile.stdout,
        exitCode: compile.exitCode,
        runtimeMs: Date.now() - start,
        engine: "local",
      };
    }
    const runStart = Date.now();
    const res = await runProcess("java", ["-cp", tempDir, "Main"], tempDir, stdin);
    return {
      stdout: res.stdout,
      stderr: res.stderr,
      compileError: "",
      exitCode: res.exitCode,
      runtimeMs: Date.now() - runStart,
      engine: "local",
    };
  } finally {
    await fs.rm(tempDir, { recursive: true, force: true }).catch(() => {});
  }
}

/**
 * Fallback to Wandbox public compiler API when local compiler is unavailable.
 */
async function executeWithWandbox(
  language: SupportedLanguage,
  code: string,
  stdin: string
): Promise<ExecutionResult> {
  const cfg = WANDBOX_COMPILER_MAP[language];
  const start = Date.now();

  const res = await fetch("https://wandbox.org/api/compile.json", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      compiler: cfg.compiler,
      code,
      options: cfg.options ?? "",
      stdin,
    }),
  });

  if (!res.ok) {
    throw new Error(`Wandbox API error: ${res.status}`);
  }

  const data = (await res.json()) as {
    status?: string;
    compiler_output?: string;
    compiler_error?: string;
    program_output?: string;
    program_error?: string;
  };

  return {
    stdout: data.program_output ?? "",
    stderr: data.program_error ?? "",
    compileError: data.compiler_error ?? "",
    exitCode: data.status ? Number.parseInt(data.status, 10) : data.compiler_error ? 1 : 0,
    runtimeMs: Date.now() - start,
    engine: "wandbox",
  };
}

/**
 * Hybrid code executor:
 * 1. PISTON_COMPATIBLE_URL (if configured)
 * 2. Local system runtime/compiler (python, node, g++, javac/java)
 * 3. Wandbox public API fallback
 */
export async function executeCode(
  language: SupportedLanguage,
  code: string,
  stdin = ""
): Promise<ExecutionResult> {
  const pistonUrl = process.env.PISTON_COMPATIBLE_URL?.trim();
  if (pistonUrl) {
    try {
      return await executeWithPiston(pistonUrl, language, code, stdin);
    } catch {
      // Fall through to local/Wandbox if custom Piston URL is unreachable
    }
  }

  try {
    return await executeLocally(language, code, stdin);
  } catch (err) {
    const codeErr = err as NodeJS.ErrnoException;
    if (codeErr?.code === "ENOENT" || String(err).includes("ENOENT")) {
      return await executeWithWandbox(language, code, stdin);
    }
    // If local execution failed for another reason, try Wandbox as final fallback
    return await executeWithWandbox(language, code, stdin);
  }
}
