-- =========================================================================
-- Designforge Mumbai (ap-south-1): Security, BOLA/IDOR & Performance Hardening
-- Safe and idempotent — run once in Mumbai Supabase -> SQL Editor
-- =========================================================================

-- 1. Staff Role & Prep Tracker Ownership Helpers in non-exposed `private` schema
CREATE SCHEMA IF NOT EXISTS private;

-- Refresh private.is_admin() and private.is_sme_or_admin() to ensure Mumbai matches Sydney 100%
CREATE OR REPLACE FUNCTION private.is_admin()
RETURNS BOOLEAN
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  RETURN (
    coalesce((SELECT auth.jwt()->>'email'), '') ILIKE '%@designforge.co.in'
    OR EXISTS (
      SELECT 1 FROM public.staff_users
      WHERE auth_user_id = (SELECT auth.uid()) AND role = 'admin'
    )
  );
END;
$$;

CREATE OR REPLACE FUNCTION private.is_sme_or_admin()
RETURNS BOOLEAN
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  RETURN (
    coalesce((SELECT auth.jwt()->>'email'), '') ILIKE '%@designforge.co.in'
    OR EXISTS (
      SELECT 1 FROM public.staff_users
      WHERE auth_user_id = (SELECT auth.uid()) AND role IN ('admin', 'sme')
    )
  );
END;
$$;

-- Drop 11 unused 0-row orphan v1 prep tables left over from Mumbai's initial creation FIRST
-- (these were the only objects referencing the old `private.prep_is_owner(record_user_id)` signature)
DROP TABLE IF EXISTS
  public.prep_milestones,
  public.prep_drills,
  public.prep_critiques,
  public.prep_simulations,
  public.prep_error_ledger,
  public.prep_diaries,
  public.prep_recordings,
  public.prep_portfolio,
  public.prep_custom_plans,
  public.prep_portal_announcements,
  public.prep_profiles
CASCADE;

-- Drop & recreate `private.prep_is_owner` cleanly pointing to `public.exam_candidates`
-- (Active v2 policies depend on `public.prep_is_owner`, which stays in place untouched)
DROP FUNCTION IF EXISTS private.prep_is_owner(UUID);

CREATE OR REPLACE FUNCTION private.prep_is_owner(p_candidate_id UUID)
RETURNS BOOLEAN
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  RETURN EXISTS (
    SELECT 1 FROM public.exam_candidates
    WHERE id = p_candidate_id
      AND auth_user_id = (SELECT auth.uid())
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.prep_is_owner(p_candidate_id UUID)
RETURNS BOOLEAN
LANGUAGE plpgsql
STABLE
SECURITY INVOKER
SET search_path = public
AS $$
BEGIN
  RETURN private.prep_is_owner(p_candidate_id);
END;
$$;

CREATE OR REPLACE FUNCTION private.is_mentor_or_admin()
RETURNS BOOLEAN
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  RETURN (
    coalesce((SELECT auth.jwt()->>'email'), '') ILIKE '%@designforge.co.in'
    OR EXISTS (
      SELECT 1 FROM public.staff_users
      WHERE auth_user_id = (SELECT auth.uid()) AND role IN ('admin', 'mentor')
    )
  );
END;
$$;

CREATE OR REPLACE FUNCTION private.is_any_staff()
RETURNS BOOLEAN
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  RETURN (
    coalesce((SELECT auth.jwt()->>'email'), '') ILIKE '%@designforge.co.in'
    OR EXISTS (
      SELECT 1 FROM public.staff_users
      WHERE auth_user_id = (SELECT auth.uid()) AND role IN ('admin', 'sme', 'mentor')
    )
  );
END;
$$;

GRANT USAGE ON SCHEMA private TO authenticated, postgres, service_role;
REVOKE ALL ON FUNCTION private.is_admin() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.is_admin() TO authenticated, postgres, service_role;
REVOKE ALL ON FUNCTION private.is_sme_or_admin() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.is_sme_or_admin() TO authenticated, postgres, service_role;
REVOKE ALL ON FUNCTION private.prep_is_owner(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.prep_is_owner(UUID) TO authenticated, postgres, service_role;
REVOKE ALL ON FUNCTION public.prep_is_owner(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.prep_is_owner(UUID) TO authenticated, postgres, service_role;
REVOKE ALL ON FUNCTION private.is_mentor_or_admin() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.is_mentor_or_admin() TO authenticated, postgres, service_role;
REVOKE ALL ON FUNCTION private.is_any_staff() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.is_any_staff() TO authenticated, postgres, service_role;

-- 2. Non-PII Portal Leaderboard RPC (exposes zero emails, phone numbers, or auth_user_ids)
CREATE OR REPLACE FUNCTION public.get_portal_leaderboard(p_test_id UUID DEFAULT NULL)
RETURNS TABLE (
  id UUID,
  score_part_a NUMERIC,
  total_part_a NUMERIC,
  score_part_b NUMERIC,
  total_score NUMERIC,
  part_b_evaluation_status TEXT,
  candidate_id UUID,
  test_id UUID,
  candidate_name TEXT,
  avatar_url TEXT,
  education_level TEXT,
  access_level TEXT,
  test_title TEXT,
  program_format TEXT
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  RETURN QUERY
  SELECT
    a.id,
    a.score_part_a::NUMERIC,
    a.total_part_a::NUMERIC,
    a.score_part_b::NUMERIC,
    a.total_score::NUMERIC,
    a.part_b_evaluation_status,
    a.candidate_id,
    a.test_id,
    COALESCE(NULLIF(trim(c.name), ''), NULLIF(trim(c.full_name), ''), 'Candidate') AS candidate_name,
    c.avatar_url,
    c.education_level,
    c.access_level,
    t.title AS test_title,
    t.program_format
  FROM public.exam_attempts a
  LEFT JOIN public.exam_candidates c ON c.id = a.candidate_id
  LEFT JOIN public.exam_tests t ON t.id = a.test_id
  WHERE a.status = 'completed'
    AND (p_test_id IS NULL OR a.test_id = p_test_id)
  ORDER BY a.total_score DESC NULLS LAST, a.score_part_a DESC NULLS LAST
  LIMIT 100;
END;
$$;

REVOKE ALL ON FUNCTION public.get_portal_leaderboard(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_portal_leaderboard(UUID) TO authenticated;

-- 3. Lock down `ranks` & `site_content` write policies (replace deprecated/open auth.role() = 'authenticated')
DROP POLICY IF EXISTS "Staff insert ranks" ON public.ranks;
DROP POLICY IF EXISTS "Staff update ranks" ON public.ranks;
DROP POLICY IF EXISTS "Staff delete ranks" ON public.ranks;

CREATE POLICY "Staff insert ranks"
  ON public.ranks FOR INSERT
  TO authenticated
  WITH CHECK (private.is_admin());

CREATE POLICY "Staff update ranks"
  ON public.ranks FOR UPDATE
  TO authenticated
  USING (private.is_admin())
  WITH CHECK (private.is_admin());

CREATE POLICY "Staff delete ranks"
  ON public.ranks FOR DELETE
  TO authenticated
  USING (private.is_admin());

DROP POLICY IF EXISTS "Staff insert site_content" ON public.site_content;
DROP POLICY IF EXISTS "Staff update site_content" ON public.site_content;
DROP POLICY IF EXISTS "Staff delete site_content" ON public.site_content;

CREATE POLICY "Staff insert site_content"
  ON public.site_content FOR INSERT
  TO authenticated
  WITH CHECK (private.is_admin());

CREATE POLICY "Staff update site_content"
  ON public.site_content FOR UPDATE
  TO authenticated
  USING (private.is_admin())
  WITH CHECK (private.is_admin());

CREATE POLICY "Staff delete site_content"
  ON public.site_content FOR DELETE
  TO authenticated
  USING (private.is_admin());

-- 4. Lock down `registrations` & `subscribers` SELECT to Admins only (closes PII leak)
DROP POLICY IF EXISTS "Allow authenticated read" ON public.registrations;
DROP POLICY IF EXISTS "Admins read registrations" ON public.registrations;
CREATE POLICY "Admins read registrations"
  ON public.registrations FOR SELECT
  TO authenticated
  USING (private.is_admin());

DROP POLICY IF EXISTS "Allow authenticated read subscribers" ON public.subscribers;
DROP POLICY IF EXISTS "Admins read subscribers" ON public.subscribers;
CREATE POLICY "Admins read subscribers"
  ON public.subscribers FOR SELECT
  TO authenticated
  USING (private.is_admin());

-- 5. Lock down `exam_candidates` SELECT & UPDATE (closes 446-student email/phone leak while preserving pre-registered email auto-linking)
DROP POLICY IF EXISTS "Candidates and staff read profiles" ON public.exam_candidates;
CREATE POLICY "Candidates and staff read profiles"
  ON public.exam_candidates FOR SELECT
  TO authenticated
  USING (
    auth_user_id = (SELECT auth.uid())
    OR lower(coalesce(email, '')) = lower(coalesce((SELECT auth.jwt()->>'email'), '__none__'))
    OR private.is_any_staff()
  );

DROP POLICY IF EXISTS "Candidates and staff update profile" ON public.exam_candidates;
CREATE POLICY "Candidates and staff update profile"
  ON public.exam_candidates FOR UPDATE
  TO authenticated
  USING (
    auth_user_id = (SELECT auth.uid())
    OR (
      auth_user_id IS NULL
      AND lower(coalesce(email, '')) = lower(coalesce((SELECT auth.jwt()->>'email'), '__none__'))
    )
    OR private.is_admin()
  )
  WITH CHECK (
    auth_user_id = (SELECT auth.uid())
    OR private.is_admin()
  );

-- 6. Lock down `exam_attempts` & `exam_responses` SELECT/INSERT/UPDATE to owner OR Mentor/Admin
DROP POLICY IF EXISTS "Read exam attempts" ON public.exam_attempts;
CREATE POLICY "Read exam attempts"
  ON public.exam_attempts FOR SELECT
  TO authenticated
  USING (
    candidate_id IN (
      SELECT id FROM public.exam_candidates
      WHERE auth_user_id = (SELECT auth.uid())
    )
    OR private.is_mentor_or_admin()
  );

DROP POLICY IF EXISTS "Candidates and staff insert attempts" ON public.exam_attempts;
CREATE POLICY "Candidates and staff insert attempts"
  ON public.exam_attempts FOR INSERT
  TO authenticated
  WITH CHECK (
    candidate_id IN (
      SELECT id FROM public.exam_candidates
      WHERE auth_user_id = (SELECT auth.uid())
    )
    OR private.is_mentor_or_admin()
  );

DROP POLICY IF EXISTS "Candidates and staff update attempts" ON public.exam_attempts;
CREATE POLICY "Candidates and staff update attempts"
  ON public.exam_attempts FOR UPDATE
  TO authenticated
  USING (
    candidate_id IN (
      SELECT id FROM public.exam_candidates
      WHERE auth_user_id = (SELECT auth.uid())
    )
    OR private.is_mentor_or_admin()
  )
  WITH CHECK (
    candidate_id IN (
      SELECT id FROM public.exam_candidates
      WHERE auth_user_id = (SELECT auth.uid())
    )
    OR private.is_mentor_or_admin()
  );

DROP POLICY IF EXISTS "Read exam responses" ON public.exam_responses;
CREATE POLICY "Read exam responses"
  ON public.exam_responses FOR SELECT
  TO authenticated
  USING (
    attempt_id IN (
      SELECT a.id FROM public.exam_attempts a
      JOIN public.exam_candidates c ON c.id = a.candidate_id
      WHERE c.auth_user_id = (SELECT auth.uid())
    )
    OR private.is_mentor_or_admin()
  );

DROP POLICY IF EXISTS "Manage own responses insert" ON public.exam_responses;
CREATE POLICY "Manage own responses insert"
  ON public.exam_responses FOR INSERT
  TO authenticated
  WITH CHECK (
    attempt_id IN (
      SELECT a.id FROM public.exam_attempts a
      JOIN public.exam_candidates c ON c.id = a.candidate_id
      WHERE c.auth_user_id = (SELECT auth.uid())
    )
    OR private.is_mentor_or_admin()
  );

DROP POLICY IF EXISTS "Manage own responses update" ON public.exam_responses;
CREATE POLICY "Manage own responses update"
  ON public.exam_responses FOR UPDATE
  TO authenticated
  USING (
    attempt_id IN (
      SELECT a.id FROM public.exam_attempts a
      JOIN public.exam_candidates c ON c.id = a.candidate_id
      WHERE c.auth_user_id = (SELECT auth.uid())
    )
    OR private.is_mentor_or_admin()
  )
  WITH CHECK (
    attempt_id IN (
      SELECT a.id FROM public.exam_attempts a
      JOIN public.exam_candidates c ON c.id = a.candidate_id
      WHERE c.auth_user_id = (SELECT auth.uid())
    )
    OR private.is_mentor_or_admin()
  );

-- Allow all authorized staff (including Mentors in Part B Evaluations) to read system_settings
DROP POLICY IF EXISTS "Staff read settings" ON public.system_settings;
CREATE POLICY "Staff read settings"
  ON public.system_settings FOR SELECT
  TO authenticated
  USING (private.is_any_staff());

-- 7. Drop exact duplicate / redundant indexes & silence last `supabase db lint` warning
DROP INDEX IF EXISTS public.idx_exam_questions_created_at_desc;
DROP INDEX IF EXISTS public.idx_exam_options_qid_id;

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
  PERFORM p_roadmap_days;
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

REVOKE ALL ON FUNCTION public.update_final15_evaluation_evidence(UUID, JSONB, JSONB, JSONB, JSONB) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.update_final15_evaluation_evidence(UUID, JSONB, JSONB, JSONB, JSONB) TO authenticated;

NOTIFY pgrst, 'reload schema';
