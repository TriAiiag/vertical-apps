"""Run the sealed combined rehearsal in a new disposable PostgreSQL guest."""
import base64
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
import sys
import tarfile
import tempfile
import time
import zipfile

HERE = Path(__file__).resolve().parent
ARCHIVE = "e4c3385edc450a74032c85fff85ad1a5101a055b50e55b823795668e728201bc"
RPC_IMAGE = "docker.io/postgrest/postgrest:v16.8@sha256:5098cf05ce4a0fbbccff855f8d3c05238187db1698267e5d8af0281e24533337"
RPC_CONFIG = "sha256:471ab3e35906f71ebb52d4c36a68269a16e203571b9ea87d7f2261edf605aebe"

spec = importlib.util.spec_from_file_location("accepted_pg17", HERE.parent / "host.py")
pg = importlib.util.module_from_spec(spec)
spec.loader.exec_module(pg)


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
    workdir = pg.docker("exec", cid, "mktemp", "-d", "/tmp/r465-suite.XXXXXXXX").decode().strip()
    pg.need(re.fullmatch(r"/tmp/r465-suite\.[A-Za-z0-9]{8}", workdir), "guest suite directory")
    pg.docker("exec", "-i", cid, "tar", "-xf", "-", "-C", workdir, data=bundle.getvalue())
    # Every psql session is pinned to the guest loopback. Captured output stays
    # private; only vetted counts and phase labels reach the public job log.
    script = """
        export PGHOST=127.0.0.1 PGPORT=5432 PGDATABASE=postgres PGUSER=postgres
        export PGPASSWORD="$POSTGRES_PASSWORD"
        cd "$1"
        bash wo-f14/t27_preflight.sh
        bash s7/run_all.sh --self-test
        S8_WRAP_WOF14=1 bash s7/run_all.sh
    """
    # Standalone B1/T27a uses the exact accepted test bytes before I-4.
    pg.docker("exec", "-i", cid, "/bin/sh", "-ec", 'cat > "$1/wo-f14/t27_preflight.sh"',
              "phase-b", workdir, data=T27_SCRIPT.encode())
    pg.docker("exec", cid, "/bin/bash", "-ec", script, "phase-b", workdir, timeout=600,
              step="T27a and integrated WO-F14/S8 suites")
    log = pg.docker("exec", cid, "/bin/bash", "-ec",
                    'cd "$1/s7"; shopt -s nullglob; logs=(run_s8_*.log); '
                    'test "${#logs[@]}" -eq 1; cat "${logs[0]}"',
                    "phase-b", workdir, step="read sole S8 evidence")
    log_path = root / "s8.private.log"
    log_path.write_bytes(log)
    pg.out([sys.executable, "-I", str(root / "verify-phase-b.py"), "--s8-log", str(log_path)],
           step="strict 44-verdict receipt")
    pg.need(b"S8-I4-WRAP wo-f14 suite PASS\n" in log
            and b"S8-I4-WRAP wo-f14 postlude restored" in log, "I-4 wrap receipt")
    pg.need(pg.scalar(cid, "cod_only AND NOT allow_guest FROM public.th_checkout_pilot_policy WHERE id=1")
            == "t", "I-4 pilot policy restored")
    print("PASS: post-#92 T27a/ACL, 83 WO-F14 verdicts, 44 S8 verdicts and I-4 restore", flush=True)


T27_SCRIPT = r"""
set -euo pipefail
output=$(psql -X -q -v ON_ERROR_STOP=1 -f wo-f14/t27_overload_census.sql 2>&1)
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
        pg.docker("pull", "--platform", "linux/amd64", RPC_IMAGE, timeout=180,
                  step="fetch pinned public PostgREST image")
        image = json.loads(pg.docker("image", "inspect", RPC_IMAGE))[0]
        pg.need(image["Id"] == RPC_CONFIG and image["Os"] == "linux"
                and image["Architecture"] == "amd64" and not image["Config"].get("Volumes"),
                "PostgREST image identity")
        pg.start_and_test("inert")

        def run(cid, network):
            pg.need(pg.ledger(cid) == "absent", "clean start ledger")
            apply_candidate(cid, network, root, suffix)
            run_suites(cid, root)
            run_rpc(cid, network)
            pg.need(pg.ledger(cid) == "absent", "verification ledger drift")

        pg.start_and_test("phase-b", disposable_check=run)


if __name__ == "__main__":
    main()
