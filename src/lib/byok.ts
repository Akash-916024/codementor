export const GEMINI_KEY_STORAGE = "codementor_gemini_key";
export const OPEN_API_KEY_MODAL_EVENT = "codementor:open-api-key-modal";
export const API_KEY_CHANGED_EVENT = "codementor:api-key-changed";

export function getStoredGeminiKey(): string {
  if (typeof window === "undefined") return "";
  return window.localStorage.getItem(GEMINI_KEY_STORAGE)?.trim() || "";
}

export function setStoredGeminiKey(key: string): void {
  if (typeof window === "undefined") return;
  const trimmed = key.trim();
  if (trimmed) {
    window.localStorage.setItem(GEMINI_KEY_STORAGE, trimmed);
  } else {
    window.localStorage.removeItem(GEMINI_KEY_STORAGE);
  }
  window.dispatchEvent(new Event(API_KEY_CHANGED_EVENT));
}

export function clearStoredGeminiKey(): void {
  if (typeof window === "undefined") return;
  window.localStorage.removeItem(GEMINI_KEY_STORAGE);
  window.dispatchEvent(new Event(API_KEY_CHANGED_EVENT));
}

export function getGeminiHeaders(): Record<string, string> {
  return {
    "x-gemini-api-key": getStoredGeminiKey(),
  };
}

export function openApiKeyModal(): void {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new Event(OPEN_API_KEY_MODAL_EVENT));
}
