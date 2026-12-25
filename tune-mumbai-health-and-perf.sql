-- =========================================================================
-- Designforge Mumbai (ap-south-1): Post-Migration Health, Indexes & Vacuum
-- Safe and idempotent — run in Mumbai Supabase -> SQL Editor
-- Note: In Supabase SQL Editor, run Section 1 & 2 first; run Section 3
-- (VACUUM) separately if the editor wraps multi-statement blocks in a TX.
-- =========================================================================

-- 1. Covering indexes for all Foreign Keys (eliminates unindexed_foreign_keys warnings & speeds up joins)
CREATE INDEX IF NOT EXISTS idx_exam_attempts_candidate_id
  ON public.exam_attempts (candidate_id);

CREATE INDEX IF NOT EXISTS idx_exam_attempts_test_id
  ON public.exam_attempts (test_id);

CREATE INDEX IF NOT EXISTS idx_exam_attempts_eval_queue
  ON public.exam_attempts (part_b_evaluation_status, completed_at DESC)
  WHERE completed_at IS NOT NULL AND part_b_answered > 0;

CREATE INDEX IF NOT EXISTS idx_assignment_submissions_candidate_id
  ON public.assignment_submissions (candidate_id);

CREATE INDEX IF NOT EXISTS idx_exam_feature_requests_candidate_id
  ON public.exam_feature_requests (candidate_id);

CREATE INDEX IF NOT EXISTS idx_final15_attempts_user_id
  ON public.final15_attempts (user_id);

CREATE INDEX IF NOT EXISTS idx_final15_drafts_user_id
  ON public.final15_drafts (user_id);

CREATE INDEX IF NOT EXISTS idx_final15_events_user_id
  ON public.final15_events (user_id);

CREATE INDEX IF NOT EXISTS idx_final15_tracker_days_attempt_id
  ON public.final15_tracker_days (attempt_id);

CREATE INDEX IF NOT EXISTS idx_prep_diagnostic_scores_candidate_id
  ON public.prep_diagnostic_scores (candidate_id);

CREATE INDEX IF NOT EXISTS idx_prep_enrolments_candidate_id
  ON public.prep_enrolments (candidate_id);

CREATE INDEX IF NOT EXISTS idx_prep_task_completions_candidate_id
  ON public.prep_task_completions (candidate_id);

-- 2. Apply sensible 25 MB upload limits on public media buckets (prevents accidental oversized uploads)
UPDATE storage.buckets
SET file_size_limit = 26214400
WHERE id IN ('question-media', 'content-uploads', 'assignment-submissions')
  AND file_size_limit IS NULL;

-- 3. Refresh query planner statistics across all newly migrated tables
ANALYZE public.exam_responses;
ANALYZE public.exam_questions;
ANALYZE public.exam_options;
ANALYZE public.exam_attempts;
ANALYZE public.exam_candidates;
ANALYZE public.exam_tests;
ANALYZE public.exam_test_questions;
ANALYZE public.final15_attempts;
ANALYZE public.final15_tracker_days;
ANALYZE public.final15_events;
ANALYZE public.registrations;

NOTIFY pgrst, 'reload schema';
