import { query, queryOne } from "./db";
import type { HourPoint, Language, Sentiment, Settings } from "./types";

/** Counts in a time window [from, to). Mixed sentiment counts toward neutral. */
export async function windowCounts(videoId: string, from: Date, to: Date) {
  const r = await queryOne<Record<string, number>>(
    `SELECT count(*)::int AS total,
            count(a.comment_id)::int AS analyzed,
            count(*) FILTER (WHERE a.sentiment = 'positive')::int AS positive,
            count(*) FILTER (WHERE a.sentiment = 'negative')::int AS negative,
            count(*) FILTER (WHERE a.scam_flag)::int AS scam,
            count(*) FILTER (WHERE a.boycott_flag)::int AS boycott
       FROM comments c LEFT JOIN comment_analysis a ON a.comment_id = c.id
      WHERE c.video_id = $1 AND c.published_at >= $2 AND c.published_at < $3`,
    [videoId, from, to],
  );
  return {
    total: Number(r?.total ?? 0),
    analyzed: Number(r?.analyzed ?? 0),
    positive: Number(r?.positive ?? 0),
    negative: Number(r?.negative ?? 0),
    scam: Number(r?.scam ?? 0),
    boycott: Number(r?.boycott ?? 0),
  };
}

export async function totals(videoId: string, before?: Date) {
  const r = await queryOne<Record<string, number>>(
    `SELECT count(a.comment_id)::int AS analyzed,
            count(*) FILTER (WHERE a.sentiment = 'positive')::int AS positive,
            count(*) FILTER (WHERE a.sentiment = 'negative')::int AS negative,
            count(*) FILTER (WHERE a.sentiment = 'neutral')::int AS neutral,
            count(*) FILTER (WHERE a.sentiment = 'mixed')::int AS mixed
       FROM comments c JOIN comment_analysis a ON a.comment_id = c.id
      WHERE c.video_id = $1 AND ($2::timestamptz IS NULL OR c.published_at < $2)`,
    [videoId, before ?? null],
  );
  return {
    analyzed: Number(r?.analyzed ?? 0),
    positive: Number(r?.positive ?? 0),
    negative: Number(r?.negative ?? 0),
    neutral: Number(r?.neutral ?? 0),
    mixed: Number(r?.mixed ?? 0),
  };
}

export async function languageMix(videoId: string): Promise<Record<Language, number>> {
  const rows = await query<{ language: Language; n: number }>(
    `SELECT a.language, count(*)::int AS n FROM comments c JOIN comment_analysis a ON a.comment_id = c.id
      WHERE c.video_id = $1 GROUP BY a.language`,
    [videoId],
  );
  const out: Record<Language, number> = { roman_urdu: 0, urdu: 0, english: 0, mixed: 0 };
  for (const r of rows) out[r.language] = Number(r.n);
  return out;
}

export async function themeCounts(videoId: string, limit = 12) {
  const rows = await query<{ theme: string; count: number; negative: number; positive: number }>(
    `SELECT t.theme, count(*)::int AS count,
            count(*) FILTER (WHERE a.sentiment = 'negative')::int AS negative,
            count(*) FILTER (WHERE a.sentiment = 'positive')::int AS positive
       FROM comments c JOIN comment_analysis a ON a.comment_id = c.id
       CROSS JOIN LATERAL unnest(a.themes) AS t(theme)
      WHERE c.video_id = $1
      GROUP BY t.theme ORDER BY count DESC LIMIT $2`,
    [videoId, limit],
  );
  return rows.map((r) => ({ theme: r.theme, count: Number(r.count), negative: Number(r.negative), positive: Number(r.positive) }));
}

export async function moments(videoId: string) {
  const rows = await query<Record<string, number>>(
    `SELECT a.timestamp_seconds AS second, count(*)::int AS count,
            count(*) FILTER (WHERE a.sentiment = 'positive')::int AS positive,
            count(*) FILTER (WHERE a.sentiment = 'negative')::int AS negative,
            count(*) FILTER (WHERE a.sentiment IN ('neutral','mixed'))::int AS neutral
       FROM comments c JOIN comment_analysis a ON a.comment_id = c.id
      WHERE c.video_id = $1 AND a.timestamp_seconds IS NOT NULL
      GROUP BY a.timestamp_seconds ORDER BY a.timestamp_seconds`,
    [videoId],
  );
  return rows.map((r) => ({
    second: Number(r.second), count: Number(r.count), positive: Number(r.positive),
    negative: Number(r.negative), neutral: Number(r.neutral),
  }));
}

/** Hours whose volume is > 3x the median of the preceding 24 hourly points. */
export function spikeHours(points: HourPoint[]): string[] {
  const out: string[] = [];
  for (let i = 3; i < points.length; i++) {
    const prev = points.slice(Math.max(0, i - 24), i).map((p) => p.comments).sort((a, b) => a - b);
    const median = prev[Math.floor(prev.length / 2)] || 0;
    if (points[i].comments >= 8 && points[i].comments > 3 * Math.max(1, median)) out.push(points[i].hour);
  }
  return out;
}

/** Fill empty hours so the chart's x-axis is continuous. */
export function fillHours(points: HourPoint[], until = new Date()): HourPoint[] {
  if (!points.length) return [];
  const map = new Map(points.map((p) => [new Date(p.hour).getTime(), p]));
  const start = new Date(points[0].hour).getTime();
  const end = Math.max(new Date(points[points.length - 1].hour).getTime(), Math.floor(until.getTime() / 3600_000) * 3600_000);
  const out: HourPoint[] = [];
  for (let t = start; t <= end; t += 3600_000) {
    out.push(map.get(t) ?? { hour: new Date(t).toISOString(), comments: 0, positive: 0, negative: 0, neutral: 0 });
  }
  return out.slice(-24 * 31);
}

export interface SpikeCheck {
  recent: Awaited<ReturnType<typeof windowCounts>>;
  baselinePerWindow: number;
  baselineNegPerWindow: number;
  volumeChangePct: number;
  negativeChangePct: number;
  scamChangePct: number;
  boycottChangePct: number;
  negativeShare: number;
  volumeSpike: boolean;
  negativeSpike: boolean;
  scamSpike: boolean;
  boycottSpike: boolean;
}

/**
 * Compare the last N hours with the trailing 7-day average for the same
 * window length (clipped to how long the video has existed).
 */
export async function checkSpikes(videoId: string, startedAt: Date, s: Settings, now = new Date()): Promise<SpikeCheck> {
  const windowMs = s.window_hours * 3600_000;
  const windowStart = new Date(now.getTime() - windowMs);
  const firstComment = await queryOne<{ t: Date | null }>("SELECT min(published_at) AS t FROM comments WHERE video_id = $1", [videoId]);
  const earliest = Math.min(startedAt.getTime(), firstComment?.t ? new Date(firstComment.t).getTime() : now.getTime());
  const baseStart = new Date(Math.max(now.getTime() - 7 * 86400_000, earliest));
  const recent = await windowCounts(videoId, windowStart, now);
  const base = await windowCounts(videoId, baseStart, windowStart);
  const windows = Math.max(1, (windowStart.getTime() - baseStart.getTime()) / windowMs);
  const baselinePerWindow = base.total / windows;
  const baselineNegPerWindow = base.negative / windows;
  const negativeShare = recent.analyzed ? recent.negative / recent.analyzed : 0;
  const pct = (a: number, b: number) => Math.round(((a - b) / Math.max(b, 1)) * 100);
  const enough = recent.total >= s.min_comments_for_alert;
  return {
    recent,
    baselinePerWindow,
    baselineNegPerWindow,
    volumeChangePct: pct(recent.total, baselinePerWindow),
    negativeChangePct: pct(recent.negative, baselineNegPerWindow),
    scamChangePct: pct(recent.scam, base.scam / windows),
    boycottChangePct: pct(recent.boycott, base.boycott / windows),
    negativeShare,
    volumeSpike: enough && recent.total > s.volume_multiplier * Math.max(baselinePerWindow, 1),
    negativeSpike:
      enough &&
      recent.analyzed >= s.min_comments_for_alert &&
      (negativeShare > s.negative_share_threshold ||
        recent.negative > s.volume_multiplier * Math.max(baselineNegPerWindow, 1)),
    scamSpike: recent.scam >= 5,
    boycottSpike: recent.boycott >= 5,
  };
}

export function pct(part: number, whole: number) {
  return whole ? Math.round((part / whole) * 1000) / 10 : 0;
}

export function sentimentTotals(t: Awaited<ReturnType<typeof totals>>): Record<Sentiment, number> {
  return { positive: t.positive, negative: t.negative, neutral: t.neutral, mixed: t.mixed };
}
