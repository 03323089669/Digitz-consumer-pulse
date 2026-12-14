"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useApp } from "@/components/Providers";
import { EmptyState, Skeleton } from "@/components/ui";
import { api, compact, LANGUAGE_META, LANGUAGE_ORDER, SENTIMENT_META, SENTIMENT_ORDER } from "@/lib/client";
import type { DashboardData } from "@/lib/types";

const A_COLOR = "var(--lang-1)"; // categorical slot 1
const B_COLOR = "var(--lang-2)"; // categorical slot 2

export default function ComparePage() {
  const { videos } = useApp();
  const [a, setA] = useState("");
  const [b, setB] = useState("");
  const [da, setDa] = useState<DashboardData | null>(null);
  const [db, setDb] = useState<DashboardData | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (videos && videos.length >= 2) {
      setA((x) => x || videos[0].id);
      setB((x) => x || videos[1].id);
    }
  }, [videos]);

  useEffect(() => {
    if (!a || !b) return;
    setDa(null);
    setDb(null);
    Promise.all([api<DashboardData>(`/api/videos/${a}`), api<DashboardData>(`/api/videos/${b}`)])
      .then(([x, y]) => {
        setDa(x);
        setDb(y);
        setError(null);
      })
      .catch((e) => setError(e.message));
  }, [a, b]);

  if (videos && videos.length < 2) {
    return (
      <div className="mx-auto max-w-xl py-10">
        <EmptyState title="Track at least two videos to compare">
          For example your campaign vs a competitor’s video. <Link href="/" className="underline">Track a video</Link> or turn on Demo mode.
        </EmptyState>
      </div>
    );
  }

  const selector = (value: string, set: (v: string) => void, label: string, color: string) => (
    <label className="block min-w-0 flex-1 text-sm">
      <span className="mb-1 flex items-center gap-2 font-medium">
        <span className="h-3 w-3 rounded-sm" style={{ background: color }} aria-hidden /> {label}
      </span>
      <select value={value} onChange={(e) => set(e.target.value)} className="input">
        {(videos ?? []).map((v) => (
          <option key={v.id} value={v.id}>{v.brand ? `${v.brand} — ` : ""}{v.title.slice(0, 70)}</option>
        ))}
      </select>
    </label>
  );

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-semibold">Compare videos</h1>
        <p className="text-sm text-muted">Campaign vs competitor: share of voice, sentiment and themes side by side.</p>
      </div>
      <div className="card flex flex-col gap-3 p-4 sm:flex-row">
        {selector(a, setA, "Video A", A_COLOR)}
        {selector(b, setB, "Video B", B_COLOR)}
      </div>
      {error && <p className="rounded-lg bg-neg-soft px-3 py-2 text-sm text-neg-text">{error}</p>}
      {!da || !db ? (
        <div className="grid gap-4 md:grid-cols-2"><Skeleton className="h-64" /><Skeleton className="h-64" /></div>
      ) : (
        <CompareBody a={da} b={db} />
      )}
    </div>
  );
}

function name(d: DashboardData) {
  return d.video.brand || d.video.channel || "Video";
}

function CompareBody({ a, b }: { a: DashboardData; b: DashboardData }) {
  const total = a.kpis.analyzed.value + b.kpis.analyzed.value || 1;
  const shareA = Math.round((a.kpis.analyzed.value / total) * 100);
  const sumA = SENTIMENT_ORDER.reduce((s, k) => s + a.sentimentTotals[k], 0) || 1;
  const sumB = SENTIMENT_ORDER.reduce((s, k) => s + b.sentimentTotals[k], 0) || 1;
  const themes = [...new Set([...a.themes.slice(0, 8), ...b.themes.slice(0, 8)].map((t) => t.theme))];
  const themeCount = (d: DashboardData, t: string) => d.themes.find((x) => x.theme === t)?.count ?? 0;
  const maxTheme = Math.max(1, ...themes.flatMap((t) => [themeCount(a, t), themeCount(b, t)]));

  return (
    <div className="space-y-4">
      <section className="card p-4">
        <h2 className="text-sm font-semibold">Share of voice</h2>
        <p className="mb-3 text-xs text-muted">Share of all analyzed comments across both videos</p>
        <div className="flex h-8 gap-[2px] overflow-hidden rounded-[4px] text-xs font-semibold text-white">
          <div className="flex items-center px-2" style={{ flexGrow: Math.max(shareA, 1), background: A_COLOR }}>{shareA}%</div>
          <div className="flex items-center justify-end px-2" style={{ flexGrow: Math.max(100 - shareA, 1), background: B_COLOR }}>{100 - shareA}%</div>
        </div>
        <div className="mt-2 flex justify-between text-xs text-muted">
          <span>A · {name(a)} · {compact(a.kpis.analyzed.value)} comments</span>
          <span>B · {name(b)} · {compact(b.kpis.analyzed.value)} comments</span>
        </div>
      </section>

      <div className="grid gap-4 md:grid-cols-2">
        {[a, b].map((d, i) => (
          <section key={d.video.id} className="card p-4">
            <p className="flex items-center gap-2 text-xs font-semibold text-muted">
              <span className="h-3 w-3 rounded-sm" style={{ background: i ? B_COLOR : A_COLOR }} aria-hidden />
              Video {i ? "B" : "A"} {d.video.is_demo && <span className="text-mixed-text">· DEMO</span>}
            </p>
            <Link href={`/videos/${d.video.id}`} className="mt-1 block text-sm font-semibold hover:underline" dir="auto">{d.video.title}</Link>
            <p className="text-xs text-muted">{d.video.channel}</p>
            <div className={`mt-3 rounded-lg px-3 py-2 text-xs ${d.activeAlert ? "bg-neg-soft text-neg-text" : "bg-pos-soft text-pos-text"}`}>
              <b>{d.activeAlert ? "Crisis alert" : "No crisis"}</b> · {d.insights?.alert_summary}
            </div>
            <dl className="mt-3 grid grid-cols-3 gap-2 text-center">
              <Stat label="Positive" value={`${d.kpis.positivePct.value}%`} />
              <Stat label="Negative" value={`${d.kpis.negativePct.value}%`} />
              <Stat label="Last hour" value={compact(d.kpis.lastHour.value)} />
            </dl>
            <p className="mt-3 mb-1 text-xs font-medium text-muted">Language mix</p>
            <p className="text-xs">
              {LANGUAGE_ORDER.map((l) => `${LANGUAGE_META[l].label} ${Math.round((d.languageMix[l] / (d.kpis.analyzed.value || 1)) * 100)}%`).join(" · ")}
            </p>
          </section>
        ))}
      </div>

      <section className="card p-4">
        <h2 className="mb-3 text-sm font-semibold">Sentiment comparison</h2>
        <table className="w-full text-sm">
          <thead>
            <tr className="text-left text-xs text-muted"><th className="py-1">Sentiment</th><th className="text-right">A · {name(a)}</th><th className="text-right">B · {name(b)}</th><th className="text-right">Difference</th></tr>
          </thead>
          <tbody>
            {SENTIMENT_ORDER.map((s) => {
              const pa = Math.round((a.sentimentTotals[s] / sumA) * 100);
              const pb = Math.round((b.sentimentTotals[s] / sumB) * 100);
              return (
                <tr key={s} className="border-t border-border">
                  <td className="py-1.5">{SENTIMENT_META[s].label}</td>
                  <td className="text-right tabular-nums">{pa}%</td>
                  <td className="text-right tabular-nums">{pb}%</td>
                  <td className="text-right tabular-nums text-muted">{pa - pb > 0 ? "+" : ""}{pa - pb} pts</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </section>

      <section className="card p-4">
        <h2 className="text-sm font-semibold">Themes</h2>
        <p className="mb-3 text-xs text-muted">Mentions per theme · A on top, B below</p>
        <ul className="space-y-2.5">
          {themes.map((t) => (
            <li key={t} className="grid grid-cols-[9rem_1fr] items-center gap-3 text-xs">
              <span className="truncate font-medium">{t}</span>
              <div className="space-y-[2px]">
                {[a, b].map((d, i) => (
                  <div key={i} className="flex items-center gap-2">
                    <div className="h-2.5 rounded-r-[4px]" style={{ width: `${(themeCount(d, t) / maxTheme) * 85}%`, minWidth: 2, background: i ? B_COLOR : A_COLOR }} />
                    <span className="tabular-nums text-muted">{themeCount(d, t)}</span>
                  </div>
                ))}
              </div>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg bg-card-2 py-2">
      <dt className="text-[11px] text-muted">{label}</dt>
      <dd className="text-sm font-semibold tabular-nums">{value}</dd>
    </div>
  );
}
