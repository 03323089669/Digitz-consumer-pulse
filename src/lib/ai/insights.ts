import type { AnalyzedComment, InsightsPayload, Language, RecommendedAction, TrackedVideo } from "../types";
import { aiConfigured, chatJson, describeError, INSIGHTS_MODEL } from "./groq";
import { InsightsSchema } from "./schemas";

export interface InsightsInput {
  video: TrackedVideo;
  totals: { analyzed: number; positive: number; negative: number; neutral: number; mixed: number };
  themes: { theme: string; count: number; negative: number; positive: number }[];
  languageMix: Record<Language, number>;
  spike: { negativeChangePct: number; volumeChangePct: number; negativeShare: number; recentTotal: number; windowHours: number; topNegativeThemeInWindow: string | null };
  crisis: boolean;
  alertMessages: string[];
  moments: { second: number; count: number; negative: number }[];
  sampleNegatives: AnalyzedComment[];
  samplePositives: AnalyzedComment[];
  topNegative: AnalyzedComment[];
}

const SYSTEM = `You are a senior social listening analyst for Pakistani brands (FMCG, auto, fintech, fashion). Your readers are brand managers and PR heads who read English, Urdu and Roman Urdu.

From the aggregated comment analysis you receive, produce:
1. alert_summary: ONE sentence (max 35 words) stating the situation on this video right now. If a crisis/alert is active, lead with it and name the driving theme.
2. actions: 3 to 6 recommended actions spread across these teams: "PR", "Creative", "Sales/After-sales", "Customer care". Each has a short imperative title and a 1-2 sentence explanation in plain English that a Roman-Urdu-speaking manager understands easily (short words, no jargon; you may quote the key Roman Urdu phrase customers use). Ground every action in the data given (themes, counts, video moments, quotes). Mark priority high only for issues that can damage the brand within days.
3. replies: for each comment in "reply_to", a polite, brand-safe reply draft in the SAME language and script as the comment (Roman Urdu stays Roman Urdu, Urdu script stays Urdu script). Acknowledge the issue, apologise where appropriate, move the conversation to a private channel (DM/helpline) without inventing phone numbers, order numbers, policies, discounts or facts. Never argue, never blame the customer, no legal admissions. Max 60 words. These are drafts for a human to review; they are never auto-posted.

Do not invent facts or numbers that are not in the input.

Respond with one JSON object and nothing else, exactly in this shape:
{"alert_summary":"...","actions":[{"team":"PR|Creative|Sales/After-sales|Customer care","title":"...","explanation":"...","priority":"high|medium|low"}],"replies":[{"comment_id":"<id from reply_to>","reply":"...","language":"roman_urdu|urdu|english|mixed"}]}`;

function compact(c: AnalyzedComment) {
  return {
    id: c.id,
    text: c.text.slice(0, 280),
    likes: c.likes,
    language: c.analysis?.language,
    themes: c.analysis?.themes,
    summary_en: c.analysis?.summary_en,
  };
}

export async function generateInsights(input: InsightsInput): Promise<{ payload: InsightsPayload; model: string; error?: string }> {
  if (!aiConfigured()) return { payload: heuristicInsights(input), model: "heuristic" };
  const model = INSIGHTS_MODEL();
  try {
    const data = {
      brand: input.video.brand || "(not specified)",
      competitors: input.video.competitors,
      video: { title: input.video.title, channel: input.video.channel, platform: input.video.platform },
      crisis_active: input.crisis,
      active_alerts: input.alertMessages,
      totals: input.totals,
      last_window: input.spike,
      top_themes: input.themes.slice(0, 10),
      language_mix: input.languageMix,
      video_moments_with_most_reactions: input.moments.slice(0, 8),
      // Kept small to fit Groq's free-tier tokens-per-minute limit.
      sample_negative_comments: input.sampleNegatives.slice(0, 15).map(compact),
      sample_positive_comments: input.samplePositives.slice(0, 8).map(compact),
      reply_to: input.topNegative.map(compact),
    };
    const parsed = await chatJson({
      model,
      system: SYSTEM,
      user: `Comment analysis data (JSON):
${JSON.stringify(data)}`,
      schema: InsightsSchema,
      maxTokens: 6000,
      reasoning: "medium",
    });
    const validIds = new Set(input.topNegative.map((c) => c.id));
    return {
      payload: {
        ...parsed,
        replies: parsed.replies.filter((r) => validIds.has(r.comment_id)),
        crisis: input.crisis,
        source: "ai",
      },
      model,
    };
  } catch (err) {
    return { payload: heuristicInsights(input), model: "heuristic", error: describeError(err) };
  }
}

// ── Template fallback (no API key / API failure) ────────────────────────────

const ACTION_LIBRARY: Record<string, RecommendedAction[]> = {
  Price: [
    { team: "Sales/After-sales", title: "Clarify price and value", explanation: "Many people say it is \"mehnga\". Share a clear price breakdown or a value pack, and brief retailers on the official price.", priority: "medium" },
  ],
  Quality: [
    { team: "Customer care", title: "Open a quality complaint line", explanation: "Quality complaints are rising. Reply to each with a DM invitation and log batch/lot numbers so QA can trace the issue.", priority: "high" },
  ],
  Service: [
    { team: "Sales/After-sales", title: "Escalate service complaints to dealers", explanation: "Customers say service is slow or rude. Share the worst cases with dealer managers today and follow up within 24 hours.", priority: "high" },
  ],
  Delivery: [
    { team: "Customer care", title: "Proactively update late orders", explanation: "People complain that orders have not arrived. Send status updates and post an honest timeline in a pinned comment.", priority: "medium" },
  ],
  "Product/Taste/Design": [
    { team: "Creative", title: "Answer product questions in the next post", explanation: "Viewers are talking about taste/design. Use their exact words in the next creative and fix any confusion the video caused.", priority: "low" },
  ],
  "Trust/Scam": [
    { team: "PR", title: "Publish an official scam warning", explanation: "People mention fraud or fake accounts. Post an official notice with verified channels and remind customers you never ask for OTP or PIN.", priority: "high" },
  ],
};

function langOf(c: AnalyzedComment): Language {
  return c.analysis?.language ?? "english";
}

function replyFor(c: AnalyzedComment, brand: string): string {
  const b = brand || "our team";
  switch (langOf(c)) {
    case "urdu":
      return `آپ کی رائے کا شکریہ، ہمیں اس تجربے پر افسوس ہے۔ براہ کرم ہمیں ڈائریکٹ میسج کریں تاکہ ${b} کی ٹیم فوری طور پر مسئلہ حل کر سکے۔`;
    case "roman_urdu":
    case "mixed":
      return `Aap ka feedback dene ka shukriya, humein is experience par afsos hai. Please humein DM karein taake ${b} team jald az jald aap ka masla hal kar sake.`;
    default:
      return `Thank you for sharing this, and we're sorry about your experience. Please send us a DM so the ${b} team can look into it and help you directly.`;
  }
}

export function heuristicInsights(input: InsightsInput): InsightsPayload {
  const negTheme = [...input.themes].sort((a, b) => b.negative - a.negative)[0];
  const posTheme = [...input.themes].sort((a, b) => b.positive - a.positive)[0];
  const negPct = input.totals.analyzed ? Math.round((input.totals.negative / input.totals.analyzed) * 100) : 0;
  const posPct = input.totals.analyzed ? Math.round((input.totals.positive / input.totals.analyzed) * 100) : 0;

  const alert_summary = input.crisis
    ? `Crisis alert: negative comments up ${input.spike.negativeChangePct}% in the last ${input.spike.windowHours} hours, driven mainly by ${input.spike.topNegativeThemeInWindow ?? negTheme?.theme ?? "general complaints"}.`
    : input.totals.analyzed === 0
      ? "Waiting for the first comments to be analyzed."
      : `No crisis detected: ${posPct}% positive vs ${negPct}% negative${negTheme && negTheme.negative ? `; watch ${negTheme.theme}` : ""}.`;

  const actions: RecommendedAction[] = [];
  for (const t of input.themes.filter((t) => t.negative > 0).sort((a, b) => b.negative - a.negative)) {
    const lib = ACTION_LIBRARY[t.theme];
    if (lib) actions.push(...lib);
    if (actions.length >= 3) break;
  }
  if (input.crisis) {
    actions.unshift({ team: "PR", title: "Prepare a holding statement", explanation: "Negative comments are spiking. Agree a short, calm public response within 2 hours and pause boosted spend on this video until it is reviewed.", priority: "high" });
  }
  const worstMoment = [...input.moments].sort((a, b) => b.negative - a.negative)[0];
  if (worstMoment && worstMoment.negative > 0) {
    const mm = `${Math.floor(worstMoment.second / 60)}:${String(worstMoment.second % 60).padStart(2, "0")}`;
    actions.push({ team: "Creative", title: `Review the moment at ${mm}`, explanation: `${worstMoment.negative} negative comments point to ${mm} in the video. Check that scene and consider an edit or a pinned clarification.`, priority: "medium" });
  }
  if (posTheme && posTheme.theme !== "Trust/Scam" && posTheme.positive > posTheme.negative * 1.5) {
    actions.push({ team: "Creative", title: `Amplify what people love: ${posTheme.theme}`, explanation: `Positive comments praise ${posTheme.theme}. Reuse those customer words in cut-downs and story posts.`, priority: "low" });
  }
  if (actions.length < 3) {
    actions.push({ team: "Customer care", title: "Reply to top questions", explanation: "Answer the most-liked questions and complaints publicly with a polite note, then move details to DM.", priority: "low" });
  }

  return {
    alert_summary,
    crisis: input.crisis,
    actions: actions.slice(0, 6),
    replies: input.topNegative.map((c) => ({ comment_id: c.id, reply: replyFor(c, input.video.brand), language: langOf(c) })),
    source: "heuristic",
  };
}
