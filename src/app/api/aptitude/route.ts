import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import {
  extractGeminiKeyFromRequest,
  GEMINI_KEY_REQUIRED_ERROR,
  GEMINI_KEY_REQUIRED_MESSAGE,
  getGeminiClient,
  getGeminiModel,
  MissingGeminiKeyError,
  parseGeminiJson,
} from "@/lib/gemini";

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const category = searchParams.get("category")?.trim() || "";
    const difficulty = searchParams.get("difficulty")?.trim() || "";
    const limit = Math.min(50, Math.max(1, Number.parseInt(searchParams.get("limit") || "20", 10)));

    const where: Record<string, unknown> = {};
    if (category && category !== "All") {
      where.category = category;
    }
    if (difficulty && difficulty !== "All") {
      where.difficulty = difficulty;
    }

    const [questions, categories] = await Promise.all([
      prisma.aptitudeQuestion.findMany({
        where,
        take: limit,
        orderBy: { id: "asc" },
      }),
      prisma.aptitudeQuestion.groupBy({
        by: ["category"],
        _count: { id: true },
        orderBy: { category: "asc" },
      }),
    ]);

    return NextResponse.json({
      questions: questions.map((q) => ({
        ...q,
        options: JSON.parse(q.optionsJson) as string[],
      })),
      categories: categories.map((c) => ({
        name: c.category,
        count: c._count.id,
      })),
    });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Failed to load aptitude questions" },
      { status: 500 }
    );
  }
}

interface ExplainPayload {
  shortcutOrFormula: string;
  stepByStep: string;
  optionTraps: { option: string; whyWrong: string }[];
}

export async function POST(request: NextRequest) {
  try {
    const body = (await request.json()) as {
      action?: "explain" | "submit";
      questionId?: number;
      selectedIndex?: number;
      category?: string;
      timeSpentSec?: number;
      answers?: { questionId: number; selectedIndex: number; timeSpentSec?: number }[];
    };

    if (body.action === "explain") {
      if (!body.questionId) {
        return NextResponse.json({ error: "questionId is required" }, { status: 400 });
      }
      const q = await prisma.aptitudeQuestion.findUnique({
        where: { id: body.questionId },
      });
      if (!q) {
        return NextResponse.json({ error: "Question not found" }, { status: 404 });
      }

      const options = JSON.parse(q.optionsJson) as string[];
      const customApiKey = extractGeminiKeyFromRequest(request);
      const ai = getGeminiClient(customApiKey);

      const prompt = `You are an expert technical interview & aptitude coach.
Category: ${q.category} (${q.difficulty})
Question: ${q.question}
Options:
${options.map((opt, idx) => `${idx}: ${opt}`).join("\n")}
Correct Option Index: ${q.correctIndex} (${options[q.correctIndex]})
User Selected Index: ${body.selectedIndex ?? "None"}

Explain clearly:
1. "shortcutOrFormula": The key formula, mental shortcut, or core CS principle.
2. "stepByStep": Clear step-by-step derivation or explanation.
3. "optionTraps": Why each incorrect option is a common trap.

Return ONLY valid JSON (no markdown fences):
{
  "shortcutOrFormula": "...",
  "stepByStep": "...",
  "optionTraps": [
    { "option": "...", "whyWrong": "..." }
  ]
}`;

      const response = await ai.models.generateContent({
        model: getGeminiModel(),
        contents: prompt,
        config: { responseMimeType: "application/json" },
      });

      if (!response.text) {
        throw new Error("Empty response from Gemini");
      }

      const explanation = parseGeminiJson<ExplainPayload>(response.text);
      return NextResponse.json({ explanation });
    }

    // Submit quiz attempt
    const answers = body.answers ?? [];
    const ids = answers.map((a) => a.questionId);
    const questions = await prisma.aptitudeQuestion.findMany({
      where: { id: { in: ids } },
    });
    const qMap = new Map(questions.map((q) => [q.id, q]));

    let score = 0;
    const breakdown = answers.map((a) => {
      const q = qMap.get(a.questionId);
      const isCorrect = q ? q.correctIndex === a.selectedIndex : false;
      if (isCorrect) score++;
      return {
        questionId: a.questionId,
        selectedIndex: a.selectedIndex,
        correctIndex: q?.correctIndex ?? -1,
        isCorrect,
        skipped: a.selectedIndex === -1,
        timeSpentSec: a.timeSpentSec ?? 0,
        explanation: q?.explanation ?? "",
      };
    });

    const attempt = await prisma.aptitudeAttempt.create({
      data: {
        category: body.category || "Mixed",
        score,
        total: answers.length,
        timeSpentSec: body.timeSpentSec ?? 0,
        answersJson: JSON.stringify(breakdown),
      },
    });

    return NextResponse.json({
      attempt,
      score,
      total: answers.length,
      breakdown,
    });
  } catch (error) {
    if (error instanceof MissingGeminiKeyError) {
      return NextResponse.json(
        { error: GEMINI_KEY_REQUIRED_ERROR, message: GEMINI_KEY_REQUIRED_MESSAGE },
        { status: 401 }
      );
    }
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Aptitude request failed" },
      { status: 500 }
    );
  }
}
