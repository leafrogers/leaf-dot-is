#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "$0")/.."

# Only Leaf's local container is used. Every run owns a separate empty database.
container=supabase_db_leaf-dot-is
database="leaf_integration_test_$$"
test_dir=''

docker exec "$container" createdb -U postgres "$database"
cleanup() {
  local status=$?
  trap - EXIT
  docker exec "$container" dropdb -U postgres "$database" || status=1
  if [[ -n "$test_dir" ]]; then
    docker exec "$container" rm -rf -- "$test_dir" || status=1
  fi
  exit "$status"
}
trap cleanup EXIT

test_dir=$(docker exec "$container" mktemp -d /tmp/leaf-integration-tests.XXXXXXXX)
docker cp supabase/integrations/. "$container:$test_dir/"
docker exec "$container" psql -X -U postgres -d "$database" \
  -v ON_ERROR_STOP=1 -f "$test_dir/test.sql"

# Exercise application SQL against the real migrated schema in the same empty database.
for migration in supabase/migrations/*.sql; do
  docker exec -i "$container" psql -X --single-transaction -U postgres -d "$database" \
    -v ON_ERROR_STOP=1 < "$migration"
done

# Validate the reset seed without retaining fixtures that could mask query bugs.
docker cp supabase/seed.sql "$container:$test_dir/seed.sql"
docker exec "$container" psql -X -U postgres -d "$database" \
  -v ON_ERROR_STOP=1 -c BEGIN -f "$test_dir/seed.sql" -c ROLLBACK
docker cp supabase/tests/lis.test.sql "$container:$test_dir/lis.test.sql"
tap_output=$(docker exec "$container" psql -XAt -U postgres -d "$database" \
  -v ON_ERROR_STOP=1 -c 'CREATE SCHEMA IF NOT EXISTS extensions' \
  -f "$test_dir/lis.test.sql")
printf '%s\n' "$tap_output"
printf '%s\n' "$tap_output" | awk '
  /^1\.\.[0-9]+$/ { planned = substr($0, 4) }
  /^ok [0-9]+ / { passed++ }
  /^not ok|^Bail out!/ { failed = 1 }
  END { if (!planned || passed != planned || failed) exit 1 }
'
LEAF_TEST_DATABASE="$database" TZ=UTC BASE_URL='' PERMALINK_BASE_URL='' \
  PRISMIC_ACCESS_TOKEN='' PRISMIC_REPO_NAME='test' PRISMIC_TYPES_TOKEN='' \
  PG_CONNECTION_STRING='' node node_modules/vitest/vitest.mjs run \
  --config vitest.database.config.js
