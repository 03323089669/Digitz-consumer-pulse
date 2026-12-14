import { aiConfigured, CLASSIFY_MODEL, describeError, groq, INSIGHTS_MODEL } from "@/lib/ai/groq";
import { query } from "@/lib/db";
import { json } from "@/lib/http";

export const dynamic = "force-dynamic";

type AiStatus = { configured: boolean; ok: boolean; model: string; error?: string; checkedAt: string };
let aiCache: { at: number; status: AiStatus } | null = null;
const AI_CACHE_MS = 5 * 60_000;

/**
 * Health check: database + Groq API key.
 * The key is verified with a free model lookup (no tokens spent) and cached for 5 minutes.
 * The key itself is never returned.
 */
async function checkAi(): Promise<AiStatus> {
  const model = CLASSIFY_MODEL();
  const checkedAt = new Date().toISOString();
  if (!aiConfigured()) {
    return {
      configured: false,
      ok: false,
      model,
      checkedAt,
      error: "GROQ_API_KEY is not set. Add it to .env.local in the project folder and restart the server.",
    };
  }
  if (aiCache && Date.now() - aiCache.at < AI_CACHE_MS) return aiCache.status;
  let status: AiStatus;
  try {
    // models.retrieve() URL-encodes the "/" in ids like "openai/gpt-oss-20b" and Groq answers 404, so check the list instead.
    const ids = new Set((await groq().models.list()).data.map((m) => m.id));
    const missing = [model, INSIGHTS_MODEL()].filter((m) => !ids.has(m));
    status = missing.length
      ? { configured: true, ok: false, model, checkedAt, error: `Groq model not available to this key: ${missing.join(", ")}` }
      : { configured: true, ok: true, model, checkedAt };
  } catch (err) {
    status = { configured: true, ok: false, model, checkedAt, error: describeError(err) };
  }
  aiCache = { at: Date.now(), status };
  return status;
}

export async function GET() {
  let db: { ok: boolean; error?: string };
  try {
    await query("SELECT 1");
    db = { ok: true };
  } catch (err) {
    db = { ok: false, error: err instanceof Error ? err.message : String(err) };
  }
  const ai = await checkAi();
  const ok = db.ok && ai.ok;
  return json({ ok, status: ok ? "ok" : "degraded", db, ai }, db.ok ? 200 : 503);
}
