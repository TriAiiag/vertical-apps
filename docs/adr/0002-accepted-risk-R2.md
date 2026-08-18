# ADR-0002: Accepted Risk — R2 (HMAC Asymmetry)

Date: 2026-08-13
Status: Accepted

## Context
R2 identified potential HMAC signature verification asymmetry in digital notary edge cases where device clock skew exceeds the acceptable threshold.

## Decision
Accept the risk with the existing mitigations:
1. Standard timing-safe equal verification is enforced across all routes.
2. Clock drift window is configured defensively to 300 seconds.
3. Full end-to-end property test coverage is slated for graduation in the subsequent sprint.

## Consequences
Risk is documented and tracked under accepted technical debt.
