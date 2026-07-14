import { createServerClient } from "@supabase/ssr";
import { createClient as createSupabaseClient } from "@supabase/supabase-js";
import { cookies } from "next/headers";
import { env } from "@/lib/env";

// Server-side Supabase client bound to the request's cookies. Respects the
// logged-in user's session and Row Level Security.
export async function createClient() {
  const cookieStore = await cookies();

  return createServerClient(env.supabaseUrl, env.supabaseAnonKey, {
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        try {
          cookiesToSet.forEach(({ name, value, options }) =>
            cookieStore.set(name, value, options),
          );
        } catch {
          // Called from a Server Component where cookies can't be written.
          // Safe to ignore — the middleware refreshes the session cookie.
        }
      },
    },
  });
}

// Admin client using the service_role key. SERVER ONLY. Bypasses RLS — use it
// only in trusted server routes (e.g. writing jobs during email extraction).
export function createAdminClient() {
  return createSupabaseClient(env.supabaseUrl, env.supabaseServiceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}
