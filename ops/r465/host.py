import hashlib
import json
import os
import re
import secrets
import signal
import subprocess
import sys
import time
import urllib.request
from pathlib import Path

HERE = Path(__file__).resolve().parent
BASE = Path("baseline").resolve()
SHA = "1feaae374b82a4caff4aef65b8a04b9f0af5376d"
TREE = "0b59795952508894a989d78359c8334c9e2ba8b5"
MANIFEST = "9165e88af5f6857330bea5b254ee8bab3b9a96fd63880582b46c674aa5b02414"
INDEX = "sha256:7bd84e6a1d5322c7b864b9751873a0ac50f48df3f20a776e88114eadb2948fc0"
CHILD = "sha256:5a213ad5fa0885bade074ce9c2835970a5ed59a813fb9019550041736d1bb85b"
CONFIG = "sha256:e92d5bc95e29359dfec4a9d2ed6002b5c85240f0155b9a7d9264fa0b31d33aef"
IMAGE = "docker.io/supabase/postgres:17.11.0.011@" + INDEX
DATA = "/var/lib/postgresql/data"
D = ["docker", "--context", "default"]
TMP = {DATA: "rw,size=1g", "/tmp": "rw,size=256m", "/var/run/postgresql": "rw,size=64m"}
GIB = 1024**3

def need(ok, message):
    if not ok:
        raise SystemExit("BLOCK " + message)

def proc(args, data=None, env=None, timeout=120):
    return subprocess.run(args, input=data, env=env, capture_output=True, timeout=timeout)

def failure_reason(result):
    # Classify a bounded tail. Never emit raw argv, stdout, stderr or environment.
    tail = result.stderr[-2048:].lower() + b"\n" + result.stdout[-2048:].lower()
    for line in tail.splitlines():
        match = re.fullmatch(rb"block (egress-af_inet6?|socket-af_inet6?|loopback|probe os error) errno=(-?[0-9]{1,5}|none)", line)
        if match:
            return line.removeprefix(b"block ").decode("ascii")
        if line in (
            b"block probe namespace identity", b"block probe identity", b"block probe privilege drop",
            b"block unexpected network interface", b"block ipv4 route table unreadable",
            b"block non-loopback ipv4 route", b"block non-loopback ipv6 route",
            b"block unexpected external connection af_inet",
            b"block unexpected external connection af_inet6",
        ):
            return line.removeprefix(b"block ").decode("ascii")
    if result.returncode == 127 or b"executable file not found" in tail:
        return "executable-not-found"
    if b"permission denied" in tail or b"operation not permitted" in tail:
        return "permission-denied"
    return "command-failed"


def out(args, *, step=None, **kw):
    step = step or Path(args[0]).name
    try:
        p = proc(args, **kw)
    except subprocess.TimeoutExpired:
        raise SystemExit(f"BLOCK {step} reason=timeout") from None
    except OSError as exc:
        raise SystemExit(f"BLOCK {step} reason=process-start errno={exc.errno}") from None
    if p.returncode:
        raise SystemExit(f"BLOCK {step} rc={p.returncode} reason={failure_reason(p)}")
    return p.stdout


def docker(command, *args, step=None, **kw):
    return out(D + [command, *args], step=step or f"docker {command}", **kw)

def git(*args):
    return out(["git", "-C", str(BASE), *args])

def preflight():
    os_release=Path("/etc/os-release").read_text().splitlines()
    need("ID=ubuntu" in os_release and 'VERSION_ID="24.04"' in os_release and os.uname().machine=="x86_64","runner image")
    need(not any(k in os.environ for k in ("DOCKER_HOST","DOCKER_CONTEXT","DOCKER_TLS_VERIFY","DOCKER_CERT_PATH","DOCKER_API_VERSION","POSTGRES_PASSWORD")), "ambient override")
    need(json.loads(docker("context","inspect","default"))[0]["Endpoints"]["docker"]["Host"] == "unix:///var/run/docker.sock", "local socket")
    info = json.loads(docker("info","--format","{{json .}}"))
    need(info["OSType"] == "linux" and info["Architecture"] in ("x86_64","amd64") and info["MemTotal"] >= 3*GIB, "daemon")
    avail = int(re.search(r"^MemAvailable:\s+(\d+) kB",Path("/proc/meminfo").read_text(),re.M)[1])*1024
    need(avail >= 3*GIB, "MemAvailable")
    # Only accept demonstrably native, non-quota-limited overlay2 on a block filesystem.
    root = info["DockerRootDir"]
    need(root.startswith("/") and info["Driver"] == "overlay2", "unreviewed image store")
    fs = json.loads(out(["sudo","-n","findmnt","--json","-T",root,"-o","SOURCE,FSTYPE,OPTIONS"]))["filesystems"][0]
    need(fs["source"].startswith("/dev/") and fs["fstype"] in ("ext4","xfs"), "image backing")
    need(not any("quota" in x and x != "noquota" for x in fs["options"].split(",")), "backing quota")
    free = int(out(["sudo","-n","df","-B1","--output=avail",root]).splitlines()[-1])
    need(free >= 5*GIB and free >= 2*GIB, "native shared backing/image headroom")
    print(f"preflight host_available={avail} daemon_total={info['MemTotal']} native_store_available={free}", flush=True)

def registry_manifest(digest, token):
    req = urllib.request.Request("https://registry-1.docker.io/v2/supabase/postgres/manifests/"+digest,
        headers={"Authorization":"Bearer "+token,"Accept":"application/vnd.oci.image.index.v1+json,application/vnd.oci.image.manifest.v1+json,application/vnd.docker.distribution.manifest.v2+json,application/vnd.docker.distribution.manifest.list.v2+json"})
    with urllib.request.urlopen(req,timeout=15) as resp:
        data = resp.read(2_000_001)
    need(len(data)<=2_000_000 and "sha256:"+hashlib.sha256(data).hexdigest()==digest,"registry digest")
    return json.loads(data)

def acquire():
    with urllib.request.urlopen("https://auth.docker.io/token?service=registry.docker.io&scope=repository:supabase/postgres:pull",timeout=15) as resp:
        token = json.load(resp)["token"]
    index = registry_manifest(INDEX, token)
    descriptors = index.get("manifests")
    need(isinstance(descriptors, list), "manifest index")
    children = []
    for descriptor in descriptors:
        need(isinstance(descriptor, dict), "manifest descriptor")
        annotations = descriptor.get("annotations", {})
        platform = descriptor.get("platform", {})
        need(isinstance(annotations, dict) and isinstance(platform, dict), "manifest metadata")
        if annotations.get("vnd.docker.reference.type") == "attestation-manifest":
            continue
        if platform.get("os") == "linux" and platform.get("architecture") == "amd64":
            children.append(descriptor.get("digest"))
    need(children == [CHILD], "unique pinned linux/amd64 child")
    need(registry_manifest(CHILD, token)["config"]["digest"] == CONFIG, "pinned config")
    docker("pull","--platform","linux/amd64",IMAGE)
    img = json.loads(docker("image","inspect",IMAGE))[0]
    cfg = img["Config"]
    need(img["Id"]==CONFIG and img["Os"]=="linux" and img["Architecture"]=="amd64","image identity")
    need(cfg["Entrypoint"]==["docker-entrypoint.sh"] and cfg["Cmd"]==["postgres","-D","/etc/postgresql"] and not cfg.get("Volumes"),"image defaults")
    need([x for x in cfg["Env"] if x.startswith("PGDATA=")]==["PGDATA="+DATA],"PGDATA")

def owned(name, label):
    ids = docker("ps","-aq","--no-trunc","--filter","name=^/"+name+"$").decode().split()
    tagged = docker("ps","-aq","--no-trunc","--filter","label="+label).decode().split()
    need(ids==tagged and len(ids)<=1,"ownership collision")
    if ids:
        obj=json.loads(docker("inspect",ids[0]))[0]
        need(obj["Name"]=="/"+name and obj["Image"]==CONFIG and obj["Config"]["Labels"].get("r465.owner")==label.split("=",1)[1],"cleanup identity")
    return ids

PROBE_ENV = {"PATH": "/usr/bin:/bin", "LC_ALL": "C"}


def namespace_id(pid, step):
    path = f"/proc/{pid}/ns/net"
    identity = out(["sudo", "-n", "/usr/bin/stat", "--dereference", "--format=%d:%i", "--", path],
                   step=step, env=PROBE_ENV, timeout=5).strip()
    need(re.fullmatch(rb"[0-9]+:[0-9]+", identity), f"{step} invalid namespace identity")
    return identity.decode("ascii")


def run_network_probe(mode, pid):
    need(mode in ("inert", "postgres"), "probe phase")
    need(type(pid) is int and pid > 1, "invalid guest PID")
    host_namespace = namespace_id("self", f"{mode} runner network namespace")
    guest_namespace = namespace_id(pid, f"{mode} guest network namespace")
    need(guest_namespace != host_namespace, "guest network namespace equals host")
    # Only enter the network namespace. Run the trusted host script with no
    # supplemental groups or capabilities, and send it over stdin.
    args = [
        "sudo", "-n", "/usr/bin/nsenter", f"--net=/proc/{pid}/ns/net", "--",
        "/usr/bin/setpriv", "--reuid=65534", "--regid=65534", "--clear-groups",
        "--bounding-set=-all", "--inh-caps=-all", "--ambient-caps=-all", "--no-new-privs",
        "/usr/bin/python3", "-I", "-S", "-", mode, guest_namespace,
    ]
    proof = out(args, step=f"{mode} network probe", env=PROBE_ENV,
                data=(HERE/"net.py").read_bytes(), timeout=10).splitlines()
    need(namespace_id(pid, f"{mode} guest network namespace recheck") == guest_namespace,
         "guest network namespace changed")
    # Linux errno values for ENETUNREACH and EHOSTUNREACH.
    need(len(proof) == 4 and proof[:2] == [b"namespace identity verified", b"loopback control OK"]
         and re.fullmatch(rb"numeric egress denied family=AF_INET errno=(101|113)", proof[2])
         and re.fullmatch(rb"numeric egress denied family=AF_INET6 errno=(101|113)", proof[3]), "probe receipt")
    return proof


def start_and_test(mode, storage_diagnostic_only=False, *, readback_only=False, disposable_check=None):
    preflight()
    nonce=secrets.token_hex(16)
    name="r465-"+mode+"-"+nonce
    label="r465.owner="+nonce
    need(not owned(name,label),"name in use")
    inert=mode=="inert"
    opts=["run","-d","--name",name,"--label",label,"--platform","linux/amd64","--pull=never","--network","none","--security-opt","no-new-privileges:true"]
    env=os.environ.copy()
    if inert:
        opts += ["--no-healthcheck","--read-only","--user","65534:65534","--cap-drop","ALL","--cpus=1","--memory=128m","--entrypoint","/bin/sh",IMAGE,"-ec","sleep 180"]
    else:
        env["POSTGRES_PASSWORD"]=secrets.token_hex(32)
        opts += ["--cpus=2","--memory=2g","--shm-size=256m"]
        for path, spec in TMP.items():
            opts += ["--tmpfs",path+":"+spec]
        opts += ["-e","POSTGRES_PASSWORD",IMAGE,"postgres","-D","/etc/postgresql","-c","cron.database_name=postgres"]
    try:
        cid=docker(*opts, env=env, step=f"{mode} docker launch").decode().strip()
        need(re.fullmatch("[0-9a-f]{64}",cid) and owned(name,label)==[cid],"launch identity")
        def inspect():
            obj=json.loads(docker("inspect",cid,step=f"{mode} container inspect"))[0]
            h=obj["HostConfig"]
            need(obj["State"]["Running"] and obj["RestartCount"]==0 and obj["Image"]==CONFIG,"guest status")
            need(h["NetworkMode"]=="none" and not h["Privileged"] and not h["PortBindings"] and not h["Binds"] and not h["CapAdd"],"guest isolation")
            need(set(obj["NetworkSettings"]["Networks"])=={"none"} and not any((obj["NetworkSettings"]["Ports"] or {}).values()),"network attachment")
            need("no-new-privileges:true" in h["SecurityOpt"] and h["Memory"]==(128*1024**2 if inert else 2*GIB),"caps")
            need((h["Tmpfs"] if h.get("Tmpfs") else {})==({} if inert else TMP),"tmpfs limits")
            need(all(m["Type"]=="tmpfs" and not inert and m["Destination"] in TMP for m in obj["Mounts"]),"unexpected mount")
            need(h["NanoCpus"]==(1 if inert else 2)*10**9 and not h["PublishAllPorts"] and not h["Devices"] and not h.get("DeviceRequests"),"resource/device controls")
            if not inert:
                need(h["ShmSize"]==256*1024**2,"shm size")
            if inert:
                cfg=obj["Config"]
                need(h["ReadonlyRootfs"] and set(h["CapDrop"])=={"ALL"} and cfg["User"]=="65534:65534" and cfg["Healthcheck"]["Test"]==["NONE"] and cfg["Entrypoint"]==["/bin/sh"],"inert process")
            pid = obj["State"]["Pid"]
            need(type(pid) is int and pid > 1, f"{mode} invalid guest PID")
            return pid
        inspect()
        missing=proc(D+["exec",cid,"/__r465_missing_binary__"])
        need(missing.returncode in (126,127) and b"/__r465_missing_binary__" in missing.stderr+missing.stdout and any(s in missing.stderr+missing.stdout for s in (b"no such file",b"not found")), f"{mode} missing executable control rc={missing.returncode}")
        print("missing executable control OK", mode, flush=True)
        if not inert:
            end=time.monotonic()+90
            while True:
                p=proc(D+["exec",cid,"pg_isready","-h","127.0.0.1","-p","5432","-U","postgres","-d","postgres"],timeout=5)
                if p.returncode==0:
                    break
                need(p.returncode in (1,2) and time.monotonic()<end,"PG17 readiness")
                time.sleep(2)
        def network():
            pid = inspect()
            proof = run_network_probe("inert" if inert else "postgres", pid)
            need(inspect() == pid, f"{mode} guest PID changed")
            print(*(line.decode("ascii") for line in proof), sep="\n", flush=True)
            print("loopback + IPv4/IPv6 isolation proved",mode,flush=True)
        network()
        if not inert:
            if disposable_check is not None:
                disposable_check(cid, network)
            elif readback_only:
                storage_delegation_readback(cid)
            else:
                run_c1(cid,network, storage_diagnostic_only=storage_diagnostic_only)
            network()
            if disposable_check is not None:
                state = json.loads(docker("inspect", "--format", "{{json .State}}", cid))
                need(state["Running"] and not state["OOMKilled"], "Phase B final guest state")
            logs=proc(D+["logs",cid])
            need(logs.returncode==0,"daemon logs unavailable")
            print("log bytes",len(logs.stdout)+len(logs.stderr),"PANIC count",(logs.stdout+logs.stderr).count(b"PANIC:"))
            need(b"PANIC:" not in logs.stdout+logs.stderr,"database panic")
    finally:
        ids=owned(name,label)
        if ids:
            try:
                if not inert:
                    state=json.loads(docker("inspect","--format","{{json .State}}",ids[0]))
                    print("final state",state["Status"],"oom",state["OOMKilled"],flush=True)
                    diag=proc(D+["logs","--tail","200",ids[0]],timeout=10)
                    print("last 200 log lines: rc",diag.returncode,"ERROR count",(diag.stderr+diag.stdout).count(b"ERROR:"),"FATAL count",(diag.stderr+diag.stdout).count(b"FATAL:"),flush=True)
            finally:
                docker("rm","-f",ids[0],step=f"{mode} owned container removal")
        need(not owned(name,label),"owned container remains")
        print("verified cleanup",mode,flush=True)

def session(cid, login, sql):
    need(login in {"postgres","supabase_admin","r465_a","r465_b","r465_anon","r465_svc"},"login")
    args=D+["exec","-i",cid,"/bin/sh","-ec",
        'export PGPASSWORD="$POSTGRES_PASSWORD"; exec psql -X -w -Aqt -v ON_ERROR_STOP=1 -v VERBOSITY=verbose -P pager=off -h 127.0.0.1 -d postgres -U "$1" -f -',"psql",login]
    return proc(args,data=sql if isinstance(sql,bytes) else sql.encode(),timeout=180)

def states(p):
    return re.findall(rb"(?:ERROR|FATAL|PANIC):\s+([A-Z0-9]{5}):",p.stderr)

def diagnostic(p):
    # Emit fixed labels only. PostgreSQL can embed arbitrary data in diagnostics.
    messages = []
    for line in p.stderr.splitlines():
        match = re.fullmatch(
            rb"(?:psql:<stdin>:([0-9]{1,7}): )?(?:ERROR|FATAL|PANIC): +([A-Z0-9]{5}): +(.*)", line
        )
        if not match:
            continue
        number, state, message = match.groups()
        label = "message-withheld"
        if state == b"42883" and message == b"function auth.jwt() does not exist":
            label = "missing-auth.jwt()"
        elif state == b"42883" and message.startswith(b"operator does not exist: "):
            label = "undefined-operator"
        line_number = number.decode() if number else "-"
        messages.append(f"{state.decode()} line={line_number} {label}")
    return ", ".join(messages[:4]) or "no-primary-diagnostic"


def query(cid,sql,login="postgres"):
    p=session(cid,login,sql)
    need(p.returncode==0 and not states(p),f"SQL rc={p.returncode} {diagnostic(p)}")
    return p.stdout.decode().strip()

def scalar(cid,expr,login="postgres"):
    return query(cid,"SELECT "+expr+";",login)

def absent_safe(cid,relation,column):
    # Only constant relation names and projection strings from this module.
    if scalar(cid,"to_regclass('"+relation+"') IS NULL")=="t":
        return "absent"
    return query(cid,"SELECT "+column+" FROM "+relation+";")

def topology(cid):
    for login in ("postgres","supabase_admin"):
        need(scalar(cid,"session_user||'/'||current_user||'/'||current_database()",login)==login+"/"+login+"/postgres","direct login "+login)
    roles=query(cid,"SELECT rolname,rolsuper,rolcreaterole,rolcanlogin,rolbypassrls,rolinherit FROM pg_roles WHERE rolname IN ('postgres','supabase_admin','authenticator','authenticated','anon','service_role','pg_database_owner') ORDER BY 1;")
    need(len(roles.splitlines())==7,"role catalog count")
    print("direct identities postgres/postgres; supabase_admin/supabase_admin; migration runner postgres; database postgres",flush=True)
    print("K2 roles",roles,"owner",scalar(cid,"pg_get_userbyid(datdba) FROM pg_database WHERE datname=current_database()"))
    print("K2 grants",query(cid,"SELECT pg_get_userbyid(member), pg_get_userbyid(roleid),pg_get_userbyid(grantor),admin_option,inherit_option,set_option FROM pg_auth_members WHERE member IN ('postgres'::regrole,'supabase_admin'::regrole,'authenticator'::regrole) ORDER BY 1,2,3;"))
    need(scalar(cid,"rolbypassrls FROM pg_roles WHERE rolname='service_role'")=="t","service_role boundary")

def ledger(cid):
    return absent_safe(cid,"supabase_migrations.schema_migrations","coalesce(string_agg(version::text,',' ORDER BY version),'empty')")

def check_catalog(cid, before):
    topology(cid)
    need(scalar(cid,"current_setting('server_version_num')::int / 10000")== "17","major")
    need(scalar(cid,"current_setting('cron.database_name')")=="postgres","cron database")
    print("shared_preload_libraries",scalar(cid,"current_setting('shared_preload_libraries')"))
    need(scalar(cid,"count(*) FROM pg_namespace WHERE nspname IN ('auth','extensions','public','storage')")=="4","schemas")
    need(scalar(cid,"to_regclass('auth.users') IS NOT NULL AND to_regprocedure('auth.uid()') IS NOT NULL AND to_regprocedure('auth.role()') IS NOT NULL")=="t","auth native bootstrap")
    need(scalar(cid,"coalesce(current_setting('app.cron_secret',true),'')=''")=="t","cron GUC")
    names="('postgis','vector','pg_cron','pg_net')"
    need(scalar(cid,"count(*) FROM pg_available_extensions WHERE name IN "+names)=="4","available extensions")
    if before:
        need(absent_safe(cid,"cron.job","count(*)") in ("absent","0") and scalar(cid,"to_regclass('public.app_secrets') IS NULL")=="t","pristine catalog")
        return
    installed=query(cid,"SELECT extname,extversion,extnamespace::regnamespace FROM pg_extension WHERE extname IN "+names+" ORDER BY 1;")
    need(len(installed.splitlines())==4,"installed extensions")
    print("installed",installed)
    need(scalar(cid,"count(*) FROM public.app_secrets WHERE key='cron_secret'")=="0","secret rows")
    names_expected={"money-fast-payment-expiry","money-fast-process-refunds","money-mid-release-escrow","money-mid-payout-drain","money-slow-payout-reconciliation","money-slow-ledger-assert","money-slow-dlq-monitor","money-slow-activate-payout-upi","money-digest-payout-digest"}
    jobs=query(cid,"SELECT jobname FROM cron.job WHERE active ORDER BY 1;").splitlines()
    need(len(jobs)==9 and set(jobs)==names_expected,"cron job inventory")
    sig="public.cron_get_lane(text)"
    need(scalar(cid,"prosecdef AND (proconfig @> ARRAY['search_path=\"\"']) FROM pg_proc WHERE oid='"+sig+"'::regprocedure")=="t","definer/path")
    acl=query(cid,"SELECT DISTINCT CASE WHEN a.grantee=0 THEN 'PUBLIC' ELSE pg_get_userbyid(a.grantee) END FROM pg_proc p CROSS JOIN LATERAL aclexplode(coalesce(proacl,acldefault('f',proowner))) a WHERE p.oid='"+sig+"'::regprocedure AND privilege_type='EXECUTE' ORDER BY 1;").splitlines()
    need(set(acl)=={"postgres","service_role"},"cron EXECUTE allowlist")
    need(scalar(cid,"has_function_privilege('service_role','"+sig+"','EXECUTE') AND NOT has_function_privilege('anon','"+sig+"','EXECUTE') AND NOT has_function_privilege('authenticated','"+sig+"','EXECUTE')")=="t","effective cron privilege")
    need(scalar(cid,"bool_and(relrowsecurity) FROM pg_class WHERE oid IN ('public.farmers'::regclass,'public.customers'::regclass)")=="t","RLS setup")
    def net_counts():
        return [absent_safe(cid,r,"count(*)") for r in ("net.http_request_queue","net._http_response")]
    prior=net_counts()
    need("absent" not in prior,"net catalog")
    p=session(cid,"postgres","SELECT public.cron_get_lane('payment-expiry');")
    need(p.returncode==3 and states(p)==[b"55000"] and net_counts()==prior,"missing-secret control")
    print("cron active",len(jobs),"net queue/responses",prior,"cron run status counts",query(cid,"SELECT status,count(*) FROM cron.job_run_details GROUP BY status ORDER BY status;"))

def native_platform(cid):
    # This is the exact policy's native function/operator expression, before replay.
    probe = session(cid, "postgres", "SELECT auth.jwt()->>'phone';")
    print("native JWT probe", probe.returncode, diagnostic(probe), flush=True)
    if probe.returncode:
        need(
            probe.returncode == 3 and states(probe) == [b"42883"]
            and re.search(rb"(?m)^psql:<stdin>:1: ERROR: +42883: +function auth\.jwt\(\) does not exist$", probe.stderr),
            "native JWT preflight failure",
        )
        need(scalar(cid, "to_regprocedure('auth.jwt()') IS NULL") == "t", "JWT catalog disagreement")
        apply_platform(
            cid, "auth-platform.sql",
            "e2c49855bc4201f89b502fafa3f5009fe18b4770437d525e90cba4fda629f77c",
            "SET LOCAL ROLE supabase_auth_admin;",
        )
    need(scalar(cid, """EXISTS (
        SELECT FROM pg_proc WHERE oid = to_regprocedure('auth.jwt()')
        AND prorettype = 'jsonb'::regtype AND provolatile = 's' AND NOT prosecdef
    )""") == "t", "JWT signature or privilege mode")
    for role in ("anon", "authenticated", "service_role"):
        checks = query(cid, """BEGIN;
          SET LOCAL ROLE """ + role + """;
          SELECT auth.jwt() IS NULL;
          SET LOCAL request.jwt.claim = '';
          SET LOCAL request.jwt.claims = '';
          SELECT auth.jwt() IS NULL AND (auth.jwt()->>'phone' = 'synthetic-phone') IS NULL;
          SET LOCAL request.jwt.claims = '{"phone":"synthetic-phone"}';
          SELECT auth.jwt()->>'phone' = 'synthetic-phone';
          SET LOCAL request.jwt.claim = '{"phone":"legacy-phone"}';
          SELECT auth.jwt()->>'phone' = 'legacy-phone';
          ROLLBACK;""")
        need(checks.splitlines() == ["t"] * 4, "JWT missing/empty/valid/precedence " + role)
        bad = session(cid, "postgres", """BEGIN; SET LOCAL ROLE """ + role + """;
          SET LOCAL request.jwt.claims = 'not-json'; SELECT auth.jwt();""")
        need(bad.returncode == 3 and states(bad) == [b"22P02"], "malformed claims must fail " + role)
    print("native JWT signature and claims controls passed", flush=True)

    counts = scalar(cid, """count(*) FROM pg_class WHERE oid IN
                           (to_regclass('storage.objects'),to_regclass('storage.buckets'))""")
    need(counts in ("0", "1", "2"), "Storage table count")
    print("Storage tables before bootstrap", counts, flush=True)
    if counts == "0":
        need(scalar(cid, "to_regprocedure('storage.foldername(text)') IS NULL") == "t", "partial Storage bootstrap")
        # Disable the legacy install_roles branch. The image already owns the role topology.
        apply_platform(
            cid, "storage-platform.sql",
            "c638dbaccf8829122fc2e05148bcb82596baf288cd497bed7a2cdaa5a4d99e09",
            "SET LOCAL ROLE supabase_storage_admin; SET LOCAL storage.install_roles = 'false';",
            # Native Storage 0007 enables bucket RLS before the 0046/0073 DML projection.
            "ALTER TABLE storage.buckets ENABLE ROW LEVEL SECURITY; "
            "GRANT SELECT, INSERT, UPDATE, DELETE ON storage.buckets, storage.objects "
            "TO anon, authenticated, service_role;",
        )
    storage_rls_checks(cid)
    need(scalar(cid, """to_regclass('storage.objects') IS NOT NULL
      AND to_regclass('storage.buckets') IS NOT NULL
      AND to_regprocedure('storage.foldername(text)') IS NOT NULL""") == "t", "Storage native catalog")
    need(scalar(cid, """storage.foldername('r465-synthetic/example.txt') = ARRAY['r465-synthetic']
      AND EXISTS (SELECT FROM pg_attribute WHERE attrelid = 'storage.objects'::regclass
         AND attname = 'owner' AND atttypid = 'uuid'::regtype AND NOT attisdropped)""") == "t", "Storage function/column contract")
    for role in ("anon", "authenticated", "service_role"):
        need(scalar(cid, f"""has_schema_privilege('{role}','storage','USAGE')
          AND has_function_privilege('{role}','storage.foldername(text)','EXECUTE')
          AND NOT EXISTS (
             SELECT FROM unnest(ARRAY['storage.objects','storage.buckets']) AS t(name)
             CROSS JOIN unnest(ARRAY['SELECT','INSERT','UPDATE','DELETE']) AS p(privilege)
             WHERE NOT has_table_privilege('{role}',t.name,p.privilege)
          )""") == "t", "Storage effective grants " + role)
    need(scalar(cid, """NOT EXISTS (SELECT FROM storage.objects)
      AND NOT EXISTS (SELECT FROM storage.buckets)""") == "t", "Storage baseline not empty")


def apply_platform(cid, name, expected, setup, finish=""):
    sql = (HERE / name).read_bytes()
    need(hashlib.sha256(sql).hexdigest() == expected, "native platform payload " + name)
    p = session(cid, "supabase_admin", b"BEGIN;\n" + setup.encode() + b"\n" + sql + b"\n" + finish.encode() + b"\nCOMMIT;")
    need(p.returncode == 0 and not states(p), f"native platform {name} {diagnostic(p)}")


def storage_rls_checks(cid):
    result = query(cid, """SELECT json_build_object(
        'session_ok', session_user = 'postgres' AND current_user = 'postgres',
        'tables', json_agg(json_build_object(
            'table', target.name,
            'exists', c.oid IS NOT NULL,
            'owner', CASE WHEN owner.rolname IN ('postgres', 'supabase_admin', 'supabase_storage_admin')
                          THEN owner.rolname WHEN owner.oid IS NOT NULL THEN 'other' END,
            'rls', c.relrowsecurity, 'force_rls', c.relforcerowsecurity,
            'owner_usage', pg_has_role('postgres', c.relowner, 'USAGE'),
            'owner_set', pg_has_role('postgres', c.relowner, 'SET'),
            'owner_member', pg_has_role('postgres', c.relowner, 'MEMBER'),
            'migration_inherit', migration.rolinherit,
            'migration_superuser', migration.rolsuper,
            'migration_bypassrls', migration.rolbypassrls)
            ORDER BY target.name))
        FROM (VALUES ('buckets'), ('objects')) AS target(name)
        LEFT JOIN pg_class c ON c.oid = to_regclass('storage.' || target.name)
                             AND c.relkind = 'r'
        LEFT JOIN pg_roles owner ON owner.oid = c.relowner
        LEFT JOIN pg_roles migration ON migration.rolname = 'postgres';""", login="postgres")
    try:
        report = json.loads(result)
    except ValueError:
        raise SystemExit("BLOCK Storage diagnostic response") from None
    fields = (
        "exists", "rls", "force_rls", "owner_usage", "owner_set", "owner_member",
        "migration_inherit", "migration_superuser", "migration_bypassrls",
    )
    need(isinstance(report, dict) and type(report.get("session_ok")) is bool,
         "Storage diagnostic response")
    rows = report.get("tables")
    need(isinstance(rows, list) and all(isinstance(row, dict) for row in rows)
         and [row.get("table") for row in rows] == ["buckets", "objects"],
         "Storage diagnostic table inventory")
    owners = ("postgres", "supabase_admin", "supabase_storage_admin", "other")
    for row in rows:
        # Print only fixed names and typed synthetic catalog metadata.
        flags = {field: row[field] if type(row.get(field)) is bool else None for field in fields}
        owner = row.get("owner")
        print("Storage catalog", row["table"],
              json.dumps({"owner": owner if owner in owners else None, **flags}), flush=True)
    need(report["session_ok"], "Storage migration session/current role")
    for row in rows:
        table = row["table"]
        need(row.get("exists") is True, f"Storage {table} table missing")
        need(row.get("owner") == "supabase_storage_admin", f"Storage {table} unexpected owner")
        need(all(type(row.get(field)) is bool for field in fields),
             f"Storage {table} null or invalid catalog attributes")
        need(row["rls"], f"Storage {table} RLS disabled")
        need(not any(row[key] for key in (
            "owner_usage", "owner_set", "owner_member", "migration_superuser"
        )), f"Storage {table} replay role elevated")


def storage_security_snapshot(cid):
    # Compare the catalog locally and emit no grant or membership contents.
    return query(cid, """SELECT jsonb_build_array(
        (SELECT jsonb_agg(to_jsonb(c) ORDER BY c.oid) FROM (
            SELECT oid, relowner, relacl, relrowsecurity, relforcerowsecurity
            FROM pg_catalog.pg_class WHERE oid IN (
                'storage.objects'::regclass, 'storage.buckets'::regclass,
                'auth.schema_migrations'::regclass)
        ) AS c),
        (SELECT jsonb_agg(to_jsonb(p) ORDER BY p.oid) FROM pg_catalog.pg_policy AS p
         WHERE polrelid IN ('storage.objects'::regclass, 'storage.buckets'::regclass,
                            'auth.schema_migrations'::regclass)),
        (SELECT jsonb_agg(to_jsonb(m) ORDER BY m.oid) FROM pg_catalog.pg_auth_members AS m),
        (SELECT count(*) FROM storage.buckets WHERE id = 'r465-private-probe'),
        (SELECT count(*) FROM storage.objects WHERE bucket_id = 'r465-private-probe')
    );""", login="supabase_admin")


def storage_ddl_controls(cid):
    config = scalar(cid, """setting FROM pg_catalog.pg_settings
        WHERE name = 'supautils.policy_grants' AND source = 'configuration file'""")
    try:
        grants = json.loads(config)
    except ValueError:
        raise SystemExit("BLOCK Storage delegation configuration") from None
    canonical = json.dumps(grants, sort_keys=True, separators=(",", ":")).encode()
    need(hashlib.sha256(canonical).hexdigest() == "a441e15ba2259f8bd916ee4347b0080e877dbe2e72feabe61fa9937c819ac049",
         "Storage full delegation allowlist")
    need(scalar(cid, """EXISTS (
        SELECT FROM pg_catalog.pg_class
        WHERE oid = 'auth.schema_migrations'::regclass
          AND NOT pg_has_role(current_user, relowner, 'USAGE')
    )""") == "t", "unlisted relation negative control precondition")

    before = storage_security_snapshot(cid)
    for relation in ("storage.buckets", "storage.objects"):
        predicate = f"""SELECT pg_catalog.pg_get_expr(polqual, polrelid)
            FROM pg_catalog.pg_policy
            WHERE polrelid = '{relation}'::regclass AND polname = 'r465_ddl_probe'"""
        sql = f"""
            BEGIN;
            SELECT ({predicate}) IS NULL;
            CREATE POLICY r465_ddl_probe ON {relation} FOR SELECT USING (false);
            SELECT ({predicate}) = 'false';
            ALTER POLICY r465_ddl_probe ON {relation} USING (true);
            SELECT ({predicate}) = 'true';
            DROP POLICY r465_ddl_probe ON {relation};
            SELECT ({predicate}) IS NULL;
            CREATE POLICY r465_ddl_probe ON {relation} FOR SELECT USING (false);
            SELECT ({predicate}) = 'false';
            ROLLBACK;
        """
        need(query(cid, sql).splitlines() == ["t"] * 5,
             "Storage delegated CREATE/ALTER/DROP or rollback preimage " + relation)
    abort = session(cid, "postgres", """BEGIN;
        CREATE POLICY r465_abort_probe ON storage.objects USING (false);
        SELECT 1 / 0;
    """)
    need(abort.returncode == 3 and states(abort) == [b"22012"],
         "Storage aborted policy transaction " + diagnostic(abort))
    denied = (
        "CREATE POLICY r465_ddl_probe ON auth.schema_migrations USING (false);",
        "ALTER TABLE storage.buckets ENABLE ROW LEVEL SECURITY;",
        "ALTER TABLE storage.objects ENABLE ROW LEVEL SECURITY;",
        "DROP TABLE storage.buckets;",
        "DROP TABLE storage.objects;",
    )
    for index, statement in enumerate(denied, 1):
        result = session(cid, "postgres", "BEGIN; " + statement + " ROLLBACK;")
        need(result.returncode == 3 and states(result) == [b"42501"],
             f"Storage denied DDL control {index} {diagnostic(result)}")
    need(storage_security_snapshot(cid) == before, "Storage DDL probe changed catalog")
    storage_rls_checks(cid)
    print("Storage delegation allowlist, policy DDL, denials and rollback passed", flush=True)


def storage_customer_controls(cid, *, use_fixture_policy=False):
    before = storage_security_snapshot(cid)
    fixture = """
        CREATE POLICY r465_customer_probe ON storage.objects FOR SELECT TO authenticated
        USING (auth.uid()::text = (storage.foldername(name))[1]);
    """ if use_fixture_policy else ""
    sql = """
        BEGIN;
        INSERT INTO storage.buckets (id, name) VALUES ('r465-private-probe', 'r465-private-probe');
        INSERT INTO storage.objects (bucket_id, name, owner) VALUES
          ('r465-private-probe', '00000000-0000-4000-8000-000000000001/a', '00000000-0000-4000-8000-000000000001'),
          ('r465-private-probe', '00000000-0000-4000-8000-000000000002/b', '00000000-0000-4000-8000-000000000002');
    """ + fixture
    for role, subject, expected in (
        ("anon", "", ""),
        ("authenticated", "00000000-0000-4000-8000-000000000001", "a"),
        ("authenticated", "00000000-0000-4000-8000-000000000002", "b"),
    ):
        claims = json.dumps({"role": role, **({"sub": subject} if subject else {})})
        claim_check = f"auth.uid()::text = '{subject}'" if subject else "auth.uid() IS NULL"
        sql += f"""
            SET LOCAL ROLE {role};
            SET LOCAL request.jwt.claim.sub = '{subject}';
            SET LOCAL request.jwt.claims = '{claims}';
            SELECT current_user = '{role}'
                   AND NOT (SELECT rolsuper OR rolbypassrls FROM pg_catalog.pg_roles
                            WHERE rolname = current_user)
                   AND pg_catalog.row_security_active('storage.objects')
                   AND ({claim_check})
                   AND (SELECT coalesce(string_agg(split_part(name, '/', 2), ',' ORDER BY name), '')
                        FROM storage.objects WHERE bucket_id = 'r465-private-probe') = '{expected}';
            RESET ROLE;
        """
    need(query(cid, sql + "ROLLBACK;", login="supabase_admin").splitlines() == ["t"] * 3,
         "Storage anonymous or cross-user isolation")
    need(storage_security_snapshot(cid) == before, "Storage customer probe changed catalog or fixtures")
    print("Storage anonymous denial, distinct own-row access and rollback passed", flush=True)


def storage_policy_checks(cid, consolidated):
    storage_rls_checks(cid)
    policies = {
        "Users access own uploads": """FOR ALL USING (
            bucket_id = 'public-uploads' OR auth.uid()::text = (storage.foldername(name))[1])""",
    }
    if consolidated:
        policies.update({
            "Public Read Access": """FOR SELECT USING (
                bucket_id IN ('product_images', 'avatars', 'public_assets'))""",
            "Authenticated users can upload": """FOR INSERT TO authenticated WITH CHECK (
                bucket_id IN ('farmer_scans', 'product_images', 'media', 'avatars') AND auth.uid() = owner)""",
            "Users can update own files": "FOR UPDATE TO authenticated USING (auth.uid() = owner)",
            "Users can delete own files": "FOR DELETE TO authenticated USING (auth.uid() = owner)",
        })
    reference = "\n".join(
        f'CREATE POLICY "{name}" ON pg_temp.r465_policy_reference {definition};'
        for name, definition in policies.items()
    )
    # Deparse both bound predicate trees with PostgreSQL under the same search path.
    catalog = query(cid, """BEGIN;
        SET LOCAL search_path = pg_catalog, public;
        CREATE TEMP TABLE r465_policy_reference (LIKE storage.objects) ON COMMIT DROP;
        """ + reference + """
        WITH definitions AS (
            SELECT polname, polrelid = 'pg_temp.r465_policy_reference'::regclass AS is_reference,
                   json_build_array(polcmd, polroles, polpermissive,
                       pg_get_expr(polqual, polrelid), pg_get_expr(polwithcheck, polrelid)) AS definition
            FROM pg_policy
            WHERE polrelid IN ('storage.objects'::regclass, 'pg_temp.r465_policy_reference'::regclass)
        )
        SELECT json_build_array(
            (SELECT json_agg(json_build_array(polname, definition)) FROM definitions WHERE NOT is_reference),
            (SELECT json_agg(json_build_array(polname, definition)) FROM definitions WHERE is_reference));
        ROLLBACK;""")
    try:
        parsed = json.loads(catalog)
    except ValueError:
        raise SystemExit("BLOCK Storage policy catalog JSON") from None
    need(isinstance(parsed, list) and len(parsed) == 2, "Storage policy catalog shape")
    recorded_rows, expected_rows = parsed
    need(scalar(cid, """NOT EXISTS (
        SELECT FROM pg_catalog.pg_policy WHERE polrelid = 'storage.buckets'::regclass
    )""") == "t", "Storage buckets exact empty policy set")
    catalogs = []
    for source, rows in (("recorded", recorded_rows), ("reference", expected_rows)):
        rows = [] if rows is None else rows
        need(isinstance(rows, list) and all(
            isinstance(row, list) and len(row) == 2 and isinstance(row[0], str)
            and isinstance(row[1], list) and len(row[1]) == 5 for row in rows
        ), f"Storage {source} policy catalog shape")
        definitions = dict(rows)
        need(len(definitions) == len(rows) and definitions.keys() == policies.keys(),
             f"Storage {source} policy names")
        catalogs.append(definitions)
    recorded, expected = catalogs
    for name in policies:
        need(recorded[name] == expected[name], "Storage policy postcondition " + name)


def storage_delegation_readback(cid):
    sql = (HERE / "storage-delegation-readback.sql").read_bytes()
    need(hashlib.sha256(sql).hexdigest() ==
         "bf5ad25bc9b45e29af97bda4663d6081a6545da0c51647bf47b2f45fdc277b39",
         "readback query hash")
    row = query(cid, sql, login="postgres").split("|")
    allowed_sources = {
        "", "default", "configuration file", "command line", "database",
        "user", "database user", "client", "override", "session",
        "environment variable", "global",
    }
    need(len(row) == 6 and row[3] in allowed_sources
         and row[0] == "t" and all(row[i] in {"t", "f"} for i in (1, 2))
         and all(row[i] in {"t", "f", ""} for i in (4, 5)), "readback response")
    keys = (
        "replay_identity", "configured_preload", "delegation_setting_registered",
        "delegation_setting_source", "postgres_storage_objects", "postgres_storage_buckets",
    )
    flags = {"t": True, "f": False, "": None}
    result = {key: (value or None) if index == 3 else flags[value]
              for index, (key, value) in enumerate(zip(keys, row))}
    print("Storage delegation readback", json.dumps(result, sort_keys=True), flush=True)


def run_c1(cid,network, storage_diagnostic_only=False, *, baseline_only=False):
    roots=[git("rev-parse",SHA+":"+p).decode().strip() for p in ("supabase/migrations","apps/os-gateway/supabase/migrations")]
    need(roots==[TREE,TREE],"mirror trees")
    rows=[]
    for line in git("ls-tree",TREE).decode("ascii").splitlines():
        m=re.fullmatch(r"100644 blob ([0-9a-f]{40})\t(\d{14}_[\w-]+\.sql)",line,re.ASCII)
        need(m is not None,"tree entry")
        rows.append(m.groups())
    need(len(rows)==87 and hashlib.sha256("".join(f"{b}  {n}\n" for b,n in rows).encode()).hexdigest()==MANIFEST,"manifest")
    subset=[row for row in rows if "20261014000000"<=row[1][:14]<="20261103000001"]
    need(len(subset)==23,"subset")
    check_catalog(cid,True)
    network()
    initial=ledger(cid)
    native_platform(cid)
    need(ledger(cid)==initial,"platform bootstrap changed app migration ledger")
    if storage_diagnostic_only:
        print("Storage diagnostic complete. Application migration replay NOT RUN.", flush=True)
        return
    storage_ddl_controls(cid)
    storage_customer_controls(cid, use_fixture_policy=True)
    affected_versions = {"20260814000005", "20260818100003"}
    stages = [("R1", rows)]
    if not baseline_only:
        stages.append(("R2", subset))
    for stage,selection in stages:
        network()
        for i,(blob,name) in enumerate(selection,1):
            print(stage,i,"START",blob,name,flush=True)
            if name[:14] in affected_versions:
                storage_rls_checks(cid)
            p=session(cid,"postgres",git("cat-file","blob",blob))
            print(stage,i,"END",name,"rc",p.returncode,"SQLSTATE",states(p),flush=True)
            need(p.returncode==0 and not states(p),"first migration failure; downstream unrun " + diagnostic(p))
            if name.startswith("20260814000005_"):
                storage_policy_checks(cid, False)
                storage_customer_controls(cid)
                need(scalar(cid, """EXISTS (SELECT FROM pg_policy WHERE polrelid='public.orders'::regclass
                  AND polname='Farmer reads orders' AND polcmd='r'
                  AND strpos(pg_get_expr(polqual,polrelid),'auth.jwt()')>0)""") == "t", "ReBAC order policy")
            elif name.startswith("20260818100003_"):
                storage_policy_checks(cid, True)
                storage_customer_controls(cid)
            elif name.startswith("20260817000000_"):
                need(scalar(cid, """NOT EXISTS (SELECT FROM pg_proc WHERE pronamespace='public'::regnamespace
                  AND prokind='f' AND NOT coalesce(proconfig @> ARRAY['search_path=public, pg_temp'],false))""") == "t",
                  "guarded public function path sweep")
            elif name.startswith("20260825000008_"):
                need(scalar(cid, """EXISTS (SELECT FROM pg_constraint WHERE conrelid='public.farmers'::regclass
                  AND conname='chk_farmer_min_age_18' AND contype='c' AND convalidated)""") == "t", "age constraint")
        storage_policy_checks(cid, True)
        need(scalar(cid, """count(*) FROM pg_index WHERE indexrelid IN
          (to_regclass('public.idx_vault_embedding_hnsw'),to_regclass('public.idx_payouts_status_created'))
          AND indisready AND indisvalid""") == "2", "concurrent index readiness")
        check_catalog(cid,False)
        after=ledger(cid)
        need(after==initial,"ledger drift")
        print(stage,"ledger",after,"out-of-band applied",len(selection),flush=True)

if __name__=="__main__":
    need(len(sys.argv)==2 and sys.argv[1] in ("inert","c1","c1-storage-diagnostic","c1-storage-readback"),"phase")
    def interrupt(signum, frame):
        raise SystemExit("interrupted "+str(signum))
    signal.signal(signal.SIGTERM,interrupt)
    signal.signal(signal.SIGINT,interrupt)
    preflight()
    acquire()
    start_and_test("inert")
    if sys.argv[1] != "inert":
        start_and_test("c1", storage_diagnostic_only=sys.argv[1] == "c1-storage-diagnostic",
                       readback_only=sys.argv[1] == "c1-storage-readback")
