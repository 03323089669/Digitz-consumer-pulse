import type { NextRequest } from "next/server";
import { json, safe } from "@/lib/http";
import { removeAccount } from "@/lib/repo";

export const dynamic = "force-dynamic";

export const DELETE = safe(async (_req: NextRequest, { params }: { params: Promise<{ id: string }> }) => {
  const { id } = await params;
  await removeAccount(decodeURIComponent(id));
  return json({ ok: true });
});
