import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";
import * as XLSX from "xlsx";
import { DeterministicAnalysis, Final15Report, PlannedDay, SkillStanding } from "./engine";
import { SkillKey } from "./spec";

const SKILL_ORDER: SkillKey[] = [
  "decode",
  "ideation",
  "visual",
  "communication",
  "reasoning",
  "awareness",
  "execution",
  "review",
];

function formatDateLabel(d: Date): string {
  return d.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
}

/**
 * Stamps a subtle diagonal watermark and privacy/redistribution disclaimer footer on every PDF page.
 */
function applyPdfWatermarkAndFooter(doc: jsPDF, studentName: string) {
  const totalPages = doc.getNumberOfPages();
  const safeName = (studentName || "Candidate").trim();
  const watermarkText = `DESIGNFORGE · PERSONAL COPY (${safeName.toUpperCase()}) · DO NOT REDISTRIBUTE`;
  const footerLine1 = `Confidential & personalised for ${safeName}. Strictly for personal exam preparation; redistribution, resale, or public sharing is prohibited.`;
  const footerLine2 = `© Designforge · Independent preparation platform (not affiliated with NID).`;

  doc.setProperties({
    title: `Designforge Final 15 — ${safeName}`,
    subject: "Confidential Personalised 15-Day NID Preparation Plan",
    author: "Designforge",
    creator: "Designforge Final 15",
  });

  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p);
    const pw = doc.internal.pageSize.getWidth();
    const ph = doc.internal.pageSize.getHeight();

    // Diagonal translucent watermark
    doc.saveGraphicsState();
    const gState = (doc as any).GState ? new (doc as any).GState({ opacity: 0.08 }) : null;
    if (gState) doc.setGState(gState);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(18);
    doc.setTextColor(120, 120, 120);
    doc.text(watermarkText, pw / 2, ph / 2 + 12, { angle: 34, align: "center" });
    doc.restoreGraphicsState();

    // Bottom privacy & redistribution footer
    doc.setDrawColor(225, 227, 232);
    doc.line(12, ph - 14, pw - 12, ph - 14);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(6.8);
    doc.setTextColor(115, 115, 115);
    doc.text(footerLine1, 12, ph - 9.5);
    doc.text(footerLine2, 12, ph - 5.8);
    doc.setFont("helvetica", "bold");
    doc.text(`Page ${p} of ${totalPages}`, pw - 12, ph - 7.5, { align: "right" });
  }
}

export function exportFinal15ReportPdf(params: {
  studentName: string;
  analysis: DeterministicAnalysis;
  report: Final15Report;
  generatedAt?: string;
}) {
  const { studentName, analysis, report, generatedAt } = params;
  const doc = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
  const pageWidth = doc.internal.pageSize.getWidth();
  const dateLabel = generatedAt ? formatDateLabel(new Date(generatedAt)) : formatDateLabel(new Date());

  // Header Banner
  doc.setFillColor(38, 38, 38);
  doc.rect(0, 0, pageWidth, 34, "F");
  doc.setFillColor(239, 68, 68);
  doc.rect(0, 34, pageWidth, 1.5, "F");

  doc.setTextColor(255, 255, 255);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(16);
  doc.text("DESIGNFORGE FINAL 15", 14, 14);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(9.5);
  doc.setTextColor(220, 220, 220);
  doc.text(`${analysis.track} · ${analysis.stream}  ·  Prepared for ${studentName || analysis.personal.displayName}  ·  ${dateLabel} (${analysis.scoringVersion})`, 14, 21);
  doc.text(report.headline, 14, 28);

  // Designer Personality Archetype Banner
  let y = 40;
  if (report.personality) {
    doc.setFillColor(255, 247, 237);
    doc.setDrawColor(253, 186, 116);
    doc.roundedRect(14, y, pageWidth - 28, 17, 2, 2, "FD");
    doc.setFont("helvetica", "bold");
    doc.setFontSize(9.5);
    doc.setTextColor(154, 52, 18);
    doc.text(`Design Personality: ${report.personality.archetype_title}`, 18, y + 6);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8);
    doc.setTextColor(68, 64, 60);
    const pNote = doc.splitTextToSize(`${report.personality.personal_note} Edge: ${report.personality.motivating_edge}`, pageWidth - 36);
    doc.text(pNote.slice(0, 2), 18, y + 11.5);
    y += 22;
  }

  // KPI Tiles Row
  const tileW = (pageWidth - 28 - 9) / 4;
  const kpis = [
    { label: "READINESS", value: analysis.readinessBand, color: [239, 68, 68] as [number, number, number] },
    { label: "SKILL INDEX", value: analysis.overallIndex !== null ? `${analysis.overallIndex} / 90` : "Baseline", color: [38, 38, 38] as [number, number, number] },
    { label: "DAILY BUDGET", value: `${analysis.personal.weekdayMinutes}m / ${analysis.personal.weekendMinutes}m`, color: [16, 185, 129] as [number, number, number] },
    { label: "BACKUP BLOCK", value: `${analysis.personal.backupMinutes} min`, color: [245, 158, 11] as [number, number, number] },
  ];

  kpis.forEach((k, idx) => {
    const x = 14 + idx * (tileW + 3);
    doc.setFillColor(248, 249, 250);
    doc.setDrawColor(230, 232, 236);
    doc.roundedRect(x, y, tileW, 18, 2, 2, "FD");
    doc.setFontSize(7);
    doc.setFont("helvetica", "bold");
    doc.setTextColor(120, 120, 120);
    doc.text(k.label, x + 3, y + 6);
    doc.setFontSize(9.5);
    doc.setTextColor(k.color[0], k.color[1], k.color[2]);
    doc.text(String(k.value), x + 3, y + 13.5, { maxWidth: tileW - 6 });
  });

  // Visual 8-Skill Bar Chart
  y += 25;
  doc.setFont("helvetica", "bold");
  doc.setFontSize(11);
  doc.setTextColor(38, 38, 38);
  doc.text("1. Skill Standing Snapshot", 14, y);
  y += 5;

  SKILL_ORDER.forEach((key) => {
    const st: SkillStanding = analysis.skills[key];
    const barX = 68;
    const barW = 92;
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8.5);
    doc.setTextColor(50, 50, 50);
    doc.text(st.name, 14, y + 4);

    doc.setFillColor(240, 242, 245);
    doc.roundedRect(barX, y + 0.8, barW, 4.2, 1.5, 1.5, "F");

    if (st.score !== null) {
      const fillW = Math.max(4, (st.score / 90) * barW);
      if (st.score >= 62) doc.setFillColor(16, 185, 129);
      else if (st.score >= 48) doc.setFillColor(59, 130, 246);
      else doc.setFillColor(239, 68, 68);
      doc.roundedRect(barX, y + 0.8, fillW, 4.2, 1.5, 1.5, "F");
    }

    doc.setFont("helvetica", "bold");
    doc.setFontSize(8);
    doc.setTextColor(80, 80, 80);
    const label = st.score !== null ? `${st.score}/90 · ${st.confidence.replace("_", " ")}` : "Unmeasured";
    doc.text(label, barX + barW + 4, y + 4);
    y += 7;
  });

  // Where You Stand Summary
  y += 3;
  doc.setFillColor(248, 250, 252);
  doc.roundedRect(14, y, pageWidth - 28, 16, 2, 2, "F");
  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.5);
  doc.setTextColor(60, 60, 60);
  const summaryLines = doc.splitTextToSize(report.where_you_stand.summary, pageWidth - 36);
  doc.text(summaryLines.slice(0, 3), 18, y + 5.5);
  y += 22;

  // What's Working & What's Not Working Table
  autoTable(doc, {
    startY: y,
    head: [["What's Working (Maintain)", "Why It Works", "Maintenance Action"]],
    body: report.whats_working.map((w) => [w.skill, w.why_it_works, w.keep_doing]),
    styles: { fontSize: 8, cellPadding: 2.5 },
    headStyles: { fillColor: [16, 185, 129], textColor: 255, fontStyle: "bold" },
    margin: { left: 14, right: 14 },
  });

  const afterWorkingY = (doc as any).lastAutoTable?.finalY + 6 || y + 32;

  autoTable(doc, {
    startY: afterWorkingY,
    head: [["Priority Gap", "Root", "Bottleneck & Exam Impact", "Corrective Strategy"]],
    body: report.whats_not_working.map((g) => [
      g.skill,
      g.root_type,
      `${g.bottleneck} (${g.exam_impact})`,
      g.fix_strategy,
    ]),
    styles: { fontSize: 8, cellPadding: 2.5 },
    headStyles: { fillColor: [239, 68, 68], textColor: 255, fontStyle: "bold" },
    margin: { left: 14, right: 14 },
  });

  // Page 2: Immediate Exercises + Confidence Checklist
  doc.addPage();
  doc.setFont("helvetica", "bold");
  doc.setFontSize(12);
  doc.setTextColor(38, 38, 38);
  doc.text("Immediate Steps to Improve", 14, 16);

  autoTable(doc, {
    startY: 20,
    head: [["Exercise", "Time & Reps", "Key Steps", "Success Criterion"]],
    body: report.immediate_steps.map((ex) => [
      ex.exercise_name,
      `${ex.time_required}\n${ex.repetitions}`,
      ex.steps.map((s, i) => `${i + 1}. ${s}`).join("\n"),
      `${ex.completion_criterion}\nReview: ${ex.review_cue}`,
    ]),
    styles: { fontSize: 8, cellPadding: 2.5 },
    headStyles: { fillColor: [38, 38, 38], textColor: 255, fontStyle: "bold" },
    margin: { left: 14, right: 14 },
  });

  const afterExY = (doc as any).lastAutoTable?.finalY + 8 || 95;
  doc.setFont("helvetica", "bold");
  doc.setFontSize(11);
  doc.text("5-Phase 15-Day Overview", 14, afterExY);

  autoTable(doc, {
    startY: afterExY + 4,
    head: [["Phase", "Primary Focus", "Target Outcome"]],
    body: report.plan_highlights.map((ph) => [ph.phase, ph.focus, ph.target]),
    styles: { fontSize: 8, cellPadding: 2.5 },
    headStyles: { fillColor: [59, 130, 246], textColor: 255, fontStyle: "bold" },
    margin: { left: 14, right: 14 },
  });

  const afterPhaseY = (doc as any).lastAutoTable?.finalY + 8 || 160;
  doc.setFont("helvetica", "bold");
  doc.setFontSize(11);
  doc.text("Confidence & Exam-Hall Playbook", 14, afterPhaseY);

  autoTable(doc, {
    startY: afterPhaseY + 4,
    head: [["Situation", "Action Rule"]],
    body: [
      ["Stuck on a difficult question", report.confidence_readiness.difficult_question_rule],
      ["Time pressure mid-paper", report.confidence_readiness.time_pressure_rule],
      ["Disruption / recovery", report.confidence_readiness.recovery_cue],
      ["Exam-day essentials", report.confidence_readiness.exam_day_checklist.join(" · ")],
    ],
    styles: { fontSize: 8, cellPadding: 2.5 },
    headStyles: { fillColor: [245, 158, 11], textColor: 255, fontStyle: "bold" },
    margin: { left: 14, right: 14, bottom: 20 },
  });

  applyPdfWatermarkAndFooter(doc, studentName || analysis.personal.displayName);
  doc.save(`Designforge-Final15-Readiness-${analysis.track}.pdf`);
}

export function exportFinal15TrackerPdf(params: {
  studentName: string;
  track: string;
  days: PlannedDay[];
  completedMap?: Record<number, string[]>;
}) {
  const { studentName, track, days, completedMap = {} } = params;
  const doc = new jsPDF({ orientation: "landscape", unit: "mm", format: "a4" });
  const pageWidth = doc.internal.pageSize.getWidth();

  doc.setFillColor(38, 38, 38);
  doc.rect(0, 0, pageWidth, 22, "F");
  doc.setTextColor(255, 255, 255);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(14);
  doc.text(`DESIGNFORGE FINAL 15 — 15-DAY TRACKER (${track})`, 14, 11);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(9);
  doc.text(`${studentName || "Candidate"}  ·  Generated ${formatDateLabel(new Date())}`, 14, 17);

  autoTable(doc, {
    startY: 26,
    head: [["Day", "Date", "Phase", "Daily Tasks & Checkboxes", "Mins", "Backup Block"]],
    body: days.map((d) => {
      const doneIds = completedMap[d.day_number] || [];
      const taskLines = d.tasks
        .map((t) => `${doneIds.includes(t.id) ? "[x]" : "[ ]"} ${t.title} (${t.duration_minutes}m)`)
        .join("\n");
      return [
        `Day ${d.day_number}${d.is_checkpoint ? " ★" : ""}`,
        d.plan_date,
        d.phase,
        taskLines,
        `${d.planned_minutes}m`,
        `${d.backup_task.title} (${d.backup_task.duration_minutes}m)`,
      ];
    }),
    styles: { fontSize: 7.5, cellPadding: 2.2, valign: "top" },
    headStyles: { fillColor: [239, 68, 68], textColor: 255, fontStyle: "bold" },
    columnStyles: {
      0: { cellWidth: 20, fontStyle: "bold" },
      1: { cellWidth: 24 },
      2: { cellWidth: 42 },
      4: { cellWidth: 16 },
      5: { cellWidth: 52 },
    },
    margin: { left: 10, right: 10, bottom: 20 },
  });

  applyPdfWatermarkAndFooter(doc, studentName);
  doc.save(`Designforge-Final15-Tracker-${track}.pdf`);
}

export function exportFinal15TrackerXlsx(params: {
  studentName: string;
  analysis: DeterministicAnalysis;
  days: Array<
    PlannedDay & {
      completed_task_ids?: string[];
      actual_minutes?: number;
      is_completed?: boolean;
      reflection?: string;
    }
  >;
}) {
  const { studentName, analysis, days } = params;
  const wb = XLSX.utils.book_new();

  const planRows = days.map((d) => {
    const doneCount = d.completed_task_ids?.length || 0;
    return {
      Day: `Day ${d.day_number}`,
      Date: d.plan_date,
      Phase: d.phase,
      Checkpoint: d.is_checkpoint ? "Yes (Check-in)" : "No",
      Tasks: d.tasks.map((t, i) => `${i + 1}. ${t.title} (${t.duration_minutes}m)`).join(" | "),
      "Planned Minutes": d.planned_minutes,
      "Actual Minutes": d.actual_minutes ?? 0,
      "Tasks Done": `${doneCount} / ${d.tasks.length}`,
      "Day Status": d.is_completed ? "Completed" : "Pending",
      "Backup Task": `${d.backup_task.title} (${d.backup_task.duration_minutes}m)`,
      "Mistake / Reflection": d.reflection || "",
    };
  });

  const wsPlan = XLSX.utils.json_to_sheet(planRows);
  XLSX.utils.book_append_sheet(wb, wsPlan, "15-Day Plan");

  const summaryRows = [
    { Field: "Candidate", Value: studentName || "Candidate" },
    { Field: "Exam Track", Value: analysis.track },
    { Field: "Readiness Band", Value: analysis.readinessBand },
    { Field: "Scoring Version", Value: analysis.scoringVersion },
    { Field: "Priority 1", Value: analysis.priorities[0]?.skillName || "-" },
    { Field: "Priority 2", Value: analysis.priorities[1]?.skillName || "-" },
    { Field: "Weekday Budget (min)", Value: analysis.personal.weekdayMinutes },
    { Field: "Weekend Budget (min)", Value: analysis.personal.weekendMinutes },
    { Field: "Backup Block (min)", Value: analysis.personal.backupMinutes },
    { Field: "If-Then Obstacle Plan", Value: analysis.personal.ifThenPlan },
    { Field: "Privacy & Redistribution", Value: "Confidential & personalised for personal use only. Redistribution or resale is prohibited." },
  ];

  const wsSummary = XLSX.utils.json_to_sheet(summaryRows);
  XLSX.utils.book_append_sheet(wb, wsSummary, "Readiness Summary");

  XLSX.writeFile(wb, `Designforge-Final15-Tracker-${analysis.track}.xlsx`);
}
