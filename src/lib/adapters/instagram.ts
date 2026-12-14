import { query, queryOne } from "../db";
import { sleep } from "../util";
import { AdapterError, type FetchCommentsResult, type RawComment, type SourceAdapter, type VideoMeta } from "./types";

/**
 * Instagram Graph API, for the client's OWN connected business/creator account only.
 * No scraping: if a post doesn't belong to a connected account we refuse to track it.
 */

export function graphBase(): string {
  return `https://graph.facebook.com/${process.env.META_GRAPH_VERSION || "v23.0"}`;
}

export function igRedirectUri() {
  return `${(process.env.APP_BASE_URL || "http://localhost:3000").replace(/\/$/, "")}/api/auth/instagram/callback`;
}

interface Account {
  id: string;
  external_id: string;
  username: string;
  access_token: string;
}

async function graph(path: string, token: string, params: Record<string, string> = {}): Promise<any> {
  const qs = new URLSearchParams({ ...params, access_token: token });
  for (let attempt = 0; attempt < 3; attempt++) {
    const res = await fetch(`${graphBase()}/${path}?${qs}`, { cache: "no-store" });
    const body = await res.json().catch(() => ({}));
    if (res.ok) return body;
    const code = body?.error?.code;
    // 4/17/32/613: rate limiting
    if ([4, 17, 32, 613].includes(code)) {
      throw new AdapterError("Instagram API rate limit reached. Tracking will retry in an hour.", "quota", new Date(Date.now() + 3600_000));
    }
    if (code === 190) {
      throw new AdapterError("The Instagram connection has expired. Reconnect the account in Settings.", "not_authorized");
    }
    if (res.status >= 500) {
      await sleep(500 * 2 ** attempt);
      continue;
    }
    throw new AdapterError(`Instagram API error: ${body?.error?.message ?? res.statusText}`, "config");
  }
  throw new AdapterError("Instagram is not responding right now. Will retry.", "transient");
}

export async function listInstagramAccounts(): Promise<Account[]> {
  return query<Account>("SELECT id, external_id, username, access_token FROM connected_accounts WHERE platform = 'instagram'");
}

const NOT_CONNECTED =
  "This Instagram post is not from a connected business account. Instagram only allows comment access for accounts you own and have connected (Settings → Connect Instagram). We do not scrape other accounts.";

/** Find which connected account owns a shortcode by scanning its recent media. */
async function resolveMedia(shortcode: string, preferredAccount?: string | null) {
  const accounts = await listInstagramAccounts();
  if (!accounts.length) throw new AdapterError(NOT_CONNECTED, "not_authorized");
  const ordered = preferredAccount ? [...accounts].sort((a) => (a.id === preferredAccount ? -1 : 1)) : accounts;
  for (const acc of ordered) {
    let after: string | undefined;
    for (let page = 0; page < 5; page++) {
      const data = await graph(`${acc.external_id}/media`, acc.access_token, {
        fields: "id,shortcode,permalink,caption,media_type,media_product_type,like_count,comments_count,thumbnail_url,timestamp",
        limit: "50",
        ...(after ? { after } : {}),
      });
      const hit = (data.data ?? []).find((m: any) => m.shortcode === shortcode || String(m.permalink ?? "").includes(`/${shortcode}`));
      if (hit) return { account: acc, media: hit };
      after = data.paging?.cursors?.after;
      if (!data.paging?.next) break;
    }
  }
  throw new AdapterError(NOT_CONNECTED, "not_authorized");
}

async function accountFor(id: string | null | undefined): Promise<Account> {
  const acc = id ? await queryOne<Account>("SELECT id, external_id, username, access_token FROM connected_accounts WHERE id = $1", [id]) : null;
  if (!acc) throw new AdapterError(NOT_CONNECTED, "not_authorized");
  return acc;
}

/**
 * Metadata for ANY public reel/post using official endpoints only:
 * - oEmbed (needs META_APP_ID/SECRET) → author username + caption title
 * - Business Discovery via a connected account → likes, comment count, caption
 *   (works when the reel's owner is a public Business/Creator account)
 * Comment TEXT of other accounts is not available from Instagram's API; those
 * comments are added by the user via import.
 */
export async function publicReelMeta(shortcode: string, url: string): Promise<VideoMeta> {
  const meta: VideoMeta = {
    videoId: shortcode,
    title: `Instagram reel ${shortcode}`,
    channel: "Instagram",
    thumbnailUrl: null,
    durationSeconds: null,
    viewCount: null,
    likeCount: null,
    commentCount: null,
  };
  const appId = process.env.META_APP_ID;
  const secret = process.env.META_APP_SECRET;
  let author: string | null = null;
  if (appId && secret) {
    try {
      const canonical = `https://www.instagram.com/p/${shortcode}/`;
      const o = await graph("instagram_oembed", `${appId}|${secret}`, { url: canonical, omitscript: "true" });
      author = o.author_name ?? null;
      if (author) meta.channel = `@${author}`;
      if (o.title) meta.title = String(o.title).split("\n")[0].slice(0, 140);
      if (o.thumbnail_url) meta.thumbnailUrl = o.thumbnail_url;
    } catch {
      /* oEmbed is best-effort */
    }
  }
  if (author) {
    const [acc] = await listInstagramAccounts();
    if (acc) {
      try {
        const d = await graph(acc.external_id, acc.access_token, {
          fields: `business_discovery.username(${author}){media.limit(50){shortcode,caption,like_count,comments_count,timestamp}}`,
        });
        const m = (d.business_discovery?.media?.data ?? []).find((x: any) => x.shortcode === shortcode);
        if (m) {
          meta.likeCount = m.like_count ?? null;
          meta.commentCount = m.comments_count ?? null;
          if (m.caption) meta.title = String(m.caption).split("\n")[0].slice(0, 140);
        }
      } catch {
        /* only works for public Business/Creator owners */
      }
    }
  }
  void url;
  return meta;
}

export const instagramAdapter: SourceAdapter = {
  platform: "instagram",

  parseUrl(url: string) {
    const m = url.trim().match(/instagram\.com\/(?:[A-Za-z0-9_.]+\/)?(?:p|reel|reels|tv)\/([A-Za-z0-9_-]+)/);
    return m ? m[1] : null;
  },

  async fetchVideoMeta(shortcode, ctx): Promise<VideoMeta> {
    const { account, media } = await resolveMedia(shortcode, ctx.externalAccountId);
    return {
      videoId: shortcode,
      title: (media.caption ?? "Instagram post").split("\n")[0].slice(0, 140),
      channel: `@${account.username}`,
      thumbnailUrl: media.thumbnail_url ?? null,
      durationSeconds: null, // not exposed by the Graph API
      viewCount: null,
      likeCount: media.like_count ?? null,
      commentCount: media.comments_count ?? null,
      externalAccountId: account.id,
    };
  },

  async fetchComments(shortcode, cursor, ctx): Promise<FetchCommentsResult> {
    const acc = await accountFor(ctx.externalAccountId);
    const { media } = await resolveMedia(shortcode, acc.id);
    const cursorTime = cursor ? new Date(cursor).getTime() : 0;
    const out: RawComment[] = [];
    let newest = cursor;
    let after: string | undefined;
    const maxPages = ctx.maxPages ?? 10;
    let truncated = false;
    for (let page = 0; page < maxPages; page++) {
      const data = await graph(`${media.id}/comments`, acc.access_token, {
        fields: "id,text,timestamp,like_count,username",
        limit: "50",
        ...(after ? { after } : {}),
      });
      for (const c of data.data ?? []) {
        const t = new Date(c.timestamp).getTime();
        if (cursorTime && t < cursorTime) continue; // IG order isn't guaranteed; filter instead of stopping
        if (!newest || t > new Date(newest).getTime()) newest = c.timestamp;
        out.push({
          platformCommentId: c.id,
          text: c.text ?? "",
          authorName: c.username ?? "unknown",
          likes: Number(c.like_count ?? 0),
          publishedAt: new Date(c.timestamp).toISOString(),
        });
      }
      after = data.paging?.cursors?.after;
      if (!data.paging?.next) break;
      if (page === maxPages - 1) truncated = true;
    }
    return { comments: out, cursor: newest, truncated };
  },
};
