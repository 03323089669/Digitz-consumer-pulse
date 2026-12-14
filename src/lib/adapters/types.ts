import type { Platform } from "../types";

/**
 * Every source (YouTube, Instagram, later TikTok, Facebook, Google reviews)
 * implements this interface. The tracker only talks to adapters.
 */
export interface VideoMeta {
  videoId: string;
  title: string;
  channel: string;
  thumbnailUrl: string | null;
  durationSeconds: number | null;
  viewCount: number | null;
  likeCount: number | null;
  commentCount: number | null;
  /** Connected account that authorizes access (Instagram). */
  externalAccountId?: string | null;
}

export interface RawComment {
  platformCommentId: string;
  text: string;
  authorName: string;
  likes: number;
  publishedAt: string; // ISO
}

export interface FetchCommentsResult {
  comments: RawComment[];
  /** New cursor to persist (newest published_at seen). */
  cursor: string | null;
  /** True if the page cap stopped the walk before reaching the old cursor. */
  truncated: boolean;
}

export interface SourceAdapter {
  platform: Platform;
  /** Return the platform's id for a URL, or null if it isn't one of ours. */
  parseUrl(url: string): string | null;
  fetchVideoMeta(videoId: string, ctx: AdapterContext): Promise<VideoMeta>;
  /** Fetch comments newer than `cursor` (all comments when cursor is null). */
  fetchComments(videoId: string, cursor: string | null, ctx: AdapterContext): Promise<FetchCommentsResult>;
}

export interface AdapterContext {
  externalAccountId?: string | null;
  maxPages?: number;
}

/** Thrown for problems the user must fix; message is shown in the UI. */
export class AdapterError extends Error {
  constructor(
    message: string,
    public readonly code: "quota" | "not_found" | "not_authorized" | "comments_disabled" | "config" | "transient",
    public readonly retryAfter?: Date,
  ) {
    super(message);
  }
}
