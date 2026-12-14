"use client";

import { useState } from "react";
import { Area, AreaChart, CartesianGrid, ReferenceDot, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { LANGUAGE_META, LANGUAGE_ORDER, SENTIMENT_META, SENTIMENT_ORDER } from "@/lib/client";
import type { DashboardData } from "@/lib/types";
import { CardTitle, EmptyState } from "../ui";
import { Legend } from "./MomentMap";

const axisTick = { fill: "var(--faint)", fontSize: 11 };

function hourLabel(iso: string) {
  const d = new Date(iso);
  return d.toLocaleString("en-PK", { day: "numeric", month: "short", hour: "numeric" });
}

function ChartTooltip({ active, payload, label }: any) {
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded-lg border border-border bg-card px-3 py-2 text-xs shadow-sm">
      <div className="mb-1 font-semibold">{hourLabel(label)}</div>
      {payload.map((p: any) => (
        <div key={p.dataKey} className="flex items-center gap-2">
          <span className="h-2 w-2 rounded-sm" style={{ background: p.stroke || p.fill }} aria-hidden />
          <span className="text-muted">{p.name}</span>
          <span className="ml-auto font-medium tabular-nums">{p.value}</span>
        </div>
      ))}
    </div>
  );
}

/** Comments per hour with spike markers, and a sentiment timeline (tabs). */
export function TimelineCard({ data }: { data: DashboardData }) {
  const [tab, setTab] = useState<"volume" | "sentiment">("volume");
  const points = data.hourly;
  const spikes = new Set(data.spikes);

  return (
    <section className="card p-4">
      <CardTitle
        hint={tab === "volume" ? "Comments per hour · red dots mark unusual spikes (over 3× the recent median)" : "Comments per hour by sentiment (mixed counted as neutral)"}
        right={
          <div className="flex rounded-lg border border-border p-0.5 text-xs" role="tablist">
            {(["volume", "sentiment"] as const).map((t) => (
              <button
                key={t}
                role="tab"
                aria-selected={tab === t}
                onClick={() => setTab(t)}
                className={`rounded-md px-2.5 py-1 ${tab === t ? "bg-accent-soft font-medium text-accent-text" : "text-muted"}`}
              >
                {t === "volume" ? "Volume" : "Sentiment"}
              </button>
            ))}
          </div>
        }
      >
        {tab === "volume" ? "Comments over time" : "Sentiment timeline"}
      </CardTitle>
      {points.length < 2 ? (
        <EmptyState title="Not enough history yet">The chart fills in as comments arrive over the next hours.</EmptyState>
      ) : (
        <div className="h-56">
          <ResponsiveContainer width="100%" height="100%">
            {tab === "volume" ? (
              <AreaChart data={points} margin={{ top: 10, right: 8, bottom: 0, left: -18 }}>
                <defs>
                  <linearGradient id="vol" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="var(--accent-text)" stopOpacity={0.25} />
                    <stop offset="100%" stopColor="var(--accent-text)" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid stroke="var(--grid)" vertical={false} />
                <XAxis dataKey="hour" tickFormatter={hourLabel} tick={axisTick} axisLine={false} tickLine={false} minTickGap={40} />
                <YAxis tick={axisTick} axisLine={false} tickLine={false} allowDecimals={false} />
                <Tooltip content={<ChartTooltip />} cursor={{ stroke: "var(--faint)", strokeDasharray: "3 3" }} />
                <Area type="monotone" dataKey="comments" name="Comments" stroke="var(--accent-text)" strokeWidth={2} fill="url(#vol)" activeDot={{ r: 4, strokeWidth: 2, stroke: "var(--card)" }} />
                {points.filter((p) => spikes.has(p.hour)).map((p) => (
                  <ReferenceDot key={p.hour} x={p.hour} y={p.comments} r={6} fill="var(--neg)" stroke="var(--card)" strokeWidth={2} />
                ))}
              </AreaChart>
            ) : (
              <AreaChart data={points} margin={{ top: 10, right: 8, bottom: 0, left: -18 }}>
                <CartesianGrid stroke="var(--grid)" vertical={false} />
                <XAxis dataKey="hour" tickFormatter={hourLabel} tick={axisTick} axisLine={false} tickLine={false} minTickGap={40} />
                <YAxis tick={axisTick} axisLine={false} tickLine={false} allowDecimals={false} />
                <Tooltip content={<ChartTooltip />} cursor={{ stroke: "var(--faint)", strokeDasharray: "3 3" }} />
                <Area type="monotone" stackId="s" dataKey="positive" name="Positive" stroke="var(--pos)" fill="var(--pos)" fillOpacity={0.35} strokeWidth={2} />
                <Area type="monotone" stackId="s" dataKey="neutral" name="Neutral" stroke="var(--neu)" fill="var(--neu)" fillOpacity={0.3} strokeWidth={2} />
                <Area type="monotone" stackId="s" dataKey="negative" name="Negative" stroke="var(--neg)" fill="var(--neg)" fillOpacity={0.35} strokeWidth={2} />
              </AreaChart>
            )}
          </ResponsiveContainer>
        </div>
      )}
      {tab === "sentiment" && points.length >= 2 && (
        <div className="mt-2 flex gap-3 text-xs text-muted">
          <Legend color="var(--pos)" label="Positive" />
          <Legend color="var(--neu)" label="Neutral" />
          <Legend color="var(--neg)" label="Negative" />
        </div>
      )}
    </section>
  );
}

/** 100% stacked bar with labelled legend (identity never relies on colour alone). */
function StackedShare({ items }: { items: { key: string; label: string; value: number; color: string }[] }) {
  const total = items.reduce((s, i) => s + i.value, 0);
  const shown = items.filter((i) => i.value > 0);
  return (
    <div>
      <div className="flex h-3.5 w-full gap-[2px] overflow-hidden rounded-[4px]" role="img" aria-label={items.map((i) => `${i.label} ${total ? Math.round((i.value / total) * 100) : 0}%`).join(", ")}>
        {total === 0 ? (
          <div className="h-full w-full bg-border" />
        ) : (
          shown.map((i) => (
            <div key={i.key} title={`${i.label}: ${i.value} (${Math.round((i.value / total) * 100)}%)`} style={{ flexGrow: i.value, background: i.color }} />
          ))
        )}
      </div>
      <ul className="mt-3 grid grid-cols-2 gap-x-4 gap-y-1.5 text-xs">
        {items.map((i) => (
          <li key={i.key} className="flex items-center gap-2">
            <span className="h-2.5 w-2.5 shrink-0 rounded-sm" style={{ background: i.color }} aria-hidden />
            <span className="text-muted">{i.label}</span>
            <span className="ml-auto font-semibold tabular-nums">{total ? Math.round((i.value / total) * 100) : 0}%</span>
            <span className="w-10 text-right tabular-nums text-faint">{i.value}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function SentimentCard({ data }: { data: DashboardData }) {
  return (
    <section className="card p-4">
      <CardTitle hint="All analyzed comments">Sentiment</CardTitle>
      <StackedShare
        items={SENTIMENT_ORDER.map((s) => ({ key: s, label: SENTIMENT_META[s].label, value: data.sentimentTotals[s], color: SENTIMENT_META[s].bar }))}
      />
    </section>
  );
}

export function LanguageCard({ data }: { data: DashboardData }) {
  return (
    <section className="card p-4">
      <CardTitle hint="Detected per comment">Language mix</CardTitle>
      <StackedShare items={LANGUAGE_ORDER.map((l) => ({ key: l, label: LANGUAGE_META[l].label, value: data.languageMix[l], color: LANGUAGE_META[l].color }))} />
    </section>
  );
}

const CORE = new Set(["Price", "Quality", "Service", "Delivery", "Product/Taste/Design", "Trust/Scam"]);

export function ThemesCard({ data, activeTheme, onTheme }: { data: DashboardData; activeTheme: string | null; onTheme: (t: string | null) => void }) {
  const max = Math.max(1, ...data.themes.map((t) => t.count));
  return (
    <section className="card p-4">
      <CardTitle hint="Bar = mentions; split by positive / other / negative. Click to filter comments.">Top themes</CardTitle>
      {data.themes.length === 0 ? (
        <EmptyState title="No themes yet" />
      ) : (
        <ul className="space-y-2.5">
          {data.themes.map((t) => {
            const other = t.count - t.positive - t.negative;
            const active = activeTheme === t.theme;
            return (
              <li key={t.theme}>
                <button
                  type="button"
                  onClick={() => onTheme(active ? null : t.theme)}
                  aria-pressed={active}
                  className={`w-full rounded-lg px-1.5 py-1 text-left ${active ? "bg-accent-soft" : "hover:bg-card-2"}`}
                >
                  <div className="mb-1 flex items-center gap-2 text-xs">
                    <span className="font-medium">{t.theme}</span>
                    {!CORE.has(t.theme) && <span className="rounded bg-accent-soft px-1.5 text-[10px] text-accent-text">AI found</span>}
                    <span className="ml-auto tabular-nums text-muted">
                      {t.count} · <span className="text-neg-text">{Math.round((t.negative / t.count) * 100)}% neg</span>
                    </span>
                  </div>
                  <div className="flex h-2.5 gap-[2px]" style={{ width: `${Math.max(4, (t.count / max) * 100)}%` }}>
                    {t.positive > 0 && <span className="rounded-l-[4px]" style={{ flexGrow: t.positive, background: "var(--pos)" }} />}
                    {other > 0 && <span style={{ flexGrow: other, background: "var(--neu)" }} />}
                    {t.negative > 0 && <span className="rounded-r-[4px]" style={{ flexGrow: t.negative, background: "var(--neg)" }} />}
                  </div>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
