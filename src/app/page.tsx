"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useApp } from "@/components/Providers";
import { Button, EmptyState, Skeleton, StatusChip } from "@/components/ui";
import { api, compact, timeAgo } from "@/lib/client";

export default function HomePage() {
  const { demo, videos, videosError, reloadVideos, features } = useApp();
  const router = useRouter();
  const [url, setUrl] = useState("");
  const [brand, setBrand] = useState("");
  const [competitors, setCompetitors] = useState("");
  const [duration, setDuration] = useState<"24h" | "7d" | "30d">("7d");
  const [whatsapp, setWhatsapp] = useState("");
  const [showMore, setShowMore] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const r = await api<{ id: string }>("/api/videos", {
        method: "POST",
        body: JSON.stringify({ url, brand, competitors, duration, whatsapp: features.whatsapp ? whatsapp : "" }),
      });
      await reloadVideos();
      router.push(`/videos/${r.id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not start tracking");
      setBusy(false);
    }
  }

  async function remove(id: string) {
    if (!confirm("Stop tracking and delete this video's stored comments?")) return;
    await api(`/api/videos/${id}`, { method: "DELETE" });
    reloadVideos();
  }

  return (
    <div className="mx-auto max-w-4xl">
      <section className="py-6 text-center sm:py-10">
        <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">What are people saying about your video?</h1>
        <p className="mx-auto mt-2 max-w-2xl text-sm text-muted">
          Paste a link. We embed the video, track every comment in Urdu, Roman Urdu and English, map reactions to the exact
          moment in the video, and tell your PR, Creative and Sales teams what to do next.
        </p>
      </section>

      <form onSubmit={submit} className="card p-4 sm:p-6" noValidate>
        <label htmlFor="url" className="sr-only">Video link</label>
        <div className="flex flex-col gap-3 sm:flex-row">
          <input
            id="url"
            type="url"
            inputMode="url"
            required
            autoFocus
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            placeholder={features.meta ? "Paste a YouTube or Instagram video link" : "Paste a YouTube video or Shorts link"}
            className="min-w-0 flex-1 rounded-xl border border-border bg-card-2 px-4 py-3.5 text-base placeholder:text-faint"
          />
          <Button type="submit" variant="primary" disabled={busy || !url.trim()} className="px-6 py-3.5 text-base">
            {busy ? "Checking link…" : "Start tracking"}
          </Button>
        </div>

        <button type="button" onClick={() => setShowMore(!showMore)} className="mt-3 text-sm text-accent-text" aria-expanded={showMore}>
          {showMore ? "− Hide options" : `+ Brand, competitors${features.whatsapp ? ", duration & WhatsApp alerts" : " & duration"} (optional)`}
        </button>

        {showMore && (
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            <Field label="Brand name">
              <input value={brand} onChange={(e) => setBrand(e.target.value)} placeholder="e.g. Zaiqa Snacks" className="input" />
            </Field>
            <Field label="Competitor names" hint="Comma separated">
              <input value={competitors} onChange={(e) => setCompetitors(e.target.value)} placeholder="e.g. Crunchy Bites, Desi Munch" className="input" />
            </Field>
            <Field label="Tracking duration">
              <div className="flex gap-2" role="radiogroup" aria-label="Tracking duration">
                {(["24h", "7d", "30d"] as const).map((d) => (
                  <button
                    key={d}
                    type="button"
                    role="radio"
                    aria-checked={duration === d}
                    onClick={() => setDuration(d)}
                    className={`flex-1 rounded-lg border px-3 py-2 text-sm ${duration === d ? "border-accent bg-accent-soft font-medium text-accent-text" : "border-border"}`}
                  >
                    {d === "24h" ? "24 hours" : d === "7d" ? "7 days" : "30 days"}
                  </button>
                ))}
              </div>
            </Field>
            {features.whatsapp && (
              <Field label="WhatsApp number for alerts" hint="Format +92 300 1234567">
                <input value={whatsapp} onChange={(e) => setWhatsapp(e.target.value)} inputMode="tel" placeholder="+92 3XX XXXXXXX" className="input" />
              </Field>
            )}
          </div>
        )}

        {error && (
          <p role="alert" className="mt-3 rounded-lg bg-neg-soft px-3 py-2 text-sm text-neg-text">
            {error}
          </p>
        )}
        <p className="mt-3 text-xs text-muted">
          {features.meta ? (
            <>
              <b>YouTube:</b> comments are fetched automatically. <b>Instagram:</b> any public reel works: the reel embeds and you paste or upload
              its comments for analysis. Reels from your own connected business account are fetched automatically (connect in{" "}
              <Link href="/settings" className="underline">Settings</Link>). Official APIs only: no scraping, no auto-posting.
            </>
          ) : (
            <>
              Works with any public YouTube video or Short. New comments are fetched every 10 minutes through the official YouTube Data API
              and analyzed by AI. No scraping, no auto-posting.
            </>
          )}
        </p>
      </form>

      <section className="mt-8">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-sm font-semibold">{demo ? "Demo videos" : "Videos being tracked"}</h2>
          {videos && videos.length > 1 && (
            <Link href="/compare" className="text-sm text-accent-text">Compare two videos →</Link>
          )}
        </div>
        {videosError && <p className="mb-3 rounded-lg bg-neg-soft px-3 py-2 text-sm text-neg-text">{videosError}</p>}
        {videos === null ? (
          <div className="grid gap-3">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-20" />)}</div>
        ) : videos.length === 0 ? (
          <EmptyState title="No videos yet">
            Paste a link above to start, or switch on <b>Demo mode</b> (top right) to explore three sample brands without API keys.
          </EmptyState>
        ) : (
          <ul className="grid gap-3">
            {videos.map((v) => {
              const negPct = v.analyzed ? Math.round((v.negative / v.analyzed) * 100) : 0;
              return (
                <li key={v.id} className="card flex items-center gap-4 p-3 sm:p-4">
                  <Link href={`/videos/${v.id}`} className="flex min-w-0 flex-1 items-center gap-4">
                    <div className="hidden h-14 w-24 shrink-0 overflow-hidden rounded-lg bg-card-2 sm:block">
                      {v.thumbnail_url ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={v.thumbnail_url} alt="" className="h-full w-full object-cover" />
                      ) : (
                        <div className="grid h-full place-items-center text-[10px] font-medium uppercase text-faint">{v.is_demo ? "Demo" : v.platform}</div>
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <StatusChip status={v.status} title={v.status_message} />
                        {v.brand && <span className="text-xs font-medium text-muted">{v.brand}</span>}
                        <span className="text-xs capitalize text-faint">{v.platform}</span>
                      </div>
                      <p className="mt-1 truncate text-sm font-medium">{v.title || v.url}</p>
                      <p className="mt-0.5 text-xs text-muted">
                        {compact(v.analyzed)} comments analyzed · {negPct}% negative · started {timeAgo(v.started_at)}
                      </p>
                      {v.status === "import_only" ? (
                        <p className="mt-0.5 text-xs text-accent-text">Comments are added by paste/CSV on the dashboard.</p>
                      ) : (
                        v.status_message && v.status !== "active" && <p className="mt-0.5 text-xs text-mixed-text">{v.status_message}</p>
                      )}
                    </div>
                  </Link>
                  {!v.is_demo && (
                    <Button variant="ghost" onClick={() => remove(v.id)} aria-label={`Delete ${v.title}`}>
                      Remove
                    </Button>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}

function Field({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <label className="block text-sm">
      <span className="mb-1 block font-medium">
        {label} {hint && <span className="font-normal text-faint">· {hint}</span>}
      </span>
      {children}
    </label>
  );
}
