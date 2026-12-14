import type { NextRequest } from "next/server";
import { dashboardLink, fireAlert, formatAlertMessage } from "@/lib/alerts";
import { errorJson, json, safe } from "@/lib/http";
import { getSettings, getVideo } from "@/lib/repo";

export const dynamic = "force-dynamic";

/** Send a test alert for a video to every configured recipient. */
export const POST = safe(async (req: NextRequest) => {
  const { videoId } = (await req.json().catch(() => ({}))) as { videoId?: string };
  const video = videoId ? await getVideo(videoId) : null;
  if (!video) return errorJson("Pick a tracked video to send a test alert for.");
  const s = await getSettings();
  const message =
    "[TEST] " +
    formatAlertMessage({
      brand: video.brand, metric: "negative mentions", pct: 0, hours: s.window_hours,
      title: video.title, theme: "Test", link: dashboardLink(video.id),
    });
  const res = await fireAlert(video, "test", message, { force: true });
  return json({ ok: true, channels: res?.channels ?? [] });
});
