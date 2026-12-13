import type { Metadata } from "next";
import { SiteHeader } from "@/components/site-header";
import { SiteFooter } from "@/components/site-footer";

export const metadata: Metadata = {
  title: "About",
  description: "Early-stage India-based applied-AI technology venture.",
};

export default function AboutPage() {
  return (
    <>
      <SiteHeader />
      <main id="main" className="bg-background">
        <div className="mx-auto max-w-6xl px-4 py-16 sm:px-6 sm:py-20">
          <h1 className="font-serif text-3xl font-bold text-foreground sm:text-4xl">
            About TriAiiag.
          </h1>
          <p className="mt-6 max-w-3xl text-lg leading-relaxed text-muted-foreground">
            TriAiiag is an early-stage, India-based applied-AI technology
            venture. We build practical systems for agriculture and the
            physical world — one flagship software initiative, a set of
            research programmes, and the internal AI engineering that supports
            both.
          </p>

          <div className="mt-10 max-w-3xl rounded-xl border border-border bg-surface p-6">
            <h2 className="font-serif text-lg font-bold text-foreground">
              TriAiiag, Jayeone OS, Jayeone Farms
            </h2>
            <p className="mt-3 text-sm leading-relaxed text-muted-foreground">
              TriAiiag is the venture; Jayeone OS is its software initiative;
              Jayeone Farms is its commerce context — this site is the
              venture&apos;s, not the storefront.
            </p>
          </div>

          <div className="mt-10 max-w-3xl">
            <h2 className="font-serif text-lg font-bold text-foreground">
              How we work
            </h2>
            <p className="mt-3 text-sm leading-relaxed text-muted-foreground">
              Claims on this site are labelled as work in development,
              research, or internal engineering — nothing is presented as a
              shipped product, and limits are stated wherever verification is
              pending.
            </p>
          </div>

          {/* Company facts (registered name, registration stage, public
              location, team/leadership) render only once owner-verified facts
              exist (register rows B1/B18/B19). Nothing is rendered in the
              meantime — no placeholders. */}
        </div>
      </main>
      <SiteFooter />
    </>
  );
}
