import type { Emotion, Language, Sentiment } from "../types";
import { extractTimestampSeconds } from "../util";
import type { Classification } from "./schemas";

/**
 * Keyword-based fallback classifier. Used only when GROQ_API_KEY is not
 * set or a Groq batch fails, so the dashboard never shows blanks. Results are
 * marked model = "heuristic" in the UI.
 */

const NEG = [
  "kharab", "kharaab", "bakwas", "bakwaas", "ghatiya", "ghatia", "bekar", "bekaar", "worst", "fraud", "scam", "dhoka",
  "dhokay", "chor", "boycott", "mehnga", "mehenga", "expensive", "pathetic", "refund", "complaint", "fazool", "loot",
  "ganda", "bura", "bad", "terrible", "disappoint", "useless", "late", "nahi aya", "nahi aaya", "never again",
  "faltu", "ghaleez", "barbad", "hate", "poor", "problem", "issue", "masla", "شکایت", "خراب", "بکواس", "دھوکہ", "فراڈ",
  "مہنگا", "بائیکاٹ", "گھٹیا", "chuna", "jhoot", "jhooti", "jhoota",
];
const POS = [
  "zabardast", "zabardust", "behtareen", "behtreen", "acha", "achha", "accha", "kamal", "kamaal", "mazedar", "maza aa",
  "love", "best", "great", "awesome", "amazing", "shandar", "shandaar", "mashallah", "masha allah", "superb", "perfect",
  "nice", "good", "excellent", "fantastic", "khoobsurat", "pyara", "pasand", "recommend", "زبردست", "بہترین", "اچھا",
  "مزیدار", "شاندار", "ماشاءاللہ", "❤", "😍", "🔥", "👍", "💯",
];
const SARCASM = [/wah+\s+(kya|kia)\s+\w+\s+(hai|he)/i, /great\s+job.*(again|phir)/i, /bohat\s+shukriya.*(nahi|kharab)/i];

export const THEME_KEYWORDS: Record<string, string[]> = {
  Price: ["price", "qeemat", "qimat", "mehnga", "mehenga", "rate", "expensive", "sasta", "cheap", "paisa", "paise", "rs", "rupay", "قیمت", "مہنگا"],
  Quality: ["quality", "kharab", "toot", "defect", "durable", "maal", "material", "معیار", "خراب"],
  Service: ["service", "staff", "workshop", "dealer", "support", "response", "helpline", "call center", "سروس"],
  Delivery: ["delivery", "deliver", "late", "courier", "pohncha", "pohanch", "order", "shipping", "ڈیلیوری"],
  "Product/Taste/Design": ["taste", "zaiqa", "zaiqay", "maza", "flavor", "flavour", "design", "look", "color", "colour", "awaaz", "awaz", "sound", "mazedar", "ذائقہ", "مزیدار"],
  "Trust/Scam": ["scam", "fraud", "dhoka", "chor", "fake", "trust", "bharosa", "loot", "otp", "hack", "فراڈ", "دھوکہ"],
};

const ROMAN_URDU_MARKERS = /\b(hai|hain|nahi|nahin|kya|kia|bhi|ka|ki|ke|yar|yaar|bhai|pe|par|mein|main|ho|tha|thi|kar|karo|bohat|bahut|bht|acha|achha|wala|wali|sab|aap|ap|hum|mera|meri|ye|yeh|woh|wo)\b/gi;
const ENGLISH_MARKERS = /\b(the|is|are|was|this|that|very|and|but|not|good|bad|service|quality|price|please|why|what)\b/gi;

export function detectLanguage(text: string): Language {
  const arabic = (text.match(/[؀-ۿ]/g) ?? []).length;
  const latin = (text.match(/[A-Za-z]/g) ?? []).length;
  if (arabic > 0 && latin > 4) return "mixed";
  if (arabic > 0) return "urdu";
  const ru = (text.match(ROMAN_URDU_MARKERS) ?? []).length;
  const en = (text.match(ENGLISH_MARKERS) ?? []).length;
  if (ru >= 2 && en >= 2) return "mixed";
  if (ru >= 1 && ru >= en) return "roman_urdu";
  return "english";
}

function count(text: string, words: string[]) {
  const t = text.toLowerCase();
  return words.reduce((n, w) => n + (t.includes(w) ? 1 : 0), 0);
}

export function heuristicClassify(id: string, text: string, durationSeconds?: number | null): Classification {
  const neg = count(text, NEG);
  const pos = count(text, POS);
  const sarcastic = SARCASM.some((r) => r.test(text));
  let sentiment: Sentiment = "neutral";
  if (sarcastic) sentiment = "negative";
  else if (neg && pos) sentiment = neg > pos ? "negative" : pos > neg ? "positive" : "mixed";
  else if (neg) sentiment = "negative";
  else if (pos) sentiment = "positive";

  const themes = Object.entries(THEME_KEYWORDS)
    .filter(([, words]) => count(text, words) > 0)
    .map(([theme]) => theme);
  const lower = text.toLowerCase();
  const scam = /scam|fraud|dhoka|فراڈ|دھوکہ|otp|chor/.test(lower);
  const boycott = /boycott|بائیکاٹ/.test(lower);
  const emotion: Emotion[] =
    sentiment === "negative" ? [scam ? "fear" : "anger"] : sentiment === "positive" ? ["joy"] : ["none"];

  return {
    id,
    sentiment,
    intensity: Math.min(5, 1 + neg + pos + (/!{2,}/.test(text) ? 1 : 0)),
    language: detectLanguage(text),
    themes,
    emotion,
    is_scam_or_fraud_claim: scam,
    is_boycott_call: boycott,
    mentioned_timestamp_seconds: extractTimestampSeconds(text, durationSeconds),
    summary_en: text.length > 120 ? text.slice(0, 117) + "…" : text,
  };
}
