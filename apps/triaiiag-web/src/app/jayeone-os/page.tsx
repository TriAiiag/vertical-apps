import type { Metadata } from "next";
import { SiteHeader } from "@/components/site-header";
import { SiteFooter } from "@/components/site-footer";
import { ThreePartsDiagram } from "@/components/three-parts-diagram";
import { WorkflowDiagram } from "@/components/workflow-diagram";

export const metadata: Metadata = {
  title: "Jayeone OS — agritech system in development",
  description:
    "TriAiiag's flagship initiative: a farmer-to-customer agritech system across three apps. In development; not publicly launched.",
};

const PARTS = [
  {
    title: "Farmer-first mobile app",
    body: "Crop documentation by scan, listing publication and order flow.",
  },
  {
    title: "Customer app",
    body: "Product browsing, cart, checkout, order history.",
  },
  {
    title: "Web gateway",
    body: "Product discovery and checkout, traceability journal, AI-assisted triage and structured dispute handling, admin tooling.",
  },
] as const;

export default function JayeoneOsPage() {
  return (
    <>
      <SiteHeader />
      <main id="main" className="bg-background">
        <div className="mx-auto max-w-6xl px-4 py-16 sm:px-6 sm:py-20">
          <span className="pill pill--development">In development</span>
          <h1 className="mt-5 max-w-3xl font-serif text-3xl font-bold leading-tight text-foreground sm:text-4xl">
            Jayeone OS — an agritech system across farmer, customer and web, in
            development.
          </h1>
          <p className="mt-6 max-w-3xl text-lg leading-relaxed text-muted-foreground">
            Jayeone OS is TriAiiag&apos;s flagship software initiative: one
            system connecting farmers and customers through three cooperating
            parts — a farmer app, a customer app, and a web gateway.
          </p>
          <p className="mt-4 text-sm font-medium text-secondary">
            In development — not publicly launched. No public signups.
          </p>
        </div>

        <div className="border-y border-border bg-surface">
          <div className="mx-auto max-w-6xl px-4 py-16 sm:px-6 sm:py-20">
            <h2 className="font-serif text-2xl font-bold text-foreground">
              What we are building
            </h2>
            <div className="mt-8">
              <ThreePartsDiagram />
            </div>
            <ol className="mt-8 list-decimal space-y-5 pl-5">
              {PARTS.map((part) => (
                <li key={part.title} className="text-base text-foreground">
                  <p className="font-semibold">{part.title}</p>
                  <p className="mt-1 text-sm leading-relaxed text-muted-foreground">
                    {part.body}{" "}
                    <span className="font-medium text-secondary">
                      Engineering in progress.
                    </span>
                  </p>
                </li>
              ))}
            </ol>
          </div>
        </div>

        <div className="mx-auto max-w-6xl px-4 py-16 sm:px-6 sm:py-20">
          <h2 className="font-serif text-2xl font-bold text-foreground">
            How we&apos;re building it
          </h2>
          <p className="mt-5 max-w-3xl text-base leading-relaxed text-muted-foreground">
            Designed India-first: Telugu-first interfaces, money handling built
            for cash-on-delivery commerce, and low-bandwidth resilience are
            explicit engineering goals — not post-launch retrofits.
          </p>

          <h2 className="mt-14 font-serif text-2xl font-bold text-foreground">
            Intended workflow
          </h2>
          <div className="mt-6 grid gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] lg:items-center">
            <WorkflowDiagram caption="Design direction — not a live product." />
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
        </div>

        <div className="border-t border-border bg-muted/60">
          <div className="mx-auto max-w-6xl px-4 py-12 sm:px-6">
            <div className="rounded-xl border border-border bg-surface p-6">
              <h2 className="font-serif text-lg font-bold text-foreground">
                What we are not saying
              </h2>
              <ul className="mt-4 list-disc space-y-2 pl-5 text-sm leading-relaxed text-muted-foreground">
                <li>Jayeone OS is not launched — there are no public signups.</li>
                <li>There is no public API.</li>
                <li>We make no verified-farm, organic or certification claims.</li>
                <li>We make no live-video claims.</li>
              </ul>
              <p className="mt-4 text-sm leading-relaxed text-muted-foreground">
                Engineering receipts and operating discipline are documented
                internally; nothing here implies end-user validation.
              </p>
            </div>
          </div>
        </div>
      </main>
      <SiteFooter />
    </>
  );
}
