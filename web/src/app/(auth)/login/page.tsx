import type { Metadata } from "next";
import { LoginForm } from "@/components/LoginForm";
import { safeNextPath } from "@/lib/validators/auth";
import type { SearchParams } from "@/lib/validators/search-params";

export const metadata: Metadata = { title: "Sign in · EFDA Import Permits Explorer" };

export default async function LoginPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  return (
    <main className="flex min-h-screen items-center justify-center p-6">
      <LoginForm nextPath={safeNextPath((await searchParams).next)} />
    </main>
  );
}
