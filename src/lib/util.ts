import crypto from "node:crypto";

/** Hash an author name/handle so plain-text identities are never stored. */
export function hashAuthor(name: string): string {
  const salt = process.env.AUTHOR_HASH_SALT || "consumer-pulse";
  return crypto.createHash("sha256").update(`${salt}:${name}`).digest("hex").slice(0, 16);
}

export function newId(prefix = ""): string {
  return prefix + crypto.randomBytes(8).toString("hex");
}

const URDU_DIGITS: Record<string, string> = {
  "۰": "0", "۱": "1", "۲": "2", "۳": "3", "۴": "4", "۵": "5", "۶": "6", "۷": "7", "۸": "8", "۹": "9",
  "٠": "0", "١": "1", "٢": "2", "٣": "3", "٤": "4", "٥": "5", "٦": "6", "٧": "7", "٨": "8", "٩": "9",
};

/**
 * Find a video timestamp mentioned in a comment and return it in seconds.
 * Handles "1:23", "01:02:03", Urdu/Arabic digits, and "1 min 23 sec" / "1m23s".
 * Used to validate (and fill in) the AI's mentioned_timestamp_seconds.
 */
export function extractTimestampSeconds(text: string, maxSeconds?: number | null): number | null {
  const t = text.replace(/[۰-۹٠-٩]/g, (d) => URDU_DIGITS[d] ?? d);

  const clock = t.match(/(?<![\d:])(\d{1,2}):([0-5]\d)(?::([0-5]\d))?(?![\d:])/);
  let secs: number | null = null;
  if (clock) {
    secs = clock[3] !== undefined
      ? Number(clock[1]) * 3600 + Number(clock[2]) * 60 + Number(clock[3])
      : Number(clock[1]) * 60 + Number(clock[2]);
  } else {
    const verbal = t.match(/(\d{1,3})\s*(?:m|min|mins|minute|minutes|minat|mint)\b\s*(?:(\d{1,2})\s*(?:s|sec|secs|second|seconds|second)\b)?/i);
    if (verbal) secs = Number(verbal[1]) * 60 + (verbal[2] ? Number(verbal[2]) : 0);
    else {
      const onlySec = t.match(/\b(\d{1,3})\s*(?:s|sec|secs|seconds)\b/i);
      if (onlySec) secs = Number(onlySec[1]);
    }
  }
  if (secs === null) return null;
  if (maxSeconds && secs > maxSeconds) return null;
  return secs;
}

export function formatSeconds(s: number): string {
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = Math.floor(s % 60);
  const mm = h ? String(m).padStart(2, "0") : String(m);
  return (h ? `${h}:` : "") + `${mm}:${String(sec).padStart(2, "0")}`;
}

/** ISO 8601 duration (PT1H2M3S) to seconds. */
export function isoDurationToSeconds(iso: string | undefined | null): number | null {
  if (!iso) return null;
  const m = iso.match(/P(?:(\d+)D)?T?(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?/);
  if (!m) return null;
  return (Number(m[1] || 0) * 86400) + Number(m[2] || 0) * 3600 + Number(m[3] || 0) * 60 + Number(m[4] || 0);
}

export function hourKey(d: Date): string {
  const x = new Date(d);
  x.setUTCMinutes(0, 0, 0);
  return x.toISOString();
}

export function toIso(v: unknown): string {
  if (v instanceof Date) return v.toISOString();
  return String(v);
}

export function sleep(ms: number) {
  return new Promise((r) => setTimeout(r, ms));
}

export function normalizePhone(p: string): string {
  return p.replace(/[^\d]/g, "").replace(/^0(?=3\d{9}$)/, "92");
}
