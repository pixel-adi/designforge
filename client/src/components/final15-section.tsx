import { Link } from "wouter";
import { Button } from "@/components/ui/button";
import { ArrowRight, Calendar, CheckCircle2, Compass, FileDown, Layers, Sparkles } from "lucide-react";

export function Final15Section() {
  return (
    <section className="py-16 md:py-20 bg-white border-y border-black/5">
      <div className="container mx-auto px-4 sm:px-6 lg:px-10">
        <div className="bg-background border border-black/10 rounded-3xl p-6 sm:p-10 lg:p-12 grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
          <div className="lg:col-span-7 space-y-4">
            <span className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-wider px-3 py-1 rounded-full bg-primary/10 text-primary">
              <Sparkles className="w-3.5 h-3.5" /> Free Tool · NID DAT Prelims (20 Dec 2026)
            </span>
            <h2 className="text-3xl sm:text-4xl font-extrabold tracking-tight text-foreground leading-tight">
              Final 15: Stop following generic 15-day timetables.
            </h2>
            <p className="text-sm sm:text-base text-foreground/70 max-w-xl leading-relaxed">
              Answer a 12-minute diagnostic to discover your Design Personality, 8-skill readiness map, and a day-by-day 4-step studio session plan tailored to your stream and hours.
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs sm:text-sm text-foreground/80 pt-1">
              <div className="flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                <span>Works with or without portal login</span>
              </div>
              <div className="flex items-center gap-2">
                <FileDown className="w-4 h-4 text-primary shrink-0" />
                <span>Free Readiness PDF &amp; Excel Tracker</span>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-3 pt-2">
              <Button asChild className="rounded-full h-11 px-7 bg-primary hover:bg-primary/90 text-white font-bold shadow-[0_4px_14px_0_rgb(255,107,107,0.35)]">
                <Link href="/final15">
                  Try Final 15 Free <ArrowRight className="w-4 h-4 ml-1.5" />
                </Link>
              </Button>
              <Button variant="outline" asChild className="rounded-full h-11 px-6 border-black/15 font-semibold">
                <Link href="/portal/login?next=/student/final15">Sign in to Portal</Link>
              </Button>
            </div>
          </div>

          <div className="lg:col-span-5 bg-white border border-black/10 rounded-2xl p-5 space-y-3 shadow-xs">
            <p className="text-[11px] font-bold uppercase tracking-wider text-primary">
              Inside Final 15 + Student Portal
            </p>
            <div className="space-y-2.5 text-xs">
              {[
                { icon: Compass, title: "Design Personality & 8-Skill Map", sub: "Pinpoints your top 2 bottlenecks without rank hype" },
                { icon: Calendar, title: "4-Step Daily Studio Session", sub: "Warm-Up → Main Brief → Support Audit → Wrap-Up" },
                { icon: Layers, title: "Full Portal Access (Optional Sign-In)", sub: "Exam Tracker 2027, Mock Tests, Question Bank & Best Sketches" },
              ].map((item) => (
                <div key={item.title} className="flex items-start gap-3 p-3 rounded-xl bg-background border border-black/5">
                  <item.icon className="w-4 h-4 text-primary shrink-0 mt-0.5" />
                  <div>
                    <p className="font-bold text-foreground">{item.title}</p>
                    <p className="text-foreground/60 mt-0.5">{item.sub}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
