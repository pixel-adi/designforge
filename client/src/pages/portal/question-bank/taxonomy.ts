import type { QuestionCategory } from './types';

export const LEVEL_OPTIONS = [
  'B.Des',
  'M.Des',
  'Both',
  'UCEED',
  'CEED',
  'NIFT',
] as const;

export const STREAM_OPTIONS = [
  'Communication Design',
  'Product Design',
  'Information Design',
  'Animation Film Design',
  'Ceramic & Glass Design',
  'Interaction Design',
  'Textile Design',
  'Graphic Design',
  'Film & Video Communication',
  'Exhibition Design',
  'Furniture & Interior Design',
  'Toy & Game Design',
  'Transportation & Automobile Design',
  'Universal Design',
  'General / Aptitude',
] as const;

export const CATEGORY_OPTIONS: { id: QuestionCategory; label: string; shortLabel: string }[] = [
  { id: 'PYQ', label: 'Previous Year Questions (PYQs)', shortLabel: 'PYQs' },
  { id: 'CURRENT_AFFAIRS', label: 'Current Affairs & Context Cards', shortLabel: 'Current Affairs' },
  { id: 'DRILL', label: 'Studio Drills & Concept Exercises', shortLabel: 'Studio Drills' },
  { id: 'ORIGINAL', label: 'Designforge Originals', shortLabel: 'Originals' },
];

export const RELEVANCE_OPTIONS = ['Low', 'Medium', 'High'] as const;

/**
 * Canonical Master CSV headers (26 columns):
 * - Group A: DB UUID, ID, Part, Type, Category, Level, Stream, Difficulty, Topic, Focus Area
 * - Group B: Question, Show, Question Image
 * - Group C: What It Tests, Best Approach, Evaluation Criteria, Context Card, PYQ Relevance, PYQ Years, Related PYQs, Related PYQ IDs
 * - Group D: Option 1..4, Is Correct 1..4, Option Image 1..4
 */
export const MASTER_CSV_HEADERS = [
  'DB UUID',
  'ID',
  'Part',
  'Type',
  'Category',
  'Level',
  'Stream',
  'Difficulty',
  'Topic',
  'Focus Area',
  'Question',
  'Show',
  'Question Image',
  'What It Tests',
  'Best Approach',
  'Evaluation Criteria',
  'Context Card',
  'PYQ Relevance',
  'PYQ Years',
  'Related PYQs',
  'Related PYQ IDs',
  'Option 1',
  'Is Correct 1',
  'Option Image 1',
  'Option 2',
  'Is Correct 2',
  'Option Image 2',
  'Option 3',
  'Is Correct 3',
  'Option Image 3',
  'Option 4',
  'Is Correct 4',
  'Option Image 4',
] as const;

export function splitCommaTags(val: unknown): string[] {
  if (!val) return [];
  if (Array.isArray(val)) {
    return val.map(v => String(v).trim()).filter(Boolean);
  }
  return String(val)
    .split(',')
    .map(s => s.trim())
    .filter(Boolean);
}

export function mergeUniqueTags(...lists: (string[] | undefined | null)[]): string[] {
  const seen = new Map<string, string>();
  for (const list of lists) {
    if (!list) continue;
    for (const item of list) {
      const clean = item.trim();
      if (!clean) continue;
      const key = clean.toLowerCase();
      if (!seen.has(key)) seen.set(key, clean);
    }
  }
  return Array.from(seen.values());
}

/**
 * Infers QuestionCategory cleanly without ever confusing topic-tags with PYQs.
 */
export function inferQuestionCategory(params: {
  explicitCategory?: string;
  externalId?: string;
  contextCard?: string | null;
  pyqTag?: string | null;
  pyqYears?: string[];
  hasLevelOrStream?: boolean;
}): QuestionCategory {
  const raw = (params.explicitCategory || '').trim().toUpperCase().replace(/[\s-]+/g, '_');
  if (raw === 'PYQ' || raw === 'PYQS') return 'PYQ';
  if (raw === 'CURRENT_AFFAIRS' || raw === 'CURRENTAFFAIRS' || raw === 'CA') return 'CURRENT_AFFAIRS';
  if (raw === 'DRILL' || raw === 'STUDIO_DRILL' || raw === 'STUDIO_DRILLS') return 'DRILL';
  if (raw === 'ORIGINAL' || raw === 'ORIGINALS' || raw === 'PRACTICE') return 'ORIGINAL';

  const extId = (params.externalId || '').trim().toUpperCase();
  const ctx = (params.contextCard || '').trim();
  if (extId.startsWith('CA-') || (ctx && ctx.toLowerCase() !== 'none')) {
    return 'CURRENT_AFFAIRS';
  }
  if (/^[BM]\d+-Q\d+/i.test(extId)) {
    return 'DRILL';
  }
  if (/^(NID|CEED|UCEED|NIFT)/i.test(extId)) {
    return 'PYQ';
  }

  const pyqTag = (params.pyqTag || '').trim();
  if (pyqTag && /\b(19|20)\d{2}\b/.test(pyqTag) && !/original|designforge|practice/i.test(pyqTag)) {
    return 'PYQ';
  }

  if (params.hasLevelOrStream && params.pyqYears && params.pyqYears.length > 0 && !extId) {
    return 'PYQ';
  }

  return 'ORIGINAL';
}

export function getRowValIgnoreCase(row: Record<string, any>, aliases: string[]): string | undefined {
  const keys = Object.keys(row);
  for (const alias of aliases) {
    const target = alias.toLowerCase().trim();
    const matched = keys.find(k => k.toLowerCase().trim() === target);
    if (matched !== undefined && row[matched] !== undefined && row[matched] !== null) {
      return String(row[matched]);
    }
  }
  return undefined;
}

export function detectCsvFormat(headers: string[]): 'v2_master' | 'v2_studio' | 'v1_legacy' {
  const lower = new Set(headers.map(h => h.toLowerCase().trim()));
  if (lower.has('db uuid') || (lower.has('category') && lower.has('stream'))) {
    return 'v2_master';
  }
  if (lower.has('stream') || lower.has('best approach') || lower.has('evaluation criteria') || lower.has('context card') || lower.has('what it tests')) {
    return 'v2_studio';
  }
  return 'v1_legacy';
}

export type ProgramLevelTarget = 'bachelors' | 'masters' | 'both';
export type CurrentAffairsPolicy = 'exclude' | 'cap_1' | 'cap_2' | 'allow';

export function isCurrentAffairsQuestion(q: {
  question_category?: string | null;
  external_id?: string | null;
  context_card?: string | null;
  pyq_tag?: string | null;
}): boolean {
  if (q.question_category === 'CURRENT_AFFAIRS') return true;
  const ext = (q.external_id || '').trim().toUpperCase();
  if (ext.startsWith('CA-')) return true;
  const ctx = (q.context_card || '').trim().toLowerCase();
  if (ctx && ctx !== 'none') return true;
  if ((q.pyq_tag || '').trim().toLowerCase() === 'current affairs') return true;
  return false;
}

export function inferQuestionDegree(q: {
  level?: string | null;
  pyq_tag?: string | null;
  external_id?: string | null;
}): 'bachelors' | 'masters' | 'both' | 'unassigned' {
  const lvl = (q.level || '').trim().toLowerCase();
  if (lvl === 'both') return 'both';
  if (lvl === 'b.des' || lvl === 'bdes' || lvl === 'uceed' || lvl === 'bachelors') return 'bachelors';
  if (lvl === 'm.des' || lvl === 'mdes' || lvl === 'ceed' || lvl === 'masters') return 'masters';

  const ext = (q.external_id || '').trim().toUpperCase();
  if (/^(B\d+-Q|CA-B-)/.test(ext)) return 'bachelors';
  if (/^(M\d+-Q|CA-M-)/.test(ext)) return 'masters';

  const tag = (q.pyq_tag || '').toUpperCase();
  if (/\bUCEED\b|\bB\.?DES\b/.test(tag)) return 'bachelors';
  if (/\bCEED\b|\bM\.?DES\b/.test(tag)) return 'masters';

  return 'unassigned';
}

export function matchesProgramTarget(
  q: { level?: string | null; pyq_tag?: string | null; external_id?: string | null },
  target: ProgramLevelTarget,
  strictOnly: boolean = false
): boolean {
  if (target === 'both') return true;
  const qDeg = inferQuestionDegree(q);
  if (qDeg === 'both' || qDeg === target) return true;
  if (qDeg === 'unassigned') return !strictOnly;
  return false;
}
