import { query, queryOne } from "./db";
import { metaEnabled } from "./features";
import type { RawComment } from "./adapters/types";
import type { ClassifiedResult } from "./ai/classify";
import type {
  AlertRow, AnalyzedComment, CommentAnalysis, InsightsPayload, Settings, TrackedVideo,
} from "./types";
import { hashAuthor, newId, toIso } from "./util";

// ── Videos ──────────────────────────────────────────────────────────────────

function mapVideo(r: Record<string, unknown>): TrackedVideo {
  return {
    ...(r as unknown as TrackedVideo),
    started_at: toIso(r.started_at),
    ends_at: toIso(r.ends_at),
    next_run_at: toIso(r.next_run_at),
    last_fetched_at: r.last_fetched_at ? toIso(r.last_fetched_at) : null,
    competitors: (r.competitors as string[]) ?? [],
  };
}

export async function getVideo(id: string): Promise<TrackedVideo | null> {
  const r = await queryOne("SELECT * FROM tracked_videos WHERE id = $1", [id]);
  return r ? mapVideo(r) : null;
}

export async function listVideos(opts: { demo: boolean }): Promise<(TrackedVideo & { analyzed: number; negative: number })[]> {
  const rows = await query(
    `SELECT v.*,
            COALESCE(s.analyzed, 0)::int AS analyzed,
            COALESCE(s.negative, 0)::int AS negative
       FROM tracked_videos v
       LEFT JOIN (
         SELECT c.video_id, count(a.comment_id) AS analyzed,
                count(*) FILTER (WHERE a.sentiment = 'negative') AS negative
           FROM comments c JOIN comment_analysis a ON a.comment_id = c.id
          GROUP BY c.video_id
       ) s ON s.video_id = v.id
      WHERE v.is_demo = $1 AND ($2::boolean OR v.platform <> 'instagram')
      ORDER BY v.started_at DESC`,
    [opts.demo, metaEnabled()],
  );
  return rows.map((r) => ({ ...mapVideo(r), analyzed: Number(r.analyzed), negative: Number(r.negative) }));
}

export async function findVideoByPlatformId(platform: string, videoId: string, demo: boolean) {
  const r = await queryOne(
    "SELECT * FROM tracked_videos WHERE platform = $1 AND video_id = $2 AND is_demo = $3 AND status <> 'ended'",
    [platform, videoId, demo],
  );
  return r ? mapVideo(r) : null;
}

export async function insertVideo(v: Partial<TrackedVideo> & Pick<TrackedVideo, "platform" | "url" | "video_id" | "ends_at">) {
  const id = v.id ?? newId("v_");
  await query(
    `INSERT INTO tracked_videos
       (id, platform, url, video_id, title, channel, thumbnail_url, duration_seconds, brand, competitors, whatsapp_to,
        started_at, ends_at, status, status_message, view_count, like_count, comment_count, is_demo, external_account_id)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,COALESCE($12::timestamptz, now()),$13,$14,$15,$16,$17,$18,$19,$20)`,
    [
      id, v.platform, v.url, v.video_id, v.title ?? "", v.channel ?? "", v.thumbnail_url ?? null, v.duration_seconds ?? null,
      v.brand ?? "", v.competitors ?? [], v.whatsapp_to ?? null, v.started_at ?? null, v.ends_at, v.status ?? "active",
      v.status_message ?? null, v.view_count ?? null, v.like_count ?? null, v.comment_count ?? null, v.is_demo ?? false,
      v.external_account_id ?? null,
    ],
  );
  return id;
}

export async function updateVideo(id: string, fields: Record<string, unknown>) {
  const keys = Object.keys(fields);
  if (!keys.length) return;
  const sets = keys.map((k, i) => `${k} = $${i + 2}`).join(", ");
  await query(`UPDATE tracked_videos SET ${sets} WHERE id = $1`, [id, ...keys.map((k) => fields[k])]);
}

export async function deleteVideo(id: string) {
  await query("DELETE FROM tracked_videos WHERE id = $1", [id]);
}

/** Atomically claim videos whose next run is due (safe with several workers). */
export async function claimDueVideos(limit = 10): Promise<TrackedVideo[]> {
  const rows = await query(
    `UPDATE tracked_videos SET next_run_at = now() + interval '5 minutes'
      WHERE id IN (
        SELECT id FROM tracked_videos
         WHERE status IN ('active', 'quota_paused', 'error') AND next_run_at <= now()
           AND ($2::boolean OR platform <> 'instagram')
         ORDER BY next_run_at LIMIT $1
      )
      RETURNING *`,
    [limit, metaEnabled()],
  );
  return rows.map(mapVideo);
}

// ── Comments ────────────────────────────────────────────────────────────────

/** Insert new comments, refresh like counts on known ones. Returns number of new rows. */
export async function upsertComments(videoId: string, raw: RawComment[]): Promise<number> {
  let inserted = 0;
  for (let i = 0; i < raw.length; i += 200) {
    const chunk = raw.slice(i, i + 200);
    const values: unknown[] = [];
    const tuples = chunk.map((c, j) => {
      const b = j * 7;
      values.push(newId("c_"), videoId, c.platformCommentId, c.text, hashAuthor(c.authorName), c.likes, c.publishedAt);
      return `($${b + 1},$${b + 2},$${b + 3},$${b + 4},$${b + 5},$${b + 6},$${b + 7})`;
    });
    const rows = await query<{ inserted: boolean }>(
      `INSERT INTO comments (id, video_id, platform_comment_id, text, author_hash, likes, published_at)
       VALUES ${tuples.join(",")}
       ON CONFLICT (video_id, platform_comment_id) DO UPDATE SET likes = EXCLUDED.likes, text = EXCLUDED.text
       RETURNING (xmax = 0) AS inserted`,
      values,
    );
    inserted += rows.filter((r) => r.inserted).length;
  }
  return inserted;
}

export async function unanalyzedComments(videoId: string, limit: number) {
  return query<{ id: string; text: string }>(
    `SELECT c.id, c.text FROM comments c
       LEFT JOIN comment_analysis a ON a.comment_id = c.id
      WHERE c.video_id = $1 AND a.comment_id IS NULL
      ORDER BY c.published_at DESC LIMIT $2`,
    [videoId, limit],
  );
}

export async function countUnanalyzed(videoId: string): Promise<number> {
  const r = await queryOne<{ n: number }>(
    `SELECT count(*)::int AS n FROM comments c LEFT JOIN comment_analysis a ON a.comment_id = c.id
      WHERE c.video_id = $1 AND a.comment_id IS NULL`,
    [videoId],
  );
  return Number(r?.n ?? 0);
}

export async function saveAnalyses(results: ClassifiedResult[]) {
  for (const r of results) {
    await query(
      `INSERT INTO comment_analysis
         (comment_id, sentiment, intensity, language, themes, emotion, scam_flag, boycott_flag, timestamp_seconds, summary_en, model)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)
       ON CONFLICT (comment_id) DO NOTHING`,
      [
        r.id, r.sentiment, r.intensity, r.language, r.themes, r.emotion, r.is_scam_or_fraud_claim,
        r.is_boycott_call, r.mentioned_timestamp_seconds, r.summary_en, r.model,
      ],
    );
  }
}

const COMMENT_SELECT = `
  SELECT c.id, c.text, c.author_hash, c.likes, c.published_at,
         a.sentiment, a.intensity, a.language, a.themes, a.emotion, a.scam_flag, a.boycott_flag,
         a.timestamp_seconds, a.summary_en, a.corrected, a.model
    FROM comments c LEFT JOIN comment_analysis a ON a.comment_id = c.id`;

export function mapComment(r: Record<string, unknown>): AnalyzedComment {
  const analysis: CommentAnalysis | null = r.sentiment
    ? {
        sentiment: r.sentiment as CommentAnalysis["sentiment"],
        intensity: Number(r.intensity),
        language: r.language as CommentAnalysis["language"],
        themes: (r.themes as string[]) ?? [],
        emotion: (r.emotion as CommentAnalysis["emotion"]) ?? [],
        scam_flag: !!r.scam_flag,
        boycott_flag: !!r.boycott_flag,
        timestamp_seconds: r.timestamp_seconds == null ? null : Number(r.timestamp_seconds),
        summary_en: String(r.summary_en ?? ""),
        corrected: !!r.corrected,
        model: String(r.model ?? ""),
      }
    : null;
  return {
    id: String(r.id),
    text: String(r.text),
    author_hash: String(r.author_hash),
    likes: Number(r.likes),
    published_at: toIso(r.published_at),
    analysis,
  };
}

export async function recentComments(videoId: string, limit = 500): Promise<AnalyzedComment[]> {
  const rows = await query(`${COMMENT_SELECT} WHERE c.video_id = $1 ORDER BY c.published_at DESC LIMIT $2`, [videoId, limit]);
  return rows.map(mapComment);
}

export async function allAnalyzedComments(videoId: string): Promise<AnalyzedComment[]> {
  const rows = await query(`${COMMENT_SELECT} WHERE c.video_id = $1 ORDER BY c.published_at DESC`, [videoId]);
  return rows.map(mapComment);
}

export async function topNegativeComments(videoId: string, limit = 5): Promise<AnalyzedComment[]> {
  const rows = await query(
    `${COMMENT_SELECT} WHERE c.video_id = $1 AND a.sentiment = 'negative' ORDER BY c.likes DESC, a.intensity DESC LIMIT $2`,
    [videoId, limit],
  );
  return rows.map(mapComment);
}

export async function correctSentiment(commentId: string, sentiment: string, note?: string) {
  const row = await queryOne<{ sentiment: string; text: string; video_id: string }>(
    `SELECT a.sentiment, c.text, c.video_id FROM comment_analysis a JOIN comments c ON c.id = a.comment_id WHERE a.comment_id = $1`,
    [commentId],
  );
  if (!row) return null;
  await query(
    `INSERT INTO comment_corrections (comment_id, original_sentiment, corrected_sentiment, comment_text, note)
     VALUES ($1,$2,$3,$4,$5)`,
    [commentId, row.sentiment, sentiment, row.text, note ?? null],
  );
  await query("UPDATE comment_analysis SET sentiment = $2, corrected = true WHERE comment_id = $1", [commentId, sentiment]);
  return row.video_id;
}

// ── Aggregates ──────────────────────────────────────────────────────────────

/** Rebuild hourly metrics for a video (cheap: one grouped query). Mixed counts as neutral. */
export async function recomputeHourly(videoId: string) {
  await query("DELETE FROM metrics_hourly WHERE video_id = $1", [videoId]);
  await query(
    `INSERT INTO metrics_hourly (video_id, hour, comments, positive, negative, neutral)
     SELECT c.video_id, date_trunc('hour', c.published_at) AS hour,
            count(*)::int,
            count(*) FILTER (WHERE a.sentiment = 'positive')::int,
            count(*) FILTER (WHERE a.sentiment = 'negative')::int,
            count(*) FILTER (WHERE a.sentiment IN ('neutral', 'mixed'))::int
       FROM comments c LEFT JOIN comment_analysis a ON a.comment_id = c.id
      WHERE c.video_id = $1
      GROUP BY c.video_id, date_trunc('hour', c.published_at)`,
    [videoId],
  );
}

export async function hourlyMetrics(videoId: string) {
  const rows = await query(
    "SELECT hour, comments, positive, negative, neutral FROM metrics_hourly WHERE video_id = $1 ORDER BY hour",
    [videoId],
  );
  return rows.map((r) => ({
    hour: toIso(r.hour),
    comments: Number(r.comments),
    positive: Number(r.positive),
    negative: Number(r.negative),
    neutral: Number(r.neutral),
  }));
}

// ── Settings ────────────────────────────────────────────────────────────────

export async function getSettings(): Promise<Settings> {
  const r = await queryOne<Settings>("SELECT * FROM settings WHERE id = 'default'");
  return {
    negative_share_threshold: Number(r?.negative_share_threshold ?? 0.4),
    volume_multiplier: Number(r?.volume_multiplier ?? 3),
    window_hours: Number(r?.window_hours ?? 2),
    min_comments_for_alert: Number(r?.min_comments_for_alert ?? 10),
    alert_cooldown_minutes: Number(r?.alert_cooldown_minutes ?? 120),
    whatsapp_recipients: r?.whatsapp_recipients ?? [],
    email_recipients: r?.email_recipients ?? [],
  };
}

export async function saveSettings(s: Settings) {
  await query(
    `UPDATE settings SET negative_share_threshold=$1, volume_multiplier=$2, window_hours=$3, min_comments_for_alert=$4,
       alert_cooldown_minutes=$5, whatsapp_recipients=$6, email_recipients=$7 WHERE id='default'`,
    [
      s.negative_share_threshold, s.volume_multiplier, s.window_hours, s.min_comments_for_alert,
      s.alert_cooldown_minutes, s.whatsapp_recipients, s.email_recipients,
    ],
  );
}

// ── Alerts ──────────────────────────────────────────────────────────────────

function mapAlert(r: Record<string, unknown>): AlertRow {
  return {
    id: Number(r.id),
    video_id: String(r.video_id),
    type: String(r.type),
    message: String(r.message),
    created_at: toIso(r.created_at),
    sent_channels: (r.sent_channels as string[]) ?? [],
    resolved_at: r.resolved_at ? toIso(r.resolved_at) : null,
  };
}

export async function insertAlert(videoId: string, type: string, message: string): Promise<number> {
  const r = await queryOne<{ id: number }>(
    "INSERT INTO alerts (video_id, type, message) VALUES ($1,$2,$3) RETURNING id",
    [videoId, type, message],
  );
  return Number(r!.id);
}

export async function setAlertChannels(id: number, channels: string[]) {
  await query("UPDATE alerts SET sent_channels = $2 WHERE id = $1", [id, channels]);
}

export async function lastAlertOfType(videoId: string, type: string) {
  const r = await queryOne("SELECT * FROM alerts WHERE video_id = $1 AND type = $2 ORDER BY created_at DESC LIMIT 1", [videoId, type]);
  return r ? mapAlert(r) : null;
}

export async function recentAlerts(videoId: string, limit = 10) {
  const rows = await query("SELECT * FROM alerts WHERE video_id = $1 ORDER BY created_at DESC LIMIT $2", [videoId, limit]);
  return rows.map(mapAlert);
}

export async function resolveAlerts(videoId: string) {
  await query("UPDATE alerts SET resolved_at = now() WHERE video_id = $1 AND resolved_at IS NULL", [videoId]);
}

// ── Insights ────────────────────────────────────────────────────────────────

export async function getInsights(videoId: string) {
  const r = await queryOne<{ payload: InsightsPayload; generated_at: unknown; model: string; analyzed_count: number }>(
    "SELECT payload, generated_at, model, analyzed_count FROM video_insights WHERE video_id = $1",
    [videoId],
  );
  if (!r) return null;
  const payload = typeof r.payload === "string" ? JSON.parse(r.payload) : r.payload;
  return { ...payload, generated_at: toIso(r.generated_at), model: r.model, analyzed_count: Number(r.analyzed_count) };
}

export async function saveInsights(videoId: string, payload: InsightsPayload, model: string, analyzedCount: number) {
  await query(
    `INSERT INTO video_insights (video_id, generated_at, analyzed_count, model, payload) VALUES ($1, now(), $2, $3, $4::jsonb)
     ON CONFLICT (video_id) DO UPDATE SET generated_at = now(), analyzed_count = $2, model = $3, payload = $4::jsonb`,
    [videoId, analyzedCount, model, JSON.stringify(payload)],
  );
}

// ── Connected accounts ──────────────────────────────────────────────────────

export async function listAccounts() {
  const rows = await query<{ id: string; platform: string; username: string; connected_at: unknown; token_expires_at: unknown }>(
    "SELECT id, platform, username, connected_at, token_expires_at FROM connected_accounts ORDER BY connected_at DESC",
  );
  return rows.map((r) => ({
    ...r,
    connected_at: toIso(r.connected_at),
    token_expires_at: r.token_expires_at ? toIso(r.token_expires_at) : null,
  }));
}

export async function saveAccount(a: { platform: string; externalId: string; username: string; token: string; expiresAt: Date | null }) {
  await query(
    `INSERT INTO connected_accounts (id, platform, external_id, username, access_token, token_expires_at)
     VALUES ($1,$2,$3,$4,$5,$6)
     ON CONFLICT (id) DO UPDATE SET username=$4, access_token=$5, token_expires_at=$6, connected_at=now()`,
    [`${a.platform}:${a.externalId}`, a.platform, a.externalId, a.username, a.token, a.expiresAt],
  );
}

export async function removeAccount(id: string) {
  await query("DELETE FROM connected_accounts WHERE id = $1", [id]);
}

export async function countComments(videoId: string): Promise<number> {
  const r = await queryOne<{ n: string | number }>("SELECT count(*) AS n FROM comments WHERE video_id = $1", [videoId]);
  return Number(r?.n ?? 0);
}

/** Drop keyword-model labels (not manual corrections) so the comments get re-analyzed by the AI. */
export async function clearHeuristicAnalyses(videoId: string): Promise<number> {
  const rows = await query<{ comment_id: string }>(
    `DELETE FROM comment_analysis a USING comments c
      WHERE a.comment_id = c.id AND c.video_id = $1 AND a.model = 'heuristic' AND NOT a.corrected
      RETURNING a.comment_id`,
    [videoId],
  );
  return rows.length;
}

export async function countHeuristic(videoId: string): Promise<number> {
  const r = await queryOne<{ n: string | number }>(
    `SELECT count(*) AS n FROM comment_analysis a JOIN comments c ON c.id = a.comment_id
      WHERE c.video_id = $1 AND a.model = 'heuristic' AND NOT a.corrected`,
    [videoId],
  );
  return Number(r?.n ?? 0);
}
