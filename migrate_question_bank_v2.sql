-- ============================================================================
-- Designforge Question Bank V2 — Additive, Zero-Breakage Schema Migration
-- ============================================================================
-- SAFE TO RUN ON BOTH MUMBAI AND SYDNEY:
-- - Additive-only (ADD COLUMN IF NOT EXISTS)
-- - Zero DROP, zero ALTER TYPE, zero DELETE, zero overwrites of existing rows
-- - Preserves all 5,198+ existing questions, 7,828+ options, and 726+ mock links
-- ============================================================================

ALTER TABLE exam_questions ADD COLUMN IF NOT EXISTS external_id TEXT;
ALTER TABLE exam_questions ADD COLUMN IF NOT EXISTS level TEXT;
ALTER TABLE exam_questions ADD COLUMN IF NOT EXISTS stream TEXT;
ALTER TABLE exam_questions ADD COLUMN IF NOT EXISTS question_category TEXT DEFAULT 'ORIGINAL';
ALTER TABLE exam_questions ADD COLUMN IF NOT EXISTS topic TEXT;
ALTER TABLE exam_questions ADD COLUMN IF NOT EXISTS focus_area TEXT[];
ALTER TABLE exam_questions ADD COLUMN IF NOT EXISTS show_deliverable TEXT;
ALTER TABLE exam_questions ADD COLUMN IF NOT EXISTS what_it_tests TEXT;
ALTER TABLE exam_questions ADD COLUMN IF NOT EXISTS best_approach TEXT;
ALTER TABLE exam_questions ADD COLUMN IF NOT EXISTS evaluation_criteria TEXT[];
ALTER TABLE exam_questions ADD COLUMN IF NOT EXISTS context_card TEXT;
ALTER TABLE exam_questions ADD COLUMN IF NOT EXISTS pyq_relevance TEXT;
ALTER TABLE exam_questions ADD COLUMN IF NOT EXISTS pyq_years TEXT[];
ALTER TABLE exam_questions ADD COLUMN IF NOT EXISTS related_pyqs TEXT;
ALTER TABLE exam_questions ADD COLUMN IF NOT EXISTS related_pyq_ids TEXT[];

-- Partial unique index on external_id so re-importing CSVs updates in-place cleanly
-- without interfering with legacy rows that have external_id IS NULL
CREATE UNIQUE INDEX IF NOT EXISTS idx_exam_questions_external_id_unique
  ON exam_questions(external_id)
  WHERE external_id IS NOT NULL;

-- Fast B-Tree & GIN indexes for Student Question Bank & Admin Cleanup queries
CREATE INDEX IF NOT EXISTS idx_exam_questions_level ON exam_questions(level);
CREATE INDEX IF NOT EXISTS idx_exam_questions_stream ON exam_questions(stream);
CREATE INDEX IF NOT EXISTS idx_exam_questions_category ON exam_questions(question_category);
CREATE INDEX IF NOT EXISTS idx_exam_questions_context_card ON exam_questions(context_card);
CREATE INDEX IF NOT EXISTS idx_exam_questions_focus_area ON exam_questions USING GIN(focus_area);

-- Trigram GIN indexes for sub-5ms ILIKE search across 5,200+ questions
CREATE EXTENSION IF NOT EXISTS pg_trgm;
CREATE INDEX IF NOT EXISTS idx_exam_questions_content_trgm ON exam_questions USING GIN(content_text gin_trgm_ops);
CREATE INDEX IF NOT EXISTS idx_exam_questions_stream_trgm ON exam_questions USING GIN(stream gin_trgm_ops);
CREATE INDEX IF NOT EXISTS idx_exam_questions_topic_trgm ON exam_questions USING GIN(topic gin_trgm_ops);
CREATE INDEX IF NOT EXISTS idx_exam_questions_pyq_tag_trgm ON exam_questions USING GIN(pyq_tag gin_trgm_ops);

-- Refresh PostgREST schema cache
NOTIFY pgrst, 'reload schema';
