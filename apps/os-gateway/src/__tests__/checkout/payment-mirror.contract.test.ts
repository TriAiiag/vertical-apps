/**
 * Payment-mirror contract oracle (r134, issue #103).
 *
 * r133 shipped payment.ts as the client-side mirror of the checkout zod
 * schema, and the r133 receipt claimed a "checkout-contract drift suite 4/4
 * green". That claim was false on two counts, found by r134-panel-G: the
 * only colocated "contract test" was a 61-byte stub, AND jest's testMatch
 * (only paths under a __tests__ dir) never matched colocated files anyway — it
 * could not have run. This file is the real oracle that receipt described.
 *
 * It locks THREE layers together:
 *   1. the gateway zod schema (features/checkout/schemas.ts),
 *   2. the shared-logic TypeScript mirror (payment.ts / order-status.ts),
 *   3. the DB CHECK constraints (orders.payment_status, orders.status) as
 *      re-asserted by the LAST migration that touches them.
 *
 * Shared-logic sources are imported by RELATIVE PATH so the jest
 * moduleNameMapper mock (which does not cover payment) cannot intercept —
 * the same pattern the mock itself uses for its re-exports.
 */
import * as fs from 'fs';
import * as path from 'path';
import { checkoutPayloadSchema, checkoutItemSchema } from '@/features/checkout/schemas';
import {
  PaymentMethod,
  PaymentStatus,
  PAYMENT_STATUS_LABELS,
  CheckoutRequestPayload,
  CheckoutItemPayload,
} from '../../../../shared-logic/src/payment';
import { OrderStatus, ORDER_STATUS_LABELS } from '../../../../shared-logic/src/order-status';
import { formatPaise, formatPaiseCompact, paiseToRupees } from '../../../../shared-logic/src/money';
import { SUPPORTED_LANGUAGES, toShortCode } from '../../../../shared-logic/src/languages';
import { isApiError } from '../../../../shared-logic/src/api';

const REPO_ROOT = path.join(__dirname, '..', '..', '..', '..', '..');
const MIGRATIONS = path.join(REPO_ROOT, 'supabase', 'migrations');
const SHARED_SRC = path.join(REPO_ROOT, 'apps', 'shared-logic', 'src');

/**
 * Extract the member names of a top-level `export interface Name { ... }`
 * from the shared-logic source. Interfaces close at column 0, so inline
 * object literals (e.g. `matchedCluster?: { id: string } | null;`) never
 * terminate the match early.
 */
function interfaceKeys(source: string, name: string): string[] {
  const m = source.match(new RegExp(`export interface ${name} \\{([\\s\\S]*?)\\n\\}`));
  expect(m).not.toBeNull();
  return (m![1].match(/^ {4}([A-Za-z_][A-Za-z0-9_]*)\??:/gm) || [])
    .map((line) => line.trim().replace(/[?:].*$/, ''));
}

/**
 * Walk the migration chain in filename order and return the quoted values of
 * the LAST CHECK constraint matching `pattern` whose value list contains
 * `mustContain` — i.e. the effective one for that table. The filter matters
 * because several tables have `CHECK (status IN (...))`; the orders one is
 * the only one containing PENDING_HARVEST.
 */
function lastCheckValues(pattern: RegExp, mustContain: string): string[] {
  const files = fs.readdirSync(MIGRATIONS).filter((f) => f.endsWith('.sql')).sort();
  let values: string[] | null = null;
  for (const f of files) {
    const sql = fs.readFileSync(path.join(MIGRATIONS, f), 'utf8');
    for (const m of sql.matchAll(pattern)) {
      const vals = (m[1].match(/'([^']+)'/g) || []).map((s) => s.slice(1, -1));
      if (vals.includes(mustContain)) values = vals;
    }
  }
  expect(values).not.toBeNull();
  return values!;
}

describe('checkout contract: zod ↔ shared-logic mirror', () => {
  const paymentSrc = fs.readFileSync(path.join(SHARED_SRC, 'payment.ts'), 'utf8');

  test('payload field names match the mirror interface exactly', () => {
    const zodKeys = Object.keys(checkoutPayloadSchema.shape).sort();
    const mirrorKeys = interfaceKeys(paymentSrc, 'CheckoutRequestPayload').sort();
    expect(zodKeys).toEqual(mirrorKeys);
  });

  test('item field names match the mirror interface exactly', () => {
    const zodKeys = Object.keys(checkoutItemSchema.shape).sort();
    const mirrorKeys = interfaceKeys(paymentSrc, 'CheckoutItemPayload').sort();
    expect(zodKeys).toEqual(mirrorKeys);
  });

  test('paymentMethod enum matches the shared PaymentMethod enum', () => {
    const zodEnum = checkoutPayloadSchema.shape.paymentMethod.unwrap();
    expect((zodEnum.options as string[]).slice().sort()).toEqual(
      Object.values(PaymentMethod).slice().sort(),
    );
  });

  test('mirror compiles against the payload type (structural smoke)', () => {
    const sample: CheckoutRequestPayload = {
      customerName: 'Contract Test',
      customerPhone: '919999999999',
      customerAddress: 'Narpala, Anantapur',
      items: [{ id: null, name: 'Tomato', quantity: 1 }] as CheckoutItemPayload[],
      totalAmount: 12000,
      paymentMethod: PaymentMethod.COD,
    };
    expect(checkoutPayloadSchema.safeParse(sample).success).toBe(true);
  });
});

describe('payment status: mirror ↔ DB CHECK constraint', () => {
  test('PaymentStatus values equal the live orders.payment_status CHECK', () => {
    const dbValues = lastCheckValues(/CHECK \(payment_status IN \(([^)]*)\)/g, 'PENDING').sort();
    expect(Object.values(PaymentStatus).slice().sort()).toEqual(dbValues);
  });

  test('PAYMENT_STATUS_LABELS covers every PaymentStatus value', () => {
    expect(Object.keys(PAYMENT_STATUS_LABELS).sort()).toEqual(
      Object.values(PaymentStatus).slice().sort(),
    );
  });
});

describe('order status: mirror ↔ DB CHECK constraint', () => {
  test('OrderStatus values equal the live orders.status CHECK', () => {
    const dbValues = lastCheckValues(/CHECK \(status IN \(([^)]*)\)/g, 'PENDING_HARVEST').sort();
    expect(Object.values(OrderStatus).slice().sort()).toEqual(dbValues);
  });

  test('ORDER_STATUS_LABELS covers every OrderStatus value', () => {
    expect(Object.keys(ORDER_STATUS_LABELS).sort()).toEqual(
      Object.values(OrderStatus).slice().sort(),
    );
  });
});

describe('shared money helpers (r134)', () => {
  test('formatPaise renders en-IN grouping with paise precision', () => {
    expect(formatPaise(12345)).toBe('\u20B9123.45');
    expect(formatPaise(123456789)).toBe('\u20B912,34,567.89');
    expect(formatPaise(5000, { fractionDigits: 0 })).toBe('\u20B950');
  });

  test('paiseToRupees and compact notation', () => {
    expect(paiseToRupees(250)).toBe(2.5);
    expect(formatPaiseCompact(12345678900)).toBe('\u20B912.35 Cr');
    expect(formatPaiseCompact(50000000)).toBe('\u20B95 L');
    expect(formatPaiseCompact(12345)).toBe('\u20B9123.45');
  });
});

describe('shared language inventory (r134)', () => {
  test('SUPPORTED_LANGUAGES matches the ui-strings route contract', () => {
    expect([...SUPPORTED_LANGUAGES].sort()).toEqual(['en', 'hi', 'kn', 'ta', 'te']);
  });

  test('toShortCode normalizes both dialects, rejects unsupported', () => {
    expect(toShortCode('te-IN')).toBe('te');
    expect(toShortCode('en-US')).toBe('en');
    expect(toShortCode('te')).toBe('te');
    expect(toShortCode('fr')).toBeNull();
  });
});

describe('shared API envelope guard (r134)', () => {
  test('isApiError narrows the wire envelope', () => {
    expect(isApiError({ success: false, error: 'boom' })).toBe(true);
    expect(isApiError({ success: true })).toBe(false);
    expect(isApiError(null)).toBe(false);
    expect(isApiError(undefined)).toBe(false);
    expect(isApiError('nope')).toBe(false);
  });
});
