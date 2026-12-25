#!/usr/bin/env bash
set -euo pipefail

PSQL="/opt/homebrew/opt/libpq/bin/psql"
OLD_REF="tbacsyjfbwaqobtmbwdr"
NEW_REF="pwobypkzinssxcjaxlph"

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

QUERY="
SELECT 'auth.users' AS tbl, count(*) AS rows FROM auth.users
UNION ALL SELECT 'exam_candidates', count(*) FROM public.exam_candidates
UNION ALL SELECT 'exam_attempts', count(*) FROM public.exam_attempts
UNION ALL SELECT 'exam_responses', count(*) FROM public.exam_responses
UNION ALL SELECT 'registrations', count(*) FROM public.registrations
UNION ALL SELECT 'final15_attempts', count(*) FROM public.final15_attempts
ORDER BY tbl;
"

echo ""
echo "--- SYDNEY (Old Production) ---"
"$PSQL" "$OLD_DB_URL" -c "$QUERY"

echo "--- MUMBAI (New Production) ---"
"$PSQL" "$NEW_DB_URL" -c "$QUERY"
