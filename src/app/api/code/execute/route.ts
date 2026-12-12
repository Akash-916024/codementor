import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { executeCode, SupportedLanguage } from "@/lib/executor";

interface TestCase {
  id: number;
  input: string;
  expectedOutput: string;
  isSample: boolean;
}

export async function POST(request: NextRequest) {
  try {
    const body = (await request.json()) as {
      slug?: string;
      language?: SupportedLanguage;
      code?: string;
      mode?: "run" | "submit";
      customInput?: string;
    };

    const { slug, language = "python", code = "", mode = "run", customInput } = body;

    if (!code.trim()) {
      return NextResponse.json({ error: "Code cannot be empty" }, { status: 400 });
    }

    if (typeof customInput === "string" && customInput.length > 0 && !slug) {
      const result = await executeCode(language, code, customInput);
      return NextResponse.json({ results: [], customResult: result });
    }

    if (!slug) {
      return NextResponse.json({ error: "Problem slug is required" }, { status: 400 });
    }

    const problem = await prisma.problem.findUnique({ where: { slug } });
    if (!problem) {
      return NextResponse.json({ error: "Problem not found" }, { status: 404 });
    }

    const allTests: TestCase[] = problem.testCasesJson
      ? (JSON.parse(problem.testCasesJson) as TestCase[])
      : [];

    const testsToRun =
      mode === "submit"
        ? allTests
        : allTests.filter((t) => t.isSample).slice(0, 2);

    if (testsToRun.length === 0) {
      const single = await executeCode(language, code, customInput || "");
      return NextResponse.json({
        results: [
          {
            id: 1,
            isSample: true,
            input: customInput || "",
            expectedOutput: "",
            actualOutput: single.stdout.trim(),
            stderr: single.stderr,
            compileError: single.compileError,
            passed: single.exitCode === 0 && !single.compileError,
            runtimeMs: single.runtimeMs,
            engine: single.engine,
          },
        ],
        passedCount: single.exitCode === 0 ? 1 : 0,
        totalCount: 1,
        avgRuntimeMs: single.runtimeMs,
        engine: single.engine,
      });
    }

    const results = [];
    let passedCount = 0;
    let totalRuntimeMs = 0;
    let engineUsed = "local";

    for (const tc of testsToRun) {
      const exec = await executeCode(language, code, tc.input);
      engineUsed = exec.engine;
      totalRuntimeMs += exec.runtimeMs;

      const actual = exec.stdout.trim();
      const expected = tc.expectedOutput.trim();
      const passed =
        !exec.compileError &&
        exec.exitCode === 0 &&
        actual.replace(/\r\n/g, "\n") === expected.replace(/\r\n/g, "\n");

      if (passed) passedCount++;

      results.push({
        id: tc.id,
        isSample: tc.isSample,
        input: tc.isSample ? tc.input : "[Hidden Test Case]",
        expectedOutput: tc.isSample ? expected : "[Hidden]",
        actualOutput: tc.isSample ? actual : passed ? "[Matches Expected]" : actual,
        stderr: exec.stderr,
        compileError: exec.compileError,
        passed,
        runtimeMs: exec.runtimeMs,
        engine: exec.engine,
      });

      // Stop early if compile error occurs
      if (exec.compileError) break;
    }

    const avgRuntimeMs = results.length > 0 ? Math.round(totalRuntimeMs / results.length) : 0;

    return NextResponse.json({
      results,
      passedCount,
      totalCount: testsToRun.length,
      avgRuntimeMs,
      engine: engineUsed,
    });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Execution failed" },
      { status: 500 }
    );
  }
}
