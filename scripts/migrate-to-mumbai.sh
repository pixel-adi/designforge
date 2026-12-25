#!/usr/bin/env bash
set -euo pipefail

PG_DUMP="/opt/homebrew/opt/libpq/bin/pg_dump"
PSQL="/opt/homebrew/opt/libpq/bin/psql"
OLD_REF="tbacsyjfbwaqobtmbwdr"
NEW_REF="pwobypkzinssxcjaxlph"
OLD_URL="https://${OLD_REF}.supabase.co"
NEW_URL="https://${NEW_REF}.supabase.co"
DUMP_DIR="./.migration-tmp"

mkdir -p "$DUMP_DIR"

echo "============================================================"
echo "  Designforge -> Mumbai (${NEW_REF}) Guided Migration"
echo "============================================================"
echo ""
echo "Nothing will be deleted from your old Sydney project."
echo ""

# ── STEP 1: DATABASE ────────────────────────────────────────
echo "STEP 1 of 3: Copy Database (Users, Tables, Data, RLS)"
echo "Just enter your two Supabase database passwords below (no full URL needed)."
echo ""

build_db_url() {
  node -e '
    const input = process.argv[1].trim();
    const user = process.argv[2];
    const host = process.argv[3];
    if (input.startsWith("postgres://") || input.startsWith("postgresql://")) {
      const match = input.match(/^(postgres(?:ql)?:\/\/)([^:]+):(.+)@([^@]+)$/);
      if (!match) { console.log(input); process.exit(0); }
      let decoded = match[3].replace(/^\[|\]$/g, "");
      try { decoded = decodeURIComponent(decoded); } catch {}
      console.log(`${match[1]}${match[2]}:${encodeURIComponent(decoded)}@${match[4]}`);
    } else {
      const cleanPass = input.replace(/^\[|\]$/g, "");
      console.log(`postgresql://${user}:${encodeURIComponent(cleanPass)}@${host}:5432/postgres`);
    }
  ' "$1" "$2" "$3"
}

read -rsp "1) Enter SYDNEY DB password (tbacsyjfbwaqobtmbwdr): " RAW_OLD_PASS
echo " [received]"
OLD_DB_URL="$(build_db_url "$RAW_OLD_PASS" "postgres.${OLD_REF}" "aws-1-ap-southeast-2.pooler.supabase.com")"

read -rsp "2) Enter MUMBAI DB password (pwobypkzinssxcjaxlph): " RAW_NEW_PASS
echo " [received]"
NEW_DB_URL="$(build_db_url "$RAW_NEW_PASS" "postgres.${NEW_REF}" "aws-1-ap-south-1.pooler.supabase.com")"
echo ""

echo "-> Dumping public schema & data from Sydney..."
"$PG_DUMP" "$OLD_DB_URL" \
  --schema=public \
  --no-owner --no-privileges \
  --clean --if-exists \
  -f "$DUMP_DIR/public.sql"

echo "-> Dumping auth users & identities from Sydney..."
"$PG_DUMP" "$OLD_DB_URL" \
  --schema=auth \
  --data-only \
  --disable-triggers \
  --exclude-table=auth.schema_migrations \
  -f "$DUMP_DIR/auth_data.sql"

echo "-> Restoring public schema & data into Mumbai..."
"$PSQL" "$NEW_DB_URL" -v ON_ERROR_STOP=0 -f "$DUMP_DIR/public.sql"

echo "-> Restoring auth users & identities into Mumbai..."
"$PSQL" "$NEW_DB_URL" -v ON_ERROR_STOP=0 -f "$DUMP_DIR/auth_data.sql"

echo "-> Rewriting stored Sydney URLs to Mumbai URLs..."
"$PSQL" "$NEW_DB_URL" -v ON_ERROR_STOP=0 -f "./migrate-urls-to-mumbai.sql"

echo "-> Applying storage RLS policies..."
"$PSQL" "$NEW_DB_URL" -v ON_ERROR_STOP=0 -f "./fix-candidate-submissions-storage.sql"

echo "✓ Database copied!"
echo ""

# ── STEP 2: STORAGE FILES ───────────────────────────────────
echo "STEP 2 of 3: Copy Storage Files (Sketches, PDFs, Media)"
read -rsp "Paste SYDNEY service_role key (hidden): " OLD_SERVICE_ROLE_KEY
echo ""
read -rsp "Paste MUMBAI service_role key (hidden): " NEW_SERVICE_ROLE_KEY
echo ""
echo ""

OLD_SUPABASE_URL="$OLD_URL" \
OLD_SERVICE_ROLE_KEY="$OLD_SERVICE_ROLE_KEY" \
NEW_SUPABASE_URL="$NEW_URL" \
NEW_SERVICE_ROLE_KEY="$NEW_SERVICE_ROLE_KEY" \
node ./scripts/migrate-storage-to-mumbai.mjs

echo "✓ Storage files copied!"
echo ""

# ── STEP 3: EDGE FUNCTIONS ──────────────────────────────────
echo "STEP 3 of 3: Deploy Edge Functions to Mumbai"
read -rp "Deploy all 10 Edge Functions now? (y/n): " DEPLOY_FN
if [[ "$DEPLOY_FN" =~ ^[Yy]$ ]]; then
  supabase login
  supabase link --project-ref "$NEW_REF"

  for fn in create-order verify-payment create-upgrade-order verify-upgrade-payment \
            create-staff-user delete-staff-user update-access-level \
            evaluate-part-b final15-analyze send-evaluation-email; do
    echo "-> Deploying $fn..."
    if [[ "$fn" == "final15-analyze" || "$fn" == "evaluate-part-b" ]]; then
      supabase functions deploy "$fn" --project-ref "$NEW_REF" --no-verify-jwt
    else
      supabase functions deploy "$fn" --project-ref "$NEW_REF"
    fi
  done

  echo ""
  echo "Now paste any Edge Function secrets you use (leave blank to skip):"
  for sec in RAZORPAY_KEY_ID RAZORPAY_KEY_SECRET OPENAI_API_KEY GEMINI_API_KEY RESEND_API_KEY; do
    read -rsp "  $sec: " VAL
    echo ""
    if [[ -n "$VAL" ]]; then
      supabase secrets set "${sec}=${VAL}" --project-ref "$NEW_REF" >/dev/null
      echo "  ✓ Set $sec"
    fi
  done
fi

echo ""
echo "============================================================"
echo "  Almost Done! Final 2 Manual Clicks:"
echo "  1. Google Cloud Console -> Authorized redirect URIs -> add:"
echo "     ${NEW_URL}/auth/v1/callback"
echo "     (and enable Google Provider in Mumbai Auth settings)"
echo "  2. Vercel -> Settings -> Environment Variables -> update:"
echo "     VITE_SUPABASE_URL=${NEW_URL}"
echo "     VITE_SUPABASE_ANON_KEY=<your Mumbai anon key>"
echo "     Then Redeploy."
echo "============================================================"
