import { clsx, type ClassValue } from "clsx"
import { twMerge } from "tailwind-merge"

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

/**
 * Rounds any score to strictly at most two decimal places.
 */
export function roundScore(value: number | string | null | undefined): number {
  if (value === null || value === undefined || value === '') return 0;
  const num = typeof value === 'string' ? parseFloat(value) : value;
  if (isNaN(num)) return 0;
  return Math.round(num * 100) / 100;
}

/**
 * Formats a score to at most 2 decimal places without trailing zeros (e.g. "12.5", "12.25", "12").
 */
export function formatScore(value: number | string | null | undefined): string {
  if (value === null || value === undefined || value === '') return '0';
  const rounded = roundScore(value);
  return rounded.toFixed(2).replace(/\.?0+$/, '');
}

/**
 * Resolves the accurate maximum allotted marks for a Part B subjective question.
 * Fallbacks safely if marks were not explicitly recorded in exam_test_questions,
 * and guarantees maxMarks is never lower than an already-awarded score.
 */
export function resolvePartBMaxMarks(q: any, test?: any, awardedMarks?: number | string | null): number {
  const numericAwarded =
    awardedMarks != null && awardedMarks !== '' && !isNaN(Number(awardedMarks))
      ? Number(awardedMarks)
      : (q?.marks_awarded != null && !isNaN(Number(q.marks_awarded)) ? Number(q.marks_awarded) : 0);

  let resolved = 0;

  if (q) {
    // Check all common locations where allotted marks might be attached on question or response
    const candidateMarks = 
      q.marks ?? 
      q.test_question_marks ?? 
      q.maxMarks ?? 
      q.max_marks ??
      q.exam_questions?.marks ?? 
      q.exam_questions?.test_question_marks ?? 
      q.exam_questions?.maxMarks;

    if (candidateMarks != null && !isNaN(Number(candidateMarks)) && Number(candidateMarks) > 0) {
      resolved = Number(candidateMarks);
    }
  }

  if (resolved <= 0) {
    // Test format heuristics
    const testTitle = (test?.title || '').toLowerCase();
    const progName = (test?.exam_programs?.name || '').toLowerCase();
    const progFormat = (test?.program_format || '').toLowerCase();

    const isCeed = testTitle.includes('ceed') || progName.includes('ceed') || testTitle.includes('m.des') || testTitle.includes('mdes') || progFormat === 'masters';
    if (isCeed && !testTitle.includes('uceed') && !progName.includes('uceed')) {
      resolved = 20;
    } else {
      resolved = 15;
    }
  }

  // Never display/compute a max mark lower than the actual evaluated score
  if (numericAwarded > resolved) {
    const standardBrackets = [20, 25, 30, 35, 40, 50, 60, 75, 100];
    const matchedBracket = standardBrackets.find(b => b >= numericAwarded);
    resolved = matchedBracket ?? Math.ceil(numericAwarded / 5) * 5;
  }

  return resolved;
}

/**
 * Safely validates if a string is a valid PostgreSQL UUID.
 * Prevents invalid input syntax errors (22P02) from dropping database API success rates.
 */
export function isValidUuid(id?: string | null): boolean {
  if (!id || typeof id !== 'string') return false;
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id);
}
