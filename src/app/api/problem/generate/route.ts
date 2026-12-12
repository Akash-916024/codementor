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

interface GeneratedProblemPayload {
  description: string;
  examples: { input: string; output: string; explanation: string }[];
  constraints: string[];
  starterCode: {
    python: string;
    javascript: string;
    cpp: string;
    java: string;
  };
  testCases: {
    id: number;
    input: string;
    expectedOutput: string;
    isSample: boolean;
  }[];
  optimalTime: string;
  optimalSpace: string;
}

export async function POST(request: NextRequest) {
  try {
    const body = (await request.json()) as { slug?: string; force?: boolean };
    const slug = body.slug?.trim();
    if (!slug) {
      return NextResponse.json({ error: "Problem slug is required" }, { status: 400 });
    }

    const problem = await prisma.problem.findUnique({
      where: { slug },
      include: {
        companies: {
          select: { company: true, frequency: true },
          orderBy: { frequency: "desc" },
        },
      },
    });

    if (!problem) {
      return NextResponse.json({ error: "Problem not found" }, { status: 404 });
    }

    if (problem.isGenerated && !body.force && problem.description && problem.testCasesJson) {
      return NextResponse.json({ problem, cached: true });
    }

    const customApiKey = extractGeminiKeyFromRequest(request);
    const ai = getGeminiClient(customApiKey);
    const prompt = `Generate a complete, accurate LeetCode-style coding interview problem for:
Title: "${problem.title}"
Difficulty: "${problem.difficulty}"
Reference URL: "${problem.url}"

Return ONLY a valid JSON object (no markdown fences) matching this exact schema:
{
  "description": "Clear problem statement in Markdown explaining the task, input format (stdin), and output format (stdout).",
  "examples": [
    { "input": "raw stdin string", "output": "exact expected stdout string", "explanation": "short explanation" },
    { "input": "raw stdin string", "output": "exact expected stdout string", "explanation": "short explanation" }
  ],
  "constraints": ["constraint 1", "constraint 2", "constraint 3"],
  "starterCode": {
    "python": "Complete runnable Python 3 script that reads from sys.stdin, calls a solve() function, and prints the result.",
    "javascript": "Complete runnable Node.js script that reads from fs.readFileSync(0, 'utf-8'), calls a solve() function, and console.logs the result.",
    "cpp": "Complete runnable C++20 program (#include <bits/stdc++.h> or standard headers) with main() reading cin and printing cout.",
    "java": "Complete runnable Java program with public class Main and public static void main(String[] args) reading Scanner(System.in) and printing System.out.println."
  },
  "testCases": [
    { "id": 1, "input": "exact stdin", "expectedOutput": "exact trimmed stdout", "isSample": true },
    { "id": 2, "input": "exact stdin", "expectedOutput": "exact trimmed stdout", "isSample": true },
    { "id": 3, "input": "edge case stdin", "expectedOutput": "exact trimmed stdout", "isSample": false },
    { "id": 4, "input": "edge case stdin", "expectedOutput": "exact trimmed stdout", "isSample": false },
    { "id": 5, "input": "larger/tricky stdin", "expectedOutput": "exact trimmed stdout", "isSample": false }
  ],
  "optimalTime": "O(...)",
  "optimalSpace": "O(...)"
}

Important rules:
- Make sure testCases[0] and testCases[1] match examples[0] and examples[1].
- Ensure starterCode in all 4 languages compiles/runs cleanly without syntax errors and has clear comments showing where the user writes their logic.`;

    const response = await ai.models.generateContent({
      model: getGeminiModel(),
      contents: prompt,
      config: {
        responseMimeType: "application/json",
      },
    });

    const rawText = response.text;
    if (!rawText) {
      throw new Error("Empty response from Gemini");
    }

    const generated = parseGeminiJson<GeneratedProblemPayload>(rawText);

    const updated = await prisma.problem.update({
      where: { id: problem.id },
      data: {
        description: generated.description,
        examplesJson: JSON.stringify(generated.examples ?? []),
        constraintsJson: JSON.stringify(generated.constraints ?? []),
        starterCodeJson: JSON.stringify(generated.starterCode ?? {}),
        testCasesJson: JSON.stringify(generated.testCases ?? []),
        optimalTime: generated.optimalTime || null,
        optimalSpace: generated.optimalSpace || null,
        isGenerated: true,
      },
      include: {
        companies: {
          select: { company: true, frequency: true },
          orderBy: { frequency: "desc" },
        },
      },
    });

    return NextResponse.json({ problem: updated, cached: false });
  } catch (error) {
    if (error instanceof MissingGeminiKeyError) {
      return NextResponse.json(
        { error: GEMINI_KEY_REQUIRED_ERROR, message: GEMINI_KEY_REQUIRED_MESSAGE },
        { status: 401 }
      );
    }
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Failed to generate problem" },
      { status: 500 }
    );
  }
}
