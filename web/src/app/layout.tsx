import type { Metadata } from "next";
import type { ReactNode } from "react";
import "./globals.css";

export const metadata: Metadata = {
  title: "EFDA Import Permits Explorer",
  description: "Analytics and full record explorer for EFDA import permits",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body className="min-h-screen bg-muted/30 text-foreground antialiased">{children}</body>
    </html>
  );
}
