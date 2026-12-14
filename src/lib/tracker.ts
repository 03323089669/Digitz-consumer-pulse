import { adapterFor, AdapterError } from "./adapters";
import { classifyComments } from "./ai/classify";
import { aiConfigured } from "./ai/groq";
import { generateInsights } from "./ai/insights";
import { dashboardLink, fireAlert, formatAlertMessage } from "./alerts";
import { demoTick } from "./demo";
import { checkSpikes, languageMix, moments, themeCounts, totals } from "./metrics";
import { query, queryOne } from "./db";
import {
  claimDueVideos, countUnanalyzed, getInsights, getSettings, getVideo, recentAlerts, recomputeHourly,
  saveAnalyses, saveInsights, topNegativeComments, unanalyzedComments, updateVideo, upsertComments, mapComment,
} from "./repo";
import type { TrackedVideo } from "./types";

const CYCLE_MINUTES = 10;
const DEMO_CYCLE_SECONDS = 60;
// Small rounds so the import progress bar moves smoothly; 100 rounds = up to 10,000 comments.
const MAX_CLASSIFY_PER_CYCLE = 100;

export interface CycleResult {
  videoId: string;
  fetched: number;
  newComments: number;
  analyzed: number;
  alerts: string[];
  error?: string;
}

/** One tracking cycle for one video: fetch → store → classify → aggregate → alert → insights. */
export async function runCycle(video: TrackedVideo, opts: { forceInsights?: boolean } = {}): Promise<CycleResult> {
  const result: CycleResult = { videoId: video.id, fetched: 0, newComments: 0, analyzed: 0, alerts: [] };

  if (new Date(video.ends_at).getTime() < Date.now()) {
    await updateVideo(video.id, { status: "ended", status_message: "Tracking period finished." });
    return result;
  }

  if (video.status === "import_only") {
    // No API access for this video: only process what the user imported.
    const p = await processPending(video.id, { forceInsights: opts.forceInsights });
    return { ...result, analyzed: p.analyzed, alerts: p.alerts, error: p.error };
  }

  try {
    if (video.is_demo) {
      result.newComments = await demoTick(video);
    } else {
      const adapter = adapterFor(video.platform);
      const ctx = { externalAccountId: video.external_account_id ?? null };
      const meta = await adapter.fetchVideoMeta(video.video_id, ctx);
      const { comments, cursor } = await adapter.fetchComments(video.video_id, video.cursor, ctx);
      result.fetched = comments.length;
      result.newComments = await upsertComments(video.id, comments);
      await updateVideo(video.id, {
        title: meta.title || video.title,
        channel: meta.channel || video.channel,
        thumbnail_url: meta.thumbnailUrl,
        duration_seconds: meta.durationSeconds ?? video.duration_seconds,
        view_count: meta.viewCount,
        like_count: meta.likeCount,
        comment_count: meta.commentCount,
        cursor,
      });
    }

    const processed = await processPending(video.id, { forceInsights: opts.forceInsights });
    result.analyzed = processed.analyzed;
    result.alerts = processed.alerts;
    if (processed.error) result.error = processed.error;

    await updateVideo(video.id, {
      status: "active",
      status_message: result.error ?? null,
      last_fetched_at: new Date(),
      error_count: 0,
      next_run_at: new Date(Date.now() + (video.is_demo ? DEMO_CYCLE_SECONDS * 1000 : CYCLE_MINUTES * 60_000)),
    });
  } catch (err) {
    result.error = err instanceof Error ? err.message : String(err);
    if (err instanceof AdapterError) {
      if (err.code === "quota") {
        await updateVideo(video.id, { status: "quota_paused", status_message: err.message, next_run_at: err.retryAfter ?? new Date(Date.now() + 3600_000) });
      } else if (err.code === "not_authorized" || err.code === "not_found" || err.code === "comments_disabled") {
        await updateVideo(video.id, { status: "not_trackable", status_message: err.message });
      } else {
        await backoff(video, err.message);
      }
    } else {
      console.error(`[tracker] ${video.id}`, err);
      await backoff(video, "Something went wrong while updating. We'll retry automatically.");
    }
  }
  return result;
}

/**
 * Classify pending comments, rebuild aggregates, check alerts, refresh insights.
 * Shared by the scheduled cycle and by manual comment imports.
 */
type PendingResult = { analyzed: number; alerts: string[]; error?: string };

// One analysis run per video at a time. The scheduler and route handlers can be separate
// module instances, so the lock lives on globalThis. A second caller waits, then runs.
const runs: Map<string, Promise<PendingResult>> = ((globalThis as { __pendingRuns?: Map<string, Promise<PendingResult>> }).__pendingRuns ??= new Map());

export function processPending(videoId: string, opts: { forceInsights?: boolean } = {}): Promise<PendingResult> {
  const prev = runs.get(videoId);
  const next = (prev ? prev.catch(() => undefined) : Promise.resolve()).then(() => processPendingNow(videoId, opts));
  runs.set(videoId, next);
  next.finally(() => runs.get(videoId) === next && runs.delete(videoId)).catch(() => undefined);
  return next;
}

async function processPendingNow(videoId: string, opts: { forceInsights?: boolean }): Promise<PendingResult> {
  let analyzed = 0;
  let error: string | undefined;
  // Loop so a large import (thousands of comments) is fully analyzed in one go.
  for (let round = 0; round < 100; round++) {
    const pending = await unanalyzedComments(videoId, MAX_CLASSIFY_PER_CYCLE);
    if (!pending.length) break;
    const v = await getVideo(videoId);
    if (!v) break;
    const { results, errors, rateLimited } = await classifyComments(pending, {
      brand: v.brand,
      title: v.title,
      durationSeconds: v.duration_seconds,
    });
    await saveAnalyses(results);
    analyzed += results.length;
    if (errors.length) error = `AI: ${errors[errors.length - 1]}`;
    // Groq rate limit: stop here; the rest stay pending and go to the AI next cycle.
    if (rateLimited) break;
    if (pending.length < MAX_CLASSIFY_PER_CYCLE) break;
  }
  await recomputeHourly(videoId);
  const alerts = await evaluateAlerts(videoId);
  await maybeRefreshInsights(videoId, { force: opts.forceInsights || alerts.length > 0 });
  return { analyzed, alerts, error };
}

async function backoff(video: TrackedVideo, message: string) {
  const n = video.error_count + 1;
  const minutes = Math.min(CYCLE_MINUTES * 2 ** n, 240);
  await updateVideo(video.id, {
    status: n >= 3 ? "error" : video.status === "quota_paused" ? "active" : video.status,
    status_message: message,
    error_count: n,
    next_run_at: new Date(Date.now() + minutes * 60_000),
  });
}

async function topTheme(videoId: string, since: Date): Promise<string> {
  const r = await queryOne<{ theme: string }>(
    `SELECT t.theme FROM comments c JOIN comment_analysis a ON a.comment_id = c.id
      CROSS JOIN LATERAL unnest(a.themes) AS t(theme)
     WHERE c.video_id = $1 AND c.published_at >= $2 AND a.sentiment = 'negative'
     GROUP BY t.theme ORDER BY count(*) DESC LIMIT 1`,
    [videoId, since],
  );
  return r?.theme ?? "General";
}

/** Spike detection → alerts. Returns the alert types that fired. */
export async function evaluateAlerts(videoId: string, opts: { force?: boolean } = {}): Promise<string[]> {
  const video = await getVideo(videoId);
  if (!video) return [];
  // Imported comments carry the import time, not when they were posted, so
  // "up X% in the last 2 hours" would be a false alarm. No spike alerts here.
  if (video.status === "import_only") return [];
  const settings = await getSettings();
  const spike = await checkSpikes(video.id, new Date(video.started_at), settings);
  const since = new Date(Date.now() - settings.window_hours * 3600_000);
  const fired: string[] = [];
  const base = { brand: video.brand, hours: settings.window_hours, title: video.title, link: dashboardLink(video.id) };

  const candidates: { type: string; when: boolean; metric: string; pct: number }[] = [
    { type: "negative_spike", when: spike.negativeSpike, metric: "negative mentions", pct: spike.negativeChangePct },
    { type: "volume_spike", when: spike.volumeSpike && !spike.negativeSpike, metric: "comments", pct: spike.volumeChangePct },
    { type: "scam_claims", when: spike.scamSpike, metric: "scam/fraud claims", pct: spike.scamChangePct },
    { type: "boycott_calls", when: spike.boycottSpike, metric: "boycott calls", pct: spike.boycottChangePct },
  ];
  const theme = candidates.some((c) => c.when) ? await topTheme(video.id, since) : "";
  for (const c of candidates) {
    if (!c.when) continue;
    const message = formatAlertMessage({ ...base, metric: c.metric, pct: Math.max(c.pct, 0), theme });
    const sent = await fireAlert(video, c.type, message, { force: opts.force });
    if (sent) fired.push(c.type);
  }
  return fired;
}

/** Re-run the summary/actions/replies call when enough new data has arrived. */
export async function maybeRefreshInsights(videoId: string, opts: { force?: boolean } = {}) {
  const video = await getVideo(videoId);
  if (!video) return;
  const t = await totals(videoId);
  if (t.analyzed === 0) return;
  const existing = await getInsights(videoId);
  if (!opts.force && existing) {
    const grown = t.analyzed - (existing.analyzed_count ?? 0);
    const ageMin = (Date.now() - new Date(existing.generated_at).getTime()) / 60_000;
    // AI-generated insights: refresh after 25 new comments, at most every 30 min (saves Groq rate limit). Heuristic: cheap, refresh often.
    const fresh = existing.source !== "heuristic" && aiConfigured() ? grown < 25 || ageMin < 30 : grown < 5 && ageMin < 10;
    if (fresh) return;
  }

  const settings = await getSettings();
  const spike = await checkSpikes(videoId, new Date(video.started_at), settings);
  const alerts = (await recentAlerts(videoId, 5)).filter(
    (a) => !a.resolved_at && Date.now() - new Date(a.created_at).getTime() < 6 * 3600_000,
  );
  const sample = async (sentiment: string, limit: number) =>
    (await query(
      `SELECT c.id, c.text, c.author_hash, c.likes, c.published_at, a.sentiment, a.intensity, a.language, a.themes,
              a.emotion, a.scam_flag, a.boycott_flag, a.timestamp_seconds, a.summary_en, a.corrected, a.model
         FROM comments c JOIN comment_analysis a ON a.comment_id = c.id
        WHERE c.video_id = $1 AND a.sentiment = $2 ORDER BY c.published_at DESC LIMIT $3`,
      [videoId, sentiment, limit],
    )).map(mapComment);

  const { payload, model, error } = await generateInsights({
    video,
    totals: t,
    themes: await themeCounts(videoId),
    languageMix: await languageMix(videoId),
    spike: {
      negativeChangePct: spike.negativeChangePct,
      volumeChangePct: spike.volumeChangePct,
      negativeShare: Math.round(spike.negativeShare * 100) / 100,
      recentTotal: spike.recent.total,
      windowHours: settings.window_hours,
      topNegativeThemeInWindow: spike.recent.negative
        ? await topTheme(videoId, new Date(Date.now() - settings.window_hours * 3600_000))
        : null,
    },
    crisis: alerts.length > 0,
    alertMessages: alerts.map((a) => a.message),
    moments: (await moments(videoId)).sort((a, b) => b.count - a.count),
    sampleNegatives: await sample("negative", 30),
    samplePositives: await sample("positive", 15),
    topNegative: await topNegativeComments(videoId, 5),
  });
  if (error) console.warn(`[insights] ${videoId}: ${error} (used heuristic fallback)`);
  await saveInsights(videoId, payload, model, t.analyzed);
}

let running = false;

/** Called by cron / worker: run every due video. */
export async function runDueVideos(): Promise<CycleResult[]> {
  if (running) return [];
  running = true;
  try {
    const due = await claimDueVideos(10);
    const results: CycleResult[] = [];
    for (const v of due) results.push(await runCycle(v));
    return results;
  } finally {
    running = false;
  }
}

export { countUnanalyzed };
