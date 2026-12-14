"use client";

import { useEffect, useRef, useState } from "react";
import { api } from "@/lib/client";
import { Button } from "../ui";

interface ImportResult {
  received: number;
  added: number;
  duplicates: number;
  format: "csv" | "text" | "json";
  skippedNoise: number;
  capped: boolean;
}
interface Progress {
  total: number;
  pending: number;
  insightsAt: string | null;
}

type Phase = "input" | "analyzing" | "insights" | "done";

const INSIGHTS_WAIT_MS = 60_000;

/**
 * Modal for adding comments by paste or file (.txt / .csv / .json).
 * After "Analyze" it shows live progress while the server classifies the
 * comments and builds recommendations, then hands back to the dashboard.
 */
export function ImportDialog({
  videoId,
  open,
  onClose,
  onRefresh,
  platform,
  url,
}: {
  videoId: string;
  open: boolean;
  onClose: () => void;
  onRefresh: () => void;
  platform: string;
  url?: string;
}) {
  const [text, setText] = useState("");
  const [fileName, setFileName] = useState<string | null>(null);
  const [phase, setPhase] = useState<Phase>("input");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<ImportResult | null>(null);
  const [done, setDone] = useState(0);
  const fileRef = useRef<HTMLInputElement>(null);
  const areaRef = useRef<HTMLTextAreaElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    if (phase === "input") setTimeout(() => areaRef.current?.focus(), 50);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose, phase]);

  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current);
  }, []);

  function reset() {
    if (timer.current) clearTimeout(timer.current);
    setPhase("input");
    setResult(null);
    setError(null);
    setDone(0);
  }

  function close() {
    if (phase === "done") reset();
    onClose();
  }

  async function submit() {
    setBusy(true);
    setError(null);
    const startedAt = Date.now();
    try {
      const r = await api<ImportResult>(`/api/videos/${videoId}/import`, { method: "POST", body: JSON.stringify({ content: text }) });
      setResult(r);
      setText("");
      setFileName(null);
      if (r.added === 0) {
        setPhase("done");
        onRefresh();
        return;
      }
      setPhase("analyzing");
      setDone(0);
      poll(r.added, startedAt, 0);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Import failed");
    } finally {
      setBusy(false);
    }
  }

  function poll(added: number, startedAt: number, tick: number) {
    timer.current = setTimeout(async () => {
      try {
        const p = await api<Progress>(`/api/videos/${videoId}/import`);
        setDone(Math.max(0, Math.min(added, added - p.pending)));
        if (tick % 3 === 2) onRefresh();
        if (p.pending > 0) return poll(added, startedAt, tick + 1);
        const insightsReady = p.insightsAt && new Date(p.insightsAt).getTime() >= startedAt - 1000;
        if (insightsReady || Date.now() - startedAt > INSIGHTS_WAIT_MS) {
          setPhase("done");
          onRefresh();
          return;
        }
        setPhase("insights");
        poll(added, startedAt, tick + 1);
      } catch {
        poll(added, startedAt, tick + 1);
      }
    }, 900);
  }

  async function onFile(f: File | undefined) {
    if (!f) return;
    if (f.size > 3_000_000) {
      setError("File is too large (max 3 MB). Split it into smaller files.");
      return;
    }
    setError(null);
    setText(await f.text());
    setFileName(f.name);
  }

  if (!open) return null;

  const lines = text.split(/\r?\n/).filter((l) => l.trim()).length;
  const total = result?.added ?? 0;
  const pct = phase === "done" ? 100 : phase === "insights" ? 96 : total ? Math.round((done / total) * 92) : 4;

  return (
    <div className="no-print fixed inset-0 z-[60] flex items-start justify-center overflow-y-auto bg-[#08121f]/60 p-3 pt-[6vh] backdrop-blur-sm sm:p-6 sm:pt-[8vh]" onMouseDown={(e) => e.target === e.currentTarget && close()}>
      <div role="dialog" aria-modal="true" aria-labelledby="imp-title" className="card w-full max-w-2xl p-5 shadow-2xl sm:p-6">
        <div className="mb-4 flex items-start justify-between gap-3">
          <div>
            <h2 id="imp-title" className="text-lg font-semibold">{phase === "input" ? "Paste comments" : phase === "done" ? "Analysis complete" : "Analyzing comments"}</h2>
            {phase === "input" && (
              <p className="mt-1 text-sm text-muted">
                One comment per line, or upload a <b>.txt</b>, <b>.csv</b> or <b>.json</b> file.
                {platform === "instagram" && <> Copying straight from Instagram works: usernames, “2h”, “Reply” and like counts are cleaned automatically.</>}
              </p>
            )}
          </div>
          <button type="button" onClick={close} className="rounded-md px-2 py-1 text-muted hover:bg-card-2 hover:text-text" aria-label="Close">✕</button>
        </div>

        {phase === "input" ? (
          <>
            {platform === "instagram" && url && (
              <p className="mb-3 rounded-lg bg-accent-soft px-3 py-2 text-xs text-accent-text">
                <a href={url} target="_blank" rel="noopener noreferrer" className="font-semibold underline">Open the reel on Instagram ↗</a>, open its comments,
                select them with your mouse, press <b>Ctrl+C</b>, then paste below with <b>Ctrl+V</b>.
              </p>
            )}
            <label htmlFor={`imp-${videoId}`} className="sr-only">Comments</label>
            <textarea
              ref={areaRef}
              id={`imp-${videoId}`}
              value={text}
              onChange={(e) => {
                setText(e.target.value);
                setFileName(null);
              }}
              rows={11}
              dir="auto"
              placeholder={"Paste comments here, one per line, e.g.\n1:23 pe awaaz kharab hai\nPrice bohat zyada hai yaar\nذائقہ بہت زبردست ہے\nBest ad of the year!"}
              className="input min-h-[220px] resize-y font-[inherit] text-[15px] leading-relaxed"
            />
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <Button variant="primary" onClick={submit} disabled={busy || !text.trim()} className="px-5 py-2.5 text-base">
                {busy ? "Uploading…" : `Analyze${lines ? ` ${lines.toLocaleString()} line${lines === 1 ? "" : "s"}` : ""}`}
              </Button>
              <input ref={fileRef} type="file" accept=".csv,.txt,.json,text/csv,text/plain,application/json" className="hidden" onChange={(e) => { onFile(e.target.files?.[0]); e.target.value = ""; }} />
              <Button onClick={() => fileRef.current?.click()} disabled={busy} className="py-2.5">Upload file (.txt, .csv, .json)</Button>
              {fileName && <span className="max-w-[200px] truncate text-xs text-muted">📄 {fileName}</span>}
            </div>
            <p className="mt-3 text-[11px] leading-relaxed text-faint">
              Timestamps like “1:23” are placed on the Moment Map. Duplicates and empty lines are skipped. CSV/JSON fields: <code>text</code> (or <code>comment</code>),
              optional <code>likes</code>, <code>date</code>, <code>author</code>. Author names are stored hashed. Up to 5,000 comments per import.
            </p>
            {error && <p role="alert" className="mt-3 rounded-lg bg-neg-soft px-3 py-2 text-sm text-neg-text">{error}</p>}
          </>
        ) : (
          <div aria-live="polite">
            <div className="h-3 w-full overflow-hidden rounded-full bg-card-2" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct}>
              <div className={`h-full rounded-full bg-accent transition-[width] duration-700 ${phase !== "done" ? "progress-stripes" : ""}`} style={{ width: `${pct}%` }} />
            </div>
            <p className="mt-3 text-sm font-medium tabular-nums">
              {phase === "analyzing" && <>Analyzing {done.toLocaleString()} of {total.toLocaleString()} comments…</>}
              {phase === "insights" && <>All {total.toLocaleString()} comments analyzed. Writing recommendations and reply drafts…</>}
              {phase === "done" && (result?.added ? <>✓ {result.added.toLocaleString()} new comment{result.added === 1 ? "" : "s"} analyzed</> : <>No new comments: all of them were already imported.</>)}
            </p>
            {result && (
              <p className="mt-1 text-xs text-muted">
                {result.received.toLocaleString()} found
                {result.duplicates ? ` · ${result.duplicates.toLocaleString()} duplicate${result.duplicates === 1 ? "" : "s"} skipped` : ""}
                {result.skippedNoise ? ` · ${result.skippedNoise.toLocaleString()} Instagram UI lines removed` : ""}
                {result.capped ? " · limit of 5,000 reached" : ""}
              </p>
            )}
            <div className="mt-5 flex flex-wrap gap-2">
              {phase === "done" ? (
                <>
                  <Button variant="primary" onClick={close} className="px-5 py-2.5">View results</Button>
                  <Button onClick={reset} className="py-2.5">Add more comments</Button>
                </>
              ) : (
                <Button onClick={close} className="py-2.5">Run in background</Button>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
