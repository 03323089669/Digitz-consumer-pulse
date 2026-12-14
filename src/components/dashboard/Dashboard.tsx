"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { api, compact, fmtDate, timeAgo } from "@/lib/client";
import type { DashboardData } from "@/lib/types";
import { useApp } from "../Providers";
import { Button, Skeleton, StatusChip } from "../ui";
import { LanguageCard, SentimentCard, ThemesCard, TimelineCard } from "./Charts";
import { CommentFeed } from "./CommentFeed";
import { MomentMap, type MomentRange } from "./MomentMap";
import { ImportDialog } from "./ImportDialog";
import { AiStatusBanner, ImportHero } from "./ImportHero";
import { ActionsCard, AlertBanner, channelLabel, KpiCards, RepliesCard } from "./Panels";
import { VideoPlayer, type PlayerApi } from "./VideoPlayer";

const POLL_MS = 15_000;

export function Dashboard({ id }: { id: string }) {
  const { reloadVideos, demo, setDemo } = useApp();
  const [importOpen, setImportOpen] = useState(false);
  const [data, setData] = useState<DashboardData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [moment, setMoment] = useState<MomentRange | null>(null);
  const [theme, setTheme] = useState<string | null>(null);
  const apiRef = useRef<PlayerApi | null>(null);
  const feedRef = useRef<HTMLDivElement>(null);

  const load = useCallback(async () => {
    try {
      setData(await api<DashboardData>(`/api/videos/${id}`));
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not load the dashboard");
    }
  }, [id]);

  useEffect(() => {
    setData(null);
    load();
    const t = setInterval(() => document.visibilityState === "visible" && load(), POLL_MS);
    return () => clearInterval(t);
  }, [load]);

  function flash(msg: string) {
    setToast(msg);
    setTimeout(() => setToast(null), 5000);
  }

  async function act(name: string, fn: () => Promise<unknown>, done?: string) {
    setBusy(name);
    try {
      await fn();
      await load();
      if (done) flash(done);
    } catch (e) {
      flash(e instanceof Error ? e.message : "Action failed");
    } finally {
      setBusy(null);
    }
  }

  const patch = (action: string) => api(`/api/videos/${id}`, { method: "PATCH", body: JSON.stringify({ action }) });

  // Keep the Demo switch in step with what is on screen: a real video turns demo mode off.
  const isDemoVideo = data?.video.is_demo;
  useEffect(() => {
    if (isDemoVideo !== undefined && isDemoVideo !== demo) setDemo(isDemoVideo);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isDemoVideo]);

  if (error && !data) {
    return (
      <div className="mx-auto max-w-lg py-16 text-center">
        <p className="text-lg font-semibold">Couldn’t open this dashboard</p>
        <p className="mt-2 text-sm text-muted">{error}</p>
        <Link href="/" className="mt-4 inline-block text-sm text-accent-text">← Back to tracked videos</Link>
      </div>
    );
  }
  if (!data) return <DashboardSkeleton />;

  const v = data.video;
  const importOnly = v.status === "import_only";
  const awaitingImport = importOnly && data.totalComments === 0;
  const NA_TIP = v.platform === "instagram"
    ? "Instagram only shares views and likes for reels from your connected business account."
    : "This source doesn't provide this number.";
  const selectMoment = (r: MomentRange | null) => {
    setMoment(r);
    if (r) feedRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  return (
    <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
      {/* LEFT: sticky video column */}
      <aside className="min-w-0 lg:sticky lg:top-24 lg:self-start">
        <div className="card p-3 sm:p-4">
          <VideoPlayer video={v} apiRef={apiRef} />
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <StatusChip status={v.status} title={v.status_message} />
            {v.is_demo && <span className="rounded-full bg-mixed-soft px-2 py-0.5 text-xs font-semibold text-mixed-text">DEMO DATA</span>}
            <span className="text-xs text-faint">{v.is_demo ? "Simulated YouTube video" : v.platform === "youtube" ? "YouTube" : "Instagram"}</span>
          </div>
          <h1 className="mt-2 text-base font-semibold leading-snug" dir="auto">{v.title}</h1>
          <p className="text-sm text-muted">
            {v.channel}
            {v.brand && <> · Brand: <b className="font-medium text-text">{v.brand}</b></>}
            {v.competitors.length > 0 && <> · vs {v.competitors.join(", ")}</>}
          </p>
          <dl className="mt-3 grid grid-cols-3 gap-2 text-center">
            {([
              ["Views", v.view_count],
              ["Likes", v.like_count],
              importOnly ? ["Imported comments", data.totalComments] : ["Comments", v.comment_count],
            ] as [string, number | null][]).map(([k, n]) => (
              <div key={k} className="rounded-lg bg-card-2 px-1 py-2" title={n == null ? NA_TIP : undefined}>
                <dt className="text-[11px] text-muted">{k}</dt>
                {n == null ? (
                  <dd className="mt-0.5 cursor-help text-[11px] leading-tight text-faint">
                    Not available for this source <span aria-hidden>ⓘ</span>
                    <span className="sr-only">: {NA_TIP}</span>
                  </dd>
                ) : (
                  <dd className="text-sm font-semibold tabular-nums">{compact(n)}</dd>
                )}
              </div>
            ))}
          </dl>
          <p className="mt-3 flex flex-wrap items-center gap-1.5 text-xs text-muted">
            {v.status === "active" && <span className="live-dot h-2 w-2 rounded-full bg-pos" aria-hidden />}
            Tracking since {fmtDate(v.started_at)} · until {fmtDate(v.ends_at)}
            {v.last_fetched_at && <> · updated {timeAgo(v.last_fetched_at)}</>}
          </p>
          {v.status_message && !importOnly && (
            <p className={`mt-2 rounded-lg px-3 py-2 text-xs ${v.status === "active" ? "bg-mixed-soft text-mixed-text" : "bg-neg-soft text-neg-text"}`}>
              {v.status_message}
            </p>
          )}

          <div className="mt-4 border-t border-border pt-3">
            <h2 className="mb-2 text-sm font-semibold">Moment map</h2>
            <MomentMap moments={data.moments} duration={v.duration_seconds} apiRef={apiRef} selected={moment} onSelect={selectMoment} />
          </div>
        </div>

        <div className="no-print mt-3 flex flex-wrap gap-2">
          <a href={`/api/videos/${id}/export`} className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-card px-3 py-1.5 text-sm font-medium hover:bg-card-2">
            ⬇ CSV
          </a>
          <Link href={`/videos/${id}/report`} target="_blank" className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-card px-3 py-1.5 text-sm font-medium hover:bg-card-2">
            ⬇ PDF report
          </Link>
          {!v.is_demo && (
            <Button onClick={() => setImportOpen(true)} disabled={!!busy}>＋ {importOnly ? "Add comments" : "Import comments"}</Button>
          )}
          {v.status !== "import_only" && (
          <Button onClick={() => act("refresh", () => patch("refresh_now"), "Fetched latest comments")} disabled={!!busy}>
            {busy === "refresh" ? "Fetching…" : "↻ Fetch now"}
          </Button>
          )}
          {v.status === "import_only" ? null : v.status === "paused" ? (
            <Button onClick={() => act("pause", () => patch("resume").then(reloadVideos), "Tracking resumed")} disabled={!!busy}>▶ Resume</Button>
          ) : (
            <Button onClick={() => act("pause", () => patch("pause").then(reloadVideos), "Tracking paused")} disabled={!!busy}>❚❚ Pause</Button>
          )}
          {v.is_demo && (
          <Button
            variant="danger"
            disabled={!!busy}
            onClick={() =>
              act(
                "spike",
                async () => {
                  const r = await api<{ fired: string[]; alert: { sent_channels: string[] } | null }>(`/api/videos/${id}/simulate-spike`, { method: "POST" });
                  if (r.alert) flash(`Spike simulated → alert sent via ${r.alert.sent_channels.map(channelLabel).join(", ")}`);
                  else flash("Spike simulated (an identical alert was sent recently)");
                },
              )
            }
            title="Adds a burst of simulated negative comments to test alerts"
          >
            {busy === "spike" ? "Simulating…" : "⚡ Simulate spike"}
          </Button>
          )}
          {data.comments.some((c) => c.analysis?.model === "simulated") && (
            <Button variant="ghost" disabled={!!busy} onClick={() => act("clear", () => api(`/api/videos/${id}/simulate-spike`, { method: "DELETE" }), "Simulated data removed")}>
              Clear simulation
            </Button>
          )}
        </div>
      </aside>

      {/* RIGHT: analysis column */}
      <div className="min-w-0 space-y-4">
        <AiStatusBanner
          data={data}
          busy={busy === "reanalyze"}
          onReanalyze={() => act("reanalyze", async () => {
            await patch("reanalyze");
            [3000, 8000, 15000, 30000].forEach((ms) => setTimeout(load, ms));
          }, "Re-analyzing with AI. Results update in a few seconds.")}
        />
        {awaitingImport ? (
          <ImportHero platform={v.platform} onPaste={() => setImportOpen(true)} />
        ) : (
        <>
        {importOnly && (
          <section className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-card px-4 py-3">
            <p className="text-sm">
              <b className="tabular-nums">{data.totalComments.toLocaleString()}</b> imported comment{data.totalComments === 1 ? "" : "s"}
              <span className="text-muted"> · {v.platform === "instagram" ? "Instagram doesn't share comments for accounts you haven't connected" : "added manually"}</span>
            </p>
            <Button variant="primary" onClick={() => setImportOpen(true)}>＋ Paste more comments</Button>
          </section>
        )}
        <AlertBanner data={data} busy={!!busy} onResolve={() => act("resolve", () => patch("resolve_alerts"), "Alert marked as handled")} />
        <KpiCards data={data} />
        {!importOnly && <TimelineCard data={data} />}
        <div className="grid gap-4 md:grid-cols-2">
          <SentimentCard data={data} />
          <LanguageCard data={data} />
        </div>
        <ThemesCard data={data} activeTheme={theme} onTheme={(t) => { setTheme(t); if (t) feedRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }); }} />
        <ActionsCard data={data} busy={busy === "insights"} onRefresh={() => act("insights", () => patch("refresh_insights"), "Recommendations updated")} />
        <RepliesCard data={data} />
        <div ref={feedRef} className="scroll-mt-24">
          <CommentFeed
            comments={data.comments}
            themes={data.themes.map((t) => t.theme)}
            moment={moment}
            onClearMoment={() => setMoment(null)}
            theme={theme}
            onTheme={setTheme}
            apiRef={apiRef}
            onChanged={load}
            pending={data.pendingAnalysis}
            emptyHint={importOnly ? "Use “Paste more comments” to add comments." : undefined}
          />
        </div>
        </>
        )}
      </div>

      <ImportDialog videoId={id} open={importOpen} onClose={() => setImportOpen(false)} onRefresh={load} platform={v.platform} url={v.url} />

      {toast && (
        <div role="status" className="no-print fixed bottom-4 left-1/2 z-50 max-w-[90vw] -translate-x-1/2 rounded-xl border border-border bg-card px-4 py-2.5 text-sm shadow-lg">
          {toast}
        </div>
      )}
    </div>
  );
}

function DashboardSkeleton() {
  return (
    <div className="grid gap-5 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]" aria-busy="true" aria-label="Loading dashboard">
      <div className="space-y-3">
        <Skeleton className="aspect-video w-full" />
        <Skeleton className="h-5 w-3/4" />
        <Skeleton className="h-4 w-1/2" />
        <Skeleton className="h-20 w-full" />
      </div>
      <div className="space-y-4">
        <Skeleton className="h-20" />
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-24" />)}</div>
        <Skeleton className="h-64" />
        <div className="grid gap-4 md:grid-cols-2"><Skeleton className="h-32" /><Skeleton className="h-32" /></div>
      </div>
    </div>
  );
}
