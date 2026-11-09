#!/usr/bin/env python3
"""r324.1 — exhaustive reachable-blob search for the 20260807001900 applied SQL.

Chair R324 review §4 required either (a) a search of all relevant reachable
historical blobs for that path/content with a preserved reproducible method,
or (b) narrowing the rename claim to the three states actually checked.
This script implements (a) so the stronger claim is either proven or honestly
bounded. It also records raw-byte vs after-normalization equality explicitly
(Chair §4: replace "byte-identical" with "equal after the stated normalization").

Usage:
    python3 scripts/r3241_blobsearch.py <repo> <applied-sql-file> <out.json>

<repo> must be a FULL (non-partial) clone; all refs are scanned.
Read-only: walks local git objects only — no network, no ref mutation,
no working-tree writes outside <out.json>.
"""
import sys, json, hashlib, subprocess

def norm(s):
    # identical to scripts/r324_matrix.py norm(): CRLF -> LF, drop blank
    # lines, strip trailing whitespace per line
    return '\n'.join(ln.rstrip() for ln in s.replace('\r\n', '\n').split('\n') if ln.strip())

def main():
    repo, applied_path, out_path = sys.argv[1], sys.argv[2], sys.argv[3]
    applied_raw = open(applied_path, 'rb').read()
    applied_full = applied_raw.decode('utf-8', errors='replace')
    # the committed annex wraps the recovered SQL with a 3-line forensic
    # provenance header; the PURE applied SQL is the file minus those lines
    HEADER_PREFIXES = ('-- RECOVERED:', '-- created_by:', '-- provenance:')
    applied = '\n'.join(ln for ln in applied_full.split('\n')
                        if not ln.startswith(HEADER_PREFIXES))
    target_norm = hashlib.sha256(norm(applied).encode()).hexdigest()
    target_raw = hashlib.sha256(applied.encode()).hexdigest()
    applied_n = norm(applied)

    refs = subprocess.run(['git', '-C', repo, 'for-each-ref', '--format=%(refname)'],
                          capture_output=True, text=True).stdout.split()

    # ---- 1) every object reachable from every ref; keep blobs only ----
    ids = subprocess.run(['git', '-C', repo, 'rev-list', '--objects', '--all'],
                         capture_output=True, text=True).stdout.splitlines()
    path_of = {}
    for line in ids:
        parts = line.split(' ', 1)
        path_of.setdefault(parts[0], parts[1] if len(parts) > 1 else '')

    check = subprocess.run(['git', '-C', repo, 'cat-file', '--batch-check'],
                           input='\n'.join(path_of.keys()), capture_output=True, text=True)
    blob_ids = []
    for line in check.stdout.splitlines():
        parts = line.split()
        if len(parts) >= 2 and parts[1] == 'blob':
            blob_ids.append(parts[0])

    # ---- 2) stream every blob; compare normalized content hash ----
    # (subprocess.run drains stdout concurrently with stdin — a manual
    #  Popen write-then-read here deadlocks once the pipe buffer fills)
    matches = []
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
        if hashlib.sha256(norm(data.decode('utf-8', errors='replace')).encode()).hexdigest() == target_norm:
            matches.append({'blob': oid, 'path': path_of.get(oid, '(no path recorded)')})

    # ---- 3) full path history of both migration names across all refs ----
    paths = ['supabase/migrations/20260807000000_harden_rls_policies.sql',
             'supabase/migrations/20260807100000_harden_rls_policies.sql']
    path_hist = {}
    for p in paths:
        commits = subprocess.run(['git', '-C', repo, 'log', '--all', '--format=%H', '--', p],
                                 capture_output=True, text=True).stdout.split()
        entries = []
        seen = set()
        for c in commits:
            sha = subprocess.run(['git', '-C', repo, 'rev-parse', f'{c}:{p}'],
                                 capture_output=True, text=True).stdout.strip()
            # rev-parse ECHOES unresolved args to stdout on failure — accept
            # only a real 40-hex object id (path absent at that commit => skip)
            if not sha or len(sha) != 40 or any(ch not in '0123456789abcdef' for ch in sha) or sha in seen:
                continue
            seen.add(sha)
            content = subprocess.run(['git', '-C', repo, 'show', sha],
                                     capture_output=True).stdout.decode('utf-8', errors='replace')
            entries.append({
                'commit': c, 'blob': sha,
                'raw_sha256': hashlib.sha256(content.encode()).hexdigest(),
                'norm_sha256': hashlib.sha256(norm(content).encode()).hexdigest(),
                'equals_applied_after_norm': norm(content) == applied_n,
            })
        path_hist[p] = entries

    # ---- 4) local current file vs pre-rename blob: raw AND normalized ----
    cur = subprocess.run(['git', '-C', repo, 'show',
                          'origin/main:supabase/migrations/20260807100000_harden_rls_policies.sql'],
                         capture_output=True).stdout.decode('utf-8', errors='replace')
    pre = subprocess.run(['git', '-C', repo, 'show',
                          'bfe32a492b4b975b5895b0add08afd662a0f0a44:supabase/migrations/20260807000000_harden_rls_policies.sql'],
                         capture_output=True).stdout.decode('utf-8', errors='replace')
    equality = {
        'current_local_vs_pre_rename_raw_bytes': cur == pre,
        'current_local_vs_pre_rename_after_norm': norm(cur) == norm(pre),
        'applied_vs_current_local_after_norm': applied_n == norm(cur),
        'applied_vs_pre_rename_after_norm': applied_n == norm(pre),
        'note': ('norm() = CRLF->LF, blank lines removed, trailing per-line whitespace stripped '
                 '(same function as scripts/r324_matrix.py); raw-byte equality is reported separately'),
    }

    result = {
        'purpose': 'Chair R324 §4 — exhaustive reachable-blob search for the applied SQL of remote ledger version 20260807001900',
        'method': ('git rev-list --objects --all over every ref in a full clone; every blob streamed via '
                   'git cat-file --batch; content normalized with the same norm() as r324_matrix.py; '
                   'sha256(normalized) compared to the recovered applied SQL; plus the complete path '
                   'history of both migration filenames across all refs'),
        'repo_main': subprocess.run(['git', '-C', repo, 'rev-parse', 'origin/main'],
                                    capture_output=True, text=True).stdout.strip(),
        'refs_scanned': len(refs),
        'objects_enumerated': len(path_of),
        'blobs_scanned': scanned,
        'target': {
            'applied_sql_source': 'recovered-applied-sql/20260807001900_20260807000000_harden_rls_policies.sql (committed annex)',
            'raw_sha256': target_raw,
            'after_norm_sha256': target_norm,
            'after_norm_chars': len(applied_n),
        },
        'content_matches_after_norm': matches,
        'content_match_count': len(matches),
        'path_history': path_hist,
        'equality_checks': equality,
    }
    with open(out_path, 'w') as f:
        json.dump(result, f, indent=1)
    print(f"blobs scanned: {scanned} | content matches after norm: {len(matches)}")
    for p, entries in path_hist.items():
        print(f"path {p}: {len(entries)} distinct historical blob states")
    print('current==pre-rename raw bytes:', equality['current_local_vs_pre_rename_raw_bytes'],
          '| after norm:', equality['current_local_vs_pre_rename_after_norm'])

if __name__ == '__main__':
    main()
