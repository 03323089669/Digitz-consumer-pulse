import fs from "node:fs";
import path from "node:path";

/**
 * Database access. Uses PostgreSQL (node-postgres) when DATABASE_URL is set,
 * otherwise an embedded PGlite database in ./.data/pglite so the app and demo
 * mode run with zero setup. Both speak the same SQL.
 */

type Row = Record<string, unknown>;
interface Driver {
  query<T = Row>(sql: string, params?: unknown[]): Promise<T[]>;
  exec(sql: string): Promise<void>;
}

const g = globalThis as unknown as { __cpDb?: Promise<Driver> };

async function createDriver(): Promise<Driver> {
  const url = process.env.DATABASE_URL;
  if (url) {
    const { Pool, types } = await import("pg");
    // BIGINT -> number (counts never exceed 2^53 here)
    types.setTypeParser(20, (v: string) => Number(v));
    const pool = new Pool({
      connectionString: url,
      max: 5,
      ssl: /sslmode=require|supabase/.test(url) ? { rejectUnauthorized: false } : undefined,
    });
    return {
      async query<T>(sql: string, params: unknown[] = []) {
        const res = await pool.query(sql, params);
        return res.rows as T[];
      },
      async exec(sql: string) {
        await pool.query(sql);
      },
    };
  }

  const { PGlite } = await import("@electric-sql/pglite");
  const dir = path.join(process.cwd(), ".data", "pglite");
  fs.mkdirSync(dir, { recursive: true });
  const db = await PGlite.create(dir);
  return {
    async query<T>(sql: string, params: unknown[] = []) {
      const res = await db.query<T>(sql, params);
      return res.rows.map((r) => normalizeRow(r as Row)) as T[];
    },
    async exec(sql: string) {
      await db.exec(sql);
    },
  };
}

function normalizeRow(row: Row): Row {
  for (const k of Object.keys(row)) {
    if (typeof row[k] === "bigint") row[k] = Number(row[k]);
  }
  return row;
}

async function init(): Promise<Driver> {
  const driver = await createDriver();
  const schemaPath = path.join(process.cwd(), "db", "schema.sql");
  await driver.exec(fs.readFileSync(schemaPath, "utf8"));
  return driver;
}

export function getDb(): Promise<Driver> {
  if (!g.__cpDb) {
    g.__cpDb = init().catch((err) => {
      g.__cpDb = undefined;
      throw err;
    });
  }
  return g.__cpDb;
}

export async function query<T = Row>(sql: string, params: unknown[] = []): Promise<T[]> {
  const db = await getDb();
  return db.query<T>(sql, params);
}

export async function queryOne<T = Row>(sql: string, params: unknown[] = []): Promise<T | null> {
  const rows = await query<T>(sql, params);
  return rows[0] ?? null;
}

export function usingEmbeddedDb(): boolean {
  return !process.env.DATABASE_URL;
}
