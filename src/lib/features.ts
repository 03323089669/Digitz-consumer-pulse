/**
 * Feature switches read from the environment at runtime (restart the server after changing).
 * Meta (Instagram/Facebook) and WhatsApp are OFF unless explicitly set to "true";
 * their code stays in place so they can be switched back on later.
 */
export const metaEnabled = () => process.env.ENABLE_META === "true";
export const whatsappEnabled = () => process.env.ENABLE_WHATSAPP === "true";

/** Safe to send to the browser: booleans only, no keys. */
export function publicFeatures() {
  return {
    meta: metaEnabled(),
    whatsapp: whatsappEnabled(),
    email: !!process.env.RESEND_API_KEY,
    ai: !!process.env.GROQ_API_KEY,
    youtube: !!process.env.YOUTUBE_API_KEY,
  };
}
export type PublicFeatures = ReturnType<typeof publicFeatures>;
