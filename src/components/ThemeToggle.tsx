"use client";

import { useEffect, useState } from "react";

export function ThemeToggle() {
  const [dark, setDark] = useState(false);

  useEffect(() => {
    setDark(document.documentElement.classList.contains("dark"));
  }, []);

  function toggle() {
    const el = document.documentElement;
    const next = !el.classList.contains("dark");
    el.classList.toggle("dark", next);
    try {
      localStorage.setItem("theme", next ? "dark" : "light");
    } catch {
      // ignore storage failures
    }
    setDark(next);
  }

  return (
    <button
      onClick={toggle}
      title="Toggle dark mode"
      aria-label="Toggle dark mode"
      className="rounded-md px-2 py-1.5 text-sm text-muted hover:bg-border/60 hover:text-foreground"
    >
      {dark ? "☀️" : "🌙"}
    </button>
  );
}
