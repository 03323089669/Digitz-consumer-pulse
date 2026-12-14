import { query, queryOne } from "./db";

/** Small DB-backed cache so repeated dashboard loads don't burn API quota. */
export async function cached<T>(key: string, ttlSeconds: number, fn: () => Promise<T>): Promise<T> {
  const hit = await queryOne<{ value: T }>(
    "SELECT value FROM api_cache WHERE key = $1 AND expires_at > now()",
    [key],
  );
  if (hit) return hit.value;
  const value = await fn();
  await query(
    `INSERT INTO api_cache (key, value, expires_at) VALUES ($1, $2::jsonb, now() + ($3 || ' seconds')::interval)
     ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, expires_at = EXCLUDED.expires_at`,
    [key, JSON.stringify(value), String(ttlSeconds)],
  );
  return value;
}
