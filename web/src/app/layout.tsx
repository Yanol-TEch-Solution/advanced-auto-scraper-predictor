import type { Metadata } from "next";
import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import "./globals.css";

export const metadata: Metadata = {
  title: "EFDA Import Permits Explorer",
  description: "Analytics & full record explorer for 30,654+ EFDA Import Permits",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="min-h-screen bg-muted/30 text-foreground antialiased">
        <header className="sticky top-0 z-30 border-b bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/60">
          <div className="mx-auto flex max-w-[1600px] items-center justify-between px-6 py-3.5">
            <Link href="/" className="flex items-center gap-3">
              <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-primary text-sm font-bold text-primary-foreground">
                EF
              </div>
              <div>
                <h1 className="text-base font-semibold tracking-tight">
                  EFDA Import Permits Explorer
                </h1>
                <p className="text-xs text-muted-foreground">
                  PostgreSQL Live Intelligence &amp; Audit Portal
                </p>
              </div>
            </Link>
           
          </div>
        </header>
        <main className="mx-auto max-w-[1600px] px-6 py-6">{children}</main>
      </body>
    </html>
  );
}
