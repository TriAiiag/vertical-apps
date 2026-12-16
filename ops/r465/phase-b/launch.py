"""Run the sealed combined rehearsal in a new disposable PostgreSQL guest."""
import base64
from collections import Counter
import hashlib
import hmac
import importlib.util
import io
import json
import os
from pathlib import Path
import re
import secrets
import signal
import subprocess
import sys
import tarfile
import tempfile
import time
import zipfile

HERE = Path(__file__).resolve().parent
ARCHIVE = "86e7867c19d513e8f1c8a63b741d24bbaba3af5d26e7df0ef8b57752702296d0"
RPC_IMAGE = "docker.io/postgrest/postgrest:v16.8@sha256:5098cf05ce4a0fbbccff855f8d3c05238187db1698267e5d8af0281e24533337"
RPC_CONFIG = "sha256:471ab3e35906f71ebb52d4c36a68269a16e203571b9ea87d7f2261edf605aebe"

spec = importlib.util.spec_from_file_location("accepted_pg17", HERE.parent / "host.py")
pg = importlib.util.module_from_spec(spec)
spec.loader.exec_module(pg)
auth_spec = importlib.util.spec_from_file_location("phase_b_auth_bootstrap", HERE / "auth_bootstrap.py")
auth_bootstrap = importlib.util.module_from_spec(auth_spec)
auth_spec.loader.exec_module(auth_bootstrap)



def extract(root):
    archive = HERE / "candidate.zip"
    pg.need(hashlib.sha256(archive.read_bytes()).hexdigest() == ARCHIVE, "Phase B archive")
    with zipfile.ZipFile(archive) as bundle:
        # The entire archive is pinned and has only reviewed regular files.
        bundle.extractall(root)
    pg.out([sys.executable, "-I", str(root / "verify-phase-b.py"), "--self-test"],
           step="sealed Phase B inputs and offline controls")
    migrations = (root / "migrations.list").read_text().splitlines()
    frozen = pg.git("ls-tree", pg.TREE).decode().splitlines()
    observed = []
    for row in frozen:
        metadata, name = row.split("\t")
        blob = metadata.split()[2]
        path = "supabase/migrations/" + name
        pg.need((root / "candidate" / path).read_bytes() == pg.git("cat-file", "blob", blob),
                "archive baseline bytes")
        observed.append(path)
    pg.need(migrations[:87] == observed and len(migrations) == 92, "ordered baseline prefix")
    return migrations[87:]


def apply_candidate(cid, network, root, suffix):
    pg.run_c1(cid, network, baseline_only=True)
    pg.need(pg.ledger(cid) == "absent", "upgrade boundary ledger")
    for ordinal, path in enumerate(suffix, 88):
        sql = (root / "candidate" / path).read_bytes()
        print("Phase B", ordinal, "START", Path(path).name, flush=True)
        result = pg.session(cid, "postgres", sql)
        print("Phase B", ordinal, Path(path).name, "rc", result.returncode,
              "SQLSTATE", pg.states(result), flush=True)
        pg.need(result.returncode == 0 and not pg.states(result),
                "Phase B migration failed " + pg.diagnostic(result))
    pg.storage_policy_checks(cid, True)
    pg.check_catalog(cid, False)
    pg.need(pg.ledger(cid) == "absent", "combined replay ledger")
    network()


def run_suites(cid, root):
    bundle = io.BytesIO()
    with tarfile.open(fileobj=bundle, mode="w") as archive:
        tests = root / "candidate/supabase/tests"
        for suite in ("s7", "wo-f14"):
            archive.add(tests / suite, arcname=suite)
    runner = diagnostic_wo_runner((tests / "wo-f14/run_all.sh").read_bytes())
    workdir = pg.docker("exec", cid, "mktemp", "-d", "/tmp/r465-suite.XXXXXXXX").decode().strip()
    pg.need(re.fullmatch(r"/tmp/r465-suite\.[A-Za-z0-9]{8}", workdir), "guest suite directory")
    pg.docker("exec", "-i", cid, "tar", "-xf", "-", "-C", workdir, data=bundle.getvalue())
    # Instrument only the guest copy of the two pre-verdict psql invocations.
    pg.docker("exec", "-i", cid, "/bin/sh", "-ec", 'cat > "$1/wo-f14/run_all.sh"',
              "phase-b", workdir, data=runner)
    # Standalone B1/T27a uses the exact accepted SQL bytes before I-4.
    pg.docker("exec", "-i", cid, "/bin/sh", "-ec", 'cat > "$1/wo-f14/t27_preflight.sh"',
              "phase-b", workdir, data=T27_SCRIPT.encode())
    run_suite_commands(cid, workdir, root)
    pg.need(pg.scalar(cid, "cod_only AND NOT allow_guest FROM public.th_checkout_pilot_policy WHERE id=1")
            == "t", "I-4 pilot policy restored")
    print("PASS: post-#92 T27a/ACL, 83 WO-F14 verdicts, 44 S8 verdicts and I-4 restore", flush=True)


SUITE_ENV = """
    export PGHOST=127.0.0.1 PGPORT=5432 PGDATABASE=postgres PGUSER=postgres
    export PGPASSWORD="$POSTGRES_PASSWORD"
    cd "$1"
"""
SUITE_COMMANDS = (
    ("T27-preflight", "bash wo-f14/t27_preflight.sh"),
    ("S8-self-test", "bash s7/run_all.sh --self-test"),
    ("WO-F14-S8", "S8_WRAP_WOF14=1 bash s7/run_all.sh"),
)
T27_EXPECTED = (b"T27a", b"T27a", b"T27b", b"T27c", b"T27d", b"T27e")
SELF_TEST_RECEIPT = (
    b"===== S8 REV-1 verifier red control =====",
    b"self-test 1/5 PASS (green log accepted)",
    b"self-test 2/5 PASS (unexpected ERROR rejected)",
    b"self-test 3/5 PASS (missing ID rejected)",
    b"self-test 4/5 PASS (duplicate ID rejected)",
    b"self-test 5/5 PASS (FAIL verdict rejected)",
    b"PASS: 5/5 self-test scenarios.",
)
MAX_SUITE_LOG = 1024 * 1024
SQL_DIAGNOSTIC = re.compile(
    rb"^(?:psql:[^\r\n]+?:[0-9]+: )?(?:ERROR|FATAL|PANIC):[ \t]*"
    rb"(?:([0-9A-Z]{5}):)?"
)
# Emit known codes from verbose primary diagnostic headers only.
REPORTABLE_STATES = {
    b"08001", b"08006", b"0A000", b"21000", b"22003", b"22023", b"22P02",
    b"23502", b"23503", b"23505", b"23514", b"28000", b"28P01", b"40001",
    b"40P01", b"42501", b"42601", b"42703", b"42704", b"42725", b"42804",
    b"42883", b"42P01", b"55P03", b"57014", b"57P01", b"P0001", b"P0002",
}


WO_RUNNER_SHA256 = "5e36b25944540617ac956b7fc7ad8d4d19490954dc323c6d220a86db256396aa"
WO_FIXTURES_CALL = b'psql -X -q -v ON_ERROR_STOP=1 -f fixtures.sql >> "$LOG" 2>&1'
WO_TEST_CALL = b'    psql -X -q -v ON_ERROR_STOP=1 -f "$t" >> "$LOG" 2>&1'
WO_DIAGNOSTIC_FUNCTION = br"""diagnostic_psql() {
    local rc
    if psql -X -q -v ON_ERROR_STOP=1 -v VERBOSITY=verbose -f "$2" >> "$LOG" 2>&1; then
        return 0
    else
        rc=$?
        printf '%s %s\n' "$1" "$rc" > wo-f14-psql.failure
        return "$rc"
    fi
}

"""


def diagnostic_wo_runner(original):
    pg.need(hashlib.sha256(original).hexdigest() == WO_RUNNER_SHA256
            and original.count(WO_FIXTURES_CALL) == 1 and original.count(WO_TEST_CALL) == 1,
            "WO-F14 diagnostic runner preimage")
    return original.replace(WO_FIXTURES_CALL, WO_DIAGNOSTIC_FUNCTION
                            + b"diagnostic_psql fixtures fixtures.sql", 1).replace(
        WO_TEST_CALL,
        b'    if [[ "$t" == t01_one_paise_total.sql ]]; then\n'
        b'        diagnostic_psql T01 "$t"\n'
        b'    else\n' + b"    " + WO_TEST_CALL + b"\n    fi", 1)


def wo_failure_receipt(marker, log):
    # The marker is written by the harness, separately from process output.
    parsed = re.fullmatch(rb"(fixtures|T01) ([1-9][0-9]{0,2})\n", marker or b"")
    if not parsed or int(parsed[2]) > 255:
        return
    label = parsed[1]
    script = {b"fixtures": b"fixtures.sql", b"T01": b"t01_one_paise_total.sql"}[label]
    header = re.compile(
        rb"psql:" + re.escape(script)
        + rb":([1-9][0-9]{0,6}): (?:ERROR|FATAL|PANIC):[ \t]*(?:([0-9A-Z]{5}):)?"
    )
    entries = [match for row in (log or b"").splitlines() if (match := header.match(row))]
    number, state = entries[0].groups() if len(entries) == 1 else (b"-", None)
    code = state.decode("ascii") if state in REPORTABLE_STATES else "-"
    print(f"SUITE WO-F14 psql_scope={label.decode('ascii')} line={number.decode('ascii')} "
          f"SQLSTATE={code} psql_rc={int(parsed[2])}", flush=True)

S8_SQL_SCRIPTS = frozenset({
    b"t30_claim_rpc_authority.sql",
    b"t31_profiles_recreate_negatives.sql",
    b"t32_profiles_role_update_negatives.sql",
    b"t33_notification_failures_isolation.sql",
    b"t34_onboarding_preserved.sql",
    b"t35_effective_grants_census.sql",
    b"t36_otp_role_preservation_concurrency.sql",
    b"t37_checkout_replay_oracle.sql",
})


def s8_failure_receipt(marker, log, runner_rc):
    parsed = re.fullmatch(rb"([a-z0-9_.]{1,64}) ([1-9][0-9]{0,2})\n", marker or b"")
    if not parsed or parsed[1] not in S8_SQL_SCRIPTS or int(parsed[2]) != runner_rc:
        return
    script = parsed[1]
    header = re.compile(
        rb"^psql:" + re.escape(script)
        + rb":([1-9][0-9]{0,6}): (?:ERROR|FATAL|PANIC):[ \t]*(?:([0-9A-Z]{5}):)?"
    )
    entries = [match for row in (log or b"").splitlines() if (match := header.match(row))]
    number, state = entries[0].groups() if len(entries) == 1 else (b"-", None)
    code = state.decode("ascii") if state in REPORTABLE_STATES else "-"
    print(f"SUITE S8 psql_script={script.decode('ascii')} line={number.decode('ascii')} "
          f"SQLSTATE={code} psql_rc={runner_rc}", flush=True)


def verdict_receipt(label, data, expected):
    """Emit only fixed labels, approved IDs/codes and bounded counts."""
    if data is None or len(data) > MAX_SUITE_LOG:
        print(f"SUITE {label} evidence=unavailable", flush=True)
        return False

    def ids(counter):
        return ",".join(f"{key.decode('ascii')}:{count}" for key, count in sorted(counter.items())) or "-"

    wanted = Counter(expected)
    passed, failed, malformed = Counter(), Counter(), Counter()
    states, branches = set(), set()
    errors = 0
    for line in data.splitlines():
        diagnostic = SQL_DIAGNOSTIC.match(line)
        if diagnostic:
            errors += 1
            if diagnostic[1] in REPORTABLE_STATES:
                states.add(diagnostic[1])
        if b"VERDICT|" not in line:
            continue
        match = re.fullmatch(rb"VERDICT\|([A-Za-z0-9]+)\|(PASS|FAIL)\|(.+)",
                             line[line.index(b"VERDICT|"):])
        if line.count(b"VERDICT|") != 1:
            malformed["multiple-markers"] += 1
        elif not match:
            malformed["syntax"] += 1
        elif match[1] not in wanted:
            kind = "wrong-case" if match[1][:1].upper() + match[1][1:] in wanted else "unexpected-id"
            malformed[kind] += 1
        elif match[2] == b"PASS":
            passed[match[1]] += 1
        else:
            failed[match[1]] += 1
            if label == "WO-F14" and match[1] in (b"T28b", b"T29a", b"T29b"):
                branches.add(f"{match[1].decode('ascii')}:{wo_failure_branch(match[3])}")
    observed = passed + failed
    categories = ",".join(f"{key}:{count}" for key, count in sorted(malformed.items())) or "-"
    sqlstates = ",".join(code.decode("ascii") for code in sorted(states)) or "-"
    print(f"SUITE {label} pass={sum(passed.values())}/{len(expected)} "
          f"fail={ids(failed)} absent={ids(wanted - observed)} excess={ids(observed - wanted)} "
          f"malformed={categories} branches={','.join(sorted(branches)) or '-'} "
          f"sql_errors={errors} SQLSTATE={sqlstates}", flush=True)
    return passed == wanted and not (malformed or failed or errors)


def wo_failure_branch(detail):
    branches = (
        (b"fixture broken:", "fixture"),
        (b"denied but side effect:", "side-effect"),
        (b"unexpected rejection:", "unexpected-rejection"),
        (b"deterministic synchronization failed", "barrier"),
        (b"helper session failed", "helper"),
        (b"authenticated session did not complete", "auth-session"),
        (b"guest session unexpectedly succeeded", "guest-accepted"),
        (b"guest session did not fail closed", "guest-denial-contract"),
        (b"unexpected SQL errors", "session-error"),
        (b"unexpected primary diagnostic counts", "session-error"),
        (b"linked row wrong", "linked-row"),
        (b"linked row contact mutated", "linked-contact"),
        (b"stock not conserved", "stock"),
        (b"coupon uses", "coupon"),
        (b"order set wrong", "orders"),
        (b"verdict block crashed", "verdict-sql"),
        (b"denial did not carry", "auth-denial-contract"),
        (b"authenticated first-checkout did not fail closed", "auth-denial-contract"),
        (b"authenticated first-checkout unexpectedly succeeded", "auth-accepted"),
    )
    return next((name for prefix, name in branches if detail.startswith(prefix)), "other")


def run_suite_commands(cid, workdir, root):
    deadline = time.monotonic() + 600

    def guest(script, *args):
        remaining = deadline - time.monotonic()
        if remaining <= 0:
            return None, "timeout"
        try:
            result = pg.proc(pg.D + ["exec", cid, "/bin/bash", "-ec", script,
                                     "phase-b", workdir, *args], timeout=remaining)
        except subprocess.TimeoutExpired:
            return None, "timeout"
        except OSError:
            return None, "process-start"
        return result, "command-failed"

    def private_log(folder, pattern):
        # A missing or ambiguous file gives no evidence. No raw bytes are printed.
        result, _ = guest(
            'cd "$1/$2"; shopt -s nullglob; logs=($3); '
            'test "${#logs[@]}" -eq 1; head -c "$4" -- "${logs[0]}"',
            folder, pattern, str(MAX_SUITE_LOG + 1))
        if result is not None and result.returncode == 0 and len(result.stdout) <= MAX_SUITE_LOG:
            return result.stdout
        return None

    for label, command in SUITE_COMMANDS:
        print(f"SUITE {label} START", flush=True)
        result, reason = guest(SUITE_ENV + command)
        if result is None:
            print(f"SUITE {label} END rc=unavailable reason={reason}", flush=True)
            pg.need(False, f"{label} {reason}")
        if label == "T27-preflight":
            evidence = verdict_receipt(label, result.stdout, T27_EXPECTED)
        elif label == "S8-self-test":
            evidence = tuple(result.stdout.splitlines()) == SELF_TEST_RECEIPT and not result.stderr
            print(f"SUITE {label} receipt={'5/5' if evidence else 'unverified'}", flush=True)
        else:
            wo_log = private_log("wo-f14", "run_all_*.log")
            s8_log = private_log("s7", "run_s8_*.log")
            if result.returncode:
                wo_failure_receipt(private_log("wo-f14", "wo-f14-psql.failure"), wo_log)
                s8_failure_receipt(private_log("s7", "s8-psql.failure"), s8_log, result.returncode)
            wo_ids = (root / "candidate/supabase/tests/wo-f14/expected.ids").read_bytes().splitlines()
            s8_ids = (root / "verdicts.list").read_bytes().splitlines()
            wo_ok = verdict_receipt("WO-F14", wo_log, wo_ids)
            s8_ok = verdict_receipt("S8", s8_log, s8_ids)
            wrapper_pass = s8_log is not None and b"S8-I4-WRAP wo-f14 suite PASS\n" in s8_log
            restored = s8_log is not None and b"S8-I4-WRAP wo-f14 postlude restored" in s8_log
            print(f"SUITE I-4 wrapper_pass={int(wrapper_pass)} restored={int(restored)}", flush=True)
            evidence = wo_ok and s8_ok and wrapper_pass and restored
            if result.returncode == 0 and evidence:
                log_path = root / "s8.private.log"
                log_path.write_bytes(s8_log)
                try:
                    pg.out([sys.executable, "-I", str(root / "verify-phase-b.py"),
                            "--s8-log", str(log_path)], step="strict 44-verdict receipt",
                           timeout=max(0, deadline - time.monotonic()))
                except SystemExit:
                    evidence = False
                finally:
                    log_path.unlink()
        status = "PASS" if result.returncode == 0 and evidence else "BLOCK"
        print(f"SUITE {label} END rc={result.returncode} {status}", flush=True)
        pg.need(status == "PASS", f"{label} stage or receipt")


T27_SCRIPT = r"""
set -euo pipefail
rc=0
output=$(psql -X -q -v ON_ERROR_STOP=1 -v VERBOSITY=verbose -f wo-f14/t27_overload_census.sql 2>&1) || rc=$?
printf '%s\n' "$output"
test "$rc" -eq 0 || exit "$rc"
ids=$(grep -oE 'VERDICT\|T27[a-e]\|PASS' <<<"$output" | cut -d'|' -f2 | LC_ALL=C sort)
test "$ids" = "$(printf '%s\n' T27a T27a T27b T27c T27d T27e)"
! grep -Eq '(^|: )(ERROR|FATAL|PANIC):|VERDICT\|[^|]+\|FAIL' <<<"$output"
"""


def token(secret, role):
    def encode(data):
        return base64.urlsafe_b64encode(data).rstrip(b"=")
    header = encode(b'{"alg":"HS256","typ":"JWT"}')
    claims = encode(json.dumps({"role": role, "sub": "10101010-1010-4010-8010-101010101010",
                                "exp": int(time.time()) + 120}).encode())
    message = header + b"." + claims
    return (message + b"." + encode(hmac.digest(secret.encode(), message, "sha256"))).decode()


def probes(secret):
    auth = token(secret, "authenticated")
    service = token(secret, "service_role")
    checkout = {"p_total_amount": 1, "p_payment_method": "R465_TEST_INVALID"}
    guest = checkout | {"p_customer_name": "Synthetic", "p_customer_phone": "0000000000",
                        "p_customer_address": "Synthetic"}
    optional = {"p_farmer_tip": 0, "p_razorpay_order_id": None, "p_request_ip": None,
                "p_cluster_id": None, "p_payment_status": "COD_PENDING", "p_idempotency_key": None,
                "p_discount_code": None, "p_items": []}
    for name, body, jwt in (("process_checkout", checkout, auth), ("process_guest_checkout", guest, service)):
        cases = (
            ("compact", body, jwt, 400, "P0001", "INVALID_PAYMENT_RAIL:"),
            ("legacy-keyset", body | optional, jwt, 400, "P0001", "INVALID_PAYMENT_RAIL:"),
            ("full", body | optional | {"p_coupon_reservation_id": None}, jwt, 400, "P0001", "INVALID_PAYMENT_RAIL:"),
            ("missing-required-key", {}, jwt, 404, "PGRST202", None),
        )
        for case, payload, bearer, status, code, marker in cases:
            yield dict(label=f"{name} {case}", rpc=name, body=payload, token=bearer,
                       status=status, code=code, marker=marker)
    yield dict(label="guest authenticated ACL", rpc="process_guest_checkout", body=guest,
               token=auth, status=403, code="42501")


def run_rpc(cid, network):
    network()
    pg.need(pg.scalar(cid, """rolcanlogin AND NOT rolsuper AND NOT rolbypassrls
        FROM pg_roles WHERE rolname='authenticator'""") == "t", "native PostgREST login")
    password = secrets.token_hex(32)
    secret = secrets.token_hex(32)
    # Rotate only the authenticator password inside this already-attested,
    # ephemeral guest. Existing native memberships and ACLs are unchanged.
    result = pg.session(cid, "supabase_admin", f"ALTER ROLE authenticator PASSWORD '{password}';")
    pg.need(result.returncode == 0 and not pg.states(result), "disposable authenticator configuration")
    label = "r465.phase-b=" + secrets.token_hex(16)
    name = "r465-phase-b-rpc-" + label.split("=")[1]
    settings = {
        "PGRST_DB_URI": f"postgres://authenticator:{password}@127.0.0.1:5432/postgres",
        "PGRST_DB_SCHEMAS": "public", "PGRST_DB_ANON_ROLE": "anon", "PGRST_JWT_SECRET": secret,
        "PGRST_SERVER_HOST": "127.0.0.1", "PGRST_SERVER_PORT": "3000",
        "PGRST_DB_CONFIG": "false",
    }
    try:
        args = ["run", "-d", "--name", name, "--label", label, "--platform", "linux/amd64",
                "--pull=never", "--network", "container:" + cid, "--read-only",
                "--cap-drop", "ALL", "--security-opt", "no-new-privileges:true",
                "--memory=256m", "--cpus=1", "--user", "65534:65534"]
        for key in settings:
            args.extend(("-e", key))
        rpc = pg.docker(*args, RPC_IMAGE, env=os.environ | settings,
                        step="PostgREST launch").decode().strip()
        pg.need(re.fullmatch(r"[a-f0-9]{64}", rpc), "PostgREST ID")
        db_pid = json.loads(pg.docker("inspect", cid))[0]["State"]["Pid"]
        obj = json.loads(pg.docker("inspect", rpc))[0]
        config = obj["HostConfig"]
        pid = obj["State"]["Pid"]
        namespace = pg.namespace_id(db_pid, "database namespace")
        pg.need(obj["Image"] == RPC_CONFIG and obj["State"]["Running"] and pid > 1
                and obj["Config"]["User"] == "65534:65534" and not obj["Mounts"]
                and config["NetworkMode"] == "container:" + cid and config["ReadonlyRootfs"]
                and config["CapDrop"] == ["ALL"] and not config["Privileged"]
                and "no-new-privileges:true" in config["SecurityOpt"]
                and config["Memory"] == 256 * 1024**2 and config["NanoCpus"] == 10**9
                and not config["PortBindings"] and not config["PublishAllPorts"]
                and pg.namespace_id(pid, "PostgREST namespace") == namespace, "PostgREST isolation")
        # Run a static client with only network namespace sharing. Pass the
        # assertions and ephemeral bearer tokens on stdin, never via argv.
        client = HERE / "rpc_probe.py"
        args = ["sudo", "-n", "/usr/bin/nsenter", f"--net=/proc/{pid}/ns/net", "--",
                "/usr/bin/setpriv", "--reuid=65534", "--regid=65534", "--clear-groups",
                "--bounding-set=-all", "--inh-caps=-all", "--ambient-caps=-all", "--no-new-privs",
                "/usr/bin/python3", "-I", "-S", "-c", client.read_text(),
                namespace.split(":")[1]]
        checks = list(probes(secret))
        counts = """(SELECT count(*) FROM public.orders), (SELECT count(*) FROM public.customers),
            (SELECT count(*) FROM public.checkout_replay_claims)"""
        before = pg.scalar(cid, counts)
        receipt = pg.out(args, data=json.dumps(checks).encode(),
                         env=pg.PROBE_ENV, timeout=110, step="PostgREST dispatch and denial")
        pg.need(receipt.decode().splitlines() == [probe["label"] for probe in checks],
                "PostgREST receipt")
        pg.need(pg.scalar(cid, counts) == before, "PostgREST probes changed fixture row counts")
        network()
        print("PASS: 9 isolated PostgREST dispatch and denial controls", flush=True)
    finally:
        found = pg.docker("ps", "-aq", "--filter", "label=" + label).decode().splitlines()
        for identity in found:
            obj = json.loads(pg.docker("inspect", identity))[0]
            pg.need(obj["Name"] == "/" + name and obj["Image"] == RPC_CONFIG
                    and obj["Config"]["Labels"]["r465.phase-b"] == label.split("=")[1],
                    "PostgREST cleanup identity")
            pg.docker("rm", "-f", identity, step="PostgREST cleanup")
        pg.need(not pg.docker("ps", "-aq", "--filter", "label=" + label).strip(),
                "PostgREST cleanup receipt")


def main():
    def stop(signum, _frame):
        raise SystemExit(f"BLOCK interrupted signal={signum}")

    signal.signal(signal.SIGINT, stop)
    signal.signal(signal.SIGTERM, stop)
    with tempfile.TemporaryDirectory(prefix="r465-phase-b-") as folder:
        root = Path(folder)
        suffix = extract(root)
        pg.preflight()
        pg.acquire()
        auth_bootstrap.acquire(pg)
        pg.docker("pull", "--platform", "linux/amd64", RPC_IMAGE, timeout=180,
                  step="fetch pinned public PostgREST image")
        image = json.loads(pg.docker("image", "inspect", RPC_IMAGE))[0]
        pg.need(image["Id"] == RPC_CONFIG and image["Os"] == "linux"
                and image["Architecture"] == "amd64" and not image["Config"].get("Volumes"),
                "PostgREST image identity")
        pg.start_and_test("inert")

        def run(cid, network):
            pg.need(pg.ledger(cid) == "absent", "clean start ledger")
            auth_bootstrap.migrate(pg, cid, network)
            apply_candidate(cid, network, root, suffix)
            fixture = root / "candidate/supabase/tests/wo-f14/fixtures.sql"
            auth_bootstrap.rollback_probe(pg, cid, network, fixture.read_bytes())
            pid_probe = root / "candidate/evidence/wo-f14/t29-pid-red-green.sql"
            pid_result = pg.session(cid, "postgres", pid_probe.read_bytes())
            pg.need(pid_result.returncode == 0 and not pg.states(pid_result)
                    and pid_result.stdout.strip() ==
                        b"T29 PID red 42883 and green int4[] predicate passed",
                    "T29 PG17 PID operand control")
            print("PASS: T29 PG17 mixed-array red and integer-array green", flush=True)
            claims_probe = root / "candidate/evidence/s7/t32c-red-green.sql"
            claims_result = pg.session(cid, "postgres", claims_probe.read_bytes())
            pg.need(claims_result.returncode == 0 and not pg.states(claims_result)
                    and claims_result.stdout.strip() ==
                        b"PASS: T32c customer and stale-subject denials, service update and rollback",
                    "T32c PG17 identity and rollback control")
            print("PASS: T32c PG17 customer and stale-subject denials, service update and rollback", flush=True)
            run_suites(cid, root)
            run_rpc(cid, network)
            pg.need(pg.ledger(cid) == "absent", "verification ledger drift")

        pg.start_and_test("phase-b", disposable_check=run)


if __name__ == "__main__":
    main()
