#!/usr/bin/env bash
# Runs the schema, seed and permission (RLS) tests against a scratch Postgres
# database. Needs psql and a Postgres 15+ server you can create databases on.
#   PGHOST=localhost PGUSER=postgres ./scripts/test-db.sh
set -euo pipefail
cd "$(dirname "$0")/.."
DB="${TEST_DB:-ravenfall_test}"
psql -q -d postgres -c "drop database if exists $DB" -c "create database $DB"
psql -q -d "$DB" -v ON_ERROR_STOP=1 \
  -f supabase/tests/supabase_stub.sql \
  -f supabase/migrations/20261220000000_init.sql \
  -f supabase/seed.sql
out="$(psql -d "$DB" -tA -v ON_ERROR_STOP=1 -f supabase/tests/rls_test.sql 2>&1)" || { echo "$out" | grep -E 'PASS|FAIL|ERROR'; exit 1; }
echo "$out" | grep -E 'PASS|FAIL|ALL TESTS'
psql -q -d postgres -c "drop database $DB"
