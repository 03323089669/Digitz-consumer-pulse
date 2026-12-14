/**
 * Standalone tracker worker (alternative to the in-process scheduler / HTTP cron).
 * Usage: npm run worker   (reads .env / .env.local via tsx --env-file if you pass it)
 */
import { runDueVideos } from "../src/lib/tracker";

async function loop() {
  for (;;) {
    try {
      const results = await runDueVideos();
      for (const r of results) console.log(new Date().toISOString(), r.videoId, `+${r.newComments}`, r.alerts.join(","), r.error ?? "");
    } catch (e) {
      console.error("tick failed", e);
    }
    await new Promise((r) => setTimeout(r, 60_000));
  }
}
loop();
