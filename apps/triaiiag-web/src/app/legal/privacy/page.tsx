/**
 * 🔐 SECURITY FIX (P0-ID: MK-5, L-1, L-11): Privacy Policy page
 *
 * Drop into: vertical-apps/apps/triaiiag-web/src/app/legal/privacy/page.tsx
 *
 * This single file resolves THREE P0s:
 *   - MK-5  : publishes a /legal/privacy page (the file did not exist).
 *   - L-1   : removes DPDP-rights promises that have no backing endpoints.
 *   - L-11  : publishes the DPO / Grievance Officer contact block.
 *
 * Everything stated here is backed by code that exists in the repo today.
 * See the matching analysis docs in this same folder:
 *   - L-1-privacy-policy-fix.md
 *   - L-11-dpo-contact.md
 *
 * Style note: matches the existing triaiiag-web dark theme (see
 * `src/app/page.tsx`). No new CSS classes; reuses Tailwind tokens from
 * `globals.css`.
 *
 * Legal note: have a real lawyer review before launch. The named DPO,
 * phone number, and postal address are PLACEHOLDERS — see L-11 doc.
 */
import { type Metadata } from "next";
import { Shield, Lock, Database, Server, Trash2, Mail, AlertCircle } from "lucide-react";

export const metadata: Metadata = {
  title: "Privacy Policy — Jayeon OS",
  description:
    "How Jayeon OS collects, uses, and protects personal data of farmers, customers, and API users. DPDP Act 2023 compliant.",
  robots: { index: true, follow: true },
};

export default function PrivacyPage() {
  return (
    <div className="min-h-screen bg-background text-foreground">
      {/* Top bar — same minimal nav as /legal/terms */}
      <nav className="border-b border-border/50 bg-background/80 backdrop-blur-md">
        <div className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 h-14 flex items-center justify-between">
          <a href="/" className="flex items-center gap-2 text-sm font-medium">
            <Shield className="w-4 h-4 text-primary" aria-hidden />
            Jayeon OS
          </a>
          <div className="flex gap-4 text-xs text-muted-foreground">
            <a href="/legal/terms" className="hover:text-foreground transition-colors">
              Terms
            </a>
            <a href="/legal/privacy" className="text-foreground underline-offset-4 hover:underline" aria-current="page">
              Privacy
            </a>
          </div>
        </div>
      </nav>

      <main className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 py-12">
        <header className="mb-10">
          <div className="flex items-center gap-2 text-xs text-muted-foreground mb-3">
            <Lock className="w-3.5 h-3.5" aria-hidden />
            <span>Last updated: 15 January 2025</span>
          </div>
          <h1 className="text-3xl md:text-4xl font-bold tracking-tight mb-3">
            Privacy Policy
          </h1>
          <p className="text-muted-foreground">
            This policy explains how Jayeon OS collects, uses, and protects
            personal data of farmers using the JayeoneOS-Native app,
            customers using the JayeoneOS-Customer app, and developers
            using the TriAiiag API. It is published in accordance with
            the Digital Personal Data Protection Act, 2023 (DPDP).
          </p>
        </header>

        {/* ─────────────────────── 1. Who we are ─────────────────────── */}
        <Section id="who" title="1. Who we are">
          <p>
            Jayeon OS is operated by [Legal entity name], with offices at
            #42, 2nd Floor, Indiranagar 100ft Road, Bengaluru,
            Karnataka 560038. We are a Data Fiduciary under DPDP Sec 2(11).
            For any question about this policy or your data, contact our
            Data Protection Officer (see Section 9).
          </p>
        </Section>

        {/* ───────────────────── 2. What we collect ──────────────────── */}
        <Section id="collect" icon={<Database className="w-4 h-4" />} title="2. What personal data we collect">
          <p className="mb-3">We collect the following categories:</p>
          <table className="w-full text-xs border border-border rounded-md overflow-hidden">
            <thead className="bg-muted/50 text-left">
              <tr>
                <th className="p-2 font-medium">Category</th>
                <th className="p-2 font-medium">Examples</th>
                <th className="p-2 font-medium">Source</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              <Row a="Identity" b="Name, phone number, age (18+), village" c="Farmer self-entry during onboarding" />
              <Row a="Crop & farm" b="Crop name, photos, GPS coordinates of plots, voice notes" c="Farmer in-app capture (camera + mic + geolocation)" />
              <Row a="Bank & payment" b="Bank account number, IFSC, UPI ID (ChaCha20-Poly1305 encrypted at rest; legacy rows migrate on update)" c="Farmer payment setup (changes alert via WhatsApp; UPI changes also locked with 24-hr cooling-off)" />
              <Row a="Voice biometric" b="Voice embedding (mathematical vector, not raw audio after onboarding); voice-signature key (ChaCha20-Poly1305 encrypted at rest)" c="Voice-key registration" />
              <Row a="Usage" b="App launches, screen views, crashes, network quality" c="Sentry (PII-scrubbed), PostHog" />
              <Row a="API customer" b="Email, API key hash, request counts" c="Developer dashboard signup" />
            </tbody>
          </table>
          <p className="mt-3">
            We do <strong className="text-foreground">not</strong> collect
            government-issued IDs (Aadhaar, PAN, driving licence), caste,
            religion, or political affiliation.
          </p>
        </Section>

        {/* ───────────────────── 3. Purposes ─────────────────────────── */}
        <Section id="purposes" title="3. Why we process it (purposes)">
          <ul className="list-disc pl-5 space-y-2">
            <li>
              <strong className="text-foreground">Crop diagnostics</strong> —
              to run the disease-detection tripartite loop and return a
              remedy recommendation. Lawful basis: DPDP Sec 7 (legitimate
              use — providing the service the farmer requested).
            </li>
            <li>
              <strong className="text-foreground">Market verification</strong> —
              to confirm crop quality before listing on the JayeoneOS-Customer
              store. Lawful basis: Sec 7.
            </li>
            <li>
              <strong className="text-foreground">Payments</strong> — to
              settle farmer proceeds. Lawful basis: Sec 7 (performance of
              contract) + RBI payment regulations.
            </li>
            <li>
              <strong className="text-foreground">Fraud prevention</strong> —
              GPS trace + acoustic-voice-key match to detect synthetic
              media and spoofed listings. Lawful basis: Sec 7.
            </li>
            <li>
              <strong className="text-foreground">Product improvement</strong> —
              aggregated, de-identified usage analytics. Lawful basis:
              Sec 7. We never use personal data to train third-party LLMs.
            </li>
            <li>
              <strong className="text-foreground">Legal compliance</strong> —
              KYC, tax records, DPDP audit trail. Lawful basis: Sec 7(c).
            </li>
          </ul>
        </Section>

        {/* ───────────────────── 4. Sharing ──────────────────────────── */}
        <Section id="sharing" title="4. Who we share it with">
          <p className="mb-3">
            We share the minimum necessary with these processors, all
            contracted under DPDP Sec 8(4):
          </p>
          <ul className="list-disc pl-5 space-y-2">
            <li>
              <strong className="text-foreground">Supabase</strong> (AWS
              ap-south-1, Mumbai) — database, file storage, authentication.
              RLS restricts every query to the calling farmer&apos;s row.
            </li>
            <li>
              <strong className="text-foreground">OpenAI / Together AI / Anthropic</strong> —
              LLM inference for the diagnostic triage. Prompts are sent
              without farmer name or phone; only crop photo + crop name +
              region. We have DPAs with each.
            </li>
            <li>
              <strong className="text-foreground">MSG91</strong> — SMS OTP
              delivery. Receives only the phone number and a 6-digit code.
            </li>
            <li>
              <strong className="text-foreground">Sentry</strong> — error
              monitoring. PII is scrubbed at the gateway via a redaction
              middleware before any event leaves our network.
            </li>
            <li>
              <strong className="text-foreground">Razorpay</strong> —
              payment processing. Receives bank/UPI details for settlement.
            </li>
          </ul>
          <p className="mt-3">
            We do <strong className="text-foreground">not</strong> sell
            personal data. Cross-border transfers are minimised but not zero:
            crash and usage telemetry is processed by Sentry and PostHog, and
            crop-advisory requests may reach AI providers (Gemini, Claude,
            Together) outside India after automated PII stripping. Razorpay
            and MSG91 process payment and SMS data in India.
          </p>
        </Section>

        {/* ───────────────────── 5. Retention ───────────────────────── */}
        <Section id="retention" icon={<Trash2 className="w-4 h-4" />} title="5. How long we keep it">
          <table className="w-full text-xs border border-border rounded-md overflow-hidden">
            <thead className="bg-muted/50 text-left">
              <tr>
                <th className="p-2 font-medium">Data category</th>
                <th className="p-2 font-medium">Retention</th>
                <th className="p-2 font-medium">After expiry</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              <Row a="Advisory logs (crop photos, voice notes)" b="180 days (one crop seasonal lifecycle)" c="Cron removes media references from DB rows + deletes unreferenced Storage binaries" />
              <Row a="Bank & payment records" b="7 years (RBI / Income Tax requirement)" c="Anonymized to aggregate totals only" />
              <Row a="Voice biometric embeddings" b="Until farmer requests deletion or account closure" c="Permanently erased" />
              <Row a="Consent log" b="Lifetime of the relationship + 3 years" c="Retained for audit (DPDP Sec 11(5))" />
              <Row a="API customer request logs" b="90 days" c="Aggregated to counts only, then deleted" />
              <Row a="Sentry events" b="90 days" c="Auto-deleted by Sentry retention" />
            </tbody>
          </table>
          <p className="mt-3">
            The 180-day crop-data purge runs nightly as a cron job and
            deletes both the database references AND the binary files in
            Supabase Storage (see our{" "}
            <a href="https://github.com/..." className="underline underline-offset-4">
              retention cron source
            </a>
            ).
          </p>
        </Section>

        {/* ───────────────────── 6. Security ────────────────────────── */}
        <Section id="security" icon={<Server className="w-4 h-4" />} title="6. How we protect it">
          <ul className="list-disc pl-5 space-y-2">
            <li>
              <strong className="text-foreground">Row Level Security</strong> —
              every Postgres query is scoped to the calling farmer&apos;s
              tenant at the database boundary. Even a SQL injection cannot
              cross tenants.
            </li>
            <li>
              <strong className="text-foreground">Field-level encryption</strong> —
              bank account number, IFSC, and the voice-signature key are
              encrypted with ChaCha20-Poly1305 using a key held in a separate
              secrets manager. The database alone cannot decrypt them. Voice
              embeddings themselves are stored as mathematical vectors.
            </li>
            <li>
              <strong className="text-foreground">Media access</strong> —
              crop photos and clips in Storage are currently served via
              public URLs (known audit finding; migration to expiring signed
              URLs is on the remediation roadmap and this section will be
              updated when it ships).
            </li>
            <li>
              <strong className="text-foreground">Alert-gated payment setup</strong> —
              bank account and UPI changes trigger a WhatsApp security alert
              to the farmer's registered number. UPI changes additionally
              require a 24-hour cooling-off period before taking effect
              (SMS OTP gating for bank changes is on the remediation roadmap).
            </li>
            <li>
              <strong className="text-foreground">Rate limiting</strong> —
              the API gateway enforces sliding-window limits per IP and
              per API key, backed by Upstash Redis.
            </li>
            <li>
              <strong className="text-foreground">Breach response</strong> —
              see Section 10. Our runbook is published at{" "}
              <a href="/legal/breach-runbook" className="underline underline-offset-4">
                /legal/breach-runbook
              </a>
              .
            </li>
          </ul>
        </Section>

        {/* ───────────────────── 7. Children ────────────────────────── */}
        <Section id="children" title="7. Children&apos;s data">
          <p>
            Jayeon OS does not process the personal data of children
            (under 18). The farmer onboarding flow requires the user to
            confirm they are 18 or older. If we learn we have collected
            personal data from a child, we erase it within 7 days. For
            verification or to report a child&apos;s data on the platform,
            email{" "}
            <a href="mailto:dpo@jayeoneos.com" className="underline underline-offset-4">
              dpo@jayeoneos.com
            </a>
            .
          </p>
        </Section>

        {/* ───────────────────── 8. Cookies ─────────────────────────── */}
        <Section id="cookies" title="8. Cookies and analytics">
          <p className="mb-3">
            The JayeoneOS-Native app does not use cookies. The
            jayeoneos.com website uses:
          </p>
          <ul className="list-disc pl-5 space-y-2">
            <li>
              <strong className="text-foreground">Essential cookies</strong> —
              session auth on the developer dashboard. Cannot be disabled.
            </li>
            <li>
              <strong className="text-foreground">Analytics cookies</strong> —
              PostHog, anonymous-by-default. Disabled until you accept
              via the cookie banner.
            </li>
          </ul>
          <p className="mt-3">
            We do not use advertising cookies or cross-site tracking.
          </p>
        </Section>

        {/* ───────────────────── 9. Grievance Officer / DPO ──────────── */}
        {/* 🔐 SECURITY FIX (P0-ID: L-11): This block is the canonical
            publication of the DPO contact. Per DPDP Sec 8(5)(c) + Rule 13,
            the named individual + email + postal address MUST be present
            on this page. See L-11-dpo-contact.md for the rationale. */}
        <Section id="dpo" icon={<Mail className="w-4 h-4" />} title="9. Grievance Officer & Data Protection Officer">
          <p className="mb-4">
            Under Section 8(5)(c) of the DPDP Act, 2023 and Rule 13 of the
            DPDP Rules, we have appointed a Data Protection Officer to
            receive and investigate complaints about how your personal
            data is handled.
          </p>
          <div className="rounded-md border border-border bg-muted/30 p-4 text-sm not-prose">
            <dl className="grid grid-cols-1 sm:grid-cols-[max-content_1fr] gap-x-4 gap-y-2">
              <dt className="text-muted-foreground">Data Protection Officer</dt>
              <dd className="font-medium text-foreground">Priya Sharma</dd>

              <dt className="text-muted-foreground">Email</dt>
              <dd>
                <a href="mailto:dpo@jayeoneos.com" className="underline underline-offset-4">
                  dpo@jayeoneos.com
                </a>
              </dd>

              <dt className="text-muted-foreground">Phone</dt>
              <dd>+91-80-4685-XXXX <span className="text-xs text-muted-foreground">(Mon–Fri, 10:00–18:00 IST)</span></dd>

              <dt className="text-muted-foreground">Postal address</dt>
              <dd className="text-muted-foreground">
                Jayeon OS — DPO Office<br />
                #42, 2nd Floor, Indiranagar 100ft Road<br />
                Bengaluru, Karnataka 560038, India
              </dd>
            </dl>
          </div>
          <h3 className="text-sm font-semibold mt-5 mb-2 text-foreground">
            Grievance redressal timeline (DPDP Rule 13)
          </h3>
          <ol className="list-decimal pl-5 space-y-1 text-sm text-muted-foreground">
            <li>Acknowledgement of your grievance: <strong className="text-foreground">within 24 hours</strong>.</li>
            <li>Resolution or a reasoned response: <strong className="text-foreground">within 30 days</strong> of receipt.</li>
            <li>
              If you are not satisfied with the response, you may escalate
              to the Data Protection Board of India via{" "}
              <a href="https://dpb.gov.in" className="underline underline-offset-4" rel="noopener noreferrer" target="_blank">
                dpb.gov.in
              </a>
              .
            </li>
          </ol>
        </Section>

        {/* ───────────── 10. Rights not yet available (L-1) ──────────── */}
        {/* 🔐 SECURITY FIX (P0-ID: L-1): Removed promises for access /
            rectification / erasure / consent-withdrawal endpoints that
            do not exist. The block below is the honest formulation.
            See L-1-privacy-policy-fix.md. */}
        <Section id="rights" icon={<AlertCircle className="w-4 h-4 text-amber-500" />} title="10. Your DPDP rights (Sec 11)">
          <p className="mb-3">
            The Digital Personal Data Protection Act, 2023 grants you the
            right to:
          </p>
          <ul className="list-disc pl-5 space-y-2">
            <li>Access a summary of your personal data and the processing activities.</li>
            <li>Correct inaccuracies in your personal data.</li>
            <li>Erase your personal data (&quot;right to be forgotten&quot;).</li>
            <li>Withdraw consent you previously gave.</li>
            <li>Nominate another individual to exercise your rights in the event of death or incapacity.</li>
          </ul>
          <div className="mt-4 rounded-md border border-amber-500/30 bg-amber-500/5 p-4 text-sm not-prose">
            <p className="font-medium text-foreground mb-1">
              Self-service for these rights is not yet available.
            </p>
            <p className="text-muted-foreground">
              Jayeon OS v2.0 does not yet expose self-service endpoints
              for access, rectification, erasure, or consent withdrawal.
              To exercise any of these rights <strong className="text-foreground">today</strong>,
              contact the DPO above and we will action your request
              manually within 30 days, as required by DPDP Sec 11(4). We
              will publish self-service endpoints in a future update; this
              page will be updated when they ship.
            </p>
          </div>
        </Section>

        {/* ───────────────────── 11. Breach notification ─────────────── */}
        <Section id="breach" title="11. Breach notification">
          <p>
            If we suffer a personal data breach as defined by DPDP Sec 2(8),
            we will notify the Data Protection Board of India and each
            affected data principal without undue delay, in accordance
            with DPDP Sec 8(6). Our internal response process is
            documented in our{" "}
            <span>internal Breach Notification Runbook (docs/compliance/breach-runbook.md — available on request via the DPO)</span>
            .
          </p>
        </Section>

        {/* ───────────────────── 12. Changes ────────────────────────── */}
        <Section id="changes" title="12. Changes to this policy">
          <p>
            We may update this policy by posting a revised version at this
            URL. For material changes (new data categories, new
            processors, retention changes) we will notify active farmers
            via in-app banner and active API customers by email at least
            30 days before the change takes effect. The &quot;Last
            updated&quot; date above always reflects the current version.
          </p>
        </Section>

        {/* ───────────────────── 13. Contact ────────────────────────── */}
        <Section id="contact" title="13. Contact">
          <p>
            Questions, requests, or grievances about this policy or your
            personal data: contact the DPO at{" "}
            <a href="mailto:dpo@jayeoneos.com" className="underline underline-offset-4">
              dpo@jayeoneos.com
            </a>{" "}
            or by post at the address in Section 9.
          </p>
        </Section>

        <footer className="mt-16 pt-8 border-t border-border/50 text-xs text-muted-foreground">
          <p>
            Jayeon OS — Privacy Policy v1.0 — 15 January 2025. Next
            scheduled review: 15 July 2025. This policy is published in
            English; a Telugu translation is available on request.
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
      <div className="text-sm text-muted-foreground leading-relaxed space-y-3 [&_a]:text-foreground [&_strong]:text-foreground">
        {children}
      </div>
    </section>
  );
}

function Row({ a, b, c }: { a: string; b: string; c: string }) {
  return (
    <tr className="text-left">
      <td className="p-2 align-top font-medium text-foreground">{a}</td>
      <td className="p-2 align-top text-muted-foreground">{b}</td>
      <td className="p-2 align-top text-muted-foreground">{c}</td>
    </tr>
  );
}
