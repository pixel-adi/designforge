import { Suspense, lazy, useEffect, useMemo, useState } from "react";
import { useLocation } from "wouter";
import { supabase, hasActiveSupabaseToken } from "@/lib/supabaseClient";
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
  parseMultiChoice,
  PlannedDay,
} from "@/final15/engine";
import { FINAL15_QUESTIONS, FINAL15_SKILLS, SkillKey } from "@/final15/spec";
import logoImg from "@assets/DF_BLACK_RED_1773094379878.png";

const Final15RadarChart = lazy(() => import("./Final15RadarChart"));
import {
  ArrowLeft,
  ArrowRight,
  BarChart3,
  BookOpen,
  Calendar,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Compass,
  Download,
  FileSpreadsheet,
  FileText,
  Flame,
  Loader2,
  Lock,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Target,
  UserCheck,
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
  { id: "context", title: "About You, Stream & Time", domains: ["Track", "Time", "Preparation"] },
  { id: "skills", title: "Core Design Skills", domains: ["Skill"] },
  { id: "execution", title: "Execution, Learning & Evidence", domains: ["Execution", "Learning", "Evidence"] },
  { id: "branch", title: "Track-Specific Questions", domains: ["Branch"] },
  { id: "personal", title: "Confidence & Personal Context", domains: ["Confidence", "Personal", "Goals", "Preferences", "Safety"] },
];

const STREAM_CHOICES = FINAL15_QUESTIONS.find((q) => q.id === "A01b")?.options || [];

export default function Final15Workspace() {
  const [, setLocation] = useLocation();
  const { toast } = useToast();

  const [loading, setLoading] = useState(true);
  const [userId, setUserId] = useState<string | null>(null);
  const [isGuestMode, setIsGuestMode] = useState(false);
  const [candidateId, setCandidateId] = useState<string | null>(null);
  const [isFocusBatch, setIsFocusBatch] = useState(false);
  const [improvingWithEval, setImprovingWithEval] = useState(false);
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
  const [expandedTaskIds, setExpandedTaskIds] = useState<Record<string, boolean>>({});
  const [updatingStream, setUpdatingStream] = useState(false);
  const [showWorkspaceTour, setShowWorkspaceTour] = useState(() => {
    if (typeof window === "undefined") return false;
    return !localStorage.getItem("df_f15_workspace_tour_v1");
  });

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

    const bootGuestSynchronously = () => {
      const activeCamp = {
        id: "guest-nid-dec-2026",
        slug: "nid-dec-2026",
        title: "Designforge Final 15 — NID DAT Prelims",
        start_date: "2026-12-05",
        end_date: "2026-12-19",
      };
      setIsGuestMode(true);
      setCampaign(activeCamp);

      const savedGuestAttemptRaw = localStorage.getItem("df_final15_guest_attempt_v1");
      const savedGuestDaysRaw = localStorage.getItem("df_final15_guest_tracker_v1");
      if (savedGuestAttemptRaw) {
        const parsedAttempt = JSON.parse(savedGuestAttemptRaw);
        const guestName = String(parsedAttempt?.answers?.A00 || "Candidate").trim().split(/\s+/)[0];
        setStudentName(guestName);
        setAttempt(parsedAttempt);
        const rebuilt = evaluateFinal15(parsedAttempt.answers || {}, {
          displayName: guestName,
          campaignStartDate: activeCamp.start_date,
          campaignEndDate: activeCamp.end_date,
        });
        setAnalysis(rebuilt);
        setReport(parsedAttempt.ai_report || buildFallbackReport(rebuilt));
        if (savedGuestDaysRaw) {
          const days = JSON.parse(savedGuestDaysRaw);
          setTrackerDays(days);
          const firstIncomplete = days.find((d: any) => !d.is_completed);
          if (firstIncomplete) setSelectedDayNum(firstIncomplete.day_number);
        }
        setLoading(false);
        return;
      }

      const draftRaw = localStorage.getItem("df_final15_guest_draft_v1");
      if (draftRaw) {
        const draft = JSON.parse(draftRaw);
        setAnswers(draft.answers || {});
        setStepIdx(draft.current_step || 0);
        setHasDraftToResume(true);
      } else {
        setAnswers({});
        setShowQuestionnaire(true);
      }
      setLoading(false);
    };

    const init = async () => {
      // 1. Instant 0ms Guest Mode boot when arriving with ?guest=1 and no auth token
      const params = new URLSearchParams(window.location.search);
      const hasAuthToken = hasActiveSupabaseToken();
      if (params.get("guest") === "1" && !hasAuthToken) {
        bootGuestSynchronously();
        return;
      }

      // 2. Instant Stale-While-Revalidate Portal Cache hydration (0ms frame-1 render)
      let hydratedFromCache = false;
      try {
        const cachedRaw = localStorage.getItem("df_final15_portal_cache_v1");
        if (cachedRaw && hasAuthToken) {
          const cached = JSON.parse(cachedRaw);
          if (cached?.attempt && cached?.campaign && cached?.report) {
            const rebuiltCached = evaluateFinal15(cached.attempt.answers || {}, {
              displayName: cached.studentName || "Candidate",
              mockEvidence: cached.attempt.mock_evidence,
              campaignStartDate: cached.campaign.start_date,
              campaignEndDate: cached.campaign.end_date,
            });
            setCampaign(cached.campaign);
            setAttempt(cached.attempt);
            setAnalysis(rebuiltCached);
            setStudentName(rebuiltCached.personal.displayName);
            setReport(cached.report);
            setTrackerDays(cached.trackerDays || []);
            setIsFocusBatch(Boolean(cached.isFocusBatch));
            setLoading(false);
            hydratedFromCache = true;
          }
        }
      } catch {
        // ignore stale cache errors
      }

      if (!hydratedFromCache) setLoading(true);
      try {
        const {
          data: { session },
        } = await supabase.auth.getSession();
        if (!session?.user) {
          localStorage.removeItem("df_final15_portal_cache_v1");
          const hasGuestIntent =
            params.get("guest") === "1" ||
            localStorage.getItem("df_final15_guest_mode") === "1" ||
            Boolean(localStorage.getItem("df_final15_guest_attempt_v1")) ||
            Boolean(localStorage.getItem("df_final15_guest_draft_v1"));

          if (!hasGuestIntent) {
            setLocation("/final15");
            return;
          }
          if (!active) return;
          bootGuestSynchronously();
          return;
        }
        const uid = session.user.id;
        if (!active) return;
        setUserId(uid);

        // Parallelize candidate + active campaign lookup
        const [{ data: cand }, { data: camp }] = await Promise.all([
          supabase
            .from("exam_candidates")
            .select("id, name, access_level")
            .eq("auth_user_id", uid)
            .maybeSingle(),
          supabase
            .from("final15_campaigns")
            .select("*")
            .eq("is_active", true)
            .order("created_at", { ascending: false })
            .limit(1)
            .maybeSingle(),
        ]);

        let resolvedFirst = "Candidate";
        if (cand?.id) setCandidateId(cand.id);
        const focusFlag = cand?.access_level === "focus_batch";
        setIsFocusBatch(focusFlag);
        if (cand?.name) resolvedFirst = cand.name.split(" ")[0];
        else if (session.user.user_metadata?.full_name) {
          resolvedFirst = String(session.user.user_metadata.full_name).split(" ")[0];
        }
        setStudentName(resolvedFirst);

        if (!camp || !active) {
          setLoading(false);
          return;
        }
        setCampaign(camp);

        // Parallelize mockAttempts, existingAttempt, and trackerDays in ONE round-trip
        const [mockAttemptsRes, existingAttemptRes, daysRes] = await Promise.all([
          cand?.id
            ? supabase
                .from("exam_attempts")
                .select("score_part_a, total_part_a, total_score, status")
                .eq("candidate_id", cand.id)
                .eq("status", "completed")
                .limit(10)
            : Promise.resolve({ data: null }),
          supabase
            .from("final15_attempts")
            .select("*")
            .eq("user_id", uid)
            .eq("campaign_id", camp.id)
            .maybeSingle(),
          supabase
            .from("final15_tracker_days")
            .select("*")
            .eq("user_id", uid)
            .eq("campaign_id", camp.id)
            .order("day_number", { ascending: true }),
        ]);

        let resolvedMockEvidence: MockEvidenceSummary | null = null;
        const mockAttempts = mockAttemptsRes.data;
        if (mockAttempts && mockAttempts.length > 0) {
          const validScores = mockAttempts
            .map((m: any) => {
              const s = Number(m.score_part_a);
              const tot = Number(m.total_part_a);
              if (!isNaN(s) && !isNaN(tot) && tot > 0) return Math.min(100, (s / tot) * 100);
              return null;
            })
            .filter((n: number | null): n is number => n !== null);
          resolvedMockEvidence = {
            totalMockAttempts: mockAttempts.length,
            avgPartAPercent:
              validScores.length > 0
                ? Math.min(100, Math.round(validScores.reduce((a: number, b: number) => a + b, 0) / validScores.length))
                : null,
            avgPartBPercent: null,
            partBCount: 0,
          };
          setMockEvidence(resolvedMockEvidence);
        }

        const existingAttempt = existingAttemptRes.data;
        const days = daysRes.data;

        if (existingAttempt && active) {
          setAttempt(existingAttempt);
          const rebuilt = evaluateFinal15(existingAttempt.answers || {}, {
            displayName: resolvedFirst,
            mockEvidence: existingAttempt.mock_evidence,
            campaignStartDate: camp.start_date,
            campaignEndDate: camp.end_date,
          });
          setAnalysis(rebuilt);
          setStudentName(rebuilt.personal.displayName);

          const storedReport = existingAttempt.ai_report as Final15Report;
          if (!storedReport.personality) {
            storedReport.personality = buildFallbackReport(rebuilt).personality;
          }
          setReport(storedReport);

          if (days && days.length > 0) {
            setTrackerDays(days as TrackerRow[]);
            const firstIncomplete = days.find((d: any) => !d.is_completed);
            if (firstIncomplete && !hydratedFromCache) setSelectedDayNum(firstIncomplete.day_number);
          }
          try {
            localStorage.setItem(
              "df_final15_portal_cache_v1",
              JSON.stringify({
                userId: uid,
                campaign: camp,
                attempt: existingAttempt,
                report: storedReport,
                trackerDays: days || [],
                studentName: rebuilt.personal.displayName,
                isFocusBatch: focusFlag,
                cachedAt: Date.now(),
              })
            );
          } catch {
            // ignore cache write errors
          }
          setLoading(false);
          return;
        }

        // Auto-migrate completed guest assessment when the user signs up / signs in on the portal
        const pendingGuestAttemptRaw = localStorage.getItem("df_final15_guest_attempt_v1");
        if (pendingGuestAttemptRaw && active) {
          try {
            const parsedGuest = JSON.parse(pendingGuestAttemptRaw);
            if (parsedGuest?.answers) {
              const todayIso = new Date().toISOString().slice(0, 10);
              const guestDisplayName = parsedGuest.answers["A00"] || resolvedFirst;
              const migratedComputed = evaluateFinal15(parsedGuest.answers, {
                displayName: guestDisplayName,
                mockEvidence: resolvedMockEvidence,
                todayDate: todayIso,
                campaignStartDate: camp.start_date,
                campaignEndDate: camp.end_date,
              });
              let migratedReport: Final15Report = buildFallbackReport(migratedComputed);
              let migratedAiStatus: "openai" | "fallback" = "fallback";
              try {
                const timeoutPromise = new Promise<never>((_, reject) =>
                  setTimeout(() => reject(new Error("AI analysis timeout")), 15000)
                );
                const { data: aiRes, error: aiErr } = await Promise.race([
                  supabase.functions.invoke("final15-analyze", { body: { findings: migratedComputed } }),
                  timeoutPromise,
                ]);
                if (!aiErr && aiRes?.report) {
                  migratedReport = aiRes.report as Final15Report;
                  migratedAiStatus = "openai";
                }
              } catch {
                // Keep fallback report if edge function fails or times out
              }

              if (Array.isArray(migratedReport.daily_focus_notes) && migratedReport.daily_focus_notes.length === 15) {
                migratedComputed.schedule = migratedComputed.schedule.map((d, idx) => ({
                  ...d,
                  focus_note: migratedReport.daily_focus_notes![idx] || d.expected_outcome,
                }));
              }

              const idempotencyKey = `${uid}-${camp.id}-migrated-${Date.now()}`;
              const { error: migErr } = await supabase.rpc("submit_final15_attempt", {
                p_campaign_id: camp.id,
                p_idempotency_key: idempotencyKey,
                p_track: migratedComputed.track,
                p_answers: parsedGuest.answers,
                p_mock_evidence: resolvedMockEvidence,
                p_skill_scores: migratedComputed.skills,
                p_evidence_summary: {
                  readinessBand: migratedComputed.readinessBand,
                  overallIndex: migratedComputed.overallIndex,
                },
                p_priorities: migratedComputed.priorities,
                p_personal_adjustments: migratedComputed.personal,
                p_ai_report: migratedReport,
                p_ai_status: migratedAiStatus,
                p_scoring_version: migratedComputed.scoringVersion,
                p_tracker_days: migratedComputed.schedule,
              });

              if (!migErr) {
                localStorage.removeItem("df_final15_guest_mode");
                localStorage.removeItem("df_final15_guest_attempt_v1");
                localStorage.removeItem("df_final15_guest_tracker_v1");
                localStorage.removeItem("df_final15_guest_draft_v1");
                localStorage.removeItem("df_final15_guest_profile_v1");

                const { data: savedAttempt } = await supabase
                  .from("final15_attempts")
                  .select("*")
                  .eq("user_id", uid)
                  .eq("campaign_id", camp.id)
                  .maybeSingle();

                const { data: migratedDays } = await supabase
                  .from("final15_tracker_days")
                  .select("*")
                  .eq("user_id", uid)
                  .eq("campaign_id", camp.id)
                  .order("day_number", { ascending: true });

                setAttempt(savedAttempt);
                setAnalysis(migratedComputed);
                setStudentName(migratedComputed.personal.displayName);
                setReport(migratedReport);
                setTrackerDays((migratedDays || []) as TrackerRow[]);
                setShowQuestionnaire(false);
                setHasDraftToResume(false);
                setActiveTab("overview");
                toast({
                  title: `Welcome, ${migratedComputed.personal.displayName}!`,
                  description: "Your Final 15 Report and 15-Day Tracker are now unlocked on your portal.",
                });
                setLoading(false);
                return;
              }
            }
          } catch (migCatchErr) {
            console.warn("Guest assessment migration fallback:", migCatchErr);
          }
        }

        const { data: draft } = await supabase
          .from("final15_drafts")
          .select("*")
          .eq("user_id", uid)
          .eq("campaign_id", camp.id)
          .maybeSingle();

        if (draft && active) {
          const draftAns = draft.answers || {};
          if (!draftAns["A00"] && resolvedFirst !== "Candidate") {
            draftAns["A00"] = resolvedFirst;
          }
          setAnswers(draftAns);
          setStepIdx(draft.current_step || 0);
          setHasDraftToResume(true);
        } else {
          if (resolvedFirst !== "Candidate") {
            setAnswers({ A00: resolvedFirst });
          }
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

  const persistDraft = async (nextAnswers: Record<string, string>, nextStep: number) => {
    if (attempt) return;
    if (isGuestMode) {
      try {
        localStorage.setItem(
          "df_final15_guest_draft_v1",
          JSON.stringify({ current_step: nextStep, answers: nextAnswers, updated_at: new Date().toISOString() })
        );
      } catch {
        // ignore storage errors
      }
      return;
    }
    if (!userId || !campaign?.id) return;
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
    if ((!userId && !isGuestMode) || !campaign?.id) return;
    if (!answers["A01"]) {
      toast({ title: "Select Exam Track", description: "Please choose B.Des or M.Des (Question A01) before submitting.", variant: "destructive" });
      setReviewMode(false);
      setStepIdx(0);
      return;
    }

    setSubmitting(true);
    setProcessingStage("Scoring your 39 diagnostic signals & stream strategy...");
    try {
      const todayIso = new Date().toISOString().slice(0, 10);
      const computed = evaluateFinal15(answers, {
        displayName: studentName,
        mockEvidence,
        todayDate: todayIso,
        campaignStartDate: campaign.start_date,
        campaignEndDate: campaign.end_date,
      });

      setProcessingStage(`Personalising your ${computed.stream} readiness brief & 15-day plan...`);
      let finalReport: Final15Report | null = null;
      let aiStatus: "openai" | "fallback" = "fallback";

      if (isGuestMode) {
        // Instant zero-latency report for guest teaser screen
        finalReport = buildFallbackReport(computed);
      } else {
        try {
          const timeoutPromise = new Promise<never>((_, reject) =>
            setTimeout(() => reject(new Error("AI analysis timeout")), 15000)
          );
          const { data: aiRes, error: aiErr } = await Promise.race([
            supabase.functions.invoke("final15-analyze", { body: { findings: computed } }),
            timeoutPromise,
          ]);
          if (aiErr || !aiRes?.report) {
            throw new Error(aiErr?.message || aiRes?.error || "Fallback triggered");
          }
          finalReport = aiRes.report as Final15Report;
          aiStatus = "openai";
        } catch {
          finalReport = buildFallbackReport(computed);
          aiStatus = "fallback";
        }
      }

      // Merge per-day personalized focus notes if present
      if (Array.isArray(finalReport.daily_focus_notes) && finalReport.daily_focus_notes.length === 15) {
        computed.schedule = computed.schedule.map((d, idx) => ({
          ...d,
          focus_note: finalReport!.daily_focus_notes![idx] || d.expected_outcome,
        }));
      }

      setProcessingStage("Saving your 15-day tracker & unlocking downloads...");
      if (isGuestMode) {
        const guestAttempt = {
          id: `guest-${Date.now()}`,
          track: computed.track,
          answers,
          ai_report: finalReport,
          submitted_at: new Date().toISOString(),
        };
        const guestDays: TrackerRow[] = computed.schedule.map((d) => ({
          ...d,
          actual_minutes: 0,
          completed_task_ids: [],
          is_completed: false,
          use_backup_mode: false,
          reflection: "",
        }));
        localStorage.setItem("df_final15_guest_attempt_v1", JSON.stringify(guestAttempt));
        localStorage.setItem("df_final15_guest_tracker_v1", JSON.stringify(guestDays));
        localStorage.removeItem("df_final15_guest_draft_v1");

        setAttempt(guestAttempt);
        setAnalysis(computed);
        setStudentName(computed.personal.displayName);
        setReport(finalReport);
        setTrackerDays(guestDays);
        setShowQuestionnaire(false);
        setHasDraftToResume(false);
        setActiveTab("overview");

        toast({
          title: `Welcome, ${computed.personal.displayName}!`,
          description: "Your personalised readiness report and 15-day tracker are ready.",
        });
        return;
      }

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

      const { data: savedAttempt } = await supabase
        .from("final15_attempts")
        .select("*")
        .eq("user_id", userId)
        .eq("campaign_id", campaign.id)
        .maybeSingle();

      const { data: days } = await supabase
        .from("final15_tracker_days")
        .select("*")
        .eq("user_id", userId)
        .eq("campaign_id", campaign.id)
        .order("day_number", { ascending: true });

      setAttempt(savedAttempt);
      setAnalysis(computed);
      setStudentName(computed.personal.displayName);
      setReport(finalReport);
      setTrackerDays((days || []) as TrackerRow[]);
      setShowQuestionnaire(false);
      setHasDraftToResume(false);
      setActiveTab("overview");

      toast({
        title: `Welcome, ${computed.personal.displayName}!`,
        description: "Your personalised readiness report and 15-day tracker are ready.",
      });
    } catch (err: any) {
      toast({ title: "Submission failed", description: err?.message, variant: "destructive" });
    } finally {
      setSubmitting(false);
      setProcessingStage("");
    }
  };

  // Re-personalise unfinished days when user updates their Target Stream
  const handleChangeStream = async (newStream: string) => {
    if ((!userId && !isGuestMode) || !campaign?.id || !attempt || !analysis) return;
    setUpdatingStream(true);
    try {
      const updatedAnswers = { ...(attempt.answers || {}), A01b: newStream };
      const rebuilt = evaluateFinal15(updatedAnswers, {
        displayName: analysis.personal.displayName,
        mockEvidence: attempt.mock_evidence,
        campaignStartDate: campaign.start_date,
        campaignEndDate: campaign.end_date,
      });

      const updatedDays = trackerDays.map((existing) => {
        if (existing.is_completed) return existing;
        const fresh = rebuilt.schedule.find((d) => d.day_number === existing.day_number);
        if (!fresh) return existing;
        return {
          ...existing,
          tasks: fresh.tasks,
          backup_task: fresh.backup_task,
          expected_outcome: fresh.expected_outcome,
        };
      });

      if (isGuestMode) {
        const updatedGuestAttempt = { ...attempt, answers: updatedAnswers };
        localStorage.setItem("df_final15_guest_attempt_v1", JSON.stringify(updatedGuestAttempt));
        localStorage.setItem("df_final15_guest_tracker_v1", JSON.stringify(updatedDays));
        setAttempt(updatedGuestAttempt);
        setAnalysis(rebuilt);
        setTrackerDays(updatedDays);
        toast({
          title: `Plan adapted for ${newStream}`,
          description: "Upcoming unfinished days have been updated while preserving your completed progress.",
        });
        return;
      }

      const nowIso = new Date().toISOString();
      await Promise.all([
        ...updatedDays
          .filter((day) => !day.is_completed)
          .map((day) =>
            supabase
              .from("final15_tracker_days")
              .update({
                tasks: day.tasks,
                backup_task: day.backup_task,
                updated_at: nowIso,
              })
              .eq("user_id", userId)
              .eq("campaign_id", campaign.id)
              .eq("day_number", day.day_number)
          ),
        supabase.rpc("update_final15_stream", {
          p_campaign_id: campaign.id,
          p_stream: newStream,
        }),
      ]);

      setAttempt({ ...attempt, answers: updatedAnswers });
      setAnalysis(rebuilt);
      setTrackerDays(updatedDays);
      toast({
        title: `Plan adapted for ${newStream}`,
        description: "Upcoming unfinished days have been updated while preserving your completed progress.",
      });
    } catch (err: any) {
      toast({ title: "Could not update stream", description: err?.message, variant: "destructive" });
    } finally {
      setUpdatingStream(false);
    }
  };

  // Focus Batch exclusive: pull live Part A & evaluated Part B rubric scores to re-personalize the plan
  const handleImproveWithEvaluation = async () => {
    if (!isFocusBatch || !userId || !campaign?.id || !attempt || !analysis || !candidateId) return;
    setImprovingWithEval(true);
    try {
      const { data: attemptsData } = await supabase
        .from("exam_attempts")
        .select("id, score_part_a, total_part_a, score_part_b, total_score, status, exam_tests(title)")
        .eq("candidate_id", candidateId)
        .eq("status", "completed")
        .limit(15);

      const attemptIds = (attemptsData || []).map((a: any) => a.id).filter(Boolean);
      const partAPercents = (attemptsData || [])
        .map((a: any) => {
          const s = Number(a.score_part_a);
          const tot = Number(a.total_part_a);
          if (!isNaN(s) && !isNaN(tot) && tot > 0) return Math.min(100, (s / tot) * 100);
          return null;
        })
        .filter((n: number | null): n is number => n !== null);

      let partBPercents: number[] = [];
      let rubricAverages = {
        problemUnderstanding: null as number | null,
        conceptOriginality: null as number | null,
        visualClarity: null as number | null,
        feasibilityDetailing: null as number | null,
        timeCompleteness: null as number | null,
      };
      const highlights: string[] = [];

      if (attemptIds.length > 0) {
        const { data: respData } = await supabase
          .from("exam_responses")
          .select("attempt_id, marks_awarded, rubric_marks, mentor_comments, mentor_improvements, exam_questions(part, pyq_tag)")
          .in("attempt_id", attemptIds)
          .limit(60);

        const partBResponses = (respData || []).filter((r: any) => {
          const q = Array.isArray(r.exam_questions) ? r.exam_questions[0] : r.exam_questions;
          return q?.part === "B" && r.rubric_marks;
        });
        const sums = { critical_thinking: 0, ideation: 0, storytelling: 0, conceptualisation: 0, representation: 0 };
        let rubricCount = 0;
        let maxPerAxisSum = 0;

        for (const r of partBResponses as any[]) {
          const rub = r.rubric_marks || {};
          if (Object.keys(rub).length === 0) continue;
          rubricCount += 1;
          sums.critical_thinking += parseFloat(rub.critical_thinking || 0) || 0;
          sums.ideation += parseFloat(rub.ideation || 0) || 0;
          sums.storytelling += parseFloat(rub.storytelling || 0) || 0;
          sums.conceptualisation += parseFloat(rub.conceptualisation || 0) || 0;
          sums.representation += parseFloat(rub.representation || 0) || 0;

          const attObj = (attemptsData || []).find((a: any) => a.id === r.attempt_id) as any;
          const testMeta = Array.isArray(attObj?.exam_tests) ? attObj.exam_tests[0] : attObj?.exam_tests;
          const qMeta = Array.isArray(r.exam_questions) ? r.exam_questions[0] : r.exam_questions;
          const tag = `${testMeta?.title || ""} ${qMeta?.pyq_tag || ""}`.toLowerCase();
          const maxAxis = tag.includes("uceed") || tag.includes("b.des") || tag.includes("bdes") ? 10 : 4;
          maxPerAxisSum += maxAxis;

          if (r.marks_awarded != null) {
            partBPercents.push(Math.min(100, (Number(r.marks_awarded) / (maxAxis * 5)) * 100));
          }
          const feedbackNote = r.mentor_comments || r.mentor_improvements;
          if (feedbackNote && highlights.length < 3) {
            highlights.push(String(feedbackNote).slice(0, 140));
          }
        }

        if (rubricCount > 0 && maxPerAxisSum > 0) {
          rubricAverages = {
            problemUnderstanding: Math.min(100, Math.round((sums.critical_thinking / maxPerAxisSum) * 100)),
            conceptOriginality: Math.min(100, Math.round((sums.ideation / maxPerAxisSum) * 100)),
            visualClarity: Math.min(100, Math.round((sums.representation / maxPerAxisSum) * 100)),
            feasibilityDetailing: Math.min(100, Math.round((sums.conceptualisation / maxPerAxisSum) * 100)),
            timeCompleteness: Math.min(100, Math.round((sums.storytelling / maxPerAxisSum) * 100)),
          };
        }
      }

      if ((attemptsData?.length || 0) === 0 && partBPercents.length === 0) {
        toast({
          title: "No completed mock or evaluation data yet",
          description: "Complete at least 1 mock test or Part B evaluation in the portal first to calibrate your plan.",
        });
        return;
      }

      const freshEvidence: MockEvidenceSummary = {
        totalMockAttempts: attemptsData?.length || 0,
        avgPartAPercent:
          partAPercents.length > 0
            ? Math.round(partAPercents.reduce((a, b) => a + b, 0) / partAPercents.length)
            : null,
        avgPartBPercent:
          partBPercents.length > 0
            ? Math.round(partBPercents.reduce((a, b) => a + b, 0) / partBPercents.length)
            : null,
        partBCount: partBPercents.length,
        rubricAverages:
          rubricAverages.problemUnderstanding !== null || rubricAverages.visualClarity !== null
            ? rubricAverages
            : null,
        recentMentorHighlights: highlights,
        lastSyncedAt: new Date().toISOString(),
      };

      const rebuilt = evaluateFinal15(attempt.answers || {}, {
        displayName: analysis.personal.displayName,
        mockEvidence: freshEvidence,
        campaignStartDate: campaign.start_date,
        campaignEndDate: campaign.end_date,
      });

      const updatedDays = trackerDays.map((existing) => {
        if (existing.is_completed) return existing;
        const fresh = rebuilt.schedule.find((d) => d.day_number === existing.day_number);
        if (!fresh) return existing;
        return {
          ...existing,
          tasks: fresh.tasks,
          backup_task: fresh.backup_task,
          expected_outcome: fresh.expected_outcome,
          reflection_prompt: fresh.reflection_prompt,
        };
      });

      const nowIso = new Date().toISOString();
      await Promise.all([
        ...updatedDays
          .filter((day) => !day.is_completed)
          .map((day) =>
            supabase
              .from("final15_tracker_days")
              .update({
                tasks: day.tasks,
                backup_task: day.backup_task,
                updated_at: nowIso,
              })
              .eq("user_id", userId)
              .eq("campaign_id", campaign.id)
              .eq("day_number", day.day_number)
          ),
        supabase.rpc("update_final15_evaluation_evidence", {
          p_campaign_id: campaign.id,
          p_mock_evidence: freshEvidence,
          p_scores: rebuilt.skills,
          p_priorities: rebuilt.priorities,
          p_roadmap_days: rebuilt.schedule,
        }),
      ]);

      setMockEvidence(freshEvidence);
      setAttempt({ ...attempt, mock_evidence: freshEvidence, scores: rebuilt.skills, priorities: rebuilt.priorities });
      setAnalysis(rebuilt);
      setReport(buildFallbackReport(rebuilt));
      setTrackerDays(updatedDays);

      toast({
        title: "Plan calibrated with your evaluation data",
        description: `Synced ${freshEvidence.totalMockAttempts} mock(s) and ${freshEvidence.partBCount} Part B evaluation(s). Upcoming tasks updated.`,
      });
    } catch (err: any) {
      toast({ title: "Could not sync evaluation data", description: err?.message, variant: "destructive" });
    } finally {
      setImprovingWithEval(false);
    }
  };

  const updateTrackerDay = async (dayNum: number, patch: Partial<TrackerRow>) => {
    if ((!userId && !isGuestMode) || !campaign?.id) return;
    setTrackerDays((prev) => {
      const next = prev.map((d) => (d.day_number === dayNum ? { ...d, ...patch } : d));
      if (isGuestMode) {
        try {
          localStorage.setItem("df_final15_guest_tracker_v1", JSON.stringify(next));
        } catch {
          // ignore storage errors
        }
      }
      return next;
    });
    if (isGuestMode) return;
    await supabase
      .from("final15_tracker_days")
      .update({ ...patch, updated_at: new Date().toISOString() })
      .eq("user_id", userId)
      .eq("campaign_id", campaign.id)
      .eq("day_number", dayNum);
  };

  const launchQuestionBank = (filter?: { part?: string; stream?: string; level?: string }) => {
    const params = new URLSearchParams();
    if (filter?.stream) params.set("stream", filter.stream);
    if (filter?.part) params.set("part", filter.part);
    if (filter?.level) params.set("level", filter.level);
    const qs = params.toString();
    setLocation(qs ? `/portal/question-bank?${qs}` : "/portal/question-bank");
  };

  const logDownloadEvent = (eventType: string) => {
    if (isGuestMode || !campaign?.id || !userId) return;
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

  if (submitting) {
    return (
      <div className="min-h-screen bg-[#FAFAFA] flex items-center justify-center p-4">
        <div className="bg-white border border-black/10 rounded-3xl p-8 max-w-md w-full text-center space-y-4 shadow-sm">
          <Loader2 className="w-10 h-10 animate-spin text-primary mx-auto" />
          <h2 className="text-xl font-bold text-[#262626]">Building Your Final 15 Plan</h2>
          <p className="text-sm text-foreground/70">{processingStage || "Analysing your responses..."}</p>
        </div>
      </div>
    );
  }

  // Questionnaire View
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
                      <div className="flex items-center gap-1.5 shrink-0">
                        {q.kind === "multi" && (
                          <span className="text-[10px] font-bold bg-primary/10 text-primary px-2 py-0.5 rounded-full">
                            Select one or more
                          </span>
                        )}
                        {q.optional && (
                          <span className="text-[10px] font-semibold bg-black/5 text-foreground/60 px-2 py-0.5 rounded-full">
                            Optional
                          </span>
                        )}
                      </div>
                    </div>
                    {q.helperText && <p className="text-xs text-foreground/55">{q.helperText}</p>}

                    {q.kind === "single" || q.kind === "multi" ? (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        {q.options.map((opt) => {
                          const selectedList = q.kind === "multi" ? parseMultiChoice(answers[q.id]) : [];
                          const selected = q.kind === "multi" ? selectedList.includes(opt) : answers[q.id] === opt;
                          const handleSelect = () => {
                            if (q.kind === "multi") {
                              const nextList = selected
                                ? selectedList.filter((item) => item !== opt)
                                : [...selectedList, opt];
                              handleAnswerChange(q.id, nextList.join(" || "));
                            } else {
                              handleAnswerChange(q.id, opt);
                            }
                          };
                          return (
                            <button
                              key={opt}
                              type="button"
                              onClick={handleSelect}
                              className={`text-left px-3.5 py-2.5 rounded-xl border text-xs sm:text-sm font-medium transition-all flex items-center gap-2.5 ${
                                selected
                                  ? "bg-primary/10 border-primary text-primary font-bold"
                                  : "bg-[#FAFAFA] border-black/10 hover:bg-black/5 text-[#262626]"
                              }`}
                            >
                              {q.kind === "multi" && (
                                <span
                                  className={`w-4 h-4 rounded border flex items-center justify-center shrink-0 text-[10px] ${
                                    selected
                                      ? "bg-primary border-primary text-white"
                                      : "bg-white border-black/20"
                                  }`}
                                >
                                  {selected ? "✓" : ""}
                                </span>
                              )}
                              <span>{opt}</span>
                            </button>
                          );
                        })}
                      </div>
                    ) : q.id === "A00" ? (
                      <Input
                        value={answers[q.id] || ""}
                        onChange={(e) => handleAnswerChange(q.id, e.target.value)}
                        placeholder="Your first name..."
                        className="text-sm bg-[#FAFAFA] max-w-sm"
                      />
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
                    Review &amp; Build Plan <ArrowRight className="w-4 h-4 ml-1.5" />
                  </Button>
                )}
              </div>
            </>
          ) : (
            <div className="bg-white border border-black/10 rounded-3xl p-6 space-y-5">
              <h2 className="text-xl font-bold">Ready to Build Your Plan, {answers["A00"] || studentName}</h2>
              <p className="text-sm text-foreground/65">
                You answered <strong>{answeredCount}</strong> questions for <strong>{selectedTrack || "B.Des"}</strong> ({answers["A01b"] || "Balanced Foundation"}). Once submitted, we&apos;ll generate your visual readiness report, personality profile, and 15-day tracker.
              </p>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                <div className="p-3 rounded-xl bg-[#FAFAFA] border border-black/5">
                  <span className="text-foreground/50 block">Programme</span>
                  <span className="font-bold">{answers["A01"] || "Not selected"}</span>
                </div>
                <div className="p-3 rounded-xl bg-[#FAFAFA] border border-black/5">
                  <span className="text-foreground/50 block">Target Stream</span>
                  <span className="font-bold">{answers["A01b"] || "Balanced"}</span>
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
                  <Sparkles className="w-4 h-4" /> Generate My Personalised Plan
                </Button>
              </div>
            </div>
          )}
        </main>
      </div>
    );
  }

  if (!analysis || !report) return null;

  // Guest Post-Assessment Teaser + Portal Gate: show 2 main insights, lock the rest until portal sign-up
  if (isGuestMode) {
    const topPriority = analysis.priorities[0];
    return (
      <div className="min-h-screen bg-background text-foreground flex flex-col">
        <header className="bg-white border-b border-black/10">
          <div className="max-w-4xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between">
            <img src={logoImg} alt="Designforge" className="h-8" />
            <Button
              size="sm"
              variant="ghost"
              onClick={() => setLocation("/final15")}
              className="text-xs font-semibold gap-1.5"
            >
              <ArrowLeft className="w-3.5 h-3.5" /> Back to Final 15
            </Button>
          </div>
        </header>

        <main className="flex-1 py-8 px-4 sm:px-6">
          <div className="max-w-3xl mx-auto space-y-6">
            <div className="text-center space-y-2">
              <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider px-3 py-1 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200">
                <CheckCircle2 className="w-3.5 h-3.5" /> Assessment Complete · {analysis.track} ({analysis.stream})
              </span>
              <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-foreground">
                Here&apos;s your first look, {analysis.personal.displayName}
              </h1>
              <p className="text-sm text-foreground/70 max-w-xl mx-auto">
                We&apos;ve unlocked your top 2 insights below. Sign up or sign in to the Student Portal to unlock your full 15-day tracker, 8-skill map &amp; PDFs.
              </p>
            </div>

            {/* UNLOCKED TEASER 1: Design Personality */}
            <div className="bg-gradient-to-br from-[#262626] via-[#2f2b2b] to-[#3f2323] text-white rounded-3xl p-6 shadow-sm space-y-3">
              <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider bg-white/10 text-amber-300 px-3 py-1 rounded-full">
                <UserCheck className="w-3.5 h-3.5" /> Insight #1 · Your Design Personality
              </span>
              <h2 className="text-2xl font-extrabold">{report.personality.archetype_title}</h2>
              <p className="text-sm text-white/85 leading-relaxed">{report.personality.personal_note}</p>
              <div className="bg-white/10 rounded-2xl p-3.5 border border-white/10 text-xs">
                <span className="font-bold uppercase tracking-wider text-emerald-300 block mb-1">Your Superpower</span>
                <p className="text-white/90">{report.personality.superpower}</p>
              </div>
            </div>

            {/* UNLOCKED TEASER 2: #1 Priority Bottleneck */}
            {topPriority && (
              <div className="bg-white border border-black/10 rounded-2xl p-5 shadow-xs space-y-2">
                <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-primary">
                  <Target className="w-3.5 h-3.5" /> Insight #2 · Your #1 Priority to Fix First
                </span>
                <h3 className="text-lg font-extrabold text-foreground">{topPriority.skillName}</h3>
                <p className="text-sm text-foreground/75">{topPriority.reason}</p>
              </div>
            )}

            {/* LOCKED REST OF REPORT + TRACKER */}
            <div className="bg-white border border-black/10 rounded-3xl p-6 shadow-sm space-y-5">
              <div className="flex items-center justify-between flex-wrap gap-2 border-b border-black/5 pb-3">
                <div>
                  <span className="text-[11px] font-bold uppercase tracking-wider text-primary">Locked Until Portal Sign-Up</span>
                  <h3 className="text-lg font-bold text-foreground">Unlock the rest of your Final 15 plan</h3>
                </div>
                <span className="text-xs font-bold bg-amber-50 text-amber-800 border border-amber-200 px-2.5 py-1 rounded-full">
                  No retake needed
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                {[
                  { title: "15-Day 4-Step Studio Tracker", sub: "Warm-Up, Main Brief, Support Audit & Wrap-Up for all 15 days" },
                  { title: "Full 8-Skill Readiness Map", sub: "Detailed scores, #2 priority & exam-hall playbook" },
                  { title: "Action Drills & Question Bank", sub: "Targeted exercises linked to stream-filtered prompts" },
                  { title: "PDF & Excel Downloads + Portal", sub: "Readiness PDF, Exam Tracker 2027 & Mock Tests" },
                ].map((item) => (
                  <div
                    key={item.title}
                    className="flex items-start gap-3 p-3.5 rounded-2xl bg-background border border-black/10 opacity-90"
                  >
                    <div className="w-7 h-7 rounded-full bg-primary/10 text-primary flex items-center justify-center shrink-0 mt-0.5">
                      <Lock className="w-3.5 h-3.5" />
                    </div>
                    <div>
                      <p className="font-bold text-foreground">{item.title}</p>
                      <p className="text-foreground/60 mt-0.5">{item.sub}</p>
                    </div>
                  </div>
                ))}
              </div>

              <Button
                size="lg"
                onClick={() => setLocation("/portal/login?next=/student/final15")}
                className="w-full h-12 rounded-full bg-primary hover:bg-primary/90 text-white font-bold gap-2 shadow-[0_4px_14px_0_rgb(255,107,107,0.35)]"
              >
                Sign Up / Sign In to Unlock Tracker &amp; Full Report <ArrowRight className="w-4 h-4" />
              </Button>
            </div>
          </div>
        </main>
      </div>
    );
  }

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
              <h1 className="font-bold text-sm sm:text-base flex items-center gap-2 flex-wrap">
                {analysis.personal.displayName}&apos;s Final 15
                <span className="text-[10px] font-bold bg-primary/10 text-primary px-2 py-0.5 rounded-full">
                  {analysis.track} · {analysis.stream}
                </span>
              </h1>
              <p className="text-[11px] text-foreground/55 hidden sm:block">{report.headline}</p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <Button
              size="sm"
              variant="outline"
              onClick={async () => {
                const { exportFinal15ReportPdf } = await import("@/final15/exports");
                exportFinal15ReportPdf({ studentName: analysis.personal.displayName, analysis, report, generatedAt: attempt?.submitted_at });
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
        {isGuestMode && (
          <div className="bg-amber-50/90 border border-amber-200 rounded-2xl p-4 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
            <div className="space-y-0.5 text-xs text-amber-950">
              <p className="font-bold">Guest Mode Active · Saved in This Browser</p>
              <p className="text-amber-900/80">
                Sign in to the Designforge Student Portal anytime to sync across devices and unlock Exam Tracker 2027, Mock Tests &amp; Question Bank.
              </p>
            </div>
            <Button
              size="sm"
              onClick={() => setLocation("/portal/login?next=/student/final15")}
              className="text-xs font-bold bg-[#262626] hover:bg-black text-white shrink-0"
            >
              Sign In to Student Portal
            </Button>
          </div>
        )}
        {showWorkspaceTour && (
          <div className="bg-blue-50/90 border border-blue-200 rounded-2xl p-4 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
            <div className="space-y-1 text-xs text-blue-950">
              <p className="font-bold text-blue-900">Quick Guide to Your Final 15 Workspace</p>
              <p className="text-blue-900/80">
                1. Switch your <strong>Target Stream</strong> anytime on Overview · 2. Click <strong>Steps</strong> inside any Day task for micro-instructions &amp; 1-click Question Bank practice · 3. Download your watermarked PDF &amp; Excel tracker from <strong>Downloads</strong>.
              </p>
            </div>
            <Button
              size="sm"
              variant="outline"
              onClick={() => {
                setShowWorkspaceTour(false);
                localStorage.setItem("df_f15_workspace_tour_v1", "1");
              }}
              className="text-xs shrink-0 bg-white"
            >
              Got it
            </Button>
          </div>
        )}

        {/* TAB 1: VISUAL OVERVIEW */}
        {activeTab === "overview" && (
          <div className="space-y-6">
            {/* Hero Personality Archetype Card */}
            <div className="bg-gradient-to-br from-[#262626] via-[#2f2b2b] to-[#3f2323] text-white rounded-3xl p-6 shadow-sm space-y-4">
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div className="space-y-1.5">
                  <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider bg-white/10 text-amber-300 px-3 py-1 rounded-full">
                    <UserCheck className="w-3.5 h-3.5" /> Your Design Personality
                  </span>
                  <h2 className="text-2xl sm:text-3xl font-extrabold tracking-tight">
                    {report.personality.archetype_title}
                  </h2>
                  <p className="text-sm text-white/80 max-w-2xl leading-relaxed">
                    {report.personality.personal_note}
                  </p>
                </div>

                {/* Inline Target Stream Selector */}
                <div className="bg-white/10 border border-white/15 rounded-2xl p-3.5 min-w-[230px] space-y-1.5 shrink-0">
                  <label className="text-[10px] font-bold uppercase tracking-wider text-white/70 flex items-center gap-1.5">
                    <Compass className="w-3.5 h-3.5 text-amber-300" /> Target Stream Strategy
                  </label>
                  <div className="flex items-center gap-2">
                    <select
                      aria-label="Target Design Stream"
                      value={analysis.stream}
                      disabled={updatingStream}
                      onChange={(e) => handleChangeStream(e.target.value)}
                      className="w-full h-8 rounded-lg bg-white text-[#262626] text-xs font-bold px-2.5 outline-none"
                    >
                      {STREAM_CHOICES.map((st) => (
                        <option key={st} value={st}>
                          {st}
                        </option>
                      ))}
                    </select>
                    {updatingStream && <RefreshCw className="w-4 h-4 animate-spin text-amber-300 shrink-0" />}
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-3 pt-1">
                <div className="bg-white/10 rounded-2xl p-3.5 border border-white/10">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-300 block mb-1">Superpower</span>
                  <p className="text-xs text-white/90 leading-relaxed">{report.personality.superpower}</p>
                </div>
                <div className="bg-white/10 rounded-2xl p-3.5 border border-white/10">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-amber-300 block mb-1">Realistic Watch-Out</span>
                  <p className="text-xs text-white/90 leading-relaxed">{report.personality.watch_out}</p>
                </div>
                <div className="bg-white/10 rounded-2xl p-3.5 border border-white/10">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-rose-300 block mb-1">Your 15-Day Edge</span>
                  <p className="text-xs text-white/90 leading-relaxed">{report.personality.motivating_edge}</p>
                </div>
              </div>
            </div>

            {/* Focus Batch Exclusive: Improve Plan with Evaluation Data */}
            <div className="bg-white border border-black/10 rounded-2xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-xs">
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs font-extrabold text-[#262626]">
                    Calibrate with Portal Evaluations &amp; Mocks
                  </span>
                  <span
                    className={`text-[10px] font-extrabold uppercase tracking-wider px-2 py-0.5 rounded-full inline-flex items-center gap-1 ${
                      isFocusBatch
                        ? "bg-amber-100 text-amber-900 border border-amber-200"
                        : "bg-slate-100 text-slate-600 border border-slate-200"
                    }`}
                  >
                    {!isFocusBatch && <Lock className="w-2.5 h-2.5" />}
                    Focus Batch Exclusive
                  </span>
                </div>
                <p className="text-xs text-foreground/65 max-w-2xl">
                  {isFocusBatch
                    ? analysis.mockEvidence?.lastSyncedAt
                      ? `Last synced ${analysis.mockEvidence.totalMockAttempts} mock(s) and ${analysis.mockEvidence.partBCount} Part B rubric evaluation(s). Re-sync anytime as new mentor evaluations arrive.`
                      : "Pull your live Part A mock scores and 5-axis Part B mentor rubric evaluations to sharpen your upcoming daily briefs."
                    : "Available for Focus Batch students with mentor-evaluated Part B rubrics and mock analytics."}
                </p>
              </div>
              <Button
                type="button"
                size="sm"
                disabled={!isFocusBatch || improvingWithEval}
                onClick={handleImproveWithEvaluation}
                className={`shrink-0 gap-1.5 text-xs font-bold ${
                  isFocusBatch
                    ? "bg-[#262626] hover:bg-black text-white"
                    : "bg-slate-100 text-slate-400 border border-slate-200 cursor-not-allowed hover:bg-slate-100"
                }`}
              >
                {improvingWithEval ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" /> Calibrating Plan...
                  </>
                ) : isFocusBatch ? (
                  <>
                    <Sparkles className="w-3.5 h-3.5 text-amber-300" /> Improve Plan with My Evaluation Data
                  </>
                ) : (
                  <>
                    <Lock className="w-3.5 h-3.5" /> Improve Plan with My Evaluation Data
                  </>
                )}
              </Button>
            </div>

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

            {/* Today's Focus Quick-Action Card */}
            {activeDay && (
              <div className="bg-white border border-black/10 rounded-2xl p-5 space-y-3 shadow-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <span className="text-[10px] font-bold uppercase tracking-wider text-primary">{activeDay.phase}</span>
                    <h2 className="font-bold text-base">
                      Today&apos;s Focus · Day {activeDay.day_number} ({activeDay.plan_date})
                    </h2>
                  </div>
                  <Button size="sm" variant="outline" onClick={() => setActiveTab("tracker")} className="text-xs">
                    Open Full Tracker <ArrowRight className="w-3.5 h-3.5 ml-1" />
                  </Button>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                  {activeDay.tasks.slice(0, 2).map((t) => {
                    const done = (activeDay.completed_task_ids || []).includes(t.id);
                    return (
                      <div key={t.id} className={`p-3 rounded-xl border flex items-start gap-2.5 ${done ? "bg-emerald-50/70 border-emerald-200" : "bg-[#FAFAFA] border-black/10"}`}>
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
                          className="mt-1 w-4 h-4 accent-primary"
                        />
                        <div className="flex-1 min-w-0">
                          <p className={`text-xs font-bold ${done ? "line-through text-foreground/50" : "text-[#262626]"}`}>{t.title}</p>
                          <p className="text-[11px] text-foreground/60 mt-0.5">{t.duration_minutes}m · {t.success_criterion}</p>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Radar Chart + Top 2 Priorities */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              <div className="lg:col-span-6 bg-white border border-black/10 rounded-2xl p-5">
                <h2 className="font-bold text-sm mb-2">8-Skill Readiness Map</h2>
                <div className="h-64 w-full">
                  <Suspense fallback={<div className="h-full flex items-center justify-center text-xs text-foreground/40">Loading chart...</div>}>
                    <Final15RadarChart data={radarData} />
                  </Suspense>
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
                  onClick={() =>
                    launchQuestionBank({
                      stream: analysis.stream !== "Open / Exploring multiple" ? analysis.stream : undefined,
                      part: "B",
                      level: analysis.track,
                    })
                  }
                  className="gap-1.5 text-xs"
                >
                  <BookOpen className="w-3.5 h-3.5" /> Practice {analysis.stream} in Question Bank
                </Button>
              </div>
            ))}
          </div>
        )}

        {/* TAB 4: 15-DAY TRACKER (Expandable micro-steps + 1-click Practice Now) */}
        {activeTab === "tracker" && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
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

            {activeDay && (
              <div className="lg:col-span-8 bg-white border border-black/10 rounded-2xl p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-black/5 pb-3">
                  <div>
                    <span className="text-[11px] font-bold uppercase tracking-wider text-primary">{activeDay.phase}</span>
                    <h2 className="text-lg font-bold">Day {activeDay.day_number} · {activeDay.plan_date}</h2>
                    {activeDay.focus_note && (
                      <p className="text-xs text-foreground/65 mt-0.5">{activeDay.focus_note}</p>
                    )}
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
                  <div className="space-y-3">
                    {(() => {
                      const firstIncompleteId = activeDay.tasks.find(
                        (task) => !(activeDay.completed_task_ids || []).includes(task.id)
                      )?.id;
                      return activeDay.tasks.map((t, tIdx) => {
                        const done = (activeDay.completed_task_ids || []).includes(t.id);
                        const isExpanded =
                          expandedTaskIds[t.id] !== undefined
                            ? expandedTaskIds[t.id]
                            : t.id === firstIncompleteId;
                        const stepBadge =
                          t.step_label ||
                          (t.kind === "maintenance"
                            ? "Step 1 · Warm-Up"
                            : t.kind === "primary"
                            ? "Step 2 · Main Studio Brief"
                            : t.kind === "secondary"
                            ? "Step 3 · Support / Audit"
                            : `Step ${tIdx + 1} · Wrap-Up`);
                        return (
                          <div
                            key={t.id}
                            className={`rounded-xl border transition-colors ${
                              done
                                ? "bg-emerald-50/70 border-emerald-200"
                                : t.id === firstIncompleteId
                                ? "bg-white border-primary/35 shadow-xs"
                                : "bg-[#FAFAFA] border-black/10"
                            }`}
                          >
                            <div className="flex items-start gap-3 p-3.5 sm:p-4">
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
                                className="mt-1 w-4 h-4 accent-primary cursor-pointer"
                              />
                              <div className="flex-1 min-w-0">
                                <div className="flex flex-wrap items-center justify-between gap-2 mb-1">
                                  <span
                                    className={`text-[10px] font-extrabold uppercase tracking-wider px-2 py-0.5 rounded-full ${
                                      t.kind === "primary"
                                        ? "bg-primary/10 text-primary"
                                        : t.kind === "maintenance"
                                        ? "bg-blue-50 text-blue-700"
                                        : t.kind === "secondary"
                                        ? "bg-amber-50 text-amber-800"
                                        : "bg-slate-100 text-slate-700"
                                    }`}
                                  >
                                    {stepBadge}
                                  </span>
                                  <div className="flex items-center gap-2 shrink-0">
                                    <span className="text-xs font-semibold text-foreground/60 flex items-center gap-1">
                                      <Clock className="w-3 h-3" /> {t.duration_minutes}m
                                    </span>
                                    {(t.instructions?.length || t.question_bank_filter) && (
                                      <button
                                        type="button"
                                        onClick={() => setExpandedTaskIds((prev) => ({ ...prev, [t.id]: !isExpanded }))}
                                        className="text-xs font-bold text-primary flex items-center gap-0.5 hover:underline"
                                      >
                                        {isExpanded ? <>Hide guide <ChevronUp className="w-3.5 h-3.5" /></> : <>How to do this <ChevronDown className="w-3.5 h-3.5" /></>}
                                      </button>
                                    )}
                                  </div>
                                </div>
                                <p className={`text-sm font-bold leading-snug ${done ? "line-through text-foreground/50" : "text-[#262626]"}`}>
                                  {t.title}
                                </p>
                                {t.why_this_matters && (
                                  <p className="text-xs text-foreground/75 mt-1 leading-relaxed">
                                    <strong className="text-[#262626]">Why this step:</strong> {t.why_this_matters}
                                  </p>
                                )}
                                <p className="text-xs text-foreground/65 mt-1">
                                  <strong className="text-emerald-700">Done when:</strong> {t.success_criterion}
                                </p>

                                {isExpanded && (
                                  <div className="mt-3 pt-3 border-t border-black/5 space-y-2.5 text-xs">
                                    {t.instructions && t.instructions.length > 0 && (
                                      <div className="space-y-1">
                                        <p className="text-[11px] font-bold uppercase tracking-wider text-foreground/50">
                                          Step-by-step instructions
                                        </p>
                                        <ol className="list-decimal pl-4 space-y-1 text-[#262626]">
                                          {t.instructions.map((step, sIdx) => (
                                            <li key={sIdx}>{step}</li>
                                          ))}
                                        </ol>
                                      </div>
                                    )}
                                    {t.materials && t.materials.length > 0 && (
                                      <div className="flex flex-wrap items-center gap-1.5">
                                        <span className="text-[10px] font-bold uppercase tracking-wider text-foreground/50 mr-1">
                                          Keep ready:
                                        </span>
                                        {t.materials.map((mat) => (
                                          <span key={mat} className="bg-white border border-black/10 px-2 py-0.5 rounded-md text-[10px] font-semibold">
                                            {mat}
                                          </span>
                                        ))}
                                      </div>
                                    )}
                                    {t.question_bank_filter && (
                                      <Button
                                        type="button"
                                        size="sm"
                                        variant="outline"
                                        onClick={() => launchQuestionBank(t.question_bank_filter)}
                                        className="h-7 text-xs gap-1.5"
                                      >
                                        <BookOpen className="w-3 h-3" /> Practice Now in Question Bank
                                      </Button>
                                    )}
                                  </div>
                                )}
                              </div>
                            </div>
                          </div>
                        );
                      });
                    })()}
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
                    <label className="text-xs font-bold text-foreground/60 block mb-1">
                      Mistake / Session Reflection
                    </label>
                    <Input
                      value={activeDay.reflection || ""}
                      onChange={(e) => updateTrackerDay(activeDay.day_number, { reflection: e.target.value })}
                      placeholder={activeDay.reflection_prompt || "1 mistake caught or takeaway from today..."}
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
                Includes your Design Personality card, 8-skill bar chart, Strengths vs Gaps, Immediate Exercises, and Exam-Day Playbook.
              </p>
              <Button
                onClick={async () => {
                  const { exportFinal15ReportPdf } = await import("@/final15/exports");
                  exportFinal15ReportPdf({ studentName: analysis.personal.displayName, analysis, report, generatedAt: attempt?.submitted_at });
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
                onClick={async () => {
                  const { exportFinal15TrackerPdf } = await import("@/final15/exports");
                  const completedMap: Record<number, string[]> = {};
                  trackerDays.forEach((d) => {
                    completedMap[d.day_number] = d.completed_task_ids || [];
                  });
                  exportFinal15TrackerPdf({ studentName: analysis.personal.displayName, track: analysis.track, days: trackerDays, completedMap });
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
                onClick={async () => {
                  const { exportFinal15TrackerXlsx } = await import("@/final15/exports");
                  exportFinal15TrackerXlsx({ studentName: analysis.personal.displayName, analysis, days: trackerDays });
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
