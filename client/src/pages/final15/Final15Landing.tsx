import { useEffect, useState } from "react";
import { Link, useLocation } from "wouter";
import { supabase } from "@/lib/supabaseClient";
import { Button } from "@/components/ui/button";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import logoImg from "@assets/DF_BLACK_RED_1773094379878.png";
import {
  ArrowRight,
  BarChart3,
  Calendar,
  CheckCircle2,
  Clock,
  Compass,
  FileDown,
  Layers,
  ShieldCheck,
  Sparkles,
  Target,
} from "lucide-react";

const FAQS = [
  {
    q: "Is Designforge Final 15 really free?",
    a: "Yes. Your diagnostic, personalised 8-skill readiness brief, 15-day daily tracker, and PDF/Excel downloads are completely free—with no paywalled core recommendations.",
  },
  {
    q: "How long does the diagnostic take?",
    a: "About 12–15 minutes. Answers autosave as a draft, so you can pause and resume without losing progress.",
  },
  {
    q: "Does it adjust for school, college, or job schedules?",
    a: "Yes. Your weekday/weekend hours and optional personal-context answers adjust daily workloads and give you a realistic backup block for tough days—without penalising your skill scores.",
  },
  {
    q: "How are B.Des and M.Des diagnostics different?",
    a: "Selecting B.Des branches into perspective, human poses, storyboarding, object redesign, and spatial aptitude. Selecting M.Des branches into root-cause framing, stakeholder systems, trade-offs, and applied communication.",
  },
  {
    q: "Does this predict my NID rank or selection probability?",
    a: "No. Final 15 measures your current preparation signals and builds a realistic 15-day improvement routine; it never fabricates rank predictions.",
  },
];

export default function Final15Landing() {
  const [, setLocation] = useLocation();
  const [isSignedIn, setIsSignedIn] = useState(false);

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
      setLocation("/portal/login?next=/student/final15");
    }
  };

  return (
    <div className="min-h-screen bg-[#FAFAFA] text-[#262626]">
      {/* Top Bar */}
      <header className="sticky top-0 z-30 bg-white/90 backdrop-blur-md border-b border-black/5">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          <Link href="/" className="flex items-center gap-2.5">
            <img src={logoImg} alt="Designforge" className="h-8" />
          </Link>
          <div className="flex items-center gap-3">
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setLocation(isSignedIn ? "/student/final15" : "/portal/login?next=/student/final15")}
              className="text-xs sm:text-sm font-semibold"
            >
              {isSignedIn ? "Open My Final 15" : "Already registered? Sign In"}
            </Button>
            <Button size="sm" onClick={handleStart} className="bg-primary hover:bg-primary/90 text-white font-semibold gap-1.5">
              Start Free <ArrowRight className="w-3.5 h-3.5" />
            </Button>
          </div>
        </div>
      </header>

      <main>
        {/* 1. Hero + Authentic Visual Preview */}
        <section className="max-w-6xl mx-auto px-4 sm:px-6 pt-12 pb-16 grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
          <div className="lg:col-span-6 space-y-5">
            <span className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-wider px-3 py-1 rounded-full bg-primary/10 text-primary">
              <Sparkles className="w-3.5 h-3.5" /> NID DAT 2027 · B.Des &amp; M.Des · Free Preparation Diagnostic
            </span>
            <h1 className="text-4xl sm:text-5xl font-extrabold tracking-tight text-[#1F1F1F] leading-[1.08]">
              15 days. A plan that&apos;s actually yours.
            </h1>
            <p className="text-base sm:text-lg text-foreground/70 leading-relaxed">
              You don&apos;t need more random practice. Discover what&apos;s working, what&apos;s holding you back, and
              exactly what to improve before NID DAT Prelims (20 December 2026).
            </p>
            <div className="flex flex-wrap items-center gap-3 pt-2">
              <Button
                size="lg"
                onClick={handleStart}
                onMouseEnter={() => {
                  import("./Final15Workspace");
                }}
                onFocus={() => {
                  import("./Final15Workspace");
                }}
                className="bg-primary hover:bg-primary/90 text-white font-bold h-12 px-6 gap-2 shadow-md shadow-primary/20"
              >
                Start My Free Assessment <ArrowRight className="w-4 h-4" />
              </Button>
              <Button
                size="lg"
                variant="outline"
                onClick={() => setLocation(isSignedIn ? "/student/final15" : "/portal/login?next=/student/final15")}
                className="h-12 px-5 font-semibold"
              >
                {isSignedIn ? "Go to My Dashboard" : "Already registered? Sign In"}
              </Button>
            </div>
            <p className="text-xs text-foreground/50 flex items-center gap-1.5">
              <ShieldCheck className="w-4 h-4 text-emerald-600" /> 12–15 min guided diagnostic · Drafts autosave · PDF &amp; Excel exports included
            </p>
          </div>

          {/* Visual Sample Preview Card */}
          <div className="lg:col-span-6 bg-white border border-black/10 rounded-3xl p-5 sm:p-6 shadow-sm space-y-4">
            <div className="flex items-center justify-between border-b border-black/5 pb-3">
              <div>
                <p className="text-[11px] font-bold uppercase tracking-wider text-primary">Sample Output Preview</p>
                <p className="text-sm font-bold text-[#262626]">8-Skill Standing &amp; 15-Day Schedule</p>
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
            <div className="grid grid-cols-5 gap-1.5 pt-2">
              {["D1–3\nDiagnose", "D4–7\nBuild", "D8–10\nIntegrate", "D11–13\nRehearse", "D14–15\nCalm"].map((p, idx) => (
                <div key={p} className={`rounded-xl p-2 text-center text-[10px] font-bold whitespace-pre-line border ${idx === 0 ? "bg-primary/10 border-primary/30 text-primary" : "bg-[#F8F9FA] border-black/5 text-foreground/70"}`}>
                  {p}
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* 2. Why Generic Schedules Fail & 3. Assess -> Understand -> Improve */}
        <section className="bg-white border-y border-black/5 py-14">
          <div className="max-w-6xl mx-auto px-4 sm:px-6 space-y-10">
            <div className="max-w-2xl">
              <h2 className="text-2xl sm:text-3xl font-bold tracking-tight">Why generic 15-day timetables fail</h2>
              <p className="text-sm sm:text-base text-foreground/65 mt-2">
                A student losing marks because of incomplete answers needs pacing checkpoints—not another shading tutorial. Final 15 isolates your exact bottlenecks and fits them into your real daily hours.
              </p>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
              {[
                { step: "01 · Assess", icon: Compass, title: "39-Question Adaptive Diagnostic", desc: "Covers skills, thinking patterns, exam execution, and optional personal constraints without penalty." },
                { step: "02 · Understand", icon: BarChart3, title: "Verified Visual Breakdown", desc: "8-skill readiness scoring paired with structured insights separating skill gaps from timing habits." },
                { step: "03 · Improve", icon: Calendar, title: "Persistent 15-Day Tracker", desc: "Dated daily tasks, backup blocks for tough days, Days 5/10/13 check-ins, and PDF/XLSX downloads." },
              ].map((c) => (
                <div key={c.step} className="bg-[#FAFAFA] border border-black/10 rounded-2xl p-5 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-extrabold text-primary uppercase tracking-wider">{c.step}</span>
                    <c.icon className="w-5 h-5 text-primary" />
                  </div>
                  <h3 className="font-bold text-base">{c.title}</h3>
                  <p className="text-xs sm:text-sm text-foreground/65 leading-relaxed">{c.desc}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* 4, 5, 6. B.Des vs M.Des & Personal Circumstances */}
        <section className="max-w-6xl mx-auto px-4 sm:px-6 py-14 grid grid-cols-1 md:grid-cols-2 gap-6">
          <div className="bg-white border border-black/10 rounded-2xl p-6 space-y-3">
            <span className="text-xs font-bold uppercase tracking-wider text-blue-700 bg-blue-50 px-2.5 py-1 rounded-full">B.Des Track</span>
            <h3 className="text-xl font-bold">Visual Storytelling &amp; Rapid Product Ideation</h3>
            <p className="text-sm text-foreground/65 leading-relaxed">
              Targets low-viewpoint scenes, human gesture &amp; posture, 6-frame continuity, functional object redesign, and paper-folding/cube spatial reasoning.
            </p>
          </div>
          <div className="bg-white border border-black/10 rounded-2xl p-6 space-y-3">
            <span className="text-xs font-bold uppercase tracking-wider text-purple-700 bg-purple-50 px-2.5 py-1 rounded-full">M.Des Track</span>
            <h3 className="text-xl font-bold">Systems Framing &amp; Visual Communication</h3>
            <p className="text-sm text-foreground/65 leading-relaxed">
              Targets root-cause analysis, stakeholder mapping, concept trade-off matrices, mechanism cutaways, and replacing long prose with scannable diagrams.
            </p>
          </div>
          <div className="md:col-span-2 bg-emerald-50/60 border border-emerald-200 rounded-2xl p-6 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
            <div className="space-y-1">
              <h3 className="font-bold text-base flex items-center gap-2 text-emerald-950">
                <Clock className="w-4 h-4 text-emerald-700" /> Adapts to school, work &amp; energy—never penalizes you
              </h3>
              <p className="text-xs sm:text-sm text-emerald-900/80">
                Every day includes a realistic 10–45 minute backup task and an if–then disruption strategy so one busy evening never derails your remaining days.
              </p>
            </div>
            <Button onClick={handleStart} className="bg-emerald-700 hover:bg-emerald-800 text-white shrink-0 font-semibold">
              Build My Plan
            </Button>
          </div>
        </section>

        {/* 7 & 8. What's Included + FAQs */}
        <section className="bg-white border-t border-black/5 py-14">
          <div className="max-w-4xl mx-auto px-4 sm:px-6 space-y-8">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-center">
              {[
                { icon: Target, label: "Top-2 Priorities" },
                { icon: Layers, label: "8-Skill Visual Map" },
                { icon: CheckCircle2, label: "15-Day Checklists" },
                { icon: FileDown, label: "PDF & XLSX Exports" },
              ].map((item) => (
                <div key={item.label} className="p-4 rounded-2xl bg-[#FAFAFA] border border-black/10 flex flex-col items-center gap-2">
                  <item.icon className="w-5 h-5 text-primary" />
                  <span className="text-xs font-bold">{item.label}</span>
                </div>
              ))}
            </div>

            <div>
              <h2 className="text-2xl font-bold mb-4">Frequently Asked Questions</h2>
              <Accordion type="single" collapsible className="bg-[#FAFAFA] border border-black/10 rounded-2xl px-4">
                {FAQS.map((f, idx) => (
                  <AccordionItem key={idx} value={`faq-${idx}`}>
                    <AccordionTrigger className="text-sm font-semibold text-left">{f.q}</AccordionTrigger>
                    <AccordionContent className="text-xs sm:text-sm text-foreground/70">{f.a}</AccordionContent>
                  </AccordionItem>
                ))}
              </Accordion>
            </div>

            {/* Final CTA */}
            <div className="bg-[#262626] text-white rounded-3xl p-8 text-center space-y-4">
              <h2 className="text-2xl sm:text-3xl font-extrabold">Ready to see where you stand?</h2>
              <p className="text-sm text-white/75 max-w-lg mx-auto">
                Take the free diagnostic once, get your visual readiness brief, and follow a calm, structured 15-day plan.
              </p>
              <Button size="lg" onClick={handleStart} className="bg-primary hover:bg-primary/90 text-white font-bold h-12 px-8">
                Start My Free Assessment
              </Button>
            </div>
          </div>
        </section>
      </main>

      {/* Footer */}
      <footer className="border-t border-black/10 bg-white py-8 text-center text-xs text-foreground/60 space-y-2 px-4">
        <div className="flex items-center justify-center gap-4 font-medium">
          <Link href="/privacy" className="hover:text-foreground">Privacy Policy</Link>
          <Link href="/terms" className="hover:text-foreground">Terms of Service</Link>
          <Link href="/portal/login" className="hover:text-foreground">Student Portal</Link>
        </div>
        <p className="max-w-2xl mx-auto">
          Designforge is an independent design preparation platform and is not officially affiliated with NID. Final 15 uses evidence-informed study strategies and does not forecast exam ranks.
        </p>
      </footer>
    </div>
  );
}
