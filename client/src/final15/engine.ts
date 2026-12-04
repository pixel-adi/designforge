import {
  FINAL15_ACTIONS,
  FINAL15_CONSTRAINTS,
  FINAL15_RULES,
  FINAL15_SKILLS,
  SkillKey,
  TrackType,
} from "./spec";
import { ExerciseRecord, selectExerciseForSkill } from "./exercises";

export type EvidenceConfidence = "well_supported" | "provisional" | "contradictory" | "unmeasured";

export interface SkillStanding {
  skill: SkillKey;
  name: string;
  description: string;
  score: number | null; // 10..90 or null if unmeasured
  standingLabel: "Strong" | "Developing" | "Needs Attention" | "Unmeasured";
  confidence: EvidenceConfidence;
  signalCount: number;
  positiveReasons: string[];
  negativeReasons: string[];
  subGaps: string[];
  mockCorroboration?: string | null;
}

export interface PriorityGap {
  rank: 1 | 2;
  skill: SkillKey;
  skillName: string;
  score: number | null;
  needScore: number;
  reason: string;
  subGaps: string[];
  exercise: ExerciseRecord;
}

export interface StrengthItem {
  skill: SkillKey;
  skillName: string;
  score: number;
  confidence: EvidenceConfidence;
  reasons: string[];
  maintenanceExercise: ExerciseRecord;
}

export interface PersonalAdjustments {
  weekdayMinutes: number;
  weekendMinutes: number;
  backupMinutes: number;
  gentleLoad: boolean;
  obstacleTitle: string;
  obstacleStrategy: string;
  ifThenPlan: string;
  unresolvedLogistics: string | null;
  learningPreference: string;
  studentGoal: string;
}

export interface TrackerTask {
  id: string;
  kind: "primary" | "secondary" | "maintenance" | "review";
  skill: SkillKey;
  title: string;
  duration_minutes: number;
  success_criterion: string;
  exercise_id?: string;
  question_bank_filter?: { exam?: string; part?: string; level?: string };
}

export interface PlannedDay {
  day_number: number;
  plan_date: string; // YYYY-MM-DD
  phase: string;
  is_checkpoint: boolean;
  is_past_or_compressed: boolean;
  planned_minutes: number;
  tasks: TrackerTask[];
  backup_task: {
    title: string;
    duration_minutes: number;
    success_criterion: string;
  };
  expected_outcome: string;
}

export interface MockEvidenceSummary {
  totalMockAttempts: number;
  avgPartAPercent: number | null;
  avgPartBPercent: number | null;
  partBCount: number;
}

export interface DeterministicAnalysis {
  track: TrackType;
  scoringVersion: string;
  readinessBand: "Strong Foundation" | "Steady Progress" | "Targeted Focus Needed";
  overallIndex: number | null;
  skills: Record<SkillKey, SkillStanding>;
  strengths: StrengthItem[];
  priorities: PriorityGap[];
  personal: PersonalAdjustments;
  mockEvidence: MockEvidenceSummary | null;
  schedule: PlannedDay[];
  daysAvailable: number;
}

export interface Final15Report {
  headline: string;
  where_you_stand: {
    summary: string;
    key_signals: string[];
    contradictions: string[];
    to_verify: string[];
  };
  whats_working: Array<{
    skill: string;
    why_it_works: string;
    keep_doing: string;
  }>;
  whats_not_working: Array<{
    skill: string;
    bottleneck: string;
    exam_impact: string;
    root_type: "Skill" | "Execution" | "Habit";
    fix_strategy: string;
  }>;
  immediate_steps: Array<{
    exercise_name: string;
    time_required: string;
    repetitions: string;
    steps: string[];
    completion_criterion: string;
    review_cue: string;
  }>;
  plan_highlights: Array<{
    phase: string;
    focus: string;
    target: string;
  }>;
  confidence_readiness: {
    difficult_question_rule: string;
    time_pressure_rule: string;
    recovery_cue: string;
    exam_day_checklist: string[];
  };
}

const ALL_SKILLS: SkillKey[] = [
  "decode",
  "ideation",
  "visual",
  "communication",
  "reasoning",
  "awareness",
  "execution",
  "review",
];

function clamp(n: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, n));
}

function parseMinutes(choice: string | undefined, fallback: number): number {
  if (!choice) return fallback;
  const lower = choice.toLowerCase();
  if (lower.includes("10 min")) return 10;
  if (lower.includes("20 min")) return 20;
  if (lower.includes("30 min")) return 30;
  if (lower.includes("45 min")) return 45;
  if (lower.includes("90 min")) return 90;
  if (lower.includes("2 hour")) return 120;
  if (lower.includes("3 hour")) return 180;
  if (lower.includes("4+ hour")) return 240;
  return fallback;
}

function formatISODate(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export function evaluateFinal15(
  answers: Record<string, string>,
  options?: {
    mockEvidence?: MockEvidenceSummary | null;
    todayDate?: string; // YYYY-MM-DD
    campaignStartDate?: string;
    campaignEndDate?: string;
  }
): DeterministicAnalysis {
  const track: TrackType = answers["A01"] === "M.Des" ? "M.Des" : "B.Des";

  // 1. Collect rule observations per skill
  const acc: Record<
    SkillKey,
    {
      weightedSum: number;
      weightSum: number;
      directCount: number;
      posCount: number;
      negCount: number;
      posReasons: string[];
      negReasons: string[];
      subGaps: Set<string>;
    }
  > = {} as any;

  for (const s of ALL_SKILLS) {
    acc[s] = {
      weightedSum: 0,
      weightSum: 0,
      directCount: 0,
      posCount: 0,
      negCount: 0,
      posReasons: [],
      negReasons: [],
      subGaps: new Set(),
    };
  }

  for (const rule of FINAL15_RULES) {
    const ans = answers[rule.q];
    if (!ans || ans !== rule.choice) continue;
    const bucket = acc[rule.skill];
    bucket.weightedSum += rule.delta * rule.weight;
    bucket.weightSum += rule.weight;
    if (rule.weight >= 0.9) bucket.directCount += 1;
    if (rule.delta > 0) {
      bucket.posCount += 1;
      bucket.posReasons.push(rule.reason);
    } else if (rule.delta < 0) {
      bucket.negCount += 1;
      bucket.negReasons.push(rule.reason);
      if (rule.sub) bucket.subGaps.add(rule.sub);
    }
  }

  // Optional mock-test corroboration (never overwrites self-report blindly, adds signal)
  const mockEv = options?.mockEvidence || null;
  if (mockEv && mockEv.totalMockAttempts > 0) {
    if (mockEv.avgPartAPercent !== null) {
      const delta = mockEv.avgPartAPercent >= 75 ? 1.2 : mockEv.avgPartAPercent >= 55 ? 0.3 : -1.2;
      const reason =
        delta > 0
          ? `Portal Part A mocks average ${Math.round(mockEv.avgPartAPercent)}%`
          : `Portal Part A mocks average ${Math.round(mockEv.avgPartAPercent)}%`;
      acc.reasoning.weightedSum += delta * 0.7;
      acc.reasoning.weightSum += 0.7;
      if (delta > 0) {
        acc.reasoning.posCount += 1;
        acc.reasoning.posReasons.push(reason);
      } else {
        acc.reasoning.negCount += 1;
        acc.reasoning.negReasons.push(reason);
      }
    }
    if (mockEv.avgPartBPercent !== null && mockEv.partBCount > 0) {
      const delta = mockEv.avgPartBPercent >= 70 ? 1.0 : mockEv.avgPartBPercent >= 50 ? 0.2 : -1.0;
      const reason = `Evaluated Part B mocks average ${Math.round(mockEv.avgPartBPercent)}%`;
      acc.visual.weightedSum += delta * 0.6;
      acc.visual.weightSum += 0.6;
      if (delta > 0) {
        acc.visual.posCount += 1;
        acc.visual.posReasons.push(reason);
      } else {
        acc.visual.negCount += 1;
        acc.visual.negReasons.push(reason);
      }
    }
  }

  // 2. Compute exact formula score & confidence per skill
  const skills = {} as Record<SkillKey, SkillStanding>;
  let measuredSum = 0;
  let measuredCount = 0;

  for (const s of ALL_SKILLS) {
    const b = acc[s];
    const meta = FINAL15_SKILLS[s];
    const totalSignals = b.posCount + b.negCount;

    let score: number | null = null;
    if (b.weightSum > 0) {
      const raw = 50 + (10 * b.weightedSum) / Math.sqrt(Math.max(1, b.weightSum));
      score = Math.round(clamp(raw, 10, 90));
      measuredSum += score;
      measuredCount += 1;
    }

    let confidence: EvidenceConfidence = "unmeasured";
    if (totalSignals === 0) {
      confidence = "unmeasured";
    } else if (b.posCount > 0 && b.negCount > 0) {
      confidence = "contradictory";
    } else if (totalSignals >= 2 || (b.directCount >= 1 && mockEv && mockEv.totalMockAttempts > 0)) {
      confidence = "well_supported";
    } else {
      confidence = "provisional";
    }

    let standingLabel: SkillStanding["standingLabel"] = "Unmeasured";
    if (score !== null) {
      standingLabel = score >= 62 ? "Strong" : score >= 48 ? "Developing" : "Needs Attention";
    }

    skills[s] = {
      skill: s,
      name: meta.name,
      description: meta.description,
      score,
      standingLabel,
      confidence,
      signalCount: totalSignals,
      positiveReasons: b.posReasons,
      negativeReasons: b.negReasons,
      subGaps: Array.from(b.subGaps),
      mockCorroboration:
        s === "reasoning" && mockEv?.avgPartAPercent != null
          ? `Mock Part A avg: ${Math.round(mockEv.avgPartAPercent)}%`
          : s === "visual" && mockEv?.avgPartBPercent != null
          ? `Mock Part B avg: ${Math.round(mockEv.avgPartBPercent)}%`
          : null,
    };
  }

  const overallIndex = measuredCount > 0 ? Math.round(measuredSum / measuredCount) : null;
  const readinessBand: DeterministicAnalysis["readinessBand"] =
    overallIndex === null
      ? "Steady Progress"
      : overallIndex >= 62
      ? "Strong Foundation"
      : overallIndex >= 48
      ? "Steady Progress"
      : "Targeted Focus Needed";

  // 3. Personal adjustments (never penalizes skill scores)
  const rawWeekday = parseMinutes(answers["A02"], 90);
  const rawWeekend = parseMinutes(answers["A03"], 120);
  const gentleLoad = answers["A23"] === "Gentler / more breaks";
  const loadFactor = gentleLoad ? 0.8 : 1.0;
  const weekdayMinutes = Math.max(30, Math.round((rawWeekday * loadFactor) / 5) * 5);
  const weekendMinutes = Math.max(40, Math.round((rawWeekend * loadFactor) / 5) * 5);
  const backupMinutes = parseMinutes(answers["A18"], 20);

  const obstacleKey = answers["A17"] && FINAL15_CONSTRAINTS[answers["A17"]] ? answers["A17"] : "Nothing predictable";
  const [obstacleTitle, obstacleStrategy, ifThenPlan] = FINAL15_CONSTRAINTS[obstacleKey];

  const personal: PersonalAdjustments = {
    weekdayMinutes,
    weekendMinutes,
    backupMinutes,
    gentleLoad,
    obstacleTitle,
    obstacleStrategy,
    ifThenPlan,
    unresolvedLogistics:
      answers["A31"] && answers["A31"] !== "All essentials handled" && answers["A31"] !== "Prefer not to say"
        ? answers["A31"]
        : null,
    learningPreference: answers["A20"] || "Solving then feedback",
    studentGoal: (answers["A21"] || "").trim(),
  };

  // 4. Identify Strengths
  const strengths: StrengthItem[] = ALL_SKILLS.filter((s) => {
    const st = skills[s];
    return st.score !== null && st.score >= 58 && st.positiveReasons.length > 0;
  })
    .sort((a, b) => (skills[b].score ?? 0) - (skills[a].score ?? 0))
    .slice(0, 3)
    .map((s) => ({
      skill: s,
      skillName: skills[s].name,
      score: skills[s].score!,
      confidence: skills[s].confidence,
      reasons: skills[s].positiveReasons,
      maintenanceExercise: selectExerciseForSkill(s, track, "maintenance"),
    }));

  // 5. Priority Selection (Top 2 gaps)
  const trackRelevance: Record<SkillKey, number> =
    track === "B.Des"
      ? { decode: 1.05, ideation: 1.1, visual: 1.2, communication: 1.1, reasoning: 1.05, awareness: 0.9, execution: 1.15, review: 1.0 }
      : { decode: 1.2, ideation: 1.15, visual: 1.0, communication: 1.15, reasoning: 1.1, awareness: 0.95, execution: 1.15, review: 1.05 };

  const shortTermImprovability: Record<SkillKey, number> = {
    decode: 1.2,
    ideation: 1.1,
    visual: 0.95,
    communication: 1.2,
    reasoning: 1.1,
    awareness: 1.0,
    execution: 1.25,
    review: 1.2,
  };

  const safetyFloorBoost: Partial<Record<SkillKey, number>> = {
    execution: 1.1,
    reasoning: 1.05,
    review: 1.05,
  };

  const candidates = ALL_SKILLS.map((s) => {
    const st = skills[s];
    const effectiveScore = st.score ?? 50;
    const baseNeed = Math.max(0, 72 - effectiveScore);
    const corroboration = st.confidence === "well_supported" ? 1.15 : st.confidence === "contradictory" ? 1.05 : 0.95;
    const feasibility = weekdayMinutes <= 45 && s === "visual" ? 0.9 : 1.05;
    const floor = safetyFloorBoost[s] ?? 1.0;
    const needScore = Math.round(baseNeed * trackRelevance[s] * shortTermImprovability[s] * corroboration * feasibility * floor * 10) / 10;
    return { skill: s, needScore, st };
  })
    .filter((c) => c.st.negativeReasons.length > 0 || (c.st.score !== null && c.st.score < 58))
    .sort((a, b) => b.needScore - a.needScore);

  const fallbackOrder: SkillKey[] = track === "B.Des" ? ["execution", "visual"] : ["decode", "communication"];
  const pickedSkills: SkillKey[] = [];
  for (const c of candidates) {
    if (pickedSkills.length < 2) pickedSkills.push(c.skill);
  }
  for (const fb of fallbackOrder) {
    if (pickedSkills.length < 2 && !pickedSkills.includes(fb)) pickedSkills.push(fb);
  }

  const priorities: PriorityGap[] = pickedSkills.map((s, idx) => {
    const st = skills[s];
    const c = candidates.find((x) => x.skill === s);
    return {
      rank: (idx + 1) as 1 | 2,
      skill: s,
      skillName: st.name,
      score: st.score,
      needScore: c?.needScore ?? 20,
      reason: st.negativeReasons[0] || FINAL15_ACTIONS[s].why,
      subGaps: st.subGaps,
      exercise: selectExerciseForSkill(s, track, "corrective"),
    };
  });

  // 6. Build Adaptive 15-Day Plan
  const startStr = options?.campaignStartDate || "2026-12-05";
  const endStr = options?.campaignEndDate || "2026-12-19";
  const todayStr = options?.todayDate || startStr;

  const startDate = new Date(`${startStr}T00:00:00`);
  const endDate = new Date(`${endStr}T00:00:00`);
  const todayDate = new Date(`${todayStr}T00:00:00`);
  const effectiveStart = todayDate > startDate ? todayDate : startDate;
  const totalWindowDays = Math.max(1, Math.round((endDate.getTime() - effectiveStart.getTime()) / 86400000) + 1);
  const daysAvailable = Math.min(15, totalWindowDays);

  const p1 = priorities[0];
  const p2 = priorities[1] || priorities[0];
  const maintSkill: SkillKey = strengths[0]?.skill || (track === "B.Des" ? "visual" : "communication");
  const maintEx = selectExerciseForSkill(maintSkill, track, "maintenance");
  const reviewEx = selectExerciseForSkill("review", track, "corrective");

  const schedule: PlannedDay[] = [];
  for (let dayNum = 1; dayNum <= 15; dayNum++) {
    const d = new Date(startDate);
    d.setDate(startDate.getDate() + (dayNum - 1));
    const planDateStr = formatISODate(d);
    const isWeekend = d.getDay() === 0 || d.getDay() === 6;
    const budget = dayNum === 15 ? Math.min(45, weekdayMinutes) : isWeekend ? weekendMinutes : weekdayMinutes;

    let phase = "Days 1–3 · Diagnose & Correct";
    if (dayNum >= 4 && dayNum <= 7) phase = "Days 4–7 · Focused Skill Build";
    else if (dayNum >= 8 && dayNum <= 10) phase = "Days 8–10 · Timed Integration";
    else if (dayNum >= 11 && dayNum <= 13) phase = "Days 11–13 · Mock Rehearsal";
    else if (dayNum >= 14) phase = "Days 14–15 · Calm Consolidation";

    const isCheckpoint = dayNum === 5 || dayNum === 10 || dayNum === 13;
    const primaryTarget = dayNum % 2 === 1 ? p1 : p2;
    const secondaryTarget = dayNum % 2 === 1 ? p2 : p1;

    const primaryDuration = Math.max(20, Math.round(budget * 0.45));
    const secondaryDuration = Math.max(15, Math.round(budget * 0.25));
    const maintDuration = Math.max(10, Math.round(budget * 0.15));
    const reviewDuration = Math.max(10, budget - primaryDuration - secondaryDuration - maintDuration);

    const tasks: TrackerTask[] =
      dayNum === 15
        ? [
            {
              id: `d${dayNum}-t1`,
              kind: "maintenance",
              skill: maintSkill,
              title: "Light 15-min confidence warm-up (no heavy new mocks)",
              duration_minutes: 15,
              success_criterion: "Loose, confident lines without fatigue",
            },
            {
              id: `d${dayNum}-t2`,
              kind: "review",
              skill: "execution",
              title: personal.unresolvedLogistics
                ? `Finalize exam logistics: ${personal.unresolvedLogistics}`
                : "Verify admit card, stationery kit, ID & travel route",
              duration_minutes: 15,
              success_criterion: "Exam bag packed and route confirmed before evening",
            },
          ]
        : [
            {
              id: `d${dayNum}-t1`,
              kind: "primary",
              skill: primaryTarget.skill,
              title: primaryTarget.exercise.title,
              duration_minutes: primaryDuration,
              success_criterion: primaryTarget.exercise.success_criterion,
              exercise_id: primaryTarget.exercise.exercise_id,
              question_bank_filter: primaryTarget.exercise.question_bank_filter,
            },
            {
              id: `d${dayNum}-t2`,
              kind: "secondary",
              skill: secondaryTarget.skill,
              title: secondaryTarget.exercise.title,
              duration_minutes: secondaryDuration,
              success_criterion: secondaryTarget.exercise.success_criterion,
              exercise_id: secondaryTarget.exercise.exercise_id,
              question_bank_filter: secondaryTarget.exercise.question_bank_filter,
            },
            {
              id: `d${dayNum}-t3`,
              kind: "maintenance",
              skill: maintSkill,
              title: maintEx.title,
              duration_minutes: maintDuration,
              success_criterion: maintEx.success_criterion,
              exercise_id: maintEx.exercise_id,
            },
            {
              id: `d${dayNum}-t4`,
              kind: "review",
              skill: "review",
              title: isCheckpoint
                ? `Day ${dayNum} Checkpoint: ${reviewEx.title}`
                : `Quick Error Log & 48h Recall Check`,
              duration_minutes: reviewDuration,
              success_criterion: "Log 1 recurring mistake and re-test without notes",
              exercise_id: reviewEx.exercise_id,
            },
          ];

    schedule.push({
      day_number: dayNum,
      plan_date: planDateStr,
      phase,
      is_checkpoint: isCheckpoint,
      is_past_or_compressed: d < effectiveStart,
      planned_minutes: tasks.reduce((sum, t) => sum + t.duration_minutes, 0),
      tasks,
      backup_task: {
        title: FINAL15_ACTIONS[primaryTarget.skill].mini,
        duration_minutes: backupMinutes,
        success_criterion: "Complete minimum viable block without skipping the day",
      },
      expected_outcome:
        dayNum === 15
          ? "Rested, calm, and logistically ready for NID DAT Prelims."
          : `Sharper ${primaryTarget.skillName.toLowerCase()} with verified completion check.`,
    });
  }

  return {
    track,
    scoringVersion: "v3",
    readinessBand,
    overallIndex,
    skills,
    strengths,
    priorities,
    personal,
    mockEvidence: mockEv,
    schedule,
    daysAvailable,
  };
}

export function buildFallbackReport(analysis: DeterministicAnalysis): Final15Report {
  const contradictions = ALL_SKILLS.filter((s) => analysis.skills[s].confidence === "contradictory").map(
    (s) => `${analysis.skills[s].name}: mixed positive and gap signals`
  );
  const toVerify = ALL_SKILLS.filter((s) => analysis.skills[s].confidence === "unmeasured").map(
    (s) => `${analysis.skills[s].name}: run one short timed check to establish a baseline`
  );

  return {
    headline: `${analysis.track} Final 15 Readiness: ${analysis.readinessBand}`,
    where_you_stand: {
      summary: `Your ${analysis.track} profile focuses on ${analysis.priorities[0]?.skillName} and ${analysis.priorities[1]?.skillName} across ${analysis.personal.weekdayMinutes} min weekdays and ${analysis.personal.weekendMinutes} min weekends.`,
      key_signals: analysis.priorities.map((p) => `${p.skillName}: ${p.reason}`),
      contradictions,
      to_verify: toVerify,
    },
    whats_working:
      analysis.strengths.length > 0
        ? analysis.strengths.map((st) => ({
            skill: st.skillName,
            why_it_works: st.reasons[0] || "Consistent positive execution signal.",
            keep_doing: st.maintenanceExercise.title,
          }))
        : [
            {
              skill: "Commitment & Awareness",
              why_it_works: "You have mapped your time budget and constraints honestly.",
              keep_doing: "Protect your daily slot and log one error after each set.",
            },
          ],
    whats_not_working: analysis.priorities.map((p) => ({
      skill: p.skillName,
      bottleneck: p.reason,
      exam_impact: FINAL15_ACTIONS[p.skill].why,
      root_type: p.skill === "execution" ? "Execution" : p.skill === "review" ? "Habit" : "Skill",
      fix_strategy: FINAL15_ACTIONS[p.skill].drill,
    })),
    immediate_steps: analysis.priorities.map((p) => ({
      exercise_name: p.exercise.title,
      time_required: `${p.exercise.duration_minutes} min`,
      repetitions: "2 timed rounds over the next 48 hours",
      steps: p.exercise.instructions,
      completion_criterion: p.exercise.success_criterion,
      review_cue: p.exercise.review_method,
    })),
    plan_highlights: [
      { phase: "Days 1–3", focus: "Diagnose & Correct", target: `Start ${analysis.priorities[0]?.skillName} drills` },
      { phase: "Days 4–7", focus: "Skill Build", target: `Alternate ${analysis.priorities[0]?.skillName} & ${analysis.priorities[1]?.skillName}` },
      { phase: "Days 8–10", focus: "Timed Integration", target: "Combine Part A speed with complete Part B sheets" },
      { phase: "Days 11–13", focus: "Mock Rehearsal", target: "Full-length pacing + blind error repair" },
      { phase: "Days 14–15", focus: "Calm Consolidation", target: "Light warm-ups, logistics & rest" },
    ],
    confidence_readiness: {
      difficult_question_rule: "If stuck at minute 4, box what you know, skip cleanly, and return with 10 minutes left.",
      time_pressure_rule: "Lock concept by minute 7 and stop shading 2 minutes early to finish labels.",
      recovery_cue: analysis.personal.ifThenPlan,
      exam_day_checklist: [
        "Printed admit card & valid photo ID",
        "Fineliners, 2B/HB pencils, eraser, sharpener & ruler",
        "Check reporting time and centre route a day prior",
        "Full night's sleep before 20 Dec",
      ],
    },
  };
}
