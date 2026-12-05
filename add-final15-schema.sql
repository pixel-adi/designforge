-- Designforge Final 15 — Isolated Schema, RLS, and Single-Submission RPC
-- Safe to run on production: creates only new final15_* tables and functions.
-- Does NOT alter any existing exam_*, prep_tracker_*, or student tables.

-- 1. Campaigns (configurable dates & active toggle)
CREATE TABLE IF NOT EXISTS public.final15_campaigns (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  slug TEXT NOT NULL UNIQUE,
  title TEXT NOT NULL,
  exam_name TEXT NOT NULL DEFAULT 'NID DAT Prelims',
  exam_date DATE NOT NULL DEFAULT '2026-12-20',
  start_date DATE NOT NULL DEFAULT '2026-12-05',
  end_date DATE NOT NULL DEFAULT '2026-12-19',
  is_active BOOLEAN NOT NULL DEFAULT true,
  scoring_version TEXT NOT NULL DEFAULT 'v3',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

INSERT INTO public.final15_campaigns (slug, title, exam_name, exam_date, start_date, end_date, is_active, scoring_version)
VALUES (
  'nid-dec-2026',
  'Designforge Final 15 — NID DAT Prelims',
  'NID DAT Prelims',
  '2026-12-20',
  '2026-12-05',
  '2026-12-19',
  true,
  'v3'
)
ON CONFLICT (slug) DO NOTHING;

-- 2. Drafts (autosaved questionnaire state; never counts as a submission)
CREATE TABLE IF NOT EXISTS public.final15_drafts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  campaign_id UUID NOT NULL REFERENCES public.final15_campaigns(id) ON DELETE CASCADE,
  track TEXT,
  current_step INT NOT NULL DEFAULT 0,
  answers JSONB NOT NULL DEFAULT '{}'::jsonb,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (user_id, campaign_id)
);

-- 3. Attempts (one immutable diagnostic submission per student per campaign)
CREATE TABLE IF NOT EXISTS public.final15_attempts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  campaign_id UUID NOT NULL REFERENCES public.final15_campaigns(id) ON DELETE CASCADE,
  idempotency_key TEXT NOT NULL,
  track TEXT NOT NULL CHECK (track IN ('B.Des', 'M.Des')),
  answers JSONB NOT NULL DEFAULT '{}'::jsonb,
  mock_evidence JSONB DEFAULT NULL,
  skill_scores JSONB NOT NULL DEFAULT '{}'::jsonb,
  evidence_summary JSONB NOT NULL DEFAULT '{}'::jsonb,
  priorities JSONB NOT NULL DEFAULT '[]'::jsonb,
  personal_adjustments JSONB NOT NULL DEFAULT '{}'::jsonb,
  ai_report JSONB NOT NULL DEFAULT '{}'::jsonb,
  ai_status TEXT NOT NULL DEFAULT 'openai' CHECK (ai_status IN ('openai', 'fallback')),
  scoring_version TEXT NOT NULL DEFAULT 'v3',
  submitted_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (user_id, campaign_id),
  UNIQUE (user_id, campaign_id, idempotency_key)
);

-- 4. Persistent 15-Day Tracker
CREATE TABLE IF NOT EXISTS public.final15_tracker_days (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  campaign_id UUID NOT NULL REFERENCES public.final15_campaigns(id) ON DELETE CASCADE,
  attempt_id UUID NOT NULL REFERENCES public.final15_attempts(id) ON DELETE CASCADE,
  day_number INT NOT NULL CHECK (day_number BETWEEN 1 AND 15),
  plan_date DATE NOT NULL,
  phase TEXT NOT NULL,
  tasks JSONB NOT NULL DEFAULT '[]'::jsonb,
  backup_task JSONB NOT NULL DEFAULT '{}'::jsonb,
  planned_minutes INT NOT NULL DEFAULT 60,
  actual_minutes INT NOT NULL DEFAULT 0,
  completed_task_ids TEXT[] NOT NULL DEFAULT '{}',
  is_completed BOOLEAN NOT NULL DEFAULT false,
  use_backup_mode BOOLEAN NOT NULL DEFAULT false,
  reflection TEXT DEFAULT '',
  checkpoint_answers JSONB DEFAULT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (user_id, campaign_id, day_number)
);

CREATE INDEX IF NOT EXISTS idx_final15_tracker_user_campaign
  ON public.final15_tracker_days (user_id, campaign_id, day_number);

-- 5. Privacy-Safe Funnel & Engagement Events
CREATE TABLE IF NOT EXISTS public.final15_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  campaign_id UUID REFERENCES public.final15_campaigns(id) ON DELETE SET NULL,
  user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  event_type TEXT NOT NULL,
  utm_source TEXT,
  utm_campaign TEXT,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_final15_events_type_created
  ON public.final15_events (event_type, created_at DESC);

-- Enable Row Level Security
ALTER TABLE public.final15_campaigns ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.final15_drafts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.final15_attempts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.final15_tracker_days ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.final15_events ENABLE ROW LEVEL SECURITY;

-- Policies: Campaigns
DROP POLICY IF EXISTS "Anyone can read active final15 campaigns" ON public.final15_campaigns;
CREATE POLICY "Anyone can read active final15 campaigns"
  ON public.final15_campaigns FOR SELECT
  TO anon, authenticated
  USING (true);

DROP POLICY IF EXISTS "Admins can manage final15 campaigns" ON public.final15_campaigns;
CREATE POLICY "Admins can manage final15 campaigns"
  ON public.final15_campaigns FOR ALL
  TO authenticated
  USING (private.is_admin())
  WITH CHECK (private.is_admin());

-- Policies: Drafts (owner only)
DROP POLICY IF EXISTS "Users manage own final15 drafts" ON public.final15_drafts;
CREATE POLICY "Users manage own final15 drafts"
  ON public.final15_drafts FOR ALL
  TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

-- Policies: Attempts (owner read, insert & update scoped strictly to auth.uid())
DROP POLICY IF EXISTS "Users read own final15 attempts" ON public.final15_attempts;
CREATE POLICY "Users read own final15 attempts"
  ON public.final15_attempts FOR SELECT
  TO authenticated
  USING (auth.uid() = user_id);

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

-- Policies: Tracker Days (owner only)
DROP POLICY IF EXISTS "Users manage own final15 tracker days" ON public.final15_tracker_days;
CREATE POLICY "Users manage own final15 tracker days"
  ON public.final15_tracker_days FOR ALL
  TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

-- Policies: Events (anyone can log allowlisted funnel events; admins read aggregate via RPC)
DROP POLICY IF EXISTS "Insert final15 events" ON public.final15_events;
CREATE POLICY "Insert final15 events"
  ON public.final15_events FOR INSERT
  TO anon, authenticated
  WITH CHECK (
    (user_id IS NULL OR auth.uid() = user_id)
    AND event_type IN (
      'landing_visit',
      'cta_start_click',
      'assessment_start',
      'download_pdf_report',
      'download_pdf_tracker',
      'download_xlsx_tracker'
    )
  );

-- Transactional Single-Submission RPC
CREATE OR REPLACE FUNCTION public.submit_final15_attempt(
  p_campaign_id UUID,
  p_idempotency_key TEXT,
  p_track TEXT,
  p_answers JSONB,
  p_mock_evidence JSONB,
  p_skill_scores JSONB,
  p_evidence_summary JSONB,
  p_priorities JSONB,
  p_personal_adjustments JSONB,
  p_ai_report JSONB,
  p_ai_status TEXT,
  p_scoring_version TEXT,
  p_tracker_days JSONB
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_existing public.final15_attempts%ROWTYPE;
  v_attempt_id UUID;
  v_day JSONB;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  -- Transaction-scoped lock per user + campaign to prevent simultaneous duplicate submits
  PERFORM pg_advisory_xact_lock(hashtext(v_uid::text || ':' || p_campaign_id::text));

  -- Check if already submitted (idempotent return if same key, otherwise reject duplicate)
  SELECT * INTO v_existing
  FROM public.final15_attempts
  WHERE user_id = v_uid AND campaign_id = p_campaign_id;

  IF FOUND THEN
    IF v_existing.idempotency_key = p_idempotency_key THEN
      RETURN jsonb_build_object('status', 'ok', 'attempt_id', v_existing.id, 'idempotent', true);
    ELSE
      RAISE EXCEPTION 'Diagnostic already completed for this campaign. View your dashboard and 15-day tracker.';
    END IF;
  END IF;

  INSERT INTO public.final15_attempts (
    user_id, campaign_id, idempotency_key, track, answers, mock_evidence,
    skill_scores, evidence_summary, priorities, personal_adjustments,
    ai_report, ai_status, scoring_version
  ) VALUES (
    v_uid, p_campaign_id, p_idempotency_key, p_track, p_answers, p_mock_evidence,
    p_skill_scores, p_evidence_summary, p_priorities, p_personal_adjustments,
    p_ai_report, COALESCE(p_ai_status, 'openai'), COALESCE(p_scoring_version, 'v3')
  )
  RETURNING id INTO v_attempt_id;

  -- Initialize 15-day tracker rows
  FOR v_day IN SELECT * FROM jsonb_array_elements(p_tracker_days)
  LOOP
    INSERT INTO public.final15_tracker_days (
      user_id, campaign_id, attempt_id, day_number, plan_date, phase,
      tasks, backup_task, planned_minutes
    ) VALUES (
      v_uid,
      p_campaign_id,
      v_attempt_id,
      (v_day->>'day_number')::INT,
      (v_day->>'plan_date')::DATE,
      v_day->>'phase',
      COALESCE(v_day->'tasks', '[]'::jsonb),
      COALESCE(v_day->'backup_task', '{}'::jsonb),
      COALESCE((v_day->>'planned_minutes')::INT, 60)
    )
    ON CONFLICT (user_id, campaign_id, day_number) DO NOTHING;
  END LOOP;

  -- Remove draft after successful submission
  DELETE FROM public.final15_drafts
  WHERE user_id = v_uid AND campaign_id = p_campaign_id;

  RETURN jsonb_build_object('status', 'ok', 'attempt_id', v_attempt_id, 'idempotent', false);
END;
$$;

REVOKE ALL ON FUNCTION public.submit_final15_attempt(UUID, TEXT, TEXT, JSONB, JSONB, JSONB, JSONB, JSONB, JSONB, JSONB, TEXT, TEXT, JSONB) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.submit_final15_attempt(UUID, TEXT, TEXT, JSONB, JSONB, JSONB, JSONB, JSONB, JSONB, JSONB, TEXT, TEXT, JSONB) TO authenticated;

-- Admin Aggregate Analytics RPC (zero individual sensitive circumstances exposed)
CREATE OR REPLACE FUNCTION public.get_final15_admin_analytics(p_campaign_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_result JSONB;
BEGIN
  IF NOT private.is_admin() THEN
    RAISE EXCEPTION 'Admin access required';
  END IF;

  SELECT jsonb_build_object(
    'landing_visits', (SELECT count(*) FROM public.final15_events WHERE (p_campaign_id IS NULL OR campaign_id = p_campaign_id) AND event_type = 'landing_visit'),
    'signup_clicks', (SELECT count(*) FROM public.final15_events WHERE (p_campaign_id IS NULL OR campaign_id = p_campaign_id) AND event_type = 'cta_start_click'),
    'assessment_starts', (SELECT count(*) FROM public.final15_events WHERE (p_campaign_id IS NULL OR campaign_id = p_campaign_id) AND event_type = 'assessment_start'),
    'active_drafts', (SELECT count(*) FROM public.final15_drafts WHERE (p_campaign_id IS NULL OR campaign_id = p_campaign_id)),
    'completions', (SELECT count(*) FROM public.final15_attempts WHERE (p_campaign_id IS NULL OR campaign_id = p_campaign_id)),
    'bdes_count', (SELECT count(*) FROM public.final15_attempts WHERE (p_campaign_id IS NULL OR campaign_id = p_campaign_id) AND track = 'B.Des'),
    'mdes_count', (SELECT count(*) FROM public.final15_attempts WHERE (p_campaign_id IS NULL OR campaign_id = p_campaign_id) AND track = 'M.Des'),
    'ai_fallbacks', (SELECT count(*) FROM public.final15_attempts WHERE (p_campaign_id IS NULL OR campaign_id = p_campaign_id) AND ai_status = 'fallback'),
    'first_task_activations', (
      SELECT count(DISTINCT user_id) FROM public.final15_tracker_days
      WHERE (p_campaign_id IS NULL OR campaign_id = p_campaign_id) AND array_length(completed_task_ids, 1) > 0
    ),
    'completed_tracker_days', (
      SELECT count(*) FROM public.final15_tracker_days
      WHERE (p_campaign_id IS NULL OR campaign_id = p_campaign_id) AND is_completed = true
    ),
    'downloads', (
      SELECT count(*) FROM public.final15_events
      WHERE (p_campaign_id IS NULL OR campaign_id = p_campaign_id) AND event_type IN ('download_pdf_report', 'download_pdf_tracker', 'download_xlsx_tracker')
    ),
    'top_priorities', (
      SELECT COALESCE(jsonb_agg(row_to_json(t)), '[]'::jsonb)
      FROM (
        SELECT p_item->>'skill' AS skill, count(*) AS cnt
        FROM public.final15_attempts a, jsonb_array_elements(a.priorities) p_item
        WHERE (p_campaign_id IS NULL OR a.campaign_id = p_campaign_id)
        GROUP BY p_item->>'skill'
        ORDER BY cnt DESC
        LIMIT 8
      ) t
    )
  ) INTO v_result;

  RETURN v_result;
END;
$$;

REVOKE ALL ON FUNCTION public.get_final15_admin_analytics(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_final15_admin_analytics(UUID) TO authenticated;

-- Safe RPC for students to persist Target Stream updates on their own attempt
CREATE OR REPLACE FUNCTION public.update_final15_stream(
  p_campaign_id UUID,
  p_stream TEXT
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
  SET answers = jsonb_set(COALESCE(answers, '{}'::jsonb), '{A01b}', to_jsonb(p_stream), true)
  WHERE user_id = v_uid AND campaign_id = p_campaign_id;
END;
$$;

REVOKE ALL ON FUNCTION public.update_final15_stream(UUID, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.update_final15_stream(UUID, TEXT) TO authenticated;

-- Safe RPC for Focus Batch students to enrich their Final 15 plan with portal evaluation & mock evidence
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

REVOKE ALL ON FUNCTION public.update_final15_evaluation_evidence(UUID, JSONB, JSONB, JSONB, JSONB) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.update_final15_evaluation_evidence(UUID, JSONB, JSONB, JSONB, JSONB) TO authenticated;

-- Free / Guest user leads captured from /final15 before portal login
CREATE TABLE IF NOT EXISTS public.final15_free_leads (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  email TEXT NOT NULL,
  phone TEXT NOT NULL,
  track TEXT NOT NULL DEFAULT 'B.Des',
  stream TEXT DEFAULT 'Open / Exploring multiple',
  utm_source TEXT,
  utm_campaign TEXT,
  source TEXT DEFAULT '/final15',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.final15_free_leads ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Allow public insert final15_free_leads" ON public.final15_free_leads;
CREATE POLICY "Allow public insert final15_free_leads"
ON public.final15_free_leads FOR INSERT TO anon, authenticated
WITH CHECK (length(trim(name)) > 0 AND length(trim(phone)) > 0);

DROP POLICY IF EXISTS "Admin select final15_free_leads" ON public.final15_free_leads;
CREATE POLICY "Admin select final15_free_leads"
ON public.final15_free_leads FOR SELECT TO authenticated
USING (private.is_admin());

DROP POLICY IF EXISTS "Admin delete final15_free_leads" ON public.final15_free_leads;
CREATE POLICY "Admin delete final15_free_leads"
ON public.final15_free_leads FOR DELETE TO authenticated
USING (private.is_admin());

CREATE INDEX IF NOT EXISTS idx_final15_free_leads_created_at ON public.final15_free_leads (created_at DESC);
