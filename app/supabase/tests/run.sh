#!/usr/bin/env bash
# Runs the migrations, then the privacy and payment tests, against a plain local Postgres.
# local-auth-stub.sql stands in for Supabase's auth schema and roles.
# Usage: PGHOST=... PGPORT=... PGUSER=postgres ./supabase/tests/run.sh
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
db="bothways_test"
psql -X -q -c "drop database if exists $db" -c "create database $db"
psql -X -q -d "$db" -f "$here/local-auth-stub.sql" 2>/dev/null
for m in "$here"/../migrations/*.sql; do psql -X -q -d "$db" -v ON_ERROR_STOP=1 -f "$m"; done
for t in rls payments; do
  out="$(psql -X -q -d "$db" -A -t -f "$here/$t.test.sql")"
  if grep -qE '(^|\|)f(\||$)' <<<"$out" || ! grep -q "ALL TESTS PASSED" <<<"$out"; then
    echo "$out"; echo "$t: FAILED"; exit 1
  fi
  echo "$t: ALL TESTS PASSED"
done
