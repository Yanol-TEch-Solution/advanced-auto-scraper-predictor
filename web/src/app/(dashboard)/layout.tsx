import type { ReactNode } from "react";
import { getMeAction } from "@/actions/auth.actions";
import { AppShell } from "@/components/AppShell";
import { Failure } from "@/components/Failure";
import { requireSession } from "@/lib/require-session";

export default async function DashboardLayout({ children }: { children: ReactNode }) {
  const me = requireSession(await getMeAction());
  if (!me.ok) return <Failure error={me.error} />;
  return <AppShell user={me.data}>{children}</AppShell>;
}
