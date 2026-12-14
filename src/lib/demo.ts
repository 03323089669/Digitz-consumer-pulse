import { query, queryOne } from "./db";
import { DEMO_BRANDS, mulberry32, pickWeighted, SPIKE_POOL, type DemoBrand, type DemoComment } from "./demo-data";
import { insertVideo, recomputeHourly } from "./repo";
import type { TrackedVideo } from "./types";
import { hashAuthor, newId } from "./util";

const DEMO_NAMES = ["ali", "sana", "hamza", "ayesha", "bilal", "fatima", "usman", "zainab", "ahmed", "hira", "omer", "maria"];

interface Prelabelled {
  c: DemoComment;
  at: Date;
  likes: number;
  author: string;
  idPrefix: string;
}

/** Insert comments that already carry their analysis (demo and simulated data). */
async function insertPrelabelled(videoId: string, items: Prelabelled[], model: string, duration: number | null) {
  for (let i = 0; i < items.length; i += 100) {
    const chunk = items.slice(i, i + 100);
    const cVals: unknown[] = [];
    const aVals: unknown[] = [];
    const cRows: string[] = [];
    const aRows: string[] = [];
    chunk.forEach((it, j) => {
      const id = newId("c_");
      const cb = j * 7;
      cRows.push(`($${cb + 1},$${cb + 2},$${cb + 3},$${cb + 4},$${cb + 5},$${cb + 6},$${cb + 7})`);
      cVals.push(id, videoId, `${it.idPrefix}${newId()}`, it.c.text, hashAuthor(it.author), it.likes, it.at.toISOString());
      const ab = j * 11;
      aRows.push(`(${Array.from({ length: 11 }, (_, k) => `$${ab + k + 1}`).join(",")})`);
      const ts = it.c.ts != null && (!duration || it.c.ts <= duration) ? it.c.ts : null;
      aVals.push(id, it.c.s, it.c.i, it.c.l, it.c.th, it.c.e, !!it.c.scam, !!it.c.boycott, ts, it.c.en, model);
    });
    await query(
      `INSERT INTO comments (id, video_id, platform_comment_id, text, author_hash, likes, published_at) VALUES ${cRows.join(",")}`,
      cVals,
    );
    await query(
      `INSERT INTO comment_analysis (comment_id, sentiment, intensity, language, themes, emotion, scam_flag, boycott_flag, timestamp_seconds, summary_en, model)
       VALUES ${aRows.join(",")}`,
      aVals,
    );
  }
}

function likesFor(rnd: () => number, c: DemoComment) {
  const base = Math.floor(Math.pow(rnd(), 4) * 900);
  return c.s === "negative" && c.i >= 4 ? base + Math.floor(rnd() * 300) : base;
}

function buildHistory(b: DemoBrand, now: Date, rnd: () => number): Prelabelled[] {
  const out: Prelabelled[] = [];
  const startMs = now.getTime() - b.days * 86400_000;
  const span = now.getTime() - startMs;
  for (let n = 0; n < b.total; n++) {
    // Launch-style decay: more comments early, plus a daily evening (PKT) rhythm.
    let t = startMs + Math.pow(rnd(), 1.6) * span;
    // Fewer comments overnight in Pakistan (UTC+5): move most of them into daytime/evening.
    const pkHour = new Date(t + 5 * 3600_000).getUTCHours();
    if (pkHour < 8 && rnd() < 0.6) t += (8 - pkHour + rnd() * 14) * 3600_000;
    t = Math.min(t, now.getTime() - 3 * 3600_000 - rnd() * 3600_000);
    // Crisis brands had a background level of complaints before the blow-up.
    const pool = b.crisis && rnd() < 0.15 ? b.crisis : b.normal;
    out.push({ c: pickWeighted(pool, rnd), at: new Date(t), likes: 0, author: DEMO_NAMES[n % DEMO_NAMES.length] + n, idPrefix: "demo_" });
  }
  // Ongoing trickle in the last 3 hours (so "last hour" KPIs are alive)
  const recentCount = b.crisis ? 46 : 14;
  for (let n = 0; n < recentCount; n++) {
    const useCrisis = b.crisis && rnd() < (b.crisisShare ?? 0);
    const pool = useCrisis ? b.crisis! : b.normal;
    const minsAgo = b.crisis ? Math.pow(rnd(), 0.8) * 120 : rnd() * 180;
    out.push({ c: pickWeighted(pool, rnd), at: new Date(now.getTime() - minsAgo * 60_000), likes: 0, author: `r${n}`, idPrefix: "demo_" });
  }
  for (const o of out) o.likes = likesFor(rnd, o.c);
  return out;
}

/** Create the three demo videos with history. Idempotent unless `reset`. */
export async function seedDemo(opts: { reset?: boolean } = {}) {
  if (opts.reset) await query("DELETE FROM tracked_videos WHERE is_demo = true");
  const existing = await queryOne<{ n: number }>("SELECT count(*)::int AS n FROM tracked_videos WHERE is_demo = true");
  if (Number(existing?.n ?? 0) > 0) return { created: 0 };

  const now = new Date();
  let seed = 7;
  for (const b of DEMO_BRANDS) {
    const rnd = mulberry32(seed++);
    const id = `demo_${b.key}`;
    await insertVideo({
      id,
      platform: "youtube",
      url: `demo://${b.key}`,
      video_id: `demo-${b.key}`,
      title: b.title,
      channel: b.channel,
      duration_seconds: b.durationSeconds,
      brand: b.brand,
      competitors: b.competitors,
      whatsapp_to: null, // demo alerts go only to recipients set in Settings
      started_at: new Date(now.getTime() - b.days * 86400_000).toISOString(),
      ends_at: new Date(now.getTime() + 30 * 86400_000).toISOString(),
      view_count: b.views,
      like_count: b.likes,
      comment_count: b.total,
      is_demo: true,
      status: "active",
    });
    await insertPrelabelled(id, buildHistory(b, now, rnd), "demo", b.durationSeconds);
    await query("UPDATE tracked_videos SET last_fetched_at = now(), next_run_at = now() + interval '1 minute' WHERE id = $1", [id]);
    await recomputeHourly(id);
  }
  return { created: DEMO_BRANDS.length };
}

/** A demo "fetch": a few new pre-labelled comments arrive, so the feed stays live. */
export async function demoTick(video: TrackedVideo) {
  const b = DEMO_BRANDS.find((x) => `demo_${x.key}` === video.id);
  if (!b) return 0;
  const rnd = Math.random;
  const n = 1 + Math.floor(rnd() * 3);
  const items: Prelabelled[] = [];
  for (let k = 0; k < n; k++) {
    const pool = b.crisis && rnd() < (b.crisisShare ?? 0) ? b.crisis : b.normal;
    const c = pickWeighted(pool, rnd);
    items.push({ c, at: new Date(Date.now() - rnd() * 50_000), likes: Math.floor(rnd() * 20), author: newId(), idPrefix: "demo_" });
  }
  await insertPrelabelled(video.id, items, "demo", video.duration_seconds);
  await query(
    "UPDATE tracked_videos SET comment_count = COALESCE(comment_count,0) + $2, view_count = COALESCE(view_count,0) + $3 WHERE id = $1",
    [video.id, n, Math.floor(rnd() * 400)],
  );
  return n;
}

/**
 * Inject a burst of negative comments in the last 90 minutes (any video).
 * Rows are tagged "simulated" and can be removed with clearSimulated().
 */
export async function simulateSpike(video: TrackedVideo, count = 36) {
  const now = Date.now();
  const items: Prelabelled[] = Array.from({ length: count }, (_, k) => {
    const c = pickWeighted(SPIKE_POOL, Math.random);
    return {
      c,
      at: new Date(now - Math.random() * 90 * 60_000),
      likes: Math.floor(Math.pow(Math.random(), 3) * 400) + (c.i >= 5 ? 50 : 0),
      author: `sim${k}${newId()}`,
      idPrefix: "sim_",
    };
  });
  await insertPrelabelled(video.id, items, "simulated", video.duration_seconds);
  await recomputeHourly(video.id);
  return count;
}

export async function clearSimulated(videoId: string) {
  await query("DELETE FROM comments WHERE video_id = $1 AND platform_comment_id LIKE 'sim\\_%'", [videoId]);
  await query("DELETE FROM alerts WHERE video_id = $1", [videoId]);
  await query("DELETE FROM video_insights WHERE video_id = $1", [videoId]);
  await recomputeHourly(videoId);
}
