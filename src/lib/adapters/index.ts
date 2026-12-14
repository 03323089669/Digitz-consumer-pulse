import { metaEnabled } from "../features";
import type { Platform } from "../types";
import { instagramAdapter } from "./instagram";
import type { SourceAdapter } from "./types";
import { youtubeAdapter } from "./youtube";

/**
 * Registered sources. To add TikTok / Facebook / Google reviews, implement
 * SourceAdapter (parseUrl, fetchVideoMeta, fetchComments) and add it here.
 */
const ADAPTERS: SourceAdapter[] = [youtubeAdapter, instagramAdapter];

/** Sources usable right now: Instagram only when ENABLE_META=true. */
export function enabledAdapters(): SourceAdapter[] {
  return ADAPTERS.filter((a) => a.platform !== "instagram" || metaEnabled());
}

export function detectSource(url: string): { adapter: SourceAdapter; videoId: string } | null {
  for (const adapter of enabledAdapters()) {
    const videoId = adapter.parseUrl(url);
    if (videoId) return { adapter, videoId };
  }
  return null;
}

export function adapterFor(platform: Platform): SourceAdapter {
  const a = ADAPTERS.find((x) => x.platform === platform);
  if (!a) throw new Error(`No adapter registered for ${platform}`);
  return a;
}

export { AdapterError } from "./types";
