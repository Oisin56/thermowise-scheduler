"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { signOut } from "@/app/auth/actions";

const TABS = [
  { href: "/inbox", label: "Inbox", badge: true },
  { href: "/jobs", label: "Jobs" },
  { href: "/map", label: "Map" },
  { href: "/calendar", label: "Calendar" },
  { href: "/settings", label: "Settings" },
] as const;

export function AppHeader({ inboxCount }: { inboxCount: number }) {
  const pathname = usePathname();

  return (
    <header className="appbar">
      <Link href="/jobs" className="brand">
        <div className="dot" />
        <h1>
          Thermo<span>wise</span> · Scheduler
        </h1>
      </Link>
      <nav className="mainnav">
        {TABS.map((t) => {
          const active = pathname === t.href || pathname.startsWith(t.href + "/");
          return (
            <Link
              key={t.href}
              href={t.href}
              className={active ? "active" : undefined}
            >
              {t.label}
              {"badge" in t && t.badge && inboxCount > 0 && (
                <span className="badge">{inboxCount}</span>
              )}
            </Link>
          );
        })}
        <form action={signOut}>
          <button className="signout" type="submit">
            Sign out
          </button>
        </form>
      </nav>
    </header>
  );
}
