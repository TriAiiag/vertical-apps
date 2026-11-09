#!/usr/bin/env python3
"""r324.1 + r324.2 — bounded corrections of the ENV-1 reconciliation artifacts.

Deterministic generator: ONE pass applies the r324.1 corrections (Chair R324
review, #152 comment 6743540641) and the r324.2 corrections (Chair R324.1
re-review, #152 comment 6746510190) to the ORIGINAL r324 artifacts read from
git (b4a3e9f), rewriting reconciliation_matrix.json/.csv, decision-summary.md,
README.md and evidence-manifest.sha256. Rerunning this script on a clean clone
of the branch reproduces the committed artifacts byte-identically (generation
timestamps are pinned constants; override only via --generated-utc).

r324.1 items (Chair R324 #152/6743540641):
  §1  local-only disposition arithmetic: 28 rows split into 12 negative
      parsed-object / 6 parser-indeterminate / 9 positive distinctive-name /
      1 rename; per-effect fingerprint evidence added to the six 0/0 rows;
      no 0/0 row is called "not deployed".
  §2  denominator reconciliation: consolidation rows expose BOTH measures
      (all parsed creation objects vs distinctive-only) with precise labels;
      the receipt's 20261103000001 "2/2" is corrected to signature-level
      presence with body equivalence UNKNOWN.
  §3  Layer-0 / parser-scope wording narrowed to "unmatched by name-based
      parsing in the enumerated source corpus"; indexes/policies/triggers
      listed as separate unattributed catalogue counts.
  §4  rename claim corrected from "matches NO git blob state" to the
      exhaustive-search result: the applied SQL EQUALS, after the stated
      normalization, the file's introduction-state blob at d1e6a6c845 (and
      its nested-mirror copy); "byte-identical" replaced by precise raw-byte
      vs after-normalization statements.
  §5  ledger channel labels marked INFERRED; personal email redacted.
  §6  evidence boundary made explicit (proposer-held captures, script
      prerequisites, chair_probe_v1 contract UNVERIFIED, no new live query).
  §7  artifact classified as a forensic evidence package; recovered-SQL
      README references recorded here.
  §8  one bounded correction; no debate reopening; hard stops unchanged.

r324.2 items (Chair R324.1 #152/6746510190 — three bounded artifact corrections):
  A  source identity: the field git_blob_sha256_placeholder held 40-hex Git
     blob OBJECT IDs (SHA-1 object-hash algorithm), not SHA-256 digests —
     renamed to git_blob_oid, object-hash algorithm stated, a true 64-hex
     content_sha256 added per LOCAL row; both included in the CSV;
     applied_sql_sha256 kept distinct (remote-ledger recorded digest).
  B  rename/revision classification aligned: RENAME-CONTENT-MISMATCH renamed
     to MATCHED-RENAMED-REVISION-DELTA; an explicit three-way disposition
     (historical applied revision = content match after the documented
     normalization / current tracked successor = later unapplied revision /
     migration-effect & live-policy equivalence = NEEDS-HUMAN NH-3) recorded
     in JSON, CSV and summary; the ambiguous stale "REJECTED at content
     level" note replaced with scope-explicit wording (the rejection applies
     ONLY to equivalence with the CURRENT local file — the historical rename
     hypothesis is NOT rejected).
  C  portability: repository / full-clone paths are CLI arguments or
     environment variables (no fixed /home/... paths); clean-clone
     deterministic invocation documented in README.md; generator
     determinism verified by a two-run byte-identity check.

NO live database access of any kind.
"""
import json, csv, hashlib, os, re, subprocess, argparse

def _parse_args():
    p = argparse.ArgumentParser(
        description='Deterministic r324.1+r324.2 correction generator for the ENV-1 reconciliation artifacts.')
    p.add_argument('--repo', default=os.environ.get('R324_REPO'),
                   help='checkout/clone of vertical-apps holding docs/env1-migration-reconciliation '
                        '(branch artifacts; git commands and artifact reads run here). Env: R324_REPO')
    p.add_argument('--full-clone', dest='full_clone', default=os.environ.get('R324_FULL_CLONE'),
                   help='clone containing the full git history needed for the rename facts (d1e6a6c845 and '
                        'its blobs; may be the SAME path as --repo whenever that checkout has full history, '
                        'as any branch clone does). Env: R324_FULL_CLONE')
    p.add_argument('--generated-utc', dest='generated_utc', default=None,
                   help='override the pinned r324.2 generation timestamp (default: deterministic constant)')
    a = p.parse_args()
    if not a.repo or not a.full_clone:
        p.error('--repo and --full-clone are required (or set env R324_REPO / R324_FULL_CLONE)')
    return a

_ARGS = _parse_args()
REPO = _ARGS.repo.rstrip('/')
FULL = _ARGS.full_clone.rstrip('/')
ART = 'docs/env1-migration-reconciliation'
BASE = 'b4a3e9f9932f4994307b2793147a114bc5e5566d'  # r324 artifact commit (generator input base)
R3241_TS = '2026-11-09T16:57:19Z'                  # pinned: committed r324.1 generation time (#103 receipt 6746352380)
R3242_TS = '2026-11-09T18:05:00Z'                  # pinned: r324.2 generation time of the committed artifacts
now = _ARGS.generated_utc or R3242_TS

EMAIL_RX = re.compile(r'[\w.+-]+@[\w-]+\.[\w.]+')
REDACT = '[redacted owner identity]'

def git(*args, repo=None, binary=False):
    r = subprocess.run(['git', '-C', repo or REPO] + list(args), capture_output=True)
    return r.stdout if binary else r.stdout.decode('utf-8', errors='replace')

def redact(s):
    return EMAIL_RX.sub(REDACT, s) if isinstance(s, str) else s

def norm(s):
    return '\n'.join(ln.rstrip() for ln in s.replace('\r\n', '\n').split('\n') if ln.strip())

# ---------- inputs ----------
mx = json.loads(git('show', f'{BASE}:{ART}/reconciliation_matrix.json'))
fp = json.loads(git('show', f'{BASE}:{ART}/schema_fingerprint.json'))
bs = json.load(open(f'{REPO}/{ART}/rename-blobsearch-r3241.json'))
an = json.load(open(f'{REPO}/{ART}/annex-scan-r3241.json'))
cols = fp['components']['public_columns']
pols = fp['components']['public_policies']
sigs = fp['components']['public_function_signatures']

def col_present(name):
    return any(c.startswith(name + ':') for c in cols)

def pol_present(name):
    return any(p.endswith('.' + name) for p in pols)

# ---------- per-effect evidence for the six parser-indeterminate rows ----------
# (assertions against the COMMITTED fingerprint — evidence-driven, not typed)
SIX = {
    '20260814000005_rebac_and_storage_rls.sql': lambda: {
        'parsed_effects': 'ALTER TABLE orders ADD farmer_id; policy "Farmer reads orders"; storage.objects RLS (dynamic SQL)',
        'public_schema_evidence': (
            'orders.farmer_id ABSENT from live public-column inventory; policy '
            '"Farmer reads orders" ABSENT from live public policies -> NEGATIVE column+policy-level evidence '
            '(existing orders policies: Customers read own orders / Users can read their own orders / '
            'customers_read_own_orders / deny_anon_orders)'),
        'storage_schema_evidence': 'UNKNOWN / NEEDS-HUMAN — fingerprint covers public schema only',
        'asserted': {'orders.farmer_id_absent': not col_present('orders.farmer_id'),
                     'policy_Farmer_reads_orders_absent': not pol_present('Farmer reads orders')},
    },
    '20260825000005_encrypt_bank_fields.sql': lambda: {
        'parsed_effects': 'farmers.bank_account_number_encrypted, farmers.bank_ifsc_encrypted, farmers.bank_fields_key_version',
        'column_evidence': ('all three added columns ABSENT from live public-column inventory, while plaintext '
                            'farmers.bank_account_number and farmers.bank_ifsc_code remain PRESENT -> NEGATIVE '
                            'column-level evidence for the migration effect'),
        'asserted': {c + '_absent': not col_present(c) for c in
                     ['farmers.bank_account_number_encrypted', 'farmers.bank_ifsc_encrypted',
                      'farmers.bank_fields_key_version', 'farmers.bank_account_number', 'farmers.bank_ifsc_code']},
    },
    '20260825000006_encrypt_voice_keys.sql': lambda: {
        'parsed_effects': 'voice_signatures.symmetric_key_encrypted, voice_signatures.symmetric_key_version',
        'column_evidence': ('both added columns ABSENT from live public-column inventory while plaintext '
                            'voice_signatures.symmetric_key remains PRESENT -> NEGATIVE column-level evidence'),
        'asserted': {c + '_absent': not col_present(c) for c in
                     ['voice_signatures.symmetric_key_encrypted', 'voice_signatures.symmetric_key_version',
                      'voice_signatures.symmetric_key']},
    },
    '20261020000000_products_stock_flag_backfill.sql': lambda: {
        'parsed_effects': 'single idempotent DML UPDATE on products (stock_available coherence repair)',
        'evidence': 'DML-only — row/data state is NOT represented in a schema fingerprint -> UNKNOWN / NEEDS-HUMAN',
        'asserted': {'products.stock_available_column_present': col_present('products.stock_available'),
                     'products.available_quantity_column_present': col_present('products.available_quantity')},
    },
    '20261103000000_wo_d_partially_refunded_state.sql': lambda: {
        'parsed_effects': 'CHECK constraint orders_payment_status_allowed on orders.payment_status (dynamic drop+re-add)',
        'evidence': ('CHECK constraints are not represented in the schema fingerprint -> constraint presence '
                     'UNKNOWN / NEEDS-HUMAN (orders.payment_status column itself is PRESENT but was created by '
                     'earlier migrations — not probative for this constraint)'),
        'asserted': {'orders.payment_status_column_present': col_present('orders.payment_status')},
    },
    '20261103000001_wo_d_cod_release_lane.sql': lambda: {
        'parsed_effects': 'CREATE OR REPLACE FUNCTION find_releaseable_orders / release_escrow_for_order (COD-release lane)',
        'signature_evidence': ('both function signatures PRESENT in live fingerprint -> POSITIVE name/signature-level '
                               'presence; CREATE OR REPLACE body equivalence UNKNOWN — signature presence does not '
                               'prove the replacement body is live (r324 receipt said "2/2"; corrected here)'),
        'asserted': {'find_releaseable_orders(p_limit integer)_present':
                     'find_releaseable_orders(p_limit integer)' in sigs,
                     'release_escrow_for_order(p_order_id uuid, p_threshold bigint)_present':
                     'release_escrow_for_order(p_order_id uuid, p_threshold bigint)' in sigs},
    },
}
for name, fn in SIX.items():
    ev = fn()
    for k, v in ev['asserted'].items():
        assert isinstance(v, bool), k
    # hard evidence assertions (fail loudly if the committed fingerprint disagrees)
    if name == '20260814000005_rebac_and_storage_rls.sql':
        assert ev['asserted']['orders.farmer_id_absent'] and ev['asserted']['policy_Farmer_reads_orders_absent']
    if name == '20260825000005_encrypt_bank_fields.sql':
        a = ev['asserted']
        assert a['farmers.bank_account_number_encrypted_absent'] and a['farmers.bank_ifsc_encrypted_absent'] \
            and a['farmers.bank_fields_key_version_absent'] and not a['farmers.bank_account_number_absent']
    if name == '20261103000001_wo_d_cod_release_lane.sql':
        assert all(v for k, v in ev['asserted'].items())

# ---------- rename correction facts (from the exhaustive searches) ----------
RENAME_FACTS = {
    'introduced_commit': 'd1e6a6c845ac74f88f2966ff9986cf93176e5123',
    'introduced_commit_utc': '2026-08-07T00:18:40Z',
    'introduced_commit_subject': 'fix(sprint-e): admin lockout, crypto UUIDs, DB coupon expiry, RLS hardening, rate-limit L1 cache, track ISR, stability docs',
    'root_blob': '0266059108268248d418d4feb7fe0531f79b1475',
    'mirror_blob': '1e571f18d1',  # prefix; full id in annex-scan json
    'ledger_version_timestamp': '2026-08-07T00:19:00Z',
    'gap_commit_to_ledger': '20 seconds',
    'later_unapplied_revisions': [
        {'commit': '5d069bb', 'utc': '2026-08-18T12:55:06Z', 'subject': 'fix(migrations): harden DDL policies, tables, and RPCs for fresh database lint', 'blob': '1316204050'},
        {'commit': 'bfe32a492b4b975b5895b0add08afd662a0f0a44', 'utc': '2026-08-18T12:59:28Z', 'subject': 'fix(migrations): fix string quote syntax in 20260807000000_harden_rls_policies.sql', 'blob': '4e66c49839'},
    ],
    'rename_commit': 'b1cb20472a74607d0d4809c0e4c58e499ea20119',
    'rename_commit_utc': '2026-08-18T13:04:05Z',
    'current_vs_pre_rename_raw_bytes': bs['equality_checks']['current_local_vs_pre_rename_raw_bytes'],
    'current_vs_pre_rename_after_norm': bs['equality_checks']['current_local_vs_pre_rename_after_norm'],
    'applied_equals_current_after_norm': bs['equality_checks']['applied_vs_current_local_after_norm'],
    'similarity_applied_vs_current': mx['rename_evidence']['similarity_remote_vs_local'],
    'applied_after_norm_sha256': bs['target']['after_norm_sha256'],
    'applied_after_norm_chars': bs['target']['after_norm_chars'],
}

# ---------- git-history facts verified in the full clone ----------
assert git('rev-parse', RENAME_FACTS['introduced_commit'], repo=FULL).startswith('d1e6a6c845')
assert hashlib.sha256(norm(git('show', f"{RENAME_FACTS['introduced_commit']}:supabase/migrations/20260807000000_harden_rls_policies.sql", repo=FULL)).encode()).hexdigest() == RENAME_FACTS['applied_after_norm_sha256']

# ---------- 1) walk rows and apply corrections ----------
rows = mx['rows']
cons_all = {f['version']: f['live_evidence'] for f in
            [r for r in rows if r['row_type'] == 'MAPPING' and '20260818100000' in r.get('version', '')][0]['files']}
n_neg = n_indet = n_pos = n_rename = 0
for r in rows:
    if r.get('ledger_created_by'):
        r['ledger_created_by'] = redact(r['ledger_created_by'])
    if r['row_type'] != 'LOCAL' or r.get('in_remote_ledger'):
        continue
    ev = r.get('live_evidence', '0/0')
    p, t = (int(x) for x in ev.split('/'))
    r['r3241_corrections'] = []
    if r['version'] == '20260807100000':
        n_rename += 1
        r['local_only_class'] = 'RENAME-CONTENT-MISMATCH'
        r['disposition'] = (
            'MATCHED-RENAMED lineage git-proven (b1cb204 + scratch/fix_timestamp_collision.py). '
            'r324.1 CORRECTION of the content claim: the applied variant (remote 20260807001900, after-norm sha256 '
            f"{RENAME_FACTS['applied_after_norm_sha256'][:16]}…, {RENAME_FACTS['applied_after_norm_chars']} chars) EQUALS, after the stated "
            f"normalization, the file's introduction-state git blob {RENAME_FACTS['root_blob'][:10]} at {RENAME_FACTS['introduced_commit'][:8]} "
            f"({RENAME_FACTS['introduced_commit_utc']}, \"{RENAME_FACTS['introduced_commit_subject'][:60]}…\") — applied {RENAME_FACTS['gap_commit_to_ledger']} "
            f"before the ledger version timestamp. The current local file carries two later revisions "
            f"({RENAME_FACTS['later_unapplied_revisions'][0]['commit']}, {RENAME_FACTS['later_unapplied_revisions'][1]['commit']}) that were never applied under this version, "
            f"so live RLS state reflects the Sprint-E revision, not this file (similarity applied-vs-current {RENAME_FACTS['similarity_applied_vs_current']}). "
            'Live-vs-source divergence persists -> NEEDS-HUMAN (accept live state vs gated re-derive). See rename-blobsearch-r3241.json.')
        r['content_equality'] = 'APPLIED VARIANT ATTRIBUTED (r324.1): equals introduction-state blob after normalization; differs from current file'
        r['confidence'] = 'HIGH (exhaustive blob search: 3,231 blobs / 43 refs; full sha256 recorded)'
        r['risk'] = 'MEDIUM-HIGH — live RLS is the Sprint-E revision; two later local hardening revisions unapplied'
        r['falsifier'] = 'owner-side CLI statement history for 20260807001900 vs git blob (r324.1 already matches content); gated replay diff'
        r['notes'] = ('local file is RAW-BYTE identical to the pre-rename blob bfe32a4 (verified: equal sha256 before and '
                     'after normalization — r324 said "byte-identical (normalized)", imprecise; both hold)')
        r['r3241_corrections'].append('§4: "matches NO git blob state" withdrawn — exhaustive search attributes the applied variant to d1e6a6c845; byte-identical claim made precise')
    elif t == 0:
        n_indet += 1
        r['local_only_class'] = 'PARSER-INDETERMINATE'
        evd = SIX[r['name']]() if r['name'] in SIX else None
        r['disposition'] = ('LOCAL-ONLY — PARSER-INDETERMINATE (0/0 distinctive creation objects parsed; row NOT '
                            'classified as deployed or not-deployed on this evidence alone)')
        r['content_equality'] = 'N/A'
        r['confidence'] = 'see per_effect_evidence'
        r['risk'] = 'per-effect (see per_effect_evidence); clean-rebuild: candidate never-applied file'
        r['falsifier'] = 'per-effect evidence below; definitive: gated clean-room replay (NH-7)'
        if evd:
            r['per_effect_evidence'] = evd
            r['r3241_corrections'].append('§1: "LOCAL-ONLY-NOT-DEPLOYED" label replaced by parser-indeterminate + per-effect fingerprint evidence (Chair-listed 0/0 row)')
        else:
            r['r3241_corrections'].append('§1: "LOCAL-ONLY-NOT-DEPLOYED" label replaced by parser-indeterminate (Chair-listed 0/0 row)')
    elif p == 0:
        n_neg += 1
        r['local_only_class'] = 'NEGATIVE-PARSED-OBJECT'
        r['disposition'] = (f'LOCAL-ONLY — NEGATIVE PARSED-OBJECT OBSERVATION (0/{t} distinctive creation objects '
                            'absent from live catalog; name-based evidence for the parsed objects only — NOT proof the '
                            'migration had no effect: DO-block internals, CHECK constraints, DML and body changes are '
                            'not captured by the parser)')
        r['content_equality'] = 'N/A'
        r['confidence'] = 'name-level: MEDIUM-HIGH for the parsed objects; effect-level: not established'
        r['risk'] = 'live state: no positive live evidence for parsed objects; clean rebuild: candidate never-applied file'
        r['falsifier'] = 'gated clean-room replay diff (NH-7); owner-side application-channel check'
        r['r3241_corrections'].append('§1: wording scoped to parsed-object observation (was "not deployed")')
    else:
        n_pos += 1
        r['local_only_class'] = 'POSITIVE-NAME-PRESENCE'
        r['disposition'] = (f'LIVE-DRIFT CANDIDATE — POSITIVE DISTINCTIVE-NAME OBSERVATION ({p}/{t} distinctive creation '
                            'objects present in live catalog with NO ledger entry; name-based evidence — function-name '
                            'presence is NOT function-body equivalence) -> applied by other means or retro-tracked; NEEDS-HUMAN')
        r['content_equality'] = 'UNVERIFIABLE (name-level only)'
        r['confidence'] = 'name-level: MEDIUM'
        r['risk'] = 'HIGH — live schema carries objects with no ledger entry; history and schema disagree'
        r['falsifier'] = 'trace live object to its creating migration; owner-side supabase migration list cross-check'
        r['r3241_corrections'].append('§1/§2: name-presence scoped; body equivalence excluded')
    # consolidation rows: add the all-objects measure beside the distinctive one
    if r['version'] in cons_all:
        r['all_parsed_creation_objects_live'] = cons_all[r['version']]
        r['distinctive_creation_objects_live'] = r.get('live_evidence')
        r['r3241_corrections'].append('§2: both denominator measures recorded with labels (all-parsed vs distinctive)')

assert (n_neg, n_indet, n_pos, n_rename) == (12, 6, 9, 1), (n_neg, n_indet, n_pos, n_rename)

# remote row 20260807001900
for r in rows:
    if r['row_type'] == 'REMOTE' and r['version'] == '20260807001900':
        r['disposition'] = ('REMOTE-ONLY entry whose applied SQL is ATTRIBUTED (r324.1): equals, after the stated '
                            f"normalization, git blob {RENAME_FACTS['root_blob'][:10]} (introduction state at {RENAME_FACTS['introduced_commit'][:8]}, "
                            f"{RENAME_FACTS['introduced_commit_utc']}) and its nested-mirror copy — 20 s before this ledger version timestamp. "
                            'Rename lineage to local 20260807100000 git-proven (b1cb204). Divergence: the current local successor '
                            f"carries two later unapplied revisions -> live state is the Sprint-E revision. NEEDS-HUMAN.")
        r['content_equality'] = 'ATTRIBUTED to git state (after normalization); NOT equal to current local successor'
        r['notes'] = redact(r.get('notes', ''))
        r['r3241_corrections'] = ['§4: applied variant attributed by exhaustive blob search (was "matches no git blob state")']

# consolidation mapping row: both measures + labels
for r in rows:
    if r['row_type'] == 'MAPPING' and '20260818100000' in r.get('version', ''):
        for f in r['files']:
            f['all_parsed_creation_objects_live'] = f.pop('live_evidence')
        r['measure_definitions'] = {
            'all_parsed_creation_objects_live': 'present/total over ALL creation object names parsed from the file (tables, functions, indexes, policies, triggers, views, types, sequences, extensions) — includes names shared with other migrations',
            'distinctive_creation_objects_live': 'present/total over creation object names that occur in exactly ONE migration across the local+recovered corpora (see r324_matrix.distinctive()) — a stricter, smaller denominator',
        }
        r['notes'] = ('both measures recorded per file; e.g. 20260818100001: 14/22 all-parsed vs 9/17 distinctive; '
                      '20260818100004: 7/8 all-parsed vs 4/5 distinctive; 20260818100003: 1/8 vs 1/2; 20260818100006: 4/12 vs 3/11. '
                      'Function-name presence is not function-body equivalence. r324 quoted the two measures without '
                      'defining them — reconciled here (Chair §2).')
        r['r3241_corrections'] = ['§2: denominators reconciled; both measures defined and recorded per file']

# rename mapping row
for r in rows:
    if r['row_type'] == 'MAPPING' and '20260807001900 <->' in r.get('version', ''):
        r['disposition'] = ('MATCHED-RENAMED (lineage git-proven, b1cb204) — content claim CORRECTED in r324.1: the '
                            'applied variant EQUALS the introduction-state blob d1e6a6c845 after normalization (was: '
                            '"matches no git blob state"). Current local file = two revisions later, raw-byte identical '
                            'to bfe32a4. Live state = Sprint-E revision -> divergence persists, NEEDS-HUMAN.')
        r['r3241_corrections'] = ['§4: content claim corrected with exhaustive-search attribution']

# rename_evidence top-level: merge blobsearch results
re_ = dict(mx['rename_evidence'])
re_.pop('remote_ledger_name', None)
re_['r3241_exhaustive_blob_search'] = {
    'source': 'rename-blobsearch-r3241.json (method embedded)',
    'blobs_scanned': bs['blobs_scanned'], 'refs_scanned': bs['refs_scanned'],
    'content_matches_after_norm': bs['content_matches_after_norm'],
    'path_history_states': {p: [(e['commit'], e['blob'], e['norm_sha256'][:12], e['equals_applied_after_norm'])
                                for e in es] for p, es in bs['path_history'].items()},
    'equality_checks': bs['equality_checks'],
}
re_['r3241_correction'] = {
    'withdrawn_claim': 'r324: "applied variant matches NO git blob state" (only three states had been compared: current local, bfe32a4, 5d069bb)',
    'corrected_finding': ('the applied SQL equals, after the stated normalization, the introduction-state blob '
                          f"{RENAME_FACTS['root_blob']} at {RENAME_FACTS['introduced_commit']} ({RENAME_FACTS['introduced_commit_utc']}) "
                          f"and its nested-mirror copy {RENAME_FACTS['mirror_blob']}…; ledger version timestamp "
                          f"{RENAME_FACTS['ledger_version_timestamp']} follows the commit by {RENAME_FACTS['gap_commit_to_ledger']}"),
    'current_local_vs_pre_rename': 'RAW-BYTE identical (sha256 equal before and after normalization; r324 said "byte-identical (normalized)" — imprecise)',
    'residual_divergence': ('live schema reflects the Sprint-E introduction revision; local file has two later unapplied '
                            'revisions (5d069bb, bfe32a4) — similarity applied-vs-current '
                            f"{RENAME_FACTS['similarity_applied_vs_current']}"),
}
# Prior-pipeline provenance block: present in the reviewed r324.1 artifact
# (b1f0b6e) but not generated by this script's rename_evidence handling; it is
# carried verbatim so the regenerated matrix preserves the accepted record
# (Chair R324.1 review reviewed this block without objection).
R3241_SUPERSEDED = {
    'r324_1_status': ('SUPERSEDED \u2014 this block preserves the ORIGINAL three-state comparison whose "matches no git '
                      'blob state" conclusion was WITHDRAWN by r324.1; the corrected attribution is the applied variant '
                      'EQUALS the introduction-state blob 0266059108 at commit d1e6a6c845 (2026-08-06, main) and its '
                      'nested-mirror copy 1e571f18d1 (raw bytes differ, content identical after the stated '
                      'normalization). See: correction.changes (\u00a74), rename-blobsearch-r3241.json, '
                      'annex-scan-r3241.json, and the corrected row dispositions. Key "original_commit: 5d069bb" was a '
                      'MISATTRIBUTION \u2014 5d069bb is a later revision, not the original.'),
    'r324_1_corrected_matching_blobs': [
        '0266059108268248d418d4feb7fe0531f79b1475 (d1e6a6c845, root path)',
        '1e571f18d128a1b457036eded557ca7ce81416ed (nested-mirror path copy)',
    ],
}
re_ = {**R3241_SUPERSEDED, **re_}
mx['rename_evidence'] = re_

# ---------- top-level metadata ----------
R3241_CHANGES = [
    '§1 local-only split 12 negative-parsed-object / 6 parser-indeterminate (per-effect evidence attached) / 9 positive-name / 1 rename — no 0/0 row labelled "not deployed"',
    '§2 consolidation denominators reconciled: all-parsed vs distinctive measures defined and recorded per file; 20261103000001 "2/2" corrected to signature-level presence with body UNKNOWN',
    '§3 Layer-0 wording narrowed to name-based parsing over the enumerated corpus; 158/97/15 listed as separate unattributed catalogue counts',
    '§4 rename claim corrected by exhaustive blob search — applied variant attributed to introduction-state blob d1e6a6c845; raw-byte vs after-normalization equality made precise',
    '§5 ledger channel labels marked INFERRED; personal email redacted',
    '§6 evidence boundary: raw captures proposer-held and not committed; script prerequisites recorded; chair_probe_v1 read-only contract UNVERIFIED; NO new live query run in r324.1',
    '§7 artifact classified as forensic evidence package with helper scripts and recovered SQL; recovered-applied-sql README added',
    'all 21 recovered annex entries content-searched against every reachable blob (annex-scan-r3241.json): 20 have zero content matches (MISSING FROM SOURCE now content-verified); 20260807001900 attributed',
]
mx['correction'] = {
    'round': 'r324.2', 'generated_utc': now,
    'trigger': 'Chair R324.1 re-review — #152 comment 6746510190, verdict REVISE / NOT PASS; three bounded artifact corrections (A/B/C) required',
    'original_artifact_commit': BASE,
    'corrects_artifact_commit': 'b1f0b6e5ee684053e423ed75aeeee447ddaadc48',
    'generator': ('scripts/r3241_correct.py — one deterministic pass applying r324.1 + r324.2 over the r324 base '
                  'artifacts; rerun on a clean branch clone reproduces the committed matrix/CSV/summary/README/manifest '
                  'byte-identically (see README.md).'),
    'changes': [
        'R324.2-A: git_blob_sha256_placeholder (40-hex Git blob OBJECT IDs) renamed to git_blob_oid with the SHA-1 object-hash algorithm stated in source_identity; true 64-hex content_sha256 added per LOCAL row; git_blob_oid + content_sha256 included as CSV columns; applied_sql_sha256 kept distinct (remote-ledger recorded digest, proposer-held capture)',
        'R324.2-B: rename class RENAME-CONTENT-MISMATCH renamed to MATCHED-RENAMED-REVISION-DELTA; explicit three-way disposition (historical applied revision = content match after the documented normalization / current tracked successor = later unapplied revision / migration-effect & live-policy equivalence = NEEDS-HUMAN NH-3) recorded as rename_disposition in JSON and echoed in CSV and summary §4; ambiguous stale "REJECTED at content level" note replaced with scope-explicit wording (rejection applies ONLY to equivalence with the current local file — the historical rename hypothesis is NOT rejected)',
        'R324.2-C: scripts/r3241_correct.py made portable — repository and full-clone paths are CLI arguments (--repo, --full-clone) or environment variables (R324_REPO, R324_FULL_CLONE), no fixed /home/... paths; clean-clone deterministic invocation documented in docs/env1-migration-reconciliation/README.md; verified: two consecutive runs produce byte-identical artifacts; no claim that live-derived evidence is regenerable from the branch',
    ],
    'previous_rounds': {
        'r324.1': {
            'generated_utc': R3241_TS,
            'trigger': 'Chair R324 review — #152 comment 6743540641, verdict REVISE, bounded correction authorized',
            'receipt': '#103 comment 6746352380',
            'artifact_commit': 'b1f0b6e5ee684053e423ed75aeeee447ddaadc48',
            'changes': R3241_CHANGES,
        },
    },
}
mx['ledger_provenance_note'] = (
    'channel labels "CLI era" and "pipeline era" are INFERRED, consistent with the metadata pattern '
    '(21 entries with recorded statement arrays and populated created_by vs 59 entries with empty statements and NULL '
    'created_by); no independent CLI or pipeline audit record was captured. Version-history presence is recorded; '
    'SQL-content equality for the shared 59 is NOT verifiable from the ledger statements.')
mx['artifact_classification'] = (
    'forensic evidence package with helper scripts and recovered SQL — NOT a docs-only commit '
    '(no application source or canonical migration file was changed; see Chair R324 §7)')
mx['evidence_boundary'] = {
    'raw_captures': ('ledger metadata, statement batches, catalog rows, function provenance and manual-corpus '
                     'manifests are PROPOSER-HELD local files and are NOT committed to this branch; the committed '
                     'evidence is limited to the derived artifacts, the 21 recovered SQL annex files, the schema '
                     'fingerprint and the scripts. Outputs are therefore not independently reproducible from this '
                     'branch alone.'),
    'script_prerequisites': ('scripts/r324_*.py (the r324 inventory/parsing round) reference fixed /home/z/my-project/... '
                             'paths and read a service-role key from an external local secrets file (path recorded in '
                             'the scripts; key never printed or committed) — not runnable from a clean clone without '
                             'that environment. scripts/r3241_correct.py is PORTABLE (Chair R324.2-C): repository and '
                             'full-clone paths are CLI arguments (--repo, --full-clone) or environment variables '
                             '(R324_REPO, R324_FULL_CLONE); it reads committed artifacts and local git history only '
                             'and needs no secrets. Clean-clone deterministic invocation: '
                             'docs/env1-migration-reconciliation/README.md.'),
    'generator_determinism': ('rerunning scripts/r3241_correct.py on a clean clone of this branch reproduces '
                              'reconciliation_matrix.json, reconciliation_matrix.csv, decision-summary.md, README.md '
                              'and evidence-manifest.sha256 byte-identically (generation timestamps are pinned '
                              'constants; verified with a two-run byte-identity check before commit). This is '
                              'GENERATOR determinism over committed inputs — it does NOT make the live-derived '
                              'evidence independently reproducible: raw captures remain proposer-held and the '
                              'chair_probe_v1 contract remains UNVERIFIED.'),
    'read_channel_contract': ('the chair_probe_v1(q text) routine definition, security mode, owner/ACL and its '
                              'read-only enforcement contract were NOT captured in the committed evidence -> '
                              'UNVERIFIED in this record (Chair R324 §6).'),
    'manifest_scope': 'evidence-manifest.sha256 hashes COMMITTED branch files only — not the proposer-held raw captures.',
    'live_queries_in_r324_1_r324_2': 'NONE — every r324.1 and r324.2 correction derives from committed evidence and local git history only.',
}
md = mx['manual_drift']
md['scope_note'] = (
    'counts are objects UNMATCHED BY NAME-BASED PARSING in the enumerated source corpus (current root migration tree '
    'at fe9940a, the 64-file manual SQL corpus under apps/os-gateway/scripts/sql, and the 21 recovered ledger SQLs); '
    'they do NOT establish that every historical git blob or deployment source was searched, nor the creation time of '
    'an unmatched object. Indexes (158), policies (97) and triggers (15) are SEPARATE unattributed catalogue counts — '
    'parent-object relationships to the 22 tables are not established here. Parser limits: comment stripping is '
    'normalization-only (CRLF); alter-table column effects are not enumerated as objects; CHECK constraints, dynamic '
    'SQL inside DO blocks, DML/backfills and function-body changes are not compared; distinctive() drops names that '
    'occur in more than one migration, so a CREATE OR REPLACE migration can be 0/0 while its function name exists live.')
md['notes'] = redact(md.get('notes', ''))

# ---------- R324.2-A: source identity (Git blob OID vs SHA-256 digest) ----------
n_oid = 0
for r in rows:
    if r['row_type'] == 'LOCAL' and 'git_blob_sha256_placeholder' in r:
        oid = r.pop('git_blob_sha256_placeholder')
        r['git_blob_oid'] = oid                       # 40-hex Git OBJECT ID (SHA-1 object-hash algorithm)
        blob = git('cat-file', 'blob', oid, binary=True)
        assert isinstance(blob, bytes) and len(blob) > 0, oid
        r['content_sha256'] = hashlib.sha256(blob).hexdigest()  # true 64-hex SHA-256 of the raw blob content
        n_oid += 1
assert n_oid == 87, n_oid
mx['source_identity'] = {
    'git_blob_oid': ('40-hex Git OBJECT ID of the local file content at baseline ' + mx['baseline_main'][:7] +
                     ', obtained via git ls-tree. The repository uses the DEFAULT Git OBJECT-HASH ALGORITHM '
                     '(SHA-1, repository format 0), so git_blob_oid values are SHA-1 object identifiers — NOT '
                     'SHA-256 digests (the r324 field name ..._sha256_placeholder was a mislabel; renamed per '
                     'Chair R324.2-A).'),
    'content_sha256': ('true 64-hex SHA-256 digest of the raw blob content (git cat-file blob <git_blob_oid>), '
                       'added per LOCAL row and as a CSV column in r324.2 for unambiguous row-level source '
                       'identity.'),
    'applied_sql_sha256': ('REMOTE ledger rows only — the applied-SQL digest RECORDED IN THE REMOTE ledger '
                           '(proposer-held capture; the provenance of the digest is the ledger itself). Kept '
                           'DISTINCT from local-file identity; the after-normalization digest used for content '
                           'comparisons is a separate quantity recorded in rename-blobsearch-r3241.json '
                           '(after_norm_sha256) and rename_evidence.'),
}

# ---------- R324.2-B: rename/revision classification aligned (three-way disposition) ----------
RENAME_DISPOSITION = {
    'historical_applied_revision': (
        'CONTENT MATCH after the documented normalization (CRLF→LF; per-line trailing whitespace stripped; blank '
        f"lines dropped): the applied SQL of ledger 20260807001900 (after-norm sha256 "
        f"{RENAME_FACTS['applied_after_norm_sha256']}, {RENAME_FACTS['applied_after_norm_chars']} chars) equals the "
        f"introduction-state git blob {RENAME_FACTS['root_blob']} at {RENAME_FACTS['introduced_commit']} "
        f"({RENAME_FACTS['introduced_commit_utc']}, \"{RENAME_FACTS['introduced_commit_subject']}\") and its "
        'nested-mirror copy — exhaustive search 3,231 blobs / 43 refs (rename-blobsearch-r3241.json). '
        'NOT rejected — CONFIRMED.'),
    'current_tracked_successor': (
        'LATER REVISION, NOT content-equivalent to the applied revision: commits '
        f"{RENAME_FACTS['later_unapplied_revisions'][0]['commit']} ({RENAME_FACTS['later_unapplied_revisions'][0]['utc']}) and "
        f"{RENAME_FACTS['later_unapplied_revisions'][1]['commit']} ({RENAME_FACTS['later_unapplied_revisions'][1]['utc']}) "
        'revised the file after the applied revision and were never applied under this version; the current tracked '
        f"file is raw-byte identical to the {RENAME_FACTS['later_unapplied_revisions'][1]['commit'][:7]} blob "
        f"(similarity applied-vs-current {RENAME_FACTS['similarity_applied_vs_current']})."),
    'migration_effect_live_policy_equivalence': (
        'NOT ESTABLISHED — still needs SEPARATE verification (NEEDS-HUMAN, NH-3): live RLS reflects the Sprint-E '
        'introduction revision; accept-live vs gated re-derive from the current local file is an owner/Chair '
        'decision. No live-policy equivalence claim is made or implied.'),
}
for r in rows:
    if r['row_type'] == 'LOCAL' and r['version'] == '20260807100000':
        r['local_only_class'] = 'MATCHED-RENAMED-REVISION-DELTA'  # was RENAME-CONTENT-MISMATCH (Chair R324.2-B)
        r['rename_disposition'] = RENAME_DISPOSITION
        r['disposition'] += (' Three-way disposition (r324.2): historical applied revision = content match after '
                             'normalization; current tracked successor = later revision, NOT content-equivalent; '
                             'migration-effect / live-policy equivalence = still needs separate verification '
                             '(NH-3). The historical rename hypothesis is NOT rejected — only equivalence with '
                             'the current local file was (R296-ENV §2 rejection scope clarified in r324.2).')
        r['r3242_corrections'] = [
            'R324.2-B: class RENAME-CONTENT-MISMATCH renamed to MATCHED-RENAMED-REVISION-DELTA; three-way disposition recorded explicitly',
        ]
    if r['row_type'] == 'MAPPING' and '20260807001900' in r.get('version', ''):
        r['notes'] = ('R296-ENV §2 candidate hypothesis rejected ONLY as equivalence with the CURRENT local file '
                      '(the tracked successor is two revisions later); the historical rename attribution — applied '
                      'SQL = introduction-state revision after the documented normalization — is CONFIRMED '
                      '(r324.1 exhaustive blob search; rejection scope clarified in r324.2).')
        r['rename_disposition'] = RENAME_DISPOSITION
        r['r3242_corrections'] = [
            'R324.2-B: ambiguous stale "REJECTED at content level" note replaced with scope-explicit wording; three-way disposition recorded',
        ]
mx['rename_evidence']['r3242_correction'] = {
    'classification': 'RENAME-CONTENT-MISMATCH renamed to MATCHED-RENAMED-REVISION-DELTA (JSON row local_only_class, CSV column, summary §3)',
    'three_way_disposition': RENAME_DISPOSITION,
    'rejected_scope': ('the R296-ENV §2 "REJECTED at content level" note applied ONLY to equivalence with the '
                       'CURRENT local file; the historical rename hypothesis (applied SQL = introduction-state '
                       'revision) is CONFIRMED, not rejected'),
}

# ---------- write corrected matrix ----------
with open(f'{REPO}/{ART}/reconciliation_matrix.json', 'w') as f:
    json.dump(mx, f, indent=1)

# ---------- CSV ----------
# lineterminator='\n': the repo .gitattributes enforces eol=lf, so the committed
# artifact is LF-only; writing LF keeps the working tree byte-identical to a
# fresh checkout (plain csv.writer would emit CRLF).
with open(f'{REPO}/{ART}/reconciliation_matrix.csv', 'w', newline='') as f:
    w = csv.writer(f, lineterminator='\n')
    w.writerow(['row_type', 'version', 'name', 'set/ledger', 'local_only_class', 'disposition',
                'content_equality', 'live_evidence', 'created_by', 'git_blob_oid', 'content_sha256',
                'applied_sql_sha256', 'notes'])
    for r in rows:
        w.writerow([r.get('row_type'), r.get('version'), r.get('name'),
                    r.get('set') or ('shared' if r.get('in_remote_ledger') else 'local-only') if r.get('row_type') == 'LOCAL' else r.get('set', ''),
                    r.get('local_only_class', ''), redact(r.get('disposition', '')),
                    r.get('content_equality', ''), r.get('live_evidence', ''),
                    redact(r.get('ledger_created_by') or ''),
                    r.get('git_blob_oid', ''), r.get('content_sha256', ''),
                    r.get('applied_sql_sha256', ''),
                    redact(r.get('notes', ''))])

# ---------- decision summary ----------
dr = md
n_shared = sum(1 for r in rows if r['row_type'] == 'LOCAL' and r.get('in_remote_ledger'))
annex_matches = {fn: e['content_matches_in_reachable_git'] for fn, e in an['entries'].items()}
n_no_source = sum(1 for m in annex_matches.values() if not m)
pos_examples = ', '.join(f"{r['version']} {r['live_evidence']}" for r in rows
                         if r.get('local_only_class') == 'POSITIVE-NAME-PRESENCE' and r['live_evidence'].split('/')[0] == r['live_evidence'].split('/')[1])

summary = f"""# ENV-1 Migration Reconciliation — Decision Summary (r324.2 corrected)

**Classification (Chair R324 §7):** forensic evidence package with helper scripts and recovered SQL — not a docs-only commit. No application source or canonical migration file is changed by the r324, r324.1 or r324.2 commits.
**Executor:** Z / GLM (proposer seat, session web-11bb209e). **Assignment chain:** Chair R318-NEXT (#152/6736518948) → r324 artifact → Chair R324 review REVISE (#152/6743540641) → r324.1 correction (receipt #103/6746352380) → Chair R324.1 re-review REVISE / NOT PASS (#152/6746510190) → this bounded r324.2 correction (A/B/C). Single correction, then stop for Chair re-verification.
**Baseline:** `main@{mx['baseline_main']}` (unchanged by r324/r324.1/r324.2; branch-only commits). **Remote project:** Supabase `{mx['remote_project_ref']}`, PostgreSQL {fp['pg_version'].split(',')[0]}.
**Captures:** 2026-11-09T14:00–14:19Z via the read-only `chair_probe_v1` SELECT channel (see §7 — its enforcement contract is UNVERIFIED in the committed record). **r324.1/r324.2 ran NO new live query**; every correction below derives from committed evidence and local git history.
**Boundaries honored (unchanged hard stops):** no migration repair / db push / db reset / DDL / DML / seed / project creation / cost / secrets / staging / production / deployment; no local replay (gated); #152 remains open NOT PASS pending Chair re-verification.

---

## 0. Correction register — r324.1 (Chair R324) and r324.2 (Chair R324.1 re-review)

| Chair R324 item | Correction applied |
|---|---|
| §1 local-only arithmetic | 28 rows re-split: **12 negative parsed-object / 6 parser-indeterminate / 9 positive distinctive-name / 1 rename** (was 18 "not deployed" / 10 "live" with the six 0/0 rows and the rename row conflated in). No 0/0 row is called "not deployed". Per-effect fingerprint evidence attached to each of the six (§3 below). |
| §2 denominators | Both measures now defined and recorded per consolidation file (all-parsed vs distinctive); the receipt's `20261103000001` "2/2" is corrected to *signature-level presence, body equivalence UNKNOWN*. |
| §3 parser scope / Layer-0 | "No source anywhere" narrowed to *unmatched by name-based parsing in the enumerated source corpus*; 158 indexes / 97 policies / 15 triggers listed as separate unattributed catalogue counts; pre-ledger timing inference removed. |
| §4 rename claim | **Withdrawn and corrected:** the exhaustive blob search (3,231 blobs, 43 refs, method in `rename-blobsearch-r3241.json`) attributes the applied SQL to the file's introduction-state blob at `d1e6a6c845` — the r324 comparison had covered only three later states. "Byte-identical (normalized)" replaced by precise raw-byte vs after-normalization statements. |
| §5 provenance labels | Channel labels marked INFERRED (metadata-pattern-consistent); personal email redacted from all corrected material (matrix, CSV, this summary, annex headers). |
| §6 evidence boundary | Raw captures declared proposer-held and not committed; script prerequisites recorded; `chair_probe_v1` contract marked UNVERIFIED; manifest scope stated. |
| §7 classification / safety | This header + `recovered-applied-sql/README.md` (forensic-only, never executable, never copy into `supabase/migrations` without a separate authorized work order). |
| **R324.2-A** source identity | `git_blob_sha256_placeholder` (40-hex Git blob OBJECT IDs, SHA-1 object-hash algorithm) renamed `git_blob_oid`; algorithm stated in the matrix `source_identity` block; true 64-hex `content_sha256` added per LOCAL row; both added as CSV columns; `applied_sql_sha256` kept distinct (remote-ledger recorded digest, proposer-held capture). |
| **R324.2-B** rename classification | Class renamed `RENAME-CONTENT-MISMATCH` → `MATCHED-RENAMED-REVISION-DELTA`; explicit three-way disposition recorded as `rename_disposition` (JSON), in the CSV disposition text and in §4 below; ambiguous stale "REJECTED at content level" note replaced with scope-explicit wording (rejection = equivalence with the CURRENT local file ONLY; the historical rename hypothesis is NOT rejected). |
| **R324.2-C** portability / determinism | `scripts/r3241_correct.py` paths are now CLI args / env vars (`--repo`, `--full-clone`, `R324_REPO`, `R324_FULL_CLONE`); clean-clone deterministic invocation documented in `README.md`; verified: two consecutive runs produce byte-identical artifacts; no claim that live-derived evidence is regenerable from the branch. |

## 1. Fresh inventory (unchanged from r324; re-stated for completeness)

87 root `supabase/migrations` files; nested mirror blob-identical (0 divergent files); 80 remote ledger entries; 59 shared / 28 local-only / 21 remote-only; no duplicate versions; `supabase/seed.sql` still ABSENT while seed config remains enabled (NH-5).

## 2. Ledger provenance split (labels INFERRED — see caveat)

| Group (inferred from metadata pattern) | Entries | statements[] | created_by | Reading |
|---|---|---|---|---|
| "CLI-era" pattern: 2026-05-19 → 06-01 + 20260807001900 | 21 | full applied SQL recorded (1 per entry) | owner identity populated (redacted) | consistent with genuine Supabase-CLI applications from sources never committed — INFERRED, no CLI audit record captured |
| "pipeline-era" pattern: 2026-07-30 → 10-26 | 59 | all empty | NULL | consistent with the exec_sql + manual-INSERT pipeline — INFERRED; the ledger records NO SQL content for 59/80 entries |

Version-history presence is recorded; SQL-content equality for the shared 59 is NOT verifiable from the ledger statements (NH-1). For the 21 recovered entries, r324.1 content-searched every reachable git blob (`annex-scan-r3241.json`): **{n_no_source} of 21 have zero content matches** in all 3,231 reachable blobs — MISSING FROM SOURCE is now content-verified, not just path-level; the one exception is `20260807001900` (§4 below).

## 3. Local-only 28 — corrected split with per-effect evidence

| Class | Count | Meaning |
|---|---|---|
| NEGATIVE-PARSED-OBJECT (0/N, N>0) | {n_neg} | all distinctive creation objects absent from live catalog — name-based evidence for the parsed objects only, not proof of no effect |
| PARSER-INDETERMINATE (0/0) | {n_indet} | no distinctive creation object parsed — disposition from per-effect evidence below |
| POSITIVE-NAME-PRESENCE (P/Q) | {n_pos} | ≥1 distinctive object name present live with NO ledger entry — name-level; function-name presence ≠ body equivalence |
| MATCHED-RENAMED-REVISION-DELTA | {n_rename} | see §4 — three-way disposition (historical applied revision matched / current successor = later revision / live-policy equivalence NEEDS-HUMAN) |

Per-effect evidence for the six parser-indeterminate rows (from the committed schema fingerprint — assertions verified by `scripts/r3241_correct.py`):

- **20260814000005_rebac_and_storage_rls:** `orders.farmer_id` ABSENT from live public columns; policy "Farmer reads orders" ABSENT from live policies → negative column+policy-level evidence for the public-schema effects; **storage-schema effects UNKNOWN** (fingerprint covers public only).
- **20260825000005_encrypt_bank_fields:** `farmers.bank_account_number_encrypted`, `bank_ifsc_encrypted`, `bank_fields_key_version` all ABSENT; plaintext `bank_account_number`/`bank_ifsc_code` still PRESENT → negative column-level evidence.
- **20260825000006_encrypt_voice_keys:** `symmetric_key_encrypted`, `symmetric_key_version` ABSENT; plaintext `symmetric_key` PRESENT → negative column-level evidence.
- **20261020000000_products_stock_flag_backfill:** DML-only UPDATE — data state invisible to a schema fingerprint → **UNKNOWN / NEEDS-HUMAN**.
- **20261103000000_wo_d_partially_refunded_state:** CHECK constraint `orders_payment_status_allowed` not represented in the fingerprint → **UNKNOWN / NEEDS-HUMAN** (the `payment_status` column itself is PRESENT but created by earlier migrations — not probative).
- **20261103000001_wo_d_cod_release_lane:** both function signatures PRESENT live (`find_releaseable_orders(p_limit integer)`, `release_escrow_for_order(p_order_id uuid, p_threshold bigint)`) → positive name/signature-level presence; **CREATE OR REPLACE body equivalence UNKNOWN**.

Positive-name rows include {pos_examples} (full list in the matrix). Consolidation-group files carry both measures (§5).

## 4. Rename / divergence row — corrected attribution (r324.1)

`20260807000000_harden_rls_policies.sql` timeline (all facts git-verified; hashes after the stated normalization):

1. **{RENAME_FACTS['introduced_commit_utc']}** — `{RENAME_FACTS['introduced_commit'][:10]}` ("fix(sprint-e): … RLS hardening …") introduces the file; root blob `{RENAME_FACTS['root_blob'][:10]}` + nested-mirror copy `{RENAME_FACTS['mirror_blob']}…`.
2. **{RENAME_FACTS['ledger_version_timestamp']}** — remote ledger entry `20260807001900` (created_by: owner identity populated) applies EXACTLY that revision — after-norm sha256 `{RENAME_FACTS['applied_after_norm_sha256'][:16]}…`, {RENAME_FACTS['applied_after_norm_chars']} chars — **{RENAME_FACTS['gap_commit_to_ledger']} after the commit**.
3. **{RENAME_FACTS['later_unapplied_revisions'][0]['utc']}** — `{RENAME_FACTS['later_unapplied_revisions'][0]['commit'][:10]}` revises the file (never applied under this version).
4. **{RENAME_FACTS['later_unapplied_revisions'][1]['utc']}** — `{RENAME_FACTS['later_unapplied_revisions'][1]['commit'][:10]}` fixes quote syntax (never applied). The current local file is **raw-byte identical** to this blob (equal sha256 before and after normalization — r324's "byte-identical (normalized)" was imprecise; both hold).
5. **{RENAME_FACTS['rename_commit_utc']}** — `{RENAME_FACTS['rename_commit'][:10]}` renames to `20260807100000` (timestamp-collision fix).

**r324 claim withdrawn:** "the applied variant matches NO git blob state" — the r324 comparison covered only the current local file, `bfe32a4` and `5d069bb`, missing the oldest state. The exhaustive search (3,231 blobs, 43 refs) finds exactly two content matches after normalization: the introduction-state root blob and its nested-mirror copy. **Residual divergence (unchanged conclusion, now attributed):** live RLS is the Sprint-E revision; the current local file is two revisions later (similarity applied-vs-current {RENAME_FACTS['similarity_applied_vs_current']}) → accept-live vs gated re-derive remains NEEDS-HUMAN (NH-3).

**Three-way disposition (r324.2, Chair R324.2-B; recorded verbatim as `rename_disposition` in the matrix JSON):**

- **Historical applied revision** — CONTENT MATCH after the documented normalization (CRLF→LF; per-line trailing whitespace stripped; blank lines dropped): the applied SQL of ledger `20260807001900` equals the introduction-state git blob `{RENAME_FACTS['root_blob']}` at `{RENAME_FACTS['introduced_commit']}` ({RENAME_FACTS['introduced_commit_utc']}) and its nested-mirror copy. NOT rejected — CONFIRMED.
- **Current tracked successor `20260807100000`** — LATER REVISION, NOT content-equivalent to the applied revision (`5d069bb` + `bfe32a4` unapplied; raw-byte identical to the `bfe32a4` blob; similarity applied-vs-current {RENAME_FACTS['similarity_applied_vs_current']}).
- **Migration effect / live-policy equivalence** — NOT ESTABLISHED; still needs separate verification (NEEDS-HUMAN, NH-3). Live RLS = Sprint-E introduction revision; accept-live vs gated re-derive is an owner/Chair decision. No equivalence claim is made or implied.

Scope clarification (Chair R324.2-B): the historical rename hypothesis is NOT rejected. The r324-era "REJECTED at content level" note on the mapping row applied only to equivalence with the current local file and is replaced accordingly in the matrix and CSV.

## 5. Consolidation group — both measures, reconciled

Of the 7 canonical files `20260818100000..06`, only `…100000` and `…100002` have ledger entries. Live-object evidence per file, both measures (definitions in the matrix `measure_definitions`):

| File | all parsed creation objects | distinctive objects | ledger |
|---|---|---|---|
| 20260818100000 | 7/7 | (shared row) | recorded |
| 20260818100001 | 14/22 | 9/17 | NOT recorded |
| 20260818100002 | 5/7 | (shared row) | recorded |
| 20260818100003 | 1/8 | 1/2 | NOT recorded |
| 20260818100004 | 7/8 | 4/5 | NOT recorded |
| 20260818100005 | 0/13 | 0/13 | NOT recorded |
| 20260818100006 | 4/12 | 3/11 | NOT recorded |

The r324 summary quoted the first measure and the matrix the second without defining either — reconciled here. Either way, 5 of 7 files have no ledger entry while `docs/consolidation/prod-vs-consolidated-diff.md` claims full reconciliation → applied-and-unrecorded or partially applied (NH-2). Name-level evidence only; function-name presence is not body equivalence.

## 6. Manual drift register (scope-narrowed)

| Class | Count | Reading |
|---|---|---|
| Tables unmatched by name-based parsing in the enumerated corpus | {len(dr['tables_unattributed'])} | creation time NOT established by this evidence |
| plpgsql/sql functions unmatched (same method) | {len(dr['functions_unattributed'])} | idem |
| Functions = evidence-pipeline objects | {len(dr['functions_evidence_pipeline'])} | `chair_probe_v1`, `exec_sql` — disclosed manual objects from prior evidence rounds |
| Indexes (separate catalogue count) | {len(dr['indexes_unattributed'])} | parent-object relationships not established |
| Policies (separate catalogue count) | {len(dr['policies_unattributed'])} | idem |
| Triggers (separate catalogue count) | {len(dr['triggers_unattributed'])} | idem |

Enumerated corpus: current root migration tree at `{mx['baseline_main'][:7]}`, the 64-file manual SQL corpus (`apps/os-gateway/scripts/sql`), and the 21 recovered ledger SQLs. The parser is regex-based with documented limits (see matrix `manual_drift.scope_note`); claims are scoped to what it can support. 145 C-language + 4 internal catalogue entries are platform/extension builtins (not drift).

## 7. Evidence boundary and reproducibility (Chair R324 §6)

- **Raw captures are proposer-held and NOT committed** (ledger metadata, statement batches, catalog rows, function provenance, manual-corpus manifests). The committed evidence is limited to: the derived artifacts (this summary, matrix, fingerprint), the 21 recovered SQL annex files, and the scripts. **The outputs are not independently reproducible from this branch alone.**
- **Script prerequisites:** `scripts/r324_*.py` (r324 inventory/parsing round) use fixed `/home/z/my-project/...` paths and read a service-role key from an external local secrets file (never printed or committed) — not runnable from a clean clone without that environment. `scripts/r3241_correct.py` is PORTABLE (Chair R324.2-C): repository and full-clone paths are CLI arguments (`--repo`, `--full-clone`) or environment variables (`R324_REPO`, `R324_FULL_CLONE`); it reads committed artifacts and local git history only, no secrets. `r3241_blobsearch.py` / `r3241_annexscan.py` read committed data plus a local full clone (methods embedded in their JSON outputs). See `README.md` for the clean-clone deterministic invocation and the two-level reproducibility statement.
- **Generator determinism (verified):** rerunning `scripts/r3241_correct.py` on a clean branch clone reproduces the matrix, CSV, this summary, `README.md` and the manifest byte-identically (generation timestamps are pinned constants; two-run byte-identity check performed before commit). Generator determinism over committed inputs is distinct from evidential reproducibility — the live-derived inputs remain proposer-held, so the classifications are NOT independently re-derivable from the branch.
- **`chair_probe_v1(q text)` read-only enforcement contract: UNVERIFIED** — its definition, security mode, owner and ACL were not captured. The channel is the same one used by prior evidence rounds, but no committed artifact proves the RPC enforces SELECT-only.
- **Manifest scope:** `evidence-manifest.sha256` hashes committed branch files only.
- **No new live query was run for r324.1 or r324.2.** The exhaustive blob/annex searches ran against a local full clone (methods embedded in their JSON outputs).

## 8. Schema fingerprint (unchanged)

`schema_fingerprint_sha256 = {fp['schema_fingerprint_sha256']}` over sorted canonical lists captured {fp['captured_utc']}: {len(fp['components']['public_columns'])} public columns, {len(fp['components']['public_tables'])} tables, {len(fp['components']['public_indexes'])} indexes, {len(fp['components']['public_policies'])} policies, {len(fp['components']['public_function_signatures'])} function signatures, {len(fp['components']['public_triggers'])} triggers. State equality, distinct from history equality.

## 9. NEEDS-HUMAN register (decisions only the owner/Chair can make; none executed)

1. **NH-1** shared-59 content equality: accept history-level equality or commission an owner-side statement-history export.
2. **NH-2** consolidation 5-of-7 ledger gap: verify and decide ledger repair vs accept (repair forbidden to Z here).
3. **NH-3** applied variant of `20260807001900` — **now attributed** to the introduction-state blob (`d1e6a6c845`): decide whether the live Sprint-E RLS state is accepted as-is or re-derived from the current local file in a gated rebuild.
4. **NH-4** unattributed catalogue objects ({len(dr['tables_unattributed'])} tables, {len(dr['functions_unattributed'])} functions, {len(dr['indexes_unattributed'])} indexes, {len(dr['policies_unattributed'])} policies, {len(dr['triggers_unattributed'])} triggers — unmatched by name-based parsing in the enumerated corpus): owner-side source recovery or adopt-and-document.
5. **NH-5** seed policy: `db.seed.enabled = true` with absent `supabase/seed.sql` — reviewed synthetic local-only fixture vs disable.
6. **NH-6** canonical workdir: root vs nested mirror remain blob-identical duplicates; owner-reviewed consolidation PR pending.
7. **NH-7** clean-from-zero replay in disposable PG17 (definitive falsifier for every disposition) — gated behind WO-0/WO-1 approvals; NOT executed.

---

**Prepared (r324.2):** {now} · **Generator:** `scripts/r3241_correct.py` — one deterministic pass over the r324 base @ `{BASE[:7]}` applying r324.1 (generated {R3241_TS}) + r324.2 · **Correction of:** r324.1 artifact @ `b1f0b6e` · **Stop:** single bounded r324.2 correction; #152 remains open, NOT PASS, pending Chair re-verification.
"""
with open(f'{REPO}/{ART}/decision-summary.md', 'w') as f:
    f.write(summary)

# ---------- README (artifact index, reproducibility, clean-clone invocation) ----------
readme = f"""# ENV-1 Migration Reconciliation — forensic evidence package (r324.2)

**Classification (Chair R324 §7):** forensic evidence package with helper scripts and recovered SQL — NOT a docs-only commit. Baseline `main@{mx['baseline_main']}`; the derived artifacts are produced by `scripts/r3241_correct.py`, which applies the r324.1 (Chair R324, #152/6743540641) and r324.2 (Chair R324.1 re-review, #152/6746510190) corrections in ONE deterministic pass over the r324 base artifacts @ `{BASE[:7]}`. Read-only: nothing in this directory performs or authorizes a live query, migration repair, replay, staging or deployment.

## Contents

- `decision-summary.md` — corrected decision summary (r324.2), incl. the NEEDS-HUMAN register
- `reconciliation_matrix.json` / `reconciliation_matrix.csv` — 169-row ledger ↔ source ↔ live reconciliation matrix
- `schema_fingerprint.json` — committed live-catalog fingerprint capture (captured output; capture itself proposer-held)
- `rename-blobsearch-r3241.json` — exhaustive reachable-blob search behind the rename attribution (3,231 blobs / 43 refs, method embedded)
- `annex-scan-r3241.json` — content search of the 21 recovered ledger SQLs over all reachable blobs
- `recovered-applied-sql/` — 21 forensic copies of ledger-recorded SQL + safety README (never executable; see its README)
- `evidence-manifest.sha256` — sha256 manifest over the committed files in this directory and the r324/r324.1 scripts

## Source identity fields (Chair R324.2-A)

- `git_blob_oid` — 40-hex Git OBJECT ID (SHA-1 object-hash algorithm, `git ls-tree`) of the local file content at baseline; NOT a SHA-256 digest.
- `content_sha256` — true 64-hex SHA-256 digest of the raw blob content (`git cat-file blob <git_blob_oid>`).
- `applied_sql_sha256` — the digest RECORDED IN THE REMOTE ledger for CLI-era entries (proposer-held capture); kept distinct from local-file identity. The after-normalization digest used for content comparisons is a separate quantity (`rename-blobsearch-r3241.json` `after_norm_sha256`).

## Reproducibility — two distinct levels

1. **Generator determinism (this branch).** Rerunning the generator on a clean clone reproduces the committed derived artifacts byte-identically (timestamps are pinned constants):

```bash
# after cloning and checking out docs/env1-migration-reconciliation-r324:
python3 scripts/r3241_correct.py --repo . --full-clone .
git status --porcelain docs/env1-migration-reconciliation scripts   # -> empty: byte-identical to the committed artifacts
```

Equivalent environment-variable form: `R324_REPO=. R324_FULL_CLONE=. python3 scripts/r3241_correct.py`. `--full-clone` may point at any clone containing the branch's full history — a branch clone always does, so `--full-clone .` is normally correct. Verified before commit: two consecutive runs produced byte-identical artifacts.

2. **Evidential reproducibility: NOT available from this branch.** The live-catalog/ledger inputs behind the classifications (raw catalog rows, statement batches, ledger metadata, function provenance, manual-corpus manifests) are PROPOSER-HELD and not committed, and the `chair_probe_v1` read-only enforcement contract is UNVERIFIED. The generator re-derives the committed artifacts from committed inputs; it does NOT re-observe the live database. Nothing here authorizes a live query, migration repair, clean replay, staging creation or deployment.

## Determinism statement

The generator reads the ORIGINAL r324 artifacts from git (`{BASE[:7]}`) and applies r324.1 + r324.2 in one pass — it is idempotent by construction, and rerunning it can never drift from the committed state (verified with a two-run byte-identity check before commit).

## Safety

`recovered-applied-sql/README.md` governs the recovered SQL annex: forensic-only, never executable, never copied into `supabase/migrations` without a separate authorized work order.
"""
with open(f'{REPO}/{ART}/README.md', 'w') as f:
    f.write(readme)

# ---------- manifest over committed branch files ----------
import os
manifest = []
for root, _, files in os.walk(f'{REPO}/{ART}'):
    for fn in sorted(files):
        p = os.path.join(root, fn)
        if fn == 'evidence-manifest.sha256':
            continue
        h = hashlib.sha256(open(p, 'rb').read()).hexdigest()
        manifest.append((h, os.path.relpath(p, REPO)))
for fn in sorted(os.listdir(f'{REPO}/scripts')):
    if fn.startswith(('r324_', 'r3241_')) and fn.endswith('.py'):
        p = f'{REPO}/scripts/{fn}'
        h = hashlib.sha256(open(p, 'rb').read()).hexdigest()
        manifest.append((h, f'scripts/{fn}'))
with open(f'{REPO}/{ART}/evidence-manifest.sha256', 'w') as f:
    for h, p in sorted(manifest, key=lambda x: x[1]):
        f.write(f'{h}  {p}\n')

print(f'local-only split: {n_neg} negative / {n_indet} indeterminate / {n_pos} positive / {n_rename} rename')
print(f'annex content-verified no-source: {n_no_source}/21 | rename attributed: 20260807001900')
print(f'matrix rows: {len(rows)} | git_blob_oid/content_sha256 added to {n_oid} LOCAL rows | manifest entries: {len(manifest)}')
print('corrected artifacts written (r324.1 + r324.2 deterministic pass)')
