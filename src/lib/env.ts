// Central place to read environment variables and report — in plain English —
// which ones are still missing. Nothing here throws, so the app always boots;
// screens use these helpers to show a friendly "add your keys" notice instead
// of crashing.

export const env = {
  supabaseUrl: process.env.NEXT_PUBLIC_SUPABASE_URL ?? "",
  supabaseAnonKey: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "",
  supabaseServiceRoleKey: process.env.SUPABASE_SERVICE_ROLE_KEY ?? "",
  anthropicApiKey: process.env.ANTHROPIC_API_KEY ?? "",
  // Mapbox token is the one browser-side secret, so expose it explicitly.
  mapboxToken: process.env.NEXT_PUBLIC_MAPBOX_TOKEN ?? "",
  cloudmailinWebhookSecret: process.env.CLOUDMAILIN_WEBHOOK_SECRET ?? "",
};

export type MissingKey = {
  name: string;
  description: string;
};

/** Keys needed just to log in and use the core app (jobs, settings). */
export function missingSupabaseKeys(): MissingKey[] {
  const missing: MissingKey[] = [];
  if (!env.supabaseUrl)
    missing.push({
      name: "NEXT_PUBLIC_SUPABASE_URL",
      description: "Your Supabase project URL",
    });
  if (!env.supabaseAnonKey)
    missing.push({
      name: "NEXT_PUBLIC_SUPABASE_ANON_KEY",
      description: "Your Supabase anon/public key",
    });
  return missing;
}

export function supabaseConfigured(): boolean {
  return missingSupabaseKeys().length === 0;
}

export function anthropicConfigured(): boolean {
  return env.anthropicApiKey.length > 0;
}

export function mapboxConfigured(): boolean {
  return env.mapboxToken.length > 0;
}

/** Service role is needed server-side to write jobs during extraction/approval. */
export function serviceRoleConfigured(): boolean {
  return env.supabaseServiceRoleKey.length > 0;
}

/** CloudMailin webhook needs a shared secret to authenticate incoming requests. */
export function cloudmailinConfigured(): boolean {
  return env.cloudmailinWebhookSecret.length > 0;
}
