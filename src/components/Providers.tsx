"use client";

import { createContext, useCallback, useContext, useEffect, useState } from "react";
import { api } from "@/lib/client";
import type { PublicFeatures } from "@/lib/features";
import type { TrackedVideo } from "@/lib/types";

export type VideoListItem = TrackedVideo & { analyzed: number; negative: number };

interface AppState {
  demo: boolean;
  setDemo: (v: boolean) => void;
  theme: "light" | "dark";
  toggleTheme: () => void;
  videos: VideoListItem[] | null;
  videosError: string | null;
  reloadVideos: () => Promise<void>;
  /** Server feature switches (Instagram/WhatsApp off until the server says otherwise). */
  features: PublicFeatures;
}

const Ctx = createContext<AppState | null>(null);

export function useApp() {
  const c = useContext(Ctx);
  if (!c) throw new Error("useApp outside Providers");
  return c;
}

export function Providers({ children }: { children: React.ReactNode }) {
  const [demo, setDemoState] = useState<boolean>(false);
  const [ready, setReady] = useState(false);
  const [theme, setTheme] = useState<"light" | "dark">("light");
  const [videos, setVideos] = useState<VideoListItem[] | null>(null);
  const [videosError, setVideosError] = useState<string | null>(null);
  const [features, setFeatures] = useState<PublicFeatures>({ meta: false, whatsapp: false, email: false, ai: false, youtube: false });

  useEffect(() => {
    setDemoState(localStorage.getItem("cp-demo") === "1");
    setTheme(document.documentElement.classList.contains("dark") ? "dark" : "light");
    setReady(true);
    api<{ features: PublicFeatures }>("/api/config").then((r) => setFeatures(r.features)).catch(() => {});
  }, []);

  const setDemo = useCallback((v: boolean) => {
    localStorage.setItem("cp-demo", v ? "1" : "0");
    setDemoState(v);
  }, []);

  const toggleTheme = useCallback(() => {
    setTheme((t) => {
      const next = t === "dark" ? "light" : "dark";
      document.documentElement.classList.toggle("dark", next === "dark");
      localStorage.setItem("cp-theme", next);
      return next;
    });
  }, []);

  const reloadVideos = useCallback(async () => {
    try {
      const r = await api<{ videos: VideoListItem[] }>(`/api/videos?demo=${demo ? 1 : 0}`);
      setVideos(r.videos);
      setVideosError(null);
    } catch (e) {
      setVideosError(e instanceof Error ? e.message : "Could not load videos");
      setVideos((v) => v ?? []);
    }
  }, [demo]);

  useEffect(() => {
    if (!ready) return;
    setVideos(null);
    reloadVideos();
  }, [ready, reloadVideos]);

  return (
    <Ctx.Provider value={{ demo, setDemo, theme, toggleTheme, videos, videosError, reloadVideos, features }}>{children}</Ctx.Provider>
  );
}
