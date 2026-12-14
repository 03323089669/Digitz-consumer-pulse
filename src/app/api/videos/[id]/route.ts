import { after, type NextRequest } from "next/server";
import { aiConfigured } from "@/lib/ai/groq";
import { z } from "zod";
import { buildDashboard } from "@/lib/dashboard";
import { errorJson, json, safe } from "@/lib/http";
import { clearHeuristicAnalyses, deleteVideo, getVideo, resolveAlerts, updateVideo } from "@/lib/repo";
import { maybeRefreshInsights, processPending, runCycle } from "@/lib/tracker";

export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ id: string }> };

export const GET = safe(async (_req: NextRequest, { params }: Ctx) => {
  const { id } = await params;
  const data = await buildDashboard(id);
  if (!data) return errorJson("This video is not being tracked (it may have been removed).", 404);
  return json(data);
});

const Action = z.object({
  action: z.enum(["pause", "resume", "resolve_alerts", "refresh_insights", "refresh_now", "reanalyze"]),
});

export const PATCH = safe(async (req: NextRequest, { params }: Ctx) => {
  const { id } = await params;
  const video = await getVideo(id);
  if (!video) return errorJson("Video not found", 404);
  const parsed = Action.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return errorJson("Unknown action");

  switch (parsed.data.action) {
    case "pause":
      if (video.status === "import_only") break;
      await updateVideo(id, { status: "paused", status_message: "Paused by user." });
      break;
    case "resume":
      if (video.status === "import_only") break;
      await updateVideo(id, { status: "active", status_message: null, error_count: 0, next_run_at: new Date() });
      break;
    case "resolve_alerts":
      await resolveAlerts(id);
      await maybeRefreshInsights(id, { force: true });
      break;
    case "refresh_insights":
      await maybeRefreshInsights(id, { force: true });
      break;
    case "reanalyze": {
      if (!aiConfigured()) return errorJson("Add GROQ_API_KEY on the server first, then restart it.", 400);
      const cleared = await clearHeuristicAnalyses(id);
      after(() => processPending(id, { forceInsights: true }).then(() => undefined));
      return json({ ok: true, queued: cleared });
    }
    case "refresh_now": {
      if (video.last_fetched_at && Date.now() - new Date(video.last_fetched_at).getTime() < 60_000 && !video.is_demo) {
        return errorJson("Updated less than a minute ago. Please wait a moment (this protects your API quota).", 429);
      }
      const r = await runCycle(video);
      return json({ ok: true, result: r });
    }
  }
  return json({ ok: true });
});

export const DELETE = safe(async (_req: NextRequest, { params }: Ctx) => {
  const { id } = await params;
  await deleteVideo(id);
  return json({ ok: true });
});
