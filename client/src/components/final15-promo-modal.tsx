import { useEffect } from "react";
import { createPortal } from "react-dom";
import { useLocation } from "wouter";
import { Button } from "@/components/ui/button";
import { ArrowRight, Calendar, CheckCircle2, Sparkles, X } from "lucide-react";

interface Final15PromoModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function Final15PromoModal({ open, onOpenChange }: Final15PromoModalProps) {
  const [, setLocation] = useLocation();

  useEffect(() => {
    if (!open) return;
    document.body.style.overflow = "hidden";
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onOpenChange(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = "";
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [open, onOpenChange]);

  if (!open || typeof document === "undefined") return null;

  return createPortal(
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/55 backdrop-blur-xs"
      onClick={() => onOpenChange(false)}
    >
      <div
        className="relative w-full max-w-lg bg-background border border-black/10 rounded-3xl p-6 sm:p-8 shadow-2xl space-y-5"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          aria-label="Close modal"
          onClick={() => onOpenChange(false)}
          className="absolute top-4 right-4 w-8 h-8 rounded-full flex items-center justify-center hover:bg-black/5 text-foreground/60 transition-colors"
        >
          <X className="w-4 h-4" />
        </button>

        <div className="space-y-2">
          <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider px-3 py-1 rounded-full bg-primary/10 text-primary">
            <Sparkles className="w-3.5 h-3.5" /> Free · NID DAT Prelims (20 Dec 2026)
          </span>
          <h2 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-foreground leading-tight">
            Final 15: A plan that&apos;s actually yours.
          </h2>
          <p className="text-sm text-foreground/70 leading-relaxed">
            Take the full 12-minute diagnostic free—no login needed to start. Sign in on the Student Portal afterward to view your 15-day 4-step tracker, report &amp; PDFs.
          </p>
        </div>

        <div className="space-y-2 bg-white border border-black/5 rounded-2xl p-4 text-xs sm:text-sm text-foreground/80">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            <span>Separate B.Des &amp; M.Des diagnostics matched to your daily hours</span>
          </div>
          <div className="flex items-center gap-2">
            <Calendar className="w-4 h-4 text-primary shrink-0" />
            <span>4-step daily studio sessions + PDF &amp; Excel downloads</span>
          </div>
          <div className="flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-amber-600 shrink-0" />
            <span>Optional Portal login unlocks Multi-Exam 2027 Tracker &amp; Mock Tests</span>
          </div>
        </div>

        <div className="flex flex-col sm:flex-row gap-2.5 pt-1">
          <Button
            onClick={() => {
              onOpenChange(false);
              setLocation("/final15");
            }}
            className="flex-1 rounded-full h-11 bg-primary hover:bg-primary/90 text-white font-bold gap-2 shadow-[0_4px_14px_0_rgb(255,107,107,0.35)]"
          >
            Build My Free 15-Day Plan <ArrowRight className="w-4 h-4" />
          </Button>
          <Button
            variant="outline"
            onClick={() => {
              onOpenChange(false);
              setLocation("/portal/login?next=/student/final15");
            }}
            className="rounded-full h-11 px-5 border-black/15 font-semibold"
          >
            Student Portal
          </Button>
        </div>
      </div>
    </div>,
    document.body
  );
}
