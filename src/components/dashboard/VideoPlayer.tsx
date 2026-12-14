"use client";

import { useEffect, useRef, useState } from "react";
import { fmtSeconds } from "@/lib/client";
import type { TrackedVideo } from "@/lib/types";

export interface PlayerApi {
  seekTo: (seconds: number) => void;
  getCurrentTime: () => number;
  canSeek: boolean;
}

/* ── YouTube IFrame Player API ─────────────────────────────────────────── */

declare global {
  interface Window {
    YT?: any;
    onYouTubeIframeAPIReady?: () => void;
    instgrm?: { Embeds: { process: () => void } };
  }
}

let ytApiPromise: Promise<any> | null = null;
function loadYouTubeApi(): Promise<any> {
  if (window.YT?.Player) return Promise.resolve(window.YT);
  if (!ytApiPromise) {
    ytApiPromise = new Promise((resolve) => {
      const prev = window.onYouTubeIframeAPIReady;
      window.onYouTubeIframeAPIReady = () => {
        prev?.();
        resolve(window.YT);
      };
      const s = document.createElement("script");
      s.src = "https://www.youtube.com/iframe_api";
      s.async = true;
      document.head.appendChild(s);
    });
  }
  return ytApiPromise;
}

function YouTubeEmbed({ videoId, apiRef }: { videoId: string; apiRef: React.RefObject<PlayerApi | null> }) {
  const host = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let player: any;
    let cancelled = false;
    loadYouTubeApi().then((YT) => {
      if (cancelled || !host.current) return;
      const el = document.createElement("div");
      host.current.innerHTML = "";
      host.current.appendChild(el);
      player = new YT.Player(el, {
        videoId,
        width: "100%",
        height: "100%",
        playerVars: { rel: 0, modestbranding: 1, playsinline: 1 },
      });
      apiRef.current = {
        canSeek: true,
        seekTo: (s) => {
          player?.seekTo?.(s, true);
          player?.playVideo?.();
        },
        getCurrentTime: () => player?.getCurrentTime?.() ?? 0,
      };
    });
    return () => {
      cancelled = true;
      apiRef.current = null;
      player?.destroy?.();
    };
  }, [videoId, apiRef]);
  return <div ref={host} className="absolute inset-0 [&>iframe]:h-full [&>iframe]:w-full" />;
}

/* ── Instagram official embed (no seeking available) ───────────────────── */

function InstagramEmbed({ url, apiRef }: { url: string; apiRef: React.RefObject<PlayerApi | null> }) {
  useEffect(() => {
    apiRef.current = { canSeek: false, seekTo: () => {}, getCurrentTime: () => 0 };
    if (window.instgrm) window.instgrm.Embeds.process();
    else {
      const s = document.createElement("script");
      s.src = "https://www.instagram.com/embed.js";
      s.async = true;
      document.body.appendChild(s);
    }
    return () => {
      apiRef.current = null;
    };
  }, [url, apiRef]);
  return (
    <div className="max-h-[560px] overflow-auto rounded-xl">
      {/* Instagram's embed.js replaces this blockquote with the player. Until it
          loads (or if the post is private/removed) the fallback card stays visible. */}
      <blockquote className="instagram-media" data-instgrm-permalink={url} data-instgrm-version="14" style={{ margin: 0, width: "100%", minWidth: 0 }}>
        <a
          href={url}
          target="_blank"
          rel="noopener noreferrer"
          className="flex aspect-[4/5] max-h-[520px] w-full flex-col items-center justify-center gap-3 rounded-xl bg-gradient-to-br from-[#0b1f3a] via-[#13305a] to-[#0f766e] p-6 text-center text-white"
        >
          <svg viewBox="0 0 24 24" className="h-10 w-10" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden>
            <rect x="3" y="3" width="18" height="18" rx="5" />
            <circle cx="12" cy="12" r="4" />
            <circle cx="17.5" cy="6.5" r="1" fill="currentColor" />
          </svg>
          <span className="text-sm font-semibold">Instagram reel</span>
          <span className="text-xs opacity-80">Loading the official Instagram embed… If it doesn’t appear, the reel may be private or removed.</span>
          <span className="rounded-md bg-white/15 px-3 py-1.5 text-xs font-medium">Open on Instagram ↗</span>
        </a>
      </blockquote>
    </div>
  );
}

/* ── Demo player: simulated video so the Moment Map can seek without keys ─ */

function DemoPlayer({ video, apiRef }: { video: TrackedVideo; apiRef: React.RefObject<PlayerApi | null> }) {
  const duration = video.duration_seconds ?? 120;
  const [t, setT] = useState(0);
  const [playing, setPlaying] = useState(false);
  const tRef = useRef(0);
  tRef.current = t;

  useEffect(() => {
    apiRef.current = {
      canSeek: true,
      seekTo: (s) => {
        setT(Math.min(s, duration));
        setPlaying(true);
      },
      getCurrentTime: () => tRef.current,
    };
    return () => {
      apiRef.current = null;
    };
  }, [apiRef, duration]);

  useEffect(() => {
    if (!playing) return;
    const id = setInterval(() => setT((x) => Math.min(x + 0.25, duration)), 250);
    return () => clearInterval(id);
  }, [playing, duration]);

  useEffect(() => {
    if (playing && t >= duration) setPlaying(false);
  }, [t, playing, duration]);

  return (
    <div className="absolute inset-0 flex flex-col justify-between bg-gradient-to-br from-[#1b2a52] via-[#14203f] to-[#0b1220] p-4 text-white">
      <div className="flex items-center justify-between text-xs">
        <span className="rounded bg-white/15 px-2 py-0.5 font-semibold tracking-wide">DEMO VIDEO</span>
        <span className="opacity-70">{video.channel}</span>
      </div>
      <div className="text-center">
        <p className="mx-auto max-w-sm text-base font-semibold leading-snug sm:text-lg">{video.title}</p>
        <p className="mt-2 text-xs opacity-70">Simulated player · click a moment on the Moment Map to seek</p>
      </div>
      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={() => (t >= duration ? (setT(0), setPlaying(true)) : setPlaying(!playing))}
          className="grid h-9 w-9 place-items-center rounded-full bg-white/20 hover:bg-white/30"
          aria-label={playing ? "Pause" : "Play"}
        >
          {playing ? "❚❚" : "▶"}
        </button>
        <input
          type="range"
          min={0}
          max={duration}
          step={1}
          value={t}
          onChange={(e) => setT(Number(e.target.value))}
          className="flex-1 accent-white"
          aria-label="Seek"
        />
        <span className="w-24 text-right font-mono text-xs tabular-nums">
          {fmtSeconds(t)} / {fmtSeconds(duration)}
        </span>
      </div>
    </div>
  );
}

export function VideoPlayer({ video, apiRef }: { video: TrackedVideo; apiRef: React.RefObject<PlayerApi | null> }) {
  if (video.platform === "instagram") return <InstagramEmbed url={video.url} apiRef={apiRef} />;
  return (
    <div className="relative aspect-video w-full overflow-hidden rounded-xl bg-black">
      {video.is_demo ? <DemoPlayer video={video} apiRef={apiRef} /> : <YouTubeEmbed videoId={video.video_id} apiRef={apiRef} />}
    </div>
  );
}
