import { aiConfigured } from "./ai/groq";
import { fillHours, languageMix, moments, pct, sentimentTotals, spikeHours, themeCounts, totals, windowCounts } from "./metrics";
import { countComments, countHeuristic, countUnanalyzed, getInsights, getVideo, hourlyMetrics, recentAlerts, recentComments, topNegativeComments } from "./repo";
import type { DashboardData } from "./types";

/** Everything the video dashboard needs, in one payload. */
export async function buildDashboard(videoId: string): Promise<DashboardData | null> {
  const video = await getVideo(videoId);
  if (!video) return null;

  const now = new Date();
  const dayAgo = new Date(now.getTime() - 86400_000);
  const hourAgo = new Date(now.getTime() - 3600_000);
  const twoHoursAgo = new Date(now.getTime() - 2 * 3600_000);

  // "Change vs previous period": cumulative figures now vs as they stood 24 hours ago,
  // and new comments in the last hour vs the hour before.
  const [all, before, lastHour, prevHour] = await Promise.all([
    totals(videoId),
    totals(videoId, dayAgo),
    windowCounts(videoId, hourAgo, now),
    windowCounts(videoId, twoHoursAgo, hourAgo),
  ]);

  const hourly = fillHours(await hourlyMetrics(videoId), now);
  const alerts = await recentAlerts(videoId, 10);
  const active = alerts.find((a) => !a.resolved_at && now.getTime() - new Date(a.created_at).getTime() < 6 * 3600_000) ?? null;
  const insights = await getInsights(videoId);

  return {
    video,
    kpis: {
      analyzed: { value: all.analyzed, previous: before.analyzed },
      positivePct: {
        value: pct(all.positive, all.analyzed),
        previous: before.analyzed ? pct(before.positive, before.analyzed) : null,
      },
      negativePct: {
        value: pct(all.negative, all.analyzed),
        previous: before.analyzed ? pct(before.negative, before.analyzed) : null,
      },
      lastHour: { value: lastHour.total, previous: prevHour.total },
    },
    hourly,
    spikes: spikeHours(hourly),
    sentimentTotals: sentimentTotals(all),
    languageMix: await languageMix(videoId),
    themes: await themeCounts(videoId),
    moments: await moments(videoId),
    comments: await recentComments(videoId, 400),
    topNegative: await topNegativeComments(videoId, 5),
    insights: insights ? { ...insights, crisis: !!active } : null,
    activeAlert: active,
    recentAlerts: alerts,
    pendingAnalysis: await countUnanalyzed(videoId),
    aiConfigured: aiConfigured(),
    totalComments: await countComments(videoId),
    keywordLabelled: await countHeuristic(videoId),
  };
}
