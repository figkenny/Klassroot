#!/usr/bin/env bash
# Runs every test while recording the database queries, then lists the Firestore indexes that are missing.
#   bash scripts/findIndexes.sh [--write]
set -e
E=/opt/npm-tools/node_modules/.bin/esbuild
export QLOG=$(mktemp)
for f in firebase/test/*.test.ts; do
  t=$(basename "$f" .test.ts)
  NODE_PATH=/opt/npm-tools/node_modules $E "$f" --bundle --platform=node --format=esm --alias:superjson=./firebase/test/shims/superjson.ts --alias:bcryptjs=./firebase/test/shims/bcryptjs.ts --alias:jose=./firebase/test/shims/jose.ts --outfile=/tmp/q_$t.mjs --log-level=error
  node --import ./scripts/queryLogPreload.mjs /tmp/q_$t.mjs > /dev/null 2>&1 || echo "(test $t failed)"
done
wc -l < "$QLOG"
python3 scripts/staticQueries.py >> "$QLOG"   # plus the queries in the source that no test runs
python3 scripts/needIndexes.py "$QLOG" "$@"
