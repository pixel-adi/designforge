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

export interface PersonalityArchetype {
  id: string;
  title: string;
  tagline: string;
  superpower: string;
  watchOut: string;
  fifteenDayEdge: string;
}

export interface StreamStrategy {
  stream: string;
  groupLabel: string;
  focusCue: string;
  boosts: Partial<Record<SkillKey, number>>;
  dailyBriefs: string[];
}

export interface PersonalAdjustments {
  displayName: string;
  stream: string;
  streamFocusCue: string;
  weekdayMinutes: number;
  weekendMinutes: number;
  backupMinutes: number;
  gentleLoad: boolean;
  circumstance: string | null;
  obstacleTitle: string;
  obstacleStrategy: string;
  ifThenPlan: string;
  recoveryTool: string;
  unresolvedLogistics: string | null;
  learningPreference: string;
  studentGoal: string;
  practiceEvidence: string;
}

export interface TrackerTask {
  id: string;
  step_label?: string;
  kind: "primary" | "secondary" | "maintenance" | "review";
  skill: SkillKey;
  title: string;
  why_this_matters?: string;
  duration_minutes: number;
  success_criterion: string;
  instructions?: string[];
  materials?: string[];
  exercise_id?: string;
  question_bank_filter?: { exam?: string; part?: string; level?: string; stream?: string };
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
  focus_note?: string;
  reflection_prompt?: string;
}

export interface RubricAverages {
  problemUnderstanding: number | null;
  conceptOriginality: number | null;
  visualClarity: number | null;
  feasibilityDetailing: number | null;
  timeCompleteness: number | null;
}

export interface MockEvidenceSummary {
  totalMockAttempts: number;
  avgPartAPercent: number | null;
  avgPartBPercent: number | null;
  partBCount: number;
  rubricAverages?: RubricAverages | null;
  recentMentorHighlights?: string[];
  lastSyncedAt?: string;
}

export interface DeterministicAnalysis {
  track: TrackType;
  stream: string;
  scoringVersion: string;
  readinessBand: "Strong Foundation" | "Steady Progress" | "Targeted Focus Needed";
  overallIndex: number | null;
  personality: PersonalityArchetype;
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
  personality: {
    archetype_title: string;
    personal_note: string;
    superpower: string;
    watch_out: string;
    motivating_edge: string;
  };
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
  daily_focus_notes?: string[];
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

const STREAM_BRIEFS = {
  product: [
    "One-handed commuter bottle grip & spill-proof cap",
    "Foldable street-vendor rain shelter & crate latch",
    "Elderly pill-organizer with tactile day-night cues",
    "Compact railway-berth shoe & bottle cradle",
    "Low-strain garden pruning shear for arthritic hands",
    "Clip-on bicycle tiffin carrier with zero-tilt lock",
    "Quiet hostel desk lamp with cord & pen dock",
    "Tool-free flat-pack cardboard study stool",
    "Blind-friendly spice jar lid with tactile dosing",
    "Monsoon umbrella drip-catcher for metro entry",
    "Modular school-bag weight distributor for stairs",
    "Hospital IV-stand tray for patient personal items",
    "One-step solar lantern handle & hanging hook",
    "Dust-sealed chalk & duster dock for rural boards",
    "Quick-check stationery kit & form proportion warm-up",
  ],
  visual: [
    "6-frame silent storyboard: missed last bus in rain",
    "Hospital corridor bilingual wayfinding icon system",
    "Street-food paper sleeve with zero-ink fold lock",
    "Low-eye-level bazaar tea-stall interaction scene",
    "3-panel poster: plastic micro-sorting for kids",
    "Before/after comic strip: noisy library etiquette",
    "Expressive gesture study: potter & apprentice",
    "Museum tactile map legend for first-time visitors",
    "Animated character turnaround: tired night-shift guard",
    "Visual recipe card for zero-literacy cooking cue",
    "Metro platform crowd-flow floor graphic system",
    "6-frame continuity check: lost key found by pet",
    "Festival craft exhibition entrance banner & totem",
    "High-contrast emergency exit pictogram sequence",
    "Loose 15-min gesture & line-weight confidence warm-up",
  ],
  systems: [
    "OPD hospital queue bottleneck & token handoff",
    "Campus wet-umbrella & locker congestion flow",
    "Digital-plus-physical bus pass for senior citizens",
    "Hostel laundry booking & missed-pickup conflict",
    "Rural clinic cold-chain box status indicator",
    "Civic waste-picker sorting station touchpoints",
    "Accessible ATM screen + tactile keypad pairing",
    "Flood-alert community noticeboard & siren cue",
    "Library silent-zone vs group-study spatial zoning",
    "Metro last-mile e-rickshaw boarding queue map",
    "Low-vision grocery aisle price & allergen tag",
    "School mid-day meal serving & tray return loop",
    "Timed 3-stage service diagram: lost luggage desk",
    "Cross-check stakeholder trade-off & visual flow",
    "Calm systems checklist & exam-day readiness",
  ],
  craft: [
    "Terracotta evaporative desk cooler with drip tray",
    "Handloom weaver ergonomic shuttle & yarn holder",
    "Zero-glue bamboo & cotton exhibition partition",
    "Natural-dye sample swatch book for blind buyers",
    "Modular cane & brass lamp joinery detail",
    "Stackable ceramic pickle jar with wooden spoon rest",
    "Upcycled denim apron with tool-weight pockets",
    "Weatherproof clay signage for botanical garden",
    "Convertible handwoven travel mat & cushion wrap",
    "Artisan pottery wheel splash-guard & clay scoop",
    "Craft-fair display rack fitting in one backpack",
    "Tactile textile care label using woven symbols",
    "Repairable ceramic kettle handle with cork grip",
    "Material property recall: clay, bamboo, brass, coir",
    "Quick material sketch & calm final-day check",
  ],
  general: [
    "Redesign a school drinking-water point for queues",
    "6-frame story: unexpected power cut during dinner",
    "One-handed lunchbox latch for standing commuters",
    "Low-viewpoint railway platform bench interaction",
    "3-view study table organiser from single sheet",
    "Visual instructions for assembling a camp stool",
    "Bus-stop shelter seating for elderly & toddlers",
    "Rainproof backpack cover with quick-deploy strap",
    "Hospital waiting-area quiet activity kit for kids",
    "Ergonomic watering can for balcony planters",
    "3-stage recycling bin cue for mixed food courts",
    "Portable sketchbook clip & ink-bottle holder",
    "Timed full-sheet synthesis: hero + cutaway + use",
    "Blind error-repair reattempt on a past weak brief",
    "Light 15-min line-weight warm-up & kit checklist",
  ],
};

export function parseMultiChoice(raw?: string): string[] {
  if (!raw) return [];
  return raw
    .split(" || ")
    .map((s) => s.trim())
    .filter(Boolean);
}

function getSingleStreamStrategy(singleStream: string): StreamStrategy {
  const lower = singleStream.toLowerCase();

  if (lower.includes("product") || lower.includes("furniture") || lower.includes("transportation") || lower.includes("toy")) {
    return {
      stream: singleStream,
      groupLabel: "3D Form, Ergonomics & Mechanism",
      focusCue: `Prioritise exploded views, hand-scale ergonomics, and physical joinery tailored to ${singleStream}.`,
      boosts: { visual: 1.25, ideation: 1.2, decode: 1.1 },
      dailyBriefs: STREAM_BRIEFS.product,
    };
  }
  if (
    lower.includes("communication") ||
    lower.includes("animation") ||
    lower.includes("graphic") ||
    lower.includes("film") ||
    lower.includes("photography") ||
    lower.includes("new media") ||
    lower.includes("digital game")
  ) {
    return {
      stream: singleStream,
      groupLabel: "Visual Narrative, Media & Hierarchy",
      focusCue: `Prioritise 3-second visual hierarchy, interactive/sequential storytelling, and expressive framing for ${singleStream}.`,
      boosts: { communication: 1.25, visual: 1.2, ideation: 1.15 },
      dailyBriefs: STREAM_BRIEFS.visual,
    };
  }
  if (
    lower.includes("interaction") ||
    lower.includes("information") ||
    lower.includes("universal") ||
    lower.includes("strategic design") ||
    lower.includes("sdm") ||
    lower.includes("design trends") ||
    lower.includes("design education")
  ) {
    return {
      stream: singleStream,
      groupLabel: "Systems, Strategy & Experience",
      focusCue: `Prioritise stakeholder logic, systems framing, accessible touchpoints, and clear process diagrams for ${singleStream}.`,
      boosts: { decode: 1.25, communication: 1.2, reasoning: 1.15 },
      dailyBriefs: STREAM_BRIEFS.systems,
    };
  }
  if (
    lower.includes("ceramic") ||
    lower.includes("textile") ||
    lower.includes("exhibition") ||
    lower.includes("apparel") ||
    lower.includes("lifestyle") ||
    lower.includes("retail")
  ) {
    return {
      stream: singleStream,
      groupLabel: "Materiality, Tactile Form & Space",
      focusCue: `Prioritise material honesty, craft/spatial joinery, and tactile user interaction for ${singleStream}.`,
      boosts: { awareness: 1.2, visual: 1.2, communication: 1.1 },
      dailyBriefs: STREAM_BRIEFS.craft,
    };
  }
  return {
    stream: singleStream,
    groupLabel: "Balanced Design Foundation",
    focusCue: "Balance constraint decoding, diverse ideation, crisp 3/4 sketches, and timed completion.",
    boosts: {},
    dailyBriefs: STREAM_BRIEFS.general,
  };
}

export function getStreamStrategy(streamRaw?: string): StreamStrategy {
  const selections = parseMultiChoice(streamRaw);
  if (selections.length === 0) {
    return getSingleStreamStrategy("Open / Exploring multiple");
  }
  if (selections.length === 1) {
    return getSingleStreamStrategy(selections[0]);
  }

  const strategies = selections.map(getSingleStreamStrategy);
  const blendedBoosts: Partial<Record<SkillKey, number>> = {};
  for (const st of strategies) {
    for (const [k, v] of Object.entries(st.boosts) as Array<[SkillKey, number]>) {
      blendedBoosts[k] = Math.max(blendedBoosts[k] ?? 1.0, v);
    }
  }

  const interleavedBriefs: string[] = [];
  for (let i = 0; i < 15; i++) {
    const strat = strategies[i % strategies.length];
    interleavedBriefs.push(strat.dailyBriefs[i % strat.dailyBriefs.length]);
  }

  const displayLabel = selections.length <= 2 ? selections.join(" + ") : `${selections[0]} + ${selections.length - 1} more`;
  return {
    stream: selections.join(" || "),
    groupLabel: `Multi-Stream (${displayLabel})`,
    focusCue: `Alternating studio briefs across ${selections.join(", ")} while strengthening your core bottlenecks.`,
    boosts: blendedBoosts,
    dailyBriefs: interleavedBriefs,
  };
}

function computePersonalityArchetype(
  displayName: string,
  stream: string,
  skills: Record<SkillKey, SkillStanding>,
  answers: Record<string, string>,
  priorities: PriorityGap[]
): PersonalityArchetype {
  const name = displayName || "You";
  const topPriority = priorities[0]?.skillName.toLowerCase() || "execution";

  const decodeScore = skills.decode.score ?? 50;
  const reasonScore = skills.reasoning.score ?? 50;
  const visualScore = skills.visual.score ?? 50;
  const commScore = skills.communication.score ?? 50;
  const ideaScore = skills.ideation.score ?? 50;
  const reviewScore = skills.review.score ?? 50;

  if (answers["A12"] === "Drawing or shading" || answers["A09"] === "Only a hero sketch, few proof details") {
    return {
      id: "careful-craftsperson",
      title: "The Careful Craftsperson",
      tagline: `${name}, you care deeply about getting details right—now let speed catch up with your craft.`,
      superpower: "Strong visual intent and attention to form quality when time permits.",
      watchOut: "Polishing the primary sketch too early can squeeze annotations and secondary proof views.",
      fifteenDayEdge: `Lock your concept by minute 7 and protect the final 2 minutes for labels in ${stream}.`,
    };
  }

  if (decodeScore >= 58 && reasonScore >= 58 && (visualScore < 55 || commScore < 55)) {
    return {
      id: "systems-architect",
      title: "The Systems Architect",
      tagline: `${name}, you read briefs sharply and spot logic fast—your edge is turning thinking into quick visuals.`,
      superpower: "Structured problem decoding and analytical clarity under pressure.",
      watchOut: "Ideas can stay in notes or prose longer than examiners want to read.",
      fifteenDayEdge: `Convert every insight into 1 hero view + 2 mechanism callouts, especially for ${topPriority}.`,
    };
  }

  if (visualScore >= 58 || commScore >= 58) {
    return {
      id: "visual-storyteller",
      title: "The Visual Storyteller",
      tagline: `${name}, your sheets naturally carry visual energy—pair that fluency with tight constraint discipline.`,
      superpower: "Expressive drawing communication and intuitive visual framing.",
      watchOut: "Jumping straight into sketching can occasionally skip an unstated brief constraint.",
      fifteenDayEdge: `Spend 60 seconds boxing mandatory deliverables first, then let your drawing speed shine.`,
    };
  }

  if (ideaScore >= 58 || answers["A07"] === "Many ideas but weak feasibility") {
    return {
      id: "rapid-divergent",
      title: "The Rapid Divergent",
      tagline: `${name}, ideas flow easily for you—your 15-day win comes from crisp selection and physical proof.`,
      superpower: "Quick lateral thinking without getting stuck on the first obvious concept.",
      watchOut: "Choosing between ideas or proving how the mechanism physically works can eat clock time.",
      fifteenDayEdge: `Use a 90-second feasibility filter before committing to your final ${stream} sheet.`,
    };
  }

  if (reviewScore >= 60 || answers["A15"] === "I review and resume") {
    return {
      id: "resilient-adapter",
      title: "The Resilient Adapter",
      tagline: `${name}, your steady recovery habit is a real advantage—channel it into timed mock sharpness.`,
      superpower: "Consistent reflection after setbacks without spiralling into avoidance.",
      watchOut: "Staying comfortable in untimed practice can hide late-stage pacing pressure.",
      fifteenDayEdge: `Push timed 20-minute drills early so calm habits hold at real exam speed.`,
    };
  }

  return {
    id: "balanced-explorer",
    title: "The Balanced Explorer",
    tagline: `${name}, you have a grounded base across skills—focused repetition on two levers will lift your whole paper.`,
    superpower: "Even baseline across aptitude and studio thinking with no single blind panic.",
    watchOut: "Spreading time across too many generic topics dilutes score gains in the final 15 days.",
    fifteenDayEdge: `Channel 70% of your blocks into ${priorities[0]?.skillName || "Priority 1"} and ${priorities[1]?.skillName || "Priority 2"}.`,
  };
}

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
    displayName?: string;
    mockEvidence?: MockEvidenceSummary | null;
    todayDate?: string; // YYYY-MM-DD
    campaignStartDate?: string;
    campaignEndDate?: string;
  }
): DeterministicAnalysis {
  const track: TrackType = answers["A01"] === "M.Des" ? "M.Des" : "B.Des";
  const displayName = (answers["A00"] || options?.displayName || "Candidate").trim().split(/\s+/)[0];
  const streamStrategy = getStreamStrategy(answers["A01b"]);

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
    const selectedChoices = parseMultiChoice(answers[rule.q]);
    if (selectedChoices.length === 0 || !selectedChoices.includes(rule.choice)) continue;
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

  // Optional mock-test corroboration (read-only)
  const mockEv = options?.mockEvidence || null;
  if (mockEv && mockEv.totalMockAttempts > 0) {
    if (mockEv.avgPartAPercent !== null) {
      const delta = mockEv.avgPartAPercent >= 75 ? 1.2 : mockEv.avgPartAPercent >= 55 ? 0.3 : -1.2;
      const reason = `Portal Part A mocks average ${Math.round(mockEv.avgPartAPercent)}%`;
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
    if (mockEv.rubricAverages) {
      const rubricMappings: Array<{ skill: SkillKey; val: number | null; label: string }> = [
        { skill: "decode", val: mockEv.rubricAverages.problemUnderstanding, label: "Problem Understanding" },
        { skill: "ideation", val: mockEv.rubricAverages.conceptOriginality, label: "Concept Originality" },
        { skill: "visual", val: mockEv.rubricAverages.visualClarity, label: "Visual Clarity" },
        { skill: "communication", val: mockEv.rubricAverages.feasibilityDetailing, label: "Feasibility & Detailing" },
        { skill: "execution", val: mockEv.rubricAverages.timeCompleteness, label: "Time & Completeness" },
      ];
      for (const item of rubricMappings) {
        if (item.val === null) continue;
        const delta = item.val >= 75 ? 1.1 : item.val >= 55 ? 0.2 : -1.1;
        const reason = `Mentor Part B rubric (${item.label}) averages ${Math.round(item.val)}%`;
        acc[item.skill].weightedSum += delta * 0.85;
        acc[item.skill].weightSum += 0.85;
        if (delta > 0) {
          acc[item.skill].posCount += 1;
          acc[item.skill].posReasons.push(reason);
        } else {
          acc[item.skill].negCount += 1;
          acc[item.skill].negReasons.push(reason);
        }
      }
    } else if (mockEv.avgPartBPercent !== null && mockEv.partBCount > 0) {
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
          : s === "decode" && mockEv?.rubricAverages?.problemUnderstanding != null
          ? `Mentor Rubric (Problem): ${Math.round(mockEv.rubricAverages.problemUnderstanding)}%`
          : s === "ideation" && mockEv?.rubricAverages?.conceptOriginality != null
          ? `Mentor Rubric (Originality): ${Math.round(mockEv.rubricAverages.conceptOriginality)}%`
          : s === "visual" && mockEv?.rubricAverages?.visualClarity != null
          ? `Mentor Rubric (Visual): ${Math.round(mockEv.rubricAverages.visualClarity)}%`
          : s === "visual" && mockEv?.avgPartBPercent != null
          ? `Mock Part B avg: ${Math.round(mockEv.avgPartBPercent)}%`
          : s === "communication" && mockEv?.rubricAverages?.feasibilityDetailing != null
          ? `Mentor Rubric (Feasibility): ${Math.round(mockEv.rubricAverages.feasibilityDetailing)}%`
          : s === "execution" && mockEv?.rubricAverages?.timeCompleteness != null
          ? `Mentor Rubric (Timing): ${Math.round(mockEv.rubricAverages.timeCompleteness)}%`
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

  const selectedObstacles = parseMultiChoice(answers["A17"]);
  const obstacleKey =
    selectedObstacles.find((o) => FINAL15_CONSTRAINTS[o]) || "Nothing predictable";
  const [obstacleTitle, obstacleStrategy, ifThenPlan] = FINAL15_CONSTRAINTS[obstacleKey];
  const selectedCircumstances = parseMultiChoice(answers["A16"]).filter(
    (c) => c !== "None currently" && c !== "Prefer not to say"
  );
  const circumstance = selectedCircumstances.length > 0 ? selectedCircumstances.join(", ") : null;

  const selectedLogistics = parseMultiChoice(answers["A31"]).filter(
    (l) => l !== "All essentials handled" && l !== "Prefer not to say"
  );

  const personal: PersonalAdjustments = {
    displayName,
    stream: streamStrategy.stream,
    streamFocusCue: streamStrategy.focusCue,
    weekdayMinutes,
    weekendMinutes,
    backupMinutes,
    gentleLoad,
    circumstance,
    obstacleTitle,
    obstacleStrategy,
    ifThenPlan,
    recoveryTool: answers["A19"] || "A small achievable task",
    unresolvedLogistics: selectedLogistics.length > 0 ? selectedLogistics.join(", ") : null,
    learningPreference: answers["A20"] || "Solving then feedback",
    studentGoal: (answers["A21"] || "").trim(),
    practiceEvidence: (answers["A22"] || "").trim(),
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

  // 5. Priority Selection (Top 2 gaps, weighted by track + stream)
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
    const streamBoost = streamStrategy.boosts[s] ?? 1.0;
    const needScore =
      Math.round(baseNeed * trackRelevance[s] * streamBoost * shortTermImprovability[s] * corroboration * feasibility * floor * 10) /
      10;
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

  // 6. Personality Archetype
  const personality = computePersonalityArchetype(displayName, streamStrategy.stream, skills, answers, priorities);

  // 7. Build Non-Repetitive Adaptive 15-Day Plan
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
  const primaryStream = parseMultiChoice(streamStrategy.stream)[0];
  const qbStream = primaryStream && primaryStream !== "Open / Exploring multiple" ? primaryStream : undefined;

  const maintVariants = [
    {
      title: "Perspective & Contour Line Warm-Up",
      criterion: "Complete smooth, confident line & box studies without erasing",
    },
    {
      title: "Human Scale & Posture Proportion Check",
      criterion: "Sketch 3 distinct human-object interactions with accurate proportions",
    },
    {
      title: "3-Second Sheet Hierarchy Squint Audit",
      criterion: "Main visual, title, and callouts read clearly in a 3-second glance",
    },
    {
      title: "Part A Rapid Pattern & Observation Sprint",
      criterion: "Solve 8 timed aptitude prompts with zero careless misreads",
    },
    {
      title: "Material, Joinery & Ergonomics Index Recall",
      criterion: "Recall 5 real-world material joints and sketch quick section details",
    },
  ];
  const reviewVariants = [
    "Log 1 Recurring Mistake & Blind Reattempt",
    "Audit Unfinished Annotations on Today's Sheet",
    "48-Hour Spaced Recall on Missed Items",
    "Compare Today's Layout Against a Best Sketch",
    "Self-Critique Using the 5-Axis NID Rubric",
  ];
  const stripDurationPrefix = (t: string) => t.replace(/^\d+[-\s]*min(?:ute)?s?\s+/i, "").trim();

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
    const dayBrief = streamStrategy.dailyBriefs[(dayNum - 1) % streamStrategy.dailyBriefs.length];

    const maintDuration = Math.max(10, Math.min(15, Math.round((budget * 0.15) / 5) * 5));
    const reviewDuration = Math.max(10, Math.min(15, Math.round((budget * 0.15) / 5) * 5));
    const coreBudget = Math.max(30, budget - maintDuration - reviewDuration);
    const primaryDuration = Math.max(20, Math.round((coreBudget * 0.62) / 5) * 5);
    const secondaryDuration = Math.max(10, coreBudget - primaryDuration);

    const maintItem = maintVariants[(dayNum - 1) % maintVariants.length];
    const cleanPrimaryTitle = stripDurationPrefix(primaryTarget.exercise.title);
    const cleanSecondaryTitle = stripDurationPrefix(secondaryTarget.exercise.title);
    const maintSkillName = FINAL15_SKILLS[maintSkill]?.name || "Core Craft";

    const tasks: TrackerTask[] =
      dayNum === 15
        ? [
            {
              id: `d${dayNum}-t1`,
              step_label: "Step 1 · Light Warm-Up",
              kind: "maintenance",
              skill: maintSkill,
              title: `${dayBrief} (Light Confidence Warm-Up)`,
              why_this_matters: "Keeps your drawing hand loose and calm the day before the exam without mental fatigue.",
              duration_minutes: 15,
              success_criterion: "Loose, confident lines without fatigue",
              instructions: ["Draw at comfortable pace—no heavy shading or new timed mocks today."],
              materials: ["A4 sheet", "Fineliner"],
            },
            {
              id: `d${dayNum}-t2`,
              step_label: "Step 2 · Exam Readiness",
              kind: "review",
              skill: "execution",
              title: personal.unresolvedLogistics
                ? `Finalize exam logistics: ${personal.unresolvedLogistics}`
                : "Verify admit card, stationery kit, ID & travel route",
              why_this_matters: "Eliminates morning-of stress so 100% of your energy goes into the paper.",
              duration_minutes: 15,
              success_criterion: "Exam bag packed and route confirmed before evening",
              instructions: ["Pack extra fineliners, pencils, eraser, admit card, and valid photo ID."],
              materials: ["Admit card", "Exam kit"],
            },
          ]
        : [
            {
              id: `d${dayNum}-t1`,
              step_label: "Step 1 · Warm-Up",
              kind: "maintenance",
              skill: maintSkill,
              title: maintItem.title,
              why_this_matters: `Activates your hand-eye coordination and keeps your ${maintSkillName.toLowerCase()} strength sharp before timed work.`,
              duration_minutes: maintDuration,
              success_criterion: maintItem.criterion,
              instructions: maintEx.instructions,
              materials: maintEx.materials,
              exercise_id: maintEx.exercise_id,
            },
            {
              id: `d${dayNum}-t2`,
              step_label: "Step 2 · Main Studio Brief",
              kind: "primary",
              skill: primaryTarget.skill,
              title: `${cleanPrimaryTitle}: ${dayBrief}`,
              why_this_matters: `Targets your #${primaryTarget.rank} priority (${primaryTarget.skillName}): ${primaryTarget.reason}.`,
              duration_minutes: primaryDuration,
              success_criterion: primaryTarget.exercise.success_criterion,
              instructions: primaryTarget.exercise.instructions,
              materials: primaryTarget.exercise.materials,
              exercise_id: primaryTarget.exercise.exercise_id,
              question_bank_filter: {
                part: primaryTarget.skill === "reasoning" || primaryTarget.skill === "awareness" ? "A" : "B",
                level: track,
                stream: qbStream,
              },
            },
            {
              id: `d${dayNum}-t3`,
              step_label: "Step 3 · Support / Audit",
              kind: "secondary",
              skill: secondaryTarget.skill,
              title: `${secondaryTarget.skillName}: ${cleanSecondaryTitle}`,
              why_this_matters: `Builds your #${secondaryTarget.rank} priority (${secondaryTarget.skillName}) in your ${streamStrategy.stream} context.`,
              duration_minutes: secondaryDuration,
              success_criterion: secondaryTarget.exercise.success_criterion,
              instructions: secondaryTarget.exercise.instructions,
              materials: secondaryTarget.exercise.materials,
              exercise_id: secondaryTarget.exercise.exercise_id,
              question_bank_filter: {
                part: secondaryTarget.skill === "reasoning" || secondaryTarget.skill === "awareness" ? "A" : "B",
                level: track,
                stream: qbStream,
              },
            },
            {
              id: `d${dayNum}-t4`,
              step_label: "Step 4 · Wrap-Up & Reflection",
              kind: "review",
              skill: "review",
              title: isCheckpoint
                ? `Day ${dayNum} Checkpoint: ${stripDurationPrefix(reviewEx.title)}`
                : reviewVariants[(dayNum - 1) % reviewVariants.length],
              why_this_matters: "Turns today's friction into a concrete rule so the same mistake does not repeat in the exam.",
              duration_minutes: reviewDuration,
              success_criterion: "Log 1 recurring mistake and re-test without notes",
              instructions: reviewEx.instructions,
              materials: reviewEx.materials,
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
        title: `${FINAL15_ACTIONS[primaryTarget.skill].mini} (${dayBrief})`,
        duration_minutes: backupMinutes,
        success_criterion: "Complete minimum viable block without skipping the day",
      },
      expected_outcome:
        dayNum === 15
          ? "Rested, calm, and logistically ready for NID DAT Prelims."
          : `Sharper ${primaryTarget.skillName.toLowerCase()} applied to ${dayBrief.toLowerCase()}.`,
      reflection_prompt:
        dayNum === 15
          ? "Confirm your bag is packed, route is checked, and write one calm reminder for tomorrow."
          : `During "${dayBrief}", what slowed you down most, and what one rule will you apply tomorrow?`,
    });
  }

  return {
    track,
    stream: streamStrategy.stream,
    scoringVersion: "v3",
    readinessBand,
    overallIndex,
    personality,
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
  const name = analysis.personal.displayName || "Candidate";
  const contradictions = ALL_SKILLS.filter((s) => analysis.skills[s].confidence === "contradictory").map(
    (s) => `${analysis.skills[s].name}: mixed positive and gap signals`
  );
  const toVerify = ALL_SKILLS.filter((s) => analysis.skills[s].confidence === "unmeasured").map(
    (s) => `${analysis.skills[s].name}: run one short timed check to establish a baseline`
  );

  return {
    headline: `${name}'s ${analysis.track} (${analysis.stream}) Final 15 Plan: ${analysis.readinessBand}`,
    personality: {
      archetype_title: analysis.personality.title,
      personal_note: analysis.personal.studentGoal
        ? `${analysis.personality.tagline} Your target—"${analysis.personal.studentGoal}"—anchors the next 15 days.`
        : analysis.personality.tagline,
      superpower: analysis.personality.superpower,
      watch_out: analysis.personality.watchOut,
      motivating_edge: analysis.personality.fifteenDayEdge,
    },
    where_you_stand: {
      summary: `${name}, your ${analysis.track} (${analysis.stream}) profile focuses on ${analysis.priorities[0]?.skillName} and ${analysis.priorities[1]?.skillName} across ${analysis.personal.weekdayMinutes} min weekdays and ${analysis.personal.weekendMinutes} min weekends.${analysis.personal.circumstance ? ` Scheduled around ${analysis.personal.circumstance.toLowerCase()} with a ${analysis.personal.backupMinutes}-min backup block.` : ""}`,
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
              skill: "Commitment & Self-Awareness",
              why_it_works: "You have mapped your real time budget and constraints honestly.",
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
      { phase: "Days 1–3", focus: "Diagnose & Correct", target: `Start ${analysis.priorities[0]?.skillName} for ${analysis.stream}` },
      { phase: "Days 4–7", focus: "Skill Build", target: `Alternate ${analysis.priorities[0]?.skillName} & ${analysis.priorities[1]?.skillName}` },
      { phase: "Days 8–10", focus: "Timed Integration", target: "Combine Part A speed with complete Part B sheets" },
      { phase: "Days 11–13", focus: "Mock Rehearsal", target: "Full-length pacing + blind error repair" },
      { phase: "Days 14–15", focus: "Calm Consolidation", target: "Light warm-ups, logistics & rest" },
    ],
    daily_focus_notes: analysis.schedule.map((d) => d.expected_outcome),
    confidence_readiness: {
      difficult_question_rule: "If stuck at minute 4, box what you know, skip cleanly, and return with 10 minutes left.",
      time_pressure_rule: "Lock concept by minute 7 and stop shading 2 minutes early to finish labels.",
      recovery_cue: `${analysis.personal.ifThenPlan} (${analysis.personal.recoveryTool})`,
      exam_day_checklist: [
        "Printed admit card & valid photo ID",
        "Fineliners, 2B/HB pencils, eraser, sharpener & ruler",
        "Check reporting time and centre route a day prior",
        "Full night's sleep before 20 Dec",
      ],
    },
  };
}
