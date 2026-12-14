import { seedDemo } from "@/lib/demo";
import { json, safe } from "@/lib/http";
import { listVideos } from "@/lib/repo";
import { evaluateAlerts, maybeRefreshInsights } from "@/lib/tracker";

export const dynamic = "force-dynamic";

/** Rebuild the demo dataset (fresh timestamps relative to now). */
export const POST = safe(async () => {
  await seedDemo({ reset: true });
  for (const v of await listVideos({ demo: true })) {
    await evaluateAlerts(v.id);
    await maybeRefreshInsights(v.id, { force: true });
  }
  return json({ ok: true });
});
