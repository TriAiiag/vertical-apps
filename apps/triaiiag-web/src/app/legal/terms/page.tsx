/**
 * 🔐 SECURITY FIX (P0-ID: MK-5): Terms of Service page
 *
 * Drop into: vertical-apps/apps/triaiiag-web/src/app/legal/terms/page.tsx
 *
 * This is a static Next.js 15 (App Router) page — no client JS, no DB
 * calls, no auth. It's the legal contract between Jayeon OS and its API
 * customers / site visitors. Hosted at https://www.jayeoneos.com/legal/terms
 *
 * Style note: matches the existing triaiiag-web dark theme (see
 * `src/app/page.tsx` — bg-background, text-foreground, border-border,
 * text-muted-foreground). No new CSS classes; reuses Tailwind tokens
 * already in `globals.css`.
 *
 * Legal note (NOT legal advice — have a real lawyer review before launch):
 * - Governing law: India (DPDP Act 2023 + IT Act 2000).
 * - Forum: courts of Bengaluru, Karnataka.
 * - These terms bind API customers (the only "user" of triaiiag-web).
 *   Farmer-app and customer-app users have separate terms in their
 *   respective onboarding flows.
 */
import { type Metadata } from "next";
import { Shield, FileText, AlertTriangle, Scale } from "lucide-react";

export const metadata: Metadata = {
  title: "Terms of Service — Jayeon OS",
  description:
    "Terms of Service for the TriAiiag API and Jayeon OS web properties.",
  robots: { index: true, follow: true },
};

export default function TermsPage() {
  return (
    <div className="min-h-screen bg-background text-foreground">
      {/* Top bar — minimal, no marketing CTA. The legal pages are reached
          from the footer of every page so a user can always get back via
          the browser back button. */}
      <nav className="border-b border-border/50 bg-background/80 backdrop-blur-md">
        <div className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 h-14 flex items-center justify-between">
          <a href="/" className="flex items-center gap-2 text-sm font-medium">
            <Shield className="w-4 h-4 text-primary" aria-hidden />
            Jayeon OS
          </a>
          <div className="flex gap-4 text-xs text-muted-foreground">
            <a href="/legal/terms" className="text-foreground underline-offset-4 hover:underline" aria-current="page">
              Terms
            </a>
            <a href="/legal/privacy" className="hover:text-foreground transition-colors">
              Privacy
            </a>
          </div>
        </div>
      </nav>

      <main className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 py-12">
        <header className="mb-10">
          <div className="flex items-center gap-2 text-xs text-muted-foreground mb-3">
            <FileText className="w-3.5 h-3.5" aria-hidden />
            <span>Last updated: 15 January 2025</span>
          </div>
          <h1 className="text-3xl md:text-4xl font-bold tracking-tight mb-3">
            Terms of Service
          </h1>
          <p className="text-muted-foreground">
            These terms govern your use of the TriAiiag API, the{" "}
            <a href="https://www.jayeoneos.com" className="text-foreground underline underline-offset-4">
              jayeoneos.com
            </a>{" "}
            website, and the developer dashboard. By creating an API key or
            making any API call, you accept these terms.
          </p>
        </header>

        {/* ───────────────────────── 1. Definitions ───────────────────────── */}
        <Section id="definitions" icon={<Scale className="w-4 h-4" />} title="1. Definitions">
          <dl className="space-y-3 text-sm">
            <DefRow term='"We", "Us", "Jayeon OS"'>
              The legal entity operating the TriAiiag API and Jayeon OS
              products. Registered in Bengaluru, India.
            </DefRow>
            <DefRow term='"You", "Customer"'>
              The person or entity that creates an API key and calls the
              TriAiiag API.
            </DefRow>
            <DefRow term='"API"'>
              The HTTP endpoints documented at{" "}
              <a href="/docs" className="underline underline-offset-4">/docs</a>,
              including the orchestration, model-routing, and security
              endpoints.
            </DefRow>
            <DefRow term='"API Key"'>
              The bearer token issued via the developer dashboard that
              authenticates your requests.
            </DefRow>
            <DefRow term='"Personal Data"'>
              As defined in the Digital Personal Data Protection Act, 2023
              (DPDP). See our{" "}
              <a href="/legal/privacy" className="underline underline-offset-4">Privacy Policy</a>.
            </DefRow>
          </dl>
        </Section>

        {/* ─────────────────────── 2. Eligibility ─────────────────────── */}
        <Section id="eligibility" title="2. Eligibility">
          <p>
            You must be at least 18 years old and able to form a legally
            binding contract under the Indian Contract Act, 1872. If you
            are using the API on behalf of an entity, you represent that
            you have authority to bind that entity.
          </p>
        </Section>

        {/* ───────────────────── 3. API use & limits ──────────────────── */}
        <Section id="api-use" title="3. API use and rate limits">
          <ul className="list-disc pl-5 space-y-2">
            <li>
              We publish per-plan request quotas and rate limits on the{" "}
              <a href="/#pricing" className="underline underline-offset-4">pricing page</a>.
              We may change quotas with 30 days&apos; notice.
            </li>
            <li>
              You must not circumvent rate limits, share API keys across
              separate customers, or resell access without a written
              reseller agreement.
            </li>
            <li>
              You must authenticate every request with a bearer token.
              Requests without authentication receive HTTP 401.
            </li>
            <li>
              We may suspend or terminate access immediately for abuse,
              including: scraping, denial-of-service, attempts to infer
              other customers&apos; data, or use of the API to build a
              competing service.
            </li>
          </ul>
        </Section>

        {/* ───────────────── 4. Acceptable use ──────────────────────── */}
        <Section id="acceptable-use" title="4. Acceptable use policy">
          <p className="mb-3">
            You will not use the API to process:
          </p>
          <ul className="list-disc pl-5 space-y-2">
            <li>Content that is illegal under Indian law.</li>
            <li>
              Personal data of Indian residents without a lawful basis
              under DPDP Sec 6 or 7 (consent or legitimate use).
            </li>
            <li>
              Special categories of personal data (DPDP Sec 9) — health,
              biometric, caste, religious or political affiliation —
              unless you are explicitly authorized in writing by us.
            </li>
            <li>
              Content that infringes third-party intellectual property.
            </li>
          </ul>
          <p className="mt-3">
            We may refuse to process any request and report violations to
            CERT-In or law enforcement where required by law.
          </p>
        </Section>

        {/* ─────────────── 5. Fees, payment, refunds ──────────────── */}
        <Section id="fees" title="5. Fees, payment, and refunds">
          <ul className="list-disc pl-5 space-y-2">
            <li>
              The Developer plan is free. The Pro plan (when launched)
              bills monthly in INR via Stripe. Enterprise contracts are
              negotiated separately.
            </li>
            <li>
              Fees are non-refundable except where required by law or
              where we have failed to meet a documented service-level
              agreement.
            </li>
            <li>
              We will give 30 days&apos; notice of any price increase. You
              may cancel before the increase takes effect.
            </li>
          </ul>
        </Section>

        {/* ────────────── 6. Intellectual property ────────────────── */}
        <Section id="ip" title="6. Intellectual property">
          <p className="mb-3">
            You retain all rights in the prompts and content you send to
            the API. We retain all rights in the API, the dashboard, and
            the Jayeon OS brand.
          </p>
          <p>
            We do not use your prompts or responses to train our own
            models. We may use aggregated, de-identified usage metrics
            (request counts, latency, error rates) for capacity planning.
          </p>
        </Section>

        {/* ────────────── 7. Data processing ─────────────────────── */}
        <Section id="data-processing" title="7. Data processing">
          <p>
            Our handling of personal data is described in the{" "}
            <a href="/legal/privacy" className="underline underline-offset-4">
              Privacy Policy
            </a>
            . Where you act as a Data Fiduciary under DPDP and we process
            personal data on your behalf, we act as your Data Processor.
            A separate Data Processing Addendum (DPA) is available on
            request from{" "}
            <a href="mailto:dpo@jayeoneos.com" className="underline underline-offset-4">
              dpo@jayeoneos.com
            </a>
            .
          </p>
        </Section>

        {/* ─────────────── 8. Warranties & liability ─────────────── */}
        <Section
          id="warranty"
          icon={<AlertTriangle className="w-4 h-4 text-amber-500" />}
          title="8. Warranties and liability"
        >
          <p className="mb-3">
            <strong className="text-foreground">No warranty.</strong> The
            API is provided &quot;as is&quot;. We do not warrant that the
            API will be error-free, uninterrupted, or fit for any
            particular purpose. We expressly disclaim all implied
            warranties including merchantability and fitness for a
            particular purpose.
          </p>
          <p className="mb-3">
            <strong className="text-foreground">Cap on liability.</strong>{" "}
            To the maximum extent permitted by law, our aggregate
            liability for any claim arising out of these terms is limited
            to the amount you paid us in the 12 months preceding the
            claim, or ₹10,000 (ten thousand rupees), whichever is greater.
          </p>
          <p>
            <strong className="text-foreground">Excluded damages.</strong>{" "}
            Neither party is liable for indirect, incidental, special,
            consequential, or punitive damages, or for lost profits,
            lost data, or business interruption.
          </p>
        </Section>

        {/* ─────────────── 9. Indemnification ────────────────────── */}
        <Section id="indemnity" title="9. Indemnification">
          <p>
            You will indemnify and hold us harmless from any claim,
            damages, or expenses (including reasonable legal fees) arising
            from your use of the API in violation of these terms or any
            applicable law, including any DPDP obligation that attaches
            to you as a Data Fiduciary.
          </p>
        </Section>

        {/* ─────────────── 10. Term & termination ─────────────────── */}
        <Section id="termination" title="10. Term and termination">
          <p className="mb-3">
            These terms take effect when you first use the API and
            continue until terminated. You may stop using the API at any
            time. We may terminate or suspend access immediately for
            cause (breach of these terms, abuse, or legal requirement).
          </p>
          <p>
            On termination, your API keys are revoked, your account data
            is deleted in accordance with the{" "}
            <a href="/legal/privacy" className="underline underline-offset-4">
              Privacy Policy
            </a>
            , and Sections 6, 8, 9, and 11 survive.
          </p>
        </Section>

        {/* ─────────────── 11. Governing law ─────────────────────── */}
        <Section id="governing-law" title="11. Governing law and disputes">
          <p className="mb-3">
            These terms are governed by the laws of India, including the
            Information Technology Act, 2000 and the Digital Personal
            Data Protection Act, 2023. The courts of Bengaluru,
            Karnataka have exclusive jurisdiction over any dispute.
          </p>
          <p>
            Before filing suit, the parties will attempt good-faith
            negotiation for 30 days. DPDP grievances may also be filed
            with the Data Protection Board of India ({" "}
            <a
              href="https://dpb.gov.in"
              className="underline underline-offset-4"
              rel="noopener noreferrer"
              target="_blank"
            >
              dpb.gov.in
            </a>
            ).
          </p>
        </Section>

        {/* ─────────────── 12. Changes to these terms ────────────── */}
        <Section id="changes" title="12. Changes to these terms">
          <p>
            We may update these terms by posting a revised version at this
            URL. For material changes (fees, liability, data use) we will
            notify active API customers by email at least 30 days before
            the change takes effect. Continued use after the effective
            date constitutes acceptance.
          </p>
        </Section>

        {/* ─────────────── 13. Contact ───────────────────────────── */}
        <Section id="contact" title="13. Contact">
          <p>
            Questions about these terms:{" "}
            <a href="mailto:dpo@jayeoneos.com" className="underline underline-offset-4">
              dpo@jayeoneos.com
            </a>
            . Grievances under DPDP Rule 13: see the Grievance Officer
            section of our{" "}
            <a href="/legal/privacy#dpo" className="underline underline-offset-4">
              Privacy Policy
            </a>
            .
          </p>
        </Section>

        <footer className="mt-16 pt-8 border-t border-border/50 text-xs text-muted-foreground">
          <p>
            Jayeon OS — Terms of Service v1.0 — 15 January 2025. Next
            scheduled review: 15 July 2025.
          </p>
        </footer>
      </main>
    </div>
  );
}

/* ─────────────────────────── helpers ──────────────────────────── */

function Section({
  id,
  title,
  icon,
  children,
}: {
  id: string;
  title: string;
  icon?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <section aria-labelledby={id} className="mb-10 scroll-mt-20">
      <h2
        id={id}
        className="flex items-center gap-2 text-xl font-semibold mb-4 text-foreground"
      >
        {icon && <span aria-hidden>{icon}</span>}
        {title}
      </h2>
      <div className="text-sm text-muted-foreground leading-relaxed space-y-3">
        {children}
      </div>
    </section>
  );
}

function DefRow({ term, children }: { term: string; children: React.ReactNode }) {
  return (
    <div>
      <dt className="font-medium text-foreground inline">{term}</dt>{" "}
      <dd className="inline text-muted-foreground">{children}</dd>
    </div>
  );
}
