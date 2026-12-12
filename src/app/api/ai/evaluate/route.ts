import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import {
  extractGeminiKeyFromRequest,
  getGeminiClient,
  getGeminiModel,
  hasGeminiKey,
  parseGeminiJson,
} from "@/lib/gemini";

interface EvaluationPayload {
  timeComplexity: string;
  spaceComplexity: string;
  optimalTime: string;
  optimalSpace: string;
  percentile: number;
  codeQualityScore: number;
  summary: string;
  strengths: string[];
  improvements: string[];
}

export async function POST(request: NextRequest) {
  try {
    const body = (await request.json()) as {
      slug?: string;
      language?: string;
      code?: string;
      passedTests?: number;
      totalTests?: number;
      runtimeMs?: number;
      hasCompileError?: boolean;
    };

    const {
      slug,
      language = "python",
      code = "",
      passedTests = 0,
      totalTests = 1,
      runtimeMs = 0,
      hasCompileError = false,
    } = body;

    if (!slug) {
      return NextResponse.json({ error: "Problem slug is required" }, { status: 400 });
    }

    const problem = await prisma.problem.findUnique({ where: { slug } });
    if (!problem) {
      return NextResponse.json({ error: "Problem not found" }, { status: 404 });
    }

    const passRatio = totalTests > 0 ? passedTests / totalTests : 0;
    const speedBonus = runtimeMs > 0 && runtimeMs < 250 ? 15 : runtimeMs < 600 ? 10 : 5;
    let evaluation: EvaluationPayload | null = null;

    const customApiKey = extractGeminiKeyFromRequest(request);
    if (hasGeminiKey(customApiKey)) {
      try {
        const ai = getGeminiClient(customApiKey);
        const prompt = `Analyze this coding interview submission for "${problem.title}" (${problem.difficulty}).
Language: ${language}
Tests Passed: ${passedTests}/${totalTests}
Runtime: ${runtimeMs}ms

User Code:
\`\`\`${language}
${code}
\`\`\`

Return ONLY valid JSON (no markdown fences) matching:
{
  "timeComplexity": "O(...)",
  "spaceComplexity": "O(...)",
  "optimalTime": "${problem.optimalTime || "O(...)"}",
  "optimalSpace": "${problem.optimalSpace || "O(...)"}",
  "percentile": 78,
  "codeQualityScore": 85,
  "summary": "1-2 sentence technical assessment",
  "strengths": ["strength 1"],
  "improvements": ["improvement 1"]
}`;

        const response = await ai.models.generateContent({
          model: getGeminiModel(),
          contents: prompt,
          config: { responseMimeType: "application/json" },
        });
        if (response.text) {
          evaluation = parseGeminiJson<EvaluationPayload>(response.text);
        }
      } catch {
        // Gracefully fall back to heuristic scoring if Gemini call fails
      }
    }

    const qualityComponent = evaluation
      ? Math.round((evaluation.codeQualityScore / 100) * 15)
      : 10;
    const finalScore = Math.min(
      100,
      Math.max(0, Math.round(passRatio * 70 + (passRatio === 1 ? speedBonus : 0) + qualityComponent))
    );

    const status = hasCompileError
      ? "Compile Error"
      : passedTests === totalTests && totalTests > 0
        ? "Accepted"
        : "Wrong Answer";

    const submission = await prisma.submission.create({
      data: {
        problemId: problem.id,
        language,
        code,
        status,
        passedTests,
        totalTests,
        score: finalScore,
        runtimeMs,
        timeComplexity: evaluation?.timeComplexity ?? "N/A",
        spaceComplexity: evaluation?.spaceComplexity ?? "N/A",
        optimalTime: evaluation?.optimalTime ?? problem.optimalTime ?? "N/A",
        optimalSpace: evaluation?.optimalSpace ?? problem.optimalSpace ?? "N/A",
        percentile: evaluation?.percentile ?? (status === "Accepted" ? 75 : 25),
        feedbackJson: evaluation ? JSON.stringify(evaluation) : null,
      },
    });

    const newProblemStatus =
      status === "Accepted"
        ? "Solved"
        : problem.status === "Solved"
          ? "Solved"
          : "Attempted";

    await prisma.problem.update({
      where: { id: problem.id },
      data: {
        status: newProblemStatus,
        bestScore: Math.max(problem.bestScore, finalScore),
      },
    });

    return NextResponse.json({
      submission,
      evaluation,
      score: finalScore,
      problemStatus: newProblemStatus,
    });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Evaluation failed" },
      { status: 500 }
    );
  }
}
