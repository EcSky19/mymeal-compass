import "server-only";

/** Server-side configuration. Secrets never leave the server. */
export const env = {
  databaseUrl: process.env.DATABASE_URL ?? "",
  supabaseUrl: process.env.NEXT_PUBLIC_SUPABASE_URL ?? "",
  supabaseAnonKey: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "",
  supabaseServiceRoleKey: process.env.SUPABASE_SERVICE_ROLE_KEY ?? "",
  /** Claude API (Anthropic). Everything AI-powered is optional and has a non-AI fallback. */
  anthropicApiKey: process.env.ANTHROPIC_API_KEY ?? "",
  anthropicModel: process.env.ANTHROPIC_MODEL || "claude-opus-5-5",
  usdaApiKey: process.env.USDA_FDC_API_KEY ?? "",
  googleMapsApiKey: process.env.GOOGLE_MAPS_API_KEY ?? "",
  /** Web Push (VAPID). Generate with `npx web-push generate-vapid-keys`. */
  vapidPublicKey: process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY ?? "",
  vapidPrivateKey: process.env.VAPID_PRIVATE_KEY ?? "",
  vapidSubject: process.env.VAPID_SUBJECT || "mailto:admin@example.com",
  /** Shared secret for scheduled jobs (/api/cron/*). */
  cronSecret: process.env.CRON_SECRET ?? "",
  /**
   * "supabase" (default) or "dev". Dev auth signs in with just an email and is
   * refused when NODE_ENV=production. Use it only against a local database.
   */
  authMode: (process.env.AUTH_MODE === "dev" ? "dev" : "supabase") as "dev" | "supabase",
};

export function assertDevAuthAllowed() {
  if (env.authMode === "dev" && process.env.NODE_ENV === "production") {
    throw new Error("AUTH_MODE=dev is not allowed in production");
  }
}

export const features = {
  ai: () => Boolean(env.anthropicApiKey),
  storage: () => Boolean(env.supabaseUrl && env.supabaseServiceRoleKey),
  usda: () => Boolean(env.usdaApiKey),
  push: () => Boolean(env.vapidPublicKey && env.vapidPrivateKey),
  storageReady: () => Boolean(env.supabaseUrl && env.supabaseServiceRoleKey),
};
