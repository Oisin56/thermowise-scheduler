import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { supabaseConfigured } from "@/lib/env";
import { getInboxCount } from "@/lib/data";
import { AppHeader } from "@/components/AppHeader";

export default async function AppLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  let inboxCount = 0;

  if (supabaseConfigured()) {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) redirect("/login");

    try {
      inboxCount = await getInboxCount();
    } catch {
      inboxCount = 0;
    }
  }

  return (
    <>
      <AppHeader inboxCount={inboxCount} />
      <main>{children}</main>
    </>
  );
}
