import { LogOut } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { logoutAction } from "@/actions/auth.actions";
import { NavLinks } from "@/components/NavLinks";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { hasRole, type User } from "@/lib/types";

/** Header and page frame of every signed-in page. */
export function AppShell({ user, children }: { user: User; children: ReactNode }) {
  const links = [
    { href: "/", label: "Permits" },
    { href: "/analytics/overview", label: "Overview & Rankings" },
    { href: "/analytics/geography", label: "Geography & Flows" },
    { href: "/analytics/trends", label: "Hierarchy & Trends" },
    { href: "/analytics/pricing", label: "Pricing & Distributions" },
    ...(hasRole(user.role, "DATA_SCIENTIST")
      ? [
          { href: "/admin/users", label: "Users" },
          { href: "/admin/audit", label: "Audit Log" },
        ]
      : []),
  ];
  return (
    <>
      <header className="sticky top-0 z-30 border-b bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/60">
        <div className="mx-auto flex max-w-[1600px] flex-wrap items-center justify-between gap-x-6 gap-y-2 px-6 py-3">
          <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
            <Link href="/" className="flex items-center gap-3">
              <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-primary text-sm font-bold text-primary-foreground">
                EF
              </div>
              <span className="text-base font-semibold tracking-tight">EFDA Import Permits Explorer</span>
            </Link>
            <NavLinks links={links} />
          </div>
          <div className="flex items-center gap-3 text-xs">
            <span className="text-muted-foreground">{user.email}</span>
            <Badge variant="secondary">{user.role.replace("_", " ")}</Badge>
            <form action={logoutAction}>
              <Button type="submit" variant="outline" size="sm">
                <LogOut /> Sign out
              </Button>
            </form>
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-[1600px] px-6 py-6">{children}</main>
    </>
  );
}
