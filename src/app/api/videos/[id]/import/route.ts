import { after, type NextRequest } from "next/server";
import { z } from "zod";
import { errorJson, json, safe } from "@/lib/http";
import { MAX_IMPORT, parseComments } from "@/lib/import";
import { countComments, countUnanalyzed, getInsights, getVideo, updateVideo, upsertComments } from "@/lib/repo";
import { processPending } from "@/lib/tracker";

export const dynamic = "force-dynamic";
export const maxDuration = 300;
type Ctx = { params: Promise<{ id: string }> };

const Body = z.object({ content: z.string().min(1, "Paste some comments or choose a file").max(3_000_000) });

/** Lightweight progress poll for the import dialog. */
export const GET = safe(async (_req: NextRequest, { params }: Ctx) => {
  const { id } = await params;
  const [total, pending, insights] = await Promise.all([countComments(id), countUnanalyzed(id), getInsights(id)]);
  return json({ total, pending, insightsAt: insights?.generated_at ?? null });
});

/**
 * Add comments by paste (one per line, Instagram copy-paste supported) or CSV.
 * Used for reels whose comments Instagram's API doesn't expose, or to add any
 * extra comments. Analysis runs right after the response; the dashboard polls.
 */
export const POST = safe(async (req: NextRequest, { params }: Ctx) => {
  const { id } = await params;
  const video = await getVideo(id);
  if (!video) return errorJson("Video not found", 404);
  const parsed = Body.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return errorJson(parsed.error.issues[0]?.message ?? "Invalid input");

  const { comments, format, skippedNoise } = parseComments(parsed.data.content);
  if (!comments.length) {
    return errorJson("No comments found. Put one comment per line, or upload a CSV/JSON file with a “text” (or “comment”) field.");
  }
  const added = await upsertComments(id, comments);
  await updateVideo(id, {
    last_fetched_at: new Date(),
    ...(video.status === "import_only" ? { comment_count: await countComments(id) } : {}),
  });
  after(() => processPending(id, { forceInsights: true }).then(() => undefined));

  return json({
    received: comments.length,
    added,
    duplicates: comments.length - added,
    format,
    skippedNoise,
    capped: comments.length >= MAX_IMPORT,
  });
});
