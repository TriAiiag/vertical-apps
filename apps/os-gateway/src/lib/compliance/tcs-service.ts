/**
 * Statutory Tax Collected at Source (TCS) Service
 * Implements Income Tax Act Section 206C(1H) & Section 206CC for Agri-Marketplace Payouts.
 */

export interface TCSCalculationResult {
    tcs_amount: number;
    tcs_rate: number;
    gross_turnover: number;
    cumulative_turnover: number;
    financial_year: string;
    is_threshold_exceeded: boolean;
    pan_verified: boolean;
    net_payout: number;
}

// Statutory ₹50 Lakh Threshold — in INTEGER PAISE (Phase 0a):
// ₹50,00,000 = 500,000,000 paise. The old 5_000_000 constant was read
// against paise payout amounts, making the effective threshold ₹50,000
// — 100× too low (audit T0-2 family).
export const TCS_THRESHOLD_50LAKH = 500_000_000;

// Statutory TCS Rates
export const TCS_STANDARD_RATE = 0.001; // 0.1% with valid PAN
export const TCS_NO_PAN_RATE = 0.05;    // 5.0% without PAN (Sec 206CC)

/**
 * Calculates statutory TCS on payout turnover exceeding ₹50 lakh in current
 * financial year (FYTD). Phase 0a: `payout_amount`, `cumulative_turnover_fytd`
 * and the returned amounts are all INTEGER PAISE.
 */
export function calculateTCS(
    payout_amount: number,
    cumulative_turnover_fytd: number,
    has_pan: boolean,
    financial_year: string
): TCSCalculationResult {
    const prior_turnover = Math.max(0, cumulative_turnover_fytd);
    const new_cumulative_turnover = prior_turnover + payout_amount;
    const is_threshold_exceeded = new_cumulative_turnover > TCS_THRESHOLD_50LAKH;

    let taxable_amount = 0;
    if (is_threshold_exceeded) {
        if (prior_turnover >= TCS_THRESHOLD_50LAKH) {
            taxable_amount = payout_amount;
        } else {
            taxable_amount = new_cumulative_turnover - TCS_THRESHOLD_50LAKH;
        }
    }

    const tcs_rate = has_pan ? TCS_STANDARD_RATE : TCS_NO_PAN_RATE;
    const tcs_amount = Math.round(taxable_amount * tcs_rate); // integer paise
    const net_payout = Math.max(0, payout_amount - tcs_amount);

    return {
        tcs_amount: tcs_amount,
        tcs_rate: tcs_rate,
        gross_turnover: payout_amount,
        cumulative_turnover: new_cumulative_turnover,
        financial_year: financial_year,
        is_threshold_exceeded: is_threshold_exceeded,
        pan_verified: has_pan,
        net_payout: net_payout,
    };
}
