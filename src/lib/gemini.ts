import { GoogleGenAI } from "@google/genai";

export class MissingGeminiKeyError extends Error {
  constructor() {
    super(
      "GEMINI_API_KEY is not configured. Add GEMINI_API_KEY to your .env.local file to enable AI features."
    );
    this.name = "MissingGeminiKeyError";
  }
}

export function getGeminiModel(): string {
  return process.env.GEMINI_MODEL || "gemini-3.1-flash-lite";
}

export function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    throw new MissingGeminiKeyError();
  }
  return new GoogleGenAI({ apiKey });
}

export function isGeminiConfigured(): boolean {
  return Boolean(process.env.GEMINI_API_KEY?.trim());
}

/**
 * Safely parse JSON from Gemini responses, stripping markdown code fences if present.
 */
export function parseGeminiJson<T>(rawText: string): T {
  const cleaned = rawText
    .trim()
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim();
  return JSON.parse(cleaned) as T;
}
