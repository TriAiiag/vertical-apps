"""Pinned native GoTrue migrations and Auth fixture checks for disposable Phase B."""

import hashlib
import json
import os
import re
import secrets

IMAGE = "docker.io/supabase/gotrue:v2.199.0@sha256:85c8323c05854ba911a8b2968c513e7e1b4cf7ebf75a30124ae923e7127cf01f"
AMD64 = "sha256:142266ae24accd46cc211d17dae89efa763c0e954f10cb43ca5a31f3c91d30cc"
PINNED_IMAGE = IMAGE.split("@", 1)[0] + "@" + AMD64
CONFIG = "sha256:e71d986b432eb396980d0f27e50a289e7bf3ff1a447e372f97b3e47d1ca2b3d8"
SOURCE = "0725a1d90cd9fbbb2a26f3baf18afd400a436f66"
OLD_LEDGER = "2043a3194ecd88f094456e5b4ce6ccefe53d4a2ebe9fef3e64b955a58e45ed45"
FULL_LEDGER = "044dde496192cecf2601b9b5d5a21ce05bf941a10b2c41123751b71daebcf469"
AUTH_TABLES = ("SELECT string_agg(version, E'\\n' ORDER BY version COLLATE \"C\") "
               "FROM auth.schema_migrations;")
# Catalog response contains only missing contract labels and is kept private.
CATALOG = """
WITH required(name, type, default_kind) AS (
    VALUES ('id', 'uuid', 'ignore'),
           ('email', 'character varying', 'ignore'),
           ('created_at', 'timestamp with time zone', 'ignore'),
           ('raw_user_meta_data', 'jsonb', 'ignore'),
           ('raw_app_meta_data', 'jsonb', 'ignore'),
           ('phone', 'text', 'null'),
           ('phone_confirmed_at', 'timestamp with time zone', 'null'),
           ('phone_change', 'text', 'empty'),
           ('phone_change_token', 'character varying', 'empty'),
           ('phone_change_sent_at', 'timestamp with time zone', 'null')
)
SELECT r.name FROM required r
WHERE NOT EXISTS (
    SELECT FROM pg_attribute a LEFT JOIN pg_attrdef d
      ON d.adrelid = a.attrelid AND d.adnum = a.attnum
    WHERE a.attrelid = 'auth.users'::regclass AND a.attname = r.name
      AND a.attnum > 0 AND NOT a.attisdropped AND a.atttypid = r.type::regtype
      AND (r.default_kind = 'ignore' OR NOT a.attnotnull AND (
          r.default_kind = 'null' AND
            (d.oid IS NULL OR pg_get_expr(d.adbin,d.adrelid) LIKE 'NULL::%')
          OR r.default_kind = 'empty' AND
            replace(replace(pg_get_expr(d.adbin,d.adrelid),'(',''),')','')
            IN (quote_literal('') || '::text',
                quote_literal('') || '::character varying',
                quote_literal('') || '::character varying::text')
      ))
);
"""
NATIVE_ROLE_CONTRACT = """
EXISTS (SELECT FROM pg_roles WHERE rolname='supabase_auth_admin' AND rolcanlogin AND NOT rolsuper)
AND NOT pg_has_role('postgres', 'supabase_auth_admin', 'MEMBER')
AND has_schema_privilege('supabase_auth_admin', 'auth', 'CREATE')
AND (SELECT count(*)=2 FROM pg_class
     WHERE oid IN ('auth.users'::regclass, 'auth.schema_migrations'::regclass)
       AND relowner='supabase_auth_admin'::regrole)
"""
MIGRATED_ROLE_CONTRACT = NATIVE_ROLE_CONTRACT + """
AND (SELECT count(*)=2 FROM pg_class
     WHERE oid IN ('auth.users'::regclass, 'auth.schema_migrations'::regclass)
       AND relrowsecurity AND NOT relforcerowsecurity)
AND (SELECT rolbypassrls FROM pg_roles WHERE rolname='postgres')
AND has_table_privilege('postgres','auth.users','INSERT')
AND has_table_privilege('postgres','auth.users','DELETE')
AND has_table_privilege('postgres','auth.users','REFERENCES')
AND (SELECT count(*)=3 FROM pg_proc
     WHERE oid IN ('auth.uid()'::regprocedure,'auth.role()'::regprocedure,'auth.jwt()'::regprocedure)
       AND proowner='supabase_auth_admin'::regrole AND NOT prosecdef AND provolatile='s'
       AND has_function_privilege('anon', oid, 'EXECUTE')
       AND has_function_privilege('authenticated', oid, 'EXECUTE')
       AND has_function_privilege('service_role', oid, 'EXECUTE'))
AND (SELECT count(*)=2 FROM pg_constraint c
     JOIN pg_attribute a ON a.attrelid=c.conrelid AND c.conkey=ARRAY[a.attnum]
     WHERE c.conrelid='auth.users'::regclass AND c.convalidated
       AND ((a.attname='id' AND c.contype='p') OR (a.attname='phone' AND c.contype='u')))
"""

STORAGE_BOUNDARY = """
SELECT jsonb_build_array(
    current_setting('supautils.policy_grants'),
    (SELECT jsonb_agg(to_jsonb(m) ORDER BY m.oid) FROM pg_auth_members m),
    (SELECT jsonb_agg(to_jsonb(c) ORDER BY c.oid) FROM
        (SELECT oid, relowner, relacl, relrowsecurity, relforcerowsecurity
         FROM pg_class WHERE oid IN
           (to_regclass('storage.objects'),to_regclass('storage.buckets'))) c),
    (SELECT jsonb_agg(to_jsonb(p) ORDER BY p.oid) FROM pg_policy p
     WHERE polrelid IN (to_regclass('storage.objects'),to_regclass('storage.buckets')))
);
"""
TRIGGERS = """
(SELECT count(*)=2 FROM pg_trigger
 WHERE NOT tgisinternal AND tgenabled IN ('O','A') AND
   ((tgrelid='auth.users'::regclass AND tgname='on_auth_user_created'
     AND tgfoid='public.handle_new_user()'::regprocedure AND tgtype=5)
    OR (tgrelid='public.profiles'::regclass AND tgname='guard_profile_insert_role'
        AND tgfoid='public.guard_profile_insert_role()'::regprocedure AND tgtype=7)))
"""
COUNTS = """SELECT (SELECT count(*) FROM auth.users), (SELECT count(*) FROM public.profiles),
                   (SELECT count(*) FROM public.customers), (SELECT count(*) FROM public.farmers);"""


def acquire(pg):
    pg.docker("pull", "--platform", "linux/amd64", PINNED_IMAGE, timeout=180,
              step="fetch pinned GoTrue image")
    image = json.loads(pg.docker("image", "inspect", PINNED_IMAGE, step="GoTrue image inspection"))[0]
    pg.need(image["Id"] == CONFIG and image["Os"] == "linux"
            and image["Architecture"] == "amd64" and not image["Config"].get("Volumes")
            and image["Config"]["Cmd"] == ["auth"] and not image["Config"].get("Entrypoint"),
            "GoTrue image identity")


def ledger_is(pg, cid, expected):
    receipt = pg.query(cid, AUTH_TABLES)
    return hashlib.sha256(receipt.encode()).hexdigest() == expected


def migrate(pg, cid, network):
    network()
    pg.need(pg.scalar(cid, NATIVE_ROLE_CONTRACT) == "t" and ledger_is(pg, cid, OLD_LEDGER),
            "native Auth ownership and seed ledger")
    red = pg.session(cid, "postgres", "SELECT phone FROM auth.users LIMIT 0;")
    pg.need(red.returncode == 3 and pg.states(red) == [b"42703"], "native Auth missing-phone red")
    print("PASS: native Auth missing-phone red SQLSTATE=42703", flush=True)
    storage = pg.query(cid, STORAGE_BOUNDARY)
    app_ledger = pg.ledger(cid)
    password = secrets.token_hex(32)
    result = pg.session(cid, "supabase_admin", f"ALTER ROLE supabase_auth_admin PASSWORD '{password}';")
    pg.need(result.returncode == 0 and not pg.states(result), "disposable Auth login setup")

    suffix = secrets.token_hex(16)
    name = "r465-phase-b-auth-" + suffix
    label = "r465.phase-b-auth=" + suffix
    settings = {
        "GOTRUE_DB_DRIVER": "postgres",
        "GOTRUE_DB_DATABASE_URL": f"postgres://supabase_auth_admin:{password}@127.0.0.1:5432/postgres?sslmode=disable",
        "DB_NAMESPACE": "auth",
        "API_EXTERNAL_URL": "http://127.0.0.1:9999",
        "GOTRUE_SITE_URL": "http://127.0.0.1:9999",
        "GOTRUE_JWT_SECRET": secrets.token_hex(32),
    }
    try:
        args = ["create", "--name", name, "--label", label, "--platform", "linux/amd64",
                "--pull=never", "--network", "container:" + cid, "--read-only", "--user", "1000:1000",
                "--cap-drop", "ALL", "--security-opt", "no-new-privileges:true",
                "--memory=256m", "--cpus=1", "--no-healthcheck"]
        for key in settings:
            args.extend(("-e", key))
        auth = pg.docker(*args, PINNED_IMAGE, "/usr/local/bin/auth", "migrate",
                         env=os.environ | settings, step="create GoTrue migrator").decode().strip()
        pg.need(re.fullmatch(r"[a-f0-9]{64}", auth), "GoTrue container ID")
        obj = json.loads(pg.docker("inspect", auth, step="GoTrue isolation inspection"))[0]
        config = obj["HostConfig"]
        pg.need(obj["Image"] == CONFIG and obj["State"]["Status"] == "created" and not obj["Mounts"]
                and obj["Config"]["User"] == "1000:1000"
                and obj["Path"] == "/usr/local/bin/auth" and obj["Args"] == ["migrate"]
                and config["NetworkMode"] == "container:" + cid and config["ReadonlyRootfs"]
                and config["CapDrop"] == ["ALL"] and not config["Privileged"]
                and "no-new-privileges:true" in config["SecurityOpt"]
                and config["Memory"] == 256 * 1024**2 and config["NanoCpus"] == 10**9
                and not config["PortBindings"] and not config["PublishAllPorts"],
                "GoTrue one-shot isolation")
        network()
        # pg.docker holds all child output privately, including on error.
        pg.docker("start", "-a", auth, timeout=90, step="native GoTrue migration")
        state = json.loads(pg.docker("inspect", auth, step="GoTrue exit inspection"))[0]["State"]
        pg.need(state["Status"] == "exited" and state["ExitCode"] == 0 and not state["OOMKilled"],
                "GoTrue successful one-shot exit")
    finally:
        found = pg.docker("ps", "-aq", "--filter", "label=" + label).decode().splitlines()
        for identity in found:
            obj = json.loads(pg.docker("inspect", identity, step="GoTrue cleanup identity"))[0]
            pg.need(obj["Name"] == "/" + name and obj["Image"] == CONFIG
                    and obj["Config"]["Labels"].get("r465.phase-b-auth") == suffix,
                    "GoTrue cleanup identity")
            pg.docker("rm", "-f", identity, step="GoTrue cleanup")
        pg.need(not pg.docker("ps", "-aq", "--filter", "label=" + label).strip(),
                "GoTrue cleanup receipt")
    network()
    pg.need(pg.query(cid, CATALOG) == "" and pg.scalar(cid, MIGRATED_ROLE_CONTRACT) == "t"
            and ledger_is(pg, cid, FULL_LEDGER), "migrated Auth catalog, privileges and ledger")
    pg.need(pg.query(cid, STORAGE_BOUNDARY) == storage and pg.ledger(cid) == app_ledger,
            "GoTrue preserved Storage and app migration boundary")
    print("PASS: GoTrue migration, native Auth catalog and ledger, Storage boundary and cleanup", flush=True)


def rollback_probe(pg, cid, network, fixture):
    pg.need(ledger_is(pg, cid, FULL_LEDGER) and pg.scalar(cid, TRIGGERS) == "t",
            "post-replay Auth ledger and signup triggers")
    prefix = b"INSERT INTO auth.users (id, phone, raw_user_meta_data)"
    pg.need(fixture.count(prefix) == 1, "sealed fixture insert identity")
    insert = fixture[fixture.index(prefix):].split(b";", 1)[0] + b";\n"
    identity = re.search(rb"'([0-9a-f-]{36})'", insert)
    pg.need(identity is not None, "sealed fixture user identity")
    user = identity[1].decode("ascii")
    profile = f"public.profiles WHERE id='{user}'::uuid"
    auth_user = f"auth.users WHERE id='{user}'::uuid"
    absent = f"NOT EXISTS (SELECT FROM {auth_user}) AND NOT EXISTS (SELECT FROM {profile})"
    before = pg.query(cid, COUNTS)
    pg.need(pg.scalar(cid, absent) == "t", "rollback fixture user initially absent")
    probe = f"""
SELECT count(*)=1 FROM {profile}
AND role='customer' AND full_name='Buyer One' AND phone='+919000000001';
SELECT count(*)=1 FROM {auth_user}
AND phone='+919000000001' AND phone_confirmed_at IS NULL AND phone_change=''
AND phone_change_token='' AND phone_change_sent_at IS NULL;
ROLLBACK;
"""
    network()
    pg.need(pg.query(cid, b"BEGIN;\n" + insert + probe.encode()).splitlines() == ["t", "t"],
            "original fixture and actual signup trigger")
    pg.need(pg.query(cid, COUNTS) == before and pg.scalar(cid, absent) == "t",
            "Auth fixture rollback and count restoration")
    print("PASS: original WO-F14 Auth insert, actual profile trigger and rollback counts", flush=True)
