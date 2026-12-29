set -e
export PATH="$PWD/node_modules/@embedded-postgres/linux-x64/native/bin:$TOOLS/usr/local/bin:$TOOLS/bin:$PATH"
export PGDATA=$(mktemp -d) PGPORT=55432 PGUSER=postgres PGHOST=127.0.0.1 PGDATABASE=postgres
initdb -U postgres -A trust -E UTF8 --locale=C >/dev/null
pg_ctl -o "-p 55432 -h 127.0.0.1 -c unix_socket_directories=''" -l "$PGDATA/pg.log" start
export GOTRUE_JWT_SECRET=$(openssl rand -hex 32) GOTRUE_JWT_AUD=authenticated GOTRUE_JWT_DEFAULT_GROUP_NAME=authenticated GOTRUE_SITE_URL=http://127.0.0.1:3123 API_EXTERNAL_URL=http://127.0.0.1:54321 GOTRUE_API_HOST=127.0.0.1 GOTRUE_API_PORT=59999 GOTRUE_EXTERNAL_EMAIL_ENABLED=true GOTRUE_MAILER_AUTOCONFIRM=true GOTRUE_DB_DRIVER=postgres GOTRUE_DB_DATABASE_URL='postgres://postgres@127.0.0.1:55432/postgres?sslmode=disable&search_path=auth' GOTRUE_RATE_LIMIT_EMAIL_SENT=300
export PGRST_DB_URI='postgres://postgres@127.0.0.1:55432/postgres' PGRST_SERVER_PORT=55300 PGRST_SERVER_HOST=127.0.0.1 PGRST_JWT_SECRET=$GOTRUE_JWT_SECRET PGRST_DB_ANON_ROLE=anon
node -e 'let c=new(require("pg").Client)();c.connect().then(()=>c.query("create schema auth;create role anon;create role authenticated;create role service_role bypassrls;")).then(()=>c.end())'
