import type { NextRequest } from "next/server";
import { z } from "zod";
import { aiConfigured, CLASSIFY_MODEL, INSIGHTS_MODEL } from "@/lib/ai/groq";
import { emailConfigured, whatsappConfigured } from "@/lib/alerts";
import { usingEmbeddedDb } from "@/lib/db";
import { publicFeatures } from "@/lib/features";
import { errorJson, json, safe } from "@/lib/http";
import { getSettings, listAccounts, saveSettings } from "@/lib/repo";

export const dynamic = "force-dynamic";

export const GET = safe(async () => {
  return json({
    settings: await getSettings(),
    accounts: await listAccounts(),
    // Only booleans/names leave the server, never keys.
    integrations: {
      youtube: !!process.env.YOUTUBE_API_KEY,
      instagramApp: !!(process.env.META_APP_ID && process.env.META_APP_SECRET),
      ai: aiConfigured(),
      classifyModel: CLASSIFY_MODEL(),
      insightsModel: INSIGHTS_MODEL(),
      whatsapp: whatsappConfigured(),
      whatsappTemplate: process.env.WHATSAPP_TEMPLATE_NAME || null,
      email: emailConfigured(),
      database: usingEmbeddedDb() ? "embedded (PGlite)" : "PostgreSQL",
    },
    features: publicFeatures(),
  });
});

const phone = z.string().trim().regex(/^\+?[\d\s-]{10,16}$/, "Phone numbers should look like +92 300 1234567");
const Body = z.object({
  negative_share_threshold: z.number().min(0.05).max(0.95),
  volume_multiplier: z.number().min(1.2).max(20),
  window_hours: z.number().int().min(1).max(24),
  min_comments_for_alert: z.number().int().min(1).max(1000),
  alert_cooldown_minutes: z.number().int().min(10).max(1440),
  whatsapp_recipients: z.array(phone).max(10),
  email_recipients: z.array(z.string().trim().email("Check the email addresses")).max(10),
});

export const PUT = safe(async (req: NextRequest) => {
  const parsed = Body.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return errorJson(parsed.error.issues[0]?.message ?? "Invalid settings");
  await saveSettings(parsed.data);
  return json({ ok: true, settings: await getSettings() });
});
