import type { ReactNode } from "react";
import { getMeAction } from "@/actions/auth.actions";
import { AppShell } from "@/components/AppShell";
import { Failure } from "@/components/Failure";
import { requireSession } from "@/lib/require-session";
import { hasRole } from "@/lib/types";

export default async function AdminLayout({ children }: { children: ReactNode }) {
  const me = requireSession(await getMeAction());
  if (!me.ok) return <Failure error={me.error} />;
  const denied = { code: "FORBIDDEN", message: "Administration is open to data scientists and administrators." };
  return (
    <AppShell user={me.data}>
      {hasRole(me.data.role, "DATA_SCIENTIST") ? children : <Failure error={denied} />}
    </AppShell>
  );
}
