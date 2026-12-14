import type { NextRequest } from "next/server";
import { clearSimulated, simulateSpike } from "@/lib/demo";
import { errorJson, json, safe } from "@/lib/http";
import { getVideo, recentAlerts } from "@/lib/repo";
import { evaluateAlerts, maybeRefreshInsights } from "@/lib/tracker";

export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ id: string }> };

/** Inject a burst of simulated negative comments, then run spike detection and alerts. */
export const POST = safe(async (_req: NextRequest, { params }: Ctx) => {
  const { id } = await params;
  const video = await getVideo(id);
  if (!video) return errorJson("Video not found", 404);
  const added = await simulateSpike(video);
  const fired = await evaluateAlerts(id, { force: true });
  await maybeRefreshInsights(id, { force: true });
  const [latest] = await recentAlerts(id, 1);
  return json({ added, fired, alert: fired.length ? latest : null });
});

/** Remove simulated comments and their alerts. */
export const DELETE = safe(async (_req: NextRequest, { params }: Ctx) => {
  const { id } = await params;
  await clearSimulated(id);
  await maybeRefreshInsights(id, { force: true });
  return json({ ok: true });
});
