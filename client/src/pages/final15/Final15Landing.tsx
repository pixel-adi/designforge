import { useEffect, useState } from "react";
import { useLocation } from "wouter";
import { supabase } from "@/lib/supabaseClient";
import { Navbar } from "@/components/navbar";
import { Footer } from "@/components/footer";
import { Final15GuestModal } from "@/components/final15-guest-modal";
import { Button } from "@/components/ui/button";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import {
  ArrowRight,
  BarChart3,
  BookOpen,
  Calendar,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Compass,
  FileDown,
  Layers,
  PenTool,
  ShieldCheck,
  Sparkles,
  Target,
} from "lucide-react";

const FAQS = [
  {
    q: "Is Designforge Final 15 really free?",
    a: "Yes. Your diagnostic, Design Personality, 8-skill readiness brief, 15-day 4-step tracker, and PDF/Excel downloads are completely free—no paywall.",
  },
  {
    q: "Do I need a Student Portal account to use it?",
    a: "No! You can enter your name, phone, and email to start immediately without logging in. If you already have a portal account, sign in to sync across devices.",
  },
  {
    q: "How are B.Des and M.Des diagnostics different?",
    a: "B.Des branches into perspective, human poses, storyboarding, object redesign, and spatial aptitude. M.Des branches into systems framing, trade-offs, and visual communication.",
  },
  {
    q: "Does this predict my NID rank or selection probability?",
    a: "No. Final 15 measures your current preparation signals and builds a realistic 15-day improvement routine; it never fabricates rank predictions.",
  },
];

export default function Final15Landing() {
  const [, setLocation] = useLocation();
  const [isSignedIn, setIsSignedIn] = useState(false);
  const [guestModalOpen, setGuestModalOpen] = useState(false);

  useEffect(() => {
    document.title = "Designforge Final 15 — 15 Days. A Plan That's Actually Yours.";

    const params = new URLSearchParams(window.location.search);
    const utmSource = params.get("utm_source");
    const utmCampaign = params.get("utm_campaign");
    if (utmSource) sessionStorage.setItem("df_f15_utm_source", utmSource);
    if (utmCampaign) sessionStorage.setItem("df_f15_utm_campaign", utmCampaign);

    supabase.auth.getSession().then(({ data: { session } }) => {
      setIsSignedIn(Boolean(session?.user));
    });

    supabase
      .from("final15_events")
      .insert({
        event_type: "landing_visit",
        utm_source: utmSource,
        utm_campaign: utmCampaign,
        metadata: { path: window.location.pathname },
      })
      .then(() => {});
  }, []);

  const handleStart = async () => {
    const utmSource = sessionStorage.getItem("df_f15_utm_source");
    const utmCampaign = sessionStorage.getItem("df_f15_utm_campaign");
    supabase
      .from("final15_events")
      .insert({
        event_type: "cta_start_click",
        utm_source: utmSource,
        utm_campaign: utmCampaign,
      })
      .then(() => {});

    if (isSignedIn) {
      setLocation("/student/final15");
    } else {
      setGuestModalOpen(true);
    }
  };

  return (
    <div className="min-h-screen bg-background text-foreground font-sans flex flex-col">
      <Navbar />
      <Final15GuestModal open={guestModalOpen} onOpenChange={setGuestModalOpen} />

      <main className="flex-1">
        {/* 1. Hero + Sample Preview */}
        <section className="container mx-auto px-4 sm:px-6 lg:px-10 pt-10 pb-14 grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
          <div className="lg:col-span-6 space-y-4">
            <span className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-wider px-3 py-1 rounded-full bg-primary/10 text-primary">
              <Sparkles className="w-3.5 h-3.5" /> Free Tool · NID DAT Prelims (20 Dec 2026)
            </span>
            <h1 className="text-4xl sm:text-5xl font-extrabold tracking-tight text-foreground leading-[1.08]">
              15 days. A plan that&apos;s actually yours.
            </h1>
            <p className="text-base text-foreground/70 leading-relaxed max-w-xl">
              Stop following generic timetables. Take the full 12-minute diagnostic free, then sign in on the Student Portal to unlock your Design Personality, 8-skill map, and 15-day 4-step tracker.
            </p>
            <div className="flex flex-wrap items-center gap-3 pt-1">
              <Button
                size="lg"
                onClick={handleStart}
                onMouseEnter={() => {
                  import("./Final15Workspace");
                }}
                onFocus={() => {
                  import("./Final15Workspace");
                }}
                className="rounded-full bg-primary hover:bg-primary/90 text-white font-bold h-12 px-7 gap-2 shadow-[0_4px_14px_0_rgb(255,107,107,0.35)]"
              >
                Start Free Without Login <ArrowRight className="w-4 h-4" />
              </Button>
              <Button
                size="lg"
                variant="outline"
                onClick={() => setLocation(isSignedIn ? "/student/final15" : "/portal/login?next=/student/final15")}
                className="rounded-full h-12 px-6 border-black/15 font-semibold"
              >
                {isSignedIn ? "Open My Dashboard" : "Sign In to Portal"}
              </Button>
            </div>
            <p className="text-xs text-foreground/55 flex items-center gap-1.5">
              <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0" /> 12-min guided check · B.Des &amp; M.Des · PDF &amp; Excel included
            </p>
          </div>

          <div className="lg:col-span-6 bg-white border border-black/10 rounded-3xl p-5 sm:p-6 shadow-sm space-y-4">
            <div className="flex items-center justify-between border-b border-black/5 pb-3">
              <div>
                <p className="text-[11px] font-bold uppercase tracking-wider text-primary">Sample Output Preview</p>
                <p className="text-sm font-bold text-foreground">8-Skill Standing &amp; 4-Step Daily Session</p>
              </div>
              <span className="text-[11px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200 px-2.5 py-0.5 rounded-full">
                Tailored to 90m/day
              </span>
            </div>
            <div className="space-y-2.5">
              {[
                { name: "Visual communication", score: 74, color: "bg-emerald-500" },
                { name: "Analytical / spatial reasoning", score: 62, color: "bg-blue-500" },
                { name: "Idea generation", score: 44, color: "bg-amber-500" },
                { name: "Time & completion", score: 38, color: "bg-rose-500" },
              ].map((s) => (
                <div key={s.name} className="space-y-1">
                  <div className="flex justify-between text-xs font-semibold">
                    <span>{s.name}</span>
                    <span className="text-foreground/60">{s.score} / 90</span>
                  </div>
                  <div className="h-2 rounded-full bg-black/5 overflow-hidden">
                    <div className={`h-full rounded-full ${s.color}`} style={{ width: `${(s.score / 90) * 100}%` }} />
                  </div>
                </div>
              ))}
            </div>
            <div className="grid grid-cols-5 gap-1.5 pt-1">
              {["D1–3\nDiagnose", "D4–7\nBuild", "D8–10\nIntegrate", "D11–13\nRehearse", "D14–15\nCalm"].map((p, idx) => (
                <div
                  key={p}
                  className={`rounded-xl p-2 text-center text-[10px] font-bold whitespace-pre-line border ${
                    idx === 0 ? "bg-primary/10 border-primary/30 text-primary" : "bg-background border-black/5 text-foreground/70"
                  }`}
                >
                  {p}
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* 2. How It Works (Concise 3 Steps) */}
        <section className="bg-white border-y border-black/5 py-12">
          <div className="container mx-auto px-4 sm:px-6 lg:px-10 space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2">
              <div>
                <h2 className="text-2xl sm:text-3xl font-extrabold tracking-tight">How Final 15 works</h2>
                <p className="text-sm text-foreground/65 mt-1">
                  Built around your real daily hours and tough-day backup mode—zero generic fluff.
                </p>
              </div>
              <div className="flex flex-wrap gap-2 text-xs font-bold">
                <span className="px-3 py-1 rounded-full bg-blue-50 text-blue-700 border border-blue-200">B.Des Track</span>
                <span className="px-3 py-1 rounded-full bg-purple-50 text-purple-700 border border-purple-200">M.Des Track</span>
              </div>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {[
                { step: "01 · Assess", icon: Compass, title: "12-Min Adaptive Diagnostic", desc: "Measures skills, timing habits, and daily constraints without penalizing busy schedules." },
                { step: "02 · Understand", icon: BarChart3, title: "Design Personality & 8-Skill Map", desc: "Separates what's working from your top 2 score-costing bottlenecks." },
                { step: "03 · Execute", icon: Calendar, title: "4-Step Daily Studio Flow", desc: "Warm-Up → Main Studio Brief → Support Audit → Wrap-Up, plus PDF & Excel downloads." },
              ].map((c) => (
                <div key={c.step} className="bg-background border border-black/10 rounded-2xl p-5 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-extrabold text-primary uppercase tracking-wider">{c.step}</span>
                    <c.icon className="w-4 h-4 text-primary" />
                  </div>
                  <h3 className="font-bold text-base">{c.title}</h3>
                  <p className="text-xs sm:text-sm text-foreground/65 leading-relaxed">{c.desc}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* 3. What Else You Can Do on the Designforge Student Portal */}
        <section className="container mx-auto px-4 sm:px-6 lg:px-10 py-12 space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <span className="text-xs font-bold uppercase tracking-wider text-primary">Bonus · Optional Student Portal</span>
              <h2 className="text-2xl sm:text-3xl font-extrabold tracking-tight mt-1">
                What else you unlock inside the Student Portal
              </h2>
            </div>
            <Button
              variant="outline"
              onClick={() => setLocation("/portal/login?next=/student/final15")}
              className="rounded-full border-black/15 font-semibold shrink-0"
            >
              Open Student Portal <ArrowRight className="w-4 h-4 ml-1.5" />
            </Button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {[
              { icon: Calendar, title: "Exam Tracker 2027", desc: "Full multi-exam roadmap for NID, UCEED, NIFT & CEED with weekly streaks." },
              { icon: ClipboardCheck, title: "Mocks & Part B Rubrics", desc: "Timed full mock tests with 5-axis Part B evaluations (Focus Batch)." },
              { icon: BookOpen, title: "Design Question Bank", desc: "Stream-filtered Part A & Part B prompts linked directly from your daily tasks." },
              { icon: PenTool, title: "Best Sketches & Error Ledger", desc: "Study peer reference sheets and log recurring exam-hall mistakes." },
            ].map((p) => (
              <div key={p.title} className="bg-white border border-black/10 rounded-2xl p-4 space-y-2">
                <p.icon className="w-5 h-5 text-primary" />
                <h3 className="font-bold text-sm">{p.title}</h3>
                <p className="text-xs text-foreground/65 leading-relaxed">{p.desc}</p>
              </div>
            ))}
          </div>
        </section>

        {/* 4. Concise FAQ + Final CTA */}
        <section className="bg-white border-t border-black/5 py-12">
          <div className="container mx-auto px-4 sm:px-6 lg:px-10 max-w-4xl space-y-8">
            <div>
              <h2 className="text-2xl font-extrabold mb-4">Quick Answers</h2>
              <Accordion type="single" collapsible className="bg-background border border-black/10 rounded-2xl px-4">
                {FAQS.map((f, idx) => (
                  <AccordionItem key={idx} value={`faq-${idx}`}>
                    <AccordionTrigger className="text-sm font-semibold text-left">{f.q}</AccordionTrigger>
                    <AccordionContent className="text-xs sm:text-sm text-foreground/70">{f.a}</AccordionContent>
                  </AccordionItem>
                ))}
              </Accordion>
            </div>

            <div className="bg-[#262626] text-white rounded-3xl p-7 sm:p-8 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
              <div className="space-y-1">
                <h2 className="text-xl sm:text-2xl font-extrabold">Ready for a calm, clear 15-day plan?</h2>
                <p className="text-xs sm:text-sm text-white/75">
                  Start free in 30 seconds without login, or sign in to sync across devices.
                </p>
              </div>
              <Button
                size="lg"
                onClick={handleStart}
                className="rounded-full bg-primary hover:bg-primary/90 text-white font-bold h-11 px-7 shrink-0"
              >
                Start Free Assessment
              </Button>
            </div>
          </div>
        </section>
      </main>

      <Footer />
    </div>
  );
}
