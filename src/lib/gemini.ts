import { GoogleGenAI } from "@google/genai";

export const GEMINI_KEY_REQUIRED_ERROR = "GEMINI_API_KEY_REQUIRED";
export const GEMINI_KEY_REQUIRED_MESSAGE = "Please add your Gemini API key in settings.";

export class MissingGeminiKeyError extends Error {
  constructor() {
    super(GEMINI_KEY_REQUIRED_MESSAGE);
    this.name = "MissingGeminiKeyError";
  }
}

export function getGeminiModel(): string {
  return process.env.GEMINI_MODEL || "gemini-3.1-flash-lite";
}

export function extractGeminiKeyFromRequest(request: Request): string | undefined {
  const headerKey = request.headers.get("x-gemini-api-key")?.trim();
  return headerKey ? headerKey : undefined;
}

export function resolveGeminiApiKey(customApiKey?: string): string | undefined {
  const custom = customApiKey?.trim();
  if (custom) return custom;
  const envKey = process.env.GEMINI_API_KEY?.trim();
  return envKey ? envKey : undefined;
}

export function hasGeminiKey(customApiKey?: string): boolean {
  return Boolean(resolveGeminiApiKey(customApiKey));
}

export function getGeminiClient(customApiKey?: string): GoogleGenAI {
  const apiKey = resolveGeminiApiKey(customApiKey);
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
