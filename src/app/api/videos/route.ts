import { after, type NextRequest } from "next/server";
import { z } from "zod";
import { AdapterError, detectSource } from "@/lib/adapters";
import { metaEnabled } from "@/lib/features";
import { publicReelMeta } from "@/lib/adapters/instagram";
import { seedDemo } from "@/lib/demo";
import { errorJson, json, safe } from "@/lib/http";
import { findVideoByPlatformId, getVideo, insertVideo, listVideos, updateVideo } from "@/lib/repo";
import { evaluateAlerts, maybeRefreshInsights, runCycle } from "@/lib/tracker";

export const dynamic = "force-dynamic";

export const GET = safe(async (req: NextRequest) => {
  const demo = req.nextUrl.searchParams.get("demo") === "1";
  if (demo) {
    const { created } = await seedDemo();
    if (created) {
      for (const v of await listVideos({ demo: true })) {
        await evaluateAlerts(v.id);
        await maybeRefreshInsights(v.id, { force: true });
      }
    }
  }
  return json({ videos: await listVideos({ demo }) });
});

const DURATIONS = { "24h": 1, "7d": 7, "30d": 30 } as const;

const TrackBody = z.object({
  url: z.string().trim().min(5, "Paste a YouTube or Instagram video link"),
  brand: z.string().trim().max(80).optional().default(""),
  competitors: z.string().trim().max(300).optional().default(""),
  duration: z.enum(["24h", "7d", "30d"]).optional().default("7d"),
  whatsapp: z
    .string()
    .trim()
    .max(20)
    .optional()
    .default("")
    .refine((v) => v === "" || /^\+?[\d\s-]{10,16}$/.test(v), "WhatsApp number should look like +92 300 1234567"),
});

export const POST = safe(async (req: NextRequest) => {
  const parsed = TrackBody.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return errorJson(parsed.error.issues[0]?.message ?? "Invalid input");
  const body = parsed.data;

  const source = detectSource(body.url);
  if (!source) {
    if (!metaEnabled() && /instagram\.com|instagr\.am|facebook\.com|fb\.watch/i.test(body.url)) {
      return errorJson("Instagram and Facebook are switched off in this version. Paste a YouTube video or Shorts link.");
    }
    return errorJson(
      metaEnabled()
        ? "That link isn't supported yet. Paste a YouTube video/Shorts link (youtube.com or youtu.be) or an Instagram post/Reel link."
        : "That link isn't supported. Paste a YouTube video or Shorts link (youtube.com or youtu.be).",
    );
  }
  const { adapter, videoId } = source;

  const existing = await findVideoByPlatformId(adapter.platform, videoId, false);
  if (existing) return json({ id: existing.id, existing: true });

  let meta;
  let importOnly = false;
  try {
    meta = await adapter.fetchVideoMeta(videoId, {});
  } catch (err) {
    // Any public Instagram reel that isn't from a connected account: embed it and
    // let the user import its comments (Instagram's API doesn't expose them).
    if (err instanceof AdapterError && adapter.platform === "instagram" && err.code === "not_authorized") {
      meta = await publicReelMeta(videoId, body.url);
      importOnly = true;
    } else if (err instanceof AdapterError) {
      return errorJson(err.message, err.code === "quota" ? 429 : 400);
    } else {
      throw err;
    }
  }

  const id = await insertVideo({
    platform: adapter.platform,
    url: body.url,
    video_id: videoId,
    title: meta.title,
    channel: meta.channel,
    thumbnail_url: meta.thumbnailUrl,
    duration_seconds: meta.durationSeconds,
    brand: body.brand,
    competitors: body.competitors.split(",").map((s) => s.trim()).filter(Boolean),
    whatsapp_to: body.whatsapp || null,
    ends_at: new Date(Date.now() + DURATIONS[body.duration] * 86400_000).toISOString(),
    view_count: meta.viewCount,
    like_count: meta.likeCount,
    comment_count: meta.commentCount,
    external_account_id: meta.externalAccountId ?? null,
    ...(importOnly
      ? {
          status: "import_only" as const,
          status_message:
            "Import mode: this reel isn't from your connected Instagram account, so Instagram's API doesn't share its comments. Paste or upload them with “Add comments” to analyze.",
        }
      : {}),
  });
  if (importOnly) return json({ id, importOnly: true }, 201);

  // Keep the scheduler away until the first cycle below has run.
  await updateVideo(id, { next_run_at: new Date(Date.now() + 10 * 60_000) });

  // First fetch runs right after the response so comments show up within a minute.
  after(async () => {
    const v = await getVideo(id);
    if (v) await runCycle(v, { forceInsights: true });
  });

  return json({ id }, 201);
});
