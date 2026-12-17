"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";
import { ThemeToggle } from "./Preferences";
import s from "./Shell.module.css";

/**
 * The main links, with a persistent marker on the current one.
 *
 * Wide screens show every link inline. Below 700px Dashboard and History stay
 * visible and the rest move into a native disclosure, so the primary routes are
 * always one tap away.
 */
const PRIMARY = [
  { href: "/dashboard", label: "Dashboard" },
  { href: "/history", label: "History" },
] as const;
const SECONDARY = [
  { href: "/support", label: "Help" },
  { href: "/faq", label: "What to expect" },
  { href: "/settings", label: "Settings" },
  { href: "/privacy", label: "Privacy" },
] as const;

export function NavLinks() {
  const pathname = usePathname() ?? "";
  const more = useRef<HTMLDetailsElement>(null);
  const current = (href: string) => pathname === href || pathname.startsWith(`${href}/`);

  // The disclosure closes when the route changes, on Escape, and on a press outside it.
  useEffect(() => { if (more.current) more.current.open = false; }, [pathname]);
  useEffect(() => {
    const close = (event: Event) => {
      const menu = more.current;
      if (!menu?.open) return;
      if (event instanceof KeyboardEvent) {
        if (event.key !== "Escape") return;
        menu.open = false;
        menu.querySelector("summary")?.focus();
      } else if (!menu.contains(event.target as Node)) menu.open = false;
    };
    document.addEventListener("keydown", close);
    document.addEventListener("pointerdown", close);
    return () => {
      document.removeEventListener("keydown", close);
      document.removeEventListener("pointerdown", close);
    };
  }, []);

  return (
    <div className={s.links}>
      {PRIMARY.map((link) => (
        <Link key={link.href} href={link.href} aria-current={current(link.href) ? "page" : undefined}>{link.label}</Link>
      ))}
      <Link className={s.wide} href="/support" aria-current={current("/support") || current("/faq") ? "page" : undefined}>Help</Link>
      <details ref={more} className={s.more}>
        <summary>More</summary>
        <div className={s.menu}>
          {SECONDARY.map((link) => (
            <Link key={link.href} href={link.href} aria-current={current(link.href) ? "page" : undefined}>{link.label}</Link>
          ))}
          <ThemeToggle />
        </div>
      </details>
    </div>
  );
}
