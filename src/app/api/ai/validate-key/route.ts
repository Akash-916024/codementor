import { NextRequest, NextResponse } from "next/server";
import {
  extractGeminiKeyFromRequest,
  GEMINI_KEY_REQUIRED_ERROR,
  GEMINI_KEY_REQUIRED_MESSAGE,
  getGeminiClient,
  getGeminiModel,
  MissingGeminiKeyError,
} from "@/lib/gemini";

export async function POST(request: NextRequest) {
  try {
    let apiKey = extractGeminiKeyFromRequest(request);
    if (!apiKey) {
      const body = (await request.json().catch(() => ({}))) as { apiKey?: string };
      apiKey = body.apiKey?.trim() || undefined;
    }

    const ai = getGeminiClient(apiKey);
    const model = getGeminiModel();
    const response = await ai.models.generateContent({
      model,
      contents: "Reply with OK.",
    });

    if (!response.text) {
      return NextResponse.json(
        { ok: false, error: "Received empty response from Gemini API." },
        { status: 400 }
      );
    }

    return NextResponse.json({ ok: true, model });
  } catch (error) {
    if (error instanceof MissingGeminiKeyError) {
      return NextResponse.json(
        { ok: false, error: GEMINI_KEY_REQUIRED_ERROR, message: GEMINI_KEY_REQUIRED_MESSAGE },
        { status: 401 }
      );
    }
    return NextResponse.json(
      {
        ok: false,
        error: error instanceof Error ? error.message : "Invalid Gemini API key.",
      },
      { status: 401 }
    );
  }
}
