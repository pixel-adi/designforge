#!/usr/bin/env bash
set -euo pipefail

PG_DUMP="/opt/homebrew/opt/libpq/bin/pg_dump"
PSQL="/opt/homebrew/opt/libpq/bin/psql"
OLD_REF="tbacsyjfbwaqobtmbwdr"
NEW_REF="pwobypkzinssxcjaxlph"
DUMP_DIR="./.migration-tmp"
mkdir -p "$DUMP_DIR"

build_db_url() {
  node -e '
    const input = process.argv[1].trim();
    const user = process.argv[2];
    const host = process.argv[3];
    const cleanPass = input.replace(/^\[|\]$/g, "");
    console.log(`postgresql://${user}:${encodeURIComponent(cleanPass)}@${host}:5432/postgres`);
  ' "$1" "$2" "$3"
}

read -rsp "1) Enter SYDNEY DB password: " RAW_OLD_PASS
echo " [ok]"
read -rsp "2) Enter MUMBAI DB password: " RAW_NEW_PASS
echo " [ok]"

OLD_DB_URL="$(build_db_url "$RAW_OLD_PASS" "postgres.${OLD_REF}" "aws-1-ap-southeast-2.pooler.supabase.com")"
NEW_DB_URL="$(build_db_url "$RAW_NEW_PASS" "postgres.${NEW_REF}" "aws-1-ap-south-1.pooler.supabase.com")"

echo ""
echo "-> Exporting column-mapped row inserts from Sydney (in dependency order)..."
: > "$DUMP_DIR/delta_column_inserts.sql"

for tbl in \
  auth.users \
  auth.identities \
  public.exam_candidates \
  public.exam_tests \
  public.exam_test_sections \
  public.exam_test_questions \
  public.exam_attempts \
  public.final15_attempts \
  public.final15_tracker_days \
  public.final15_drafts \
  public.final15_events \
  public.registrations
do
  echo "   dumping $tbl..."
  "$PG_DUMP" "$OLD_DB_URL" \
    --data-only \
    --column-inserts \
    --on-conflict-do-nothing \
    -t "$tbl" >> "$DUMP_DIR/delta_column_inserts.sql" 2>/dev/null || echo "   (skipped $tbl — not found)"
done

echo "-> Applying column-mapped inserts to Mumbai..."
"$PSQL" "$NEW_DB_URL" -v ON_ERROR_STOP=0 -f "$DUMP_DIR/delta_column_inserts.sql" 2>&1 | grep -E "ERROR|FATAL" | head -n 20 || true

echo "-> Rewriting any Sydney URLs to Mumbai URLs..."
"$PSQL" "$NEW_DB_URL" -v ON_ERROR_STOP=0 -f "./migrate-urls-to-mumbai.sql" >/dev/null

echo ""
echo "-> Verifying counts after sync..."
QUERY="
SELECT 'auth.users' AS tbl, count(*) AS rows FROM auth.users
UNION ALL SELECT 'exam_candidates', count(*) FROM public.exam_candidates
UNION ALL SELECT 'exam_tests', count(*) FROM public.exam_tests
UNION ALL SELECT 'exam_attempts', count(*) FROM public.exam_attempts
UNION ALL SELECT 'exam_responses', count(*) FROM public.exam_responses
UNION ALL SELECT 'final15_attempts', count(*) FROM public.final15_attempts
UNION ALL SELECT 'registrations', count(*) FROM public.registrations
ORDER BY tbl;
"

echo "--- SYDNEY ---"
"$PSQL" "$OLD_DB_URL" -c "$QUERY"
echo "--- MUMBAI ---"
"$PSQL" "$NEW_DB_URL" -c "$QUERY"
