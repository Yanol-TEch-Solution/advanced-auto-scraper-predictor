import Link from "next/link";
import type { ReactNode } from "react";
import type { EntityKind } from "@/lib/types";

/** Links a name to its 360° profile. Plain text without an ID, or for a role that may not open profiles. */
export function EntityLink({ kind, id, children }: { kind: EntityKind; id: number | null; children: ReactNode }) {
  if (id === null) return <>{children}</>;
  return (
    <Link href={`/entities/${kind}/${id}`} prefetch={false} className="underline-offset-4 hover:underline">
      {children}
    </Link>
  );
}
