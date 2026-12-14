"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { BRAND } from "@/lib/brand";
import { BrandMark } from "./BrandMark";
import { useApp } from "./Providers";

export function Header() {
  const { demo, setDemo, theme, toggleTheme, videos } = useApp();
  const pathname = usePathname();
  const router = useRouter();
  const currentId = pathname.match(/^\/videos\/([^/]+)/)?.[1] ?? "";
  const anyLive = (videos ?? []).some((v) => v.status === "active");

  const nav = [
    { href: "/", label: "Track" },
    { href: "/compare", label: "Compare" },
    { href: "/settings", label: "Settings" },
  ];

  return (
    <header className="no-print sticky top-0 z-30 bg-header text-header-text shadow-[0_1px_0_rgba(255,255,255,0.06)]">
      <div className="mx-auto flex max-w-[1500px] flex-wrap items-center gap-x-5 gap-y-2 px-4 py-2.5 sm:px-6">
        <Link href="/" className="flex items-center gap-2.5" aria-label={`${BRAND.agency} ${BRAND.product}, home`}>
          <BrandMark size={34} />
          <span className="leading-tight">
            <span className="flex items-baseline gap-2">
              <span className="text-[17px] font-bold tracking-tight text-white">{BRAND.agency}</span>
              <span className="h-3.5 w-px self-center bg-white/25" aria-hidden />
              <span className="text-[14px] font-medium text-[#5eead4]">{BRAND.product}</span>
            </span>
            <span className="block text-[10px] font-medium uppercase tracking-[0.14em] text-header-muted">{BRAND.tagline}</span>
          </span>
        </Link>

        <span
          className="flex items-center gap-1.5 rounded-full bg-white/5 px-2.5 py-1 text-[11px] font-medium text-header-muted"
          title={anyLive ? "Tracking is running" : "No active tracking"}
        >
          <span className={`h-2 w-2 rounded-full ${anyLive ? "live-dot bg-[#22c55e]" : "bg-[#64748b]"}`} aria-hidden />
          {anyLive ? "Live" : "Idle"}
        </span>

        <nav className="flex items-center gap-1 text-sm" aria-label="Main">
          {nav.map((n) => {
            const active = n.href === "/" ? pathname === "/" : pathname.startsWith(n.href);
            return (
              <Link
                key={n.href}
                href={n.href}
                aria-current={active ? "page" : undefined}
                className={`relative rounded-md px-3 py-1.5 font-medium transition ${active ? "bg-white/10 text-white" : "text-header-muted hover:bg-white/5 hover:text-white"}`}
              >
                {n.label}
                {active && <span className="absolute inset-x-3 -bottom-[11px] h-0.5 rounded-full bg-[#2dd4bf]" aria-hidden />}
              </Link>
            );
          })}
        </nav>

        <label className="order-last flex w-full min-w-0 items-center text-sm sm:order-none sm:ml-auto sm:w-auto">
          <span className="sr-only">Switch tracked video</span>
          <select
            className="w-full truncate rounded-md border border-white/10 bg-header-2 px-2.5 py-1.5 text-sm text-header-text focus-visible:outline-[#2dd4bf] sm:w-72"
            value={currentId}
            onChange={(e) => e.target.value && router.push(`/videos/${e.target.value}`)}
          >
            <option value="">{videos?.length ? "Jump to a video…" : "No videos tracked yet"}</option>
            {(videos ?? []).map((v) => (
              <option key={v.id} value={v.id}>
                {v.brand ? `${v.brand} — ` : ""}
                {v.title.slice(0, 60)}
              </option>
            ))}
          </select>
        </label>

        <div className="flex items-center gap-2">
          <button
            type="button"
            role="switch"
            aria-checked={demo}
            onClick={() => {
              setDemo(!demo);
              if (currentId) router.push("/");
            }}
            className={`flex items-center gap-2 rounded-md border px-2.5 py-1.5 text-xs font-medium transition ${demo ? "border-[#f2a600]/60 bg-[#f2a600]/15 text-[#ffd77a]" : "border-white/10 text-header-muted hover:text-white"}`}
          >
            <span className={`relative h-4 w-7 rounded-full transition ${demo ? "bg-[#f2a600]" : "bg-white/20"}`} aria-hidden>
              <span className={`absolute top-0.5 h-3 w-3 rounded-full bg-white transition-all ${demo ? "left-3.5" : "left-0.5"}`} />
            </span>
            Demo mode
          </button>

          <button
            type="button"
            onClick={toggleTheme}
            className="rounded-md border border-white/10 p-1.5 text-header-muted hover:text-white"
            aria-label={`Switch to ${theme === "dark" ? "light" : "dark"} mode`}
          >
            {theme === "dark" ? (
              <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="12" cy="12" r="4" /><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" /></svg>
            ) : (
              <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2"><path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z" /></svg>
            )}
          </button>
        </div>
      </div>
      {demo && (
        <div className="border-t border-white/10 bg-[#f2a600] px-4 py-1 text-center text-[11px] font-semibold uppercase tracking-wide text-[#3a2a00]">
          Demo data — fictional brands and comments. Turn off Demo mode to track real videos.
        </div>
      )}
    </header>
  );
}
