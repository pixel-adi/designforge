export type QuestionPart = 'all' | 'A' | 'B';
export type QuestionType = 'all' | 'MCQ' | 'MSQ' | 'NAT' | 'SUBJECTIVE';
export type QuestionDifficulty = 'all' | 'Low' | 'Medium' | 'High';
export type PracticeStatusFilter = 'all' | 'unattempted' | 'practiced' | 'bookmarked';
export type ExamFilter = 'all' | 'nid' | 'uceed' | 'ceed' | 'nift' | 'pyq' | 'focus';
export type QuestionCategory = 'PYQ' | 'CURRENT_AFFAIRS' | 'DRILL' | 'ORIGINAL';
export type CategoryFilter = 'all' | QuestionCategory;

export interface QuestionOption {
  id: string;
  question_id: string;
  content_text: string;
  media_url?: string | null;
  is_correct?: boolean;
}

export interface QuestionItem {
  id: string;
  external_id?: string | null;
  type: 'MCQ' | 'MSQ' | 'NAT' | 'SUBJECTIVE';
  part: 'A' | 'B';
  difficulty: 'Low' | 'Medium' | 'High';
  level?: string | null;
  stream?: string | null;
  question_category?: QuestionCategory | string | null;
  topic?: string | null;
  focus_area?: string[] | null;
  content_text: string;
  show_deliverable?: string | null;
  what_it_tests?: string | null;
  best_approach?: string | null;
  evaluation_criteria?: string[] | null;
  context_card?: string | null;
  pyq_relevance?: string | null;
  pyq_years?: string[] | null;
  related_pyqs?: string | null;
  related_pyq_ids?: string[] | null;
  media_url?: string | null;
  topics?: string[];
  pyq_tag?: string | null;
  created_at?: string;
  sample_answer?: string | null;
  explanation?: string | null;
  solution_text?: string | null;
  correct_answer?: string | null;
  answer_key?: string | null;
  answer?: string | null;
  exam_options?: QuestionOption[];
}

export interface QuestionBankFilters {
  exam: ExamFilter;
  part: QuestionPart;
  type: QuestionType;
  difficulty: QuestionDifficulty;
  domain: string;
  level?: string;
  stream?: string;
  category?: CategoryFilter;
  practiceStatus: PracticeStatusFilter;
  searchQuery: string;
}
