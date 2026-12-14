"use client";

import { useEffect, useState } from "react";
import { api } from "@/lib/client";
import type { DashboardData } from "@/lib/types";
import { Button } from "../ui";

/** Empty state for reels whose comments must be imported. */
export function ImportHero({ onPaste, platform }: { onPaste: () => void; platform: string }) {
  const features = [
    ["Sentiment & language", "Positive / negative / mixed, in Urdu, Roman Urdu and English"],
    ["Moment Map", "Comments like “1:23 pe awaaz kharab hai” pinned to the second"],
    ["Top themes & risks", "Price, quality, service, scam claims and boycott calls"],
    ["Actions & replies", "What PR, Creative and Sales should do, plus reply drafts"],
  ];
  return (
    <section className="card overflow-hidden">
      <div className="bg-gradient-to-br from-[#0b1f3a] via-[#13305a] to-[#0f766e] px-5 py-7 text-white sm:px-8 sm:py-9">
        <p className="text-xs font-semibold uppercase tracking-wider text-[#5eead4]">Ready to analyze</p>
        <h2 className="mt-2 max-w-lg text-xl font-semibold leading-snug sm:text-2xl">Add this reel’s comments to see the full analysis</h2>
        <p className="mt-2 max-w-xl text-sm text-white/80">
          {platform === "instagram"
            ? "Instagram doesn't share comments for accounts you haven't connected. Paste them here and get the full analysis in seconds."
            : "Paste comments here and get the full analysis in seconds."}
        </p>
        <button
          type="button"
          onClick={onPaste}
          className="mt-5 inline-flex items-center gap-2 rounded-xl bg-white px-6 py-3.5 text-base font-semibold text-[#0b1f3a] shadow-lg transition hover:bg-[#e6f4f2] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
        >
          <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
            <rect x="8" y="3" width="8" height="4" rx="1" />
            <path d="M16 5h2a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2h2" />
          </svg>
          Paste comments
        </button>
        <p className="mt-2 text-xs text-white/60">or upload a .txt, .csv or .json file in the same window</p>
      </div>
      <div className="grid gap-px bg-border sm:grid-cols-2">
        {features.map(([t, d]) => (
          <div key={t} className="bg-card px-5 py-4">
            <p className="text-sm font-semibold">{t}</p>
            <p className="mt-0.5 text-xs text-muted">{d}</p>
          </div>
        ))}
      </div>
    </section>
  );
}

interface Health {
  ai: { configured: boolean; ok: boolean; model: string; error?: string };
}

/** Visible notice about the AI (Groq) connection: missing key, rejected key, or old keyword labels to upgrade. */
export function AiStatusBanner({ data, onReanalyze, busy }: { data: DashboardData; onReanalyze: () => void; busy: boolean }) {
  const [health, setHealth] = useState<Health | null>(null);
  useEffect(() => {
    if (!data.aiConfigured) return;
    let live = true;
    api<Health>("/api/health").then((h) => live && setHealth(h)).catch(() => {});
    return () => {
      live = false;
    };
  }, [data.aiConfigured]);

  if (!data.aiConfigured) {
    return (
      <section role="status" className="rounded-xl border border-[#f2a600]/50 bg-mixed-soft px-4 py-3 text-sm text-mixed-text">
        <p className="font-semibold">⚠ AI analysis is in basic mode</p>
        <p className="mt-1 text-xs leading-relaxed">
          <code>GROQ_API_KEY</code> isn’t set on the server, so comments are labelled by a simple keyword model (less accurate on sarcasm and slang).
          To turn on AI: <b>1.</b> create a file named <code>.env.local</code> in the project folder · <b>2.</b> add the line{" "}
          <code>GROQ_API_KEY=your-key</code> · <b>3.</b> restart the server · <b>4.</b> click “Re-analyze with AI” here.
        </p>
      </section>
    );
  }
  if (health && !health.ai.ok) {
    return (
      <section role="alert" className="rounded-xl border border-neg/40 bg-neg-soft px-4 py-3 text-sm text-neg-text">
        <p className="font-semibold">AI connection problem</p>
        <p className="mt-1 text-xs">{health.ai.error ?? "The API key was rejected."} Check the key in <code>.env.local</code> and restart the server.</p>
      </section>
    );
  }
  if (data.keywordLabelled > 0) {
    return (
      <section className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-accent-text/30 bg-accent-soft px-4 py-3 text-sm">
        <p className="text-accent-text">
          {data.keywordLabelled.toLocaleString()} comment{data.keywordLabelled === 1 ? " was" : "s were"} labelled by the keyword model before the AI was connected (or while it was rate-limited).
        </p>
        <Button variant="primary" onClick={onReanalyze} disabled={busy}>{busy ? "Re-analyzing…" : "Re-analyze with AI"}</Button>
      </section>
    );
  }
  return null;
}
