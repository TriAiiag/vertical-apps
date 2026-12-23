# Product traceability register — V3 review candidate

Status: PROPOSED / PARTIAL. Prepared 2026-12-22. Baseline `5f76fe5d4ca9a3daea72405e0a9a13dfa8246edc`. Owner authorized documentation preparation only. No repository mutation or release authorization. Durability: sandbox-volatile until accepted and landed. Original V1 producer: GPT-6.2 Sol / OpenAI, current conversation; invocation ID unavailable; prior context reused; zero independent reviewers or subagents. T1 transcription, T3 product reconciliation, T4 decisions remain reserved. No self-approval.

## Operating rules

Follow EOD v2, PROTOCOL P0–P12, root and .agents AGENTS.md. #103 is the receipt record, #201 the UX decision record, #152 the staging gate. Reuse .agents/CODEBASE_INVENTORY.md, .agents/NEW_FINDINGS.md, task.md and existing evals. Do not manually edit generated inventory. Existing failure IDs take precedence. No new code or test execution authorized. Preserve historical evidence without reinterpretation. P0/P1/P2 below are product priorities, not engineering risk tiers or approved release scope. Asterisks denote conditional payout/payment workflows. All rows are inherited working proposals, not independently verified facts; prior evidence labels are preserved verbatim. Source reads verify only the stated source claim, not deployed behavior. New runtime acceptance is NOT-RUN for every row. Exact per-feature API/DTO, authorization, migration, test and owner assignments remain OPEN unless specifically established in the contract overlay. GPT owns documentation reconciliation only; engineering assignments require approval. No fabricated live data, integer paise, Telugu-first critical copy, human agronomy/legal decisions. Do not close or remove IDs; append corrections, defer with reason and owner decision, link superseding IDs. Before release, require applicable positive/negative tests, cross-app integration, device/staging evidence and independent review; no silent NOT-RUN promotion. Reconcile existing tests before adding new ones.

## Product baseline

| ID | Approved requirement (canonical wording) |
|---|---|
| PD-01 | Managed farmer marketplace; Jayeone Farms initial operating business, TriAiiag technology company. |
| PD-02 | Jayeone Farmer, Jayeone Farms, Jayeone Operations; shared Jayeone OS platform. |
| PD-03 | Demand-led hybrid fulfillment using own farm as collection point; mixed sourcing/delivery. |
| PD-04 | Separate farmer registration and approved seller access, distinct supplier types. |
| PD-05 | Hybrid purchase-resale and commission; distinguish commercial obligations. |
| PD-06 | Wider district coverage strategy, activate only verified serviceable zones; scheduled delivery and optional pickup; configurable zone fees/minimum order. |
| PD-07 | Progressive registration, guest browsing, mobile verification when needed; both apps ask language preference. |
| PD-08 | Integrated agricultural intelligence, farm management and selling; validated crop diagnosis and safe advisory; earnings, settlements and basic expenses where supported; Home/My Farm/Sell/Orders/Account. |
| PD-09 | COD and online payment subject to verification; product-specific units/flexible increments; customer-controlled partial fulfillment/substitutions; profile greeting, favorites, reorder and relevant recommendations; responsive web and Android with shared commerce implementation where feasible. |
| PD-10 | Integrated procurement, quality, inventory, fulfillment, delivery, finance and support; role-based staff access and sensitive approvals; integrated operational financial records with accountant-verified accounting/tax treatment; desktop-first responsive web and mobile staff workflows; decision-support analytics initially, advanced AI progressively. |
| PD-11 | Natural agricultural identity + modern technology; light mode initially, dark progressively; shared design system with role-specific experiences; connected bilingual interactive prototypes with shared synthetic data and repository-backed capability mapping; WCAG 2.2 AA, rural usability and physical device testing. |
| PD-12 | Controlled staging → restricted commercial pilot → public release; reuse-first repository reconciliation and parallel engineering/product tracks; engineering/product/operational/commercial/compliance gates with physical UAT; hard zero additional engineering spend, business operating costs separately approved; versioned repository requirements, independent verification, explicit owner release authorization. |

Owner-approved framework decision: https://github.com/TriAiiag/vertical-apps/issues/201#issuecomment-7891139796. Rev14 is frozen synthetic reference, not runtime proof. Preserve Scan and recorded farm video as proposed quick actions; no verified livestream claim. Five-tab farmer navigation Home/My Farm/Sell/Orders/Account. Customer and operations reuse existing commerce/gateway. Priorities and placements below remain proposed where not explicitly approved.

Canonical approved PD-01–PD-12 baseline and R0–R5 / E01–E20 specification: https://github.com/TriAiiag/vertical-apps/issues/201#issuecomment-7882236826. Product direction is approved; implementation and release are not. R0–R5 do not replace R465 gates. E01–E20 remain authoritative acceptance journeys; QA-001–QA-014 are complementary working coverage groups, not replacements. Exact E-to-QA and existing test mappings remain OPEN.

### Approved acceptance and release index

- R0: approved product definition.
- R1: connected synthetic prototype.
- R2: integrated engineering candidate (parallel with R1).
- R3: isolated staging with actual app integration and physical UAT.
- R4: restricted authorized pilot.
- R5: public release.

| Journey | Approved scope | Proposed QA links (NOT-RUN) |
|---|---|---|
| E01 | farmer registration | QA-001 |
| E02 | returning profile | QA-001 / QA-008 |
| E03 | safe crop diagnosis | QA-002 |
| E04 | seller approval | QA-001 |
| E05 | harvest availability | QA-003 |
| E06 | procurement/receiving | QA-009 |
| E07 | guest browsing/serviceability | QA-004 / QA-008 |
| E08 | cart/quantity/pricing | QA-004 / QA-006 |
| E09 | COD exactly-once | QA-005 / QA-006 |
| E10 | online payment verification | QA-005 |
| E11 | shortage consent/adjustment | QA-007 |
| E12 | packing/dispatch | QA-009 |
| E13 | delivery/pickup/receipt | QA-009 / QA-008 |
| E14 | support/remedy | QA-011 |
| E15 | supplier settlement | QA-010 |
| E16 | financial reconciliation | QA-010 |
| E17 | offline interruption | QA-012 |
| E18 | cross-role/tenant denials | QA-008 |
| E19 | complete bilingual journeys | QA-013 |
| E20 | failure/recovery | QA-012 / QA-014 |

These proposed links are not exhaustive test mappings. Include negative/interruption controls, exact evidence and physical device UAT. All existing T4 security, privacy, money, AI safety, PG17, held-record, dependency, rollback and release gates remain. No commercial launch until all five readiness dimensions pass. R1 and R2 run in parallel.

### Reuse existing engineering evidence

- [191-row source screen census](https://github.com/TriAiiag/vertical-apps/issues/201#issuecomment-7839265634): existing surface IDs and pinned source; components are not necessarily reachable screens.
- [32-row capability audit](https://github.com/TriAiiag/vertical-apps/issues/201#issuecomment-7881143463): C01–C32 audit identifiers belong to AG's separate namespace; do not equate them to customer feature IDs in this register. Main and local L2 evidence remain distinct.
- [Open PR reconciliation](https://github.com/TriAiiag/vertical-apps/issues/201#issuecomment-7881329896) and [consolidated reuse packet](https://github.com/TriAiiag/vertical-apps/issues/201#issuecomment-7882798816): reuse existing findings, candidate pins and dependency decisions; do not repeat audits or infer current main inclusion from historical L2 evidence.

These links establish provenance, not completed row-level cross-mapping. Reconcile feature IDs with existing surface IDs, AG audit IDs, PD IDs, E01–E20, QA IDs and existing tests as bounded follow-up. No new audit framework or new engineering assignment. Do not cite this sandbox candidate as a durable repository artifact before landing.

## Feature inventory (preserved prior register)

### Farmer (41)

| ID | Feature | Disposition | Prior evidence label | Destination | Priority | Acceptance intent |
|---|---|---|---|---|---|---|
| F01 | Farmer dashboard | Connect | Partial | Home | P0 | Accurate farmer-specific summary |
| F02 | Crop scanning | Retain, reposition | Source | Home / My Farm | P0 | Capture and diagnosis journey |
| F03 | Farm video recording | Retain, reposition | Source | Home / Sell | P1 | Record, upload, retry |
| F04 | Real-time livestream | Defer | Unverified | Sell | P2 | Actual streaming capability |
| F05 | Crop diagnosis | Improve | Source, partial | My Farm | P0 | Validated diagnosis and uncertainty |
| F06 | Diagnosis history | Connect | Partial | My Farm | P1 | Persistent farmer-specific records |
| F07 | Secondary inspection | Retain, improve | Existing component | Diagnosis | P1 | Additional evidence submission |
| F08 | Farm plots | Connect | Synthetic fixtures | My Farm | P0 | Plot CRUD and ownership |
| F09 | Crop records | Connect | Unverified contract | My Farm | P0 | Crop-to-plot association |
| F10 | Farm tasks | Connect | Prototype | My Farm | P1 | Create, update, complete |
| F11 | Harvest calendar | Connect | Partial | My Farm | P1 | Accurate harvest dates |
| F12 | Weather | Connect | Dormant screen | Home | P1 | Freshness and provider failure |
| F13 | Agricultural advisory | Improve | Synthetic fixtures | My Farm | P1 | Expert-validated guidance |
| F14 | Remedy encyclopedia | Improve | Existing component | My Farm | P1 | Safe, sourced recommendations |
| F15 | Market prices | Connect | Synthetic fixtures | Sell | P1 | Real source and timestamp |
| F16 | Farmer registration | Improve | Partial | Onboarding | P0 | Registration and identity linkage |
| F17 | Seller approval | Connect | R544 pending | Sell | P0 | Approved seller eligibility |
| F18 | Produce listing | Retain, reposition | Source | Sell | P0 | Valid listing creation |
| F19 | Listing activation | Improve | Source | Sell | P0 | Approval and activation lifecycle |
| F20 | Listing management | Connect | Partial | Sell | P0 | Edit, pause and availability |
| F21 | Incoming orders | Retain | Source | Orders | P0 | Correct seller-specific orders |
| F22 | Order details | Improve | Partial | Orders | P0 | Correct quantities and status |
| F23 | Payment status | Retain | Source | Orders | P0 | COD and online status accuracy |
| F24 | Earnings | Improve | Dormant screen | Account | P0 | Accurate seller earnings |
| F25 | Settlements | Connect | Partial | Account | P0 | Reconciled settlement records |
| F26 | Expense records | Connect | Synthetic fixtures | Account | P1 | Valid expense persistence |
| F27 | Bank/UPI setup | Improve | Dormant screen | Account | P0* | Verified details, controlled changes |
| F28 | Phone OTP | Retain, improve | Source | Login | P0 | Login, expiry and retry |
| F29 | Secure credential storage | Retain | Source | Infrastructure | P0 | Secure restart and logout |
| F30 | Farmer profile | Connect | Partial | Account | P0 | Correct profile and ownership |
| F31 | Language preference | Improve | Source, partial | Login / Account | P0 | Telugu and English journeys |
| F32 | Camera/location permissions | Improve | Source | Contextual prompts | P0 | Denial and recovery |
| F33 | Voice assistance | Improve | Declared dependency | Contextual action | P1 | Telugu recognition and fallback |
| F34 | Offline synchronization | Improve | Partial | Infrastructure | P0 | Restart and reconnect |
| F35 | Offline queue viewer | Connect | Partial | Account | P1 | Accurate pending work |
| F36 | Notifications/inbox | Connect | Partial | Home / Account | P1 | Correct recipient and status |
| F37 | Help and support | Connect | Prototype | Account | P0 | Accessible support channel |
| F38 | Community/Chaupal | Defer | Synthetic fixtures | Later module | P2 | Moderation and relevance |
| F39 | Satellite/NDVI | Defer | Unverified | My Farm | P2 | Validated data provider |
| F40 | Themes and sunlight mode | Improve | Prototype | Account | P1 | Contrast and outdoor readability |
| F41 | Synthetic production claims | Remove | Mock-data evidence | Test environment only | P0 | No fabricated live records |

### Customer (42)

| ID | Feature | Disposition | Prior evidence label | Destination | Priority | Acceptance intent |
|---|---|---|---|---|---|---|
| C01 | Storefront | Retain, improve | Source | Home | P0 | Correct catalog |
| C02 | Guest browsing | Retain | Partial | Home / Browse | P0 | Browse without registration |
| C03 | Product search | Retain | Source | Browse | P0 | Relevant search results |
| C04 | Categories and filters | Improve | Partial | Browse | P1 | Correct filtering |
| C05 | Product details | Improve | Existing commerce UI | Browse | P0 | Accurate product information |
| C06 | Product origin and traceability | Improve | Partial | Product details | P1 | Evidence-backed claims |
| C07 | Farm videos | Reposition | Existing component | Product details | P1 | Correct farm association |
| C08 | Quality and freshness indicators | Improve | Partial | Product details | P0 | No unsupported claims |
| C09 | Cart | Retain | Source | Cart | P0 | Quantity and total correctness |
| C10 | Cart persistence | Retain | Source | Cart | P0 | Restart recovery |
| C11 | Product-specific units | Improve | Partial | Product / Cart | P0 | Valid increments and units |
| C12 | Stock availability | Improve | Unverified full contract | Product / Cart | P0 | Stock revalidation |
| C13 | Delivery pincode check | Connect | Unverified | Home / Checkout | P0 | Supported/unsupported areas |
| C14 | Delivery zones | Connect | Product decision | Checkout | P0 | Correct zone eligibility |
| C15 | Delivery fees | Connect | Product decision | Checkout | P0 | Correct fee calculation |
| C16 | Minimum order | Connect | Product decision | Checkout | P0 | Consistent enforcement |
| C17 | Scheduled delivery | Connect | Unverified | Checkout | P0 | Available delivery slots |
| C18 | Collection-point pickup | Connect | Product decision | Checkout | P0 | Correct pickup selection |
| C19 | Progressive registration | Improve | Partial | Checkout / Account | P0 | Registration when needed |
| C20 | Address management | Improve | Checkout state exists | Account | P0 | Correct delivery address |
| C21 | COD | Retain | Existing commerce contract | Checkout | P0 | Complete COD lifecycle |
| C22 | Online payment | Retain conditionally | Partial | Checkout | P0* | Payment reconciliation |
| C23 | Duplicate-order prevention | Improve | Client key + pending work | Checkout | P0 | Repeated request creates one order |
| C24 | Partial fulfillment | Connect | Unverified | Checkout / Orders | P0 | Customer-controlled shortages |
| C25 | Substitution preferences | Connect | Unverified | Checkout / Orders | P0 | Customer consent preserved |
| C26 | Order tracking | Retain, improve | Partial | Orders | P0 | Accurate authorized tracking |
| C27 | Order history | Retain | Source | Orders | P0 | Correct account history |
| C28 | Receipts | Improve | PR #190/#191 pending | Orders | P0 | Authorized receipt access |
| C29 | Cancellation and refunds | Improve | Unverified full contract | Orders | P0 | Correct eligibility and accounting |
| C30 | Dispute submission | Reposition | Source state | Order Help | P0 | Submit against eligible order |
| C31 | Dispute administration | Remove from customer UI | Staff responsibility | Operations | P0 | Staff-only adjudication |
| C32 | Customer support | Improve | Partial | Account / Orders | P0 | Support request lifecycle |
| C33 | Profile-based greeting | Improve | Product decision | Home | P1 | Correct customer identity |
| C34 | Favorites | Connect | Unverified | Account / Browse | P1 | Saved preferences |
| C35 | Reorder | Connect | Unverified | Orders | P1 | Current stock and prices |
| C36 | Recommendations | Defer advanced AI | Unverified | Home | P2 | Relevant and grounded |
| C37 | Vitality | Defer or reposition | Source | Optional content | P2 | Clear commercial relevance |
| C38 | Voice shopping | Improve | Existing gateway component | Browse | P1 | Correct item and quantity |
| C39 | Language preference | Improve | Product decision | Home / Account | P0 | Bilingual purchase journey |
| C40 | Offline catalog | Retain, improve | Service worker | Browse | P1 | Accurate cached-data indication |
| C41 | Loading/error/empty states | Improve | Partial | All screens | P0 | Distinguish failure from empty |
| C42 | Customer Android experience | Connect | Platform unverified | Entire app | P1 | Physical device journey |

### Operations (38)

| ID | Feature | Disposition | Prior evidence label | Destination | Priority | Acceptance intent |
|---|---|---|---|---|---|---|
| O01 | Operations overview | Improve | Existing admin shell | Overview | P0 | Accurate operational metrics |
| O02 | Staff authentication | Improve | AdminGate exists | Login | P0 | Authorized staff access |
| O03 | Staff role permissions | Connect | Full contract unverified | Settings | P0 | Role-specific access |
| O04 | Farmer verification | Retain, improve | Source | Suppliers | P0 | Valid verification lifecycle |
| O05 | Seller approval | Connect | R544 pending | Suppliers | P0 | Authorized approval |
| O06 | Supplier categories | Connect | Product decision | Suppliers | P0 | Distinct supplier types |
| O07 | Document verification | Improve | Source | Suppliers | P0 | Private authorized records |
| O08 | Farm boundary mapping | Retain, improve | Source | Suppliers | P1 | Valid farm boundary |
| O09 | Referral management | Evaluate, reposition | Source | Suppliers | P2 | Valid referral attribution |
| O10 | Procurement planning | Connect | Unverified | Procurement | P0 | Demand-based purchasing |
| O11 | Collection-point intake | Connect | Product decision | Procurement | P0 | Quantity and supplier receipt |
| O12 | Product administration | Retain | Source | Inventory | P0 | Authorized product changes |
| O13 | Quality inspection | Improve | Partial | Quality | P0 | Recorded quality decision |
| O14 | Laboratory dashboard | Reposition | Existing route link | Quality | P1 | Valid laboratory workflow |
| O15 | AI arbiter review | Retain, improve | Existing route / #181 | Quality | P0 | Authorized confidence decisions |
| O16 | Inventory stock | Connect | Unverified full contract | Inventory | P0 | Stock reconciliation |
| O17 | Wastage and spoilage | Connect | Unverified | Inventory | P1 | Accurate loss records |
| O18 | Order administration | Retain, improve | Source | Orders | P0 | Valid status transitions |
| O19 | Order date filters | Retain | Source | Orders | P1 | Correct date selection |
| O20 | Fulfillment and packing | Improve | Partial | Orders | P0 | Correct packed quantities |
| O21 | Shortage handling | Connect | Unverified | Orders | P0 | Approved partial fulfillment |
| O22 | Delivery scheduling | Connect | Partial | Delivery | P0 | Valid route/slot allocation |
| O23 | Delivery status | Retain, improve | Source | Delivery | P0 | Accurate delivery updates |
| O24 | Customer notifications | Improve | Source | Delivery / Support | P0 | Correct event and recipient |
| O25 | Notification failures | Retain, improve | Source | Exceptions | P1 | Failed notification recovery |
| O26 | COD reconciliation | Improve | Existing financial work | Finance | P0 | Cash matches orders |
| O27 | Online reconciliation | Improve | Partial | Finance | P0* | Payment matches settlement |
| O28 | Farmer settlements | Improve | R544 / financial work | Finance | P0 | Correct supplier payments |
| O29 | Commission and resale accounting | Connect | Product decision | Finance | P0 | Correct revenue attribution |
| O30 | Profit and loss dashboard | Retain, verify | Existing route | Finance | P1 | Reconciled P&L |
| O31 | Dispute management | Connect | Partial | Support | P0 | Controlled resolution |
| O32 | Refund administration | Improve | Unverified full contract | Finance / Support | P0 | Authorized refund lifecycle |
| O33 | Executive analytics | Reposition | Existing route | Overview | P1 | Grounded metrics |
| O34 | Transition dashboard | Evaluate | Existing route | Internal tools | P2 | Establish actual business purpose |
| O35 | Audit trail | Improve | Unverified full contract | Settings | P0 | Attributable sensitive actions |
| O36 | Delivery zone configuration | Connect | Product decision | Settings | P0 | Valid pricing and coverage |
| O37 | Backup and recovery | Retain existing plan | Phase D | Infrastructure | P0 | Successful restore drill |
| O38 | Advanced AI optimization | Defer | Product decision | Analytics | P2 | Validated decision support |

## QA coverage register

All acceptance checks below are NOT-RUN in this receipt. Mappings are proposed, non-exhaustive; existing test IDs take precedence.

| ID | Journey | Existing evidence/dependency | Remaining acceptance | Feature links |
|---|---|---|---|---|
| QA-001 | Onboarding and seller approval | Farmer verification; R544 | Complete approval lifecycle | F16–F20; O04–O07 |
| QA-002 | Crop diagnosis and low-confidence review | Existing simulator; #181 | Validated result and expert review | F02,F05–F07,F13–F14; O13–O15 |
| QA-003 | Listing, quality approval and sale | Product activation; inventory | Connected journey | F18–F23; C01,C05,C08,C12; O11–O16 |
| QA-004 | Delivery eligibility, fees and minimum order | Cluster service; delivery routes | Pincode, fees, slots and pickup | C13–C18; O22,O36 |
| QA-005 | COD and online payment lifecycle | Checkout schema; payment mirror test | Integrated payment verification | C21–C22; F23; O26–O27 |
| QA-006 | Concurrent orders and duplicate prevention | Idempotency; atomic checkout; #148 | Exactly-once business outcome | C09–C12,C23; O16 |
| QA-007 | Shortages and substitution consent | Partial-refund component | Customer consent and adjustments | C24–C25; O20–O21 |
| QA-008 | Privacy, receipts and authorization | RLS; #188/#190/#191 | Applicable role and ownership tests | F21,F28–F30; C26–C28,C31; O02–O03,O07,O35 |
| QA-009 | Procurement, packing and delivery | Packing list; order dashboard | End-to-end fulfillment | O10–O12,O16–O25; F21–F22 |
| QA-010 | Earnings and settlements | Payout processor; digest; evals | Financial reconciliation | F24–F27; O26–O30 |
| QA-011 | Cancellation, disputes and refunds | Refund endpoint | Complete resolution lifecycle | C29–C32; O31–O32 |
| QA-012 | Offline restart and synchronization | Native sync hook; service worker | Restart and recovery | F29,F34–F35; C10,C40 |
| QA-013 | Telugu, accessibility and physical Android | Rev14; axe; Playwright | Physical device and accessibility | F31–F33,F37,F40; C39,C41–C42 |
| QA-014 | Backup, restore and rollback | Phase D packet | Restore and rollback evidence | O37 |

## Supplemental QA reconciliation — F1

Original QA rows remain unchanged. The following proposed mappings supplement them; slash-separated numbers denote QA IDs. P0 assertions are mandatory proposed acceptance checks, not executed tests. P1 acceptance intents remain open; P2 dispositions are proposals, not new owner deferrals. All 32 rows: runtime NOT-RUN; exact test paths, fixtures, ownership and contract mapping OPEN.

| Feature | Priority | Proposed coverage/disposition | Acceptance assertion or admission condition |
|---|---|---|---|
| F01 | P0 | QA-008/013 | Own farmer summary matches authorized source; empty/error states truthful; another farmer’s data never appears. |
| F08 | P0 | QA-001/008 | Create/read/update/delete own synthetic plot and persist after reload; reject invalid geometry or unauthorized plot access. |
| F09 | P0 | QA-002/008/012 | Crop record persists against correct owned plot; reject invalid or foreign plot; interrupted save does not duplicate record. |
| F41 | P0 | QA-003/008/013 | Production-configured views show only authorized real records or truthful empty/unavailable states; synthetic inventory, ratings, farm logs and claims cannot appear as real. Cross-cutting release control. |
| C02 | P0 | QA-004/008 | Guest can browse public catalog without OTP; private orders/profile inaccessible; unavailable serviceability clearly shown. |
| C03 | P0 | QA-004/013 | Known synthetic query returns relevant catalog items; no match distinct from provider failure; Telugu query and accessible controls checked. |
| C19 | P0 | QA-001/008 | Guest browsing continues until verification required; valid OTP advances intended flow; invalid/expired OTP fails closed without creating duplicate identity. |
| C20 | P0 | QA-004/008 | Save/select owned structured address; verify serviceability and fee before order; invalid/unserviceable or another customer’s address rejected. |
| O01 | P0 | QA-008/009/010 | Authorized staff overview reconciles synthetic orders, stock and financial source totals; stale/error state explicit; restricted metrics not visible to unauthorized staff. |
| F03 | P1 | QA-003/012 | Recorded clip upload/retry and correct farm association; no false livestream claim. |
| F10 | P1 | QA-001/012 | Owned task create/update/complete and interrupted save recovery. |
| F11 | P1 | QA-003/012 | Harvest dates and availability consistent; invalid dates rejected. |
| F12 | P1 | QA-013 | Provider freshness and unavailable state; no fabricated weather. |
| F15 | P1 | QA-003/013 | Market price source, units and timestamp; stale/unavailable distinct. |
| F36 | P1 | QA-008/012 | Correct recipient, status and retry; no cross-user leakage. |
| C04 | P1 | QA-004/013 | Category/filter results correct; empty distinct from failure. |
| C06 | P1 | QA-003/008 | Origin claims backed by authorized source records. |
| C07 | P1 | QA-003/008 | Correct farm association and authorized video access. |
| C33 | P1 | QA-008/013 | Correct profile greeting; neutral guest fallback. |
| C34 | P1 | QA-008/012 | Owned favorites persist; no cross-account carryover. |
| C35 | P1 | QA-005/006 | Reorder uses current price/stock and explicit confirmation. |
| C38 | P1 | QA-004/013 | Voice input correctly resolves item/quantity; confirmation before action. |
| O08 | P1 | QA-001/008 | Authorized valid boundary; reject invalid or foreign geometry. |
| O33 | P1 | QA-009/010 | Analytics reconcile source totals; freshness and role restrictions. |
| F04 | P2 | Deferred | Actual streaming capability, cost and safety approval before admission. |
| F38 | P2 | Deferred | Community purpose, moderation and privacy approval. |
| F39 | P2 | Deferred | Validated satellite provider, accuracy and cost approval. |
| C36 | P2 | Deferred/evaluate | Advanced AI recommendations deferred; basic approved relevant recommendations remain PD-09; validate grounded relevance. |
| C37 | P2 | Deferred/evaluate | Establish commercial relevance and owner placement decision. |
| O09 | P2 | Evaluate | Referral attribution, consent and business rules before admission. |
| O34 | P2 | Evaluate | Establish business purpose and role restrictions before admission. |
| O38 | P2 | Deferred | Validated decision support; no autonomous financial actions; owner approval. |

Accounting: 89 originally mapped + 24 supplemental proposed mappings + 8 deferred/evaluation = 121 accounted for. 113 have proposed QA links; 8 have explicit disposition. This is not test execution or release coverage.

## Seven P0 contract overlays

These carry forward the preceding source-inspection receipt; no fresh runtime evidence. Each finding has basis=source read, state=verified for the cited narrow observation; complete business contract=untested/assumed. Confidence moderate, subject to later effective migrations and PRs. Falsifier for each: pinned source or successor diff demonstrating the missing contract, followed by applicable acceptance evidence. No missing-feature claim solely from search absence.

### P0-01 — Staff permissions

- Classification: PARTIAL.
- Links: O02,O03,O35; QA-008.
- Observation: Existing role-claim policies; staff specialization unverified. Admin UI is a separate prior observation, not established by this migration citation.
- Evidence: [supabase/migrations/20260825000000_add_missing_rls.sql:L77-L103](https://github.com/TriAiiag/vertical-apps/blob/5f76fe5d4ca9a3daea72405e0a9a13dfa8246edc/supabase/migrations/20260825000000_add_missing_rls.sql#L77-L103).
- Next: Trace staff role matrix and effective policies; deny unauthorized actions.
- Runtime: NOT-RUN; implementation owner not newly assigned.

### P0-02 — Supplier approval

- Classification: PARTIAL / R544 HOLD.
- Links: F16–F20; O04–O06; QA-001.
- Observation: Product activation exists; seller approval candidate not established on main.
- Evidence: [apps/os-gateway/src/app/api/products/activate/route.ts:L8-L105](https://github.com/TriAiiag/vertical-apps/blob/5f76fe5d4ca9a3daea72405e0a9a13dfa8246edc/apps/os-gateway/src/app/api/products/activate/route.ts#L8-L105).
- Next: Reuse R544; verify approval and ownership; no duplicate implementation.
- Runtime: NOT-RUN; implementation owner not newly assigned.

### P0-03 — Delivery eligibility

- Classification: PARTIAL.
- Links: C13–C18; O22,O36; QA-004.
- Observation: Cluster membership is informational in inspected checkout; delivery grouping is not serviceability.
- Evidence: [apps/os-gateway/src/features/checkout/checkout-service.ts:L80-L95](https://github.com/TriAiiag/vertical-apps/blob/5f76fe5d4ca9a3daea72405e0a9a13dfa8246edc/apps/os-gateway/src/features/checkout/checkout-service.ts#L80-L95).
- Next: Verify zone/pincode, fee, minimum, slot and pickup contract.
- Runtime: NOT-RUN; implementation owner not newly assigned.

### P0-04 — Inventory

- Classification: PARTIAL.
- Links: C11–C12; O10–O17; QA-003/006/009.
- Observation: Inventory release helper exists; effective migration and physical stock lineage unresolved.
- Evidence: [apps/os-gateway/src/features/checkout/inventory-manager.ts:L7-L28](https://github.com/TriAiiag/vertical-apps/blob/5f76fe5d4ca9a3daea72405e0a9a13dfa8246edc/apps/os-gateway/src/features/checkout/inventory-manager.ts#L7-L28).
- Next: Trace reservation, intake, quality, rollback and concurrent stock tests.
- Runtime: NOT-RUN; implementation owner not newly assigned.

### P0-05 — Checkout

- Classification: SUBSTANTIAL / HOLD.
- Links: C11,C21–C23; QA-005/006.
- Observation: Key forwarded through service to RPC; quantity schema uses 0.25 increments ([schema L20](https://github.com/TriAiiag/vertical-apps/blob/5f76fe5d4ca9a3daea72405e0a9a13dfa8246edc/apps/os-gateway/src/features/checkout/schemas.ts#L20)); service forwarding ([L195](https://github.com/TriAiiag/vertical-apps/blob/5f76fe5d4ca9a3daea72405e0a9a13dfa8246edc/apps/os-gateway/src/features/checkout/checkout-service.ts#L195)); end-to-end replay not established.
- Evidence: [apps/os-gateway/src/features/checkout/order-persister.ts:L59-L97](https://github.com/TriAiiag/vertical-apps/blob/5f76fe5d4ca9a3daea72405e0a9a13dfa8246edc/apps/os-gateway/src/features/checkout/order-persister.ts#L59-L97).
- Next: Reconcile #148/R544; verify product-specific increments and repeated-order outcomes.
- Runtime: NOT-RUN; implementation owner not newly assigned.

### P0-06 — Partial fulfillment

- Classification: COMPONENT EXISTS / WORKFLOW UNVERIFIED.
- Links: C24–C25,C29; O20–O21,O32; QA-007/011.
- Observation: Partial refund endpoint exists; customer consent and stock/settlement adjustment workflow unverified.
- Evidence: [apps/os-gateway/src/app/api/admin/orders/%5Bid%5D/refund/route.ts:L30-L77](https://github.com/TriAiiag/vertical-apps/blob/5f76fe5d4ca9a3daea72405e0a9a13dfa8246edc/apps/os-gateway/src/app/api/admin/orders/%5Bid%5D/refund/route.ts#L30-L77).
- Next: Trace consent, shortage, substitute and cancellation; preserve financial invariants.
- Runtime: NOT-RUN; implementation owner not newly assigned.

### P0-07 — Settlements

- Classification: SUBSTANTIAL / COMPLIANCE HOLD.
- Links: F24–F27; O26–O30; QA-010.
- Observation: Payout processor has explicit compliance hold; earnings are not paid settlements.
- Evidence: [apps/os-gateway/src/app/api/cron/payout/route.ts:L43-L51](https://github.com/TriAiiag/vertical-apps/blob/5f76fe5d4ca9a3daea72405e0a9a13dfa8246edc/apps/os-gateway/src/app/api/cron/payout/route.ts#L43-L51).
- Next: Verify KYC, ledger, commission/resale, COD/online and accountant-approved treatment.
- Runtime: NOT-RUN; implementation owner not newly assigned.

Additional source anchors from preceding receipt:

- [apps/os-gateway/src/features/checkout/schemas.ts:L14-L43](https://github.com/TriAiiag/vertical-apps/blob/5f76fe5d4ca9a3daea72405e0a9a13dfa8246edc/apps/os-gateway/src/features/checkout/schemas.ts#L14-L43)
- [apps/os-gateway/src/app/api/orders/checkout/route.ts:L37-L87](https://github.com/TriAiiag/vertical-apps/blob/5f76fe5d4ca9a3daea72405e0a9a13dfa8246edc/apps/os-gateway/src/app/api/orders/checkout/route.ts#L37-L87)
- [apps/os-gateway/src/features/checkout/checkout-service.ts:L191-L220](https://github.com/TriAiiag/vertical-apps/blob/5f76fe5d4ca9a3daea72405e0a9a13dfa8246edc/apps/os-gateway/src/features/checkout/checkout-service.ts#L191-L220)
- [apps/os-gateway/src/__tests__/checkout/payment-mirror.contract.test.ts:L74-L96](https://github.com/TriAiiag/vertical-apps/blob/5f76fe5d4ca9a3daea72405e0a9a13dfa8246edc/apps/os-gateway/src/__tests__/checkout/payment-mirror.contract.test.ts#L74-L96)
- [apps/os-gateway/src/app/admin/routes/page.tsx](https://github.com/TriAiiag/vertical-apps/blob/5f76fe5d4ca9a3daea72405e0a9a13dfa8246edc/apps/os-gateway/src/app/admin/routes/page.tsx)
- [apps/os-gateway/src/app/api/admin/orders/packing-list/route.ts:L6-L33](https://github.com/TriAiiag/vertical-apps/blob/5f76fe5d4ca9a3daea72405e0a9a13dfa8246edc/apps/os-gateway/src/app/api/admin/orders/packing-list/route.ts#L6-L33)
- [apps/os-gateway/src/app/api/farmer/payout-setup/route.ts:L79-L85](https://github.com/TriAiiag/vertical-apps/blob/5f76fe5d4ca9a3daea72405e0a9a13dfa8246edc/apps/os-gateway/src/app/api/farmer/payout-setup/route.ts#L79-L85)
- [docs/payout/payout-digest.md:L20-L44](https://github.com/TriAiiag/vertical-apps/blob/5f76fe5d4ca9a3daea72405e0a9a13dfa8246edc/docs/payout/payout-digest.md#L20-L44)

## Existing work and gates

PRs #148 checkout, #181 AI authorization, #188 farmer privacy, #189 regression coverage, #190 receipt authorization, #191 guest tracking, #194 identity, #200 tokens, #166 traceability, #142 financial integrity: reconcile unique deltas, not title-only merge decisions. This is a selected list, not all 21 open PRs at the V2 review. Adjacent #143/#146/#159/#161/#176 also require reconciliation where applicable; remaining #150/#165/#178/#186/#193/#149 are not implied resolved. Full diff review outstanding. R544 candidate separate from main; preserve accepted Phase B/C evidence. Latest custody: https://github.com/TriAiiag/vertical-apps/issues/103#issuecomment-7974615804. Staging consolidation: https://github.com/TriAiiag/vertical-apps/issues/152#issuecomment-7942741712. No staging target approval implied. Existing QA tools and evals must be inventoried by exact test path; payment mirror test is source-inspected, not run. No new harness. Physical Android, installed PWA, production hydration and release-font accessibility remain NOT-RUN.

## Review and change control

Before editing a feature, check pinned source, existing findings, open PRs and latest #103/#201/#152. Record exact SHA, file:line or test command/output, environment, fixture, timestamp, evidence basis and state, limitations, durability, responsible seat, next action and falsifier. Link QA IDs and existing test IDs. Review only changed rows; preserve old IDs and prior receipts. Any proposed new scope or deferral requires owner decision where applicable. P6 publication and P12 closure deferred; no self-approval. Strongest counterargument: prior register is not an exhaustive source inventory and may misclassify existing functionality; full contract tracing can reduce proposed work. No new runtime verification or final independent landing acceptance. Hard $0.

### V2 review history (append-only)

Original producer declaration above describes V1 preparation. The subsequent Qwen-relayed receipt self-identifies Claude / Anthropic, assigned UX-C2, with Rev1–Rev14 authorship; underlying model identity is self-reported, not independently attested. Structural counts corroborated only; no fresh repository source inspection, no independent acceptance. Session/invocation ID not supplied. Do not count UX-C2 and UX-C3 as separate votes. PD-12 omission sustained and corrected above; task.md heading confirmed at main line 1. Original source evidence labels and runtime NOT-RUN states preserved. Fresh qualified source-backed review remains pending. V2 producer: ChatGPT / OpenAI, current conversation, invocation ID unavailable, prior context reused, zero independent workers invoked.

### V3 review history (append-only)

Owner approved Option A, documentation preparation only. V2 independent receipt: https://github.com/TriAiiag/vertical-apps/issues/201#issuecomment-7984093949; coordination: https://github.com/TriAiiag/vertical-apps/issues/103#issuecomment-7984115024. Gemini Helium (XHigh), Google, fresh Antigravity session `1a0e83fa-5ccf-4a7a-8895-e13781f43754`, zero workers, reported 15/15 pinned source blobs, 135/135 row parity and PARTIAL verdict. Same-provider overlap with upstream AG records disclosed; not an independent re-audit of those records. V3 producer: ChatGPT / OpenAI, current conversation, invocation ID unavailable, prior context reused, zero independent workers invoked. V3 corrects F1–F4; independent delta acceptance pending. Prior V2 producer declaration and pending status above are historical, not current claims. No application execution. Landing AUTH HOLD; CH-05 and P12 pending.
