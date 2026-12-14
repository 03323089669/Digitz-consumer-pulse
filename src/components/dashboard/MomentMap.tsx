"use client";

import { useEffect, useMemo, useState } from "react";
import { fmtSeconds } from "@/lib/client";
import type { DashboardData } from "@/lib/types";
import type { PlayerApi } from "./VideoPlayer";

type Moment = DashboardData["moments"][number];

export interface MomentRange {
  from: number;
  to: number;
}

/**
 * Horizontal timeline of the video. Each bin stacks timestamp-mentioning
 * comments by sentiment (positive / neutral / negative, 2px gaps). Clicking a
 * bin seeks the player and filters the comment feed to that moment.
 */
export function MomentMap({
  moments,
  duration,
  apiRef,
  selected,
  onSelect,
}: {
  moments: Moment[];
  duration: number | null;
  apiRef: React.RefObject<PlayerApi | null>;
  selected: MomentRange | null;
  onSelect: (r: MomentRange | null) => void;
}) {
  const maxSecond = Math.max(duration ?? 0, ...moments.map((m) => m.second), 30);
  const binSize = Math.max(1, Math.ceil(maxSecond / 60));
  const bins = useMemo(() => {
    const out = new Map<number, { from: number; to: number; count: number; positive: number; negative: number; neutral: number; peak: number; peakCount: number }>();
    for (const m of moments) {
      const k = Math.floor(m.second / binSize);
      const b = out.get(k) ?? { from: k * binSize, to: k * binSize + binSize - 1, count: 0, positive: 0, negative: 0, neutral: 0, peak: m.second, peakCount: 0 };
      b.count += m.count;
      b.positive += m.positive;
      b.negative += m.negative;
      b.neutral += m.neutral;
      if (m.count > b.peakCount) {
        b.peak = m.second;
        b.peakCount = m.count;
      }
      out.set(k, b);
    }
    return [...out.values()];
  }, [moments, binSize]);
  const maxCount = Math.max(1, ...bins.map((b) => b.count));
  const [hover, setHover] = useState<(typeof bins)[number] | null>(null);
  const [playhead, setPlayhead] = useState(0);

  useEffect(() => {
    const id = setInterval(() => setPlayhead(apiRef.current?.getCurrentTime() ?? 0), 500);
    return () => clearInterval(id);
  }, [apiRef]);

  const H = 64;
  const canSeek = apiRef.current?.canSeek ?? true;

  if (!moments.length) {
    return (
      <p className="rounded-lg border border-dashed border-border px-3 py-4 text-center text-xs text-muted">
        No comments mention a moment yet. When viewers write things like “1:23 pe awaaz kharab hai”, they appear here at that second.
      </p>
    );
  }

  const ticks = Array.from({ length: 5 }, (_, i) => Math.round((maxSecond * i) / 4));

  return (
    <div>
      <div className="relative" style={{ height: H + 4 }} onMouseLeave={() => setHover(null)}>
        <div className="absolute inset-x-0 bottom-0 h-px bg-border" />
        {bins.map((b) => {
          const left = (b.from / (maxSecond + 1)) * 100;
          const width = Math.max((binSize / (maxSecond + 1)) * 100, 2.5);
          const h = Math.max(6, (b.count / maxCount) * H);
          const isSel = selected && b.from === selected.from;
          const segs = [
            { n: b.positive, c: "var(--pos)" },
            { n: b.neutral, c: "var(--neu)" },
            { n: b.negative, c: "var(--neg)" },
          ].filter((s) => s.n > 0);
          return (
            <button
              key={b.from}
              type="button"
              className="group absolute bottom-0 flex flex-col justify-end"
              style={{ left: `${left}%`, width: `calc(${width}% + 6px)`, height: H + 4, marginLeft: -3, padding: "0 3px" }}
              onMouseEnter={() => setHover(b)}
              onFocus={() => setHover(b)}
              onClick={() => {
                apiRef.current?.seekTo(b.peak);
                onSelect(isSel ? null : { from: b.from, to: b.to });
              }}
              aria-label={`${fmtSeconds(b.peak)}: ${b.count} comments (${b.positive} positive, ${b.neutral} neutral, ${b.negative} negative). ${canSeek ? "Seek video and filter comments." : "Filter comments."}`}
              aria-pressed={!!isSel}
            >
              <span
                className={`flex w-full flex-col gap-[2px] overflow-hidden rounded-t-[4px] ${isSel ? "ring-2 ring-[var(--accent-text)] ring-offset-2 ring-offset-[var(--card)]" : "group-hover:opacity-85"}`}
                style={{ height: h }}
              >
                {segs.map((s, i) => (
                  <span key={i} style={{ flexGrow: s.n, background: s.c, minHeight: 2 }} />
                ))}
              </span>
            </button>
          );
        })}
        {duration ? (
          <div
            className="pointer-events-none absolute bottom-0 top-0 w-0.5 bg-text"
            style={{ left: `${(Math.min(playhead, maxSecond) / (maxSecond + 1)) * 100}%` }}
            aria-hidden
          />
        ) : null}
        {hover && (
          <div
            className="pointer-events-none absolute -top-2 z-10 -translate-x-1/2 -translate-y-full whitespace-nowrap rounded-lg border border-border bg-card px-2.5 py-1.5 text-xs shadow-sm"
            style={{ left: `${Math.min(90, Math.max(10, ((hover.from + binSize / 2) / (maxSecond + 1)) * 100))}%` }}
          >
            <div className="font-semibold">{fmtSeconds(hover.peak)} · {hover.count} comments</div>
            <div className="text-muted">
              {hover.positive} positive · {hover.neutral} neutral · {hover.negative} negative
            </div>
          </div>
        )}
      </div>
      <div className="relative mt-1 h-4 text-[10px] tabular-nums text-faint">
        {ticks.map((t, i) => (
          <span key={i} className="absolute -translate-x-1/2" style={{ left: `${(t / (maxSecond + 1)) * 100}%` }}>
            {fmtSeconds(t)}
          </span>
        ))}
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-3 text-xs text-muted">
        <Legend color="var(--pos)" label="Positive" />
        <Legend color="var(--neu)" label="Neutral / mixed" />
        <Legend color="var(--neg)" label="Negative" />
        <span className="ml-auto">{canSeek ? "Click a bar to jump to that moment" : "Instagram embeds can't seek; click to filter comments"}</span>
      </div>
    </div>
  );
}

export function Legend({ color, label }: { color: string; label: string }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      <span className="h-2.5 w-2.5 rounded-sm" style={{ background: color }} aria-hidden />
      {label}
    </span>
  );
}
