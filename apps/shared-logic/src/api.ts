/**
 * API response envelope — shared wire types (r134, issue #103).
 *
 * The gateway's apiSuccess/apiError helpers (src/lib/api-utils.ts) emit
 * `{ success: true, ...data }` / `{ success: false, error }`, but each client
 * hand-rolled its own checks against that shape. These types mirror the wire
 * contract so every app compiles against the same envelope.
 *
 * Runtime clients (auth headers, token storage, retry) stay per-app — see
 * the r130 three-layer model: transport is layer 3, the envelope is layer 2.
 */
export interface ApiError {
  success: false;
  error: string;
}

export type ApiSuccess<T extends Record<string, unknown> = Record<string, unknown>> = {
  success: true;
} & T;

export type ApiResponse<T extends Record<string, unknown> = Record<string, unknown>> =
  | ApiSuccess<T>
  | ApiError;

/** Narrow an unknown parsed body to the error envelope. */
export const isApiError = (value: unknown): value is ApiError =>
  typeof value === 'object' &&
  value !== null &&
  (value as { success?: unknown }).success === false &&
  typeof (value as { error?: unknown }).error === 'string';
