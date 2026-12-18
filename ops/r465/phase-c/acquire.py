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
from urllib.parse import urlsplit
from urllib.request import HTTPRedirectHandler, Request, build_opener


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, request, fp, code, msg, headers, newurl):
        return None


def fetch(url, limit):
    with build_opener(NoRedirect()).open(url, timeout=30) as stream:
        result = stream.read(limit + 1)
    if len(result) > limit:
        raise ValueError("acquisition resource exceeds size bound")
    return result


def digest(integrity):
    algorithm, encoded = integrity.split("-", 1)
    raw = base64.b64decode(encoded, validate=True)
    if algorithm != "sha512" or len(raw) != 64:
        raise ValueError("invalid SRI")
    return raw.hex()


def native_cache(store, checksum):
    return store / "_cacache/content-v2/sha512" / checksum[:2] / checksum[2:4] / checksum[4:]


def verify_go(root):
    reference = os.environ["R536_WITNESS_GO"]
    comment_id = re.fullmatch(
        r"https://github\.com/TriAiiag/vertical-apps/issues/145#issuecomment-(\d+)", reference
    )
    if not comment_id:
        raise ValueError("invalid Owner GO URL")
    base = "https://api.github.com/repos/TriAiiag/vertical-apps"
    record = json.loads(fetch(Request(f"{base}/issues/comments/{comment_id[1]}",
                                      headers={"User-Agent": "TriAiiag-R465-Phase-C"}), 65536))
    expected = (
        "OWNER GO R465 Phase C witness " + os.environ["R465_SOURCE_REF"] + " "
        + os.environ["R465_SOURCE_SHA"] + " "
        + hashlib.sha256((root / "SHA256SUMS").read_bytes()).hexdigest()
    )
    if (record["user"]["login"] != "SKJNR" or record["issue_url"] != f"{base}/issues/145"
            or record["html_url"] != reference or expected not in record["body"].splitlines()):
        raise ValueError("Owner GO does not bind the exact witness lane, ref, SHA and manifest")
    run_id = int(os.environ["R465_RUN_ID"])
    runs = json.loads(fetch(Request(
        f"{base}/actions/workflows/449316376/runs?event=workflow_dispatch"
        f"&head_sha={os.environ['R465_SOURCE_SHA']}&per_page=100",
        headers={"User-Agent": "TriAiiag-R465-Phase-C"}), 4 << 20))
    if runs["total_count"] != 1 or [run["id"] for run in runs["workflow_runs"]] != [run_id]:
        raise ValueError("exact witness dispatch missing or prior dispatch already recorded")


def acquire(job, root):
    verify_go(root)
    tarballs = job / "tarballs"
    tarballs.mkdir()
    toolchain = fetch("https://nodejs.org/dist/v24.22.3/node-v24.22.3-linux-x64.tar.xz", 64 << 20)
    if hashlib.sha256(toolchain).hexdigest() != "4f2b175a6d53a5c617a80dba2676238a0688cef28c6da4eba35c7d844e66fcfb":
        raise ValueError("Node toolchain SHA256 mismatch")
    archive = job / "node.tar.xz"
    archive.write_bytes(toolchain)
    runtime = job / "runtime"
    runtime.mkdir()
    subprocess.run(["/bin/tar", "-xJf", archive, "-C", runtime, "--strip-components=1",
                    "--no-same-owner", "--no-same-permissions"], check=True)
    environment = os.environ | {"PATH": f"{runtime}/bin:/usr/bin:/bin"}
    node = str(runtime / "bin/node")
    npm = [node, str(runtime / "lib/node_modules/npm/bin/npm-cli.js")]
    for command, version in (([node], "v24.22.3"), (npm, "11.19.1")):
        if subprocess.check_output([*command, "--version"], env=environment, text=True).strip() != version:
            raise ValueError("unexpected toolchain version")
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

    with ThreadPoolExecutor(max_workers=8) as workers:
        files = list(workers.map(download, sorted(sources.items())))
    store = job / "store"
    subprocess.run([*npm, "cache", "add", *files, "--offline", "--ignore-scripts", "--cache", store,
                    "--userconfig=/dev/null", "--globalconfig=/dev/null", "--no-audit", "--no-fund"],
                   check=True, env=environment)
    for checksum in sources.values():
        with native_cache(store, checksum).open("rb") as stream:
            if hashlib.file_digest(stream, "sha512").hexdigest() != checksum:
                raise ValueError("native cacache content verification failed")
    print("R465_W0=PASS entries=140")


if __name__ == "__main__":
    acquire(Path(sys.argv[1]), Path(sys.argv[2]))
