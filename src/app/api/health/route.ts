import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { isGeminiConfigured, getGeminiModel } from "@/lib/gemini";

export async function GET() {
  try {
    const [problemCount, aptitudeCount, solvedCount] = await Promise.all([
      prisma.problem.count(),
      prisma.aptitudeQuestion.count(),
      prisma.problem.count({ where: { status: "Solved" } }),
    ]);

    return NextResponse.json({
      ok: true,
      geminiConfigured: isGeminiConfigured(),
      geminiModel: getGeminiModel(),
      stats: {
        problems: problemCount,
        aptitude: aptitudeCount,
        solved: solvedCount,
      },
    });
  } catch (error) {
    return NextResponse.json(
      {
        ok: false,
        geminiConfigured: isGeminiConfigured(),
        error: error instanceof Error ? error.message : "Database unavailable",
      },
      { status: 500 }
    );
  }
}
