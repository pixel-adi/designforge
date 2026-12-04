import assert from "node:assert/strict";
import { buildFallbackReport, evaluateFinal15 } from "../engine";

function runTests() {
  // 1. Missing evidence stays null (never penalized)
  const minimal = evaluateFinal15({ A00: "Aarav", A01: "B.Des", A01b: "Product Design", A02: "90 min", A03: "2 hours" });
  assert.equal(minimal.track, "B.Des");
  assert.equal(minimal.stream, "Product Design");
  assert.equal(minimal.personal.displayName, "Aarav");
  assert.equal(minimal.skills.reasoning.score, null);
  assert.equal(minimal.skills.reasoning.confidence, "unmeasured");

  // 2. Formula accuracy, B.Des priority selection, and ZERO-REPETITION daily tasks
  const bdes = evaluateFinal15({
    A00: "Meera",
    A01: "B.Des",
    A01b: "Product Design",
    A02: "90 min",
    A03: "3 hours",
    A05: "Rarely",
    A06: "I miss one or more constraints",
    A07: "One idea with minor variations",
    A08: "Perspective or proportion",
    A09: "Clear views and concise annotations",
    A10: "60–79%",
    A13: "Record mistakes and retry",
    A16: "School or coursework",
    A17: "Interruptions and noise",
    A18: "20 min",
    A21: "Finish every Part B sheet with clean callouts",
    A23: "Gentler / more breaks",
  });

  assert.equal(bdes.priorities.length, 2);
  assert.ok(bdes.skills.execution.score !== null && bdes.skills.execution.score < 50);
  assert.ok(bdes.skills.communication.score !== null && bdes.skills.communication.score > 60);
  assert.equal(bdes.personal.weekdayMinutes, 70);
  assert.equal(bdes.personal.backupMinutes, 20);
  assert.equal(bdes.personal.circumstance, "School or coursework");
  assert.equal(bdes.schedule.length, 15);
  assert.equal(bdes.schedule.filter((d) => d.is_checkpoint).length, 3);

  // Verify primary task titles are distinct across all 15 days (no repetitive templates!)
  const primaryTitles = bdes.schedule.map((d) => d.tasks[0]?.title);
  assert.equal(new Set(primaryTitles).size, 15);
  assert.equal(bdes.schedule[0].tasks[0].question_bank_filter?.stream, "Product Design");

  // 3. M.Des branching & contradictions + Personality Archetype
  const mdes = evaluateFinal15({
    A00: "Rohan",
    A01: "M.Des",
    A01b: "Interaction Design",
    A02: "2 hours",
    A03: "3 hours",
    A09: "Clear views and concise annotations",
    M02: "Writing long explanations",
    M01: "Stakeholders / systems",
  });
  assert.equal(mdes.track, "M.Des");
  assert.equal(mdes.skills.communication.confidence, "contradictory");
  assert.ok(mdes.personality.title.length > 0);
  assert.ok(mdes.personality.tagline.includes("Rohan"));

  // 4. Late joiner check
  const late = evaluateFinal15(
    { A01: "B.Des", A01b: "Communication Design", A02: "2 hours", A03: "2 hours" },
    { todayDate: "2026-12-12", campaignStartDate: "2026-12-05", campaignEndDate: "2026-12-19" }
  );
  assert.equal(late.daysAvailable, 8);
  assert.equal(late.schedule.filter((d) => d.is_past_or_compressed).length, 7);

  // 5. Fallback report integrity
  const report = buildFallbackReport(bdes);
  assert.equal(report.immediate_steps.length, 2);
  assert.equal(report.plan_highlights.length, 5);
  assert.ok(report.headline.includes("Meera"));
  assert.ok(report.personality.personal_note.includes("Meera"));

  console.log("All Final 15 engine tests passed!");
}

runTests();
