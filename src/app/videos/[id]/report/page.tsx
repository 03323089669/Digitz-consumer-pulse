import { notFound } from "next/navigation";
import { BrandMark } from "@/components/BrandMark";
import { BRAND } from "@/lib/brand";
import { buildDashboard } from "@/lib/dashboard";
import { LANGUAGE_LABEL, SENTIMENTS } from "@/lib/types";
import { formatSeconds } from "@/lib/util";
import { PrintButton } from "./PrintButton";

export const dynamic = "force-dynamic";

/** Print-optimised report. "Save as PDF" from the browser print dialog produces the PDF. */
export default async function ReportPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const d = await buildDashboard(id);
  if (!d) notFound();
  const v = d.video;
  const total = d.kpis.analyzed.value || 1;
  const topMoments = [...d.moments].sort((a, b) => b.count - a.count).slice(0, 6);

  return (
    <article className="mx-auto max-w-3xl space-y-5 text-sm">
      <div className="no-print flex justify-end"><PrintButton /></div>
      <header className="card overflow-hidden">
        <div className="flex items-center justify-between gap-3 bg-[#0b1f3a] px-5 py-3 text-white [print-color-adjust:exact] [-webkit-print-color-adjust:exact]">
          <div className="flex items-center gap-2.5">
            <BrandMark size={30} />
            <div className="leading-tight">
              <p className="text-[15px] font-bold">{BRAND.agency} <span className="font-medium text-[#5eead4]">· {BRAND.product}</span></p>
              <p className="text-[10px] uppercase tracking-[0.14em] text-white/60">Video intelligence report</p>
            </div>
          </div>
          <p className="text-right text-[11px] text-white/70">{new Date().toLocaleString("en-PK")}</p>
        </div>
        <div className="p-5">
        {v.is_demo && <p className="text-xs font-semibold text-mixed-text">DEMO DATA — fictional brand</p>}
        <h1 className="mt-2 text-xl font-semibold" dir="auto">{v.title}</h1>
        <p className="text-muted">
          {v.channel} · {v.platform} · Brand: {v.brand || "–"}{v.competitors.length ? ` · Competitors: ${v.competitors.join(", ")}` : ""}
        </p>
        <p className="text-muted">Tracking since {new Date(v.started_at).toLocaleString("en-PK")} · {v.url.startsWith("demo://") ? "demo video" : v.url}</p>
        </div>
      </header>

      <section className={`card p-5 ${d.activeAlert ? "border-neg" : ""}`}>
        <h2 className="font-semibold">{d.activeAlert ? "Crisis alert" : "No crisis detected"}</h2>
        <p className="mt-1">{d.insights?.alert_summary ?? "–"}</p>
      </section>

      <section className="card grid grid-cols-4 gap-3 p-5 text-center">
        {[
          ["Comments analyzed", d.kpis.analyzed.value],
          ["Positive", `${d.kpis.positivePct.value}%`],
          ["Negative", `${d.kpis.negativePct.value}%`],
          ["New last hour", d.kpis.lastHour.value],
        ].map(([k, val]) => (
          <div key={k}><p className="text-xs text-muted">{k}</p><p className="text-lg font-semibold">{val}</p></div>
        ))}
      </section>

      <section className="card grid gap-5 p-5 sm:grid-cols-2">
        <div>
          <h2 className="mb-2 font-semibold">Sentiment</h2>
          <table className="w-full"><tbody>
            {SENTIMENTS.map((s) => (
              <tr key={s}><td className="capitalize">{s}</td><td className="text-right">{d.sentimentTotals[s]}</td><td className="w-14 text-right text-muted">{Math.round((d.sentimentTotals[s] / total) * 100)}%</td></tr>
            ))}
          </tbody></table>
        </div>
        <div>
          <h2 className="mb-2 font-semibold">Language mix</h2>
          <table className="w-full"><tbody>
            {Object.entries(d.languageMix).map(([l, n]) => (
              <tr key={l}><td>{LANGUAGE_LABEL[l as keyof typeof LANGUAGE_LABEL]}</td><td className="text-right">{n}</td><td className="w-14 text-right text-muted">{Math.round((n / total) * 100)}%</td></tr>
            ))}
          </tbody></table>
        </div>
      </section>

      <section className="card p-5">
        <h2 className="mb-2 font-semibold">Top themes</h2>
        <table className="w-full">
          <thead><tr className="text-left text-xs text-muted"><th>Theme</th><th className="text-right">Mentions</th><th className="text-right">Positive</th><th className="text-right">Negative</th></tr></thead>
          <tbody>{d.themes.map((t) => (
            <tr key={t.theme}><td>{t.theme}</td><td className="text-right">{t.count}</td><td className="text-right">{t.positive}</td><td className="text-right">{t.negative}</td></tr>
          ))}</tbody>
        </table>
      </section>

      {topMoments.length > 0 && (
        <section className="card p-5">
          <h2 className="mb-2 font-semibold">Moment map: most-discussed moments</h2>
          <table className="w-full">
            <thead><tr className="text-left text-xs text-muted"><th>Time</th><th className="text-right">Comments</th><th className="text-right">Positive</th><th className="text-right">Negative</th></tr></thead>
            <tbody>{topMoments.map((m) => (
              <tr key={m.second}><td>{formatSeconds(m.second)}</td><td className="text-right">{m.count}</td><td className="text-right">{m.positive}</td><td className="text-right">{m.negative}</td></tr>
            ))}</tbody>
          </table>
        </section>
      )}

      <section className="card p-5">
        <h2 className="mb-2 font-semibold">Recommended actions</h2>
        <ul className="space-y-2">
          {(d.insights?.actions ?? []).map((a, i) => (
            <li key={i}><b>[{a.team}{a.priority === "high" ? " · urgent" : ""}] {a.title}.</b> {a.explanation}</li>
          ))}
        </ul>
      </section>

      <section className="card p-5">
        <h2 className="mb-2 font-semibold">Top comments to respond to</h2>
        <ol className="list-decimal space-y-3 pl-5">
          {d.topNegative.map((c) => {
            const r = d.insights?.replies.find((x) => x.comment_id === c.id);
            return (
              <li key={c.id}>
                <p dir="auto">{c.text} <span className="text-muted">(♥ {c.likes})</span></p>
                {r && <p dir="auto" className="mt-1 text-muted">Draft reply: {r.reply}</p>}
              </li>
            );
          })}
        </ol>
      </section>

      {d.recentAlerts.length > 0 && (
        <section className="card p-5">
          <h2 className="mb-2 font-semibold">Alert history</h2>
          <ul className="space-y-1">{d.recentAlerts.map((a) => <li key={a.id}>{new Date(a.created_at).toLocaleString("en-PK")}: {a.message}</li>)}</ul>
        </section>
      )}
      <p className="text-xs text-muted">AI classification can be wrong on sarcasm and slang. Author names are stored hashed. Prepared by {BRAND.agency} with {BRAND.product}.</p>
    </article>
  );
}
