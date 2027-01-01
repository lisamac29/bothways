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
psql -X -q -d "$db" -A -t -f "$here/rls.test.sql" | grep -E "ALL TESTS PASSED|^f$" 
