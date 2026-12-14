"use client";

import { useState } from "react";
import { compact, isUrduScript, timeAgo } from "@/lib/client";
import type { DashboardData, Kpi, Team } from "@/lib/types";
import { Button, CardTitle, EmptyState, SentimentChip } from "../ui";

/* ── Alert banner ─────────────────────────────────────────────────────── */

export function AlertBanner({ data, onResolve, busy }: { data: DashboardData; onResolve: () => void; busy: boolean }) {
  const crisis = !!data.activeAlert;
  const summary =
    data.insights?.alert_summary ??
    (data.kpis.analyzed.value === 0 ? "Waiting for the first comments to be analyzed…" : "Generating summary…");
  return (
    <section
      role={crisis ? "alert" : "status"}
      className={`flex flex-col gap-3 rounded-[14px] border p-4 sm:flex-row sm:items-center ${crisis ? "border-neg/60 bg-neg-soft" : "border-pos/40 bg-pos-soft"}`}
    >
      <span
        aria-hidden
        className={`grid h-10 w-10 shrink-0 place-items-center rounded-full text-lg font-bold text-white ${crisis ? "bg-neg" : "bg-pos"}`}
      >
        {crisis ? "!" : "✓"}
      </span>
      <div className="min-w-0 flex-1">
        <p className={`text-sm font-semibold ${crisis ? "text-neg-text" : "text-pos-text"}`}>
          {crisis ? "Crisis alert" : "No crisis detected"}
        </p>
        <p className="mt-0.5 text-sm">{summary}</p>
        {crisis && data.activeAlert && (
          <p className="mt-1 text-xs text-muted">
            Alert sent {timeAgo(data.activeAlert.created_at)} via{" "}
            {data.activeAlert.sent_channels.map(channelLabel).join(", ") || "dashboard"}
          </p>
        )}
      </div>
      {crisis && (
        <Button onClick={onResolve} disabled={busy} className="shrink-0">
          Mark as handled
        </Button>
      )}
    </section>
  );
}

export function channelLabel(c: string): string {
  if (c === "dashboard-only") return "in-app only (shown on this dashboard)";
  const [kind, target] = c.split(/:(.*)/);
  const name = kind.replace("-simulated", " (simulated — no API key)").replace("-failed", " (failed)");
  return target ? `${name} ${target}` : name;
}

/* ── KPI cards ────────────────────────────────────────────────────────── */

function Delta({ kpi, unit, goodWhenUp }: { kpi: Kpi; unit: "pct" | "count"; goodWhenUp: boolean | null }) {
  if (kpi.previous == null) return <span className="text-xs text-faint">no earlier data</span>;
  const diff = Math.round((kpi.value - kpi.previous) * 10) / 10;
  if (diff === 0) return <span className="text-xs text-muted">no change</span>;
  const up = diff > 0;
  const good = goodWhenUp == null ? null : up === goodWhenUp;
  const cls = good == null ? "text-muted" : good ? "text-pos-text" : "text-neg-text";
  const text = unit === "pct" ? `${Math.abs(diff)} pts` : `${compact(Math.abs(diff))}`;
  return (
    <span className={`text-xs font-medium ${cls}`}>
      <span aria-hidden>{up ? "↑" : "↓"}</span> {up ? "up" : "down"} {text}
    </span>
  );
}

export function KpiCards({ data }: { data: DashboardData }) {
  const k = data.kpis;
  const cards = [
    { label: "Comments analyzed", value: compact(k.analyzed.value), kpi: k.analyzed, unit: "count" as const, good: null, note: "vs 24h ago" },
    { label: "Positive", value: `${k.positivePct.value}%`, kpi: k.positivePct, unit: "pct" as const, good: true, note: "vs 24h ago" },
    { label: "Negative", value: `${k.negativePct.value}%`, kpi: k.negativePct, unit: "pct" as const, good: false, note: "vs 24h ago" },
    { label: "New in last hour", value: compact(k.lastHour.value), kpi: k.lastHour, unit: "count" as const, good: null, note: "vs hour before" },
  ];
  if (data.video.status === "import_only") {
    // Imported comments have no real posting times, so show shares instead of time-based changes.
    const t = data.sentimentTotals as unknown as Record<string, number>;
    const n = k.analyzed.value || 1;
    const share = (key: string) => `${Math.round(((t[key] ?? 0) / n) * 100)}%`;
    const tiles = [
      ["Comments analyzed", compact(k.analyzed.value), "imported"],
      ["Positive", `${k.positivePct.value}%`, `${compact(t.positive ?? 0)} comments`],
      ["Negative", `${k.negativePct.value}%`, `${compact(t.negative ?? 0)} comments`],
      ["Mixed / sarcastic", share("mixed"), `${compact(t.mixed ?? 0)} comments`],
    ];
    return (
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {tiles.map(([label, value, note]) => (
          <div key={label} className="card p-4">
            <p className="text-xs text-muted">{label}</p>
            <p className="mt-1 text-2xl font-semibold tabular-nums tracking-tight">{value}</p>
            <p className="mt-1 text-[11px] text-faint">{note}</p>
          </div>
        ))}
      </div>
    );
  }
  return (
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
      {cards.map((c) => (
        <div key={c.label} className="card p-4">
          <p className="text-xs text-muted">{c.label}</p>
          <p className="mt-1 text-2xl font-semibold tabular-nums tracking-tight">{c.value}</p>
          <p className="mt-1 flex flex-wrap items-center gap-x-1">
            <Delta kpi={c.kpi} unit={c.unit} goodWhenUp={c.good} />
            <span className="text-[11px] text-faint">{c.note}</span>
          </p>
        </div>
      ))}
    </div>
  );
}

/* ── Recommended actions ──────────────────────────────────────────────── */

const TEAM_META: Record<Team, { icon: string; label: string }> = {
  PR: { icon: "📣", label: "PR" },
  Creative: { icon: "🎬", label: "Creative" },
  "Sales/After-sales": { icon: "🛒", label: "Sales / After-sales" },
  "Customer care": { icon: "🎧", label: "Customer care" },
};

export function ActionsCard({ data, onRefresh, busy }: { data: DashboardData; onRefresh: () => void; busy: boolean }) {
  const actions = data.insights?.actions ?? [];
  const teams = (Object.keys(TEAM_META) as Team[]).filter((t) => actions.some((a) => a.team === t));
  return (
    <section className="card p-4">
      <CardTitle
        hint={
          data.insights
            ? `${data.insights.source !== "heuristic" ? `AI (${data.insights.model})` : "Rule-based (add GROQ_API_KEY for AI)"} · updated ${timeAgo(data.insights.generated_at)}`
            : undefined
        }
        right={
          <Button variant="ghost" onClick={onRefresh} disabled={busy} className="text-xs">
            {busy ? "Updating…" : "↻ Refresh"}
          </Button>
        }
      >
        Recommended actions
      </CardTitle>
      {actions.length === 0 ? (
        <EmptyState title="No recommendations yet">They appear once comments have been analyzed.</EmptyState>
      ) : (
        <div className="grid gap-3 md:grid-cols-2">
          {teams.map((team) => (
            <div key={team} className="rounded-xl border border-border bg-card-2 p-3">
              <p className="mb-2 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-muted">
                <span aria-hidden>{TEAM_META[team].icon}</span> {TEAM_META[team].label}
              </p>
              <ul className="space-y-2.5">
                {actions
                  .filter((a) => a.team === team)
                  .map((a, i) => (
                    <li key={i}>
                      <p className="flex items-start gap-2 text-sm font-medium">
                        {a.title}
                        {a.priority === "high" && (
                          <span className="shrink-0 rounded-full bg-neg-soft px-1.5 py-0.5 text-[10px] font-semibold uppercase text-neg-text">Urgent</span>
                        )}
                      </p>
                      <p className="mt-0.5 text-xs leading-relaxed text-muted">{a.explanation}</p>
                    </li>
                  ))}
              </ul>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

/* ── Top comments to respond to ───────────────────────────────────────── */

export function RepliesCard({ data }: { data: DashboardData }) {
  const [copied, setCopied] = useState<string | null>(null);
  const replies = new Map((data.insights?.replies ?? []).map((r) => [r.comment_id, r]));
  return (
    <section className="card p-4">
      <CardTitle hint="5 most-liked negative comments with AI-drafted replies. Review before posting — nothing is posted automatically.">
        Top comments to respond to
      </CardTitle>
      {data.topNegative.length === 0 ? (
        <EmptyState title={data.kpis.analyzed.value ? "No negative comments 🎉" : "No comments analyzed yet"} />
      ) : (
        <ol className="space-y-3">
          {data.topNegative.map((c, i) => {
            const r = replies.get(c.id);
            const urdu = isUrduScript(c.text);
            return (
              <li key={c.id} className="rounded-xl border border-border p-3">
                <div className="flex items-start gap-3">
                  <span className="mt-0.5 text-xs font-semibold text-faint">{i + 1}</span>
                  <div className="min-w-0 flex-1">
                    <p dir="auto" className={`text-sm ${urdu ? "urdu" : ""}`}>{c.text}</p>
                    <p className="mt-1 text-xs text-muted">♥ {compact(c.likes)} likes · {timeAgo(c.published_at)}</p>
                    {r ? (
                      <div className="mt-2 rounded-lg bg-accent-soft p-2.5">
                        <p className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-accent-text">Draft reply</p>
                        <p dir="auto" className={`text-sm ${isUrduScript(r.reply) ? "urdu" : ""}`}>{r.reply}</p>
                        <Button
                          variant="ghost"
                          className="mt-1 -ml-2 text-xs"
                          onClick={async () => {
                            await navigator.clipboard.writeText(r.reply);
                            setCopied(c.id);
                            setTimeout(() => setCopied(null), 1500);
                          }}
                        >
                          {copied === c.id ? "✓ Copied" : "Copy reply"}
                        </Button>
                      </div>
                    ) : (
                      <p className="mt-2 text-xs text-faint">Reply draft will appear on the next insights refresh.</p>
                    )}
                  </div>
                </div>
              </li>
            );
          })}
        </ol>
      )}
    </section>
  );
}

export { SentimentChip };
