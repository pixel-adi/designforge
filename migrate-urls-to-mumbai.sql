-- ==============================================================================
-- Rewrite stored Sydney Supabase URLs -> Mumbai Supabase URLs
-- Run AFTER restoring the database dump onto pwobypkzinssxcjaxlph
-- ==============================================================================

DO $$
DECLARE
  old_url CONSTANT TEXT := 'https://tbacsyjfbwaqobtmbwdr.supabase.co';
  new_url CONSTANT TEXT := 'https://pwobypkzinssxcjaxlph.supabase.co';
BEGIN
  -- 1. Part B & exam response file URLs
  UPDATE public.exam_responses
  SET file_url = REPLACE(file_url, old_url, new_url)
  WHERE file_url LIKE '%' || old_url || '%';

  -- 2. Exam questions media URLs
  UPDATE public.exam_questions
  SET media_url = REPLACE(media_url, old_url, new_url)
  WHERE media_url LIKE '%' || old_url || '%';

  IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='exam_questions' AND column_name='reference_solution_url') THEN
    UPDATE public.exam_questions
    SET reference_solution_url = REPLACE(reference_solution_url, old_url, new_url)
    WHERE reference_solution_url LIKE '%' || old_url || '%';
  END IF;

  -- 3. Candidate avatars / profile URLs
  UPDATE public.exam_candidates
  SET avatar_url = REPLACE(avatar_url, old_url, new_url)
  WHERE avatar_url LIKE '%' || old_url || '%';

  -- 4. Study materials, assignments, class notes
  IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='study_materials' AND column_name='file_url') THEN
    UPDATE public.study_materials SET file_url = REPLACE(file_url, old_url, new_url) WHERE file_url LIKE '%' || old_url || '%';
  END IF;

  IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='assignments' AND column_name='file_url') THEN
    UPDATE public.assignments SET file_url = REPLACE(file_url, old_url, new_url) WHERE file_url LIKE '%' || old_url || '%';
  END IF;

  IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='class_notes' AND column_name='file_url') THEN
    UPDATE public.class_notes SET file_url = REPLACE(file_url, old_url, new_url) WHERE file_url LIKE '%' || old_url || '%';
  END IF;
END $$;
