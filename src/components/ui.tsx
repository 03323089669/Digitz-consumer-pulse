"use client";

import { SENTIMENT_META } from "@/lib/client";
import type { Sentiment, VideoStatus } from "@/lib/types";

const STATUS: Record<VideoStatus, { label: string; cls: string; dot: string }> = {
  active: { label: "Live", cls: "bg-pos-soft text-pos-text", dot: "bg-pos live-dot" },
  paused: { label: "Paused", cls: "bg-neu-soft text-muted", dot: "bg-neu" },
  quota_paused: { label: "Quota reached", cls: "bg-mixed-soft text-mixed-text", dot: "bg-mixed" },
  error: { label: "Retrying", cls: "bg-mixed-soft text-mixed-text", dot: "bg-mixed" },
  ended: { label: "Finished", cls: "bg-neu-soft text-muted", dot: "bg-neu" },
  not_trackable: { label: "Can't track", cls: "bg-neg-soft text-neg-text", dot: "bg-neg" },
  import_only: { label: "Import mode", cls: "bg-accent-soft text-accent-text", dot: "bg-accent" },
};

export function StatusChip({ status, title }: { status: VideoStatus; title?: string | null }) {
  const s = STATUS[status] ?? STATUS.active;
  return (
    <span title={title ?? undefined} className={`inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-xs font-medium ${s.cls}`}>
      <span className={`h-1.5 w-1.5 rounded-full ${s.dot}`} aria-hidden />
      {s.label}
    </span>
  );
}

export function SentimentChip({ sentiment, corrected }: { sentiment: Sentiment; corrected?: boolean }) {
  const m = SENTIMENT_META[sentiment];
  return (
    <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-semibold ${m.chip}`}>
      <span aria-hidden className="text-[9px]">{m.icon}</span>
      {m.label}
      {corrected && <span className="font-normal opacity-80">· corrected</span>}
    </span>
  );
}

export function Skeleton({ className = "" }: { className?: string }) {
  return <div className={`skeleton ${className}`} aria-hidden />;
}

export function CardTitle({ children, hint, right }: { children: React.ReactNode; hint?: string; right?: React.ReactNode }) {
  return (
    <div className="mb-3 flex items-start justify-between gap-3">
      <div>
        <h2 className="text-sm font-semibold">{children}</h2>
        {hint && <p className="mt-0.5 text-xs text-muted">{hint}</p>}
      </div>
      {right}
    </div>
  );
}

export function EmptyState({ title, children }: { title: string; children?: React.ReactNode }) {
  return (
    <div className="grid place-items-center rounded-xl border border-dashed border-border px-4 py-8 text-center">
      <p className="text-sm font-medium">{title}</p>
      {children && <div className="mt-1 max-w-sm text-xs text-muted">{children}</div>}
    </div>
  );
}

export function Button({
  variant = "secondary",
  className = "",
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: "primary" | "secondary" | "danger" | "ghost" }) {
  const v = {
    primary: "bg-accent text-white hover:opacity-90 disabled:opacity-50",
    secondary: "border border-border bg-card hover:bg-card-2 disabled:opacity-50",
    danger: "border border-neg/50 text-neg-text hover:bg-neg-soft disabled:opacity-50",
    ghost: "text-muted hover:text-text disabled:opacity-50",
  }[variant];
  return <button type="button" {...props} className={`inline-flex items-center justify-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-medium transition ${v} ${className}`} />;
}
