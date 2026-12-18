"""Acquire only hash-pinned bytes after the exact owner comment is verified."""
import base64
from concurrent.futures import ThreadPoolExecutor
import hashlib
import json
import os
from pathlib import Path
import re
import subprocess
import sys
from urllib.error import HTTPError, URLError
from urllib.parse import urlsplit
from urllib.request import HTTPRedirectHandler, Request, build_opener


ALLOWED_STAGES = frozenset({
    "init",
    "verify_go_url",
    "verify_go_comment",
    "verify_go_runs",
    "node_fetch",
    "node_sha256",
    "node_extract",
    "node_version",
    "npm_manifest",
    "npm_fetch",
    "npm_cache_add",
    "npm_cache_verify",
})

ALLOWED_TYPES = frozenset({
    "HTTPError",
    "URLError",
    "CalledProcessError",
    "ValueError",
    "JSONDecodeError",
    "TimeoutError",
    "OSError",
    "RuntimeError",
})


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, request, fp, code, msg, headers, newurl):
        return None


def fetch(url, limit):
    with build_opener(NoRedirect()).open(url, timeout=30) as stream:
        result = stream.read(limit + 1)
    if len(result) > limit:
        raise ValueError("acquisition resource exceeds size bound")
    return result


def read_token_once():
    token = ""
    if sys.stdin is not None and not sys.stdin.isatty():
        token = sys.stdin.read(4096).strip()
    if not token:
        token = os.environ.pop("GH_TOKEN", "").strip()
    else:
        os.environ.pop("GH_TOKEN", None)
    return token


def github_headers(token):
    headers = {"User-Agent": "TriAiiag-R465-Phase-C", "Accept": "application/vnd.github+json"}
    if token:
        headers["Authorization"] = f"Bearer {token}"
    return headers


def stage_mark(name):
    if name not in ALLOWED_STAGES:
        raise ValueError("invalid stage")
    print(f"R465_W0_STAGE={name}", flush=True)


def format_failure(stage, exc):
    safe_stage = stage if stage in ALLOWED_STAGES else "init"
    if isinstance(exc, HTTPError):
        code_val = int(exc.code)
        code_part = f" code:{code_val}" if 100 <= code_val <= 599 else ""
        extra = ""
        remaining = exc.headers.get("X-RateLimit-Remaining") if exc.headers else None
        if remaining is not None and re.fullmatch(r"\d{1,10}", remaining.strip()):
            extra = f" ratelimit_remaining:{remaining.strip()}"
        return f"R465_W0_FAIL=stage:{safe_stage} type:HTTPError{code_part}{extra}"
    if isinstance(exc, URLError):
        return f"R465_W0_FAIL=stage:{safe_stage} type:URLError"
    if isinstance(exc, subprocess.CalledProcessError):
        rc_val = int(exc.returncode)
        rc_part = f" rc:{rc_val}" if -65535 <= rc_val <= 65535 else ""
        return f"R465_W0_FAIL=stage:{safe_stage} type:CalledProcessError{rc_part}"
    exc_name = type(exc).__name__
    safe_type = exc_name if exc_name in ALLOWED_TYPES else "UnexpectedError"
    return f"R465_W0_FAIL=stage:{safe_stage} type:{safe_type}"


def digest(integrity):
    algorithm, encoded = integrity.split("-", 1)
    raw = base64.b64decode(encoded, validate=True)
    if algorithm != "sha512" or len(raw) != 64:
        raise ValueError("invalid SRI")
    return raw.hex()


def native_cache(store, checksum):
    return store / "_cacache/content-v2/sha512" / checksum[:2] / checksum[2:4] / checksum[4:]


def verify_go(root, set_stage):
    set_stage("verify_go_url")
    reference = os.environ["R536_WITNESS_GO"]
    comment_id = re.fullmatch(
        r"https://github\.com/TriAiiag/vertical-apps/issues/145#issuecomment-(\d+)", reference
    )
    if not comment_id:
        raise ValueError("invalid Owner GO URL")
    base = "https://api.github.com/repos/TriAiiag/vertical-apps"
    token = read_token_once()
    try:
        headers = github_headers(token)
        set_stage("verify_go_comment")
        record = json.loads(fetch(Request(f"{base}/issues/comments/{comment_id[1]}", headers=headers), 65536))
        expected = (
            "OWNER GO R465 Phase C witness " + os.environ["R465_SOURCE_REF"] + " "
            + os.environ["R465_SOURCE_SHA"] + " "
            + hashlib.sha256((root / "SHA256SUMS").read_bytes()).hexdigest()
        )
        if (record["user"]["login"] != "SKJNR" or record["issue_url"] != f"{base}/issues/145"
                or record["html_url"] != reference or expected not in record["body"].splitlines()):
            raise ValueError("Owner GO does not bind the exact witness lane, ref, SHA and manifest")

        set_stage("verify_go_runs")
        run_id = int(os.environ["R465_RUN_ID"])
        runs = json.loads(fetch(Request(
            f"{base}/actions/workflows/449316376/runs?event=workflow_dispatch"
            f"&head_sha={os.environ['R465_SOURCE_SHA']}&per_page=100",
            headers=headers), 4 << 20))
        if runs["total_count"] != 1 or [run["id"] for run in runs["workflow_runs"]] != [run_id]:
            raise ValueError("exact witness dispatch missing or prior dispatch already recorded")
    finally:
        token = ""
        os.environ.pop("GH_TOKEN", None)


def acquire(job, root):
    stage = ["init"]

    def set_stage(name):
        stage[0] = name
        stage_mark(name)

    try:
        verify_go(root, set_stage)
        runtime = job / "runtime"
        clean_env = {k: v for k, v in os.environ.items() if k != "GH_TOKEN"} | {
            "PATH": f"{runtime}/bin:/usr/bin:/bin"
        }

        tarballs = job / "tarballs"
        tarballs.mkdir()

        set_stage("node_fetch")
        toolchain = fetch("https://nodejs.org/dist/v24.22.3/node-v24.22.3-linux-x64.tar.xz", 64 << 20)

        set_stage("node_sha256")
        if hashlib.sha256(toolchain).hexdigest() != "4f2b175a6d53a5c617a80dba2676238a0688cef28c6da4eba35c7d844e66fcfb":
            raise ValueError("Node toolchain SHA256 mismatch")

        set_stage("node_extract")
        archive = job / "node.tar.xz"
        archive.write_bytes(toolchain)
        runtime.mkdir()
        subprocess.run(["/bin/tar", "-xJf", archive, "-C", runtime, "--strip-components=1",
                        "--no-same-owner", "--no-same-permissions"], check=True, env=clean_env)

        set_stage("node_version")
        node = str(runtime / "bin/node")
        npm = [node, str(runtime / "lib/node_modules/npm/bin/npm-cli.js")]
        for command, version in (([node], "v24.22.3"), (npm, "11.19.1")):
            if subprocess.check_output([*command, "--version"], env=clean_env, text=True).strip() != version:
                raise ValueError("unexpected toolchain version")

        set_stage("npm_manifest")
        entries = json.loads((root / "witness/acquisition_manifest.json").read_text())
        sources = {entry["url"]: digest(entry["integrity"]) for entry in entries}
        if len(entries) != 140 or any(sources[row["url"]] != digest(row["integrity"]) for row in entries):
            raise ValueError("unexpected witness input list")

        def download(item):
            url, expected = item
            address = urlsplit(url)
            if (address.scheme != "https" or address.netloc != "registry.npmjs.org"
                    or not address.path.endswith(".tgz") or address.query or address.fragment):
                raise ValueError("registry provenance refused")
            data = fetch(url, 32 << 20)
            if hashlib.sha512(data).hexdigest() != expected:
                raise ValueError("registry bytes do not match SRI")
            local = tarballs / f"{hashlib.sha256(url.encode()).hexdigest()}.tgz"
            local.write_bytes(data)
            return local

        set_stage("npm_fetch")
        with ThreadPoolExecutor(max_workers=8) as workers:
            files = list(workers.map(download, sorted(sources.items())))

        set_stage("npm_cache_add")
        store = job / "store"
        user_rc = job / "user.npmrc"
        global_rc = job / "global.npmrc"
        user_rc.write_text("", encoding="utf-8")
        global_rc.write_text("", encoding="utf-8")
        subprocess.run([*npm, "cache", "add", *files, "--offline", "--ignore-scripts", "--cache", store,
                        f"--userconfig={user_rc}", f"--globalconfig={global_rc}", "--no-audit", "--no-fund"],
                       check=True, env=clean_env)

        set_stage("npm_cache_verify")
        for checksum in sources.values():
            with native_cache(store, checksum).open("rb") as stream:
                if hashlib.file_digest(stream, "sha512").hexdigest() != checksum:
                    raise ValueError("native cacache content verification failed")

        print("R465_W0=PASS entries=140")
    except Exception as exc:
        print(format_failure(stage[0], exc), flush=True)
        sys.exit(1)


if __name__ == "__main__":
    acquire(Path(sys.argv[1]), Path(sys.argv[2]))
