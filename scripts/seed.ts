/**
 * Seed demo data (3 fictional brands: food launch, car-service crisis, fintech scam warning).
 *   npm run seed            -> create if missing
 *   npm run seed -- --reset -> delete and recreate with fresh timestamps
 * Note: with the embedded PGlite database, stop `npm run dev` first (one process at a time).
 */
import { seedDemo } from "../src/lib/demo";
import { listVideos } from "../src/lib/repo";
import { evaluateAlerts, maybeRefreshInsights } from "../src/lib/tracker";

async function main() {
  const reset = process.argv.includes("--reset");
  const { created } = await seedDemo({ reset });
  for (const v of await listVideos({ demo: true })) {
    await evaluateAlerts(v.id);
    await maybeRefreshInsights(v.id, { force: true });
    console.log(`  ${v.brand.padEnd(14)} ${v.analyzed} comments  ${v.title}`);
  }
  console.log(created ? `Seeded ${created} demo videos.` : "Demo data already present (use --reset to rebuild).");
  process.exit(0);
}
main().catch((e) => {
  console.error(e);
  process.exit(1);
});
