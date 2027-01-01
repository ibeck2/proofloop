#!/usr/bin/env bash
# Run only inside an isolated Linux x64 worker without project secrets.
set -eo pipefail
cd "$(dirname "$0")"
ROOT="$(cd ../.. && pwd)"
tmp=$(mktemp -d)
TOOLS=${CLUB_QA_TOOLS:-"$tmp/tools"}
cleanup(){
 set +e
 for p in $(jobs -pr); do kill "$p" 2>/dev/null; done
 if [[ -n "$storage_id" ]]; then docker rm -f "$storage_id" >/dev/null; fi
 if [[ -n "$local_cluster" ]]; then pg_ctl -m immediate stop >/dev/null; rm -rf -- "$PGDATA"; fi
 rm -rf -- "$tmp"
}
trap cleanup EXIT
wait_ready(){
 for i in {1..90}; do
  if curl --noproxy '*' -fsS --max-time 2 "$1" >/dev/null 2>&1; then return; fi
  sleep 1
 done
 echo "Service failed to start: $1" >&2; exit 1
}
extract(){
 local container
 container=$(docker create "$1")
 mkdir -p "$TOOLS$(dirname "$2")"
 docker cp -L "$container:$2" "$TOOLS$2"
 docker rm "$container" >/dev/null
}
if [[ -z "$CLUB_QA_TOOLS" ]]; then
 extract supabase/gotrue:v2.177.0 /usr/local/bin/auth
 extract postgrest/postgrest:v12.2.12 /bin/postgrest
fi
unset PGPASSWORD PGSERVICE PGOPTIONS PGSSLMODE
export NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:54321 NEXT_PUBLIC_SUPABASE_ANON_KEY=local-fixture-only NEXT_TELEMETRY_DISABLED=1
export NO_PROXY=localhost,127.0.0.1
source ./boot.sh
local_cluster=1
auth migrate >"$tmp/migrate" 2>&1
auth serve >"$tmp/auth" 2>&1 &
wait_ready http://127.0.0.1:59999/health
node init.cjs
source ./storage.sh
export FILE_SIZE_LIMIT=52428800
if [[ -n "$CLUB_QA_TOOLS" ]]; then
 (cd "$TOOLS/app" && exec node dist/index.js) >"$tmp/storage" 2>&1 &
else
 storage_id=$(docker run -d --network host -e DATABASE_URL -e FILE_SIZE_LIMIT -e STORAGE_BACKEND -e FILE_STORAGE_BACKEND_PATH=/tmp/files -e REGION -e GLOBAL_S3_BUCKET -e TENANT_ID -e AUTH_JWT_SECRET -e HOST -e PORT -e ANON_KEY -e SERVICE_KEY supabase/storage-api:v1.25.7)
fi
wait_ready http://127.0.0.1:55000/status
node grant.cjs
node schema.cjs
postgrest >"$tmp/rest" 2>&1 &
node gateway.cjs >"$tmp/gateway" 2>&1 &
wait_ready http://127.0.0.1:54321/rest/v1/events
curl --noproxy "*" -fsS "http://127.0.0.1:54321/rest/v1/guide_articles?select=slug&status=eq.published" >/dev/null
export PATH="$ROOT/node_modules/.bin:$PATH"
app="$ROOT"
if [[ -n "$CLUB_QA_PREBUILT" ]]; then
 app="$CLUB_QA_PREBUILT"
 echo 'Using a prebuilt copy for local verification only'
else
 (cd "$ROOT"; env -u SERVICE_KEY -u GOTRUE_JWT_SECRET -u AUTH_JWT_SECRET -u PGRST_JWT_SECRET npm run build)
fi
(cd "$app" && exec next start -H 127.0.0.1 -p 3123) >"$tmp/app" 2>&1 &
wait_ready http://127.0.0.1:3123/login
timeout 300 node live.cjs | tee "$tmp/results"
test "$(grep -c '^PASS ' "$tmp/results")" = 26
echo 'PASS club acceptance suite'
