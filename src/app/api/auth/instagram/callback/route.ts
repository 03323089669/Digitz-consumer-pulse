import { NextResponse, type NextRequest } from "next/server";
import { graphBase, igRedirectUri as redirectUri } from "@/lib/adapters/instagram";
import { saveAccount } from "@/lib/repo";

import { metaEnabled } from "@/lib/features";

export const dynamic = "force-dynamic";

function back(req: NextRequest, params: Record<string, string>) {
  const url = new URL("/settings", process.env.APP_BASE_URL || req.nextUrl.origin);
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
  const res = NextResponse.redirect(url);
  res.cookies.delete("ig_oauth_state");
  return res;
}

async function getJson(url: string) {
  const res = await fetch(url, { cache: "no-store" });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(body?.error?.message ?? `Meta API ${res.status}`);
  return body;
}

/** OAuth callback: exchange code → long-lived token → pages → linked Instagram business accounts. */
export async function GET(req: NextRequest) {
  if (!metaEnabled()) return new Response("Instagram is switched off (ENABLE_META=false).", { status: 404 });
  const code = req.nextUrl.searchParams.get("code");
  const state = req.nextUrl.searchParams.get("state");
  const denied = req.nextUrl.searchParams.get("error_description");
  if (denied) return back(req, { ig_error: denied });
  if (!code || !state || state !== req.cookies.get("ig_oauth_state")?.value) {
    return back(req, { ig_error: "Connection expired or was tampered with. Please try again." });
  }
  const id = process.env.META_APP_ID!;
  const secret = process.env.META_APP_SECRET!;
  try {
    const short = await getJson(
      `${graphBase()}/oauth/access_token?${new URLSearchParams({ client_id: id, client_secret: secret, redirect_uri: redirectUri(), code })}`,
    );
    const long = await getJson(
      `${graphBase()}/oauth/access_token?${new URLSearchParams({ grant_type: "fb_exchange_token", client_id: id, client_secret: secret, fb_exchange_token: short.access_token })}`,
    );
    const pages = await getJson(
      `${graphBase()}/me/accounts?${new URLSearchParams({ fields: "name,access_token,instagram_business_account{id,username}", access_token: long.access_token, limit: "100" })}`,
    );
    let connected = 0;
    for (const p of pages.data ?? []) {
      const ig = p.instagram_business_account;
      if (!ig?.id) continue;
      // Page tokens obtained from a long-lived user token do not expire.
      await saveAccount({ platform: "instagram", externalId: ig.id, username: ig.username ?? p.name, token: p.access_token, expiresAt: null });
      connected++;
    }
    if (!connected) {
      return back(req, { ig_error: "No Instagram business or creator account is linked to the Facebook Pages you shared." });
    }
    return back(req, { ig_connected: String(connected) });
  } catch (e) {
    return back(req, { ig_error: e instanceof Error ? e.message : "Instagram connection failed" });
  }
}
