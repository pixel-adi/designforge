export type SkillKey =
  | "decode"
  | "ideation"
  | "visual"
  | "communication"
  | "reasoning"
  | "awareness"
  | "execution"
  | "review";

export type TrackType = "B.Des" | "M.Des";

export interface SkillMeta {
  key: SkillKey;
  name: string;
  description: string;
}

export interface Final15Question {
  id: string;
  track: "Core" | "B.Des" | "M.Des";
  domain: string;
  question: string;
  kind: "single" | "multi" | "short";
  options: string[];
  field: string;
  optional?: boolean;
  helperText?: string;
}

export interface ScoringRule {
  q: string;
  choice: string;
  skill: SkillKey;
  delta: number;
  reason: string;
  sub: string;
  weight: number;
}

export interface SkillActionSpec {
  label: string;
  why: string;
  drill: string;
  maintenance: string;
  measure: string;
  mini: string;
  track: Record<TrackType, string>;
  sub_drills: Record<string, string>;
}

export const FINAL15_SKILLS: Record<SkillKey, SkillMeta> = {
  decode: {
    key: "decode",
    name: "Question decoding",
    description: "Understand tasks, constraints and deliverables",
  },
  ideation: {
    key: "ideation",
    name: "Idea generation",
    description: "Generate meaningful alternatives and select one",
  },
  visual: {
    key: "visual",
    name: "Visual representation",
    description: "Perspective, figures, mechanisms and composition",
  },
  communication: {
    key: "communication",
    name: "Visual communication",
    description: "Explain solutions with clear views and annotations",
  },
  reasoning: {
    key: "reasoning",
    name: "Analytical / spatial reasoning",
    description: "Patterns, rotation, logic and accuracy",
  },
  awareness: {
    key: "awareness",
    name: "Knowledge & awareness",
    description: "Applied materials, design and culture",
  },
  execution: {
    key: "execution",
    name: "Time & completion",
    description: "Finish mandatory components reliably",
  },
  review: {
    key: "review",
    name: "Feedback & revision",
    description: "Diagnose errors and correct them",
  },
};

export const FINAL15_QUESTIONS: Final15Question[] = [
  { id: "A00", track: "Core", domain: "Track", question: "What should we call you?", kind: "short", options: [], field: "displayName", helperText: "Used to personalise your readiness brief and 15-day plan." },
  { id: "A01", track: "Core", domain: "Track", question: "Which NID programme are you appearing for?", kind: "single", options: ["B.Des", "M.Des"], field: "track" },
  {
    id: "A01b",
    track: "Core",
    domain: "Track",
    question: "Which design stream(s) or discipline(s) are you targeting?",
    kind: "multi",
    options: [
      "Animation Film Design",
      "Film & Video Communication",
      "Graphic Design",
      "Photography Design",
      "Apparel Design",
      "Lifestyle Accessory Design",
      "Textile Design",
      "Design for Retail Experience",
      "Exhibition Design",
      "Furniture & Interior Design",
      "Ceramic & Glass Design",
      "Product Design",
      "Toy & Game Design",
      "Transportation & Automobile Design",
      "Digital Game Design",
      "Information Design",
      "Interaction Design",
      "New Media Design",
      "Design Trends and Futures",
      "Design Education",
      "Strategic Design Management (SDM)",
      "Universal Design",
    ],
    field: "stream",
    helperText: "Select one or more of the 22 official NID disciplines—your daily studio briefs and examples will blend across your choices.",
  },
  { id: "A02", track: "Core", domain: "Time", question: "On a normal weekday, how much focused study time can you consistently protect?", kind: "single", options: ["45 min", "90 min", "2 hours", "3 hours", "4+ hours"], field: "weekday" },
  { id: "A03", track: "Core", domain: "Time", question: "On weekends, how much focused time can you protect without losing sleep or essential responsibilities?", kind: "single", options: ["45 min", "90 min", "2 hours", "3 hours", "4+ hours"], field: "weekend" },
  { id: "A04", track: "Core", domain: "Preparation", question: "How many timed mock papers have you completed and reviewed?", kind: "single", options: ["None", "1–2", "3–5", "6+"], field: "mocks" },
  { id: "A05", track: "Core", domain: "Preparation", question: "How often are your creative answers fully complete within the time limit?", kind: "single", options: ["Rarely", "Sometimes", "Most times", "Almost always"], field: "completion" },
  { id: "A06", track: "Core", domain: "Skill", question: "In a long design brief, what usually trips you up first?", kind: "single", options: ["I miss one or more constraints", "I understand it but cannot choose a direction", "I know what to draw but cannot represent it", "The brief is generally clear"], field: "decode" },
  { id: "A07", track: "Core", domain: "Skill", question: "When generating ideas, which most closely matches your recent work?", kind: "single", options: ["One idea with minor variations", "Many ideas but weak feasibility", "Several distinct relevant ideas", "I freeze at the beginning"], field: "ideation" },
  { id: "A08", track: "Core", domain: "Skill", question: "What most commonly goes wrong in your sketches?", kind: "multi", options: ["Perspective or proportion", "Human pose or interaction", "Mechanism is unclear", "Usually readable and structurally sound"], field: "visual" },
  { id: "A09", track: "Core", domain: "Skill", question: "When you explain a design, what happens?", kind: "single", options: ["Long paragraphs replace visuals", "Only a hero sketch, few proof details", "Clear views and concise annotations", "I cannot organise the sheet"], field: "communication" },
  { id: "A10", track: "Core", domain: "Skill", question: "What is your recent mixed visual/spatial reasoning accuracy?", kind: "single", options: ["Below 40%", "40–59%", "60–79%", "80%+", "Not measured"], field: "reasoning" },
  { id: "A11", track: "Core", domain: "Skill", question: "How do you perform on material, craft, design awareness and applied knowledge?", kind: "single", options: ["Mostly guesses", "Some known topics, many gaps", "Usually accurate", "Strong and consistent", "Not measured"], field: "awareness" },
  { id: "A12", track: "Core", domain: "Execution", question: "Where do you lose the most time in subjective questions?", kind: "multi", options: ["Understanding", "Generating ideas", "Choosing among ideas", "Drawing or shading", "I usually finish"], field: "execution" },
  { id: "A13", track: "Core", domain: "Learning", question: "After a mock, what is your normal next step?", kind: "single", options: ["Move on immediately", "Read solutions but do not retry", "Record mistakes and retry", "I have not taken mocks"], field: "review" },
  { id: "A14", track: "Core", domain: "Confidence", question: "A difficult question appears mid-exam. What do you generally do?", kind: "single", options: ["Stay too long and lose time", "Skip strategically and return", "Freeze or doubt myself", "Guess impulsively"], field: "pressure" },
  { id: "A15", track: "Core", domain: "Confidence", question: "After a bad study session, what happens the next day?", kind: "single", options: ["I avoid that subject", "I review and resume", "I compare my performance with others", "I feel exhausted and postpone"], field: "recovery" },
  { id: "A16", track: "Core", domain: "Personal", question: "Which life circumstance(s) affect preparation most? (Optional)", kind: "multi", options: ["None currently", "School or coursework", "Job or commute", "Household / caregiving duties", "Unpredictable home environment", "Prefer not to say"], field: "circumstance", optional: true, helperText: "Used only to keep your daily schedule realistic—never penalizes your skill scores." },
  { id: "A17", track: "Core", domain: "Personal", question: "What is most likely to disrupt your plan? (Optional)", kind: "multi", options: ["Interruptions and noise", "Low energy or fatigue", "Study anxiety", "Social comparison", "Too many resources", "Nothing predictable", "Prefer not to say"], field: "obstacle", optional: true, helperText: "Helps us pair each day with a practical fallback routine." },
  { id: "A18", track: "Core", domain: "Personal", question: "What backup study block could you realistically complete on a difficult day?", kind: "single", options: ["10 min", "20 min", "30 min", "45 min"], field: "backup" },
  { id: "A19", track: "Core", domain: "Confidence", question: "What helps you recover from an unproductive session?", kind: "single", options: ["A small achievable task", "A corrected example", "Talking to a supportive person", "A break or sleep", "Not sure yet"], field: "recovery_tool" },
  { id: "A20", track: "Core", domain: "Preferences", question: "Which way of learning produces the most progress for you?", kind: "single", options: ["Solving then feedback", "Worked demonstration then attempt", "Timed challenges", "Reviewing mistakes"], field: "learning" },
  { id: "A21", track: "Core", domain: "Goals", question: "What is ONE thing you most want to walk into the exam knowing you can do?", kind: "short", options: [], field: "goal", optional: true },
  { id: "A22", track: "Core", domain: "Evidence", question: "Which one completed practice answer or mock best reflects your current ability? Share a short description (optional).", kind: "short", options: [], field: "evidence", optional: true },
  { id: "A23", track: "Core", domain: "Safety", question: "Would you prefer a gentler daily workload that protects energy, or the standard workload?", kind: "single", options: ["Gentler / more breaks", "Standard realistic workload"], field: "load" },
  { id: "B01", track: "B.Des", domain: "Branch", question: "Which drawing task(s) most need polishing?", kind: "multi", options: ["Perspective scenes", "People / action poses", "Storyboarding", "Product sketches", "None urgent"], field: "bvisual" },
  { id: "B02", track: "B.Des", domain: "Branch", question: "In a 6-frame story, what is hardest?", kind: "single", options: ["Finding a believable plot", "Clear action and emotion", "Continuity across frames", "Finishing panels in time", "Usually manage well"], field: "bstory" },
  { id: "B03", track: "B.Des", domain: "Branch", question: "What most limits your object redesign responses?", kind: "single", options: ["Problem identification", "Idea diversity", "Functional feasibility", "Explanatory drawing", "Usually manage well"], field: "bproduct" },
  { id: "B04", track: "B.Des", domain: "Branch", question: "Which aptitude topic(s) need the most work?", kind: "multi", options: ["Paper folding", "Cube / object views", "Visual patterns", "Counting shapes", "None urgent"], field: "baptitude" },
  { id: "M01", track: "M.Des", domain: "Branch", question: "Where is your M.Des reasoning weakest?", kind: "multi", options: ["Finding root causes", "Stakeholders / systems", "Evaluating trade-offs", "Communicating proposal", "None urgent"], field: "mreason" },
  { id: "M02", track: "M.Des", domain: "Branch", question: "Which area do you tend to over-focus on?", kind: "single", options: ["My chosen discipline", "Writing long explanations", "Abstract theory instead of answers", "I practise a balanced mix"], field: "mfocus" },
  { id: "M03", track: "M.Des", domain: "Branch", question: "In unfamiliar domains, what slows you down?", kind: "multi", options: ["Understanding the context", "Thinking of relevant ideas", "Reasoning about feasibility", "Visualising the solution", "None urgent"], field: "mtransfer" },
  { id: "M04", track: "M.Des", domain: "Branch", question: "Which area needs the most immediate improvement?", kind: "single", options: ["Spatial / logical aptitude", "Applied design awareness", "Analytical explanation", "Visual communication", "None urgent"], field: "mpriority" },
  { id: "A24", track: "Core", domain: "Evidence", question: "In your most recent timed practice, how many required parts were missing?", kind: "single", options: ["None", "One small part", "Several parts", "I have no timed practice evidence"], field: "missing_parts" },
  { id: "A25", track: "Core", domain: "Evidence", question: "What is the usual pattern of your last three practice results?", kind: "single", options: ["Consistent improvement", "Fairly stable", "Highly variable", "Consistent decline", "Not measured"], field: "trend" },
  { id: "A26", track: "Core", domain: "Personal", question: "How predictable is your available preparation time?", kind: "single", options: ["Reliable most days", "Changes occasionally", "Changes frequently", "Prefer not to say"], field: "predictability", optional: true },
  { id: "A27", track: "Core", domain: "Personal", question: "Do you have materials, internet access and a usable writing/drawing space?", kind: "single", options: ["All reliably available", "Occasional access issues", "Several constraints", "Prefer not to say"], field: "resources", optional: true },
  { id: "A28", track: "Core", domain: "Confidence", question: "What is most likely to reduce your confidence in the exam?", kind: "multi", options: ["One difficult question", "Running out of time", "Unfamiliar question type", "Comparing myself to others", "No particular concern", "Prefer not to say"], field: "confidence_threat", optional: true },
  { id: "A29", track: "Core", domain: "Learning", question: "After feedback, what happens on the next comparable question?", kind: "single", options: ["I correct the error consistently", "I sometimes repeat the mistake", "I often repeat the mistake", "I have not checked this"], field: "transfer" },
  { id: "A30", track: "Core", domain: "Personal", question: "Which planning support would help you most?", kind: "single", options: ["Simple fixed routine", "Flexible daily choices", "Short daily reminders", "Someone checking my progress", "Not sure"], field: "planning_support", optional: true },
  { id: "A31", track: "Core", domain: "Personal", question: "Are any exam-related essentials still unresolved?", kind: "multi", options: ["All essentials handled", "Admit card or official instructions", "Travel / route / accommodation", "Required materials or ID", "Prefer not to say"], field: "logistics", optional: true },
];

export const FINAL15_RULES: ScoringRule[] = [
  { q: "A05", choice: "Rarely", skill: "execution", delta: -2, reason: "Answers are rarely finished", sub: "", weight: 1.0 },
  { q: "A05", choice: "Sometimes", skill: "execution", delta: -1, reason: "Completion is inconsistent", sub: "", weight: 1.0 },
  { q: "A05", choice: "Most times", skill: "execution", delta: 1, reason: "Most answers are completed", sub: "", weight: 1.0 },
  { q: "A05", choice: "Almost always", skill: "execution", delta: 2, reason: "Completion is usually reliable", sub: "", weight: 1.0 },
  { q: "A06", choice: "I miss one or more constraints", skill: "decode", delta: -2, reason: "Required conditions are missed", sub: "", weight: 1.0 },
  { q: "A06", choice: "I understand it but cannot choose a direction", skill: "ideation", delta: -2, reason: "Decisions stall after understanding", sub: "", weight: 1.0 },
  { q: "A06", choice: "I know what to draw but cannot represent it", skill: "visual", delta: -2, reason: "Representing an intended idea is difficult", sub: "", weight: 1.0 },
  { q: "A06", choice: "The brief is generally clear", skill: "decode", delta: 1, reason: "Brief interpretation appears comfortable", sub: "", weight: 1.0 },
  { q: "A07", choice: "One idea with minor variations", skill: "ideation", delta: -2, reason: "Idea diversity is limited", sub: "diversity", weight: 1.0 },
  { q: "A07", choice: "Many ideas but weak feasibility", skill: "ideation", delta: -1, reason: "Concepts need stronger feasibility", sub: "feasibility", weight: 1.0 },
  { q: "A07", choice: "Several distinct relevant ideas", skill: "ideation", delta: 2, reason: "Produces varied relevant ideas", sub: "diversity", weight: 1.0 },
  { q: "A07", choice: "I freeze at the beginning", skill: "ideation", delta: -2, reason: "Starting ideas is difficult", sub: "initiation", weight: 1.0 },
  { q: "A08", choice: "Perspective or proportion", skill: "visual", delta: -2, reason: "Perspective/proportion needs attention", sub: "perspective", weight: 1.0 },
  { q: "A08", choice: "Human pose or interaction", skill: "visual", delta: -2, reason: "Action and human figures need attention", sub: "figure", weight: 1.0 },
  { q: "A08", choice: "Mechanism is unclear", skill: "visual", delta: -1, reason: "Mechanism representation needs attention", sub: "mechanism", weight: 1.0 },
  { q: "A08", choice: "Usually readable and structurally sound", skill: "visual", delta: 2, reason: "Drawings generally communicate form", sub: "", weight: 1.0 },
  { q: "A09", choice: "Long paragraphs replace visuals", skill: "communication", delta: -2, reason: "Drawing is replaced with prose", sub: "visual proof", weight: 1.0 },
  { q: "A09", choice: "Only a hero sketch, few proof details", skill: "communication", delta: -2, reason: "Explanatory views are missing", sub: "proof views", weight: 1.0 },
  { q: "A09", choice: "Clear views and concise annotations", skill: "communication", delta: 2, reason: "Visual explanation is effective", sub: "", weight: 1.0 },
  { q: "A09", choice: "I cannot organise the sheet", skill: "communication", delta: -2, reason: "Sheet hierarchy is difficult", sub: "layout", weight: 1.0 },
  { q: "A10", choice: "Below 40%", skill: "reasoning", delta: -2, reason: "Low reported timed reasoning accuracy", sub: "", weight: 1.0 },
  { q: "A10", choice: "40–59%", skill: "reasoning", delta: -1, reason: "Reported reasoning accuracy is inconsistent", sub: "", weight: 1.0 },
  { q: "A10", choice: "60–79%", skill: "reasoning", delta: 1, reason: "Moderate reported reasoning accuracy", sub: "", weight: 1.0 },
  { q: "A10", choice: "80%+", skill: "reasoning", delta: 2, reason: "High reported reasoning accuracy", sub: "", weight: 1.0 },
  { q: "A11", choice: "Mostly guesses", skill: "awareness", delta: -2, reason: "Knowledge answers often guessed", sub: "", weight: 1.0 },
  { q: "A11", choice: "Some known topics, many gaps", skill: "awareness", delta: -1, reason: "Knowledge coverage uneven", sub: "", weight: 1.0 },
  { q: "A11", choice: "Usually accurate", skill: "awareness", delta: 1, reason: "Knowledge recall usually works", sub: "", weight: 1.0 },
  { q: "A11", choice: "Strong and consistent", skill: "awareness", delta: 2, reason: "Knowledge is consistently strong", sub: "", weight: 1.0 },
  { q: "A12", choice: "Understanding", skill: "decode", delta: -1, reason: "Too much time decoding prompts", sub: "", weight: 1.0 },
  { q: "A12", choice: "Generating ideas", skill: "ideation", delta: -1, reason: "Idea generation takes too long", sub: "", weight: 1.0 },
  { q: "A12", choice: "Choosing among ideas", skill: "execution", delta: -2, reason: "Concept selection is delaying execution", sub: "decision", weight: 1.0 },
  { q: "A12", choice: "Drawing or shading", skill: "execution", delta: -2, reason: "Rendering or drawing causes overrun", sub: "rendering", weight: 1.0 },
  { q: "A12", choice: "I usually finish", skill: "execution", delta: 1, reason: "Reported completion habit is good", sub: "", weight: 1.0 },
  { q: "A13", choice: "Move on immediately", skill: "review", delta: -2, reason: "Mock errors are not corrected", sub: "", weight: 1.0 },
  { q: "A13", choice: "Read solutions but do not retry", skill: "review", delta: -1, reason: "Reviews are passive", sub: "", weight: 1.0 },
  { q: "A13", choice: "Record mistakes and retry", skill: "review", delta: 2, reason: "Reattempt and feedback habit is established", sub: "", weight: 1.0 },
  { q: "A24", choice: "None", skill: "execution", delta: 2, reason: "Reported last attempt covered required parts", sub: "", weight: 1.0 },
  { q: "A24", choice: "One small part", skill: "execution", delta: -1, reason: "One required part missing in recent attempt", sub: "", weight: 1.0 },
  { q: "A24", choice: "Several parts", skill: "execution", delta: -2, reason: "Multiple required parts missing in recent attempt", sub: "", weight: 1.0 },
  { q: "A29", choice: "I correct the error consistently", skill: "review", delta: 2, reason: "Feedback transfers to new questions", sub: "", weight: 1.0 },
  { q: "A29", choice: "I sometimes repeat the mistake", skill: "review", delta: -1, reason: "Corrections do not always transfer", sub: "", weight: 1.0 },
  { q: "A29", choice: "I often repeat the mistake", skill: "review", delta: -2, reason: "Mistakes recur after feedback", sub: "", weight: 1.0 },
  { q: "B01", choice: "Perspective scenes", skill: "visual", delta: -1, reason: "Perspective scenes need polish", sub: "perspective", weight: 1.0 },
  { q: "B01", choice: "People / action poses", skill: "visual", delta: -1, reason: "Gesture and action poses need polish", sub: "figure", weight: 1.0 },
  { q: "B01", choice: "Storyboarding", skill: "visual", delta: -1, reason: "Storyboarding needs polish", sub: "storyboard", weight: 1.0 },
  { q: "B01", choice: "Product sketches", skill: "visual", delta: -1, reason: "Product sketching needs polish", sub: "product", weight: 1.0 },
  { q: "B02", choice: "Finding a believable plot", skill: "ideation", delta: -1, reason: "Story ideas take time", sub: "story concept", weight: 1.0 },
  { q: "B02", choice: "Clear action and emotion", skill: "communication", delta: -1, reason: "Story action/emotion lacks clarity", sub: "story clarity", weight: 1.0 },
  { q: "B02", choice: "Continuity across frames", skill: "visual", delta: -1, reason: "Frame-to-frame continuity needs polish", sub: "continuity", weight: 1.0 },
  { q: "B02", choice: "Finishing panels in time", skill: "execution", delta: -1, reason: "Story frames remain unfinished", sub: "panels", weight: 1.0 },
  { q: "B03", choice: "Problem identification", skill: "decode", delta: -1, reason: "Product problem identification is weak", sub: "observation", weight: 1.0 },
  { q: "B03", choice: "Idea diversity", skill: "ideation", delta: -1, reason: "Product alternatives are repetitive", sub: "diversity", weight: 1.0 },
  { q: "B03", choice: "Functional feasibility", skill: "ideation", delta: -1, reason: "Concept feasibility is weak", sub: "feasibility", weight: 1.0 },
  { q: "B03", choice: "Explanatory drawing", skill: "communication", delta: -1, reason: "Concept details are not visually explained", sub: "proof views", weight: 1.0 },
  { q: "B04", choice: "Paper folding", skill: "reasoning", delta: -1, reason: "Paper folding needs attention", sub: "folding", weight: 1.0 },
  { q: "B04", choice: "Cube / object views", skill: "reasoning", delta: -1, reason: "Object views need attention", sub: "rotation", weight: 1.0 },
  { q: "B04", choice: "Visual patterns", skill: "reasoning", delta: -1, reason: "Visual pattern logic needs attention", sub: "pattern", weight: 1.0 },
  { q: "B04", choice: "Counting shapes", skill: "reasoning", delta: -1, reason: "Shape-counting needs attention", sub: "counting", weight: 1.0 },
  { q: "M01", choice: "Finding root causes", skill: "decode", delta: -1, reason: "Root-cause analysis needs work", sub: "root causes", weight: 1.0 },
  { q: "M01", choice: "Stakeholders / systems", skill: "decode", delta: -1, reason: "Stakeholder mapping needs work", sub: "systems", weight: 1.0 },
  { q: "M01", choice: "Evaluating trade-offs", skill: "ideation", delta: -1, reason: "Trade-off evaluation needs work", sub: "tradeoffs", weight: 1.0 },
  { q: "M01", choice: "Communicating proposal", skill: "communication", delta: -1, reason: "Proposal explanation needs work", sub: "proof views", weight: 1.0 },
  { q: "M02", choice: "Writing long explanations", skill: "communication", delta: -2, reason: "Too much writing versus diagramming", sub: "visual proof", weight: 1.0 },
  { q: "M02", choice: "Abstract theory instead of answers", skill: "execution", delta: -1, reason: "Theory crowds out answer completion", sub: "application", weight: 1.0 },
  { q: "M03", choice: "Understanding the context", skill: "decode", delta: -1, reason: "Unfamiliar context needs faster framing", sub: "transfer", weight: 1.0 },
  { q: "M03", choice: "Thinking of relevant ideas", skill: "ideation", delta: -1, reason: "Domain transfer limits ideation", sub: "transfer", weight: 1.0 },
  { q: "M03", choice: "Reasoning about feasibility", skill: "ideation", delta: -1, reason: "Feasibility judgment needs practice", sub: "feasibility", weight: 1.0 },
  { q: "M03", choice: "Visualising the solution", skill: "visual", delta: -1, reason: "Visual solution representation needs practice", sub: "mechanism", weight: 1.0 },
  { q: "M04", choice: "Spatial / logical aptitude", skill: "reasoning", delta: -1, reason: "Spatial and logic needs targeted practice", sub: "", weight: 1.0 },
  { q: "M04", choice: "Applied design awareness", skill: "awareness", delta: -1, reason: "Awareness transfer needs practice", sub: "", weight: 1.0 },
  { q: "M04", choice: "Analytical explanation", skill: "decode", delta: -1, reason: "Analytical explanation needs more clarity", sub: "", weight: 1.0 },
  { q: "M04", choice: "Visual communication", skill: "communication", delta: -1, reason: "Visual communication needs improvement", sub: "", weight: 1.0 },
  { q: "A14", choice: "Stay too long and lose time", skill: "execution", delta: -1, reason: "Time-boundaries are hard to maintain", sub: "", weight: 0.55 },
  { q: "A14", choice: "Guess impulsively", skill: "reasoning", delta: -1, reason: "Potential rushing under pressure", sub: "", weight: 0.55 },
  { q: "A14", choice: "Freeze or doubt myself", skill: "execution", delta: -1, reason: "Difficulty restarting during high-pressure questions", sub: "", weight: 0.55 },
  { q: "A15", choice: "I avoid that subject", skill: "review", delta: -1, reason: "Weak topics are avoided", sub: "", weight: 0.55 },
  { q: "A15", choice: "I compare my performance with others", skill: "review", delta: -0.4, reason: "Comparison can displace feedback practice", sub: "", weight: 0.55 },
  { q: "A15", choice: "I review and resume", skill: "review", delta: 0.7, reason: "Recovers through review", sub: "", weight: 0.55 },
  { q: "A15", choice: "I feel exhausted and postpone", skill: "execution", delta: -0.4, reason: "Fatigue affects continuity", sub: "", weight: 0.55 },
  { q: "A25", choice: "Consistent improvement", skill: "review", delta: 0.7, reason: "Reported improvement trend", sub: "", weight: 0.55 },
  { q: "A25", choice: "Consistent decline", skill: "review", delta: -0.5, reason: "Reported decline trend", sub: "", weight: 0.55 },
  { q: "A25", choice: "Highly variable", skill: "execution", delta: -0.4, reason: "Reported performances fluctuate", sub: "", weight: 0.55 },
];

export const FINAL15_ACTIONS: Record<SkillKey, SkillActionSpec> = {
  decode: {
    label: "Question interpretation",
    why: "Missing even one instruction can undermine a strong concept.",
    drill: "Mark the command, user, constraints and compulsory views in 3 unseen briefs; make one 60-second answer layout.",
    maintenance: "Use a 4-point brief checklist before each new subjective answer.",
    measure: "Mandatory conditions covered in 2 consecutive timed answers.",
    mini: "Decode 1 unfamiliar brief and list its must-haves.",
    track: {
      "B.Des": "Observe and redesign a school water point; label every constraint before drawing.",
      "M.Des": "Frame a public service problem: users, dependencies, constraints, outputs.",
    },
    sub_drills: {
      "root causes": "For one issue, find three underlying causes and choose a designable one.",
      systems: "Map three stakeholders, two dependencies and one conflict.",
      observation: "Observe one everyday product and find three meaningful failures.",
    },
  },
  ideation: {
    label: "Idea exploration and selection",
    why: "Better concepts come from diverse alternatives chosen by relevance, not decoration.",
    drill: "In 4 minutes generate four functionally different options; score user-fit, feasibility and clarity; choose one within 90 seconds.",
    maintenance: "Do one short diverse-ideas warm-up every 3 days.",
    measure: "3 distinct viable options before selection in 2 drills.",
    mini: "Sketch 3 clearly different mechanisms or approaches.",
    track: {
      "B.Des": "Invent 3 ways a child can carry wet school supplies without spills.",
      "M.Des": "Compare 3 service interventions on feasibility and user impact.",
    },
    sub_drills: {
      diversity: "Create four options using different mechanisms, not cosmetic variants.",
      feasibility: "Score each of three ideas against user fit, materials and use conditions.",
      tradeoffs: "Compare three concepts in a simple benefits–risks table before choosing.",
    },
  },
  visual: {
    label: "Visual construction",
    why: "Structural clarity helps an examiner understand an answer faster than decorative shading.",
    drill: "Practise six basic volumes or gesture poses, then build one scene/product from construction shapes; check perspective/proportion.",
    maintenance: "One 8-minute sketch warm-up on alternate days.",
    measure: "A complete, structurally understandable drawing in two reviewed attempts.",
    mini: "Draw 3 simple volumes or poses from a chosen viewpoint.",
    track: {
      "B.Des": "Construct a low-viewpoint classroom scene with two interacting people.",
      "M.Des": "Draw the product/interaction as hero view plus one mechanism detail.",
    },
    sub_drills: {
      perspective: "Draw a room twice from different eye levels; check vanishing direction and scale.",
      figure: "Sketch 8 action poses from simple gesture lines and build one human interaction.",
      storyboard: "Draw six panels with setup, tension, action, change, result and continuity.",
      continuity: "Redraw four frames keeping props, clothing and direction of movement consistent.",
      mechanism: "Draw an object in use and add a cutaway or before–after working view.",
    },
  },
  communication: {
    label: "Visual explanation",
    why: "The quality of reasoning only counts when a reader can follow the explanation.",
    drill: "Replace a paragraph with 1 main view, 2 proof details, 3 precise labels and a clear reading order.",
    maintenance: "Perform a 3-second clarity test on one answer each alternate day.",
    measure: "Another reader understands use or sequence without long explanation.",
    mini: "Add a functional detail sketch and two labels to a past answer.",
    track: {
      "B.Des": "Redraw a product solution with hero view, interaction, mechanism.",
      "M.Des": "Turn a three-stage service workflow into a concise annotated diagram.",
    },
    sub_drills: {
      "visual proof": "Convert a written concept into hero view, interaction and mechanism.",
      "proof views": "Add two evidence sketches to a hero view to demonstrate the core promise.",
      layout: "Make a thumbnail grid showing hero, detail and use scenario in reading order.",
    },
  },
  reasoning: {
    label: "Analytical and spatial accuracy",
    why: "Targeted error classification and retrieval improve accuracy more than random question volume.",
    drill: "Solve 12 timed mixed spatial/logic questions; label error types; redo misses from memory after feedback.",
    maintenance: "8 mixed objective questions every alternate day.",
    measure: "Improve by 15 percentage points from baseline or reach 80% on comparable sets.",
    mini: "Solve 5 questions and explain 1 incorrect answer.",
    track: {
      "B.Des": "Paper folding, cube views, visual counting and figure-ground mixed drill.",
      "M.Des": "Logic, spatial transformations, visual relationships and reasoning mix.",
    },
    sub_drills: {
      folding: "Complete eight paper-folding questions and explain the transformation on three.",
      rotation: "Solve eight rotation/object-view questions with sketch-based checking.",
      pattern: "Solve ten pattern problems, logging each rule.",
      counting: "Do eight shape counting items; mark overcounts and missed overlaps.",
    },
  },
  awareness: {
    label: "Design and applied knowledge",
    why: "Active recall with spaced review makes known topics available in a timed test.",
    drill: "Answer 12 context-based material/craft/everyday-design questions without notes; review errors; retry after 48 hours.",
    maintenance: "10 minutes of retrieval on alternate days.",
    measure: "Correct at least 8 of 10 previously missed facts after two days.",
    mini: "Recall five material or design concepts before opening notes.",
    track: {
      "B.Des": "Recognise five Indian craft/material references and explain one application.",
      "M.Des": "Explain material, ergonomic or social implications of two design choices.",
    },
    sub_drills: {},
  },
  execution: {
    label: "Finishing and pacing",
    why: "A complete answer with essential proof usually communicates more than an unfinished polished drawing.",
    drill: "Attempt two timed 20-minute answers; lock a concept before minute 7, secure all compulsory parts by minute 18.",
    maintenance: "Keep the same time checkpoints in each practice paper.",
    measure: "All compulsory parts finished on 3 consecutive timed attempts.",
    mini: "Finish one basic answer in 15 minutes without shading.",
    track: {
      "B.Des": "Complete a six-panel sequence with a strict end-of-drawing checkpoint.",
      "M.Des": "Finish a concise analysis + proposal within 20 minutes.",
    },
    sub_drills: {},
  },
  review: {
    label: "Feedback-to-improvement",
    why: "Feedback improves performance when errors are corrected and re-tested, not merely read.",
    drill: "Take three old errors, classify why each happened, reattempt without seeing the solution; revisit in 48 hours.",
    maintenance: "Correct one error after each practice session.",
    measure: "Same error absent across 2 comparable retests.",
    mini: "Reattempt one old error from memory.",
    track: {
      "B.Des": "Repair one incomplete answer sheet and explain what changed.",
      "M.Des": "Revise one solution by adding missing trade-off or visual proof.",
    },
    sub_drills: {},
  },
};

export const FINAL15_CONSTRAINTS: Record<string, [string, string, string]> = {
  "Interruptions and noise": [
    "Noise / interruptions",
    "Put focused visual work in the quietest slot; keep shorter objective drills for noisy windows.",
    "If interrupted, switch to the shortest defined backup task and return at the next possible quiet window.",
  ],
  "Low energy or fatigue": [
    "Fatigue",
    "Move hardest work to the highest-energy period; prefer breaks and consistent sleep over late-night catch-up.",
    "If energy is low, complete only the minimum task and protect rest.",
  ],
  "Study anxiety": [
    "Exam pressure",
    "Use achievable starts and low-stakes simulated difficulty; reflect on completed evidence, not predicted rank.",
    "If overwhelmed, pause, exhale and attempt the smallest next action; switch to an easier task if needed.",
  ],
  "Social comparison": [
    "Peer comparison",
    "Replace peer-score checking with a personal correction log and progress trends.",
    "If a comparison spiral starts, close the feed and record one personally measurable improvement.",
  ],
  "Too many resources": [
    "Resource overload",
    "Choose a single question-bank source, one mock collection and one mistake log until next checkpoint.",
    "If tempted to switch resources, first finish and review the current task.",
  ],
  "Nothing predictable": [
    "No major reported obstacle",
    "Keep the existing study slot and review only if disruption appears.",
    "If a day is missed, do the backup task at the next realistic slot.",
  ],
};
