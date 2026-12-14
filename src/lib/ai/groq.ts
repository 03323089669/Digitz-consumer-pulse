import Groq from "groq-sdk";
import type { ChatCompletionCreateParamsNonStreaming } from "groq-sdk/resources/chat/completions";
import type { z } from "zod";

/**
 * Groq client and a JSON helper shared by classification and insights.
 * Server-side only: GROQ_API_KEY is read from the environment and never sent to the browser.
 */

let client: Groq | null = null;

export function aiConfigured(): boolean {
  return !!process.env.GROQ_API_KEY;
}

export function groq(): Groq {
  // maxRetries 0: retries (with retry-after on 429) are handled below so they stay bounded and visible.
  if (!client) client = new Groq({ apiKey: process.env.GROQ_API_KEY, maxRetries: 0, timeout: 120_000 });
  return client;
}

// Production models per https://console.groq.com/docs/models (checked 2026-12-07).
export const CLASSIFY_MODEL = () => process.env.GROQ_CLASSIFY_MODEL || "openai/gpt-oss-20b";
export const INSIGHTS_MODEL = () => process.env.GROQ_INSIGHTS_MODEL || "openai/gpt-oss-120b";

const intEnv = (name: string, def: number, min: number, max: number) => {
  const n = Number(process.env[name]);
  return Number.isFinite(n) && n >= min ? Math.min(Math.floor(n), max) : def;
};
/** Comments per classification call (smaller suits the free tier's tokens-per-minute limit). */
export const CLASSIFY_BATCH_SIZE = () => intEnv("GROQ_CLASSIFY_BATCH_SIZE", 20, 1, 100);
/** How many times to wait and retry after HTTP 429. */
const MAX_RATE_RETRIES = () => intEnv("GROQ_MAX_RATE_LIMIT_RETRIES", 3, 0, 10);
const MAX_WAIT_MS = 60_000;

export class RateLimitedError extends Error {}
export class BadJsonError extends Error {}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Seconds to wait from a 429: retry-after header, else the token-reset header ("7.66s", "1m2s"), else 5s. */
function retryDelayMs(err: InstanceType<typeof Groq.APIError>): number {
  const h = err.headers;
  const ra = Number(h?.get("retry-after"));
  if (Number.isFinite(ra) && ra > 0) return ra * 1000;
  const reset = h?.get("x-ratelimit-reset-tokens") ?? h?.get("x-ratelimit-reset-requests");
  const m = reset?.match(/^(?:(\d+)h)?(?:(\d+)m(?!s))?(?:([\d.]+)s)?(?:([\d.]+)ms)?$/);
  if (m) {
    const ms = ((+m[1] || 0) * 3600 + (+m[2] || 0) * 60 + (+m[3] || 0)) * 1000 + (+m[4] || 0);
    if (ms > 0) return ms;
  }
  return 5000;
}

/** One chat call; waits on 429 (bounded) and retries transient 5xx/network errors twice. */
async function complete(params: ChatCompletionCreateParamsNonStreaming) {
  let rateRetries = 0;
  let transient = 0;
  for (;;) {
    try {
      return await groq().chat.completions.create(params);
    } catch (err) {
      if (err instanceof Groq.RateLimitError) {
        if (rateRetries >= MAX_RATE_RETRIES()) throw new RateLimitedError("Groq rate limit reached; try again in a minute");
        rateRetries++;
        await sleep(Math.min(retryDelayMs(err), MAX_WAIT_MS));
        continue;
      }
      const retryable =
        err instanceof Groq.APIConnectionError || (err instanceof Groq.APIError && (err.status ?? 0) >= 500);
      if (retryable && transient < 2) {
        transient++;
        await sleep(1500 * transient);
        continue;
      }
      throw err;
    }
  }
}

/**
 * Ask for JSON (JSON mode), parse it and validate it with zod.
 * A bad or cut-off answer is retried once; a second failure throws BadJsonError.
 */
export async function chatJson<T>(opts: {
  model: string;
  system: string;
  user: string;
  schema: z.ZodType<T>;
  maxTokens: number;
  reasoning?: "low" | "medium" | "high";
}): Promise<T> {
  let lastProblem = "";
  for (let attempt = 0; attempt < 2; attempt++) {
    const res = await complete({
      model: opts.model,
      messages: [
        { role: "system", content: opts.system },
        { role: "user", content: opts.user },
      ],
      response_format: { type: "json_object" },
      max_completion_tokens: opts.maxTokens,
      temperature: 0.2,
      ...(opts.model.startsWith("openai/gpt-oss") ? { reasoning_effort: opts.reasoning ?? "low" } : {}),
    });
    const choice = res.choices[0];
    if (choice?.finish_reason === "length") {
      lastProblem = "answer was cut off";
      continue;
    }
    try {
      const parsed = opts.schema.safeParse(JSON.parse(choice?.message?.content ?? ""));
      if (parsed.success) return parsed.data;
      lastProblem = `${parsed.error.issues[0]?.path.join(".")}: ${parsed.error.issues[0]?.message}`;
    } catch {
      lastProblem = "answer was not valid JSON";
    }
  }
  throw new BadJsonError(`Groq returned invalid JSON twice (${lastProblem})`);
}

export function describeError(err: unknown): string {
  if (err instanceof RateLimitedError || err instanceof BadJsonError) return err.message;
  if (err instanceof Groq.AuthenticationError) return "Groq API key is invalid";
  if (err instanceof Groq.PermissionDeniedError) return "Groq API key has no access to this model";
  if (err instanceof Groq.NotFoundError) return "Groq model not found; check GROQ_CLASSIFY_MODEL / GROQ_INSIGHTS_MODEL";
  if (err instanceof Groq.BadRequestError) return `Groq rejected the request: ${err.message}`;
  if (err instanceof Groq.APIError) return `Groq API error ${err.status ?? ""}: ${err.message}`;
  return err instanceof Error ? err.message : String(err);
}
