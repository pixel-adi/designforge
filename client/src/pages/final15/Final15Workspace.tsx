import { useEffect, useMemo, useState } from "react";
import { Link, useLocation } from "wouter";
import { supabase } from "@/lib/supabaseClient";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useToast } from "@/hooks/use-toast";
import {
  buildFallbackReport,
  DeterministicAnalysis,
  evaluateFinal15,
  Final15Report,
  MockEvidenceSummary,
  PlannedDay,
} from "@/final15/engine";
import { FINAL15_QUESTIONS, FINAL15_SKILLS, SkillKey } from "@/final15/spec";
import {
  exportFinal15ReportPdf,
  exportFinal15TrackerPdf,
  exportFinal15TrackerXlsx,
} from "@/final15/exports";
import {
  PolarAngleAxis,
  PolarGrid,
  PolarRadiusAxis,
  Radar,
  RadarChart,
  ResponsiveContainer,
} from "recharts";
import logoImg from "@assets/DF_BLACK_RED_1773094379878.png";
import {
  ArrowLeft,
  ArrowRight,
  BarChart3,
  BookOpen,
  Calendar,
  CheckCircle2,
  Clock,
  Download,
  FileSpreadsheet,
  FileText,
  Flame,
  Loader2,
  ShieldCheck,
  Sparkles,
  Target,
} from "lucide-react";

type WorkspaceTab = "overview" | "analysis" | "activities" | "tracker" | "downloads";

interface TrackerRow extends PlannedDay {
  id?: string;
  actual_minutes: number;
  completed_task_ids: string[];
  is_completed: boolean;
  use_backup_mode: boolean;
  reflection: string;
  checkpoint_answers?: Record<string, string> | null;
}

const STEP_GROUPS = [
  { id: "context", title: "Preparation Context & Time", domains: ["Track", "Time", "Preparation"] },
  { id: "skills", title: "Core Design Skills", domains: ["Skill"] },
  { id: "execution", title: "Execution, Learning & Evidence", domains: ["Execution", "Learning", "Evidence"] },
  { id: "branch", title: "Track-Specific Questions", domains: ["Branch"] },
  { id: "personal", title: "Confidence & Circumstances", domains: ["Confidence", "Personal", "Goals", "Preferences", "Safety"] },
];

export default function Final15Workspace() {
  const [, setLocation] = useLocation();
  const { toast } = useToast();

  const [loading, setLoading] = useState(true);
  const [userId, setUserId] = useState<string | null>(null);
  const [studentName, setStudentName] = useState("Candidate");
  const [campaign, setCampaign] = useState<any>(null);
  const [mockEvidence, setMockEvidence] = useState<MockEvidenceSummary | null>(null);

  // Submission / Dashboard state
  const [attempt, setAttempt] = useState<any>(null);
  const [analysis, setAnalysis] = useState<DeterministicAnalysis | null>(null);
  const [report, setReport] = useState<Final15Report | null>(null);
  const [trackerDays, setTrackerDays] = useState<TrackerRow[]>([]);
  const [activeTab, setActiveTab] = useState<WorkspaceTab>("overview");
  const [selectedDayNum, setSelectedDayNum] = useState<number>(1);

  // Questionnaire / Draft state
  const [hasDraftToResume, setHasDraftToResume] = useState(false);
  const [showQuestionnaire, setShowQuestionnaire] = useState(false);
  const [stepIdx, setStepIdx] = useState(0);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [reviewMode, setReviewMode] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [processingStage, setProcessingStage] = useState<string>("");

  useEffect(() => {
    let active = true;
    const init = async () => {
      setLoading(true);
      try {
        const {
          data: { session },
        } = await supabase.auth.getSession();
        if (!session?.user) {
          setLocation("/portal/login?next=/student/final15");
          return;
        }
        const uid = session.user.id;
        if (!active) return;
        setUserId(uid);

        // Fetch student display name & optional mock evidence (read-only)
        const { data: cand } = await supabase
          .from("exam_candidates")
          .select("id, name")
          .eq("auth_user_id", uid)
          .maybeSingle();

        if (cand?.name) setStudentName(cand.name.split(" ")[0]);
        else if (session.user.user_metadata?.full_name) {
          setStudentName(String(session.user.user_metadata.full_name).split(" ")[0]);
        }

        if (cand?.id) {
          const { data: mockAttempts } = await supabase
            .from("exam_attempts")
            .select("part_a_score, total_score, status")
            .eq("candidate_id", cand.id)
            .eq("status", "completed")
            .limit(10);

          if (mockAttempts && mockAttempts.length > 0) {
            const validScores = mockAttempts
              .map((m: any) => Number(m.part_a_score))
              .filter((n: number) => !isNaN(n) && n > 0);
            setMockEvidence({
              totalMockAttempts: mockAttempts.length,
              avgPartAPercent:
                validScores.length > 0
                  ? Math.min(100, Math.round(validScores.reduce((a: number, b: number) => a + b, 0) / validScores.length))
                  : null,
              avgPartBPercent: null,
              partBCount: 0,
            });
          }
        }

        // Load active campaign
        const { data: camp } = await supabase
          .from("final15_campaigns")
          .select("*")
          .eq("is_active", true)
          .order("created_at", { ascending: false })
          .limit(1)
          .maybeSingle();

        if (!camp || !active) {
          setLoading(false);
          return;
        }
        setCampaign(camp);

        // Check if student already submitted for this campaign
        const { data: existingAttempt } = await supabase
          .from("final15_attempts")
          .select("*")
          .eq("user_id", uid)
          .eq("campaign_id", camp.id)
          .maybeSingle();

        if (existingAttempt && active) {
          setAttempt(existingAttempt);
          const rebuilt = evaluateFinal15(existingAttempt.answers || {}, {
            mockEvidence: existingAttempt.mock_evidence,
            campaignStartDate: camp.start_date,
            campaignEndDate: camp.end_date,
          });
          setAnalysis(rebuilt);
          setReport(existingAttempt.ai_report as Final15Report);

          const { data: days } = await supabase
            .from("final15_tracker_days")
            .select("*")
            .eq("user_id", uid)
            .eq("campaign_id", camp.id)
            .order("day_number", { ascending: true });

          if (days && days.length > 0) {
            setTrackerDays(days as TrackerRow[]);
            const firstIncomplete = days.find((d: any) => !d.is_completed);
            if (firstIncomplete) setSelectedDayNum(firstIncomplete.day_number);
          }
          setLoading(false);
          return;
        }

        // Check for autosaved draft
        const { data: draft } = await supabase
          .from("final15_drafts")
          .select("*")
          .eq("user_id", uid)
          .eq("campaign_id", camp.id)
          .maybeSingle();

        if (draft && active) {
          setAnswers(draft.answers || {});
          setStepIdx(draft.current_step || 0);
          setHasDraftToResume(true);
        } else {
          setShowQuestionnaire(true);
          supabase
            .from("final15_events")
            .insert({ campaign_id: camp.id, user_id: uid, event_type: "assessment_start" })
            .then(() => {});
        }
      } catch (err: any) {
        toast({ title: "Could not load Final 15", description: err?.message, variant: "destructive" });
      } finally {
        if (active) setLoading(false);
      }
    };
    init();
    return () => {
      active = false;
    };
  }, [setLocation, toast]);

  // Autosave draft
  const persistDraft = async (nextAnswers: Record<string, string>, nextStep: number) => {
    if (!userId || !campaign?.id || attempt) return;
    await supabase.from("final15_drafts").upsert(
      {
        user_id: userId,
        campaign_id: campaign.id,
        track: nextAnswers["A01"] || null,
        current_step: nextStep,
        answers: nextAnswers,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "user_id,campaign_id" }
    );
  };

  const selectedTrack = answers["A01"] === "M.Des" ? "M.Des" : answers["A01"] === "B.Des" ? "B.Des" : null;

  const currentStepQuestions = useMemo(() => {
    const grp = STEP_GROUPS[stepIdx];
    if (!grp) return [];
    return FINAL15_QUESTIONS.filter((q) => {
      if (!grp.domains.includes(q.domain)) return false;
      if (q.track === "Core") return true;
      return q.track === (selectedTrack || "B.Des");
    });
  }, [stepIdx, selectedTrack]);

  const answeredCount = useMemo(
    () => Object.values(answers).filter((v) => v && v.trim().length > 0).length,
    [answers]
  );

  const handleAnswerChange = (qId: string, val: string) => {
    const next = { ...answers, [qId]: val };
    setAnswers(next);
    persistDraft(next, stepIdx);
  };

  const handleSubmitDiagnostic = async () => {
    if (!userId || !campaign?.id) return;
    if (!answers["A01"]) {
      toast({ title: "Select Exam Track", description: "Please choose B.Des or M.Des (Question A01) before submitting.", variant: "destructive" });
      setReviewMode(false);
      setStepIdx(0);
      return;
    }

    setSubmitting(true);
    setProcessingStage("Scoring 39 diagnostic signals & mock evidence...");
    try {
      const todayIso = new Date().toISOString().slice(0, 10);
      const computed = evaluateFinal15(answers, {
        mockEvidence,
        todayDate: todayIso,
        campaignStartDate: campaign.start_date,
        campaignEndDate: campaign.end_date,
      });

      setProcessingStage("Processing your responses with OpenAI to build your visual plan...");
      let finalReport: Final15Report | null = null;
      let aiStatus: "openai" | "fallback" = "openai";

      try {
        const { data: aiRes, error: aiErr } = await supabase.functions.invoke("final15-analyze", {
          body: { findings: computed },
        });
        if (aiErr || !aiRes?.report) {
          throw new Error(aiErr?.message || aiRes?.error || "OpenAI fallback triggered");
        }
        finalReport = aiRes.report as Final15Report;
        aiStatus = "openai";
      } catch {
        finalReport = buildFallbackReport(computed);
        aiStatus = "fallback";
      }

      setProcessingStage("Saving your 15-day tracker & unlocking downloads...");
      const idempotencyKey = `${userId}-${campaign.id}-${Date.now()}`;
      const { error: rpcErr } = await supabase.rpc("submit_final15_attempt", {
        p_campaign_id: campaign.id,
        p_idempotency_key: idempotencyKey,
        p_track: computed.track,
        p_answers: answers,
        p_mock_evidence: mockEvidence,
        p_skill_scores: computed.skills,
        p_evidence_summary: { readinessBand: computed.readinessBand, overallIndex: computed.overallIndex },
        p_priorities: computed.priorities,
        p_personal_adjustments: computed.personal,
        p_ai_report: finalReport,
        p_ai_status: aiStatus,
        p_scoring_version: computed.scoringVersion,
        p_tracker_days: computed.schedule,
      });

      if (rpcErr) throw rpcErr;

      // Reload persisted attempt & tracker
      const { data: savedAttempt } = await supabase
        .from("final15_attempts")
        .select("*")
        .eq("user_id", userId)
        .eq("campaign_id", campaign.id)
        .single();

      const { data: days } = await supabase
        .from("final15_tracker_days")
        .select("*")
        .eq("user_id", userId)
        .eq("campaign_id", campaign.id)
        .order("day_number", { ascending: true });

      setAttempt(savedAttempt);
      setAnalysis(computed);
      setReport(finalReport);
      setTrackerDays((days || []) as TrackerRow[]);
      setShowQuestionnaire(false);
      setHasDraftToResume(false);
      setActiveTab("overview");

      toast({
        title: "Your Final 15 Plan is Ready",
        description:
          aiStatus === "openai"
            ? "Processed with OpenAI and ready for PDF/Excel download."
            : "Generated via deterministic engine and ready for PDF/Excel download.",
      });
    } catch (err: any) {
      toast({ title: "Submission failed", description: err?.message, variant: "destructive" });
    } finally {
      setSubmitting(false);
      setProcessingStage("");
    }
  };

  const updateTrackerDay = async (dayNum: number, patch: Partial<TrackerRow>) => {
    if (!userId || !campaign?.id) return;
    setTrackerDays((prev) => prev.map((d) => (d.day_number === dayNum ? { ...d, ...patch } : d)));
    await supabase
      .from("final15_tracker_days")
      .update({ ...patch, updated_at: new Date().toISOString() })
      .eq("user_id", userId)
      .eq("campaign_id", campaign.id)
      .eq("day_number", dayNum);
  };

  const logDownloadEvent = (eventType: string) => {
    if (!campaign?.id || !userId) return;
    supabase
      .from("final15_events")
      .insert({ campaign_id: campaign.id, user_id: userId, event_type: eventType })
      .then(() => {});
  };

  const radarData = useMemo(() => {
    if (!analysis) return [];
    return (Object.keys(FINAL15_SKILLS) as SkillKey[]).map((key) => ({
      subject: FINAL15_SKILLS[key].name.split(" ")[0],
      score: analysis.skills[key]?.score ?? 0,
      fullMark: 90,
    }));
  }, [analysis]);

  const completedDaysCount = useMemo(
    () => trackerDays.filter((d) => d.is_completed).length,
    [trackerDays]
  );

  if (loading) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center gap-3 bg-[#FAFAFA]">
        <Loader2 className="w-8 h-8 animate-spin text-primary" />
        <p className="text-sm font-medium text-foreground/60">Loading Designforge Final 15...</p>
      </div>
    );
  }

  // Resume Draft Splash
  if (!attempt && hasDraftToResume && !showQuestionnaire) {
    return (
      <div className="min-h-screen bg-[#FAFAFA] flex items-center justify-center p-4">
        <div className="bg-white border border-black/10 rounded-3xl p-8 max-w-md w-full text-center space-y-5 shadow-sm">
          <img src={logoImg} alt="Designforge" className="h-8 mx-auto" />
          <div className="space-y-2">
            <span className="text-xs font-bold uppercase tracking-wider text-primary bg-primary/10 px-3 py-1 rounded-full">
              Draft Saved
            </span>
            <h1 className="text-2xl font-bold">Welcome back, {studentName}</h1>
            <p className="text-sm text-foreground/65">
              You have {answeredCount} saved responses in your Final 15 diagnostic draft. Resume right where you left off.
            </p>
          </div>
          <div className="space-y-2.5">
            <Button onClick={() => setShowQuestionnaire(true)} className="w-full h-11 font-bold bg-primary text-white">
              Resume Assessment <ArrowRight className="w-4 h-4 ml-2" />
            </Button>
            <Button variant="outline" onClick={() => setLocation("/portal/dashboard")} className="w-full h-10">
              Back to Student Portal
            </Button>
          </div>
        </div>
      </div>
    );
  }

  // Processing Overlay
  if (submitting) {
    return (
      <div className="min-h-screen bg-[#FAFAFA] flex items-center justify-center p-4">
        <div className="bg-white border border-black/10 rounded-3xl p-8 max-w-md w-full text-center space-y-4 shadow-sm">
          <Loader2 className="w-10 h-10 animate-spin text-primary mx-auto" />
          <h2 className="text-xl font-bold text-[#262626]">Building Your Final 15 Plan</h2>
          <p className="text-sm text-foreground/70">{processingStage || "Analyzing your responses..."}</p>
        </div>
      </div>
    );
  }

  // Questionnaire View (before single submission)
  if (!attempt && showQuestionnaire) {
    const progressPct = Math.round(((stepIdx + (reviewMode ? 1 : 0)) / STEP_GROUPS.length) * 100);
    return (
      <div className="min-h-screen bg-[#FAFAFA] text-[#262626]">
        <header className="bg-white border-b border-black/10 sticky top-0 z-20">
          <div className="max-w-3xl mx-auto px-4 h-14 flex items-center justify-between">
            <div className="flex items-center gap-3">
              <Button variant="ghost" size="sm" onClick={() => setLocation("/portal/dashboard")} className="px-2">
                <ArrowLeft className="w-4 h-4" />
              </Button>
              <span className="font-bold text-sm">Designforge Final 15 Diagnostic</span>
            </div>
            <span className="text-xs font-semibold text-foreground/60">Draft autosaved · {answeredCount} answered</span>
          </div>
          <div className="h-1 bg-black/5">
            <div className="h-full bg-primary transition-all duration-300" style={{ width: `${Math.max(12, progressPct)}%` }} />
          </div>
        </header>

        <main className="max-w-3xl mx-auto px-4 py-8 space-y-6">
          {!reviewMode ? (
            <>
              <div>
                <p className="text-xs font-bold uppercase tracking-wider text-primary">
                  Step {stepIdx + 1} of {STEP_GROUPS.length}
                </p>
                <h1 className="text-2xl font-bold mt-1">{STEP_GROUPS[stepIdx].title}</h1>
              </div>

              <div className="space-y-4">
                {currentStepQuestions.map((q) => (
                  <div key={q.id} className="bg-white border border-black/10 rounded-2xl p-5 space-y-3 shadow-xs">
                    <div className="flex items-start justify-between gap-2">
                      <p className="text-sm font-bold text-[#262626]">
                        <span className="text-primary mr-1.5">{q.id}.</span>
                        {q.question}
                      </p>
                      {q.optional && (
                        <span className="text-[10px] font-semibold bg-black/5 text-foreground/60 px-2 py-0.5 rounded-full shrink-0">
                          Optional
                        </span>
                      )}
                    </div>
                    {q.helperText && <p className="text-xs text-foreground/55">{q.helperText}</p>}

                    {q.kind === "single" ? (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        {q.options.map((opt) => {
                          const selected = answers[q.id] === opt;
                          return (
                            <button
                              key={opt}
                              type="button"
                              onClick={() => handleAnswerChange(q.id, opt)}
                              className={`text-left px-3.5 py-2.5 rounded-xl border text-xs sm:text-sm font-medium transition-all ${
                                selected
                                  ? "bg-primary/10 border-primary text-primary font-bold"
                                  : "bg-[#FAFAFA] border-black/10 hover:bg-black/5 text-[#262626]"
                              }`}
                            >
                              {opt}
                            </button>
                          );
                        })}
                      </div>
                    ) : (
                      <Textarea
                        value={answers[q.id] || ""}
                        onChange={(e) => handleAnswerChange(q.id, e.target.value)}
                        placeholder="Write a brief 1–2 line note..."
                        className="text-sm bg-[#FAFAFA]"
                        rows={2}
                      />
                    )}
                  </div>
                ))}
              </div>

              <div className="flex items-center justify-between pt-2">
                <Button
                  variant="outline"
                  disabled={stepIdx === 0}
                  onClick={() => setStepIdx((s) => Math.max(0, s - 1))}
                >
                  <ArrowLeft className="w-4 h-4 mr-1.5" /> Previous
                </Button>
                {stepIdx < STEP_GROUPS.length - 1 ? (
                  <Button
                    onClick={() => {
                      if (stepIdx === 0 && !answers["A01"]) {
                        toast({ title: "Select Programme", description: "Please pick B.Des or M.Des (A01) to continue.", variant: "destructive" });
                        return;
                      }
                      const next = stepIdx + 1;
                      setStepIdx(next);
                      persistDraft(answers, next);
                      window.scrollTo({ top: 0, behavior: "smooth" });
                    }}
                    className="bg-primary text-white font-bold"
                  >
                    Next Step <ArrowRight className="w-4 h-4 ml-1.5" />
                  </Button>
                ) : (
                  <Button onClick={() => setReviewMode(true)} className="bg-primary text-white font-bold">
                    Review &amp; Generate Plan <ArrowRight className="w-4 h-4 ml-1.5" />
                  </Button>
                )}
              </div>
            </>
          ) : (
            <div className="bg-white border border-black/10 rounded-3xl p-6 space-y-5">
              <h2 className="text-xl font-bold">Review Before Processing</h2>
              <p className="text-sm text-foreground/65">
                You answered <strong>{answeredCount}</strong> questions for the <strong>{selectedTrack || "B.Des"}</strong> track. Once submitted, OpenAI will process your responses to generate your visual readiness report and 15-day tracker.
              </p>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-xs">
                <div className="p-3 rounded-xl bg-[#FAFAFA] border border-black/5">
                  <span className="text-foreground/50 block">Track</span>
                  <span className="font-bold">{answers["A01"] || "Not selected"}</span>
                </div>
                <div className="p-3 rounded-xl bg-[#FAFAFA] border border-black/5">
                  <span className="text-foreground/50 block">Weekday Time</span>
                  <span className="font-bold">{answers["A02"] || "90 min"}</span>
                </div>
                <div className="p-3 rounded-xl bg-[#FAFAFA] border border-black/5">
                  <span className="text-foreground/50 block">Backup Block</span>
                  <span className="font-bold">{answers["A18"] || "20 min"}</span>
                </div>
              </div>
              <div className="flex flex-wrap gap-3 pt-2">
                <Button variant="outline" onClick={() => setReviewMode(false)}>
                  Edit Answers
                </Button>
                <Button onClick={handleSubmitDiagnostic} className="bg-primary text-white font-bold gap-2">
                  <Sparkles className="w-4 h-4" /> Process with AI &amp; Build My Plan
                </Button>
              </div>
            </div>
          )}
        </main>
      </div>
    );
  }

  // Persistent Visual Dashboard (after submission)
  if (!analysis || !report) return null;

  const activeDay = trackerDays.find((d) => d.day_number === selectedDayNum) || trackerDays[0];

  return (
    <div className="min-h-screen bg-[#FAFAFA] text-[#262626]">
      {/* Header */}
      <header className="bg-white border-b border-black/10 sticky top-0 z-20">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <Button variant="ghost" size="sm" onClick={() => setLocation("/portal/dashboard")} className="px-2">
              <ArrowLeft className="w-4 h-4" />
            </Button>
            <div>
              <h1 className="font-bold text-sm sm:text-base flex items-center gap-2">
                Designforge Final 15
                <span className="text-[10px] font-bold bg-primary/10 text-primary px-2 py-0.5 rounded-full">
                  {analysis.track}
                </span>
              </h1>
              <p className="text-[11px] text-foreground/55 hidden sm:block">{report.headline}</p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <Button
              size="sm"
              variant="outline"
              onClick={() => {
                exportFinal15ReportPdf({ studentName, analysis, report, generatedAt: attempt?.submitted_at });
                logDownloadEvent("download_pdf_report");
              }}
              className="text-xs gap-1.5 hidden sm:inline-flex"
            >
              <Download className="w-3.5 h-3.5" /> Readiness PDF
            </Button>
            <Button
              size="sm"
              onClick={() => setActiveTab("tracker")}
              className="text-xs bg-primary text-white font-semibold"
            >
              Day {selectedDayNum} Tracker
            </Button>
          </div>
        </div>

        {/* Navigation Tabs */}
        <div className="max-w-6xl mx-auto px-4 sm:px-6 flex gap-1 overflow-x-auto pb-0">
          {(
            [
              { id: "overview", label: "Overview", icon: Flame },
              { id: "analysis", label: "Visual Analysis", icon: BarChart3 },
              { id: "activities", label: "Action Drills", icon: Target },
              { id: "tracker", label: "15-Day Tracker", icon: Calendar },
              { id: "downloads", label: "Downloads", icon: Download },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setActiveTab(t.id)}
              className={`flex items-center gap-1.5 px-3.5 py-2.5 text-xs font-bold border-b-2 whitespace-nowrap transition-colors ${
                activeTab === t.id
                  ? "border-primary text-primary"
                  : "border-transparent text-foreground/60 hover:text-foreground"
              }`}
            >
              <t.icon className="w-3.5 h-3.5" /> {t.label}
            </button>
          ))}
        </div>
      </header>

      <main className="max-w-6xl mx-auto px-4 sm:px-6 py-6 space-y-6">
        {/* TAB 1: VISUAL OVERVIEW */}
        {activeTab === "overview" && (
          <div className="space-y-6">
            {/* KPI Row */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="bg-white border border-black/10 rounded-2xl p-4">
                <span className="text-[10px] font-bold uppercase tracking-wider text-foreground/50">Readiness Standing</span>
                <p className="text-base sm:text-lg font-extrabold text-primary mt-1">{analysis.readinessBand}</p>
              </div>
              <div className="bg-white border border-black/10 rounded-2xl p-4">
                <span className="text-[10px] font-bold uppercase tracking-wider text-foreground/50">Tracker Progress</span>
                <p className="text-base sm:text-lg font-extrabold text-[#262626] mt-1">{completedDaysCount} / 15 Days</p>
              </div>
              <div className="bg-white border border-black/10 rounded-2xl p-4">
                <span className="text-[10px] font-bold uppercase tracking-wider text-foreground/50">Daily Time Budget</span>
                <p className="text-base sm:text-lg font-extrabold text-emerald-700 mt-1">
                  {analysis.personal.weekdayMinutes}m / {analysis.personal.weekendMinutes}m
                </p>
              </div>
              <div className="bg-white border border-black/10 rounded-2xl p-4">
                <span className="text-[10px] font-bold uppercase tracking-wider text-foreground/50">Tough-Day Backup</span>
                <p className="text-base sm:text-lg font-extrabold text-amber-600 mt-1">{analysis.personal.backupMinutes} min</p>
              </div>
            </div>

            {/* Radar Chart + Top 2 Priorities */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              <div className="lg:col-span-6 bg-white border border-black/10 rounded-2xl p-5">
                <h2 className="font-bold text-sm mb-2">8-Skill Readiness Map</h2>
                <div className="h-64 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <RadarChart data={radarData}>
                      <PolarGrid stroke="#e5e7eb" />
                      <PolarAngleAxis dataKey="subject" tick={{ fontSize: 11, fill: "#525252" }} />
                      <PolarRadiusAxis domain={[0, 90]} tick={false} axisLine={false} />
                      <Radar dataKey="score" stroke="#ef4444" fill="#ef4444" fillOpacity={0.22} strokeWidth={2} />
                    </RadarChart>
                  </ResponsiveContainer>
                </div>
              </div>

              <div className="lg:col-span-6 space-y-4">
                <div className="bg-white border border-black/10 rounded-2xl p-5 space-y-3">
                  <h2 className="font-bold text-sm">Top 2 Priorities</h2>
                  {analysis.priorities.map((p) => (
                    <div key={p.skill} className="p-3.5 rounded-xl bg-rose-50/70 border border-rose-200/70 flex items-start justify-between gap-3">
                      <div>
                        <span className="text-[10px] font-bold uppercase tracking-wider text-rose-700">Priority {p.rank}</span>
                        <p className="font-bold text-sm text-[#262626]">{p.skillName}</p>
                        <p className="text-xs text-foreground/70 mt-0.5">{p.reason}</p>
                      </div>
                      <span className="text-xs font-extrabold bg-white border border-rose-200 text-rose-700 px-2.5 py-1 rounded-full shrink-0">
                        {p.score ?? "—"} / 90
                      </span>
                    </div>
                  ))}
                </div>

                {/* 5-Phase Strip */}
                <div className="bg-white border border-black/10 rounded-2xl p-5 space-y-2.5">
                  <h2 className="font-bold text-sm">15-Day Phase Roadmap</h2>
                  <div className="grid grid-cols-5 gap-1.5">
                    {report.plan_highlights.map((ph, idx) => (
                      <div key={idx} className="rounded-xl p-2 bg-[#F8F9FA] border border-black/5 text-center">
                        <p className="text-[10px] font-extrabold text-primary">{ph.phase}</p>
                        <p className="text-[10px] font-semibold text-[#262626] mt-0.5 line-clamp-2">{ph.focus}</p>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* TAB 2: VISUAL ANALYSIS */}
        {activeTab === "analysis" && (
          <div className="space-y-6">
            <div className="bg-white border border-black/10 rounded-2xl p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="font-bold text-base">Skill-by-Skill Standing</h2>
                <span className="text-xs text-foreground/55">Missing evidence stays Unmeasured (never penalized)</span>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {(Object.keys(FINAL15_SKILLS) as SkillKey[]).map((key) => {
                  const st = analysis.skills[key];
                  const barColor =
                    st.score === null
                      ? "bg-slate-300"
                      : st.score >= 62
                      ? "bg-emerald-500"
                      : st.score >= 48
                      ? "bg-blue-500"
                      : "bg-rose-500";
                  return (
                    <div key={key} className="p-3.5 rounded-xl bg-[#FAFAFA] border border-black/5 space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold">{st.name}</span>
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-white border border-black/10">
                          {st.score !== null ? `${st.score}/90` : "Unmeasured"} · {st.confidence.replace("_", " ")}
                        </span>
                      </div>
                      <div className="h-2 rounded-full bg-black/5 overflow-hidden">
                        <div className={`h-full rounded-full ${barColor}`} style={{ width: `${st.score !== null ? (st.score / 90) * 100 : 8}%` }} />
                      </div>
                      {st.mockCorroboration && (
                        <p className="text-[10px] font-semibold text-primary">{st.mockCorroboration}</p>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Strengths vs Gaps */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <div className="bg-emerald-50/60 border border-emerald-200 rounded-2xl p-5 space-y-3">
                <h3 className="font-bold text-sm text-emerald-900 flex items-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600" /> What&apos;s Working
                </h3>
                {report.whats_working.map((w, idx) => (
                  <div key={idx} className="bg-white rounded-xl p-3.5 border border-emerald-200/70 space-y-1">
                    <p className="text-xs font-bold text-emerald-800">{w.skill}</p>
                    <p className="text-xs text-[#262626]">{w.why_it_works}</p>
                    <p className="text-[11px] font-semibold text-emerald-700">Maintain: {w.keep_doing}</p>
                  </div>
                ))}
              </div>

              <div className="bg-amber-50/60 border border-amber-200 rounded-2xl p-5 space-y-3">
                <h3 className="font-bold text-sm text-amber-950 flex items-center gap-1.5">
                  <Target className="w-4 h-4 text-amber-600" /> What&apos;s Not Working
                </h3>
                {report.whats_not_working.map((g, idx) => (
                  <div key={idx} className="bg-white rounded-xl p-3.5 border border-amber-200/70 space-y-1">
                    <div className="flex items-center justify-between">
                      <p className="text-xs font-bold text-amber-900">{g.skill}</p>
                      <span className="text-[10px] font-bold bg-amber-100 text-amber-800 px-2 py-0.5 rounded-full">{g.root_type}</span>
                    </div>
                    <p className="text-xs text-[#262626]">{g.bottleneck}</p>
                    <p className="text-[11px] font-semibold text-primary">Fix: {g.fix_strategy}</p>
                  </div>
                ))}
              </div>
            </div>

            {/* Exam Confidence Playbook */}
            <div className="bg-white border border-black/10 rounded-2xl p-5 space-y-3">
              <h3 className="font-bold text-sm flex items-center gap-1.5">
                <ShieldCheck className="w-4 h-4 text-primary" /> Confidence &amp; Exam-Hall Playbook
              </h3>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
                <div className="p-3 rounded-xl bg-[#FAFAFA] border border-black/5">
                  <span className="font-bold block mb-1">Difficult Question Rule</span>
                  {report.confidence_readiness.difficult_question_rule}
                </div>
                <div className="p-3 rounded-xl bg-[#FAFAFA] border border-black/5">
                  <span className="font-bold block mb-1">Time Pressure Rule</span>
                  {report.confidence_readiness.time_pressure_rule}
                </div>
                <div className="p-3 rounded-xl bg-[#FAFAFA] border border-black/5">
                  <span className="font-bold block mb-1">Disruption Recovery</span>
                  {report.confidence_readiness.recovery_cue}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* TAB 3: ACTION DRILLS */}
        {activeTab === "activities" && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            {report.immediate_steps.map((ex, idx) => (
              <div key={idx} className="bg-white border border-black/10 rounded-2xl p-5 space-y-3 shadow-xs">
                <div className="flex items-start justify-between gap-2">
                  <h3 className="font-bold text-base text-[#262626]">{ex.exercise_name}</h3>
                  <span className="text-xs font-bold bg-primary/10 text-primary px-2.5 py-0.5 rounded-full shrink-0">
                    {ex.time_required}
                  </span>
                </div>
                <p className="text-xs font-semibold text-foreground/60">Frequency: {ex.repetitions}</p>
                <ol className="list-decimal pl-4 space-y-1.5 text-xs sm:text-sm text-[#262626]">
                  {ex.steps.map((s, i) => (
                    <li key={i}>{s}</li>
                  ))}
                </ol>
                <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs">
                  <span className="font-bold text-emerald-900">Completion Criterion: </span>
                  {ex.completion_criterion}
                </div>
                <p className="text-xs text-foreground/70">
                  <strong>Review Cue:</strong> {ex.review_cue}
                </p>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => setLocation("/portal/question-bank")}
                  className="gap-1.5 text-xs"
                >
                  <BookOpen className="w-3.5 h-3.5" /> Open Question Bank Practice
                </Button>
              </div>
            ))}
          </div>
        )}

        {/* TAB 4: 15-DAY TRACKER */}
        {activeTab === "tracker" && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* Day Selector Strip */}
            <div className="lg:col-span-4 space-y-2 max-h-[75vh] overflow-y-auto pr-1">
              {trackerDays.map((d) => (
                <button
                  key={d.day_number}
                  type="button"
                  onClick={() => setSelectedDayNum(d.day_number)}
                  className={`w-full text-left p-3 rounded-xl border transition-all flex items-center justify-between ${
                    selectedDayNum === d.day_number
                      ? "bg-primary/10 border-primary"
                      : "bg-white border-black/10 hover:bg-black/5"
                  }`}
                >
                  <div>
                    <p className="text-xs font-bold flex items-center gap-1.5">
                      Day {d.day_number} · {d.plan_date}
                      {d.is_checkpoint && <span className="text-[10px] bg-amber-100 text-amber-800 px-1.5 py-0.2 rounded">Checkpoint</span>}
                    </p>
                    <p className="text-[11px] text-foreground/60">{d.phase}</p>
                  </div>
                  {d.is_completed ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                  ) : (
                    <span className="text-[11px] font-semibold text-foreground/50 shrink-0">{d.planned_minutes}m</span>
                  )}
                </button>
              ))}
            </div>

            {/* Active Day Detail */}
            {activeDay && (
              <div className="lg:col-span-8 bg-white border border-black/10 rounded-2xl p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-black/5 pb-3">
                  <div>
                    <span className="text-[11px] font-bold uppercase tracking-wider text-primary">{activeDay.phase}</span>
                    <h2 className="text-lg font-bold">Day {activeDay.day_number} · {activeDay.plan_date}</h2>
                  </div>
                  <div className="flex items-center gap-2">
                    <Button
                      size="sm"
                      variant={activeDay.use_backup_mode ? "default" : "outline"}
                      onClick={() => updateTrackerDay(activeDay.day_number, { use_backup_mode: !activeDay.use_backup_mode })}
                      className="text-xs h-8"
                    >
                      {activeDay.use_backup_mode ? "Backup Mode Active" : `Busy Day? (${activeDay.backup_task.duration_minutes}m Backup)`}
                    </Button>
                    <Button
                      size="sm"
                      variant={activeDay.is_completed ? "default" : "outline"}
                      onClick={() => updateTrackerDay(activeDay.day_number, { is_completed: !activeDay.is_completed })}
                      className={activeDay.is_completed ? "bg-emerald-600 hover:bg-emerald-700 text-white text-xs h-8" : "text-xs h-8"}
                    >
                      {activeDay.is_completed ? "Day Completed ✓" : "Mark Day Done"}
                    </Button>
                  </div>
                </div>

                {activeDay.use_backup_mode ? (
                  <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 space-y-1.5">
                    <p className="text-xs font-bold uppercase text-amber-800">Minimum Viable Practice ({activeDay.backup_task.duration_minutes} min)</p>
                    <p className="text-sm font-bold text-[#262626]">{activeDay.backup_task.title}</p>
                    <p className="text-xs text-foreground/70">Criterion: {activeDay.backup_task.success_criterion}</p>
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    {activeDay.tasks.map((t) => {
                      const done = (activeDay.completed_task_ids || []).includes(t.id);
                      return (
                        <label
                          key={t.id}
                          className={`flex items-start gap-3 p-3.5 rounded-xl border cursor-pointer transition-colors ${
                            done ? "bg-emerald-50/70 border-emerald-200" : "bg-[#FAFAFA] border-black/10 hover:bg-black/5"
                          }`}
                        >
                          <input
                            type="checkbox"
                            checked={done}
                            onChange={(e) => {
                              const prev = activeDay.completed_task_ids || [];
                              const nextIds = e.target.checked
                                ? Array.from(new Set([...prev, t.id]))
                                : prev.filter((id) => id !== t.id);
                              updateTrackerDay(activeDay.day_number, {
                                completed_task_ids: nextIds,
                                is_completed: nextIds.length >= activeDay.tasks.length,
                              });
                            }}
                            className="mt-0.5 w-4 h-4 accent-primary"
                          />
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center justify-between gap-2">
                              <span className={`text-sm font-bold ${done ? "line-through text-foreground/50" : "text-[#262626]"}`}>
                                {t.title}
                              </span>
                              <span className="text-xs font-semibold text-foreground/60 shrink-0 flex items-center gap-1">
                                <Clock className="w-3 h-3" /> {t.duration_minutes}m
                              </span>
                            </div>
                            <p className="text-xs text-foreground/65 mt-0.5">Success criterion: {t.success_criterion}</p>
                          </div>
                        </label>
                      );
                    })}
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2 border-t border-black/5">
                  <div>
                    <label className="text-xs font-bold text-foreground/60 block mb-1">Actual Minutes</label>
                    <Input
                      type="number"
                      min="0"
                      value={activeDay.actual_minutes || 0}
                      onChange={(e) => updateTrackerDay(activeDay.day_number, { actual_minutes: Number(e.target.value) || 0 })}
                      className="h-9 text-sm"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="text-xs font-bold text-foreground/60 block mb-1">Mistake / Session Reflection</label>
                    <Input
                      value={activeDay.reflection || ""}
                      onChange={(e) => updateTrackerDay(activeDay.day_number, { reflection: e.target.value })}
                      placeholder="1 mistake caught or takeaway from today..."
                      className="h-9 text-sm"
                    />
                  </div>
                </div>
              </div>
            )}
          </div>
        )}

        {/* TAB 5: DOWNLOADS */}
        {activeTab === "downloads" && (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
            <div className="bg-white border border-black/10 rounded-2xl p-5 space-y-3">
              <FileText className="w-7 h-7 text-primary" />
              <h3 className="font-bold text-base">Visual Readiness Report (PDF)</h3>
              <p className="text-xs text-foreground/65">
                Includes your 8-skill bar chart, KPI summary, Strengths vs Gaps cards, Immediate Exercises, and Exam-Day Playbook.
              </p>
              <Button
                onClick={() => {
                  exportFinal15ReportPdf({ studentName, analysis, report, generatedAt: attempt?.submitted_at });
                  logDownloadEvent("download_pdf_report");
                }}
                className="w-full bg-primary text-white font-bold gap-2"
              >
                <Download className="w-4 h-4" /> Download Report PDF
              </Button>
            </div>

            <div className="bg-white border border-black/10 rounded-2xl p-5 space-y-3">
              <Calendar className="w-7 h-7 text-blue-600" />
              <h3 className="font-bold text-base">15-Day Visual Schedule (PDF)</h3>
              <p className="text-xs text-foreground/65">
                Printable landscape timetable with daily checkboxes, durations, checkpoints, and backup tasks.
              </p>
              <Button
                variant="outline"
                onClick={() => {
                  const completedMap: Record<number, string[]> = {};
                  trackerDays.forEach((d) => {
                    completedMap[d.day_number] = d.completed_task_ids || [];
                  });
                  exportFinal15TrackerPdf({ studentName, track: analysis.track, days: trackerDays, completedMap });
                  logDownloadEvent("download_pdf_tracker");
                }}
                className="w-full font-bold gap-2"
              >
                <Download className="w-4 h-4" /> Download Schedule PDF
              </Button>
            </div>

            <div className="bg-white border border-black/10 rounded-2xl p-5 space-y-3">
              <FileSpreadsheet className="w-7 h-7 text-emerald-600" />
              <h3 className="font-bold text-base">Editable Tracker (XLSX)</h3>
              <p className="text-xs text-foreground/65">
                Excel workbook with your 15-day plan, planned vs actual minutes, completion status, and reflection column.
              </p>
              <Button
                variant="outline"
                onClick={() => {
                  exportFinal15TrackerXlsx({ studentName, analysis, days: trackerDays });
                  logDownloadEvent("download_xlsx_tracker");
                }}
                className="w-full font-bold gap-2"
              >
                <Download className="w-4 h-4" /> Download Excel (.xlsx)
              </Button>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
