"use client";

import { useEffect, useRef, useState } from "react";
import { api, compact, fmtSeconds, isUrduScript, LANGUAGE_META, LANGUAGE_ORDER, SENTIMENT_META, SENTIMENT_ORDER, timeAgo } from "@/lib/client";
import type { AnalyzedComment, Language, Sentiment } from "@/lib/types";
import { CardTitle, EmptyState, SentimentChip } from "../ui";
import type { MomentRange } from "./MomentMap";
import type { PlayerApi } from "./VideoPlayer";

type SentFilter = "all" | Sentiment;

export function CommentFeed({
  comments,
  themes,
  moment,
  onClearMoment,
  theme,
  onTheme,
  apiRef,
  onChanged,
  pending,
  emptyHint,
}: {
  comments: AnalyzedComment[];
  themes: string[];
  moment: MomentRange | null;
  onClearMoment: () => void;
  theme: string | null;
  onTheme: (t: string | null) => void;
  apiRef: React.RefObject<PlayerApi | null>;
  onChanged: () => void;
  pending: number;
  emptyHint?: string;
}) {
  const [sent, setSent] = useState<SentFilter>("all");
  const [lang, setLang] = useState<"all" | Language>("all");
  const [limit, setLimit] = useState(40);
  const [editing, setEditing] = useState<string | null>(null);
  const [savingId, setSavingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Remember which ids we've shown so newly arrived comments can animate in.
  const seen = useRef<Set<string> | null>(null);
  const [fresh, setFresh] = useState<Set<string>>(new Set());
  useEffect(() => {
    const next = new Set(comments.map((c) => c.id));
    if (seen.current) {
      const prev = seen.current;
      setFresh(new Set([...next].filter((id) => !prev.has(id))));
    }
    seen.current = next;
  }, [comments]);

  const filtered = comments.filter((c) => {
    const a = c.analysis;
    if (sent !== "all" && a?.sentiment !== sent) return false;
    if (lang !== "all" && a?.language !== lang) return false;
    if (theme && !a?.themes.includes(theme)) return false;
    if (moment && (a?.timestamp_seconds == null || a.timestamp_seconds < moment.from || a.timestamp_seconds > moment.to)) return false;
    return true;
  });

  async function correct(id: string, sentiment: Sentiment) {
    setSavingId(id);
    setError(null);
    try {
      await api(`/api/comments/${id}/correct`, { method: "POST", body: JSON.stringify({ sentiment }) });
      setEditing(null);
      onChanged();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not save correction");
    } finally {
      setSavingId(null);
    }
  }

  const chip = (active: boolean) =>
    `rounded-full border px-2.5 py-1 text-xs ${active ? "border-accent bg-accent-soft font-medium text-accent-text" : "border-border text-muted hover:text-text"}`;

  return (
    <section className="card p-4">
      <CardTitle
        hint="Newest first · AI labels can be wrong on sarcasm and slang — use “Correct” to fix them (corrections improve future analysis)."
        right={
          <span className="flex items-center gap-1.5 text-xs text-muted">
            <span className="live-dot h-2 w-2 rounded-full bg-pos" aria-hidden /> Live
          </span>
        }
      >
        Live comment feed
      </CardTitle>

      <div className="mb-3 flex flex-wrap items-center gap-1.5" role="group" aria-label="Filter by sentiment">
        <button className={chip(sent === "all")} aria-pressed={sent === "all"} onClick={() => setSent("all")}>All</button>
        {SENTIMENT_ORDER.map((s) => (
          <button key={s} className={chip(sent === s)} aria-pressed={sent === s} onClick={() => setSent(s)}>
            {SENTIMENT_META[s].label}
          </button>
        ))}
        <select aria-label="Filter by theme" value={theme ?? ""} onChange={(e) => onTheme(e.target.value || null)} className="rounded-full border border-border bg-card px-2.5 py-1 text-xs">
          <option value="">All themes</option>
          {themes.map((t) => <option key={t} value={t}>{t}</option>)}
        </select>
        <select aria-label="Filter by language" value={lang} onChange={(e) => setLang(e.target.value as Language | "all")} className="rounded-full border border-border bg-card px-2.5 py-1 text-xs">
          <option value="all">All languages</option>
          {LANGUAGE_ORDER.map((l) => <option key={l} value={l}>{LANGUAGE_META[l].label}</option>)}
        </select>
        {moment && (
          <button className="rounded-full bg-accent px-2.5 py-1 text-xs font-medium text-white" onClick={onClearMoment}>
            Moment {fmtSeconds(moment.from)}{moment.to > moment.from ? `–${fmtSeconds(moment.to)}` : ""} ✕
          </button>
        )}
      </div>

      {pending > 0 && <p className="mb-2 text-xs text-muted">⏳ {pending} new comments waiting for AI analysis…</p>}
      {error && <p role="alert" className="mb-2 rounded-lg bg-neg-soft px-3 py-2 text-xs text-neg-text">{error}</p>}

      {filtered.length === 0 ? (
        <EmptyState title={comments.length ? "No comments match these filters" : "No comments yet"}>
          {comments.length ? "Try clearing a filter." : emptyHint ?? "New comments are fetched every 10 minutes."}
        </EmptyState>
      ) : (
        <ul className="divide-y divide-border">
          {filtered.slice(0, limit).map((c) => {
            const a = c.analysis;
            const urdu = isUrduScript(c.text);
            const simulated = a?.model === "simulated";
            return (
              <li key={c.id} className={`py-3 ${fresh.has(c.id) ? "animate-in-new" : ""}`}>
                <p dir="auto" className={`text-sm ${urdu ? "urdu" : ""}`}>{c.text}</p>
                {a && a.summary_en && a.language !== "english" && a.summary_en !== c.text && (
                  <p className="mt-0.5 text-xs italic text-muted">“{a.summary_en}”</p>
                )}
                <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-xs">
                  {a ? <SentimentChip sentiment={a.sentiment} corrected={a.corrected} /> : <span className="rounded-full bg-neu-soft px-2 py-0.5 text-muted">Analyzing…</span>}
                  {a?.themes.map((t) => (
                    <button key={t} onClick={() => onTheme(t)} className="rounded-full border border-border px-2 py-0.5 text-muted hover:text-text">{t}</button>
                  ))}
                  {a?.scam_flag && <span className="rounded-full bg-neg-soft px-2 py-0.5 font-medium text-neg-text">⚠ Scam claim</span>}
                  {a?.boycott_flag && <span className="rounded-full bg-neg-soft px-2 py-0.5 font-medium text-neg-text">✋ Boycott call</span>}
                  {a?.timestamp_seconds != null && (
                    <button
                      onClick={() => apiRef.current?.seekTo(a.timestamp_seconds!)}
                      className="rounded-full bg-accent-soft px-2 py-0.5 font-medium text-accent-text"
                      title="Jump to this moment in the video"
                    >
                      ▶ {fmtSeconds(a.timestamp_seconds)}
                    </button>
                  )}
                  {simulated && <span className="rounded-full bg-mixed-soft px-2 py-0.5 text-mixed-text">Simulated</span>}
                  <span className="text-faint">{a ? LANGUAGE_META[a.language].label : ""}</span>
                  <span className="text-faint">· ♥ {compact(c.likes)} · {timeAgo(c.published_at)}</span>
                  {a && (
                    <button className="ml-auto text-faint underline-offset-2 hover:text-text hover:underline" onClick={() => setEditing(editing === c.id ? null : c.id)} aria-expanded={editing === c.id}>
                      Correct
                    </button>
                  )}
                </div>
                {editing === c.id && a && (
                  <div className="mt-2 flex flex-wrap items-center gap-1.5 rounded-lg bg-card-2 p-2 text-xs">
                    <span className="text-muted">Correct sentiment:</span>
                    {SENTIMENT_ORDER.map((s) => (
                      <button key={s} disabled={savingId === c.id || s === a.sentiment} onClick={() => correct(c.id, s)} className={`rounded-full border border-border px-2 py-0.5 disabled:opacity-40 ${SENTIMENT_META[s].chip}`}>
                        {SENTIMENT_META[s].label}
                      </button>
                    ))}
                    {a.model && <span className="ml-auto text-faint">labelled by {a.model}</span>}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
      {filtered.length > limit && (
        <button className="mt-2 w-full rounded-lg border border-border py-2 text-sm text-muted hover:text-text" onClick={() => setLimit(limit + 40)}>
          Show more ({filtered.length - limit} more)
        </button>
      )}
    </section>
  );
}
