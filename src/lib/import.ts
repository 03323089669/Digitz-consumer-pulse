import crypto from "node:crypto";
import type { RawComment } from "./adapters/types";

/**
 * Turn user-supplied comments into RawComment rows.
 * Accepts either CSV (with a text/comment column) or plain text copied from
 * Instagram / YouTube / anywhere (one comment per line). Instagram's web UI
 * noise (usernames, "2h", "12 likes", "Reply", "See translation") is removed.
 */

export const MAX_IMPORT = 5000;

const NOISE = [
  /^reply$/i, /^replies$/i, /^see translation$/i, /^view (all )?\d* ?(more )?replies.*$/i, /^—+\s*view replies.*$/i,
  /^hide replies$/i, /^verified$/i, /^edited$/i, /^author$/i, /^pinned$/i, /^liked by .*$/i, /^•$/, /^·$/,
  /^load more comments$/i, /^add a comment.*$/i, /^report$/i, /^translate$/i, /^more$/i, /^follow(ing)?$/i,
];
const TIME_LINE = /^(\d+\s?(s|m|h|d|w|y|min|mins|hr|hrs|hour|hours|day|days|week|weeks|wk|wks|month|months|year|years))( ago)?$/i;
const LIKES_LINE = /^([\d,.]+\s?[kKmM]?)\s+likes?$/i;
const USERNAME = /^@?[A-Za-z0-9._]{3,30}$/;

function parseCount(s: string): number {
  const m = s.replace(/,/g, "").match(/^([\d.]+)\s?([kKmM])?$/);
  if (!m) return 0;
  const n = Number(m[1]);
  return Math.round(m[2]?.toLowerCase() === "k" ? n * 1000 : m[2]?.toLowerCase() === "m" ? n * 1_000_000 : n);
}

function relativeToDate(s: string, now: number): Date | null {
  const m = s.match(/^(\d+)\s?([a-z]+)/i);
  if (!m) return null;
  const n = Number(m[1]);
  const u = m[2].toLowerCase();
  const mult = u.startsWith("s") ? 1 : u.startsWith("mo") ? 30 * 86400 : u.startsWith("m") ? 60 : u.startsWith("h") ? 3600 : u.startsWith("d") ? 86400 : u.startsWith("w") ? 7 * 86400 : u.startsWith("y") ? 365 * 86400 : 0;
  return mult ? new Date(now - n * mult * 1000) : null;
}

function id(text: string, author: string) {
  return "imp_" + crypto.createHash("sha1").update(`${author.toLowerCase()}|${text.trim().toLowerCase()}`).digest("hex").slice(0, 20);
}

/** Minimal RFC-4180 CSV parser (quotes, escaped quotes, newlines inside quotes). */
export function parseCsv(input: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let q = false;
  const s = input.replace(/^﻿/, "");
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (q) {
      if (ch === '"' && s[i + 1] === '"') { cell += '"'; i++; }
      else if (ch === '"') q = false;
      else cell += ch;
    } else if (ch === '"') q = true;
    else if (ch === ",") { row.push(cell); cell = ""; }
    else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && s[i + 1] === "\n") i++;
      row.push(cell); rows.push(row); row = []; cell = "";
    } else cell += ch;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows.filter((r) => r.some((c) => c.trim()));
}

const TEXT_COLS = ["text", "comment", "comment_text", "message", "body", "content"];
const LIKE_COLS = ["likes", "like_count", "likecount", "likes_count"];
const DATE_COLS = ["published_at", "date", "timestamp", "time", "created_at", "posted_at"];
const AUTHOR_COLS = ["author", "username", "user", "owner", "name", "author_name"];

export function looksLikeCsv(input: string): boolean {
  const first = input.replace(/^﻿/, "").split(/\r?\n/, 1)[0].toLowerCase();
  return first.includes(",") && TEXT_COLS.some((c) => first.split(",").map((x) => x.trim().replace(/"/g, "")).includes(c));
}

export interface ParseResult {
  comments: RawComment[];
  format: "csv" | "text" | "json";
  skippedNoise: number;
}

/** JSON: an array of strings/objects, or {comments|data|items: [...]} (e.g. a Graph API export). */
function parseJson(input: string, now: number): ParseResult | null {
  const t = input.replace(/^﻿/, "").trim();
  if (!t.startsWith("[") && !t.startsWith("{")) return null;
  let data: unknown;
  try {
    data = JSON.parse(t);
  } catch {
    return null;
  }
  const obj = data as Record<string, unknown>;
  const list = Array.isArray(data) ? data : [obj.comments, obj.data, obj.items].find(Array.isArray);
  if (!Array.isArray(list)) return null;
  const pick = (o: Record<string, unknown>, keys: string[]) => {
    for (const k of Object.keys(o)) if (keys.includes(k.toLowerCase()) && o[k] != null && o[k] !== "") return o[k];
    return undefined;
  };
  const comments: RawComment[] = [];
  list.forEach((item, i) => {
    const o: Record<string, unknown> = typeof item === "string" ? { text: item } : item && typeof item === "object" ? (item as Record<string, unknown>) : {};
    const text = String(pick(o, TEXT_COLS) ?? "").trim();
    if (!text) return;
    let author = pick(o, AUTHOR_COLS) ?? (o.from as Record<string, unknown> | undefined)?.username ?? "";
    if (typeof author === "object") author = (author as Record<string, unknown>).username ?? (author as Record<string, unknown>).name ?? "";
    const rawDate = pick(o, DATE_COLS);
    const d = rawDate != null ? new Date(typeof rawDate === "number" && rawDate < 1e12 ? rawDate * 1000 : (rawDate as string)) : null;
    const likes = pick(o, LIKE_COLS);
    comments.push({
      platformCommentId: id(text, String(author)),
      text: text.slice(0, 5000),
      authorName: String(author) || "imported",
      likes: typeof likes === "number" ? likes : parseCount(String(likes ?? "0")),
      publishedAt: (d && !isNaN(d.getTime()) ? d : new Date(now - i * 1000)).toISOString(),
    });
  });
  return { comments: dedupe(comments).slice(0, MAX_IMPORT), format: "json", skippedNoise: 0 };
}

export function parseComments(input: string, now = Date.now()): ParseResult {
  const asJson = parseJson(input, now);
  if (asJson) return asJson;
  if (looksLikeCsv(input)) {
    const rows = parseCsv(input);
    const header = rows[0].map((h) => h.trim().toLowerCase());
    const col = (names: string[]) => header.findIndex((h) => names.includes(h));
    const ti = col(TEXT_COLS), li = col(LIKE_COLS), di = col(DATE_COLS), ai = col(AUTHOR_COLS);
    const comments: RawComment[] = [];
    rows.slice(1).forEach((r, i) => {
      const text = (r[ti] ?? "").trim();
      if (!text) return;
      const author = ai >= 0 ? (r[ai] ?? "").trim() : "";
      const d = di >= 0 && r[di] ? new Date(r[di]) : null;
      comments.push({
        platformCommentId: id(text, author),
        text: text.slice(0, 5000),
        authorName: author || "imported",
        likes: li >= 0 ? parseCount(r[li] ?? "0") : 0,
        publishedAt: (d && !isNaN(d.getTime()) ? d : new Date(now - i * 1000)).toISOString(),
      });
    });
    return { comments: dedupe(comments).slice(0, MAX_IMPORT), format: "csv", skippedNoise: 0 };
  }

  // Plain text: one comment per line, Instagram UI noise removed.
  const lines = input.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  type Draft = { text: string; author: string; likes: number; at: Date | null };
  const out: Draft[] = [];
  let skippedNoise = 0;
  for (const line of lines) {
    if (NOISE.some((r) => r.test(line))) { skippedNoise++; continue; }
    const likes = line.match(LIKES_LINE);
    if (likes) {
      if (out.length) out[out.length - 1].likes = parseCount(likes[1]);
      skippedNoise++;
      continue;
    }
    if (TIME_LINE.test(line)) {
      // Instagram copy pattern: "username" then "2h" then the comment.
      // The line before a time stamp was a username, not a comment.
      const prev = out[out.length - 1];
      const at = relativeToDate(line, now);
      if (prev && USERNAME.test(prev.text) && !prev.at) {
        out.pop();
        out.push({ text: "", author: prev.text.replace(/^@/, ""), likes: 0, at });
      }
      skippedNoise++;
      continue;
    }
    const last = out[out.length - 1];
    if (last && last.text === "") {
      last.text = line; // comment body following "username / 2h"
    } else {
      out.push({ text: line, author: "", likes: 0, at: null });
    }
  }
  const comments = out
    .filter((d) => d.text)
    .map((d, i) => ({
      platformCommentId: id(d.text, d.author),
      text: d.text.slice(0, 5000),
      authorName: d.author || "imported",
      likes: d.likes,
      publishedAt: (d.at ?? new Date(now - i * 1000)).toISOString(),
    }));
  return { comments: dedupe(comments).slice(0, MAX_IMPORT), format: "text", skippedNoise };
}

function dedupe(c: RawComment[]): RawComment[] {
  const seen = new Set<string>();
  return c.filter((x) => (seen.has(x.platformCommentId) ? false : (seen.add(x.platformCommentId), true)));
}
