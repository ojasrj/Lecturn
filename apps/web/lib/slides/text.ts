import { LIMITS } from "@lectern/shared";

// Page text kept as a slide's alt text: one line, single spaces. Used in the
// browser when reading a PDF and again on the server before saving.
export function slideText(text: string): string {
  return text.replace(/\s+/g, " ").trim().slice(0, LIMITS.extractedTextMax).trim();
}
