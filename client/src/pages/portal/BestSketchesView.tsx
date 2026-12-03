import { useEffect, useMemo, useState } from "react";
import { supabase } from "@/lib/supabaseClient";
import { parseMentorFeedback } from "@/lib/geminiEvaluation";
import { cleanPlainText, sanitizeHtml } from "@/lib/sanitize";
import { formatScore } from "@/lib/utils";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Award,
  ChevronLeft,
  ChevronRight,
  Loader2,
  Search,
  Sparkles,
  Star,
  ZoomIn,
  ZoomOut,
} from "lucide-react";

export interface BestSketchItem {
  response_id: string;
  question_id: string;
  question_text: string;
  question_media_url: string | null;
  exam_name: string;
  level_category?: string;
  topic: string;
  max_marks: number;
  file_url: string;
  answer_text: string | null;
  marks_awarded: number | null;
  rubric_marks: Record<string, string | number> | null;
  mentor_comments: string | null;
  mentor_improvements: string | null;
  author_first_name: string;
  is_focus_batch_student: boolean;
  featured_at: string;
}

const parseFileUrls = (fileUrlString?: string | null): string[] => {
  if (!fileUrlString) return [];
  try {
    const trimmed = String(fileUrlString).trim();
    if (trimmed.startsWith("[")) {
      const parsed = JSON.parse(trimmed);
      if (Array.isArray(parsed)) return parsed.map((s) => String(s)).filter(Boolean);
    }
    if (trimmed.startsWith('"') && trimmed.endsWith('"')) {
      return [JSON.parse(trimmed)];
    }
    if (trimmed.includes(",") && !trimmed.startsWith("data:")) {
      return trimmed.split(",").map((s) => s.trim()).filter(Boolean);
    }
  } catch {
    // fallback to single string
  }
  return fileUrlString ? [String(fileUrlString).trim()] : [];
};

const normalizeSubmissionUrl = (rawUrl: string): string => {
  if (!rawUrl) return "";
  const trimmed = rawUrl.trim();
  if (trimmed.startsWith("data:image/") || trimmed.startsWith("http://") || trimmed.startsWith("https://")) {
    return trimmed;
  }
  const cleanPath = trimmed.replace(/^(\/?candidate-submissions\/|\/)/, "");
  if (cleanPath.startsWith("submissions/")) {
    const supabaseUrl = import.meta.env.VITE_SUPABASE_URL || "https://tbacsyjfbwaqobtmbwdr.supabase.co";
    return `${supabaseUrl}/storage/v1/object/public/candidate-submissions/${cleanPath}`;
  }
  return trimmed;
};

const RUBRIC_LABELS: Array<{ key: string; label: string }> = [
  { key: "critical_thinking", label: "Critical Thinking" },
  { key: "ideation", label: "Ideation" },
  { key: "storytelling", label: "Storytelling" },
  { key: "conceptualisation", label: "Conceptualisation" },
  { key: "representation", label: "Representation" },
];

export function BestSketchesView() {
  const [sketches, setSketches] = useState<BestSketchItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [examFilter, setExamFilter] = useState<string>("all");
  const [levelFilter, setLevelFilter] = useState<string>("all");
  const [topicFilter, setTopicFilter] = useState<string>("all");
  const [searchQuery, setSearchQuery] = useState<string>("");

  const [selectedSketch, setSelectedSketch] = useState<BestSketchItem | null>(null);
  const [pageIdx, setPageIdx] = useState(0);
  const [zoom, setZoom] = useState(1);

  useEffect(() => {
    let active = true;
    const fetchSketches = async () => {
      setLoading(true);
      setErrorMsg(null);
      try {
        const { data, error } = await supabase.rpc("get_best_sketches");
        if (error) throw error;
        if (active) {
          setSketches((data || []) as BestSketchItem[]);
        }
      } catch (err: any) {
        if (active) {
          setErrorMsg(err?.message || "Could not load Best Sketches.");
        }
      } finally {
        if (active) setLoading(false);
      }
    };
    fetchSketches();
    return () => {
      active = false;
    };
  }, []);

  const examOptions = useMemo(
    () => Array.from(new Set(sketches.map((s) => s.exam_name).filter(Boolean))).sort(),
    [sketches]
  );

  const topicOptions = useMemo(
    () => Array.from(new Set(sketches.map((s) => s.topic).filter(Boolean))).sort(),
    [sketches]
  );

  const filteredSketches = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return sketches.filter((item) => {
      if (examFilter !== "all" && item.exam_name !== examFilter) return false;
      if (levelFilter !== "all") {
        const lvl = (item.level_category || "").toLowerCase();
        if (levelFilter === "B.Des" && !lvl.includes("b.des")) return false;
        if (levelFilter === "M.Des" && !lvl.includes("m.des")) return false;
      }
      if (topicFilter !== "all" && item.topic !== topicFilter) return false;
      if (!q) return true;
      const { wentWell } = parseMentorFeedback(item.mentor_comments);
      return (
        cleanPlainText(item.question_text).toLowerCase().includes(q) ||
        item.topic.toLowerCase().includes(q) ||
        item.exam_name.toLowerCase().includes(q) ||
        (item.level_category || "").toLowerCase().includes(q) ||
        item.author_first_name.toLowerCase().includes(q) ||
        wentWell.toLowerCase().includes(q)
      );
    });
  }, [sketches, examFilter, levelFilter, topicFilter, searchQuery]);

  const openSketchModal = (item: BestSketchItem) => {
    setSelectedSketch(item);
    setPageIdx(0);
    setZoom(1);
  };

  const selectedUrls = useMemo(
    () => (selectedSketch ? parseFileUrls(selectedSketch.file_url).map(normalizeSubmissionUrl).filter(Boolean) : []),
    [selectedSketch]
  );

  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center py-20 text-foreground/60 gap-3">
        <Loader2 className="w-8 h-8 animate-spin text-primary" />
        <p className="text-sm font-medium">Loading curated Best Sketches...</p>
      </div>
    );
  }

  if (errorMsg) {
    return (
      <div className="bg-amber-50 border border-amber-200 rounded-2xl p-6 text-center max-w-xl mx-auto my-8">
        <Star className="w-8 h-8 text-amber-500 mx-auto mb-2" />
        <h3 className="font-bold text-[#262626] text-base">Best Sketches Gallery Not Ready Yet</h3>
        <p className="text-sm text-foreground/70 mt-1">{errorMsg}</p>
      </div>
    );
  }

  return (
    <div className="space-y-6 animate-in fade-in slide-in-from-bottom-4 duration-500">
      {/* Filter Bar */}
      <div className="bg-white border border-black/10 rounded-2xl p-4 shadow-sm flex flex-col md:flex-row gap-3 items-stretch md:items-center justify-between">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="w-4 h-4 text-foreground/40 absolute left-3 top-1/2 -translate-y-1/2" />
          <Input
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search by question, topic, mentor highlight, or name..."
            className="pl-9 h-9 bg-[#F8F9FA] border-black/10"
          />
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <select
            aria-label="Filter by exam"
            value={examFilter}
            onChange={(e) => setExamFilter(e.target.value)}
            className="h-9 px-3 rounded-lg border border-black/10 bg-[#F8F9FA] text-sm font-medium text-[#262626]"
          >
            <option value="all">All Exams</option>
            {examOptions.map((ex) => (
              <option key={ex} value={ex}>
                {ex}
              </option>
            ))}
          </select>
          <select
            aria-label="Filter by degree category"
            value={levelFilter}
            onChange={(e) => setLevelFilter(e.target.value)}
            className="h-9 px-3 rounded-lg border border-black/10 bg-[#F8F9FA] text-sm font-medium text-[#262626]"
          >
            <option value="all">All Levels (B.Des &amp; M.Des)</option>
            <option value="B.Des">B.Des</option>
            <option value="M.Des">M.Des</option>
          </select>
          <select
            aria-label="Filter by topic"
            value={topicFilter}
            onChange={(e) => setTopicFilter(e.target.value)}
            className="h-9 px-3 rounded-lg border border-black/10 bg-[#F8F9FA] text-sm font-medium text-[#262626]"
          >
            <option value="all">All Topics</option>
            {topicOptions.map((tp) => (
              <option key={tp} value={tp}>
                {tp}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Empty State */}
      {filteredSketches.length === 0 ? (
        <div className="bg-white border border-black/10 rounded-2xl p-12 text-center">
          <Award className="w-10 h-10 text-amber-500/70 mx-auto mb-3" />
          <h3 className="font-bold text-lg text-[#262626]">
            {sketches.length === 0 ? "No Best Sketches featured yet" : "No sketches match your filters"}
          </h3>
          <p className="text-sm text-foreground/60 mt-1 max-w-md mx-auto">
            {sketches.length === 0
              ? "Standout Part B submissions marked by mentors will appear here for you to study."
              : "Try clearing one of the exam, topic, or search filters."}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
          {filteredSketches.map((item) => {
            const urls = parseFileUrls(item.file_url).map(normalizeSubmissionUrl).filter(Boolean);
            const thumbUrl = urls[0] || "";
            const { wentWell } = parseMentorFeedback(item.mentor_comments);
            const maxMarks = item.max_marks || 15;

            return (
              <button
                key={item.response_id}
                type="button"
                onClick={() => openSketchModal(item)}
                className="group text-left bg-white border border-black/10 rounded-2xl overflow-hidden shadow-sm hover:shadow-md hover:border-primary/40 transition-all flex flex-col"
              >
                {/* Sketch Thumbnail */}
                <div className="relative h-52 w-full bg-[#F6F7F9] overflow-hidden border-b border-black/5">
                  {thumbUrl ? (
                    <img
                      src={thumbUrl}
                      alt={`${item.author_first_name}'s sketch`}
                      loading="lazy"
                      className="w-full h-full object-contain p-2 group-hover:scale-[1.02] transition-transform duration-300"
                    />
                  ) : null}
                  <div className="absolute top-2.5 left-2.5 flex items-center gap-1.5 flex-wrap">
                    <span className="bg-white/95 backdrop-blur-sm border border-black/10 text-[#262626] text-[11px] font-bold px-2.5 py-0.5 rounded-full shadow-sm">
                      {item.author_first_name}
                    </span>
                    {item.is_focus_batch_student && (
                      <span className="bg-amber-500 text-white text-[10px] font-bold px-2 py-0.5 rounded-full shadow-sm">
                        Focus Batch
                      </span>
                    )}
                  </div>
                  <div className="absolute top-2.5 right-2.5 flex items-center gap-1.5">
                    {urls.length > 1 && (
                      <span className="bg-black/70 text-white text-[10px] font-bold px-2 py-0.5 rounded-full">
                        {urls.length} pages
                      </span>
                    )}
                    {item.marks_awarded != null && (
                      <span className="bg-emerald-600 text-white text-[11px] font-extrabold px-2.5 py-0.5 rounded-full shadow-sm">
                        {formatScore(item.marks_awarded)} / {maxMarks}
                      </span>
                    )}
                  </div>
                </div>

                {/* Card Body */}
                <div className="p-4 flex-1 flex flex-col gap-2.5">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span className="text-[10px] font-bold uppercase tracking-wider bg-primary/10 text-primary px-2 py-0.5 rounded-md">
                      {item.exam_name}
                    </span>
                    {item.level_category && (
                      <span className="text-[10px] font-bold bg-indigo-50 text-indigo-700 border border-indigo-200/70 px-2 py-0.5 rounded-md">
                        {item.level_category}
                      </span>
                    )}
                    <span className="text-[10px] font-semibold bg-black/5 text-foreground/70 px-2 py-0.5 rounded-md truncate max-w-[180px]">
                      {item.topic}
                    </span>
                  </div>

                  <p className="text-xs font-semibold text-[#262626] line-clamp-2 leading-relaxed">
                    {cleanPlainText(item.question_text) || "Part B Subjective Question"}
                  </p>

                  {wentWell && (
                    <div className="mt-auto bg-emerald-50/70 border border-emerald-200/80 rounded-xl p-2.5 text-xs text-emerald-950">
                      <span className="font-bold text-emerald-800 block text-[10px] uppercase tracking-wider mb-0.5">
                        What went well
                      </span>
                      <p className="line-clamp-3 leading-relaxed">{wentWell}</p>
                    </div>
                  )}
                </div>
              </button>
            );
          })}
        </div>
      )}

      {/* Detail Lightbox Modal */}
      <Dialog open={!!selectedSketch} onOpenChange={(open) => !open && setSelectedSketch(null)}>
        <DialogContent className="max-w-5xl max-h-[92vh] overflow-y-auto p-0 gap-0">
          {selectedSketch && (() => {
            const { wentWell } = parseMentorFeedback(selectedSketch.mentor_comments);
            const maxMarks = selectedSketch.max_marks || 15;
            const maxPerCriteria = Math.round((maxMarks / 5) * 10) / 10;

            return (
              <>
                <DialogHeader className="px-6 py-4 border-b border-black/10 bg-[#FAFAFA]">
                  <div className="flex flex-wrap items-center justify-between gap-3 pr-6">
                    <div className="flex items-center gap-2 flex-wrap">
                      <DialogTitle className="text-base font-bold text-[#262626]">
                        {selectedSketch.author_first_name}&apos;s Submission
                      </DialogTitle>
                      {selectedSketch.is_focus_batch_student && (
                        <span className="bg-amber-500 text-white text-[11px] font-bold px-2.5 py-0.5 rounded-full">
                          Focus Batch
                        </span>
                      )}
                      <span className="text-xs font-semibold bg-primary/10 text-primary px-2.5 py-0.5 rounded-full">
                        {selectedSketch.exam_name}
                      </span>
                      {selectedSketch.level_category && (
                        <span className="text-xs font-bold bg-indigo-50 text-indigo-700 border border-indigo-200/70 px-2.5 py-0.5 rounded-full">
                          {selectedSketch.level_category}
                        </span>
                      )}
                      <span className="text-xs font-medium bg-black/5 text-foreground/70 px-2.5 py-0.5 rounded-full">
                        {selectedSketch.topic}
                      </span>
                    </div>
                    {selectedSketch.marks_awarded != null && (
                      <span className="bg-emerald-600 text-white text-xs font-extrabold px-3 py-1 rounded-full">
                        Score: {formatScore(selectedSketch.marks_awarded)} / {maxMarks}
                      </span>
                    )}
                  </div>
                </DialogHeader>

                <div className="grid grid-cols-1 lg:grid-cols-12">
                  {/* Left: Zoomable Sketch Viewer */}
                  <div className="lg:col-span-7 bg-[#F3F4F6] border-b lg:border-b-0 lg:border-r border-black/10 flex flex-col">
                    <div className="flex items-center justify-between px-4 py-2.5 border-b border-black/5 bg-white/70">
                      <div className="flex items-center gap-1.5">
                        {selectedUrls.length > 1 && (
                          <>
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              onClick={() => setPageIdx((p) => Math.max(0, p - 1))}
                              disabled={pageIdx === 0}
                              className="h-7 px-2"
                            >
                              <ChevronLeft className="w-3.5 h-3.5" />
                            </Button>
                            <span className="text-xs font-bold text-foreground/70 px-1">
                              Page {pageIdx + 1} of {selectedUrls.length}
                            </span>
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              onClick={() => setPageIdx((p) => Math.min(selectedUrls.length - 1, p + 1))}
                              disabled={pageIdx >= selectedUrls.length - 1}
                              className="h-7 px-2"
                            >
                              <ChevronRight className="w-3.5 h-3.5" />
                            </Button>
                          </>
                        )}
                      </div>
                      <div className="flex items-center gap-1.5">
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => setZoom((z) => Math.max(0.75, Math.round((z - 0.25) * 100) / 100))}
                          className="h-7 px-2"
                          aria-label="Zoom out"
                        >
                          <ZoomOut className="w-3.5 h-3.5" />
                        </Button>
                        <span className="text-xs font-bold text-foreground/70 w-10 text-center">
                          {Math.round(zoom * 100)}%
                        </span>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => setZoom((z) => Math.min(2.5, Math.round((z + 0.25) * 100) / 100))}
                          className="h-7 px-2"
                          aria-label="Zoom in"
                        >
                          <ZoomIn className="w-3.5 h-3.5" />
                        </Button>
                      </div>
                    </div>

                    <div className="flex-1 overflow-auto p-4 flex items-center justify-center min-h-[340px] max-h-[65vh]">
                      {selectedUrls[pageIdx] ? (
                        <img
                          src={selectedUrls[pageIdx]}
                          alt={`${selectedSketch.author_first_name} sketch page ${pageIdx + 1}`}
                          style={{ transform: `scale(${zoom})`, transformOrigin: "center center" }}
                          className="max-w-full max-h-full object-contain rounded-lg shadow-sm transition-transform duration-150"
                        />
                      ) : null}
                    </div>
                  </div>

                  {/* Right: Question, Rubric, What Went Well */}
                  <div className="lg:col-span-5 p-5 space-y-4 overflow-y-auto max-h-[70vh]">
                    <div>
                      <p className="text-[11px] font-bold uppercase tracking-wider text-foreground/50 mb-1.5">
                        Question Prompt
                      </p>
                      <div
                        className="text-sm text-[#262626] leading-relaxed prose prose-sm max-w-none"
                        dangerouslySetInnerHTML={{
                          __html: sanitizeHtml(selectedSketch.question_text || ""),
                        }}
                      />
                      {selectedSketch.question_media_url && (
                        <img
                          src={normalizeSubmissionUrl(selectedSketch.question_media_url)}
                          alt="Question reference"
                          className="mt-2.5 max-h-40 rounded-lg border border-black/10 object-contain"
                        />
                      )}
                    </div>

                    {selectedSketch.answer_text && selectedSketch.answer_text.trim() && (
                      <div className="bg-[#F8F9FA] border border-black/10 rounded-xl p-3">
                        <p className="text-[10px] font-bold uppercase tracking-wider text-foreground/50 mb-1">
                          Student Concept Note
                        </p>
                        <p className="text-xs text-[#262626] leading-relaxed whitespace-pre-wrap">
                          {selectedSketch.answer_text}
                        </p>
                      </div>
                    )}

                    {selectedSketch.rubric_marks && Object.keys(selectedSketch.rubric_marks).length > 0 && (
                      <div className="border border-black/10 rounded-xl p-3.5 bg-white">
                        <p className="text-[11px] font-bold uppercase tracking-wider text-foreground/50 mb-2.5">
                          5-Axis Rubric Breakdown
                        </p>
                        <div className="grid grid-cols-2 gap-2">
                          {RUBRIC_LABELS.map(({ key, label }) => {
                            const val = selectedSketch.rubric_marks?.[key];
                            if (val === undefined || val === null || val === "") return null;
                            return (
                              <div
                                key={key}
                                className="bg-[#F8F9FA] border border-black/5 rounded-lg px-2.5 py-1.5 flex items-center justify-between"
                              >
                                <span className="text-[11px] font-medium text-foreground/75">{label}</span>
                                <span className="text-xs font-extrabold text-[#262626]">
                                  {val} / {maxPerCriteria}
                                </span>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    {wentWell && (
                      <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-3.5">
                        <p className="text-[11px] font-bold uppercase tracking-wider text-emerald-800 flex items-center gap-1.5 mb-1">
                          <Sparkles className="w-3.5 h-3.5" /> What Went Well
                        </p>
                        <p className="text-xs text-emerald-950 leading-relaxed">{wentWell}</p>
                      </div>
                    )}
                  </div>
                </div>
              </>
            );
          })()}
        </DialogContent>
      </Dialog>
    </div>
  );
}
