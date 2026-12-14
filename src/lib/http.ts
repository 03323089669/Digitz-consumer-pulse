import { NextResponse } from "next/server";

export function json(data: unknown, status = 200) {
  return NextResponse.json(data, { status, headers: { "Cache-Control": "no-store" } });
}

export function errorJson(message: string, status = 400) {
  return json({ error: message }, status);
}

/** Wrap a handler so unexpected errors become a friendly JSON 500. */
export function safe<A extends unknown[]>(fn: (...args: A) => Promise<Response>) {
  return async (...args: A): Promise<Response> => {
    try {
      return await fn(...args);
    } catch (err) {
      console.error("[api]", err);
      return errorJson("Something went wrong on our side. Please try again in a moment.", 500);
    }
  };
}
