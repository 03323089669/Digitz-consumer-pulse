// Shared types used by both the API routes and the UI.

export type Platform = "youtube" | "instagram" | "tiktok" | "facebook" | "google_reviews";
export type Sentiment = "positive" | "negative" | "neutral" | "mixed";
export type Language = "roman_urdu" | "urdu" | "english" | "mixed";
export type Emotion = "joy" | "anger" | "trust" | "fear" | "sadness" | "surprise" | "none";
export type VideoStatus = "active" | "paused" | "quota_paused" | "error" | "ended" | "not_trackable" | "import_only";
export type Team = "PR" | "Creative" | "Sales/After-sales" | "Customer care";

export const SENTIMENTS: Sentiment[] = ["positive", "negative", "neutral", "mixed"];
export const LANGUAGES: Language[] = ["roman_urdu", "urdu", "english", "mixed"];
export const EMOTIONS: Emotion[] = ["joy", "anger", "trust", "fear", "sadness", "surprise", "none"];
export const TEAMS: Team[] = ["PR", "Creative", "Sales/After-sales", "Customer care"];

/** Standard themes; the AI may add custom ones. */
export const CORE_THEMES = [
  "Price",
  "Quality",
  "Service",
  "Delivery",
  "Product/Taste/Design",
  "Trust/Scam",
] as const;

export const LANGUAGE_LABEL: Record<Language, string> = {
  roman_urdu: "Roman Urdu",
  urdu: "Urdu script",
  english: "English",
  mixed: "Mixed",
};

export interface TrackedVideo {
  id: string;
  platform: Platform;
  url: string;
  video_id: string;
  title: string;
  channel: string;
  thumbnail_url: string | null;
  duration_seconds: number | null;
  brand: string;
  competitors: string[];
  whatsapp_to: string | null;
  started_at: string;
  ends_at: string;
  status: VideoStatus;
  status_message: string | null;
  cursor: string | null;
  view_count: number | null;
  like_count: number | null;
  comment_count: number | null;
  last_fetched_at: string | null;
  next_run_at: string;
  error_count: number;
  is_demo: boolean;
  external_account_id?: string | null;
}

export interface CommentAnalysis {
  sentiment: Sentiment;
  intensity: number;
  language: Language;
  themes: string[];
  emotion: Emotion[];
  scam_flag: boolean;
  boycott_flag: boolean;
  timestamp_seconds: number | null;
  summary_en: string;
  corrected: boolean;
  model: string;
}

export interface AnalyzedComment {
  id: string;
  text: string;
  author_hash: string;
  likes: number;
  published_at: string;
  analysis: CommentAnalysis | null;
}

export interface HourPoint {
  hour: string;
  comments: number;
  positive: number;
  negative: number;
  neutral: number;
}

export interface Kpi {
  value: number;
  previous: number | null;
}

export interface RecommendedAction {
  team: Team;
  title: string;
  explanation: string;
  priority: "high" | "medium" | "low";
}

export interface ReplyDraft {
  comment_id: string;
  reply: string;
  language: Language;
}

export interface InsightsPayload {
  alert_summary: string;
  crisis: boolean;
  actions: RecommendedAction[];
  replies: ReplyDraft[];
  /** "ai" = Groq; "claude" may appear on insights saved by older versions. */
  source: "ai" | "claude" | "heuristic";
}

export interface AlertRow {
  id: number;
  video_id: string;
  type: string;
  message: string;
  created_at: string;
  sent_channels: string[];
  resolved_at: string | null;
}

export interface Settings {
  negative_share_threshold: number;
  volume_multiplier: number;
  window_hours: number;
  min_comments_for_alert: number;
  alert_cooldown_minutes: number;
  whatsapp_recipients: string[];
  email_recipients: string[];
}

export interface DashboardData {
  video: TrackedVideo;
  kpis: {
    analyzed: Kpi;
    positivePct: Kpi;
    negativePct: Kpi;
    lastHour: Kpi;
  };
  hourly: HourPoint[];
  spikes: string[]; // hour keys flagged as spikes
  sentimentTotals: Record<Sentiment, number>;
  languageMix: Record<Language, number>;
  themes: { theme: string; count: number; negative: number; positive: number }[];
  moments: { second: number; count: number; positive: number; negative: number; neutral: number }[];
  comments: AnalyzedComment[];
  topNegative: AnalyzedComment[];
  insights: (InsightsPayload & { generated_at: string; model: string }) | null;
  activeAlert: AlertRow | null;
  recentAlerts: AlertRow[];
  pendingAnalysis: number;
  aiConfigured: boolean;
  /** All stored comments (imported or fetched). */
  totalComments: number;
  /** Comments labelled by the keyword fallback that the AI could re-analyze. */
  keywordLabelled: number;
}
