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
