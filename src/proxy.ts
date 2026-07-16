import { type NextRequest } from "next/server";
import { updateSession } from "@/lib/supabase/middleware";

// Next 16 renamed the "middleware" convention to "proxy". Same idea: this runs
// before matched routes to refresh the auth session and guard app pages.
export default async function proxy(request: NextRequest) {
  return await updateSession(request);
}

export const config = {
  // Skip Next internals, static assets, and /api routes. API routes do their
  // own auth (the CloudMailin webhook uses a shared secret, not a login
  // session), so they must not be redirected to /login.
  matcher: [
    "/((?!api|_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)",
  ],
};
