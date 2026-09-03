"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { signOut } from "next-auth/react";
import { ThemeToggle } from "./ThemeToggle";

const LINKS = [
  { href: "/", label: "Dashboard" },
  { href: "/analytics", label: "Analytics" },
  { href: "/options", label: "Options" },
  { href: "/tax", label: "Tax" },
  { href: "/calendar", label: "Calendar" },
  { href: "/import", label: "Import" },
  { href: "/trades", label: "Trades" },
  { href: "/settings", label: "Settings" },
];

export function NavBar({ authEnabled }: { authEnabled: boolean }) {
  const pathname = usePathname();

  const isActive = (href: string) =>
    href === "/" ? pathname === "/" : pathname.startsWith(href);

  return (
    <header className="sticky top-0 z-10 border-b border-border bg-surface/90 backdrop-blur">
      <div className="mx-auto flex max-w-6xl items-center gap-2 px-4 py-3">
        <Link href="/" className="mr-2 flex items-center gap-2 font-semibold">
          <span className="text-lg">📈</span>
          <span className="hidden sm:inline">Savings Tracker</span>
        </Link>
        <nav className="flex flex-1 items-center gap-1 overflow-x-auto">
          {LINKS.map((l) => (
            <Link
              key={l.href}
              href={l.href}
              className={`whitespace-nowrap rounded-md px-3 py-1.5 text-sm font-medium transition-colors ${
                isActive(l.href)
                  ? "bg-primary text-primary-foreground"
                  : "text-muted hover:bg-border/60 hover:text-foreground"
              }`}
            >
              {l.label}
            </Link>
          ))}
        </nav>
        <ThemeToggle />
        {authEnabled && (
          <button
            onClick={() => signOut({ callbackUrl: "/" })}
            className="whitespace-nowrap rounded-md px-3 py-1.5 text-sm font-medium text-muted hover:bg-border/60 hover:text-foreground"
          >
            Log out
          </button>
        )}
      </div>
    </header>
  );
}
