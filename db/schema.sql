-- Pakistan Consumer Pulse – Video Tracker schema (PostgreSQL 14+ / Supabase / PGlite)
-- Idempotent: safe to run on every boot.

CREATE TABLE IF NOT EXISTS tracked_videos (
  id              TEXT PRIMARY KEY,
  platform        TEXT NOT NULL CHECK (platform IN ('youtube', 'instagram', 'tiktok', 'facebook', 'google_reviews')),
  url             TEXT NOT NULL,
  video_id        TEXT NOT NULL,
  title           TEXT NOT NULL DEFAULT '',
  channel         TEXT NOT NULL DEFAULT '',
  thumbnail_url   TEXT,
  duration_seconds INTEGER,
  brand           TEXT NOT NULL DEFAULT '',
  competitors     TEXT[] NOT NULL DEFAULT '{}',
  whatsapp_to     TEXT,
  started_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  ends_at         TIMESTAMPTZ NOT NULL,
  -- active | paused | quota_paused | error | ended | not_trackable
  status          TEXT NOT NULL DEFAULT 'active',
  status_message  TEXT,
  -- newest platform published_at seen; next fetch stops when it reaches it
  cursor          TEXT,
  view_count      BIGINT,
  like_count      BIGINT,
  comment_count   BIGINT,
  last_fetched_at TIMESTAMPTZ,
  next_run_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  error_count     INTEGER NOT NULL DEFAULT 0,
  is_demo         BOOLEAN NOT NULL DEFAULT false,
  external_account_id TEXT
);

CREATE TABLE IF NOT EXISTS comments (
  id                  TEXT PRIMARY KEY,
  video_id            TEXT NOT NULL REFERENCES tracked_videos(id) ON DELETE CASCADE,
  platform_comment_id TEXT NOT NULL,
  text                TEXT NOT NULL,
  author_hash         TEXT NOT NULL,
  likes               INTEGER NOT NULL DEFAULT 0,
  published_at        TIMESTAMPTZ NOT NULL,
  fetched_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (video_id, platform_comment_id)
);
CREATE INDEX IF NOT EXISTS comments_video_published ON comments (video_id, published_at DESC);

CREATE TABLE IF NOT EXISTS comment_analysis (
  comment_id        TEXT PRIMARY KEY REFERENCES comments(id) ON DELETE CASCADE,
  sentiment         TEXT NOT NULL CHECK (sentiment IN ('positive', 'negative', 'neutral', 'mixed')),
  intensity         SMALLINT NOT NULL DEFAULT 1,
  language          TEXT NOT NULL CHECK (language IN ('roman_urdu', 'urdu', 'english', 'mixed')),
  themes            TEXT[] NOT NULL DEFAULT '{}',
  emotion           TEXT[] NOT NULL DEFAULT '{}',
  scam_flag         BOOLEAN NOT NULL DEFAULT false,
  boycott_flag      BOOLEAN NOT NULL DEFAULT false,
  timestamp_seconds INTEGER,
  summary_en        TEXT NOT NULL DEFAULT '',
  model             TEXT NOT NULL DEFAULT '',
  corrected         BOOLEAN NOT NULL DEFAULT false,
  analyzed_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Human corrections; recent ones are fed back into the classification prompt as examples.
CREATE TABLE IF NOT EXISTS comment_corrections (
  id                   BIGSERIAL PRIMARY KEY,
  comment_id           TEXT NOT NULL REFERENCES comments(id) ON DELETE CASCADE,
  original_sentiment   TEXT NOT NULL,
  corrected_sentiment  TEXT NOT NULL,
  comment_text         TEXT NOT NULL,
  note                 TEXT,
  created_at           TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS metrics_hourly (
  video_id  TEXT NOT NULL REFERENCES tracked_videos(id) ON DELETE CASCADE,
  hour      TIMESTAMPTZ NOT NULL,
  comments  INTEGER NOT NULL DEFAULT 0,
  positive  INTEGER NOT NULL DEFAULT 0,
  negative  INTEGER NOT NULL DEFAULT 0,
  neutral   INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (video_id, hour)
);

CREATE TABLE IF NOT EXISTS alerts (
  id            BIGSERIAL PRIMARY KEY,
  video_id      TEXT NOT NULL REFERENCES tracked_videos(id) ON DELETE CASCADE,
  type          TEXT NOT NULL,            -- volume_spike | negative_spike | scam_claims | boycott_calls
  message       TEXT NOT NULL,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  sent_channels TEXT[] NOT NULL DEFAULT '{}',
  resolved_at   TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS alerts_video_created ON alerts (video_id, created_at DESC);

-- Latest AI summary, recommended actions and reply drafts per video.
CREATE TABLE IF NOT EXISTS video_insights (
  video_id      TEXT PRIMARY KEY REFERENCES tracked_videos(id) ON DELETE CASCADE,
  generated_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  analyzed_count INTEGER NOT NULL DEFAULT 0,
  model         TEXT NOT NULL DEFAULT '',
  payload       JSONB NOT NULL
);

-- Workspace-level settings (single-tenant MVP: one row with id = 'default').
CREATE TABLE IF NOT EXISTS settings (
  id                     TEXT PRIMARY KEY,
  negative_share_threshold REAL NOT NULL DEFAULT 0.40,
  volume_multiplier      REAL NOT NULL DEFAULT 3.0,
  window_hours           INTEGER NOT NULL DEFAULT 2,
  min_comments_for_alert INTEGER NOT NULL DEFAULT 10,
  alert_cooldown_minutes INTEGER NOT NULL DEFAULT 120,
  whatsapp_recipients    TEXT[] NOT NULL DEFAULT '{}',
  email_recipients       TEXT[] NOT NULL DEFAULT '{}'
);
INSERT INTO settings (id) VALUES ('default') ON CONFLICT (id) DO NOTHING;

-- Client-authorized platform accounts (Instagram business accounts via OAuth).
CREATE TABLE IF NOT EXISTS connected_accounts (
  id            TEXT PRIMARY KEY,            -- e.g. instagram:<ig_user_id>
  platform      TEXT NOT NULL,
  external_id   TEXT NOT NULL,
  username      TEXT NOT NULL,
  access_token  TEXT NOT NULL,               -- long-lived token; server-side only
  token_expires_at TIMESTAMPTZ,
  connected_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Simple API response cache (quota protection).
CREATE TABLE IF NOT EXISTS api_cache (
  key        TEXT PRIMARY KEY,
  value      JSONB NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL
);
