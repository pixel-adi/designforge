import assert from "node:assert/strict";
import { buildFallbackReport, evaluateFinal15 } from "../engine";

function runTests() {
  // 1. Missing evidence stays null (never penalized)
  const minimal = evaluateFinal15({ A01: "B.Des", A02: "90 min", A03: "2 hours" });
  assert.equal(minimal.track, "B.Des");
  assert.equal(minimal.skills.reasoning.score, null);
  assert.equal(minimal.skills.reasoning.confidence, "unmeasured");

  // 2. Formula accuracy & B.Des priority selection
  const bdes = evaluateFinal15({
    A01: "B.Des",
    A02: "90 min",
    A03: "3 hours",
    A05: "Rarely",
    A06: "I miss one or more constraints",
    A07: "One idea with minor variations",
    A08: "Perspective or proportion",
    A09: "Clear views and concise annotations",
    A10: "60–79%",
    A13: "Record mistakes and retry",
    A17: "Interruptions and noise",
    A18: "20 min",
    A23: "Gentler / more breaks",
  });

  assert.equal(bdes.priorities.length, 2);
  assert.ok(bdes.skills.execution.score !== null && bdes.skills.execution.score < 50);
  assert.ok(bdes.skills.communication.score !== null && bdes.skills.communication.score > 60);
  assert.equal(bdes.personal.weekdayMinutes, 70); // 90 * 0.8 = 72 -> 70
  assert.equal(bdes.personal.backupMinutes, 20);
  assert.equal(bdes.schedule.length, 15);
  assert.equal(bdes.schedule.filter((d) => d.is_checkpoint).length, 3); // Days 5, 10, 13

  // 3. M.Des branching & contradictions
  const mdes = evaluateFinal15({
    A01: "M.Des",
    A02: "2 hours",
    A03: "3 hours",
    A09: "Clear views and concise annotations", // +2 communication
    M02: "Writing long explanations", // -2 communication -> contradictory
    M01: "Stakeholders / systems",
  });
  assert.equal(mdes.track, "M.Des");
  assert.equal(mdes.skills.communication.confidence, "contradictory");

  // 4. Late joiner check
  const late = evaluateFinal15(
    { A01: "B.Des", A02: "2 hours", A03: "2 hours" },
    { todayDate: "2026-12-12", campaignStartDate: "2026-12-05", campaignEndDate: "2026-12-19" }
  );
  assert.equal(late.daysAvailable, 8);
  assert.equal(late.schedule.filter((d) => d.is_past_or_compressed).length, 7);

  // 5. Fallback report integrity
  const report = buildFallbackReport(bdes);
  assert.equal(report.immediate_steps.length, 2);
  assert.equal(report.plan_highlights.length, 5);

  console.log("All Final 15 engine tests passed!");
}

runTests();
