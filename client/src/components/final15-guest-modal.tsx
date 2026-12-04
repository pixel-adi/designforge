import { useState, useEffect } from "react";
import { createPortal } from "react-dom";
import { useLocation } from "wouter";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ArrowRight, Loader2, ShieldCheck, Sparkles, X } from "lucide-react";
import { supabase } from "@/lib/supabaseClient";
import { FINAL15_QUESTIONS } from "@/final15/spec";

interface Final15GuestModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

const STREAM_OPTIONS = FINAL15_QUESTIONS.find((q) => q.id === "A01b")?.options || [
  "Product Design",
  "Communication Design",
  "Interaction / Digital Design",
  "Open / Exploring multiple",
];

export function Final15GuestModal({ open, onOpenChange }: Final15GuestModalProps) {
  const [, setLocation] = useLocation();
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [track, setTrack] = useState<"B.Des" | "M.Des">("B.Des");
  const [stream, setStream] = useState(STREAM_OPTIONS[0] || "Open / Exploring multiple");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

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

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || name.trim().length < 2) {
      setError("Please enter your full name.");
      return;
    }
    const cleanPhone = phone.replace(/[\s-]/g, "").trim();
    if (!/^\+?[0-9]{10,15}$/.test(cleanPhone)) {
      setError("Please enter a valid 10-digit phone number.");
      return;
    }
    if (!email.trim() || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      setError("Please enter a valid email address.");
      return;
    }

    setSubmitting(true);
    setError(null);

    const utmSource = sessionStorage.getItem("df_f15_utm_source");
    const utmCampaign = sessionStorage.getItem("df_f15_utm_campaign");

    const leadPayload = {
      name: name.trim(),
      email: email.trim(),
      phone: cleanPhone,
      track,
      stream,
      utm_source: utmSource,
      utm_campaign: utmCampaign,
      source: "/final15",
      created_at: new Date().toISOString(),
    };

    try {
      const existing = JSON.parse(localStorage.getItem("df_final15_free_leads") || "[]");
      existing.unshift(leadPayload);
      localStorage.setItem("df_final15_free_leads", JSON.stringify(existing.slice(0, 50)));
    } catch {
      // ignore localStorage fallback errors
    }

    try {
      await supabase.from("final15_free_leads").insert({
        name: leadPayload.name,
        email: leadPayload.email,
        phone: leadPayload.phone,
        track: leadPayload.track,
        stream: leadPayload.stream,
        utm_source: leadPayload.utm_source,
        utm_campaign: leadPayload.utm_campaign,
        source: leadPayload.source,
      });
    } catch {
      // non-blocking: localStorage backup already saved
    }

    localStorage.setItem(
      "df_final15_guest_profile_v1",
      JSON.stringify({
        name: leadPayload.name,
        email: leadPayload.email,
        phone: leadPayload.phone,
        track: leadPayload.track,
        stream: leadPayload.stream,
        created_at: leadPayload.created_at,
      })
    );

    window.dispatchEvent(new Event("df_final15_lead_added"));
    setSubmitting(false);
    onOpenChange(false);
    setLocation("/student/final15?guest=1");
  };

  return createPortal(
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/55 backdrop-blur-xs"
      onClick={() => onOpenChange(false)}
    >
      <div
        className="relative w-full max-w-md bg-background border border-black/10 rounded-3xl p-6 shadow-2xl space-y-4 max-h-[92vh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          aria-label="Close modal"
          onClick={() => onOpenChange(false)}
          className="absolute top-4 right-4 w-8 h-8 rounded-full flex items-center justify-center hover:bg-black/5 text-foreground/60"
        >
          <X className="w-4 h-4" />
        </button>

        <div className="space-y-1.5">
          <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider px-2.5 py-1 rounded-full bg-primary/10 text-primary">
            <Sparkles className="w-3 h-3" /> Free Access · No Login Required
          </span>
          <h3 className="text-xl font-extrabold text-foreground">Enter details to unlock your Final 15 plan</h3>
          <p className="text-xs text-foreground/65">
            Personalises your report &amp; PDFs with your name. Or sign in to sync across devices.
          </p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3">
          {error && (
            <div className="text-xs font-semibold text-red-700 bg-red-50 border border-red-200 rounded-xl px-3 py-2">
              {error}
            </div>
          )}

          <div className="space-y-1">
            <Label htmlFor="f15-guest-name" className="text-xs font-bold">Full Name</Label>
            <Input
              id="f15-guest-name"
              placeholder="e.g. Aarav Sharma"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="bg-white h-10 text-sm"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1">
              <Label htmlFor="f15-guest-phone" className="text-xs font-bold">Phone / WhatsApp</Label>
              <Input
                id="f15-guest-phone"
                placeholder="10-digit number"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                className="bg-white h-10 text-sm"
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="f15-guest-email" className="text-xs font-bold">Email</Label>
              <Input
                id="f15-guest-email"
                type="email"
                placeholder="you@example.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="bg-white h-10 text-sm"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <Label className="text-xs font-bold">Target Exam Track</Label>
              <div className="grid grid-cols-2 gap-1.5">
                {(["B.Des", "M.Des"] as const).map((t) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => setTrack(t)}
                    className={`h-9 rounded-lg text-xs font-bold border transition-colors ${
                      track === t
                        ? "bg-primary text-white border-primary"
                        : "bg-white text-foreground/70 border-black/10 hover:bg-black/5"
                    }`}
                  >
                    {t}
                  </button>
                ))}
              </div>
            </div>
            <div className="space-y-1">
              <Label htmlFor="f15-guest-stream" className="text-xs font-bold">Stream</Label>
              <select
                id="f15-guest-stream"
                value={stream}
                onChange={(e) => setStream(e.target.value)}
                className="w-full h-9 rounded-lg border border-black/10 bg-white px-2 text-xs font-semibold"
              >
                {STREAM_OPTIONS.map((opt) => (
                  <option key={opt} value={opt}>
                    {opt}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <Button
            type="submit"
            disabled={submitting}
            className="w-full h-11 rounded-full bg-primary hover:bg-primary/90 text-white font-bold gap-2"
          >
            {submitting ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" /> Opening Assessment...
              </>
            ) : (
              <>
                Continue to 12-Min Check <ArrowRight className="w-4 h-4" />
              </>
            )}
          </Button>
        </form>

        <div className="pt-2 border-t border-black/10 flex flex-col items-center gap-2 text-center">
          <button
            type="button"
            onClick={() => {
              onOpenChange(false);
              setLocation("/portal/login?next=/student/final15");
            }}
            className="text-xs font-bold text-primary hover:underline"
          >
            Already have a Student Portal account? Sign In instead →
          </button>
          <p className="text-[11px] text-foreground/50 flex items-center gap-1">
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" /> Free forever · Zero spam
          </p>
        </div>
      </div>
    </div>,
    document.body
  );
}
