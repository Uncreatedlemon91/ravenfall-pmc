#!/usr/bin/env bash
# Runs every migration, the seed, and the permission tests against a scratch
# Postgres database. Needs psql and a Postgres 15+ server you can create
# databases on, e.g.:  PGHOST=localhost PGUSER=postgres ./scripts/test-db.sh
set -euo pipefail
cd "$(dirname "$0")/.."
DB="${TEST_DB:-ravenfall_test}"
psql -q -d postgres -c "drop database if exists $DB" -c "create database $DB" 2>/dev/null
args=(-f supabase/tests/supabase_stub.sql)
for m in supabase/migrations/*.sql; do args+=(-f "$m"); done
psql -q -d "$DB" -v ON_ERROR_STOP=1 "${args[@]}" -f supabase/seed.sql
status=0
for t in rls_test applications_test records_test ops_test attendance_test engagement_test staff_test notices_test member_tools_test leader_tools_test comms_test net_members_test; do
  out="$(psql -d "$DB" -tA -v ON_ERROR_STOP=1 -f "supabase/tests/$t.sql" 2>&1)" || status=1
  echo "$out" | grep -E 'PASS|FAIL|ERROR|ALL .*PASSED' | sed -E 's/^psql:[^ ]+ //; s/^NOTICE: +//'
  [ "$status" -eq 0 ] || break
done
psql -q -d postgres -c "drop database $DB"
exit $status
