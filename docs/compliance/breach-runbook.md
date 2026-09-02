<!--
🔐 CORRECTION by Phase-6 audit (2026-09-02) — legal precision:
1. DPDP Act 2023 Sec 8(6) requires notifying the Data Protection Board AND
   affected Data Principals "without delay" — NOT within a fixed 72 hours.
   The 72-hour figure is GDPR Art. 33, a different regime. The internal
   72h target below is a fine OPERATIONAL SLA, but the citation
   "DPDP Sec 8(6) = 72h" is legally wrong. Have counsel confirm current
   Draft DPDP Rules timelines (Rule 7 area) before relying on any number.
2. CERT-In 6-hour reporting (April 2022 Directions, para 28(1)) applies to
   reportable "cyber incidents" — a personal-data breach may or may not
   qualify; when in doubt, file. That part of the runbook is correct.
3. Verify the Board's reporting URL (dpb.gov.in) before launch — the Data
   Protection Board's intake process was still being stood up; do not
   hard-code an unverified URL in the final runbook.
4. DPO publication citation "DPDP Sec 8(5)(c) + Rule 13" conflates the
   voluntary contact-publication duty with the Significant Data Fiduciary
   DPO obligations — have counsel pick the precise citation.
-->

# Breach Notification Runbook

> 🔐 SECURITY FIX (P0-ID: L-12): DPDP Sec 8(6) breach-notification process.
> This document is the single source of truth for incident responders.
> It MUST be printable (no auth wall), so it is plain Markdown — not behind
> the Next.js app. Print it, pin it to the on-call channel topic, and keep
> a hard copy at the Bengaluru office.

## Scope
Applies to any "personal data breach" as defined by DPDP Sec 2(8): any
unauthorized acquisition, disclosure, alteration, non-consensual
processing, or loss of access to personal data in Jayeon OS custody —
including the JayeoneOS-Native farmer app, JayeoneOS-Customer store app,
the os-gateway API, the triaiiag-web marketing site, and the Supabase
backend (DB + Storage + Auth).

## Detection

### Automated signals (Sentry alerts — already wired)
| Signal | Threshold | Source |
|---|---|---|
| Mass data access | >100 `SELECT` queries in 1 min from a single IP that is NOT a known Supabase read-replica | Supabase logs → Sentry |
| RLS policy failure | `auth.uid() mismatch` rate > 5/min | Postgres `rls_audit` trigger → Sentry |
| Service-role key use from non-gateway IP | any 1 occurrence | Supabase `auth.logs` → Sentry |
| Storage anonymous GET | any 1 occurrence on `farm-media` bucket without signed URL | Supabase Storage event → Sentry |
| Failed login spike | >500 failed `/auth/v1/token?grant_type=password` in 5 min | Supabase Auth → Sentry |
| Field-decryption failure | `aes-gcm decrypt failed` rate > 0/min | `field-crypto.ts` → Sentry |
| Cron data-retention failure | `cron/data-retention` returns 5xx or `storage_deleted_objects == 0 && db_scanned_logs > 0` for 2 consecutive runs | Sentry cron monitor |

### Manual signals
- A farmer reports (via WhatsApp / call / DPO email) that they can see
  another farmer's data.
- A security researcher emails security@jayeoneos.com with a PoC.
- A journalist or regulator request lands.
- A Supabase status page incident (https://status.supabase.com) for
  ap-south-1 with confirmed data-access impact.

**Any one signal = treat as a suspected breach → start the clock.**

## Response Timeline

### Phase 0 — Detection to 1 hour: Confirm & scope
1. **On-call engineer** acknowledges the Sentry / manual signal in
   `#incident-response` within 15 minutes.
2. Open an incident channel: `#inc-YYYYMMDD-shortslug` and a Sentry
   incident. Page the DPO (see Contacts below) — even if it turns out to
   be a false alarm, the DPO must be in the channel from minute one.
3. **Contain**:
   - If a credential is compromised → rotate it immediately:
     - Supabase service-role key: Dashboard → Project Settings → API →
       "Reset service_role key". Update `os-gateway` env, redeploy.
     - Supabase anon key: same path, "Reset anon key". Update both native
       apps' env, rebuild + ship hotfix.
     - LLM provider keys (OpenAI / Together / Anthropic): rotate in each
       provider's dashboard, update gateway env, redeploy.
   - If an IP is scanning → add to the gateway WAF blocklist
     (`apps/os-gateway/src/lib/security/`).
   - If a specific farmer's data is exposed → temporarily set
     `farmers.locked = true` to prevent further API reads.
4. **Scope**: query the audit tables to enumerate affected records:
   ```sql
   SELECT farmer_id, COUNT(*) FROM rls_audit
   WHERE created_at > now() - interval '24 hours'
     AND success = false
   GROUP BY farmer_id;
   ```
5. Decide: **is this a notifiable breach?** A breach is notifiable under
   DPDP Sec 8(6) if it is "likely to result in a significant detriment to
   the data principal." For Jayeon OS, treat ANY exposure of:
   - Bank account number / IFSC (`farmers.bank_*` — encrypted, but assume
     worst case)
   - Voice biometric embeddings (`voice_keys.embedding`)
   - Government-issued ID (none stored today, but if added in future)
   - Geolocation precision < 100 m (`advisory_logs.gps_trace`)

   as **notifiable by default**. Crop photos and diagnosis text are
   personal data but rarely "significant detriment" — escalate to DPO for
   a case-by-case call.

### Phase 1 — 1 to 6 hours: Report to CERT-In
6. The **DPO** (not the on-call engineer) files the CERT-In report:
   - URL: https://www.cert-in.org.in/incident.php
   - Phone: +91-11-24368200 (24×7)
   - Email: incident@cert-in.org.in
   - Required fields (DPDP Sec 8(6) + CERT-In Directions 28(1)):
     - Nature of breach
     - Approximate number of data principals affected
     - Date and time of breach and of detection
     - Severity rating (use the table below)
     - Containment actions taken
     - Point of contact (DPO email + phone)
7. Severity table (internal; CERT-In doesn't require this rubric but it
   drives internal comms):

| Severity | Examples | Notify users? | Notify press? |
|---|---|---|---|
| SEV-1 | Bank/voice/ID exposure affecting >100 farmers | Yes, all affected, within 72 h | Yes, DPO + CEO |
| SEV-2 | Bank/voice/ID exposure affecting <100 farmers, OR crop photo exposure >1k farmers | Yes, all affected, within 72 h | Hold unless press asks |
| SEV-3 | Crop photo exposure <1k farmers, no bank/voice/ID | Yes, all affected, within 72 h | No |
| SEV-4 | No personal data exposed (e.g. config leak, no PII) | No | No |

### Phase 2 — 6 to 72 hours: Notify affected users
8. Notification channel priority:
   1. **WhatsApp** (preferred for farmers — highest open rate, ~85%) —
      via MSG91 template `jayeon_breach_v1` (must be pre-approved by
      WhatsApp; do this in peace time, not during an incident).
   2. **SMS** (fallback if WhatsApp not delivered within 1 h) — MSG91
      transactional route.
   3. **In-app banner** on next app launch (JayeoneOS-Native +
      JayeoneOS-Customer) — uses the existing `CardBanner` component
      with `variant="red"`.
   4. **Email** — only if the farmer has an email on file (most don't).
9. Notification content (DPDP Sec 8(6)(b) minimum):
   - **What happened** (plain Telugu/Hindi/English — no jargon)
   - **What data of yours was involved**
   - **What we have done to contain it**
   - **What you should do** (change PIN, contact bank, ignore phishing
     calls claiming to be from Jayeon, etc.)
   - **How to reach us** (DPO email + phone, repeat from L-11)
10. Build the notification list from the Phase-0 scoping query. **Do not
    paste the list into Slack or Sentry** — write it to an encrypted
    Supabase table `breach_notifications` and reference by ID.

### Phase 3 — 72 hours: DPDP Sec 8(6) board notification
11. The DPO files the formal Sec 8(6) notification to the **Data
    Protection Board of India** via https://dpb.gov.in (or such URL as
    the Government of India notifies — verify URL at filing time).
    Contents mirror the CERT-In filing plus:
    - Remediation plan with dates
    - Long-term mitigations (e.g. "rotate all service-role keys quarterly
      instead of annually")
    - Confirmation that affected data principals were notified

### Phase 4 — 72 hours to 30 days: Post-incident review
12. Within 7 days: blameless postmortem document in
    `docs/incidents/YYYY-MMDD-shortslug.md` covering:
    - Timeline (UTC + IST)
    - Root cause (5-whys)
    - What detection signal fired first and how long until human ack
    - What signals SHOULD have fired but didn't → new Sentry alerts to add
    - What manual steps were needed → automate them
13. Within 30 days: complete all remediation items OR file a documented
    extension with the DPO. The DPB may request the PIR; have it ready.
14. Update this runbook with anything we learned. The runbook is a living
    document — if you fought an incident with this runbook open and found
    a gap, that gap is a P1 to fix in this file within 7 days.

## Contacts

### Internal
| Role | Name | Contact | Notes |
|---|---|---|---|
| **Data Protection Officer** | Priya Sharma *(placeholder — replace before publishing)* | dpo@jayeoneos.com · +91-80-4685-XXXX | First contact for any suspected breach. 24×7 on-call rotation backed by PagerDuty. |
| CTO | _ | cto@jayeoneos.com | Approves SEV-1 customer comms |
| CEO | _ | ceo@jayeoneos.com | Approves SEV-1 press statements |
| On-call engineer | _ | PagerDuty schedule `jayeon-oncall` | Paged automatically by Sentry SEV-1 alerts |
| Legal counsel | [law firm name] | legal@[lawfirm].com · +91-… | Reviews CERT-In and DPB filings before submission |

### External
| Entity | Contact | When |
|---|---|---|
| **CERT-In** | incident@cert-in.org.in · +91-11-24368200 · https://www.cert-in.org.in/incident.php | Phase 1, within 6 h |
| **Data Protection Board of India** | https://dpb.gov.in | Phase 3, within 72 h |
| **Supabase support** | support@supabase.com · https://supabase.com/dashboard/support | If Supabase is the breach vector |
| **WhatsApp Business API (MSG91)** | support@msg91.com · +91-9311393103 | If breach notification WhatsApp template is rejected/throttled |
| Local police (Bengaluru CYBERCRIME) | 1930 (helpline) · cybercrime@ksp.gov.in | Only if criminal act (extortion, doxxing) is involved |

## Pre-incident checklist (do these TODAY, in peace time)

- [ ] WhatsApp template `jayeon_breach_v1` submitted & approved in MSG91.
- [ ] Sentry alerts wired for all 7 automated signals listed in Detection.
- [ ] PagerDuty schedule `jayeon-oncall` has at least 3 engineers, 24×7.
- [ ] Service-role key rotation runbook tested in staging.
- [ ] This runbook printed and pinned in the Bengaluru office.
- [ ] DPO contact details in `apps/triaiiag-web/src/app/legal/privacy/page.tsx` are real (no `XXXX` placeholder).
- [ ] `breach_notifications` table exists in Supabase with RLS restricted to service-role only.
- [ ] Quarterly tabletop exercise (next: ____).

## Appendix A — Message templates

### WhatsApp / SMS to affected farmer (Telugu)
```
జయోన్ OS నుండి ముఖ్యమైన సమాచారం:

[DATE] న మన సిస్టమ్‌లో ఒక డేటా భద్రతా సంఘటన జరిగింది.
మీ [బ్యాంకు ఖాతా వివరాలు / పంట ఫోటోలు / వాయిస్ రికార్డింగ్‌లు]
అనధికారంగా చూడబడి ఉండవచ్చు.

మేము చేసినది: [కంటైన్‌మెంట్ చర్యలు]
మీరు చేయాల్సినది: మీ బ్యాంకు ఖాతా PIN మార్చండి.
జయోన్ పేరుతో వచ్చే ఫోన్ కాల్స్/OTP అభ్యర్థనలను నమ్మవద్దు.

సంప్రదించండి: dpo@jayeoneos.com · +91-80-4685-XXXX

— జయోన్ OS డేటా ప్రొటెక్షన్ అధికారి
```

### CERT-In filing (English, formal)
```
Subject: Personal Data Breach Notification — Jayeon OS

1. Reporting entity: [Legal entity name], DPO: Priya Sharma,
   dpo@jayeoneos.com, +91-80-4685-XXXX.
2. Nature of breach: [unauthorized access / disclosure / loss].
3. Date & time of breach: [UTC + IST].
4. Date & time of detection: [UTC + IST].
5. Number of data principals affected: ~[N].
6. Categories of personal data involved: [list].
7. Severity: SEV-[1-4] per internal rubric.
8. Containment actions taken: [list].
9. Notification to data principals: [in progress / complete on <date>].
10. Point of contact for follow-up: DPO (above).
```

## Appendix B — Post-incident document template
File at `docs/incidents/YYYY-MMDD-shortslug.md`:

```md
# INC-YYYYMMDD-shortslug

## Summary
One-paragraph TL;DR.

## Timeline (all times IST)
- 2025-MM-DD HH:MM — Sentry alert fires
- 2025-MM-DD HH:MM — On-call acks
- 2025-MM-DD HH:MM — Containment step 1
...

## Detection signal
Which of the 7 automated signals fired? What was the lag between breach
and detection?

## Scope
- N farmers affected
- Categories of data exposed
- Duration of exposure

## Root cause (5 whys)
1. Why did this happen? → …
2. Why did that happen? → …
…

## What went well
- …

## What went poorly
- …

## Remediation items
- [ ] [P0/P1] — owner — due date
- [ ] [P0/P1] — owner — due date

## Notifications sent
- CERT-In: filed <timestamp>, reference <ref>
- DPB: filed <timestamp>, reference <ref>
- Users: <N> WhatsApp + <N> SMS + in-app banner live <timestamp>
```

---

**Document owner**: DPO (Priya Sharma).
**Last reviewed**: 2025-01-15.
**Next scheduled review**: 2025-04-15 (quarterly), or after any SEV-1/2 incident, whichever is sooner.
