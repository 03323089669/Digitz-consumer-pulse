import type { NextRequest } from "next/server";
import { errorJson, safe } from "@/lib/http";
import { allAnalyzedComments, getVideo } from "@/lib/repo";

export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ id: string }> };

function csvCell(v: unknown): string {
  let s = v == null ? "" : Array.isArray(v) ? v.join("; ") : String(v);
  // Neutralise spreadsheet formula injection
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return `"${s.replace(/"/g, '""')}"`;
}

/** CSV of every analyzed comment. Author names are never exported (only the hash). */
export const GET = safe(async (_req: NextRequest, { params }: Ctx) => {
  const { id } = await params;
  const video = await getVideo(id);
  if (!video) return errorJson("Video not found", 404);
  const rows = await allAnalyzedComments(id);
  const header = [
    "comment_id", "published_at", "likes", "author_hash", "text", "sentiment", "intensity", "language", "themes",
    "emotion", "scam_claim", "boycott_call", "timestamp_seconds", "summary_en", "corrected_by_human", "model",
  ];
  const lines = rows.map((c) =>
    [
      c.id, c.published_at, c.likes, c.author_hash, c.text, c.analysis?.sentiment, c.analysis?.intensity, c.analysis?.language,
      c.analysis?.themes, c.analysis?.emotion, c.analysis?.scam_flag, c.analysis?.boycott_flag, c.analysis?.timestamp_seconds,
      c.analysis?.summary_en, c.analysis?.corrected, c.analysis?.model,
    ].map(csvCell).join(","),
  );
  const body = "﻿" + [header.join(","), ...lines].join("\r\n"); // BOM so Excel shows Urdu correctly
  const name = (video.brand || video.title || "video").replace(/[^\w-]+/g, "_").slice(0, 40);
  return new Response(body, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="consumer-pulse_${name}.csv"`,
      "Cache-Control": "no-store",
    },
  });
});
