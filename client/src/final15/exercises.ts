import { SkillKey, TrackType } from "./spec";

export interface ExerciseRecord {
  exercise_id: string;
  track: TrackType | "Both";
  skill: SkillKey;
  subskill: string;
  title: string;
  instructions: string[];
  materials: string[];
  duration_minutes: number;
  difficulty: "Foundation" | "Standard" | "Timed";
  outcome: string;
  success_criterion: string;
  review_method: string;
  classification: "corrective" | "maintenance";
  question_bank_filter?: { exam?: string; part?: string; level?: string };
}

export const EXERCISE_LIBRARY: ExerciseRecord[] = [
  // B.Des Corrective
  {
    exercise_id: "BD-DEC-01",
    track: "B.Des",
    skill: "decode",
    subskill: "constraints",
    title: "3-Brief Constraint Box & 60s Layout",
    instructions: [
      "Read 3 unseen NID Part B briefs and underline user, environment, and compulsory views.",
      "Box 4 mandatory deliverables on a rough sheet in 60 seconds before any hero drawing.",
      "Pick one brief (school water point redesign) and verify every constraint is labelled.",
    ],
    materials: ["A4 rough sheets", "Fineliner / HB pencil", "Stopwatch"],
    duration_minutes: 25,
    difficulty: "Standard",
    outcome: "Zero missed deliverables in multi-part briefs.",
    success_criterion: "All 4 mandatory conditions visibly checked off on 2 consecutive answers.",
    review_method: "Re-read the prompt after finishing and tick each underlined requirement on your sheet.",
    classification: "corrective",
    question_bank_filter: { exam: "NID DAT", part: "B", level: "B.Des" },
  },
  {
    exercise_id: "BD-IDE-01",
    track: "B.Des",
    skill: "ideation",
    subskill: "diversity",
    title: "4-Mechanism Sprint (No Cosmetic Variants)",
    instructions: [
      "Set a 4-minute timer for one everyday problem (e.g. carrying wet school supplies without spills).",
      "Sketch 4 functionally different mechanisms (fold, seal, suspend, drain) rather than 4 shapes.",
      "Score each on user-fit, feasibility, and clarity in 90 seconds and lock the winner.",
    ],
    materials: ["A4 sheet divided into 4 boxes", "2B pencil", "Timer"],
    duration_minutes: 20,
    difficulty: "Standard",
    outcome: "Fast divergence past the first obvious idea.",
    success_criterion: "At least 3 mechanically distinct concepts before selection in 2 drills.",
    review_method: "Cover labels—check if a friend can tell the 4 mechanisms apart purely by silhouette.",
    classification: "corrective",
    question_bank_filter: { exam: "NID DAT", part: "B", level: "B.Des" },
  },
  {
    exercise_id: "BD-VIS-01",
    track: "B.Des",
    skill: "visual",
    subskill: "perspective",
    title: "2-Eye-Level Scene & Gesture Construction",
    instructions: [
      "Warm up with 6 basic 3D volumes (boxes, cylinders) and 6 stick-to-volume action poses.",
      "Draw a low-viewpoint classroom or transit scene with two interacting people.",
      "Lock horizon line first, then ground feet and furniture bases onto the floor grid.",
    ],
    materials: ["A4 cartridge sheet", "0.5mm & 0.8mm fineliners", "HB pencil"],
    duration_minutes: 30,
    difficulty: "Standard",
    outcome: "Grounded perspective and believable human scale.",
    success_criterion: "Consistent eye level and grounded contact shadows across 2 reviewed scenes.",
    review_method: "Extend parallel edges with a light pencil—verify they converge toward the horizon.",
    classification: "corrective",
    question_bank_filter: { exam: "NID DAT", part: "B", level: "B.Des" },
  },
  {
    exercise_id: "BD-COM-01",
    track: "B.Des",
    skill: "communication",
    subskill: "visual proof",
    title: "Paragraph-to-Callout Sheet Conversion",
    instructions: [
      "Take a past answer where you wrote long text and strip prose down to 3-word labels.",
      "Compose 1 large 3/4 hero view, 2 zoomed mechanism/hand-grip callouts, and 1 use sequence.",
      "Use thick outer contours (0.8mm) and light construction lines (0.2mm) for instant scan.",
    ],
    materials: ["A4 sheet", "Two pen thicknesses", "Old attempt"],
    duration_minutes: 25,
    difficulty: "Standard",
    outcome: "3-second visual comprehension without heavy reading.",
    success_criterion: "Another reader understands the core interaction in under 5 seconds without prose.",
    review_method: "Hold the sheet at arm's length—check if hero, callouts, and arrows read in order.",
    classification: "corrective",
  },
  {
    exercise_id: "BD-REA-01",
    track: "B.Des",
    skill: "reasoning",
    subskill: "spatial",
    title: "12-Item Mixed Spatial & Counting Sprint",
    instructions: [
      "Solve 12 timed mixed items: paper folding, cube views, visual patterns, and shape counting.",
      "Tag every miss as Concept, Care, Time, or Visualization.",
      "Re-solve missed items from memory without looking at the key.",
    ],
    materials: ["Question Bank Part A", "Scratch paper", "15-min timer"],
    duration_minutes: 20,
    difficulty: "Timed",
    outcome: "Fewer careless overcounts and faster mental rotation.",
    success_criterion: "Reach 80%+ accuracy or +15 percentage points over baseline on comparable sets.",
    review_method: "Verify transformation steps physically by sketching intermediate folds.",
    classification: "corrective",
    question_bank_filter: { exam: "UCEED", part: "A", level: "B.Des" },
  },

  // M.Des Corrective
  {
    exercise_id: "MD-DEC-01",
    track: "M.Des",
    skill: "decode",
    subskill: "systems",
    title: "Stakeholder, Dependency & Root-Cause Map",
    instructions: [
      "Pick a public-service or mobility brief and list 3 distinct stakeholders and 1 conflict.",
      "Trace 3 'Why' layers to isolate one designable root cause rather than a symptom.",
      "Translate the brief constraints into a 4-box visual deliverable checklist.",
    ],
    materials: ["A4 sheet", "Pen", "Timer"],
    duration_minutes: 25,
    difficulty: "Standard",
    outcome: "Sharp systems framing before jumping into form.",
    success_criterion: "Clear stakeholder tension and all brief constraints addressed in 2 consecutive answers.",
    review_method: "Check whether your final concept directly resolves the stated stakeholder conflict.",
    classification: "corrective",
    question_bank_filter: { exam: "NID DAT", part: "B", level: "M.Des" },
  },
  {
    exercise_id: "MD-IDE-01",
    track: "M.Des",
    skill: "ideation",
    subskill: "tradeoffs",
    title: "3-Intervention Trade-Off Matrix",
    instructions: [
      "Generate 3 genuinely different interventions (physical product, service touchpoint, spatial cue).",
      "Build a quick 3x3 benefits vs risks matrix (cost, adoption friction, maintenance).",
      "Select one and state the explicit trade-off your design accepts.",
    ],
    materials: ["A4 sheet", "Pen", "5-min timer"],
    duration_minutes: 20,
    difficulty: "Standard",
    outcome: "Defensible, mature M.Des concept selection.",
    success_criterion: "3 distinct interventions compared on explicit feasibility criteria in 2 drills.",
    review_method: "Verify your chosen concept isn't just a generic app/QR wrapper.",
    classification: "corrective",
    question_bank_filter: { exam: "CEED", part: "B", level: "M.Des" },
  },
  {
    exercise_id: "MD-VIS-01",
    track: "M.Des",
    skill: "visual",
    subskill: "mechanism",
    title: "Hero View + Exploded Mechanism Detail",
    instructions: [
      "Draw the proposed product or system touchpoint in clean 3/4 perspective.",
      "Add 1 cutaway or before/after exploded view showing how parts lock, fold, or route flow.",
      "Include a human hand or posture silhouette to prove realistic scale.",
    ],
    materials: ["A4 sheet", "Fineliners", "HB pencil"],
    duration_minutes: 25,
    difficulty: "Standard",
    outcome: "Credible physical and interaction logic in M.Des answers.",
    success_criterion: "Mechanism and user scale are unambiguous in 2 reviewed sheets.",
    review_method: "Check if arrows and joinery callouts explain movement without a paragraph.",
    classification: "corrective",
  },
  {
    exercise_id: "MD-COM-01",
    track: "M.Des",
    skill: "communication",
    subskill: "layout",
    title: "3-Stage Service / Workflow Diagram",
    instructions: [
      "Convert a text-heavy M.Des proposal into a 3-panel visual flow (Before → Trigger → Outcome).",
      "Limit each panel to 12 words of crisp annotation and numbered callout badges.",
      "Balance white space so the sheet scans cleanly in 3 seconds.",
    ],
    materials: ["A4 sheet", "Highlighter + fineliner"],
    duration_minutes: 25,
    difficulty: "Standard",
    outcome: "Replaces dense essays with scannable design communication.",
    success_criterion: "Word count under 50 words per sheet while explaining full system flow.",
    review_method: "Ask: if someone reads only the visuals and headings, do they grasp the proposal?",
    classification: "corrective",
  },
  {
    exercise_id: "MD-REA-01",
    track: "M.Des",
    skill: "reasoning",
    subskill: "analytical",
    title: "Timed Analytical & Spatial Mix (12 Qs)",
    instructions: [
      "Complete 12 mixed CEED/NID analytical, spatial rotation, and logic items in 15 minutes.",
      "Log exact error type for every wrong or skipped item.",
      "Redo missed questions from scratch without hints.",
    ],
    materials: ["Question Bank Part A", "Scratch pad", "Timer"],
    duration_minutes: 20,
    difficulty: "Timed",
    outcome: "Higher accuracy under strict time pressure.",
    success_criterion: "80%+ accuracy or +15% gain over baseline.",
    review_method: "Write the underlying rule for each pattern/rotation item you missed.",
    classification: "corrective",
    question_bank_filter: { exam: "CEED", part: "A", level: "M.Des" },
  },

  // Shared Corrective & Maintenance
  {
    exercise_id: "SH-AWA-01",
    track: "Both",
    skill: "awareness",
    subskill: "recall",
    title: "12-Card Material, Craft & Everyday Design Recall",
    instructions: [
      "Answer 12 applied material, Indian craft, or everyday ergonomics prompts without notes.",
      "For each miss, note one real-world property (joinery, climate fit, or tactile affordance).",
      "Re-test missed items after 48 hours from memory.",
    ],
    materials: ["Index cards / notebook", "15-min timer"],
    duration_minutes: 20,
    difficulty: "Foundation",
    outcome: "Reliable retrieval of applied design knowledge.",
    success_criterion: "Correct at least 8 of 10 previously missed concepts after 48 hours.",
    review_method: "Explain one practical use-case for each material/craft out loud.",
    classification: "corrective",
  },
  {
    exercise_id: "SH-EXE-01",
    track: "Both",
    skill: "execution",
    subskill: "pacing",
    title: "20-Minute Hard-Checkpoint Timed Answer",
    instructions: [
      "Attempt 2 unseen Part B prompts back-to-back with strict 20-minute timers.",
      "Minute 0–3: decode constraints. Minute 3–7: lock concept. Minute 7–18: draw hero + proof.",
      "Minute 18–20: stop drawing and add labels, arrows, and title.",
    ],
    materials: ["A4 sheets", "Alarm timer set at 7m and 18m"],
    duration_minutes: 25,
    difficulty: "Timed",
    outcome: "Zero unfinished mandatory components in the exam.",
    success_criterion: "All compulsory views and labels finished on 3 consecutive timed attempts.",
    review_method: "Audit whether you stopped shading on time to finish annotations.",
    classification: "corrective",
  },
  {
    exercise_id: "SH-REV-01",
    track: "Both",
    skill: "review",
    subskill: "transfer",
    title: "3-Error Repair & Blind Reattempt",
    instructions: [
      "Pick 3 previous mock or practice errors and tag each: Concept, Care, Time, or Clarity.",
      "Close the solution key and reattempt all 3 cleanly from scratch.",
      "Schedule a 48-hour re-check on a comparable unseen prompt.",
    ],
    materials: ["Past mock evaluations", "Fresh A4 sheet"],
    duration_minutes: 20,
    difficulty: "Standard",
    outcome: "Turns passive reading into permanent error correction.",
    success_criterion: "Same error absent across 2 comparable retests.",
    review_method: "Compare old vs repaired sheet side-by-side.",
    classification: "corrective",
  },

  // Maintenance Drills (light, quick, high-retention)
  {
    exercise_id: "MN-VIS-01",
    track: "Both",
    skill: "visual",
    subskill: "warmup",
    title: "8-Minute Perspective & Contour Warm-Up",
    instructions: [
      "Draw 4 rotating boxes and 2 everyday objects in crisp 2-weight line hierarchy.",
    ],
    materials: ["A4 scrap sheet", "Fineliner"],
    duration_minutes: 10,
    difficulty: "Foundation",
    outcome: "Keeps hand speed and line confidence sharp.",
    success_criterion: "Clean, unhesitant strokes completed inside 10 minutes.",
    review_method: "Check ellipse minor axes and box convergence.",
    classification: "maintenance",
  },
  {
    exercise_id: "MN-COM-01",
    track: "Both",
    skill: "communication",
    subskill: "clarity",
    title: "3-Second Sheet Clarity Audit",
    instructions: [
      "Review one completed sketch from 2 feet away and sharpen its focal hierarchy + 2 labels.",
    ],
    materials: ["Completed sheet", "Thick marker"],
    duration_minutes: 10,
    difficulty: "Foundation",
    outcome: "Preserves clean presentation habits.",
    success_criterion: "Focal point and flow readable within 3 seconds.",
    review_method: "Squint test on your sheet.",
    classification: "maintenance",
  },
  {
    exercise_id: "MN-REA-01",
    track: "Both",
    skill: "reasoning",
    subskill: "mixed",
    title: "8-Question Alternate-Day Logic Set",
    instructions: [
      "Solve 8 timed mixed spatial/reasoning questions to keep pattern speed warm.",
    ],
    materials: ["Question Bank", "10-min timer"],
    duration_minutes: 12,
    difficulty: "Timed",
    outcome: "Maintains Part A speed without burnout.",
    success_criterion: "85%+ completion inside 10 minutes.",
    review_method: "Note any slow item for next review.",
    classification: "maintenance",
  },
];

export function selectExerciseForSkill(
  skill: SkillKey,
  track: TrackType,
  classification: "corrective" | "maintenance" = "corrective"
): ExerciseRecord {
  const exact = EXERCISE_LIBRARY.find(
    (e) => e.skill === skill && e.classification === classification && (e.track === track || e.track === "Both")
  );
  if (exact) return exact;
  const fallback = EXERCISE_LIBRARY.find(
    (e) => e.skill === skill && (e.track === track || e.track === "Both")
  );
  return fallback || EXERCISE_LIBRARY[0];
}
