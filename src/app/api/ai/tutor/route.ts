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

interface TutorResponsePayload {
  whatWentWrong: string;
  whatToDoInstead: string;
  stepByStepHints: string[];
  codeDiff: string | null;
  followUpQuestion: string;
}

export async function POST(request: NextRequest) {
  try {
    const body = (await request.json()) as {
      slug?: string;
      language?: string;
      code?: string;
      userMessage?: string;
      executionSummary?: string;
    };

    const { slug, language = "python", code = "", userMessage, executionSummary } = body;
    if (!slug) {
      return NextResponse.json({ error: "Problem slug is required" }, { status: 400 });
    }

    const problem = await prisma.problem.findUnique({
      where: { slug },
      include: {
        tutorMessages: {
          orderBy: { createdAt: "asc" },
          take: 12,
        },
      },
    });

    if (!problem) {
      return NextResponse.json({ error: "Problem not found" }, { status: 404 });
    }

    const customApiKey = extractGeminiKeyFromRequest(request);
    const ai = getGeminiClient(customApiKey);
    const userPromptText = userMessage?.trim()
      ? userMessage.trim()
      : "Analyze my current code and test results. Help me understand what went wrong and guide me toward the optimal approach.";

    // Save user message
    await prisma.tutorMessage.create({
      data: {
        problemId: problem.id,
        role: "user",
        content: userPromptText,
      },
    });

    const historyText = problem.tutorMessages
      .map((m) => `${m.role === "user" ? "Student" : "Tutor"}: ${m.content}`)
      .join("\n");

    const prompt = `You are a Socratic FAANG technical interview coach.
Problem: "${problem.title}" (${problem.difficulty})
Problem Summary: ${problem.description?.slice(0, 800) || "Standard LeetCode problem"}
Optimal Target: Time ${problem.optimalTime || "optimal"}, Space ${problem.optimalSpace || "optimal"}

Student's Current ${language} Code:
\`\`\`${language}
${code}
\`\`\`

Execution / Test Results:
${executionSummary || "Not run yet or no output provided."}

Previous Tutor Conversation:
${historyText || "None yet."}

Student's Latest Question:
"${userPromptText}"

CRITICAL PEDAGOGICAL RULES:
1. Do NOT dump the complete final solution. Guide the student step-by-step using Socratic teaching.
2. Identify specific logical bugs, missed edge cases, or bottleneck loops in their code ("whatWentWrong").
3. Explain the optimal pattern/data structure to use instead ("whatToDoInstead") and give 2-3 progressive hints.
4. Provide a small, focused "codeDiff" (a short snippet or diff of 3-8 lines showing how to adjust a specific part, or null if not needed yet).
5. End with one sharp Socratic question to check their understanding.

Return ONLY valid JSON (no markdown fences):
{
  "whatWentWrong": "...",
  "whatToDoInstead": "...",
  "stepByStepHints": ["Hint 1", "Hint 2"],
  "codeDiff": "- old line\\n+ improved line" or null,
  "followUpQuestion": "..."
}`;

    const response = await ai.models.generateContent({
      model: getGeminiModel(),
      contents: prompt,
      config: { responseMimeType: "application/json" },
    });

    if (!response.text) {
      throw new Error("Empty response from Gemini tutor");
    }

    const parsed = parseGeminiJson<TutorResponsePayload>(response.text);
    const formattedAssistantText = [
      `**What Went Wrong**\n${parsed.whatWentWrong}`,
      `**What To Do Instead**\n${parsed.whatToDoInstead}`,
      parsed.stepByStepHints?.length
        ? `**Hints**\n${parsed.stepByStepHints.map((h, i) => `${i + 1}. ${h}`).join("\n")}`
        : "",
      parsed.followUpQuestion ? `**Think About This**\n${parsed.followUpQuestion}` : "",
    ]
      .filter(Boolean)
      .join("\n\n");

    const savedAssistant = await prisma.tutorMessage.create({
      data: {
        problemId: problem.id,
        role: "assistant",
        content: formattedAssistantText,
        codeDiff: parsed.codeDiff,
      },
    });

    return NextResponse.json({
      message: savedAssistant,
      structured: parsed,
    });
  } catch (error) {
    if (error instanceof MissingGeminiKeyError) {
      return NextResponse.json(
        { error: GEMINI_KEY_REQUIRED_ERROR, message: GEMINI_KEY_REQUIRED_MESSAGE },
        { status: 401 }
      );
    }
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Tutor request failed" },
      { status: 500 }
    );
  }
}

export async function DELETE(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const slug = searchParams.get("slug");
    if (!slug) {
      return NextResponse.json({ error: "Slug required" }, { status: 400 });
    }
    const problem = await prisma.problem.findUnique({ where: { slug } });
    if (!problem) {
      return NextResponse.json({ error: "Problem not found" }, { status: 404 });
    }
    await prisma.tutorMessage.deleteMany({ where: { problemId: problem.id } });
    return NextResponse.json({ ok: true });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Failed to clear chat" },
      { status: 500 }
    );
  }
}
