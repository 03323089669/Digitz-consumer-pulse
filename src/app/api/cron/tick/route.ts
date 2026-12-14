import type { NextRequest } from "next/server";
import { errorJson, json, safe } from "@/lib/http";
import { runDueVideos } from "@/lib/tracker";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

/**
 * Scheduler entry point. Call every 10 minutes (vercel.json cron, Supabase pg_cron + pg_net,
 * GitHub Actions, or `npm run worker`). Requires "Authorization: Bearer <CRON_SECRET>".
 */
export const GET = safe(async (req: NextRequest) => {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) return errorJson("Unauthorized", 401);
  const results = await runDueVideos();
  return json({ ran: results.length, results });
});

export const POST = GET;
