"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { buttonVariants } from "@/components/ui/button";

const ANALYTICS = "/analytics/";
const SHARED_FILTERS = ["from", "to", "submodule", "country"];

export function NavLinks({ links }: { links: { href: string; label: string }[] }) {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  // Going from one analytics page to another keeps the filters.
  const filters = new URLSearchParams([...searchParams].filter(([key]) => SHARED_FILTERS.includes(key)));
  const suffix = pathname.startsWith(ANALYTICS) && filters.size > 0 ? `?${filters}` : "";
  return (
    <nav aria-label="Main" className="flex flex-wrap items-center gap-1">
      {links.map(({ href, label }) => {
        const isActive = href === "/" ? pathname === "/" || pathname.startsWith("/permits") : pathname.startsWith(href);
        return (
          <Link
            key={href}
            href={href.startsWith(ANALYTICS) ? href + suffix : href}
            aria-current={isActive ? "page" : undefined}
            className={buttonVariants({ variant: isActive ? "secondary" : "ghost", size: "sm" })}
          >
            {label}
          </Link>
        );
      })}
    </nav>
  );
}
