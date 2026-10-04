/**
 * Zod Schemas for Money Boundary Validation — Jayeon OS
 *
 * WHY THIS FILE EXISTS:
 * TypeScript branded types are compile-time only. At API boundaries
 * (HTTP request bodies, webhook payloads, DB responses), values arrive
 * as untyped JSON. These Zod schemas enforce integer-paise constraints
 * at runtime, before the value ever reaches business logic.
 *
 * RULE: Any API route or DB query that reads a money field must validate
 * it through one of these schemas before passing it to Money.* functions.
 */

import { z } from "zod";
import { Paise } from "./types";

/**
 * Validates and casts a value as integer paise.
 * Rejects floats, negatives, and non-numbers with an explicit error.
 *
 * Use in: Zod request schemas for checkout, refund, webhook routes.
 */
export const paiseSchema = z
  .number({ message: "Money field must be a number" })
  .int("Money must be integer paise — floats indicate a unit mismatch")
  .nonnegative("Money cannot be negative")
  .transform((n) => n as Paise);

/**
 * Validates a paise value that comes from the DB (as string or number).
 * Supabase returns NUMERIC columns as strings in some client versions.
 *
 * F5 fix (SUPER Z review): uses superRefine + ctx.addIssue instead of
 * throwing inside .transform(), so safeParse() returns { success: false }
 * on bad DB values rather than throwing unhandled exceptions.
 */
export const paiseFromDbSchema = z
  .union([z.number(), z.string().regex(/^-?\d+$/)])
  .superRefine((val, ctx) => {
    const n = Number(val);
    if (!Number.isFinite(n) || !Number.isInteger(n) || n < 0) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: `[Money] Invalid paise from DB: ${val} — expected non-negative integer`,
      });
    }
  })
  .transform((val) => Number(val) as Paise);
