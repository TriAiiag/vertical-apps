/**
 * r181 — /api/farmer/payout-setup behavior tests (Issue #145 part A + PR #146
 * adjudication Blocker C / PAY-N*).
 *
 * Same design principle as the context tests: the supabase mock returns the REAL
 * supabase-js contract envelope, so destructuring regressions cannot pass.
 *
 * Pins:
 *  - GET/POST resolve the farmer via farmers.user_id = session.userId; writes
 *    target the farmer ENTITY id; a client-supplied farmer_id is never honored;
 *  - POST never stamps payout_kyc_status (self-verification closed — the only
 *    legitimate writer is PR #142's admin workflow);
 *  - bank fields are written as envelopes (bank_*_encrypted) with plaintext
 *    columns blanked — never plaintext-only (Phase-6 L-7);
 *  - responses leak neither raw bank values nor envelopes (string-scanned);
 *  - GET masks BOTH account number and IFSC;
 *  - alerts fire only AFTER the update commits (event order asserted);
 *  - malformed JSON / empty payloads / bad formats / explicit nulls → 400;
 *  - unverified KYC → 403 with no write and no alert.
 */

import { NextRequest } from "next/server";

const AUTH_USER_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const FARMER_ROW_ID = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const OTHER_FARMER_ID = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
const PHONE = "+919000000000";

const events: string[] = [];

jest.mock("@/lib/security/with-auth", () => ({
  withFarmerAuth: (handler: any) => async (req: any, ctx?: any) =>
    handler({ userId: AUTH_USER_ID, user: { id: AUTH_USER_ID }, role: "farmer" }, req, ctx),
}));
jest.mock("@/lib/supabase", () => ({ getSupabaseServerAdmin: jest.fn() }));
jest.mock("@/lib/security/rate-limit", () => ({
  checkRateLimit: jest.fn(async () => false),
}));
jest.mock("@/lib/security/ip-utils", () => ({
  getClientIP: jest.fn(() => "127.0.0.1"),
}));
jest.mock("@/lib/sentry/error-monitor", () => ({
  withErrorMonitoring: (handler: any) => handler,
}));
jest.mock("@/lib/integrations/whatsapp", () => ({
  sendWhatsAppAlert: jest.fn(async () => { events.push("alert"); return true; }),
}));
// Deterministic field-crypto double with the real mask semantics ('****'+last4).
jest.mock("@/lib/security/field-crypto", () => ({
  BankAccountCrypto: {
    encrypt: (s: string) => `enc:acct:${s}`,
    decrypt: (e: string) => String(e).replace(/^enc:acct:/, ""),
    mask: (v: string) => (v ? "****" + String(v).slice(-4) : "****"),
  },
  IfscCrypto: {
    encrypt: (s: string) => `enc:ifsc:${s}`,
    decrypt: (e: string) => String(e).replace(/^enc:ifsc:/, ""),
    mask: (v: string) => (v ? "****" + String(v).slice(-4) : "****"),
  },
}));

import { GET, POST } from "../../app/api/farmer/payout-setup/route";
import { getSupabaseServerAdmin } from "@/lib/supabase";
import { sendWhatsAppAlert } from "@/lib/integrations/whatsapp";

interface ContractResult {
  success: boolean; error: any; data: any; count: number | null; status: number; statusText: string;
}
interface RecordedChain {
  table: string; ops: string[]; filters: Array<[string, any]>; updatePayload?: Record<string, unknown>;
}

let scripted: ContractResult[] = [];
let chains: RecordedChain[] = [];

function contract(data: any, error: any = null): ContractResult {
  return { success: !error, error, data, count: null, status: error ? 400 : 200, statusText: error ? "Bad Request" : "OK" };
}

function buildClient() {
  return {
    from(table: string) {
      const rec: RecordedChain = { table, ops: [], filters: [] };
      chains.push(rec);
      const chain: any = {
        select(_cols?: string) { rec.ops.push("select"); return chain; },
        update(payload: Record<string, unknown>) {
          rec.ops.push("update"); rec.updatePayload = payload;
          events.push("update");
          return chain;
        },
        eq(col: string, val: any) { rec.filters.push(["eq", [col, val]]); return chain; },
        neq(col: string, val: any) { rec.filters.push(["neq", [col, val]]); return chain; },
        single() { rec.ops.push("single"); return Promise.resolve(scripted.shift() ?? contract(null)); },
        then(resolve: any, reject: any) {
          return Promise.resolve(scripted.shift() ?? contract(null)).then(resolve, reject);
        },
      };
      return chain;
    },
  };
}

const getReq = () => new NextRequest("http://localhost:3000/api/farmer/payout-setup");
const postReq = (body: any, raw = false) =>
  new NextRequest("http://localhost:3000/api/farmer/payout-setup", {
    method: "POST",
    ...(raw ? { body: "<<<not-json>>>" } : { body: JSON.stringify(body) }),
    headers: { "content-type": "application/json" },
  });

beforeEach(() => {
  scripted = [];
  chains = [];
  events.length = 0;
  (getSupabaseServerAdmin as jest.Mock).mockReturnValue(buildClient());
  (sendWhatsAppAlert as jest.Mock).mockClear();
});

const verifiedFarmer = { id: FARMER_ROW_ID, phone: PHONE, payout_kyc_status: "VERIFIED" };

describe("GET /api/farmer/payout-setup", () => {
  it("P1: resolves via user_id and masks BOTH bank fields in the response", async () => {
    scripted = [
      contract({
        id: FARMER_ROW_ID, name: "Ramesh", phone: PHONE,
        payout_upi_id: "old@upi",
        bank_account_number: "123456789012",       // legacy plaintext
        bank_ifsc_code: "SBIN0001234",
        payout_kyc_status: "VERIFIED",
        payout_upi_pending: null, payout_upi_change_requested_at: null,
      }),
    ];
    const res = await GET(getReq() as any);
    const body = await res.json();
    const raw = JSON.stringify(body);

    expect(res.status).toBe(200);
    expect(body.farmer_id).toBe(FARMER_ROW_ID);
    expect(body.bank_account_number).toBe("****9012");
    expect(body.bank_ifsc_code).toBe("****1234"); // r181: masked on GET too
    expect(raw).not.toContain("123456789012");
    expect(raw).not.toContain("SBIN0001234");
    const farmersChain = chains.find((c) => c.table === "farmers")!;
    expect(farmersChain.filters).toContainEqual(["eq", ["user_id", AUTH_USER_ID]]);
  });

  it("P2: zero-row mapping returns 404", async () => {
    scripted = [contract(null, { code: "PGRST116", message: "Cannot coerce the result to a single JSON object" })];
    const res = await GET(getReq() as any);
    expect(res.status).toBe(404);
  });
});

describe("POST /api/farmer/payout-setup", () => {
  it("P3: UNVERIFIED farmer gets 403, no write, no alert", async () => {
    scripted = [contract({ id: FARMER_ROW_ID, phone: PHONE, payout_kyc_status: "UNVERIFIED" })];
    const res = await POST(postReq({ payout_upi_id: "evil@upi" }) as any);
    expect(res.status).toBe(403);
    expect(chains.find((c) => c.ops.includes("update"))).toBeUndefined();
    expect(sendWhatsAppAlert).not.toHaveBeenCalled();
  });

  it("P4: VERIFIED UPI change stages pending value, never stamps KYC, alerts AFTER update", async () => {
    scripted = [
      contract(verifiedFarmer),
      contract({
        id: FARMER_ROW_ID, payout_upi_id: "old@upi", payout_upi_pending: "new@upi",
        payout_kyc_status: "VERIFIED", payout_upi_change_requested_at: "2026-11-05T10:00:00Z",
      }),
    ];
    const res = await POST(postReq({ payout_upi_id: "new@upi" }) as any);
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.message).toMatch(/staged/i);
    const updateChain = chains.find((c) => c.ops.includes("update"))!;
    // Write targets the ENTITY id resolved from user_id — not the auth id, not a client id
    expect(updateChain.filters).toContainEqual(["eq", ["id", FARMER_ROW_ID]]);
    expect(updateChain.filters).not.toContainEqual(["eq", ["id", AUTH_USER_ID]]);
    // Self-verification closed: the route must not stamp payout_kyc_status
    expect(updateChain.updatePayload).not.toHaveProperty("payout_kyc_status");
    expect(updateChain.updatePayload).toMatchObject({ payout_upi_pending: "new@upi" });
    // Alert ordering: committed update first, alert second
    expect(events).toEqual(["update", "alert"]);
    expect(sendWhatsAppAlert).toHaveBeenCalledTimes(1);
  });

  it("P5: bank fields write envelopes + blank plaintext; response leaks nothing", async () => {
    scripted = [
      contract(verifiedFarmer),
      contract({
        id: FARMER_ROW_ID, payout_upi_id: "old@upi", payout_kyc_status: "VERIFIED",
        payout_upi_pending: null, payout_upi_change_requested_at: null,
      }),
    ];
    const res = await POST(postReq({
      bank_account_number: "9876543210",
      bank_ifsc_code: "sbin0001234", // lowercase on the wire — normalized
    }) as any);
    const body = await res.json();
    const raw = JSON.stringify(body);

    expect(res.status).toBe(200);
    const updateChain = chains.find((c) => c.ops.includes("update"))!;
    expect(updateChain.updatePayload).toMatchObject({
      bank_account_number_encrypted: "enc:acct:9876543210",
      bank_account_number: null,
      bank_ifsc_encrypted: "enc:ifsc:SBIN0001234",
      bank_ifsc_code: null,
    });
    // No plaintext-only write of bank data, ever (Phase-6 L-7)
    expect(updateChain.updatePayload!.bank_account_number).not.toBe("9876543210");
    expect(raw).not.toContain("9876543210");
    expect(raw).not.toContain("SBIN0001234");
    expect(raw).not.toContain("enc:acct:");
    expect(raw).not.toContain("enc:ifsc:");
    // Bank change alone triggers exactly one alert, after the write
    expect(events).toEqual(["update", "alert"]);
  });

  it("P6: malformed JSON body returns 400 (not 500)", async () => {
    const res = await POST(postReq(null, true) as any);
    expect(res.status).toBe(400);
  });

  it("P7: invalid formats are rejected before any DB call", async () => {
    const badBodies = [
      { payout_upi_id: "not-a-vpa" },
      { payout_upi_id: "x@y", bank_ifsc_code: "XXXX" },
      { bank_account_number: "123" }, // < 5 digits — also the mask-echo edge
      { bank_account_number: "abc123" },
    ];
    for (const b of badBodies) {
      const res = await POST(postReq(b) as any);
      expect(res.status).toBe(400);
    }
    expect(chains.length).toBe(0);
  });

  it("P8: empty payload and explicit-null fields return 400 (no no-op success)", async () => {
    for (const b of [{}, { payout_upi_id: null }, { bank_account_number: null }]) {
      const res = await POST(postReq(b) as any);
      expect(res.status).toBe(400);
    }
    expect(chains.length).toBe(0);
    expect(sendWhatsAppAlert).not.toHaveBeenCalled();
  });

  it("P9: client-supplied farmer_id is ignored — ownership comes from the session", async () => {
    scripted = [
      contract(verifiedFarmer),
      contract({ id: FARMER_ROW_ID, payout_upi_id: "old@upi", payout_kyc_status: "VERIFIED",
        payout_upi_pending: "evil@upi", payout_upi_change_requested_at: "2026-11-05T10:00:00Z" }),
    ];
    const res = await POST(postReq({ farmer_id: OTHER_FARMER_ID, payout_upi_id: "evil@upi" }) as any);
    expect(res.status).toBe(200);
    const updateChain = chains.find((c) => c.ops.includes("update"))!;
    expect(updateChain.filters).toContainEqual(["eq", ["id", FARMER_ROW_ID]]);
    expect(updateChain.filters).not.toContainEqual(["eq", ["id", OTHER_FARMER_ID]]);
  });

  it("P10: update error returns 500 and sends NO alert (commit-before-notify)", async () => {
    scripted = [
      contract(verifiedFarmer),
      contract(null, { code: "XX000", message: "write failed" }),
    ];
    const res = await POST(postReq({ payout_upi_id: "new@upi" }) as any);
    expect(res.status).toBe(500);
    expect(sendWhatsAppAlert).not.toHaveBeenCalled();
  });
});
