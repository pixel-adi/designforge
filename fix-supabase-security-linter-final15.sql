-- =========================================================================
-- Designforge: Supabase Security Linter (0028/0029), RPC Column Fix & RLS Hardening
-- Safe and idempotent — run once in Supabase Dashboard -> SQL Editor
-- =========================================================================

-- 1. Owner-scoped INSERT & UPDATE policies on final15_attempts so RPCs can run as SECURITY INVOKER
DROP POLICY IF EXISTS "Users insert own final15 attempts" ON public.final15_attempts;
CREATE POLICY "Users insert own final15 attempts"
  ON public.final15_attempts FOR INSERT
  TO authenticated
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users update own final15 attempts" ON public.final15_attempts;
CREATE POLICY "Users update own final15 attempts"
  ON public.final15_attempts FOR UPDATE
  TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

-- 2. Switch owner-only Final 15 RPCs to SECURITY INVOKER (resolves linter 0028 & 0029)
ALTER FUNCTION public.submit_final15_attempt(
  UUID, TEXT, TEXT, JSONB, JSONB, JSONB, JSONB, JSONB, JSONB, JSONB, TEXT, TEXT, JSONB
) SECURITY INVOKER;

ALTER FUNCTION public.update_final15_stream(UUID, TEXT) SECURITY INVOKER;

-- 3. Fix update_final15_evaluation_evidence column names (skill_scores, remove non-existent roadmap_days) + SECURITY INVOKER
DROP FUNCTION IF EXISTS public.update_final15_evaluation_evidence(UUID, JSONB, JSONB, JSONB, JSONB);
CREATE OR REPLACE FUNCTION public.update_final15_evaluation_evidence(
  p_campaign_id UUID,
  p_mock_evidence JSONB,
  p_scores JSONB,
  p_priorities JSONB,
  p_roadmap_days JSONB DEFAULT NULL
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  UPDATE public.final15_attempts
  SET
    mock_evidence = COALESCE(p_mock_evidence, mock_evidence),
    skill_scores = COALESCE(p_scores, skill_scores),
    priorities = COALESCE(p_priorities, priorities)
  WHERE user_id = v_uid AND campaign_id = p_campaign_id;
END;
$$;

-- 4. Revoke anon/PUBLIC execute on ALL 5 RPCs (resolves linter 0028)
REVOKE ALL ON FUNCTION public.get_best_sketches() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_best_sketches() TO authenticated;

REVOKE ALL ON FUNCTION public.get_final15_admin_analytics(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_final15_admin_analytics(UUID) TO authenticated;

REVOKE ALL ON FUNCTION public.submit_final15_attempt(
  UUID, TEXT, TEXT, JSONB, JSONB, JSONB, JSONB, JSONB, JSONB, JSONB, TEXT, TEXT, JSONB
) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.submit_final15_attempt(
  UUID, TEXT, TEXT, JSONB, JSONB, JSONB, JSONB, JSONB, JSONB, JSONB, TEXT, TEXT, JSONB
) TO authenticated;

REVOKE ALL ON FUNCTION public.update_final15_stream(UUID, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.update_final15_stream(UUID, TEXT) TO authenticated;

REVOKE ALL ON FUNCTION public.update_final15_evaluation_evidence(UUID, JSONB, JSONB, JSONB, JSONB) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.update_final15_evaluation_evidence(UUID, JSONB, JSONB, JSONB, JSONB) TO authenticated;

-- 5. Tighten cohort_leads RLS so students cannot read or delete other users' PII
DROP POLICY IF EXISTS "Allow authenticated select cohort_leads" ON public.cohort_leads;
CREATE POLICY "Allow authenticated select cohort_leads"
  ON public.cohort_leads FOR SELECT
  TO authenticated
  USING (private.is_admin());

DROP POLICY IF EXISTS "Allow authenticated delete cohort_leads" ON public.cohort_leads;
CREATE POLICY "Allow authenticated delete cohort_leads"
  ON public.cohort_leads FOR DELETE
  TO authenticated
  USING (private.is_admin());

-- 6. Ensure anon & authenticated have INSERT grants for telemetry and public lead capture (prevents 42501 permission denied)
GRANT INSERT ON public.final15_events TO anon, authenticated;
GRANT INSERT ON public.final15_free_leads TO anon, authenticated;
GRANT INSERT ON public.cohort_leads TO anon, authenticated;

-- 7. Non-disruptive composite indexes for fast admin analytics & dashboard counts
CREATE INDEX IF NOT EXISTS idx_final15_events_campaign_type
  ON public.final15_events (campaign_id, event_type);

CREATE INDEX IF NOT EXISTS idx_registrations_payment_created
  ON public.registrations (payment_status, created_at DESC);

-- 8. Evaluate auth.uid() once per statement (auth_rls_initplan optimization) on final15_* tables
DROP POLICY IF EXISTS "Users manage own final15 drafts" ON public.final15_drafts;
CREATE POLICY "Users manage own final15 drafts"
  ON public.final15_drafts FOR ALL
  TO authenticated
  USING ((select auth.uid()) = user_id)
  WITH CHECK ((select auth.uid()) = user_id);

DROP POLICY IF EXISTS "Users read own final15 attempts" ON public.final15_attempts;
CREATE POLICY "Users read own final15 attempts"
  ON public.final15_attempts FOR SELECT
  TO authenticated
  USING ((select auth.uid()) = user_id);

DROP POLICY IF EXISTS "Users insert own final15 attempts" ON public.final15_attempts;
CREATE POLICY "Users insert own final15 attempts"
  ON public.final15_attempts FOR INSERT
  TO authenticated
  WITH CHECK ((select auth.uid()) = user_id);

DROP POLICY IF EXISTS "Users update own final15 attempts" ON public.final15_attempts;
CREATE POLICY "Users update own final15 attempts"
  ON public.final15_attempts FOR UPDATE
  TO authenticated
  USING ((select auth.uid()) = user_id)
  WITH CHECK ((select auth.uid()) = user_id);

DROP POLICY IF EXISTS "Users manage own final15 tracker days" ON public.final15_tracker_days;
CREATE POLICY "Users manage own final15 tracker days"
  ON public.final15_tracker_days FOR ALL
  TO authenticated
  USING ((select auth.uid()) = user_id)
  WITH CHECK ((select auth.uid()) = user_id);

-- 9. Admin-only RPC returning first-time non-registered users who completed Final 15 as a guest and signed up
CREATE OR REPLACE FUNCTION public.get_final15_free_leads()
RETURNS TABLE (
  id UUID,
  name TEXT,
  email TEXT,
  phone TEXT,
  track TEXT,
  stream TEXT,
  utm_source TEXT,
  utm_campaign TEXT,
  source TEXT,
  created_at TIMESTAMPTZ
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, auth
AS $$
BEGIN
  IF NOT private.is_admin() THEN
    RAISE EXCEPTION 'Admin access required';
  END IF;

  RETURN QUERY
  SELECT
    a.id,
    COALESCE(NULLIF(trim(c.name), ''), NULLIF(trim(a.answers->>'A00'), ''), NULLIF(trim(u.raw_user_meta_data->>'full_name'), ''), 'Student')::TEXT AS name,
    COALESCE(NULLIF(trim(c.email), ''), u.email, '')::TEXT AS email,
    COALESCE(NULLIF(trim(c.phone), ''), '')::TEXT AS phone,
    a.track::TEXT AS track,
    COALESCE(a.answers->>'A01b', 'Open / Exploring multiple')::TEXT AS stream,
    NULL::TEXT AS utm_source,
    NULL::TEXT AS utm_campaign,
    'Final 15 Guest -> Signup'::TEXT AS source,
    a.submitted_at AS created_at
  FROM public.final15_attempts a
  LEFT JOIN public.exam_candidates c ON c.auth_user_id = a.user_id
  LEFT JOIN auth.users u ON u.id = a.user_id
  WHERE a.idempotency_key LIKE '%-migrated-%'
    AND COALESCE(c.access_level, 'free') NOT IN ('focus_batch', 'materials_only')

  UNION ALL

  SELECT
    f.id,
    f.name,
    f.email,
    f.phone,
    f.track,
    f.stream,
    f.utm_source,
    f.utm_campaign,
    COALESCE(f.source, '/final15')::TEXT AS source,
    f.created_at
  FROM public.final15_free_leads f

  ORDER BY created_at DESC
  LIMIT 500;
END;
$$;

REVOKE ALL ON FUNCTION public.get_final15_free_leads() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_final15_free_leads() TO authenticated;
