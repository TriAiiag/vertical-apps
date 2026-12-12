// =====================================================================
// WO-IC-001 FINAL (T4) — T-C7/T-C6/T-C2 SQL ORACLE GATE.
//
// The DB-level oracles (canonical.sql + drift.sql) may execute ONLY on
// the #169 isolated PG17 disposable replay environments AND only after
// a SEPARATE explicit owner run GO (#145/7196510756 W7; #145/7198295045:
// "#169 four-pin spec and separate owner run GO remain prerequisites
// before SQL oracle execution; mark NOT-RUN where blocked").
//
// This suite therefore:
//   1. validates that both oracle fixtures exist and are non-trivial;
//   2. validates that the gate itself is fail-closed;
//   3. records the execution status as NOT-RUN until the gate opens.
// No Docker, no container, no database connection is ever attempted
// here (no container runs are authorized under this WO).
// =====================================================================

import * as fs from "fs";
import * as path from "path";

const ORACLE_DIR = path.join(__dirname, "sql-oracles");
const GATE_ENV = "TH_SQL_ORACLE_GATE";
const GATE_OPEN_VALUE = "169-approved";

const gateIsOpen = process.env[GATE_ENV] === GATE_OPEN_VALUE;

describe("T-C7 SQL oracle gate (#169 + owner run GO)", () => {
    it("both oracle fixtures exist and carry their assertion contracts", () => {
        for (const name of ["canonical.sql", "drift.sql"]) {
            const p = path.join(ORACLE_DIR, name);
            expect(fs.existsSync(p)).toBe(true);
            const src = fs.readFileSync(p, "utf-8");
            expect(src).toMatch(/ORACLE FAIL/);
            expect(src).toMatch(/NOT-RUN in CI/);
            expect(src.length).toBeGreaterThan(500);
        }
    });

    it("canonical oracle asserts the direct service_role turnover denial (W1/J1)", () => {
        const src = fs.readFileSync(path.join(ORACLE_DIR, "canonical.sql"), "utf-8");
        expect(src).toMatch(/direct service_role turnover update was NOT denied/);
        expect(src).toMatch(/held-row DELETE not denied/);
        expect(src).toMatch(/non-owner DELETE not denied/);
        expect(src).toMatch(/could prefill verified_real/);
        expect(src).toMatch(/M-R executable by service_role/);
    });

    it("drift oracle asserts canonical-vs-drift equivalence and fail-closed collisions (J3)", () => {
        const src = fs.readFileSync(path.join(ORACLE_DIR, "drift.sql"), "utf-8");
        expect(src).toMatch(/drift-variant collision not caught by normalized index/);
        expect(src).toMatch(/space-punctuated variant not canonicalized/);
        expect(src).toMatch(/garbage must normalize to NULL/);
    });

    // The gated execution block. When the gate is closed this entire
    // describe is skipped and the status is NOT-RUN — merge stays blocked
    // on the SQL lanes per the FINAL spec.
    const maybe = gateIsOpen ? describe : describe.skip;

    maybe("gated oracle execution (requires #169 replay env + owner GO)", () => {
        it("would execute canonical.sql and drift.sql against the replay environments", () => {
            // Execution contract (owner-run only): psql -v ON_ERROR_STOP=1
            // against each #169 disposable replay DB, exact rc/SQLSTATE
            // captured in the run receipt. No automated execution here —
            // the gate opening is an owner decision recorded on #169/#145.
            throw new Error(
                "Oracle execution harness must be run by the owner on the #169 replay environments (this line must never be reached by CI)."
            );
        });
    });

    it("records the current oracle execution status", () => {
        console.warn(
            gateIsOpen
                ? "[T-C7] SQL oracle gate OPEN — owner-run execution still required (#169 four-pin + owner GO)."
                : `[T-C7] SQL oracles NOT-RUN: ${GATE_ENV} is not '${GATE_OPEN_VALUE}' (#169 four-pin spec + separate owner run GO are prerequisites; DB-level containment evidence stays pending and merge stays blocked on the SQL lanes).`
        );
        // The gate state itself is information, not a pass/fail contract:
        // CI green here never implies SQL-level acceptance.
        expect(typeof gateIsOpen).toBe("boolean");
    });
});
