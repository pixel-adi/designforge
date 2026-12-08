import assert from "node:assert/strict";
import { buildFallbackReport, evaluateFinal15 } from "../engine";
import { FINAL15_QUESTIONS } from "../spec";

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

  // Verify step 2 primary task titles are distinct across all 15 days and durations sum cleanly
  const primaryTitles = bdes.schedule.map((d) => d.tasks.find((t) => t.kind === "primary")?.title || d.tasks[0]?.title);
  assert.equal(new Set(primaryTitles).size, 15);
  const firstDayPrimary = bdes.schedule[0].tasks.find((t) => t.kind === "primary")!;
  assert.equal(firstDayPrimary.question_bank_filter?.stream, "Product Design");
  assert.equal(bdes.schedule[0].tasks[0].step_label, "Step 1 · Warm-Up");
  assert.equal(firstDayPrimary.step_label, "Step 2 · Main Studio Brief");
  assert.ok(Boolean(firstDayPrimary.why_this_matters));
  assert.ok(Boolean(bdes.schedule[0].reflection_prompt));
  for (const day of bdes.schedule) {
    const sum = day.tasks.reduce((acc, t) => acc + t.duration_minutes, 0);
    assert.equal(sum, day.planned_minutes);
    for (const t of day.tasks) {
      assert.ok(!/^\d+[-\s]*min/i.test(t.title), `Task title should not hardcode a mismatched minute prefix: ${t.title}`);
    }
  }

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

  // 6. Focus Batch 5-axis Part B rubric corroboration
  const enriched = evaluateFinal15(
    { A00: "Meera", A01: "B.Des", A01b: "Product Design", A02: "90 min", A03: "3 hours" },
    {
      mockEvidence: {
        totalMockAttempts: 4,
        avgPartAPercent: 80,
        avgPartBPercent: 60,
        partBCount: 3,
        rubricAverages: {
          problemUnderstanding: 45,
          conceptOriginality: 82,
          visualClarity: 50,
          feasibilityDetailing: 40,
          timeCompleteness: 48,
        },
      },
    }
  );
  assert.ok(enriched.skills.decode.mockCorroboration?.includes("45%"));
  assert.ok(enriched.skills.ideation.mockCorroboration?.includes("82%"));
  assert.ok(enriched.skills.visual.mockCorroboration?.includes("50%"));
  assert.ok(enriched.skills.communication.mockCorroboration?.includes("40%"));
  assert.ok(enriched.skills.execution.mockCorroboration?.includes("48%"));

  // 7. Verify all 22 official NID streams & multi-select diagnostic evaluation
  const streamQ = FINAL15_QUESTIONS.find((q) => q.id === "A01b")!;
  assert.equal(streamQ.kind, "multi");
  assert.equal(streamQ.options.length, 22);
  assert.ok(streamQ.options.includes("New Media Design"));
  assert.ok(streamQ.options.includes("Strategic Design Management (SDM)"));

  const multi = evaluateFinal15({
    A00: "Kabir",
    A01: "M.Des",
    A01b: "New Media Design || Strategic Design Management (SDM)",
    A08: "Perspective or proportion || Mechanism is unclear",
    A16: "School or coursework || Job or commute",
    A02: "90 min",
    A03: "2 hours",
  });
  assert.equal(multi.personal.circumstance, "School or coursework, Job or commute");
  assert.ok(multi.skills.visual.negativeReasons.length >= 2);

  console.log("All Final 15 engine tests passed!");
}

runTests();
