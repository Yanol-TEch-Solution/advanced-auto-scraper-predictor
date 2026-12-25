"use client";

import { usePathname, useSearchParams } from "next/navigation";
import { useEffect, useRef } from "react";
import { recordVisitAction } from "@/actions/visit.actions";

/** Records every page that is opened, with its filters. Shown to administrators in the audit log. */
export function VisitTracker() {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const lastRef = useRef("");

  useEffect(() => {
    const url = `${pathname}?${searchParams}`;
    if (lastRef.current === url) return;
    lastRef.current = url;
    // A visit that cannot be recorded must not disturb the page.
    recordVisitAction({ path: pathname, query: Object.fromEntries(searchParams) }).catch(() => {});
  }, [pathname, searchParams]);

  return null;
}
