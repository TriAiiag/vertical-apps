"""Assemble the fixed witness subset from the pinned npm v3 lockfile."""
import hashlib
import json
from pathlib import Path
import sys

ROOTS = {"@jest/transform": "29.7.0", "jsonwebtoken": "9.0.3", "sharp": "0.35.5"}
OVERRIDES = {"js-yaml": "^4.3.1", "picomatch": "^4.0.4"}
SOURCE = "298d00b544b26743d8010cb6e740f881dd223d3ac49a46f87d1d08daccf9e218"


def eligible(entry):
    for key, current in (("os", "linux"), ("cpu", "x64"), ("libc", "glibc")):
        choices = entry.get(key, [])
        if f"!{current}" in choices:
            return False
        if any(not choice.startswith("!") for choice in choices) and current not in choices:
            return False
    return True


def resolve(packages, owner, dependency):
    while owner:
        path = f"{owner}/node_modules/{dependency}"
        if path in packages:
            return path
        owner = owner.rpartition("/node_modules/")[0]
    return f"node_modules/{dependency}"


def reachable_eligible(packages, root_deps):
    queue = [resolve(packages, "", name) for name in root_deps]
    seen = set()
    for path in queue:
        if path in seen or path not in packages:
            continue
        entry = packages[path]
        if not eligible(entry):
            continue
        seen.add(path)
        for dependency in entry.get("dependencies", {}) | entry.get("optionalDependencies", {}):
            queue.append(resolve(packages, path, dependency))
        for peer in entry.get("peerDependencies", {}):
            target = resolve(packages, path.rpartition("/node_modules/")[0], peer)
            if target in packages or not entry.get("peerDependenciesMeta", {}).get(peer, {}).get("optional"):
                queue.append(target)
    return seen


def main():
    raw = Path(sys.argv[1]).read_bytes()
    if hashlib.sha256(raw).hexdigest() != SOURCE:
        raise ValueError("source lockfile hash mismatch")
    output = Path(sys.argv[2])
    lock = json.loads(raw)
    packages = lock["packages"]
    root = {
        "name": "r536-witness-fixture", "version": "1.0.0", "private": True,
        "description": "Minimum native-npm witness fixture (R536 BLOCK real-layout closure)",
        "dependencies": ROOTS,
        "overrides": OVERRIDES,
    }
    queue = [resolve(packages, "", name) for name in ROOTS]
    for path, version in zip(queue, ROOTS.values(), strict=True):
        if packages[path]["version"] != version:
            raise ValueError("witness root version mismatch")
    closure = {}
    for path in queue:
        if path in closure:
            continue
        entry = dict(packages[path])
        if entry.get("link") or not entry["integrity"].startswith("sha512-"):
            raise ValueError("unsupported locked witness entry")
        entry.pop("dev", None)
        entry.pop("devOptional", None)
        closure[path] = entry
        for dependency in entry.get("dependencies", {}) | entry.get("optionalDependencies", {}):
            queue.append(resolve(packages, path, dependency))
        for peer in entry.get("peerDependencies", {}):
            target = resolve(packages, path.rpartition("/node_modules/")[0], peer)
            if target in packages or not entry.get("peerDependenciesMeta", {}).get(peer, {}).get("optional"):
                queue.append(target)
    if len(closure) != 162 or sum(map(eligible, closure.values())) != 140:
        raise ValueError("unexpected witness closure or eligible count")
    subset = {
        "name": root["name"], "version": root["version"], "lockfileVersion": 3,
        "requires": True,
        "packages": {"": {key: root[key] for key in ("name", "version", "dependencies")}, **dict(sorted(closure.items()))},
    }
    manifest = [
        {"path": path, "url": item["resolved"], "integrity": item["integrity"]}
        for path, item in sorted(closure.items()) if eligible(item)
    ]
    output.mkdir(parents=True, exist_ok=True)
    for name, data in (("package.json", root), ("package-lock.json", subset), ("acquisition_manifest.json", manifest)):
        (output / name).write_text(json.dumps(data, indent=2) + "\n", encoding="utf-8", newline="\n")


if __name__ == "__main__":
    main()
