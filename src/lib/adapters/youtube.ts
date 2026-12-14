import { cached } from "../cache";
import { isoDurationToSeconds, sleep } from "../util";
import { AdapterError, type FetchCommentsResult, type RawComment, type SourceAdapter, type VideoMeta } from "./types";

const API = "https://www.googleapis.com/youtube/v3";

function key(): string {
  const k = process.env.YOUTUBE_API_KEY;
  if (!k) throw new AdapterError("YouTube tracking needs YOUTUBE_API_KEY on the server. Turn on Demo mode to explore without keys.", "config");
  return k;
}

/** Next midnight Pacific time, when YouTube resets daily quota. */
function nextQuotaReset(): Date {
  const now = new Date();
  const pt = new Date(now.toLocaleString("en-US", { timeZone: "America/Los_Angeles" }));
  const diff = now.getTime() - pt.getTime();
  const reset = new Date(pt);
  reset.setHours(24, 5, 0, 0);
  return new Date(reset.getTime() + diff);
}

async function ytFetch(path: string, params: Record<string, string>): Promise<any> {
  const qs = new URLSearchParams({ ...params, key: key() });
  let lastErr: unknown;
  for (let attempt = 0; attempt < 3; attempt++) {
    let res: Response;
    try {
      res = await fetch(`${API}/${path}?${qs}`, { cache: "no-store" });
    } catch (e) {
      lastErr = e;
      await sleep(500 * 2 ** attempt);
      continue;
    }
    if (res.ok) return res.json();

    const body = await res.json().catch(() => ({}));
    const reason: string = body?.error?.errors?.[0]?.reason ?? "";
    if (res.status === 403 && /quotaExceeded|dailyLimitExceeded|rateLimitExceeded/.test(reason)) {
      throw new AdapterError(
        "YouTube API daily quota reached. Tracking resumes automatically after the quota resets (midnight Pacific time).",
        "quota",
        nextQuotaReset(),
      );
    }
    if (res.status === 403 && reason === "commentsDisabled") {
      throw new AdapterError("Comments are turned off for this video, so there is nothing to track.", "comments_disabled");
    }
    if (res.status === 404 || reason === "videoNotFound") {
      throw new AdapterError("Video not found. It may be private, deleted or age-restricted.", "not_found");
    }
    if (res.status === 400 || res.status === 403) {
      throw new AdapterError(`YouTube API error: ${body?.error?.message ?? res.statusText}`, "config");
    }
    lastErr = new Error(`YouTube ${res.status}`);
    await sleep(500 * 2 ** attempt); // 5xx / 429: back off and retry
  }
  throw new AdapterError(`YouTube is not responding right now (${String(lastErr)}). Will retry.`, "transient");
}

export const youtubeAdapter: SourceAdapter = {
  platform: "youtube",

  parseUrl(url: string) {
    const s = url.trim();
    const m =
      s.match(/(?:youtube\.com\/(?:watch\?(?:.*&)?v=|shorts\/|live\/|embed\/)|youtu\.be\/)([A-Za-z0-9_-]{11})/) ??
      s.match(/^([A-Za-z0-9_-]{11})$/);
    return m ? m[1] : null;
  },

  async fetchVideoMeta(videoId): Promise<VideoMeta> {
    return cached(`yt:meta:${videoId}`, 300, async () => {
      const data = await ytFetch("videos", { part: "snippet,statistics,contentDetails", id: videoId });
      const item = data.items?.[0];
      if (!item) throw new AdapterError("Video not found. It may be private, deleted or age-restricted.", "not_found");
      const st = item.statistics ?? {};
      return {
        videoId,
        title: item.snippet?.title ?? "",
        channel: item.snippet?.channelTitle ?? "",
        thumbnailUrl: item.snippet?.thumbnails?.medium?.url ?? null,
        durationSeconds: isoDurationToSeconds(item.contentDetails?.duration),
        viewCount: st.viewCount != null ? Number(st.viewCount) : null,
        likeCount: st.likeCount != null ? Number(st.likeCount) : null,
        commentCount: st.commentCount != null ? Number(st.commentCount) : null,
      };
    });
  },

  /**
   * Walks commentThreads newest-first and stops when it reaches the stored
   * cursor (newest published_at already stored). Top-level comments only;
   * each page costs 1 quota unit.
   */
  async fetchComments(videoId, cursor, ctx): Promise<FetchCommentsResult> {
    const maxPages = ctx.maxPages ?? (cursor ? 5 : 10);
    const cursorTime = cursor ? new Date(cursor).getTime() : 0;
    const out: RawComment[] = [];
    let pageToken: string | undefined;
    let newest = cursor;
    let reachedCursor = false;

    for (let page = 0; page < maxPages; page++) {
      const data = await ytFetch("commentThreads", {
        part: "snippet",
        videoId,
        order: "time",
        maxResults: "100",
        textFormat: "plainText",
        ...(pageToken ? { pageToken } : {}),
      });
      for (const item of data.items ?? []) {
        const s = item.snippet?.topLevelComment?.snippet;
        if (!s) continue;
        const published = s.publishedAt as string;
        const t = new Date(published).getTime();
        if (cursorTime && t < cursorTime) {
          reachedCursor = true;
          break;
        }
        if (!newest || t > new Date(newest).getTime()) newest = published;
        out.push({
          platformCommentId: item.snippet.topLevelComment.id ?? item.id,
          text: s.textOriginal ?? s.textDisplay ?? "",
          authorName: s.authorChannelId?.value ?? s.authorDisplayName ?? "unknown",
          likes: Number(s.likeCount ?? 0),
          publishedAt: published,
        });
      }
      pageToken = data.nextPageToken;
      if (reachedCursor || !pageToken) break;
    }
    return { comments: out, cursor: newest, truncated: !reachedCursor && !!pageToken };
  },
};
