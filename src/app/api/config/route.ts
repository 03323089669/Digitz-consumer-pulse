import { publicFeatures } from "@/lib/features";
import { json } from "@/lib/http";

export const dynamic = "force-dynamic";

/** Which features are switched on. Booleans only; never returns keys. */
export async function GET() {
  return json({ features: publicFeatures() });
}
