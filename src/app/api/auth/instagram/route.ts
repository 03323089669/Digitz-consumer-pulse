import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { igRedirectUri as redirectUri } from "@/lib/adapters/instagram";

import { metaEnabled } from "@/lib/features";

export const dynamic = "force-dynamic";

/** Start the Meta OAuth flow so the client can connect THEIR OWN Instagram business account. */
export async function GET() {
  if (!metaEnabled()) return new Response("Instagram is switched off (ENABLE_META=false).", { status: 404 });
  const appId = process.env.META_APP_ID;
  if (!appId || !process.env.META_APP_SECRET) {
    return NextResponse.redirect(
      new URL("/settings?ig_error=Instagram+app+is+not+configured+on+the+server+(META_APP_ID%2FMETA_APP_SECRET)", process.env.APP_BASE_URL || "http://localhost:3000"),
    );
  }
  const state = crypto.randomBytes(16).toString("hex");
  const url = new URL(`https://www.facebook.com/${process.env.META_GRAPH_VERSION || "v23.0"}/dialog/oauth`);
  url.searchParams.set("client_id", appId);
  url.searchParams.set("redirect_uri", redirectUri());
  url.searchParams.set("state", state);
  url.searchParams.set("response_type", "code");
  url.searchParams.set(
    "scope",
    "instagram_basic,instagram_manage_comments,pages_show_list,pages_read_engagement,business_management",
  );
  const res = NextResponse.redirect(url);
  res.cookies.set("ig_oauth_state", state, { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", maxAge: 600, path: "/" });
  return res;
}
