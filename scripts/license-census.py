#!/usr/bin/env python3
"""License Gate — fail-closed dependency license census.

Delivered by Chair Z (verification seat) r214, 2026-11-02, Issue #103 governance.
Policy: traffic-light (ADR-adopt on landing).

  GREEN   permissive, shippable as-is:
          MIT, Apache-2.0, BSD-2/3/4-Clause, ISC, 0BSD, Unlicense, WTFPL,
          CC0-1.0, BlueOak-1.0.0, MPL-2.0, PSF-2.0, Python-2.0, Zlib,
          BSL-1.0, OpenSSL, MITNFA, Artistic-2.0
  NOTICE  permissive WITH an obligation that MUST be recorded in
          THIRD-PARTY-NOTICES.md: CC-BY-3.0/4.0 (attribution), OFL-1.1 (font rename rule)
  YELLOW  copyleft / source-available / restricted — passes ONLY with an entry
          in license-waivers.json (reviewed decision, reviewer, evidence):
          LGPL-*, GPL-*, AGPL-*, EPL-*, EUPL-*, FSL-*, BUSL-*, CC-BY-SA-*,
          ODbL-1.0, QPL-1.0, Sleepycat, "LGPL with exceptions"
  RED     non-commercial / no-derivatives / proprietary — build FAILS, no waiver possible:
          CC-BY-NC*, *-ND*, SSPL-*, UNLICENSED, proprietary
  UNKNOWN missing or ambiguous metadata — fails unless listed in
          resolved_unknowns (with the authoritative evidence that resolved it)

Dual-licensing (OR) takes the most permissive branch; conjunction (AND) takes
the most restrictive. Old-style `licenses: []` arrays are OR-ed.

Usage:
  python3 scripts/license-census.py --check                       # CI gate, npm tree
  python3 scripts/license-census.py --check --pip-json p.json --skip-npm
  python3 scripts/license-census.py --write-notices THIRD-PARTY-NOTICES.md

Exit codes: 0 = pass, 1 = gate violation, 2 = usage/IO error.
Stdlib only; no network access required.
"""
import argparse
import fnmatch
import json
import os
import re
import sys
import textwrap
from collections import defaultdict

GREEN = {
    'mit', 'apache-2.0', 'bsd-2-clause', 'bsd-3-clause', 'bsd-4-clause', 'bsd',
    'isc', '0bsd', 'unlicense', 'unlicence', 'wtfpl', 'cc0-1.0', 'cc0',
    'blueoak-1.0.0', 'mpl-2.0', 'psf-2.0', 'python-2.0', 'zlib', 'bsl-1.0',
    'openssl', 'mitnfa', 'artistic-2.0', 'public domain', 'public-domain',
}
NOTICE = {
    'cc-by-3.0', 'cc-by-4.0', 'ofl-1.1', 'ofl-1.1-rfn',
}
YELLOW_PATTERNS = [
    r'^lgpl', r'^gpl', r'^agpl', r'^epl-', r'^eupl', r'^fsl-', r'^busl-',
    r'^cc-by-sa', r'^odbl', r'^qpl', r'^sleepycat', r'^lgpl with exceptions',
    r'^gnu library or lesser general public license', r'^gnu lesser general public license',
    r'^mpl-1\.', r'^cddl', r'^mpl',
]
RED_PATTERNS = [
    r'nc\b', r'non[- ]commercial', r'^cc-by-nc', r'-nd\b', r'no derivatives',
    r'^sspl', r'^unlicensed$', r'^proprietary', r'^commercial',
]
ALIASES = {
    'apache 2.0': 'apache-2.0', 'apache2': 'apache-2.0', 'apache license 2.0': 'apache-2.0',
    'apache software license': 'apache-2.0', 'the apache software license': 'apache-2.0',
    'mit license': 'mit', 'the mit license': 'mit', 'isc license': 'isc',
    'bsd license': 'bsd-3-clause', 'new bsd license': 'bsd-3-clause',
    'simplified bsd license': 'bsd-2-clause', '2-clause bsd': 'bsd-2-clause',
    '3-clause bsd': 'bsd-3-clause', 'mozilla public license 2.0 (mpl 2.0)': 'mpl-2.0',
    'mozilla public license 2.0': 'mpl-2.0', 'mpl 2.0': 'mpl-2.0',
    'python software foundation license': 'psf-2.0',
    'creative commons attribution 4.0 international': 'cc-by-4.0',
    'creative commons attribution 4.0': 'cc-by-4.0',
    'creative commons attribution share alike 4.0': 'cc-by-sa-4.0',
    'sil open font license 1.1': 'ofl-1.1',
    'gnu library or lesser general public license (lgpl)': 'lgpl-3.0',
    'gnu lesser general public license v3 (lgplv3)': 'lgpl-3.0',
    'gnu general public license v3 or later (gplv3+)': 'gpl-3.0-or-later',
    'gnu library or lesser general public license (lgpl), gpl-2.0': 'lgpl-2.0',
    'zlib license': 'zlib', 'boost software license 1.0': 'bsl-1.0',
    'python software foundation license version 2': 'psf-2.0',
    'lgpl with exceptions': 'lgpl-3.0',
}
TIER_ORDER = {'GREEN': 0, 'NOTICE': 1, 'YELLOW': 2, 'UNKNOWN': 3, 'RED': 4}


def normalize_atom(raw):
    """Normalize one license atom to a canonical token (or '')."""
    s = str(raw).strip().strip('.,;')
    if not s:
        return ''
    low = s.lower()
    if low in ALIASES:
        return ALIASES[low]
    low = re.sub(r'^spdx-license-identifier:\s*', '', low)
    if low in ALIASES:
        return ALIASES[low]
    return low


def normalize_expression(s):
    """Replace known multi-word license phrases with canonical tokens BEFORE
    OR/AND splitting (phrases like 'GNU Library or Lesser...' contain 'or')."""
    low = str(s).strip().lower()
    for key in sorted((k for k in ALIASES if ' ' in k), key=len, reverse=True):
        if key in low:
            low = low.replace(key, ' ' + ALIASES[key] + ' ')
    return low


def atom_tier(atom):
    if not atom:
        return 'UNKNOWN'
    if atom in GREEN:
        return 'GREEN'
    if atom in NOTICE:
        return 'NOTICE'
    for pat in RED_PATTERNS:
        if re.search(pat, atom):
            return 'RED'
    for pat in YELLOW_PATTERNS:
        if re.search(pat, atom):
            return 'YELLOW'
    return 'UNKNOWN'


def classify(expr):
    """Return (tier, canonical_atoms) for a license expression.
    OR -> best (most permissive) branch wins; AND -> worst atom wins."""
    if isinstance(expr, list):  # old-style licenses array == choice (OR)
        groups = [[normalize_atom(x)] for x in expr if str(x).strip()]
        groups = [g for g in groups if g]
    else:
        s = str(expr).strip()
        if not s:
            return 'UNKNOWN', []
        if s.lower().startswith('see license in'):
            return 'UNKNOWN', ['SEE_LICENSE_FILE']
        flat = normalize_expression(s).replace('(', ' ').replace(')', ' ')
        groups = []
        for or_part in re.split(r'\bOR\b', flat, flags=re.I):
            atoms = []
            for and_chunk in re.split(r'\bAND\b', or_part, flags=re.I):
                atoms.extend(normalize_atom(t) for t in and_chunk.split() if t.strip())
            atoms = [a for a in atoms if a]
            if atoms:
                groups.append(atoms)
    if not groups:
        return 'UNKNOWN', []
    best_tier, best_atoms = None, []
    for g in groups:
        worst = 'GREEN'
        for a in g:
            t = atom_tier(a)
            if TIER_ORDER[t] > TIER_ORDER[worst]:
                worst = t
        if best_tier is None or TIER_ORDER[worst] < TIER_ORDER[best_tier]:
            best_tier, best_atoms = worst, g
    return best_tier, best_atoms


def load_waivers(path):
    if not os.path.exists(path):
        return {'waivers': [], 'resolved_unknowns': []}
    with open(path) as f:
        d = json.load(f)
    d.setdefault('waivers', [])
    d.setdefault('resolved_unknowns', [])
    return d


def waiver_for(waivers, name, version):
    for w in waivers:
        if w.get('package') == name and fnmatch.fnmatch(version or '*', w.get('version', '*')):
            return w
    return None


def resolved_for(resolved, name, version):
    for r in resolved:
        if r.get('package') == name and fnmatch.fnmatch(version or '*', r.get('version', '*')):
            return r
    return None


def census_npm(lockfile_path):
    """Yield (name, version, license_expr, scope) from an npm lockfile v2/v3."""
    with open(lockfile_path) as f:
        data = json.load(f)
    entries = []
    seen = set()
    packages = data.get('packages') or {}
    for key, e in packages.items():
        if not key:  # root manifest
            continue
        if 'node_modules' not in key:  # workspace-internal package = first party
            continue
        if e.get('link'):
            continue
        name = key.split('node_modules/')[-1]
        version = e.get('version', '?')
        nv = (name, version)
        if nv in seen:
            continue
        seen.add(nv)
        lic = e.get('license') or e.get('licenses') or ''
        scope = 'prod' if not e.get('dev') else 'dev'
        if e.get('optional'):
            scope += '+optional'
        entries.append((name, version, lic, scope))
    return entries


def census_pip(pip_json_path):
    """Yield (name, version, license_expr, scope) from pip-licenses JSON."""
    with open(pip_json_path) as f:
        rows = json.load(f)
    out = []
    for r in rows:
        out.append((r.get('Name', '?'), r.get('Version', '?'),
                    r.get('License') or r.get('LicenseExpression') or '', 'python-evals'))
    return out


def write_notices(path, results):
    by_license = defaultdict(list)
    for tier, name, version, atoms, scope, note in results:
        if tier in ('GREEN',):
            by_license[' '.join(atoms) or '(unspecified)'].append('%s@%s' % (name, version))
        else:
            key = '%s [%s]' % (' '.join(atoms) or '?', tier)
            by_license[key].append('%s@%s' % (name, version))
    lines = []
    lines.append('# Third-Party Notices')
    lines.append('')
    lines.append('This file lists third-party components bundled or built with this repository,')
    lines.append('grouped by license, to satisfy attribution obligations (e.g. CC-BY-4.0) and to')
    lines.append('record reviewed waivers (LGPL / FSL / GPL-test-toolchain).')
    lines.append('')
    lines.append('- Generated by: `scripts/license-census.py` (License Gate, r214)')
    lines.append('- Regenerate with: `python3 scripts/license-census.py --write-notices THIRD-PARTY-NOTICES.md [--pip-json p.json]`')
    lines.append('- Scope: npm dependency tree (production + dev) and the behavioral-evals Python toolchain')
    lines.append('- Policy: GREEN / NOTICE / YELLOW(waived) / RED — see `scripts/license-census.py` header')
    lines.append('')
    lines.append('## Packages by license')
    lines.append('')
    for lic in sorted(by_license):
        pkgs = sorted(set(by_license[lic]))
        lines.append('### %s (%d package(s))' % (lic, len(pkgs)))
        lines.append('')
        lines.append(textwrap.fill(', '.join(pkgs), width=100, subsequent_indent='  '))
        lines.append('')
    lines.append('## Attribution obligations (NOTICE tier)')
    lines.append('')
    lines.append('- caniuse-lite (CC-BY-4.0): browser-support data by caniuse.com contributors,')
    lines.append('  used under Creative Commons Attribution 4.0 International.')
    lines.append('- @fontsource/outfit (OFL-1.1): the Outfit typeface (OFL). Bundling in web apps is')
    lines.append('  permitted; modified versions must be renamed per OFL-1.1.')
    lines.append('')
    lines.append('## Reviewed waivers (YELLOW tier — see license-waivers.json)')
    lines.append('')
    lines.append('- LGPL-3.0-or-later (libvips prebuilt binaries via @img/sharp-*): dynamic-link')
    lines.append('  system-library binaries, industry-standard server-side image pipeline.')
    lines.append('- FSL-1.1-MIT (@sentry/cli*): functional-source build-time CLI (sourcemaps).')
    lines.append('  Permitted for any non-competing use; MIT fallback after change date.')
    lines.append('- GPL-3.0-or-later pglast + LGPL psycopg2: TEST-TIME ONLY SQL tooling for the')
    lines.append('  behavioral evals / W1 gate. Never shipped in any production artifact.')
    lines.append('')
    with open(path, 'w') as f:
        f.write('\n'.join(lines) + '\n')
    print('wrote %s' % path)


def main():
    ap = argparse.ArgumentParser(description='fail-closed dependency license census')
    ap.add_argument('--lockfile', default='package-lock.json')
    ap.add_argument('--waivers', default='license-waivers.json')
    ap.add_argument('--pip-json', default=None)
    ap.add_argument('--skip-npm', action='store_true')
    ap.add_argument('--check', action='store_true', help='exit 1 on violations (CI mode)')
    ap.add_argument('--write-notices', default=None, help='path to write THIRD-PARTY-NOTICES.md')
    args = ap.parse_args()

    entries = []
    if not args.skip_npm:
        if not os.path.exists(args.lockfile):
            print('ERROR: lockfile not found: %s' % args.lockfile); sys.exit(2)
        entries += census_npm(args.lockfile)
    if args.pip_json:
        if not os.path.exists(args.pip_json):
            print('ERROR: pip json not found: %s' % args.pip_json); sys.exit(2)
        entries += census_pip(args.pip_json)
    if not entries:
        print('ERROR: nothing to scan (use --lockfile and/or --pip-json)'); sys.exit(2)

    wv = load_waivers(args.waivers)
    results = []  # (tier, name, version, atoms, scope, note)
    for name, version, lic, scope in entries:
        tier, atoms = classify(lic)
        note = ''
        if tier == 'UNKNOWN':
            r = resolved_for(wv['resolved_unknowns'], name, version)
            if r:
                tier, atoms = classify(r['license'])
                note = 'resolved: %s' % r.get('evidence', 'see waivers file')
            else:
                note = 'metadata: %r' % (lic if lic else '(empty)')
        if tier == 'YELLOW':
            w = waiver_for(wv['waivers'], name, version)
            if w:
                note = 'WAIVED (%s): %s' % (w.get('scope', 'unscoped'), w.get('rationale', '')[:90])
                tier = 'YELLOW-WAIVED'
        results.append((tier, name, version, atoms, scope, note))

    counts = defaultdict(int)
    for tier, *_ in results:
        counts[tier] += 1

    print('License census: %d name@version entries' % len(results))
    for tier in ('GREEN', 'NOTICE', 'YELLOW-WAIVED', 'YELLOW', 'UNKNOWN', 'RED'):
        if counts.get(tier):
            print('  %-14s %4d' % (tier, counts[tier]))
    print()

    violations = [r for r in results if r[0] in ('YELLOW', 'UNKNOWN', 'RED')]
    for tier, name, version, atoms, scope, note in sorted(violations, key=lambda x: (TIER_ORDER.get(x[0], 9), x[1])):
        print('  [%s] %s@%s (%s) atoms=%s %s' % (tier, name, version, scope, '+'.join(atoms) or '-', note))
    if not violations:
        print('  no violations')

    notices_needed = [r for r in results if r[0] == 'NOTICE']

    if args.write_notices:
        write_notices(args.write_notices, results)
    if args.check:
        if violations:
            print('\nLICENSE GATE: FAIL (%d violation(s) — see above)' % len(violations))
            sys.exit(1)
        if notices_needed:
            print('\nNOTICE-tier packages present: remember THIRD-PARTY-NOTICES.md must carry them:')
            for t, n, v, a, s, _ in notices_needed:
                print('  %s@%s (%s)' % (n, v, '+'.join(a)))
        print('\nLICENSE GATE: PASS')
    return 0


if __name__ == '__main__':
    sys.exit(main())
