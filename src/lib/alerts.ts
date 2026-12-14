import { BRAND } from "./brand";
import { whatsappEnabled } from "./features";
import { getSettings, insertAlert, lastAlertOfType, setAlertChannels } from "./repo";
import type { TrackedVideo } from "./types";
import { normalizePhone } from "./util";

export function whatsappConfigured() {
  return whatsappEnabled() && !!(process.env.WHATSAPP_TOKEN && process.env.WHATSAPP_PHONE_NUMBER_ID);
}
export function emailConfigured() {
  return !!process.env.RESEND_API_KEY;
}

export function dashboardLink(videoId: string) {
  return `${(process.env.APP_BASE_URL || "http://localhost:3000").replace(/\/$/, "")}/videos/${videoId}`;
}

/** The exact alert text format from the product spec. */
export function formatAlertMessage(o: { brand: string; metric: string; pct: number; hours: number; title: string; theme: string; link: string }) {
  return `${o.brand || "Brand"} alert: ${o.metric} up ${o.pct}% in last ${o.hours} hours. Video: ${o.title}. Top theme: ${o.theme}. Open dashboard: ${o.link}`;
}

async function sendWhatsApp(to: string, text: string, vars: { brand: string; summary: string; title: string; link: string }) {
  const url = `https://graph.facebook.com/${process.env.META_GRAPH_VERSION || "v23.0"}/${process.env.WHATSAPP_PHONE_NUMBER_ID}/messages`;
  const template = process.env.WHATSAPP_TEMPLATE_NAME;
  // Business-initiated messages outside a 24h customer window must use an approved template.
  const body = template
    ? {
        messaging_product: "whatsapp",
        to,
        type: "template",
        template: {
          name: template,
          language: { code: process.env.WHATSAPP_TEMPLATE_LANG || "en" },
          components: [{
            type: "body",
            parameters: [vars.brand, vars.summary, vars.title, vars.link].map((t) => ({ type: "text", text: t.slice(0, 1000) })),
          }],
        },
      }
    : { messaging_product: "whatsapp", to, type: "text", text: { preview_url: true, body: text } };
  const res = await fetch(url, {
    method: "POST",
    headers: { Authorization: `Bearer ${process.env.WHATSAPP_TOKEN}`, "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err?.error?.message ?? `WhatsApp ${res.status}`);
  }
}

async function sendEmail(to: string[], subject: string, text: string) {
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify({ from: process.env.ALERT_EMAIL_FROM || "alerts@example.com", to, subject, text }),
  });
  if (!res.ok) throw new Error(`Email ${res.status}: ${await res.text()}`);
}

/**
 * Store an alert (respecting the cooldown) and deliver it.
 * - WhatsApp: only when ENABLE_WHATSAPP=true (simulated if its keys are missing).
 * - Email: only when RESEND_API_KEY is set; otherwise skipped.
 * The alert is always stored, so it always shows in the dashboard.
 */
export async function fireAlert(
  video: TrackedVideo,
  type: string,
  message: string,
  opts: { force?: boolean; summaryForTemplate?: string } = {},
): Promise<{ id: number; channels: string[] } | null> {
  const settings = await getSettings();
  if (!opts.force) {
    const last = await lastAlertOfType(video.id, type);
    if (last && Date.now() - new Date(last.created_at).getTime() < settings.alert_cooldown_minutes * 60_000) return null;
  }
  const id = await insertAlert(video.id, type, message);
  const channels: string[] = [];

  const phones = whatsappEnabled()
    ? [...new Set([video.whatsapp_to, ...settings.whatsapp_recipients].filter(Boolean).map((p) => normalizePhone(p!)))]
    : [];
  for (const phone of phones) {
    if (!whatsappConfigured()) {
      channels.push(`whatsapp-simulated:+${phone}`);
      console.info(`[alert] WhatsApp (simulated) to +${phone}: ${message}`);
      continue;
    }
    try {
      await sendWhatsApp(phone, message, {
        brand: video.brand || "Brand",
        summary: opts.summaryForTemplate ?? message,
        title: video.title,
        link: dashboardLink(video.id),
      });
      channels.push(`whatsapp:+${phone}`);
    } catch (e) {
      channels.push(`whatsapp-failed:+${phone}`);
      console.error("[alert] WhatsApp failed", e);
    }
  }

  const emails = emailConfigured() ? settings.email_recipients : [];
  if (emails.length) {
    {
      try {
        await sendEmail(settings.email_recipients, `${video.brand || BRAND.agency} alert: ${video.title}`, message);
        channels.push(...settings.email_recipients.map((e) => `email:${e}`));
      } catch (e) {
        channels.push("email-failed");
        console.error("[alert] email failed", e);
      }
    }
  }
  if (!channels.length) channels.push("dashboard-only");
  await setAlertChannels(id, channels);
  return { id, channels };
}
