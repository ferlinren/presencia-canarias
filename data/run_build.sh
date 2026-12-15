#!/bin/bash
# Runs build_v2.sql (or $SQLFILE) statement by statement (separator: a line "-- @@"), stripping comment lines
# because `carto sql job` fails when the SQL starts with "--".
# Usage: HOME=<isolated carto home> ./run_build.sh [first_statement_number]   (1-based, to resume)
set -e
DIR="$(cd "$(dirname "$0")" && pwd)"
START=${1:-1}
python3 -I - "$DIR/${SQLFILE:-build_v2.sql}" "$START" <<'PY'
import re, subprocess, sys, tempfile, os
sql = open(sys.argv[1]).read()
start = int(sys.argv[2])
parts = [p for p in re.split(r'^-- @@\s*$', sql, flags=re.M)]
for n, p in enumerate(parts, 1):
    body = '\n'.join(l for l in p.splitlines() if not l.strip().startswith('--')).strip()
    if n < start or not body:
        continue
    print(f'--- statement {n}: {body[:70]!r}', flush=True)
    with tempfile.NamedTemporaryFile('w', suffix='.sql', delete=False) as f:
        f.write(body); name = f.name
    r = subprocess.run(['carto', 'sql', 'job', 'carto_dw', '--file', name], capture_output=True, text=True)
    os.unlink(name)
    print((r.stdout + r.stderr).strip()[-400:])
    if r.returncode != 0:
        sys.exit(f'statement {n} failed')
PY
