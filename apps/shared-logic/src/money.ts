/**
 * Money formatting — the paise convention, shared (r134, issue #103).
 *
 * Phase 0a doctrine: ALL amounts are INTEGER PAISE (Re 1 = 100) on the wire
 * and in the DB. Before this module ~48 call sites hand-rolled
 * `(paise / 100).toFixed(n)` in three disagreeing styles (0dp vs 2dp, no
 * Indian digit grouping, one rupee-input formatter living next to a
 * paise-input formatter inside the same app), and the drift already
 * produced two live 100x display bugs on the admin surface (orders-dashboard
 * and delivery-list-builder rendered paise as rupees).
 *
 * `formatPaise` renders Indian-style grouping (en-IN lakh/crore separators)
 * by default. Callers that want the old no-grouping look can use
 * `paiseToRupees` + their own formatting, but new code should not.
 */
export type Paise = number;

/** Convert INTEGER paise to fractional rupees. */
export const paiseToRupees = (paise: Paise): number => paise / 100;

/**
 * Format paise as a rupee string with Indian digit grouping.
 * formatPaise(123456789) === "\u20B912,34,567.89"
 */
export const formatPaise = (
  paise: Paise,
  opts: { fractionDigits?: number } = {},
): string => {
  const fd = opts.fractionDigits ?? 2;
  return `\u20B9${paiseToRupees(paise).toLocaleString('en-IN', {
    minimumFractionDigits: fd,
    maximumFractionDigits: fd,
  })}`;
};

/**
 * Compact Indian notation for large amounts: lakh (L) / crore (Cr).
 * formatPaiseCompact(12345678900) === "\u20B912.35 Cr"
 */
export const formatPaiseCompact = (paise: Paise): string => {
  const rupees = paiseToRupees(paise);
  if (rupees >= 1e7) {
    return `\u20B9${(rupees / 1e7).toLocaleString('en-IN', { maximumFractionDigits: 2 })} Cr`;
  }
  if (rupees >= 1e5) {
    return `\u20B9${(rupees / 1e5).toLocaleString('en-IN', { maximumFractionDigits: 2 })} L`;
  }
  return formatPaise(paise);
};
