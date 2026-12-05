-- Migration: Add Best Sketches curation columns to exam_responses and privacy-safe RPC
-- Run this in the Supabase SQL Editor before deploying the Best Sketches gallery.

ALTER TABLE public.exam_responses
  ADD COLUMN IF NOT EXISTS is_best_sketch BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS best_sketch_featured_at TIMESTAMPTZ DEFAULT NULL;

CREATE INDEX IF NOT EXISTS idx_exam_responses_best_sketch
  ON public.exam_responses (best_sketch_featured_at DESC)
  WHERE is_best_sketch = true;

-- Privacy-safe RPC returning only non-PII reference fields for featured sketches
DROP FUNCTION IF EXISTS public.get_best_sketches();

CREATE OR REPLACE FUNCTION public.get_best_sketches()
RETURNS TABLE (
  response_id UUID,
  question_id UUID,
  question_text TEXT,
  question_media_url TEXT,
  exam_name TEXT,
  level_category TEXT,
  topic TEXT,
  max_marks NUMERIC,
  file_url TEXT,
  answer_text TEXT,
  marks_awarded NUMERIC,
  rubric_marks JSONB,
  mentor_comments TEXT,
  mentor_improvements TEXT,
  author_first_name TEXT,
  is_focus_batch_student BOOLEAN,
  featured_at TIMESTAMPTZ
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    r.id AS response_id,
    q.id AS question_id,
    COALESCE(q.content_text, '') AS question_text,
    q.media_url AS question_media_url,
    CASE
      WHEN COALESCE(t.title, p.name, '') ILIKE '%UCEED%' THEN 'UCEED'
      WHEN COALESCE(t.title, p.name, '') ILIKE '%CEED%' THEN 'CEED'
      WHEN COALESCE(t.title, p.name, '') ILIKE '%NIFT%' THEN 'NIFT'
      WHEN COALESCE(t.title, p.name, '') ILIKE '%NID%' THEN 'NID'
      ELSE COALESCE(p.name, t.title, 'Design Mock')
    END AS exam_name,
    COALESCE(
      NULLIF(trim(to_jsonb(q)->>'level'), ''),
      CASE
        WHEN to_jsonb(t)->>'program_format' = 'masters' THEN 'M.Des'
        WHEN to_jsonb(t)->>'program_format' = 'bachelors' THEN 'B.Des'
        WHEN to_jsonb(t)->>'program_format' = 'both' THEN 'B.Des & M.Des'
        WHEN COALESCE(t.title, p.name, '') ~* '(m\.?des|ceed)' THEN 'M.Des'
        WHEN COALESCE(t.title, p.name, '') ~* '(b\.?des|uceed)' THEN 'B.Des'
        ELSE 'General'
      END
    ) AS level_category,
    COALESCE(q.topics[1], q.pyq_tag, 'Subjective Sketching') AS topic,
    COALESCE(
      NULLIF((to_jsonb(tq)->>'marks')::numeric, 0),
      NULLIF((to_jsonb(q)->>'marks')::numeric, 0),
      15
    ) AS max_marks,
    r.file_url,
    r.answer_text,
    r.marks_awarded,
    r.rubric_marks,
    r.mentor_comments,
    r.mentor_improvements,
    COALESCE(NULLIF(split_part(trim(c.name), ' ', 1), ''), 'Student') AS author_first_name,
    (c.access_level = 'focus_batch') AS is_focus_batch_student,
    COALESCE(r.best_sketch_featured_at, now()) AS featured_at
  FROM public.exam_responses r
  JOIN public.exam_questions q ON q.id = r.question_id
  JOIN public.exam_attempts a ON a.id = r.attempt_id
  JOIN public.exam_candidates c ON c.id = a.candidate_id
  LEFT JOIN public.exam_tests t ON t.id = a.test_id
  LEFT JOIN public.exam_test_questions tq ON tq.test_id = a.test_id AND tq.question_id = q.id
  LEFT JOIN public.exam_programs p ON p.id = t.program_id
  WHERE r.is_best_sketch = true
    AND r.file_url IS NOT NULL
    AND length(trim(r.file_url)) > 0
    AND trim(r.file_url) <> '[]'
  ORDER BY COALESCE(r.best_sketch_featured_at, now()) DESC;
$$;

REVOKE ALL ON FUNCTION public.get_best_sketches() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_best_sketches() TO authenticated;
