import type { Metadata } from "next";
import Link from "next/link";
import { SiteHeader } from "@/components/site-header";
import { SiteFooter } from "@/components/site-footer";
import { ContourMotif } from "@/components/contour-motif";
import { WorkflowDiagram } from "@/components/workflow-diagram";

export const metadata: Metadata = {
  title: "TriAiiag — Applied AI for agriculture and the physical world",
  description:
    "India-based venture building Jayeone OS and applied research in agriculture, geospatial intelligence and AI engineering.",
};

export default function Home() {
  return (
    <>
      <SiteHeader />
      <main id="main">
        {/* Hero */}
        <section className="relative overflow-hidden border-b border-border">
          <ContourMotif />
          <div className="relative mx-auto max-w-6xl px-4 py-20 sm:px-6 sm:py-28">
            <p className="text-xs font-semibold uppercase tracking-[0.18em] text-secondary">
              Applied AI · Agriculture
            </p>
            <h1 className="mt-4 max-w-3xl font-serif text-4xl font-bold leading-[1.15] text-foreground sm:text-5xl">
              Engineering practical AI for agriculture and the physical world.
            </h1>
            <p className="mt-6 max-w-2xl text-lg leading-relaxed text-muted-foreground">
              TriAiiag is an India-based technology venture developing
              agricultural systems, geospatial intelligence and applied AI
              engineering, with Jayeone OS as its flagship initiative.
            </p>
            <div className="mt-8">
              <Link
                href="#jayeone-os"
                className="inline-flex min-h-[44px] items-center rounded-md bg-primary px-6 py-2.5 text-sm font-semibold text-primary-foreground transition-colors hover:bg-primary-hover"
              >
                Explore our work
              </Link>
            </div>
            <ul className="mt-8 flex flex-wrap gap-3" aria-label="Status">
              <li className="pill pill--development">Jayeone OS — in development</li>
              <li className="pill pill--research">Research programmes — ongoing</li>
            </ul>
          </div>
        </section>

        {/* Flagship — Jayeone OS */}
        <section
          id="jayeone-os"
          aria-labelledby="flagship-heading"
          className="border-b border-border bg-surface"
        >
          <div className="mx-auto max-w-6xl px-4 py-16 sm:px-6 sm:py-20">
            <div className="flex flex-wrap items-center gap-3">
              <h2
                id="flagship-heading"
                className="font-serif text-2xl font-bold text-foreground sm:text-3xl"
              >
                Flagship — Jayeone OS
              </h2>
              <span className="pill pill--development">In development</span>
            </div>
            <p className="mt-5 max-w-3xl text-base leading-relaxed text-muted-foreground">
              Jayeone OS is our flagship software initiative: one system
              connecting farmers and customers through three cooperating parts
              — a farmer app, a customer app, and a web gateway. Farmers
              document crops and listings, AI assistance helps structure and
              review them, and customers browse and order through a governed
              store. It is in active engineering, designed India-first for
              Telugu-first interfaces, cash-on-delivery money handling, and
              low-bandwidth resilience.
            </p>
            <div className="mt-8 grid gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] lg:items-center">
              <WorkflowDiagram caption="Design direction — the intended workflow of Jayeone OS." />
              <div>
                <h3 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">
                  The workflow, in words
                </h3>
                <ol className="mt-3 list-decimal space-y-2 pl-5 text-sm leading-relaxed text-foreground">
                  <li>Farmer documentation — farmers record crops and produce.</li>
                  <li>AI assistance — entries are structured and reviewed with AI support.</li>
                  <li>Governed listing — listings pass checks before publication.</li>
                  <li>Customer commerce — customers browse and order.</li>
                  <li>Fulfilment — orders are delivered and settled.</li>
                </ol>
              </div>
            </div>
            <p className="mt-8">
              <Link
                href="/jayeone-os"
                className="inline-flex min-h-[44px] items-center text-sm font-semibold text-primary underline-offset-4 hover:underline"
              >
                Read more about Jayeone OS →
              </Link>
            </p>
          </div>
        </section>

        {/* Research */}
        <section
          aria-labelledby="research-heading"
          className="border-b border-border bg-background"
        >
          <div className="mx-auto max-w-6xl px-4 py-16 sm:px-6 sm:py-20">
            <h2
              id="research-heading"
              className="font-serif text-2xl font-bold text-foreground sm:text-3xl"
            >
              Research
            </h2>
            <p className="mt-3 max-w-2xl text-base text-muted-foreground">
              Applied research in agriculture and geospatial intelligence —
              each with its limits stated up front.
            </p>
            <div className="mt-8 grid gap-6 md:grid-cols-2">
              <article className="flex flex-col rounded-xl border border-border bg-surface p-6">
                <span className="pill pill--research self-start">Research</span>
                <h3 className="mt-4 font-serif text-lg font-bold text-foreground">
                  Multilayer farming intelligence
                </h3>
                <p className="mt-3 text-sm leading-relaxed text-muted-foreground">
                  A reference testbed for farming decisions under uncertain
                  soil and water conditions — provenance-aware knowledge,
                  process-based simulation primitives, and decision analysis
                  under uncertainty. Field calibration and agronomic validation
                  are not yet established.
                </p>
                <p className="mt-4">
                  <Link
                    href="/research"
                    className="inline-flex min-h-[44px] items-center text-sm font-semibold text-primary underline-offset-4 hover:underline"
                  >
                    Read more →
                  </Link>
                </p>
              </article>
              <article className="flex flex-col rounded-xl border border-border bg-surface p-6">
                <span className="pill pill--research self-start">Research</span>
                <h3 className="mt-4 font-serif text-lg font-bold text-foreground">
                  Geospatial aquaculture pond identification
                </h3>
                <p className="mt-3 text-sm leading-relaxed text-muted-foreground">
                  A reproducible, CI-backed pipeline for identifying aquaculture
                  ponds from satellite imagery, documented with an explicit
                  limitations register. Not a production service; commercial
                  imagery licensing unresolved.
                </p>
                <p className="mt-4">
                  <Link
                    href="/research"
                    className="inline-flex min-h-[44px] items-center text-sm font-semibold text-primary underline-offset-4 hover:underline"
                  >
                    Read more →
                  </Link>
                </p>
              </article>
            </div>
          </div>
        </section>

        {/* AI engineering */}
        <section
          aria-labelledby="engineering-heading"
          className="border-b border-border bg-surface"
        >
          <div className="mx-auto max-w-6xl px-4 py-16 sm:px-6 sm:py-20">
            <h2
              id="engineering-heading"
              className="font-serif text-2xl font-bold text-foreground sm:text-3xl"
            >
              AI engineering
            </h2>
            <p className="mt-5 max-w-3xl text-base leading-relaxed text-muted-foreground">
              Inside the systems we are building, we have implemented tiered
              model routing — a semantic cache, then provider models including
              Gemini and Claude — provider clients, an ensemble router, and a
              Fastify API gateway with checkpoint-based usage accounting and
              concurrency control. These are the internal engines behind the
              Jayeone OS build and our research programmes.
            </p>
            <p className="mt-6">
              <Link
                href="/ai-engineering"
                className="inline-flex min-h-[44px] items-center text-sm font-semibold text-primary underline-offset-4 hover:underline"
              >
                Read more →
              </Link>
            </p>
          </div>
        </section>

        {/* About strip */}
        <section
          aria-labelledby="about-heading"
          className="bg-background"
        >
          <div className="mx-auto max-w-6xl px-4 py-16 sm:px-6 sm:py-20">
            <h2
              id="about-heading"
              className="font-serif text-2xl font-bold text-foreground sm:text-3xl"
            >
              About TriAiiag
            </h2>
            <p className="mt-5 max-w-2xl text-base leading-relaxed text-muted-foreground">
              TriAiiag is an early-stage, India-based applied-AI technology
              venture. We build practical systems for agriculture and the
              physical world — one flagship software initiative, a set of
              research programmes, and the internal AI engineering that
              supports both.
            </p>
            <p className="mt-6">
              <Link
                href="/about"
                className="inline-flex min-h-[44px] items-center text-sm font-semibold text-primary underline-offset-4 hover:underline"
              >
                About TriAiiag →
              </Link>
            </p>
          </div>
        </section>
      </main>
      <SiteFooter />
    </>
  );
}
