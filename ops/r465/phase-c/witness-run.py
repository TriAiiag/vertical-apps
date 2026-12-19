"""Native npm witness and bounded offline negative controls."""
import hashlib
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import sys

sys.path.insert(0, str(Path(__file__).resolve().parent))

from acquire import digest, native_cache

ALLOWED_STAGES = frozenset({
    "init",
    "context",
    "net_ns",
    "inputs",
    "focus_archive",
    "baseline_ci",
    "baseline_check",
    "inventory",
    "r1a",
    "r2",
    "r3",
    "r4",
    "r5",
    "r6",
    "r1b",
    "immutable_check",
})

ALLOWED_TYPES = frozenset({
    "Refusal",
    "CalledProcessError",
    "ValueError",
    "JSONDecodeError",
    "TimeoutError",
    "OSError",
    "RuntimeError",
})


ALLOWED_NPM_CODES = frozenset({
    "ENOTCACHED",
    "EUSAGE",
    "EINTEGRITY",
    "EACCES",
    "ENOENT",
    "EPERM",
    "EISDIR",
    "ENOTDIR",
    "ENOSPC",
    "ETIMEDOUT",
    "EBADPLATFORM",
    "ERESOLVE",
    "EOVERRIDE",
})


def stage_mark(name):
    if name not in ALLOWED_STAGES:
        raise ValueError("invalid stage")
    print(f"R465_W1_STAGE={name}", flush=True)


def format_failure(stage, exc):
    safe_stage = stage if stage in ALLOWED_STAGES else "init"
    if isinstance(exc, subprocess.CalledProcessError):
        rc_val = int(exc.returncode)
        rc_part = f" rc:{rc_val}" if -65535 <= rc_val <= 65535 else ""
        npm_code = getattr(exc, "r465_npm_code", "")
        code_part = f" code:{npm_code}" if npm_code in ALLOWED_NPM_CODES else ""
        return f"R465_W1_FAIL=stage:{safe_stage} type:CalledProcessError{rc_part}{code_part}"
    exc_name = type(exc).__name__
    safe_type = exc_name if exc_name in ALLOWED_TYPES else "UnexpectedError"
    return f"R465_W1_FAIL=stage:{safe_stage} type:{safe_type}"
from derive_witness import eligible, reachable_eligible

UPSTASH = {"@upstash/core-analytics": "0.0.10", "@upstash/ratelimit": "2.0.8"}
ENV = {"PATH", "LANG", "HOME", "TMPDIR", "TMP", "TEMP", "R536_WITNESS_GO",
       "R465_LANE", "R465_SOURCE_SHA", "R465_SOURCE_REF", "R465_RUN_ID", "PWD", "SHLVL"}
SEMVER = "node_modules/sharp/node_modules/semver"
ATOMIC = "node_modules/@jest/transform/node_modules/write-file-atomic"


class Refusal(Exception):
    pass


def require(condition, reason):
    if not condition:
        raise Refusal(reason)


def file_hash(path):
    with path.open("rb") as data:
        return hashlib.file_digest(data, "sha256").hexdigest()


def context(stage, store):
    require(Path.cwd() == stage and not set(os.environ) - ENV, "closed environment/cwd")
    require(not store.is_relative_to(stage) and not (stage / "_cacache").exists(), "cache placement")


def expected_version(name, pinned, actual):
    return actual == pinned or (name in UPSTASH and pinned == UPSTASH[name] and actual == f"v{pinned}")


def package_dirs(stage):
    def scan(modules):
        for entry in sorted(modules.iterdir()):
            if entry.name == ".bin":
                require(entry.is_dir() and not entry.is_symlink(), "invalid bin directory")
                continue
            if entry.name == ".package-lock.json":
                require(entry.is_file() and not entry.is_symlink(), "invalid npm hidden lock")
                continue
            if entry.name.startswith("@"):
                require(entry.is_dir() and not entry.is_symlink(), "invalid scope")
                for member in sorted(entry.iterdir()):
                    yield from instance(member)
            else:
                yield from instance(entry)

    def instance(entry):
        require(not entry.name.startswith(".") and entry.is_dir() and not entry.is_symlink(),
                "unexpected node_modules member")
        yield entry.relative_to(stage).as_posix()
        nested = entry / "node_modules"
        if nested.exists():
            require(nested.is_dir() and not nested.is_symlink(), "invalid nested node_modules")
            yield from scan(nested)

    return set(scan(stage / "node_modules"))


def containment(stage):
    for path in (stage / "node_modules").rglob("*"):
        if path.is_symlink():
            require(path.resolve(strict=True).is_relative_to(stage), "escaping link")


def check(stage, store, packages, focus, root_deps=None):
    context(stage, store)
    containment(stage)
    if root_deps is None:
        expected = {path for path, entry in packages.items() if eligible(entry)}
    else:
        expected = reachable_eligible(packages, root_deps)
    require(package_dirs(stage) == expected, "installed set")
    for path in sorted(expected):
        package = json.loads((stage / path / "package.json").read_text())
        name = path.rsplit("node_modules/", 1)[-1]
        require(package["name"] == name and expected_version(name, packages[path]["version"], package["version"]),
                "locked package identity")
    require(file_hash(stage / SEMVER / "index.js") == focus, "focused archive byte")
    return len(expected)


def inventory(stage):
    records = []
    for path in sorted((stage / "node_modules").rglob("*")):
        relative = path.relative_to(stage).as_posix()
        if path.is_symlink():
            records.append((relative, "link", os.readlink(path)))
        elif path.is_file():
            records.append((relative, "file", file_hash(path)))
    return len(records), hashlib.sha256(json.dumps(records, separators=(",", ":")).encode()).hexdigest()


def reject(operation, reason, label):
    try:
        operation()
    except Refusal as exc:
        require(str(exc) == reason, f"wrong refusal for {label}")
    else:
        raise Refusal(f"unexpected acceptance for {label}")
    print(f"R465_{label}=PASS")


def run(job, root, set_stage=None):
    if set_stage is None:
        set_stage = lambda _name: None
    stage = job / "stage"
    store = job / "store"
    set_stage("context")
    context(stage, store)
    # Independent of external DNS/IP availability, require no non-loopback interface.
    set_stage("net_ns")
    interface_output = subprocess.check_output(["/usr/sbin/ip", "-o", "link", "show"], text=True)
    require(len(interface_output.splitlines()) == 1 and ": lo:" in interface_output, "network namespace")
    require(subprocess.check_output(["/usr/sbin/ip", "-4", "route", "show"], text=True).strip()
            == "prohibit default", "IPv4 route guard")
    require("prohibit default" in subprocess.check_output(["/usr/sbin/ip", "-6", "route", "show"], text=True),
            "IPv6 route guard")
    node = job / "runtime/bin/node"
    npm = job / "runtime/lib/node_modules/npm/bin/npm-cli.js"
    npm_env = os.environ | {"PATH": f"{node.parent}:/usr/bin:/bin"}
    user_rc = job / "user.npmrc"
    global_rc = job / "global.npmrc"
    user_rc.touch()
    global_rc.touch()
    npm_ci = [node, npm, "ci", "--offline", "--ignore-scripts", "--legacy-peer-deps",
              f"--userconfig={user_rc}", f"--globalconfig={global_rc}", "--cache", store, "--no-audit", "--no-fund"]
    fixtures = root / "witness"
    root_deps = json.loads((fixtures / "package.json").read_text())["dependencies"]
    packages = json.loads((fixtures / "package-lock.json").read_text())["packages"]
    del packages[""]

    def inputs(target):
        target.mkdir(exist_ok=True)
        for name in ("package.json", "package-lock.json"):
            shutil.copyfile(fixtures / name, target / name)

    def install(target):
        return subprocess.run(npm_ci, cwd=target, env=npm_env, stdout=subprocess.PIPE,
                              stderr=subprocess.STDOUT, timeout=90, check=False)

    set_stage("inputs")
    inputs(stage)
    semver_digest = digest(packages[SEMVER]["integrity"])
    archive = native_cache(store, semver_digest)
    set_stage("focus_archive")
    with archive.open("rb") as data:
        require(hashlib.file_digest(data, "sha512").hexdigest() == semver_digest, "focused archive provenance")
    focus = hashlib.sha256(subprocess.check_output(["/bin/tar", "-xzOf", archive, "package/index.js"])).hexdigest()
    set_stage("baseline_ci")
    baseline_res = install(stage)
    if baseline_res.returncode != 0:
        code_match = re.search(
            rb"^npm (?:ERR!|error) code ([A-Z0-9_]{2,32})\r?$",
            baseline_res.stdout or b"",
            re.MULTILINE,
        )
        raw_code = code_match.group(1).decode("ascii") if code_match else ""
        exc = subprocess.CalledProcessError(baseline_res.returncode, "npm_ci")
        if raw_code in ALLOWED_NPM_CODES:
            exc.r465_npm_code = raw_code
        raise exc
    set_stage("baseline_check")
    require(check(stage, store, packages, focus, root_deps) == 137, "eligible package count")
    originals = {name: file_hash(stage / name) for name in ("package.json", "package-lock.json")}
    print("R465_W1=PASS installed=137 excluded=25")
    set_stage("inventory")
    count, receipt = inventory(stage)
    print(f"R465_W2=PASS files={count} sha256={receipt}")

    def clean_control(label):
        target = job / label
        shutil.copytree(stage, target, symlinks=True)
        os.chdir(target)
        return target

    set_stage("r1a")
    target = clean_control("R1a")
    with (target / SEMVER / "index.js").open("ab") as file:
        file.write(b"\n// witness tamper\n")
    reject(lambda: check(target, store, packages, focus, root_deps), "focused archive byte", "R1a")
    set_stage("r2")
    target = clean_control("R2")
    shutil.rmtree(target / ATOMIC)
    reject(lambda: check(target, store, packages, focus, root_deps), "installed set", "R2")
    set_stage("r3")
    target = clean_control("R3")
    (target / "node_modules/.bin/r465-escape").symlink_to("/etc/hosts")
    reject(lambda: check(target, store, packages, focus, root_deps), "escaping link", "R3")
    set_stage("r4")
    target = clean_control("R4")
    extra = target / "node_modules/r465-unexpected"
    extra.mkdir()
    reject(lambda: check(target, store, packages, focus, root_deps), "installed set", "R4_EXTRA")
    extra.rmdir()
    (target / "node_modules/.unexpected").touch()
    reject(lambda: check(target, store, packages, focus, root_deps), "unexpected node_modules member", "R4")
    set_stage("r5")
    reject(lambda: context(stage, store), "closed environment/cwd", "R5_CWD")
    os.chdir(stage)
    os.environ["PHASEC_AMBIENT_CANARY"] = "synthetic"
    try:
        reject(lambda: context(stage, store), "closed environment/cwd", "R5_ENV")
    finally:
        del os.environ["PHASEC_AMBIENT_CANARY"]

    set_stage("r6")
    target = job / "R6"
    inputs(target)
    local = target / "unlocked"
    local.mkdir()
    (local / "package.json").write_text('{"name":"r465-unlocked","version":"1.0.0"}\n')
    project = json.loads((target / "package.json").read_text())
    project["dependencies"]["r465-unlocked"] = "file:./unlocked"
    (target / "package.json").write_text(json.dumps(project))
    result = install(target)
    require(result.returncode == 1 and b"EUSAGE" in result.stdout and b"r465-unlocked" in result.stdout,
            "native lock desync refusal")
    print("R465_R6=PASS")

    # Run cache corruption last. npm may remove the damaged entry on its failed retry.
    set_stage("r1b")
    target = job / "R1b"
    inputs(target)
    with archive.open("r+b") as data:
        # The appended byte changes SRI without preventing archive decompression.
        data.seek(0, os.SEEK_END)
        data.write(b"\x00")
    cacache = job / "runtime/lib/node_modules/npm/node_modules/cacache"
    native = subprocess.check_output([node, "-e", """
      require(process.argv[1]).get.byDigest(process.argv[2], process.argv[3])
        .then(() => process.exitCode = 1, e => {
          if (e.code !== 'EINTEGRITY') process.exitCode = 1
          else console.log(e.code)
        })
    """, cacache, store / "_cacache", packages[SEMVER]["integrity"]], text=True)
    require(native.strip() == "EINTEGRITY", "native content-integrity refusal")
    result = install(target)
    require(result.returncode == 1 and any(code in result.stdout for code in (b"EINTEGRITY", b"ENOTCACHED")),
            "corrupted store refusal")
    print("R465_R1b=PASS")
    set_stage("immutable_check")
    require(all(file_hash(stage / name) == checksum for name, checksum in originals.items()),
            "immutable witness inputs")


def main(job, root):
    stage = ["init"]

    def set_stage(name):
        stage[0] = name
        stage_mark(name)

    try:
        run(job, root, set_stage)
    except Exception as exc:
        print(format_failure(stage[0], exc), flush=True)
        sys.exit(1)


if __name__ == "__main__":
    # -I keeps Python's ambient import environment disabled. Admit only this reviewed directory.
    main(Path(sys.argv[1]), Path(sys.argv[2]))
