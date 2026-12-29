export DATABASE_URL="postgres://postgres@127.0.0.1:55432/postgres?sslmode=disable" STORAGE_BACKEND=file FILE_STORAGE_BACKEND_PATH="$PGDATA/receipts" REGION=local GLOBAL_S3_BUCKET=local TENANT_ID=local AUTH_JWT_SECRET=$GOTRUE_JWT_SECRET HOST=127.0.0.1 PORT=55000
mkdir -p "$FILE_STORAGE_BACKEND_PATH"
export ANON_KEY=$(node -e "console.log(require('jsonwebtoken').sign({role:'anon'},process.env.AUTH_JWT_SECRET))")
export SERVICE_KEY=$(node -e "console.log(require('jsonwebtoken').sign({role:'service_role'},process.env.AUTH_JWT_SECRET))")
