"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { buttonVariants } from "@/components/ui/button";

export function NavLinks({ links }: { links: { href: string; label: string }[] }) {
  const pathname = usePathname();
  return (
    <nav aria-label="Main" className="flex items-center gap-1">
      {links.map(({ href, label }) => {
        const isActive = href === "/" ? pathname === "/" || pathname.startsWith("/permits") : pathname.startsWith(href);
        return (
          <Link
            key={href}
            href={href}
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
