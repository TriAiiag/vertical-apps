#!/usr/bin/env python3
"""r324.1 — content-level source search for ALL 21 recovered applied-SQL annex files.

Extends the rename-row exhaustive search (r3241_blobsearch.py) to every
recovered CLI-era ledger entry: for each annex file, strip the forensic
provenance header and compare the PURE applied SQL (after the same norm()
as r324_matrix.py) against every blob reachable from every ref.

This upgrades the r324 path-level claim ("no file of this name on any
reachable ref") to a content-level statement per entry, per Chair R324 §3/§4
(scope-of-claims discipline).

Usage: python3 scripts/r3241_annexscan.py <repo> <annex-dir> <out.json>
Read-only: local git objects only — no network, no ref mutation.
"""
import sys, json, hashlib, subprocess, os

def norm(s):
    return '\n'.join(ln.rstrip() for ln in s.replace('\r\n', '\n').split('\n') if ln.strip())

HEADER_PREFIXES = ('-- RECOVERED:', '-- created_by:', '-- provenance:')

def main():
    repo, annex_dir, out_path = sys.argv[1], sys.argv[2], sys.argv[3]

    ids = subprocess.run(['git', '-C', repo, 'rev-list', '--objects', '--all'],
                         capture_output=True, text=True).stdout.splitlines()
    path_of = {}
    for line in ids:
        parts = line.split(' ', 1)
        path_of.setdefault(parts[0], parts[1] if len(parts) > 1 else '')
    check = subprocess.run(['git', '-C', repo, 'cat-file', '--batch-check'],
                           input='\n'.join(path_of.keys()), capture_output=True, text=True)
    blob_ids = [l.split()[0] for l in check.stdout.splitlines()
                if len(l.split()) >= 2 and l.split()[1] == 'blob']

    # targets: pure applied SQL per annex file
    targets = {}
    for fn in sorted(os.listdir(annex_dir)):
        if not fn.endswith('.sql'):
            continue
        full = open(os.path.join(annex_dir, fn), 'rb').read().decode('utf-8', errors='replace')
        pure = '\n'.join(ln for ln in full.split('\n') if not ln.startswith(HEADER_PREFIXES))
        targets[fn] = {'norm_sha256': hashlib.sha256(norm(pure).encode()).hexdigest(),
                       'after_norm_chars': len(norm(pure))}

    matches = {fn: [] for fn in targets}
    scanned = 0
    batch = subprocess.run(['git', '-C', repo, 'cat-file', '--batch'],
                           input=('\n'.join(blob_ids) + '\n').encode(),
                           capture_output=True).stdout
    pos = 0
    while pos < len(batch):
        nl = batch.index(b'\n', pos)
        oid, typ, size = batch[pos:nl].decode().split()
        data = batch[nl + 1:nl + 1 + int(size)]
        pos = nl + 1 + int(size) + 1
        scanned += 1
        nsha = hashlib.sha256(norm(data.decode('utf-8', errors='replace')).encode()).hexdigest()
        for fn, t in targets.items():
            if nsha == t['norm_sha256']:
                matches[fn].append({'blob': oid, 'path': path_of.get(oid, '(no path)')})

    result = {
        'purpose': 'Chair R324 §3/§4 — content-level source search for every recovered applied-SQL annex entry',
        'method': ('every blob reachable from every ref (git rev-list --objects --all + cat-file --batch) '
                   'normalized with the same norm() as r324_matrix.py and compared to each annex file '
                   'minus its 3-line forensic provenance header'),
        'repo_main': subprocess.run(['git', '-C', repo, 'rev-parse', 'origin/main'],
                                    capture_output=True, text=True).stdout.strip(),
        'blobs_scanned': scanned,
        'entries': {fn: {'after_norm_sha256': t['norm_sha256'],
                         'after_norm_chars': t['after_norm_chars'],
                         'content_matches_in_reachable_git': matches[fn]}
                    for fn, t in targets.items()},
    }
    with open(out_path, 'w') as f:
        json.dump(result, f, indent=1)
    for fn in sorted(matches):
        ms = matches[fn]
        print(f"{fn[:44]:44} -> {len(ms)} content match(es)"
              + ('  ' + '; '.join(m['path'] for m in ms[:3]) + (' +more' if len(ms) > 3 else '') if ms else ''))

if __name__ == '__main__':
    main()
