import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "TriAiiag | The Enterprise AI Orchestrator",
  description: "Route, secure, and scale your LLM infrastructure. Built for developers who need mathematically secure agent loops.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="antialiased selection:bg-primary/30">
        {children}
      </body>
    </html>
  );
}
