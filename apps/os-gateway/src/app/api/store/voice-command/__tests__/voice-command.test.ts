/**
 * M-3 tripwires — /api/store/voice-command (issue #44).
 *
 * Falsifiable contract (repo culture: static tripwires that fail loudly on
 * drift, no live model/DB required):
 *   1. Input validation: missing/oversized transcript, missing catalog → 400.
 *   2. Rate limit: limiter verdict honored → 429.
 *   3. FAIL-CLOSED: malformed model output (non-JSON / thrown error) degrades
 *      to action "none" — never a half-parsed cart write.
 *   4. Allowlist: a model-invented action string is rejected → "none".
 *   5. Catalog authority: a hallucinated product_id (not in the submitted
 *      catalog) forces fail-closed "none" on add_item.
 *   6. Happy paths: Telugu add_item + confirm_order pass through with the
 *      catalog id and bounded quantity.
 *   7. Catalog sanitization: malformed entries are dropped and never reach
 *      the model prompt.
 */
import { NextRequest } from "next/server";

const mockGenerateContent = jest.fn();
const mockGetGenerativeModel = jest.fn(() => ({
  generateContent: mockGenerateContent,
}));

jest.mock("@google/generative-ai", () => ({
  GoogleGenerativeAI: jest.fn().mockImplementation(() => ({
    getGenerativeModel: mockGetGenerativeModel,
  })),
}));

jest.mock("@/lib/security/rate-limit", () => ({
  checkRateLimit: jest.fn().mockResolvedValue(false),
}));

jest.mock("@/lib/security/ip-utils", () => ({
  getClientIP: jest.fn().mockReturnValue("127.0.0.1"),
}));

import { POST } from "../route";
import { checkRateLimit } from "@/lib/security/rate-limit";

const CATALOG = [
  { id: "prod-1", name: "Organic Tomatoes", unit: "kg" },
  { id: "prod-2", name: "Native A2 Cow Ghee", unit: "jar" },
];

function makeRequest(payload: unknown): NextRequest {
  return new Request("http://localhost:3000/api/store/voice-command", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  }) as unknown as NextRequest;
}

function modelSays(text: string) {
  mockGenerateContent.mockResolvedValueOnce({
    response: { text: () => text },
  });
}

beforeEach(() => {
  mockGenerateContent.mockReset();
  (checkRateLimit as jest.Mock).mockResolvedValue(false);
});

describe("input validation", () => {
  it("rejects a missing transcript with 400", async () => {
    const res = await POST(makeRequest({ catalog: CATALOG }));
    const body = await res.json();
    expect(res.status).toBe(400);
    expect(body.success).toBe(false);
    expect(mockGenerateContent).not.toHaveBeenCalled();
  });

  it("rejects an oversized transcript (500+ chars) with 400", async () => {
    const res = await POST(
      makeRequest({ transcript: "టమాటా ".repeat(120), catalog: CATALOG })
    );
    expect(res.status).toBe(400);
    expect(mockGenerateContent).not.toHaveBeenCalled();
  });

  it("rejects a missing catalog with 400", async () => {
    const res = await POST(makeRequest({ transcript: "tomatoes please" }));
    expect(res.status).toBe(400);
    expect(mockGenerateContent).not.toHaveBeenCalled();
  });
});

describe("rate limiting", () => {
  it("returns 429 when the limiter fires", async () => {
    (checkRateLimit as jest.Mock).mockResolvedValue(true);
    const res = await POST(
      makeRequest({ transcript: "tomatoes", catalog: CATALOG })
    );
    const body = await res.json();
    expect(res.status).toBe(429);
    expect(body.success).toBe(false);
    expect(mockGenerateContent).not.toHaveBeenCalled();
  });
});

describe("fail-closed model handling", () => {
  it("degrades to action none when the model returns non-JSON", async () => {
    modelSays("I am sorry, I cannot answer in JSON.");
    const res = await POST(
      makeRequest({ transcript: "రెండు కిలో టమాటా కావాలి", catalog: CATALOG })
    );
    const body = await res.json();
    expect(res.status).toBe(200);
    expect(body.success).toBe(true);
    expect(body.result.action).toBe("none");
    expect(body.result.product_id).toBeNull();
  });

  it("degrades to action none when the model call throws (outage)", async () => {
    mockGenerateContent.mockRejectedValueOnce(new Error("503 from provider"));
    const res = await POST(
      makeRequest({ transcript: "add tomatoes", catalog: CATALOG })
    );
    const body = await res.json();
    expect(res.status).toBe(200);
    expect(body.result.action).toBe("none");
  });

  it("rejects a model-invented action string (allowlist)", async () => {
    modelSays(
      JSON.stringify({
        action: "delete_database",
        product_id: "prod-1",
        quantity: 1,
        spoken: "ok",
      })
    );
    const res = await POST(
      makeRequest({ transcript: "add tomatoes", catalog: CATALOG })
    );
    const body = await res.json();
    expect(body.result.action).toBe("none");
    expect(body.result.product_id).toBeNull();
  });

  it("fail-closes add_item when the model hallucinates a product_id not in the catalog", async () => {
    modelSays(
      JSON.stringify({
        action: "add_item",
        product_id: "prod-999-not-in-catalog",
        quantity: 2,
        spoken: "ok",
      })
    );
    const res = await POST(
      makeRequest({ transcript: "add tomatoes", catalog: CATALOG })
    );
    const body = await res.json();
    expect(body.result.action).toBe("none");
    expect(body.result.product_id).toBeNull();
  });
});

describe("happy paths", () => {
  it("passes a Telugu add_item through with catalog id and quantity", async () => {
    modelSays(
      JSON.stringify({
        action: "add_item",
        product_id: "prod-1",
        quantity: 2,
        spoken: "టమాటా 2 కిలో కార్టులో వేశాను.",
      })
    );
    const res = await POST(
      makeRequest({ transcript: "రెండు కిలో టమాటా కావాలి", catalog: CATALOG })
    );
    const body = await res.json();
    expect(res.status).toBe(200);
    expect(body.result).toEqual({
      action: "add_item",
      product_id: "prod-1",
      quantity: 2,
      spoken: "టమాటా 2 కిలో కార్టులో వేశాను.",
    });
  });

  it("passes a confirm_order through (no product id required)", async () => {
    modelSays(
      JSON.stringify({
        action: "confirm_order",
        product_id: null,
        quantity: null,
        spoken: "ఆర్డర్ నిర్ధారిస్తున్నాను.",
      })
    );
    const res = await POST(
      makeRequest({ transcript: "ఆర్డర్ చేయి", catalog: CATALOG })
    );
    const body = await res.json();
    expect(body.result.action).toBe("confirm_order");
    expect(body.result.product_id).toBeNull();
  });

  it("nulls an out-of-bounds quantity (> 1000) instead of trusting the model", async () => {
    modelSays(
      JSON.stringify({
        action: "add_item",
        product_id: "prod-1",
        quantity: 99999,
        spoken: "ok",
      })
    );
    const res = await POST(
      makeRequest({ transcript: "add tomatoes", catalog: CATALOG })
    );
    const body = await res.json();
    expect(body.result.action).toBe("add_item");
    expect(body.result.quantity).toBeNull();
  });
});

describe("catalog sanitization", () => {
  it("drops malformed catalog entries before the prompt is built", async () => {
    modelSays(
      JSON.stringify({
        action: "none",
        product_id: null,
        quantity: null,
        spoken: "none",
      })
    );
    const dirtyCatalog = [
      ...CATALOG,
      { id: 42, name: "Bad Id Entry" }, // non-string id → dropped
      { name: "No Id Entry" }, // missing id → dropped
      null,
    ];
    const res = await POST(
      makeRequest({ transcript: "tomatoes", catalog: dirtyCatalog })
    );
    expect(res.status).toBe(200);
    // generateContent is called with [systemPrompt, transcript] parts —
    // the prompt is the FIRST part of the FIRST call's argument array.
    const firstCall = mockGenerateContent.mock.calls[0] as unknown as [
      { text: string }[]
    ];
    const promptText = firstCall[0][0].text;
    expect(promptText).toContain("prod-1 | Organic Tomatoes | kg");
    expect(promptText).not.toContain("Bad Id Entry");
    expect(promptText).not.toContain("No Id Entry");
  });
});
