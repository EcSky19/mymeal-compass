import "server-only";

/** Server-side configuration. Secrets never leave the server. */
export const env = {
  databaseUrl: process.env.DATABASE_URL ?? "",
  supabaseUrl: process.env.NEXT_PUBLIC_SUPABASE_URL ?? "",
  supabaseAnonKey: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "",
  supabaseServiceRoleKey: process.env.SUPABASE_SERVICE_ROLE_KEY ?? "",
  openaiApiKey: process.env.OPENAI_API_KEY ?? "",
  openaiModel: process.env.OPENAI_MODEL || "gpt-5.5",
  usdaApiKey: process.env.USDA_FDC_API_KEY ?? "",
  googleMapsApiKey: process.env.GOOGLE_MAPS_API_KEY ?? "",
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
  ai: () => Boolean(env.openaiApiKey),
  storage: () => Boolean(env.supabaseUrl && env.supabaseServiceRoleKey),
  usda: () => Boolean(env.usdaApiKey),
};
