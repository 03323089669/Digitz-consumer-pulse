import assert from "node:assert/strict";
import { test } from "node:test";
import { youtubeAdapter } from "../src/lib/adapters/youtube";
import { instagramAdapter } from "../src/lib/adapters/instagram";
import { detectLanguage, heuristicClassify } from "../src/lib/ai/heuristic";
import { ClassificationBatchSchema } from "../src/lib/ai/schemas";
import { formatAlertMessage } from "../src/lib/alerts";
import { extractTimestampSeconds, isoDurationToSeconds, normalizePhone } from "../src/lib/util";

test("timestamps: acceptance example 1:23 → 83s", () => {
  assert.equal(extractTimestampSeconds("1:23 pe awaaz kharab hai"), 83);
});

test("timestamps: other formats", () => {
  assert.equal(extractTimestampSeconds("01:02:03 wala scene"), 3723);
  assert.equal(extractTimestampSeconds("۱:۲۳ پر آواز خراب ہے"), 83);
  assert.equal(extractTimestampSeconds("2 min 5 sec pe dekho"), 125);
  assert.equal(extractTimestampSeconds("no time here, price 1500"), null);
  assert.equal(extractTimestampSeconds("score 10:30 at night", 120), null, "beyond video length is ignored");
});

test("URL parsing", () => {
  assert.equal(youtubeAdapter.parseUrl("https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=10"), "dQw4w9WgXcQ");
  assert.equal(youtubeAdapter.parseUrl("https://youtu.be/dQw4w9WgXcQ"), "dQw4w9WgXcQ");
  assert.equal(youtubeAdapter.parseUrl("https://youtube.com/shorts/dQw4w9WgXcQ"), "dQw4w9WgXcQ");
  assert.equal(instagramAdapter.parseUrl("https://www.instagram.com/reel/C1a2B3c4D5e/"), "C1a2B3c4D5e");
  assert.equal(youtubeAdapter.parseUrl("https://example.com/video"), null);
});

test("heuristic classifier: sarcasm, language, themes", () => {
  const c = heuristicClassify("x", "Wah kya service hai, 3 ghantay intezar", 100);
  assert.equal(c.sentiment, "negative");
  assert.equal(c.language, "roman_urdu");
  assert.ok(c.themes.includes("Service"));
  assert.equal(detectLanguage("ذائقہ بہت زبردست ہے"), "urdu");
  assert.equal(detectLanguage("The quality is very good"), "english");
  const t = heuristicClassify("y", "1:23 pe awaaz kharab hai", 145);
  assert.equal(t.mentioned_timestamp_seconds, 83);
});

test("classification JSON validation rejects bad shapes", () => {
  const ok = ClassificationBatchSchema.safeParse({
    results: [{
      id: "a", sentiment: "negative", intensity: 3, language: "roman_urdu", themes: ["Sound"], emotion: ["anger"],
      is_scam_or_fraud_claim: false, is_boycott_call: false, mentioned_timestamp_seconds: 83, summary_en: "Audio bad at 1:23",
    }],
  });
  assert.ok(ok.success);
  const bad = ClassificationBatchSchema.safeParse({ results: [{ id: "a", sentiment: "angry" }] });
  assert.ok(!bad.success);
});

test("alert message format", () => {
  assert.equal(
    formatAlertMessage({ brand: "Zaiqa", metric: "negative mentions", pct: 140, hours: 2, title: "Launch TVC", theme: "Price", link: "https://x/v/1" }),
    "Zaiqa alert: negative mentions up 140% in last 2 hours. Video: Launch TVC. Top theme: Price. Open dashboard: https://x/v/1",
  );
});

test("misc helpers", () => {
  assert.equal(isoDurationToSeconds("PT2M25S"), 145);
  assert.equal(normalizePhone("0300 1234567"), "923001234567");
  assert.equal(normalizePhone("+92 300 1234567"), "923001234567");
});

import { parseComments } from "../src/lib/import";

test("import: Instagram copy-paste is cleaned", () => {
  const paste = [
    "ali.khan_92", "2h", "1:23 pe awaaz kharab hai", "12 likes", "Reply", "See translation",
    "sana.official", "Verified", "1d", "Price bohat zyada hai yaar", "1,204 likes", "Reply",
    "— View replies (3)",
  ].join("\n");
  const r = parseComments(paste, Date.parse("2026-12-04T12:00:00Z"));
  assert.equal(r.format, "text");
  assert.deepEqual(r.comments.map((c) => c.text), ["1:23 pe awaaz kharab hai", "Price bohat zyada hai yaar"]);
  assert.equal(r.comments[0].likes, 12);
  assert.equal(r.comments[1].likes, 1204);
  assert.equal(r.comments[0].authorName, "ali.khan_92");
  assert.equal(r.comments[0].publishedAt, "2026-12-04T10:00:00.000Z");
});

test("import: plain lines and CSV", () => {
  const plain = parseComments("Zabardast ad!\nذائقہ بہت زبردست ہے\nZabardast ad!");
  assert.equal(plain.comments.length, 2, "duplicates removed");
  const csv = parseComments('comment,likes,date,username\n"Mehnga hai, lekin acha",5,2026-12-01,ali\nGood,0,,');
  assert.equal(csv.format, "csv");
  assert.equal(csv.comments[0].text, "Mehnga hai, lekin acha");
  assert.equal(csv.comments[0].likes, 5);
  assert.equal(csv.comments.length, 2);
});

test("import: JSON arrays and Graph-style exports", () => {
  const arr = parseComments('["1:23 pe awaaz kharab hai", "", "Zabardast!", "Zabardast!"]');
  assert.equal(arr.format, "json");
  assert.deepEqual(arr.comments.map((c) => c.text), ["1:23 pe awaaz kharab hai", "Zabardast!"]);
  const graph = parseComments(JSON.stringify({ data: [{ text: "Price zyada hai", like_count: 7, timestamp: "2026-12-01T10:00:00Z", from: { username: "ali" } }] }));
  assert.equal(graph.comments[0].likes, 7);
  assert.equal(graph.comments[0].authorName, "ali");
  assert.equal(graph.comments[0].publishedAt, "2026-12-01T10:00:00.000Z");
});
