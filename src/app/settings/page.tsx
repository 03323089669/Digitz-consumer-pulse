"use client";

import { useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { useApp } from "@/components/Providers";
import { Button, Skeleton } from "@/components/ui";
import { channelLabel } from "@/components/dashboard/Panels";
import { api, timeAgo } from "@/lib/client";
import type { PublicFeatures } from "@/lib/features";
import type { Settings } from "@/lib/types";

interface SettingsResponse {
  settings: Settings;
  accounts: { id: string; platform: string; username: string; connected_at: string }[];
  integrations: {
    youtube: boolean; instagramApp: boolean; ai: boolean; classifyModel: string; insightsModel: string;
    whatsapp: boolean; whatsappTemplate: string | null; email: boolean; database: string;
  };
  features: PublicFeatures;
}

export default function SettingsPage() {
  return (
    <Suspense fallback={<Skeleton className="h-96" />}>
      <SettingsInner />
    </Suspense>
  );
}

function SettingsInner() {
  const params = useSearchParams();
  const { videos, demo } = useApp();
  const [data, setData] = useState<SettingsResponse | null>(null);
  const [form, setForm] = useState<Settings | null>(null);
  const [wa, setWa] = useState("");
  const [em, setEm] = useState("");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [saving, setSaving] = useState(false);
  const [testVideo, setTestVideo] = useState("");

  async function load() {
    const r = await api<SettingsResponse>("/api/settings");
    setData(r);
    setForm(r.settings);
    setWa(r.settings.whatsapp_recipients.join(", "));
    setEm(r.settings.email_recipients.join(", "));
  }
  useEffect(() => {
    load().catch((e) => setMsg({ ok: false, text: e.message }));
    const c = params.get("ig_connected");
    const err = params.get("ig_error");
    if (c) setMsg({ ok: true, text: `Connected ${c} Instagram account(s).` });
    if (err) setMsg({ ok: false, text: err });
  }, [params]);
  useEffect(() => {
    if (videos?.length && !testVideo) setTestVideo(videos[0].id);
  }, [videos, testVideo]);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!form) return;
    setSaving(true);
    setMsg(null);
    try {
      const split = (s: string) => s.split(/[,\n]/).map((x) => x.trim()).filter(Boolean);
      await api("/api/settings", { method: "PUT", body: JSON.stringify({ ...form, whatsapp_recipients: split(wa), email_recipients: split(em) }) });
      setMsg({ ok: true, text: "Settings saved." });
      await load();
    } catch (err) {
      setMsg({ ok: false, text: err instanceof Error ? err.message : "Save failed" });
    } finally {
      setSaving(false);
    }
  }

  async function testAlert() {
    setMsg(null);
    try {
      const r = await api<{ channels: string[] }>("/api/settings/test-alert", { method: "POST", body: JSON.stringify({ videoId: testVideo }) });
      setMsg({ ok: true, text: `Test alert sent via: ${r.channels.map(channelLabel).join(", ")}` });
    } catch (err) {
      setMsg({ ok: false, text: err instanceof Error ? err.message : "Test failed" });
    }
  }

  async function disconnect(id: string) {
    if (!confirm("Disconnect this account? Its videos will stop updating.")) return;
    await api(`/api/accounts/${encodeURIComponent(id)}`, { method: "DELETE" });
    load();
  }

  if (!data || !form) return <div className="mx-auto max-w-3xl space-y-4"><Skeleton className="h-40" /><Skeleton className="h-64" /></div>;
  const I = data.integrations;
  const F = data.features;
  const num = (k: keyof Settings, v: string) => setForm({ ...form, [k]: Number(v) });

  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <h1 className="text-xl font-semibold">Settings</h1>
      {msg && (
        <p role="status" className={`rounded-lg px-3 py-2 text-sm ${msg.ok ? "bg-pos-soft text-pos-text" : "bg-neg-soft text-neg-text"}`}>{msg.text}</p>
      )}

      <section className="card p-5">
        <h2 className="text-sm font-semibold">Connections</h2>
        <p className="mb-3 text-xs text-muted">API keys live in server environment variables and are never sent to the browser.</p>
        <ul className="grid gap-2 text-sm sm:grid-cols-2">
          <Integration ok={I.youtube} name="YouTube Data API" detail="YOUTUBE_API_KEY" />
          <Integration ok={I.ai} name="AI (Groq)" detail={I.ai ? `${I.classifyModel} · ${I.insightsModel}` : "GROQ_API_KEY not set (keyword fallback in use)"} />
          <Integration ok={I.email} name="Email alerts (Resend)" detail={I.email ? "configured" : "off: alerts show in the app only (RESEND_API_KEY)"} />
          {F.whatsapp && (
            <Integration ok={I.whatsapp} name="WhatsApp Business Cloud API" detail={I.whatsapp ? (I.whatsappTemplate ? `template: ${I.whatsappTemplate}` : "free-form text (24h window)") : "alerts are simulated"} />
          )}
          {F.meta && <Integration ok={I.instagramApp} name="Meta / Instagram app" detail="META_APP_ID + META_APP_SECRET" />}
          <Integration ok name="Database" detail={I.database} />
        </ul>

        {F.meta && (
        <div className="mt-4 border-t border-border pt-4">
          <div className="flex items-center justify-between gap-3">
            <div>
              <p className="text-sm font-medium">Instagram business accounts</p>
              <p className="text-xs text-muted">Only accounts you own can be tracked (Instagram Graph API). We never scrape.</p>
            </div>
            <a href="/api/auth/instagram" className={`rounded-lg bg-accent px-3 py-1.5 text-sm font-medium text-white ${I.instagramApp ? "" : "pointer-events-none opacity-50"}`} aria-disabled={!I.instagramApp}>
              Connect Instagram
            </a>
          </div>
          {data.accounts.length > 0 && (
            <ul className="mt-3 divide-y divide-border rounded-lg border border-border">
              {data.accounts.map((a) => (
                <li key={a.id} className="flex items-center justify-between px-3 py-2 text-sm">
                  <span>@{a.username} <span className="text-xs text-muted">· connected {timeAgo(a.connected_at)}</span></span>
                  <Button variant="ghost" onClick={() => disconnect(a.id)}>Disconnect</Button>
                </li>
              ))}
            </ul>
          )}
        </div>
        )}
      </section>

      <form onSubmit={save} className="card space-y-4 p-5">
        <div>
          <h2 className="text-sm font-semibold">Alert rules</h2>
          <p className="text-xs text-muted">Checked every tracking cycle (10 min) against the trailing 7-day average.</p>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <Num label="Alert when negative share is above" suffix="%" value={Math.round(form.negative_share_threshold * 100)} min={5} max={95} onChange={(v) => setForm({ ...form, negative_share_threshold: Number(v) / 100 })} />
          <Num label="…or comments exceed normal by" suffix="×" step={0.5} value={form.volume_multiplier} min={1.5} max={20} onChange={(v) => num("volume_multiplier", v)} />
          <Num label="Comparison window" suffix="hours" value={form.window_hours} min={1} max={24} onChange={(v) => num("window_hours", v)} />
          <Num label="Minimum comments in window" value={form.min_comments_for_alert} min={1} max={1000} onChange={(v) => num("min_comments_for_alert", v)} />
          <Num label="Don't repeat the same alert within" suffix="min" value={form.alert_cooldown_minutes} min={10} max={1440} onChange={(v) => num("alert_cooldown_minutes", v)} />
        </div>
        <p className="rounded-lg bg-card-2 px-3 py-2 text-xs text-muted">
          Example: “negative share above {Math.round(form.negative_share_threshold * 100)}% or comments above {form.volume_multiplier}× normal in {form.window_hours} hours”. Scam-claim and boycott-call bursts (5+ in the window) also alert.
        </p>

        <div className="border-t border-border pt-4">
          <h2 className="text-sm font-semibold">Recipients</h2>
          <p className="mb-3 text-xs text-muted">
            Every alert is always shown in the app.{" "}
            {I.email ? "It is also emailed to the addresses below." : "Email is off until RESEND_API_KEY is set on the server."}
            {F.whatsapp ? " WhatsApp numbers below (and the one set on each video) also get it." : ""}
          </p>
          {F.whatsapp && (
            <label className="mb-3 block text-sm">
              <span className="mb-1 block font-medium">WhatsApp numbers <span className="font-normal text-faint">· comma separated, e.g. +92 300 1234567</span></span>
              <input className="input" value={wa} onChange={(e) => setWa(e.target.value)} inputMode="tel" />
            </label>
          )}
          <label className="block text-sm">
            <span className="mb-1 block font-medium">Email addresses {!I.email && <span className="font-normal text-faint">· used once RESEND_API_KEY is set</span>}</span>
            <input className="input" value={em} onChange={(e) => setEm(e.target.value)} inputMode="email" />
          </label>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button type="submit" variant="primary" disabled={saving}>{saving ? "Saving…" : "Save settings"}</Button>
        </div>
      </form>

      <section className="card p-5">
        <h2 className="text-sm font-semibold">Send a test alert</h2>
        <p className="mb-3 text-xs text-muted">Sends “[TEST] …” to all recipients using the real alert format{demo ? " (showing demo videos)" : ""}.</p>
        <div className="flex flex-col gap-2 sm:flex-row">
          <select className="input" value={testVideo} onChange={(e) => setTestVideo(e.target.value)} aria-label="Video for test alert">
            {(videos ?? []).map((v) => <option key={v.id} value={v.id}>{v.brand ? `${v.brand} — ` : ""}{v.title.slice(0, 60)}</option>)}
          </select>
          <Button onClick={testAlert} disabled={!testVideo}>Send test</Button>
        </div>
      </section>
    </div>
  );
}

function Integration({ ok, name, detail }: { ok: boolean; name: string; detail: string }) {
  return (
    <li className="flex items-start gap-2 rounded-lg border border-border px-3 py-2">
      <span className={`mt-0.5 text-xs font-semibold ${ok ? "text-pos-text" : "text-mixed-text"}`}>{ok ? "✓ On" : "○ Off"}</span>
      <span className="min-w-0">
        <span className="block font-medium">{name}</span>
        <span className="block truncate text-xs text-muted">{detail}</span>
      </span>
    </li>
  );
}

function Num({ label, value, onChange, min, max, step = 1, suffix }: { label: string; value: number; onChange: (v: string) => void; min: number; max: number; step?: number; suffix?: string }) {
  return (
    <label className="block text-sm">
      <span className="mb-1 block font-medium">{label}</span>
      <span className="flex items-center gap-2">
        <input type="number" className="input" value={value} min={min} max={max} step={step} onChange={(e) => onChange(e.target.value)} />
        {suffix && <span className="text-muted">{suffix}</span>}
      </span>
    </label>
  );
}
