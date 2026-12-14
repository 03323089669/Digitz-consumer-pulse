import { NextResponse, type NextRequest } from "next/server";

/**
 * Optional HTTP Basic auth for the whole app: set APP_BASIC_AUTH="user:password".
 * The cron endpoint uses its own CRON_SECRET and is excluded.
 */
export function proxy(req: NextRequest) {
  const creds = process.env.APP_BASIC_AUTH;
  if (!creds) return NextResponse.next();
  const header = req.headers.get("authorization") ?? "";
  if (header.startsWith("Basic ") && atob(header.slice(6)) === creds) return NextResponse.next();
  return new NextResponse("Authentication required", {
    status: 401,
    headers: { "WWW-Authenticate": 'Basic realm="Consumer Pulse"' },
  });
}

export const config = { matcher: ["/((?!api/cron|_next/static|_next/image|favicon.ico).*)"] };
