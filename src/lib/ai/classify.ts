import { query } from "../db";
import { extractTimestampSeconds } from "../util";
import { aiConfigured, chatJson, CLASSIFY_BATCH_SIZE, CLASSIFY_MODEL, describeError, RateLimitedError } from "./groq";
import { heuristicClassify } from "./heuristic";
import { ClassificationBatchSchema, type Classification } from "./schemas";


const BASE_INSTRUCTION = `You analyze social media comments from Pakistan. Comments may be in Urdu script, Roman Urdu, English or a mix, with slang, sarcasm and emojis. For each comment return JSON only: {id, sentiment: positive|negative|neutral|mixed, intensity: 1-5, language: roman_urdu|urdu|english|mixed, themes: [string], emotion: [joy|anger|trust|fear|sadness|surprise|none], is_scam_or_fraud_claim: boolean, is_boycott_call: boolean, mentioned_timestamp_seconds: number|null, summary_en: short English translation}. Treat sarcasm correctly (e.g. 'wah kya service hai' after a complaint is negative). Do not invent facts. Wrap the list in an object: {"results": [...]}, in the same order as the input.

Output details for this application:
- Wrap the array as {"results": [...]}, one entry per input comment, same order, copying each id exactly.
- themes: use these exact names when they fit: "Price", "Quality", "Service", "Delivery", "Product/Taste/Design", "Trust/Scam". Add a short custom theme (1-3 words, Title Case, e.g. "Sound", "Brand Ambassador", "Availability") only when none of those fit. Use [] when the comment has no clear theme.
- mentioned_timestamp_seconds: only when the comment points at a moment in the video ("1:23 pe", "2:05 wala scene", "1 min 10 sec"). 1:23 = 83. Otherwise null.
- The brand and video title are context only; judge each comment on its own words.`;

const JSON_SHAPE = `

Respond with one JSON object and nothing else, exactly in this shape:
{"results":[{"id":"<copied id>","sentiment":"positive|negative|neutral|mixed","intensity":1,"language":"roman_urdu|urdu|english|mixed","themes":["Price"],"emotion":["anger"],"is_scam_or_fraud_claim":false,"is_boycott_call":false,"mentioned_timestamp_seconds":null,"summary_en":"short English translation"}]}
intensity is an integer 1-5. emotion values: joy, anger, trust, fear, sadness, surprise, none (at most 4). At most 6 themes, each under 40 characters.`;

/** Recent human corrections, fed back to the model as worked examples. */
async function correctionExamples(): Promise<string> {
  const rows = await query<{ comment_text: string; original_sentiment: string; corrected_sentiment: string }>(
    `SELECT DISTINCT ON (comment_text) comment_text, original_sentiment, corrected_sentiment
       FROM comment_corrections ORDER BY comment_text, created_at DESC LIMIT 20`,
  );
  if (!rows.length) return "";
  const lines = rows.map(
    (r) => `- "${r.comment_text.slice(0, 200)}" → ${r.corrected_sentiment} (was wrongly labelled ${r.original_sentiment})`,
  );
  return `\n\nAnalysts reviewed earlier output and corrected these labels. Learn from them:\n${lines.join("\n")}`;
}

interface Input {
  id: string;
  text: string;
}

interface Context {
  brand: string;
  title: string;
  durationSeconds: number | null;
}

export interface ClassifiedResult extends Classification {
  model: string;
}

/** Make the timestamp trustworthy: an explicit clock time in the text wins. */
function fixTimestamp(c: Classification, text: string, duration: number | null): Classification {
  const fromText = extractTimestampSeconds(text, duration);
  let ts = fromText ?? c.mentioned_timestamp_seconds;
  if (ts !== null && duration && ts > duration) ts = null;
  return { ...c, mentioned_timestamp_seconds: ts };
}

async function classifyBatchWithAI(batch: Input[], ctx: Context, examples: string): Promise<ClassifiedResult[]> {
  const model = CLASSIFY_MODEL();
  const data = await chatJson({
    model,
    system: BASE_INSTRUCTION + JSON_SHAPE + examples,
    user: `Context: brand "${ctx.brand || "unknown"}", video "${ctx.title}".
Comments (JSON):
${JSON.stringify(
      batch.map((b) => ({ id: b.id, text: b.text.slice(0, 1500) })),
    )}`,
    schema: ClassificationBatchSchema,
    maxTokens: 8000,
    reasoning: "low",
  });

  const byId = new Map(data.results.map((r) => [r.id, r]));
  return batch.map((b) => {
    const hit = byId.get(b.id);
    // Any comment the model skipped falls back to the heuristic rather than being lost.
    if (!hit) return { ...heuristicClassify(b.id, b.text, ctx.durationSeconds), model: "heuristic" };
    return { ...fixTimestamp(hit, b.text, ctx.durationSeconds), model };
  });
}

/**
 * Classify comments in batches (GROQ_CLASSIFY_BATCH_SIZE, default 20).
 * A batch that fails (bad JSON twice, rate limit after retries, API error) is
 * marked failed: its comments get keyword labels (model "heuristic", shown as
 * such and re-analyzable from the dashboard) and the error is reported.
 * Rate limit is different: the remaining comments are left unanalyzed (rateLimited=true)
 * so the next cycle sends them to the AI instead of giving them keyword labels.
 */
export async function classifyComments(
  inputs: Input[],
  ctx: Context,
): Promise<{ results: ClassifiedResult[]; errors: string[]; rateLimited: boolean }> {
  const results: ClassifiedResult[] = [];
  const errors: string[] = [];
  const useAI = aiConfigured();
  const examples = useAI ? await correctionExamples() : "";
  const size = CLASSIFY_BATCH_SIZE();

  for (let i = 0; i < inputs.length; i += size) {
    const batch = inputs.slice(i, i + size);
    if (useAI) {
      try {
        results.push(...(await classifyBatchWithAI(batch, ctx, examples)));
        continue;
      } catch (err) {
        errors.push(describeError(err));
        console.warn(`[classify] batch of ${batch.length} failed: ${describeError(err)}`);
        if (err instanceof RateLimitedError) return { results, errors, rateLimited: true };
      }
    }
    results.push(...batch.map((b) => ({ ...heuristicClassify(b.id, b.text, ctx.durationSeconds), model: "heuristic" })));
  }
  return { results, errors, rateLimited: false };
}
