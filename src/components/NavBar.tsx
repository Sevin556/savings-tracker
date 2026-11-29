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
      <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-2 px-4 py-2 lg:flex-nowrap">
        <Link href="/" className="mr-auto flex items-center gap-2 font-semibold tracking-tight lg:mr-3">
          <span aria-hidden="true" className="flex h-8 w-8 items-end justify-center gap-0.5 rounded-lg bg-primary pb-2 text-primary-foreground">
            <i className="h-2 w-1 rounded-sm bg-current" /><i className="h-3 w-1 rounded-sm bg-current" /><i className="h-4 w-1 rounded-sm bg-current" />
          </span>
          Savings Tracker
        </Link>
        <nav aria-label="Main navigation" className="order-last flex w-full items-center gap-1 overflow-x-auto lg:order-none lg:w-auto lg:flex-1">
          {LINKS.map((l) => (
            <Link
              key={l.href}
              href={l.href}
              aria-current={isActive(l.href) ? "page" : undefined}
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
