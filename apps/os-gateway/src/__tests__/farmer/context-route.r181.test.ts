/**
 * r181 — /api/farmer/context behavior tests (Issue #145 part B).
 *
 * Design principle (r180 adjudication §6): the supabase mock returns the REAL
 * supabase-js 2.107.0 contract envelope — { success, error, data, count, status,
 * statusText } — verified against the live project with the exact pinned SDK
 * version. Any route code that destructures entity keys (`const { farmer }`)
 * instead of `data` immediately fails these tests. A string-presence test can
 * certify a broken route; these cannot.
 *
 * Pins:
 *  - ownership resolves via farmers.user_id = session.userId (auth.users.id),
 *    never farmers.id = session.userId;
 *  - child queries key off the returned farmer ENTITY id;
 *  - 0-row / error states have deliberate HTTP codes (404 / 500), not silent zeros;
 *  - weeklyOrders is a true 7-day count; sleepingCustomers is derived, not 0;
 *  - revenue counts only PAID/COD_PAID non-cancelled items.
 */

import { NextRequest } from "next/server";

const AUTH_USER_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";   // auth.users.id
const FARMER_ROW_ID = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb"; // farmers.id (different on purpose)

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

import { GET } from "../../app/api/farmer/context/route";
import { getSupabaseServerAdmin } from "@/lib/supabase";

// ── contract-shaped supabase mock ────────────────────────────────────────────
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
        update(payload: Record<string, unknown>) { rec.ops.push("update"); rec.updatePayload = payload; return chain; },
        eq(col: string, val: any) { rec.filters.push(["eq", [col, val]]); return chain; },
        neq(col: string, val: any) { rec.filters.push(["neq", [col, val]]); return chain; },
        gte(col: string, val: any) { rec.filters.push(["gte", [col, val]]); return chain; },
        in(col: string, val: any) { rec.filters.push(["in", [col, val]]); return chain; },
        order(_c: string, _o?: any) { rec.ops.push("order"); return chain; },
        limit(_n: number) { rec.ops.push("limit"); return chain; },
        single() {
          rec.ops.push("single");
          return Promise.resolve(scripted.shift() ?? contract(null));
        },
        then(resolve: any, reject: any) {
          return Promise.resolve(scripted.shift() ?? contract(null)).then(resolve, reject);
        },
      };
      return chain;
    },
  };
}

const getReq = () => new NextRequest("http://localhost:3000/api/farmer/context");

beforeEach(() => {
  scripted = [];
  chains = [];
  (getSupabaseServerAdmin as jest.Mock).mockReturnValue(buildClient());
});

const farmerRow = {
  id: FARMER_ROW_ID,
  name: "Ramesh",
  name_telugu: "రమేష్",
  language: "Telugu",
  crop_planting_dates: [{ crop: "Tomato", planted_on: "2026-09-01" }],
};

describe("GET /api/farmer/context — r181 mapping + metrics", () => {
  it("T1: happy path resolves the farmer via user_id and returns derived metrics", async () => {
    const nowIso = new Date().toISOString();
    // r181 shadow-B NB-7: relative fixture — the sleeper ordered 40 days ago,
    // inside the 90-day window but outside the 30-day one. No hard-coded dates.
    const sleeperDate = new Date(Date.now() - 40 * 24 * 3600 * 1000).toISOString();
    scripted = [
      contract(farmerRow),                                     // farmers lookup
      contract([{ id: "o1", customer_id: "c1" }, { id: "o2", customer_id: "c2" }]), // 7-day orders
      contract([                                               // 90-day orders
        { id: "o1", customer_id: "c1", created_at: nowIso },
        { id: "o2", customer_id: "c2", created_at: nowIso },
        { id: "o3", customer_id: "c3", created_at: sleeperDate },
      ]),
      contract([{ id: "p1", name: "Tomato" }]),                // active products
      contract([{ id: "p1" }, { id: "p2" }]),                  // all products (revenue ids)
      // r181 shadow-B: PostgREST-faithful types — quantity NUMERIC(10,2) arrives
      // as a STRING ("2.00"), price_locked INTEGER as a number.
      contract([{ quantity: "2.00", price_locked: 5000 }, { quantity: "1.00", price_locked: 10000 }]), // items
    ];

    const res = await GET(getReq() as any);
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.success).toBe(true);
    // Identity: entity id, NOT the auth user id
    expect(body.farmer.id).toBe(FARMER_ROW_ID);
    expect(body.farmer.id).not.toBe(AUTH_USER_ID);
    // Mapping: first query filters user_id = session.userId (never farmers.id = session.userId)
    const farmersChain = chains.find((c) => c.table === "farmers")!;
    expect(farmersChain.filters).toContainEqual(["eq", ["user_id", AUTH_USER_ID]]);
    // Child queries key off the ENTITY id
    const ordersChain = chains.filter((c) => c.table === "orders")[0];
    expect(ordersChain.filters).toContainEqual(["eq", ["order_items.products.farmer_id", FARMER_ROW_ID]]);
    // Metrics
    expect(body.farmer.weeklyOrders).toBe(2);
    expect(body.farmer.activeCustomers).toBe(2);
    expect(body.farmer.sleepingCustomers).toBe(1); // c3: ordered in 90d, not in 30d
    expect(body.farmer.totalRevenue).toBe(200);    // (2×5000 + 1×10000) paise → ₹200
    expect(body.farmer.todaysCrops).toEqual(["Tomato"]);
    expect(body.farmer.cropPlantingDates).toEqual(farmerRow.crop_planting_dates);
    // r181 shadow-B: pin the TRUE 7-day window — deleting the gte filter or
    // reverting to a 30-day window must fail this assertion.
    const weekGte = (chains.filter((c) => c.table === "orders")[0].filters
      .find((f) => f[0] === "gte") as [string, [string, string]])[1][1];
    const weekAgeDays = (Date.now() - Date.parse(weekGte)) / (24 * 3600 * 1000);
    expect(weekAgeDays).toBeGreaterThan(6.9);
    expect(weekAgeDays).toBeLessThan(7.1);
    // Revenue filter: realized money only
    const itemsChain = chains.find((c) => c.table === "order_items")!;
    expect(itemsChain.filters).toContainEqual(["in", ["orders.payment_status", ["PAID", "COD_PAID"]]]);
    expect(itemsChain.filters).toContainEqual(["neq", ["orders.status", "CANCELLED"]]);
  });

  it("T2: zero-row user_id mapping returns 404 (not 500, not silent zeros)", async () => {
    scripted = [contract(null, { code: "PGRST116", message: "Cannot coerce the result to a single JSON object" })];
    const res = await GET(getReq() as any);
    expect(res.status).toBe(404);
    const body = await res.json();
    expect(body.success).toBe(false);
  });

  it("T3: schema error on the farmer lookup returns 500 (r181 shadow-B NB-2 — only PGRST116 is a 404)", async () => {
    scripted = [contract(null, { code: "42703", message: "column farmers.farm_name does not exist" })];
    const res = await GET(getReq() as any);
    expect(res.status).toBe(500);
  });

  it("T3b: transient DB error on the farmer lookup returns 500", async () => {
    scripted = [contract(null, { code: "XX000", message: "connection refused" })];
    const res = await GET(getReq() as any);
    expect(res.status).toBe(500);
  });

  it("T4: metric query error returns 500 instead of collapsing to silent zeros", async () => {
    scripted = [
      contract(farmerRow),
      contract(null, { code: "XX000", message: "connection refused" }), // 7-day orders fails
    ];
    const res = await GET(getReq() as any);
    expect(res.status).toBe(500);
    const body = await res.json();
    expect(body.success).toBe(false);
  });

  it("T5: revenue query error returns 500 (errors are distinct from genuine zeros)", async () => {
    scripted = [
      contract(farmerRow),
      contract([]),   // 7d orders
      contract([]),   // 90d orders
      contract([]),   // active products
      contract([{ id: "p1" }]),
      contract(null, { code: "XX000", message: "boom" }), // order_items fails
    ];
    const res = await GET(getReq() as any);
    expect(res.status).toBe(500);
  });

  it("T6: farmer with zero products reports honest zeros, no order_items query", async () => {
    scripted = [
      contract(farmerRow),
      contract([]),   // 7d orders
      contract([]),   // 90d orders
      contract([]),   // active products
      contract([]),   // all products
      // no 6th result — route must not query order_items
    ];
    const res = await GET(getReq() as any);
    const body = await res.json();
    expect(res.status).toBe(200);
    expect(body.farmer.weeklyOrders).toBe(0);
    expect(body.farmer.totalRevenue).toBe(0);
    expect(body.farmer.activeCustomers).toBe(0);
    expect(body.farmer.sleepingCustomers).toBe(0);
    expect(chains.find((c) => c.table === "order_items")).toBeUndefined();
  });
});
