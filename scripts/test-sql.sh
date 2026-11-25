#!/usr/bin/env bash
# Spins up a throwaway Postgres, stubs the bits of Supabase the migration
# relies on (auth.users, auth.uid(), anon/authenticated roles), applies the
# core migration + generated seed, then runs supabase/tests/*.sql.
set -euo pipefail
cd "$(dirname "$0")/.."

PGBIN=${PGBIN:-$(ls -d /usr/lib/postgresql/*/bin 2>/dev/null | sort -V | tail -1)}
DIR=$(mktemp -d)
PORT=${PGPORT_TEST:-54329}
AS=()
if [ "$(id -u)" = 0 ]; then AS=(runuser -u postgres --); chown postgres "$DIR"; fi
trap '"${AS[@]}" "$PGBIN/pg_ctl" -D "$DIR/data" stop -m immediate >/dev/null 2>&1 || true; rm -rf "$DIR"' EXIT

"${AS[@]}" "$PGBIN/initdb" -D "$DIR/data" -U postgres -A trust >/dev/null
"${AS[@]}" "$PGBIN/pg_ctl" -D "$DIR/data" -o "-p $PORT -k $DIR -c listen_addresses=''" -l "$DIR/data/log" start >/dev/null
PSQL=(psql -h "$DIR" -p "$PORT" -U postgres -v ON_ERROR_STOP=1 -q -X)
"${PSQL[@]}" -c 'create database fundmeup'
PSQL+=(-d fundmeup)

"${PSQL[@]}" <<'SQL'
create role anon nologin;
create role authenticated nologin;
create schema auth;
create table auth.users (id uuid primary key default gen_random_uuid(), email text, raw_user_meta_data jsonb default '{}');
create function auth.uid() returns uuid language sql stable as
  $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
grant usage on schema auth to anon, authenticated;
grant execute on function auth.uid() to anon, authenticated;
grant usage on schema public to anon, authenticated;
alter default privileges in schema public grant all on tables to anon, authenticated;
SQL

"${PSQL[@]}" -f supabase/migrations/20261125000001_core.sql
"${PSQL[@]}" -f supabase/migrations/20261125000003_pledges_concerns.sql
SEED_NOW=2026-11-25T12:00:00Z npx vite-node scripts/generate-seed-sql.ts > "$DIR/seed.sql"
"${PSQL[@]}" -f "$DIR/seed.sql"

for t in supabase/tests/*.sql; do
  echo "• $t"
  "${PSQL[@]}" -f "$t"
done
echo "SQL tests passed"
