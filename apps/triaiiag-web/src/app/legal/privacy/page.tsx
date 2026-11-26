import type { Metadata } from "next";
import { SiteHeader } from "@/components/site-header";
import { SiteFooter } from "@/components/site-footer";

export const metadata: Metadata = {
  title: "Legal information",
  description: "",
  robots: { index: false, follow: false },
};

export default function LegalPrivacyPage() {
  return (
    <>
      <SiteHeader />
      <main id="main" className="bg-background">
        <div className="mx-auto max-w-6xl px-4 py-16 sm:px-6 sm:py-20">
          <h1 className="font-serif text-2xl font-bold text-foreground">
            Legal information
          </h1>
          <p className="mt-4 text-base text-muted-foreground">
            Legal information is being prepared.
          </p>
        </div>
      </main>
      <SiteFooter />
    </>
  );
}
