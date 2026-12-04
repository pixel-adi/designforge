import { useEffect, useState } from "react";
import AdminLayout from "./admin-layout";
import { supabase } from "@/lib/supabaseClient";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useToast } from "@/hooks/use-toast";
import { BarChart3, Calendar, CheckCircle2, Download, Loader2, Sparkles, Users } from "lucide-react";

export default function AdminFinal15() {
  const { toast } = useToast();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [campaign, setCampaign] = useState<any>(null);
  const [analytics, setAnalytics] = useState<any>(null);

  const loadData = async () => {
    setLoading(true);
    try {
      const { data: camp } = await supabase
        .from("final15_campaigns")
        .select("*")
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();

      if (camp) {
        setCampaign(camp);
        const { data: stats, error } = await supabase.rpc("get_final15_admin_analytics", {
          p_campaign_id: camp.id,
        });
        if (!error && stats) setAnalytics(stats);
      }
    } catch (err: any) {
      toast({ title: "Error loading Final 15 analytics", description: err?.message, variant: "destructive" });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const handleSaveCampaign = async () => {
    if (!campaign) return;
    setSaving(true);
    try {
      const { error } = await supabase
        .from("final15_campaigns")
        .update({
          title: campaign.title,
          exam_date: campaign.exam_date,
          start_date: campaign.start_date,
          end_date: campaign.end_date,
          is_active: campaign.is_active,
          updated_at: new Date().toISOString(),
        })
        .eq("id", campaign.id);
      if (error) throw error;
      toast({ title: "Campaign Updated", description: "Final 15 campaign settings saved." });
    } catch (err: any) {
      toast({ title: "Update failed", description: err?.message, variant: "destructive" });
    } finally {
      setSaving(false);
    }
  };

  return (
    <AdminLayout>
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold text-[#262626] flex items-center gap-2">
              <Sparkles className="w-6 h-6 text-primary" /> Designforge Final 15
            </h1>
            <p className="text-sm text-foreground/60">
              Aggregate funnel analytics, skill gap trends, and campaign dates (no individual sensitive data exposed).
            </p>
          </div>
          <Button variant="outline" size="sm" onClick={loadData} disabled={loading}>
            Refresh
          </Button>
        </div>

        {loading ? (
          <div className="flex justify-center py-20">
            <Loader2 className="w-8 h-8 animate-spin text-primary" />
          </div>
        ) : !campaign ? (
          <div className="bg-amber-50 border border-amber-200 rounded-2xl p-6 text-sm text-amber-900">
            Final 15 tables not found yet. Run <code>add-final15-schema.sql</code> in the Supabase SQL Editor first.
          </div>
        ) : (
          <>
            {/* Aggregate KPI Cards */}
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
              {[
                { label: "Landing Visits", value: analytics?.landing_visits ?? 0, icon: Users },
                { label: "CTA / Signup Clicks", value: analytics?.signup_clicks ?? 0, icon: BarChart3 },
                { label: "Diagnostic Completions", value: analytics?.completions ?? 0, icon: CheckCircle2 },
                { label: "PDF / XLSX Downloads", value: analytics?.downloads ?? 0, icon: Download },
              ].map((kpi) => (
                <div key={kpi.label} className="bg-white border border-black/10 rounded-2xl p-4 shadow-sm">
                  <div className="flex items-center justify-between text-foreground/50 mb-1">
                    <span className="text-xs font-bold uppercase tracking-wider">{kpi.label}</span>
                    <kpi.icon className="w-4 h-4 text-primary" />
                  </div>
                  <p className="text-2xl font-extrabold text-[#262626]">{kpi.value}</p>
                </div>
              ))}
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              {/* Track & Engagement Breakdown */}
              <div className="bg-white border border-black/10 rounded-2xl p-5 shadow-sm space-y-4">
                <h2 className="font-bold text-base">Cohort Breakdown &amp; Engagement</h2>
                <div className="grid grid-cols-2 gap-3 text-sm">
                  <div className="p-3 rounded-xl bg-[#F8F9FA] border border-black/5">
                    <span className="text-xs text-foreground/60 block">B.Des Submissions</span>
                    <span className="text-lg font-bold">{analytics?.bdes_count ?? 0}</span>
                  </div>
                  <div className="p-3 rounded-xl bg-[#F8F9FA] border border-black/5">
                    <span className="text-xs text-foreground/60 block">M.Des Submissions</span>
                    <span className="text-lg font-bold">{analytics?.mdes_count ?? 0}</span>
                  </div>
                  <div className="p-3 rounded-xl bg-[#F8F9FA] border border-black/5">
                    <span className="text-xs text-foreground/60 block">First-Task Activations</span>
                    <span className="text-lg font-bold">{analytics?.first_task_activations ?? 0}</span>
                  </div>
                  <div className="p-3 rounded-xl bg-[#F8F9FA] border border-black/5">
                    <span className="text-xs text-foreground/60 block">Completed Tracker Days</span>
                    <span className="text-lg font-bold">{analytics?.completed_tracker_days ?? 0}</span>
                  </div>
                  <div className="p-3 rounded-xl bg-[#F8F9FA] border border-black/5">
                    <span className="text-xs text-foreground/60 block">Active Drafts</span>
                    <span className="text-lg font-bold">{analytics?.active_drafts ?? 0}</span>
                  </div>
                  <div className="p-3 rounded-xl bg-[#F8F9FA] border border-black/5">
                    <span className="text-xs text-foreground/60 block">AI Fallbacks Used</span>
                    <span className="text-lg font-bold">{analytics?.ai_fallbacks ?? 0}</span>
                  </div>
                </div>

                {Array.isArray(analytics?.top_priorities) && analytics.top_priorities.length > 0 && (
                  <div className="pt-2 border-t border-black/5">
                    <p className="text-xs font-bold uppercase tracking-wider text-foreground/50 mb-2">
                      Most Common Priority Gaps
                    </p>
                    <div className="flex flex-wrap gap-2">
                      {analytics.top_priorities.map((p: any) => (
                        <span key={p.skill} className="text-xs font-semibold bg-primary/10 text-primary px-2.5 py-1 rounded-full">
                          {p.skill}: {p.cnt}
                        </span>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              {/* Campaign Config */}
              <div className="bg-white border border-black/10 rounded-2xl p-5 shadow-sm space-y-4">
                <h2 className="font-bold text-base flex items-center gap-2">
                  <Calendar className="w-4 h-4 text-primary" /> Campaign Configuration
                </h2>
                <div className="space-y-3">
                  <div>
                    <Label className="text-xs font-bold">Campaign Title</Label>
                    <Input
                      value={campaign.title}
                      onChange={(e) => setCampaign({ ...campaign, title: e.target.value })}
                      className="mt-1"
                    />
                  </div>
                  <div className="grid grid-cols-3 gap-3">
                    <div>
                      <Label className="text-xs font-bold">Start Date</Label>
                      <Input
                        type="date"
                        value={campaign.start_date}
                        onChange={(e) => setCampaign({ ...campaign, start_date: e.target.value })}
                        className="mt-1"
                      />
                    </div>
                    <div>
                      <Label className="text-xs font-bold">End Date</Label>
                      <Input
                        type="date"
                        value={campaign.end_date}
                        onChange={(e) => setCampaign({ ...campaign, end_date: e.target.value })}
                        className="mt-1"
                      />
                    </div>
                    <div>
                      <Label className="text-xs font-bold">Exam Date</Label>
                      <Input
                        type="date"
                        value={campaign.exam_date}
                        onChange={(e) => setCampaign({ ...campaign, exam_date: e.target.value })}
                        className="mt-1"
                      />
                    </div>
                  </div>
                  <label className="flex items-center gap-2 text-sm font-medium pt-1 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={Boolean(campaign.is_active)}
                      onChange={(e) => setCampaign({ ...campaign, is_active: e.target.checked })}
                      className="w-4 h-4"
                    />
                    Campaign Active (accepting new diagnostics)
                  </label>
                  <Button onClick={handleSaveCampaign} disabled={saving} className="w-full">
                    {saving ? <Loader2 className="w-4 h-4 animate-spin mr-2" /> : null}
                    Save Campaign Settings
                  </Button>
                </div>
              </div>
            </div>
          </>
        )}
      </div>
    </AdminLayout>
  );
}
