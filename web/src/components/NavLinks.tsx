"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { buttonVariants } from "@/components/ui/button";

/** The pages that share the same filters. */
const isAnalytics = (path: string) => /^\/(analytics|globe|tradeflow|medicines|medical-devices)(\/|$)/.test(path);
const SHARED_FILTERS = ["from", "to", "submodule", "country"];

export function NavLinks({ links }: { links: { href: string; label: string }[] }) {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  // Going from one analytics page to another keeps the filters.
  const filters = new URLSearchParams([...searchParams].filter(([key]) => SHARED_FILTERS.includes(key)));
  const suffix = isAnalytics(pathname) && filters.size > 0 ? `?${filters}` : "";
  return (
    <nav aria-label="Main" className="flex flex-wrap items-center gap-1">
      {links.map(({ href, label }) => {
        const isActive = href === "/" ? pathname === "/" || pathname.startsWith("/permits") : pathname.startsWith(href);
        return (
          <Link
            key={href}
            href={isAnalytics(href) ? href + suffix : href}
            aria-current={isActive ? "page" : undefined}
            className={buttonVariants({ variant: isActive ? "default" : "ghost" })}
          >
            {label}
          </Link>
        );
      })}
    </nav>
  );
}
