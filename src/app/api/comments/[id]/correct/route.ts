import type { NextRequest } from "next/server";
import { z } from "zod";
import { errorJson, json, safe } from "@/lib/http";
import { correctSentiment, recomputeHourly } from "@/lib/repo";
import { SENTIMENTS } from "@/lib/types";

export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ id: string }> };

const Body = z.object({ sentiment: z.enum(SENTIMENTS), note: z.string().max(300).optional() });

/** Human correction of a comment's sentiment. Stored and reused as prompt examples. */
export const POST = safe(async (req: NextRequest, { params }: Ctx) => {
  const { id } = await params;
  const parsed = Body.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return errorJson("Choose positive, negative, neutral or mixed.");
  const videoId = await correctSentiment(id, parsed.data.sentiment, parsed.data.note);
  if (!videoId) return errorJson("Comment not found or not analyzed yet.", 404);
  await recomputeHourly(videoId);
  return json({ ok: true });
});
