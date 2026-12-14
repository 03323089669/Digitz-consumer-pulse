# Pakistan Consumer Pulse – Video Tracker

Social listening and campaign intelligence for Pakistani brands (FMCG, auto, fintech, fashion).
Paste a YouTube or Instagram video link. The app embeds the video, tracks its comments over time,
analyzes every comment with AI through Groq (Urdu script, Roman Urdu, English and mixed), and shows the results
on one dashboard next to the video.

- **Video and analysis on one screen.** Sticky player on the left, insights on the right.
- **Moment Map.** A comment like *"1:23 pe awaaz kharab hai"* is placed at second 83. Click it to seek the video and filter the comment feed to that moment.
- **Every insight ends in an action** for PR, Creative, Sales/After-sales and Customer care, plus reply drafts for the most-liked negative comments. Replies are never posted automatically.
- **WhatsApp alerts** (WhatsApp Business Cloud API) plus email, triggered by spike detection.
- **Any Instagram reel:** paste the link, then paste or upload its comments to analyze them (see Known API limits).

---

## Quick start (no API keys needed)

```bash
npm install
npm run dev          # http://localhost:3000
```

Turn on **Demo mode** (top right). It loads three fictional brands with realistic data:

| Demo video | Story |
|---|---|
| Zaiqa Snacks – Masala Crunch launch | Food launch: mostly positive, price complaints, an audio problem at **1:23** |
| Rahbar Motors – Free Service Week | Car-service crisis: negative spike, scam/billing claims, boycott calls |
| PaySaath – Fraud Alert video | Fintech scam warning: trust/scam themes, "is this number official?" questions |

Demo data is labelled on every screen. Demo videos get a few new comments every minute, so the feed stays live.
Without `DATABASE_URL` the app uses **PGlite**, an embedded PostgreSQL stored in `./.data/pglite`, so it needs no setup.

## Production setup

```bash
cp .env.example .env.local     # fill in the keys below
npm run db:migrate             # optional: the app also applies db/schema.sql on first use
npm run seed                   # optional: demo data (npm run seed -- --reset to rebuild)
npm run build && npm start
```

### Environment variables / API keys

All keys are read on the server only. The browser only ever receives booleans that say whether each integration is on.

| Variable | Needed for | How to get it |
|---|---|---|
| `DATABASE_URL` | PostgreSQL (Supabase works) | Supabase → Project settings → Database → connection string. Leave empty to use embedded PGlite (local and demo only). |
| `GROQ_API_KEY` | AI classification, summary, actions, reply drafts | console.groq.com → API Keys. Without it, a keyword fallback labels comments and the UI says so. |
| `GROQ_CLASSIFY_MODEL` | Batch classification | Default `openai/gpt-oss-20b` (Groq production model, fast and cheap). |
| `GROQ_INSIGHTS_MODEL` | Summary, recommended actions, reply drafts | Default `openai/gpt-oss-120b`. Runs about once per 25 new comments, at most every 30 minutes per video. |
| `GROQ_CLASSIFY_BATCH_SIZE` | Comments per classification call | Default 20 (suits the free tier's tokens-per-minute limit). |
| `GROQ_MAX_RATE_LIMIT_RETRIES` | Retries after HTTP 429 | Default 3; each waits for Groq's `retry-after` (max 60 s). |
| `ENABLE_META` | Instagram/Facebook | `false` (default) hides Instagram in the app and skips it in the tracker. The code stays for later. |
| `ENABLE_WHATSAPP` | WhatsApp alerts | `false` (default) hides WhatsApp and never sends. Alerts always show in the app; email is sent only when `RESEND_API_KEY` is set. |
| `YOUTUBE_API_KEY` | YouTube tracking | Google Cloud Console → enable *YouTube Data API v3* → Credentials → API key. Restrict the key to that API. |
| `META_APP_ID`, `META_APP_SECRET`, `META_GRAPH_VERSION` | Instagram (client's own business account) | developers.facebook.com → create a *Business* app → add *Facebook Login for Business* and *Instagram Graph API*. Add `{APP_BASE_URL}/api/auth/instagram/callback` as a valid OAuth redirect URI. Permissions: `instagram_basic`, `instagram_manage_comments`, `pages_show_list`, `pages_read_engagement`, `business_management` (these need App Review for accounts outside your team). |
| `WHATSAPP_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID` | WhatsApp alerts | Meta app → add *WhatsApp* → use a permanent System User token and the sender's Phone number ID. |
| `WHATSAPP_TEMPLATE_NAME`, `WHATSAPP_TEMPLATE_LANG` | Alerts outside the 24-hour window | Create an approved *Utility* template whose body has 4 variables: `{{1}}` brand, `{{2}}` summary, `{{3}}` video title, `{{4}}` link. Without a template, alerts are sent as plain text, which only reaches recipients who messaged your number in the last 24 hours. |
| `RESEND_API_KEY`, `ALERT_EMAIL_FROM` | Email alerts (optional) | resend.com → API key and a verified sender domain. |
| `APP_BASE_URL` | Links in alerts, OAuth redirect | Your public URL, e.g. `https://pulse.yourbrand.pk` |
| `CRON_SECRET` | Protects `/api/cron/tick` | Any long random string. |
| `AUTHOR_HASH_SALT` | Hashing comment author names | Any long random string. Keep it stable. |
| `INPROCESS_CRON` | Built-in scheduler | `true` on a long-running server; `false` on serverless platforms. |
| `APP_BASIC_AUTH` | Optional password for the whole app | `user:password`. Use proper auth (e.g. Supabase Auth) for multi-user deployments. |

Without WhatsApp or email keys, alerts are still recorded and shown as "simulated" in the UI, so the alert flow can be tested end to end.

### Scheduling (every 10 minutes)

Each video stores `next_run_at`. Any of these runs the tracker:

1. **Built in:** with `INPROCESS_CRON=true`, the Next.js server checks every minute (see `src/instrumentation.ts`).
2. **Vercel Cron:** `vercel.json` calls `/api/cron/tick` every 10 minutes. Set `CRON_SECRET` and Vercel sends it automatically.
3. **Any external cron** (Supabase `pg_cron` + `pg_net`, GitHub Actions, cron-job.org):
   `curl -H "Authorization: Bearer $CRON_SECRET" https://your-app/api/cron/tick`
4. **Worker process:** `npm run worker`.

Each cycle per video:
1. Fetch new comments since the cursor and upsert them. Duplicates are skipped and like counts are refreshed.
2. Classify pending comments in batches of 50.
3. Recompute `metrics_hourly`.
4. Run spike detection and send alerts.
5. Refresh the AI summary when enough new data has arrived.

Videos are claimed atomically, so several workers can run at once safely.

---

## Health check

`GET /api/health` returns `{ ok, status, db, ai }`. `ai.ok` is true only when `GROQ_API_KEY` is set **and** Groq accepts it
(checked with a free model lookup, cached 5 minutes; the key is never returned). Keys in `.env.local` are read when the server starts,
so restart after adding or changing one. Comments labelled by the keyword fallback can then be upgraded with **Re-analyze with AI** on the dashboard.

## How it works

```
src/
  lib/adapters/        Source adapters: parseUrl, fetchVideoMeta, fetchComments
    youtube.ts         YouTube Data API v3 (videos.list, commentThreads.list, pagination, retries)
    instagram.ts       Instagram Graph API, client's connected accounts only
    index.ts           Registry: add TikTok / Facebook / Google reviews here
  lib/ai/
    groq.ts            Groq client: JSON mode, zod validation, one retry on bad JSON, 429 retry-after handling
    classify.ts        AI batch classification (zod-validated)
    insights.ts        AI summary, actions and reply drafts (+ rule-based fallback)
    heuristic.ts       Keyword fallback when no API key or a call fails
  lib/tracker.ts       The 10-minute cycle, spike detection → alerts, insight refresh
  lib/metrics.ts       Aggregations, spike maths (last N hours vs trailing 7-day average)
  lib/alerts.ts        WhatsApp Cloud API + email (Resend), cooldowns, spec message format
  lib/demo*.ts         Demo brands, live demo ticks, "Simulate spike"
  app/api/...          Route handlers (videos, export, corrections, settings, cron, Instagram OAuth)
  components/dashboard Video player (IFrame API), Moment Map, charts, feed, actions, replies
db/schema.sql          PostgreSQL schema (tracked_videos, comments, comment_analysis,
                       metrics_hourly, alerts + corrections, insights, settings, accounts, cache)
```

**AI classification.** The prompt from the brief is used word for word. For this app it adds three things:
- Output is wrapped in `{"results": [...]}` so the API's structured outputs can enforce the schema.
- Standard theme names are listed.
- The 20 most recent human corrections are included as examples.

Every response is validated with zod before anything is saved. Comments the model skipped fall back to the heuristic, so nothing is lost. An explicit clock time in the comment text (e.g. "1:23") overrides the model's timestamp. Timestamps longer than the video are dropped.

**Corrections.** Use "Correct" on any comment in the feed. The new label is applied right away (the chip shows "corrected"), saved in `comment_corrections`, and fed back into later classification prompts.

**Privacy.** Author names and channel IDs are stored only as salted SHA-256 hashes. The CSV export contains only those hashes.

**Spike detection.** The last `window_hours` (default 2) are compared with the trailing 7-day average for windows of the same length. An alert fires in these cases:
- Comments exceed `volume_multiplier` × normal (default 3×).
- Negative share is above the threshold (default 40%).
- Negative comments exceed the multiplier × normal.
- 5 or more scam claims or boycott calls appear in the window.

All rules need at least `min_comments_for_alert` comments, and the same alert type can't repeat within `alert_cooldown_minutes`. All values are editable in Settings. The alert text uses the spec format:
`<Brand> alert: negative mentions up X% in last 2 hours. Video: <title>. Top theme: <theme>. Open dashboard: <link>`

**Exports.** *CSV* downloads every analyzed comment (UTF-8 with BOM so Excel shows Urdu correctly; protected against formula injection). *PDF report* opens a print-optimised page; use "Save as PDF".

## Acceptance test walkthrough

1. Set `YOUTUBE_API_KEY` (and `GROQ_API_KEY`). Paste a public YouTube link and press **Start tracking**. The video embeds, and the first fetch runs immediately after the request, so comments appear within a minute. The dashboard polls every 15 seconds.
2. Every comment shows a sentiment chip (with a text label), theme chips and its language.
3. For a comment like "1:23 pe awaaz kharab hai", the Moment Map shows a bar at 1:23 (83 seconds). Clicking it seeks the player and filters the feed. The `▶ 1:23` chip on the comment also seeks. The demo video *Zaiqa Snacks* already includes this case.
4. Add your number under **Settings → Recipients** (or on the video). Then press **⚡ Simulate spike** on a dashboard. It inserts a burst of negative comments tagged "Simulated", runs spike detection, turns the banner red and sends the WhatsApp alert. Use **Clear simulation** afterwards. **Settings → Send a test alert** also checks delivery.
5. The layout is responsive (the video stacks on top on mobile). Toggle dark mode with the moon icon; it follows the OS setting by default.

```bash
npm test          # unit tests: timestamp parsing (1:23 → 83), URL parsing, fallback classifier, JSON validation, alert format
npm run typecheck
```

## Known API limits

**YouTube Data API v3**
- Default quota is 10,000 units/day per project. `videos.list` and `commentThreads.list` cost 1 unit each, and one call returns up to 100 comments.
- Tracking cost: one cycle is 1 unit for stats plus 1 unit per 100 new comments, capped at 5 pages per cycle (10 on the first fetch). One video every 10 minutes uses about 150–900 units/day. Roughly 10–40 videos fit in the default quota; you can request an increase from Google.
- When quota runs out the video shows "Quota reached" and resumes automatically after the reset at midnight Pacific time. Stats are cached for 5 minutes.
- Only top-level comments are tracked; replies need `comments.list` and more quota. Comments on videos with comments turned off, or on private or age-restricted videos, are unavailable.
- Comment `likeCount` is refreshed only for comments seen again in a fetch.
- Live-stream chat is a different API and is not covered.

**Instagram Graph API**
- **Any public reel link** can be tracked in *Import mode*:
  - The reel plays in the official embed.
  - If `META_APP_ID`/`SECRET` are set, the author and caption come from the official oEmbed endpoint.
  - If you have a connected account and the reel's owner is a public Business/Creator account, likes and comment counts come from Business Discovery.
  - Instagram's API does **not** give the comment text of other accounts' reels. Add those comments with **Add comments** on the dashboard: paste them copied from Instagram (usernames, "2h", "Reply" and like counts are cleaned automatically, and like counts are kept) or upload a CSV (`text`/`comment` column; optional `likes`, `date`, `author`). Up to 5,000 comments per import; re-importing doesn't create duplicates. Imported comments go through the same AI analysis, Moment Map, alerts and exports.
- **Automatic fetching** (every 10 minutes) works for reels from the client's own Instagram **Business/Creator** account, linked to a Facebook Page and connected via OAuth in Settings. There is no scraping.
- App Review is required for the permissions above before use outside your Meta app's roles.
- Rate limit: about 200 calls per user per hour (Business Use Case limits apply).
- `/comments` returns top-level comments; the order isn't guaranteed, so the tracker filters by timestamp. Video length and view counts are not available for every media type, so the Moment Map works but cannot seek: the official embed has no seek API.

**WhatsApp Business Cloud API**
- Business-initiated messages outside a 24-hour customer-service window must use an **approved template** (set `WHATSAPP_TEMPLATE_NAME`).
- New numbers start at a tier of 250 business-initiated conversations per 24 hours, which rises with quality rating.
- Template messages are billed per conversation/message by Meta.

**Groq API**
- Free/Developer base limits for `openai/gpt-oss-20b` and `-120b`: about 30 requests/minute, 8K tokens/minute, 1K requests/day (see console.groq.com/docs/rate-limits for your account).
- On HTTP 429 the app waits for `retry-after` and retries up to `GROQ_MAX_RATE_LIMIT_RETRIES` times. A batch that still fails, or returns invalid JSON twice, is marked failed: its comments get keyword labels, the error shows on the video, and **Re-analyze with AI** retries them later.
- Classification costs one call per `GROQ_CLASSIFY_BATCH_SIZE` comments (default 20).

**Embedded PGlite (no `DATABASE_URL`)**
- Single process only: stop `npm run dev` before running `npm run seed` or the worker.
- Not for production. Use PostgreSQL/Supabase.

## Extending to TikTok, Facebook and Google reviews

Implement `SourceAdapter` in `src/lib/adapters/<source>.ts` (`parseUrl`, `fetchVideoMeta`, `fetchComments`), register it in `src/lib/adapters/index.ts`, and add the platform to the `CHECK` constraint in `db/schema.sql`. The tracker, AI, alerts and dashboard need no other changes. The only per-platform UI is the embed in `VideoPlayer.tsx`.

## Safety and non-goals

- Official APIs and client-authorized accounts only. No scraping of private or login-only content.
- No auto-posting. Reply drafts are copy-to-clipboard only.
- The UI notes that AI classification can be wrong on sarcasm and slang, and every label can be corrected.
