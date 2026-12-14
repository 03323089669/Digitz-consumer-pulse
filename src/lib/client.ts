"use client";

import type { Language, Sentiment } from "./types";

export async function api<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    ...init,
    headers: { "Content-Type": "application/json", ...(init?.headers ?? {}) },
    cache: "no-store",
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(body?.error ?? `Request failed (${res.status})`);
  return body as T;
}

export const SENTIMENT_META: Record<Sentiment, { label: string; icon: string; chip: string; bar: string }> = {
  positive: { label: "Positive", icon: "▲", chip: "bg-pos-soft text-pos-text", bar: "var(--pos)" },
  mixed: { label: "Mixed", icon: "◆", chip: "bg-mixed-soft text-mixed-text", bar: "var(--mixed)" },
  neutral: { label: "Neutral", icon: "●", chip: "bg-neu-soft text-muted", bar: "var(--neu)" },
  negative: { label: "Negative", icon: "▼", chip: "bg-neg-soft text-neg-text", bar: "var(--neg)" },
};
/** Fixed display order: polarity runs positive → negative. */
export const SENTIMENT_ORDER: Sentiment[] = ["positive", "mixed", "neutral", "negative"];

export const LANGUAGE_META: Record<Language, { label: string; color: string }> = {
  roman_urdu: { label: "Roman Urdu", color: "var(--lang-1)" },
  urdu: { label: "Urdu script", color: "var(--lang-2)" },
  english: { label: "English", color: "var(--lang-3)" },
  mixed: { label: "Mixed", color: "var(--lang-4)" },
};
export const LANGUAGE_ORDER: Language[] = ["roman_urdu", "urdu", "english", "mixed"];

export function compact(n: number | null | undefined): string {
  if (n == null) return "–";
  return new Intl.NumberFormat("en", { notation: "compact", maximumFractionDigits: 1 }).format(n);
}

export function timeAgo(iso: string): string {
  const s = Math.max(0, (Date.now() - new Date(iso).getTime()) / 1000);
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  return `${Math.floor(s / 86400)}d ago`;
}

export function fmtDate(iso: string): string {
  return new Date(iso).toLocaleString("en-PK", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
}

export function fmtSeconds(s: number): string {
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = Math.floor(s % 60);
  return (h ? `${h}:${String(m).padStart(2, "0")}` : String(m)) + `:${String(sec).padStart(2, "0")}`;
}

/** Text contains Arabic-script characters → render RTL with Nastaliq. */
export function isUrduScript(text: string): boolean {
  const arabic = (text.match(/[؀-ۿ]/g) ?? []).length;
  const latin = (text.match(/[A-Za-z]/g) ?? []).length;
  return arabic > latin;
}
