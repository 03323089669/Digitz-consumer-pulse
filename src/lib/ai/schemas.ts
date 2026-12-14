import { z } from "zod";
import { EMOTIONS, LANGUAGES, SENTIMENTS, TEAMS } from "../types";

/** Validated shape of one classified comment (matches the prompt contract). */
// Small slips by the model (a language outside the list, a 7th theme, an unknown emotion)
// are repaired here instead of failing the whole batch.
const str = (v: unknown) => (typeof v === "string" ? v : "");
export const ClassificationSchema = z.object({
  id: z.coerce.string(),
  sentiment: z.enum(SENTIMENTS),
  intensity: z.preprocess((v) => Math.min(5, Math.max(1, Math.round(Number(v) || 3))), z.number().int().min(1).max(5)),
  // Comments in other languages (Spanish, Hindi script, etc.) are grouped under "english".
  language: z.enum(LANGUAGES).catch("english"),
  themes: z.preprocess(
    (v) => (Array.isArray(v) ? v.map((t) => str(t).trim().slice(0, 40)).filter(Boolean).slice(0, 6) : []),
    z.array(z.string().min(1).max(40)).max(6),
  ),
  emotion: z.preprocess(
    (v) => (Array.isArray(v) ? v.filter((e) => (EMOTIONS as readonly unknown[]).includes(e)).slice(0, 4) : []),
    z.array(z.enum(EMOTIONS)).max(4),
  ),
  is_scam_or_fraud_claim: z.boolean().catch(false),
  is_boycott_call: z.boolean().catch(false),
  mentioned_timestamp_seconds: z.preprocess(
    (v) => (typeof v === "number" && Number.isFinite(v) && v >= 0 ? Math.round(v) : null),
    z.number().int().min(0).nullable(),
  ),
  summary_en: z.preprocess((v) => str(v).slice(0, 400), z.string().max(400)),
});
export type Classification = z.infer<typeof ClassificationSchema>;

// Accept a bare array too (some answers skip the {"results": ...} wrapper).
export const ClassificationBatchSchema = z.preprocess(
  (v) => (Array.isArray(v) ? { results: v } : v),
  z.object({ results: z.array(ClassificationSchema) }),
);

export const InsightsSchema = z.object({
  alert_summary: z.string().min(1).max(400),
  actions: z
    .array(
      z.object({
        team: z.enum(TEAMS),
        title: z.string().min(1).max(120),
        explanation: z.string().min(1).max(500),
        priority: z.enum(["high", "medium", "low"]),
      }),
    )
    .min(1)
    .max(8),
  replies: z.array(
    z.object({
      comment_id: z.string(),
      reply: z.string().min(1).max(600),
      language: z.enum(LANGUAGES).catch("english"),
    }),
  ),
});

