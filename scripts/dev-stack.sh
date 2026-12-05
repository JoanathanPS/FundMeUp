#!/usr/bin/env bash
# Local stack: Postgres on :54329, anvil on :8545, contracts deployed, demo data seeded.
# Usage: scripts/dev-stack.sh        (Ctrl-C stops everything)
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
PG_BIN="${PG_BIN:-$(ls -d /usr/lib/postgresql/*/bin 2>/dev/null | tail -1)}"
export PATH="$HOME/.foundry/bin:$PG_BIN:$PATH"
PGDATA="$ROOT/.pgdata"
AS_PG=()
if [ "$(id -u)" = 0 ]; then   # postgres refuses to run as root (e.g. in containers)
  PGDATA=/tmp/fundmeup-pgdata
  AS_PG=(runuser -u postgres --)
fi

if [ ! -d "$PGDATA" ]; then
  mkdir -p "$PGDATA" && { [ ${#AS_PG[@]} -eq 0 ] || chown postgres "$PGDATA"; }
  "${AS_PG[@]}" "$PG_BIN/initdb" -D "$PGDATA" -U postgres --auth=trust >/dev/null
fi
"${AS_PG[@]}" "$PG_BIN/pg_ctl" -D "$PGDATA" -o "-p 54329 -k /tmp" -l "$PGDATA/log" start >/dev/null || true
until pg_isready -h 127.0.0.1 -p 54329 >/dev/null 2>&1; do sleep 0.3; done
psql -h 127.0.0.1 -p 54329 -U postgres -tc "select 1 from pg_database where datname='fundmeup'" | grep -q 1 \
  || createdb -h 127.0.0.1 -p 54329 -U postgres fundmeup
# fresh chain => fresh read model
psql -h 127.0.0.1 -p 54329 -U postgres -q -c "drop database if exists fundmeup" -c "create database fundmeup"

anvil --silent --block-time 1 &
ANVIL=$!
trap 'kill $ANVIL 2>/dev/null; "${AS_PG[@]}" "$PG_BIN/pg_ctl" -D "$PGDATA" stop >/dev/null' EXIT
until cast block-number >/dev/null 2>&1; do sleep 0.3; done

# anvil account 0 = DEMO_MNEMONIC index 0 = verifier persona
(cd "$ROOT/packages/contracts" && PRIVATE_KEY=0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80 \
  forge script script/Deploy.s.sol --rpc-url http://127.0.0.1:8545 --broadcast -q)
(cd "$ROOT" && npm run -s seed -w @fundmeup/api)
echo "stack ready: anvil :8545, postgres :54329. Start the API with: npm run dev:api"
wait $ANVIL
