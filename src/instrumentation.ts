/**
 * Optional in-process scheduler: runs the tracker every minute inside the
 * Next.js server (each video decides its own 10-minute cadence via next_run_at).
 * Great for local dev and single-server deploys. On serverless, set
 * INPROCESS_CRON=false and use vercel.json / an external cron hitting /api/cron/tick.
 */
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  if ((process.env.INPROCESS_CRON ?? "true") !== "true") return;
  const g = globalThis as unknown as { __cpScheduler?: boolean };
  if (g.__cpScheduler) return;
  g.__cpScheduler = true;

  const { runDueVideos } = await import("./lib/tracker");
  const tick = async () => {
    try {
      const results = await runDueVideos();
      for (const r of results) {
        if (r.newComments || r.error) {
          console.info(`[tracker] ${r.videoId}: +${r.newComments} new, ${r.analyzed} analyzed${r.alerts.length ? `, alerts: ${r.alerts.join(",")}` : ""}${r.error ? `, error: ${r.error}` : ""}`);
        }
      }
    } catch (err) {
      console.error("[tracker] tick failed", err);
    }
  };
  setTimeout(tick, 5_000);
  setInterval(tick, 60_000);
}
