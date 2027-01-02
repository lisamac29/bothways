#!/usr/bin/env bash
# Runs the migration and the privacy tests against a plain local Postgres.
# local-auth-stub.sql stands in for Supabase's auth schema and roles.
# Usage: PGHOST=... PGPORT=... PGUSER=postgres ./supabase/tests/run.sh
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
db="bothways_test"
psql -X -q -c "drop database if exists $db" -c "create database $db"
psql -X -q -d "$db" -f "$here/local-auth-stub.sql" 2>/dev/null
psql -X -q -d "$db" -v ON_ERROR_STOP=1 -f "$here/../migrations/0001_init.sql"
psql -X -q -d "$db" -v ON_ERROR_STOP=1 -f "$here/../migrations/0003_testers.sql"
# The privacy rules are tested as they'll be once Bothways is open to everyone; testers.test.sql then tests the limit.
psql -X -q -d "$db" -v ON_ERROR_STOP=1 -c "update private.access set testers_only = false"
psql -X -q -d "$db" -A -t -f "$here/rls.test.sql" | grep -E "ALL TESTS PASSED|^f$"
out="$(psql -X -q -d "$db" -v ON_ERROR_STOP=1 -A -t -f "$here/testers.test.sql")"
if grep -q '^f$' <<<"$out" || ! grep "TESTERS: ALL TESTS PASSED" <<<"$out"; then echo "$out"; echo "TESTERS: FAILED"; exit 1; fi
