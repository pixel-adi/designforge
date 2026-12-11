import { useEffect, useState, useMemo } from "react";
import { supabase } from "@/lib/supabaseClient";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { 
  Loader2, ArrowLeft, PenTool, CheckCircle2, ChevronRight, ChevronLeft, 
  MessageSquare, Video, FileText, Maximize, X, Shield,
  ZoomIn, ZoomOut, RotateCw, RefreshCw, ExternalLink, AlertCircle, Download,
  UploadCloud, Plus, Settings, Sparkles, Key, FileCheck2, Search, Layers,
  Users, ChevronDown, ChevronUp, ImagePlus, Calendar, Eye, CheckSquare, Star
} from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogDescription } from "@/components/ui/dialog";
import { sanitizeHtml, cleanPlainText } from "@/lib/sanitize";
import { roundScore, formatScore, resolvePartBMaxMarks } from "@/lib/utils";
import { evaluatePartBWithAI, evaluatePartBWithGemini, getAISettings, countWords } from "@/lib/geminiEvaluation";
import { isHeicFile, convertHeicBlobToJpeg } from "@/lib/heicConvert";

const PAGE_SIZE = 100;

const parseFileUrls = (fileUrlString: string | undefined | null): string[] => {
  if (!fileUrlString) return [];
  try {
    const trimmed = String(fileUrlString).trim();
    if (trimmed.startsWith('[')) {
      const parsed = JSON.parse(trimmed);
      if (Array.isArray(parsed)) return parsed.map(s => String(s)).filter(Boolean);
    }
    if (trimmed.startsWith('"') && trimmed.endsWith('"')) {
      return [JSON.parse(trimmed)];
    }
  } catch (e) {
    // Fallback to single URL
  }
  return fileUrlString ? [String(fileUrlString).trim()] : [];
};

const normalizeSubmissionUrl = (rawUrl: string): { url: string; isDirectImage: boolean; isFilenameOnly: boolean } => {
  if (!rawUrl) return { url: '', isDirectImage: false, isFilenameOnly: false };
  const trimmed = rawUrl.trim();

  // If already a base64 / data URL
  if (trimmed.startsWith('data:image/')) {
    return { url: trimmed, isDirectImage: true, isFilenameOnly: false };
  }

  // If full http / https URL
  if (trimmed.startsWith('http://') || trimmed.startsWith('https://')) {
    return { url: trimmed, isDirectImage: true, isFilenameOnly: false };
  }

  // If relative storage path e.g. submissions/... or candidate-submissions/...
  const cleanPath = trimmed.replace(/^(\/?candidate-submissions\/|\/)/, '');
  if (cleanPath.startsWith('submissions/')) {
    const supabaseUrl = import.meta.env.VITE_SUPABASE_URL || 'https://tbacsyjfbwaqobtmbwdr.supabase.co';
    const publicUrl = `${supabaseUrl}/storage/v1/object/public/candidate-submissions/${cleanPath}`;
    return { url: publicUrl, isDirectImage: true, isFilenameOnly: false };
  }

  // If raw filename without any path (e.g. "DSC_2799.JPG")
  if (!trimmed.includes('/')) {
    return { url: trimmed, isDirectImage: false, isFilenameOnly: true };
  }

  return { url: trimmed, isDirectImage: true, isFilenameOnly: false };
};

const resolveQuestionMediaUrl = (rawUrl: string | null | undefined): string => {
  if (!rawUrl) return '';
  const trimmed = rawUrl.trim();
  if (trimmed.startsWith('data:image/') || trimmed.startsWith('http://') || trimmed.startsWith('https://')) {
    return trimmed;
  }
  const cleanPath = trimmed.replace(/^(\/?question-media\/|\/)/, '');
  const supabaseUrl = import.meta.env.VITE_SUPABASE_URL || 'https://tbacsyjfbwaqobtmbwdr.supabase.co';
  return `${supabaseUrl}/storage/v1/object/public/question-media/${cleanPath}`;
};

const parseQuestionMediaUrls = (rawUrl: string | null | undefined): string[] => {
  if (!rawUrl) return [];
  const trimmed = rawUrl.trim();
  if (trimmed.startsWith('[') && trimmed.endsWith(']')) {
    try {
      const parsed = JSON.parse(trimmed);
      if (Array.isArray(parsed)) {
        return parsed.map(u => resolveQuestionMediaUrl(String(u))).filter(Boolean);
      }
    } catch {}
  }
  return [resolveQuestionMediaUrl(trimmed)].filter(Boolean);
};

const formatSubmissionDate = (dateStr: string | null | undefined): string => {
  if (!dateStr) return '—';
  const d = new Date(dateStr);
  if (isNaN(d.getTime()) || d.getFullYear() <= 1970) return '—';
  return d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
};

export default function AdminPartBEvaluations() {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const [loading, setLoading] = useState(false);
  const [activeTab, setActiveTab] = useState<'pending' | 'draft' | 'completed'>('pending');
  const [page, setPage] = useState(0);
  
  // Data Fetching via React Query — paginated per tab
  const { data: attemptsData, isLoading: isLoadingAttempts } = useQuery({
    queryKey: ['admin-part-b-attempts', activeTab, page],
    queryFn: async () => {
      const statusFilter = activeTab === 'pending' ? null : activeTab;
      let query = supabase
        .from('exam_attempts')
        .select(`
          *,
          exam_candidates(name, unique_id, email, access_level),
          exam_tests(id, title, test_code, is_focus_batch, program_format, exam_programs(name))
        `, { count: 'exact' })
        .not('completed_at', 'is', null)
        .in('status', ['completed', 'submitted'])
        .gt('part_b_answered', 0)
        .order('completed_at', { ascending: false })
        .range(page * PAGE_SIZE, (page + 1) * PAGE_SIZE - 1);
        
      if (statusFilter) {
        query = query.eq('part_b_evaluation_status', statusFilter);
      } else {
        // pending = null or 'pending'
        query = query.or('part_b_evaluation_status.is.null,part_b_evaluation_status.eq.pending');
      }
      
      const { data, error, count } = await query;
      if (error) throw error;
      let sortedData = data || [];
      // Priority sort: Focus Batch students first in pending tab
      if (activeTab === 'pending') {
        sortedData = [...sortedData].sort((a, b) => {
          const aFB = a.exam_candidates?.access_level === 'focus_batch' ? 0 : 1;
          const bFB = b.exam_candidates?.access_level === 'focus_batch' ? 0 : 1;
          return aFB - bFB;
        });
      }
      return { attempts: sortedData, total: count || 0 };
    },
    placeholderData: (prev) => prev,
  });

  const attempts = attemptsData?.attempts || [];
  const totalPages = Math.ceil((attemptsData?.total || 0) / PAGE_SIZE);
  const [evaluatingAttempt, setEvaluatingAttempt] = useState<any>(null);

  // Filter State
  const [selectedTestFilter, setSelectedTestFilter] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');
  
  // Evaluation Details State
  const [questions, setQuestions] = useState<any[]>([]);
  const [responses, setResponses] = useState<any[]>([]);
  const [currentQIndex, setCurrentQIndex] = useState(0);
  
  // Form State for current question
  const [evalForm, setEvalForm] = useState({
    marks_awarded: "",
    rubric_marks: {
      critical_thinking: "",
      ideation: "",
      storytelling: "",
      conceptualisation: "",
      representation: ""
    },
    mentor_comments: "",
    mentor_improvements: "",
    mentor_loom_link: "",
    is_best_sketch: false
  });
  
  const [saving, setSaving] = useState(false);
  const [showConfirmModal, setShowConfirmModal] = useState(false);
  const [fullscreenImage, setFullscreenImage] = useState<string | null>(null);
  const [selectedFileIndex, setSelectedFileIndex] = useState(0);
  const [selectedQuestionMediaIndex, setSelectedQuestionMediaIndex] = useState(0);
  const [uploadingQuestionMedia, setUploadingQuestionMedia] = useState(false);

  // Zoom, rotation, and progressive image loading states
  const [zoom, setZoom] = useState(1);
  const [rotation, setRotation] = useState(0);
  const [imageLoading, setImageLoading] = useState(true);
  const [imageError, setImageError] = useState(false);
  const [imageErrorReason, setImageErrorReason] = useState<string | null>(null);
  const [resolvedUrlOverride, setResolvedUrlOverride] = useState<string | null>(null);
  const [retryingSignedUrl, setRetryingSignedUrl] = useState(false);
  const [adminUploading, setAdminUploading] = useState(false);
  const [aiEvaluatingSingle, setAiEvaluatingSingle] = useState(false);
  const [aiEvaluatingBatch, setAiEvaluatingBatch] = useState(false);
  const [batchProgress, setBatchProgress] = useState({ current: 0, total: 0, currentQuestion: "" });
  const [showBatchModal, setShowBatchModal] = useState(false);

  // AI Configuration Modal state
  const [showAiSettingsModal, setShowAiSettingsModal] = useState(false);
  const [activeAiProvider, setActiveAiProvider] = useState<'openai' | 'gemini'>('openai');
  const [configOpenaiKey, setConfigOpenaiKey] = useState('');
  const [configOpenaiModel, setConfigOpenaiModel] = useState('gpt-4o-mini');
  const [configGeminiKey, setConfigGeminiKey] = useState('');
  const [configGeminiModel, setConfigGeminiModel] = useState('gemini-flash-latest');
  const [testingAiKey, setTestingAiKey] = useState(false);
  const [testAiResult, setTestAiResult] = useState<string | null>(null);
  const [savingAiSettings, setSavingAiSettings] = useState(false);

  // Admin Proxy Submission (Create on behalf of student) state
  const [showProxyModal, setShowProxyModal] = useState(false);
  const [proxyCandidateFilter, setProxyCandidateFilter] = useState<'focus_batch' | 'materials_only' | 'generic' | 'all'>('focus_batch');
  const [proxyCandidateSearch, setProxyCandidateSearch] = useState('');
  const [proxySelectedCandidate, setProxySelectedCandidate] = useState<any>(null);
  const [proxySelectedTestId, setProxySelectedTestId] = useState('');
  const [proxyLoadingQuestions, setProxyLoadingQuestions] = useState(false);
  const [proxyTestQuestions, setProxyTestQuestions] = useState<any[]>([]);
  const [proxyResponses, setProxyResponses] = useState<Record<string, { fileUrls: string[]; answerText: string }>>({});
  const [proxyUploadingQId, setProxyUploadingQId] = useState<string | null>(null);
  const [submittingProxy, setSubmittingProxy] = useState(false);

  // Admin Proxy: View & Merge Existing Submissions
  const [proxyExistingAttempt, setProxyExistingAttempt] = useState<any>(null);
  const [proxyExistingResponses, setProxyExistingResponses] = useState<Record<string, { fileUrls: string[]; answerText: string }>>({});
  const [proxyMergeMode, setProxyMergeMode] = useState<boolean>(true);
  const [proxyCheckingExisting, setProxyCheckingExisting] = useState<boolean>(false);
  const [showViewExistingModal, setShowViewExistingModal] = useState<boolean>(false);

  useEffect(() => {
    (async () => {
      try {
        const s = await getAISettings();
        setActiveAiProvider(s.provider);
        setConfigOpenaiKey(s.openaiKey);
        setConfigOpenaiModel(s.openaiModel || 'gpt-4o-mini');
        setConfigGeminiKey(s.geminiKey);
        setConfigGeminiModel(s.geminiModel || 'gemini-flash-latest');
      } catch (e) {
        console.warn("Could not pre-load AI settings:", e);
      }
    })();
  }, []);

  const handleSaveAiSettings = async () => {
    setSavingAiSettings(true);
    try {
      if (typeof window !== "undefined") {
        localStorage.setItem("df_openai_api_key", configOpenaiKey.trim());
        localStorage.setItem("df_openai_api_model", configOpenaiModel);
        localStorage.setItem("df_gemini_api_key", configGeminiKey.trim());
        localStorage.setItem("df_gemini_api_model", configGeminiModel);
        localStorage.setItem("df_ai_provider", activeAiProvider);
      }

      await supabase.from("system_settings").upsert([
        { key: "openai_api_key", value: configOpenaiKey.trim() },
        { key: "openai_api_model", value: configOpenaiModel },
        { key: "gemini_api_key", value: configGeminiKey.trim() },
        { key: "gemini_api_model", value: configGeminiModel },
        { key: "ai_evaluation_provider", value: activeAiProvider }
      ]);

      toast({ 
        title: "AI Settings Saved", 
        description: `Active Evaluator: ${activeAiProvider === 'openai' ? `OpenAI (${configOpenaiModel})` : 'Google Gemini'}` 
      });
      setShowAiSettingsModal(false);
    } catch (e: any) {
      console.warn("Could not persist to DB, saved to browser session:", e);
      toast({ title: "Saved to Browser", description: "Settings updated for your active session." });
      setShowAiSettingsModal(false);
    } finally {
      setSavingAiSettings(false);
    }
  };

  const handleTestAiKey = async () => {
    setTestingAiKey(true);
    setTestAiResult(null);
    try {
      if (activeAiProvider === 'openai') {
        const keyToTest = configOpenaiKey.trim();
        if (!keyToTest) {
          setTestAiResult("❌ Please enter your OpenAI API key first.");
          return;
        }
        const res = await fetch("https://api.openai.com/v1/chat/completions", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "Authorization": `Bearer ${keyToTest}`
          },
          body: JSON.stringify({
            model: configOpenaiModel || "gpt-4o-mini",
            messages: [{ role: "user", content: "test" }],
            max_tokens: 5
          })
        });

        if (res.ok) {
          setTestAiResult("✅ Connected! OpenAI is active and ready to evaluate sketches.");
        } else {
          const errData = await res.json();
          if (errData?.error?.code === "credit_balance_exhausted" || errData?.error?.code === "insufficient_quota") {
            setTestAiResult("⚠️ Key is VALID, but credit balance is $0. Please add $5 credits at platform.openai.com/settings/organization/billing/ to start evaluating.");
          } else {
            setTestAiResult(`❌ Error (${res.status}): ${errData?.error?.message || res.statusText}`);
          }
        }
      } else {
        const keyToTest = configGeminiKey.trim();
        if (!keyToTest) {
          setTestAiResult("❌ Please enter your Gemini API key first.");
          return;
        }
        const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models?key=${keyToTest}`);
        if (res.ok) {
          setTestAiResult("✅ Connected to Google Gemini!");
        } else {
          const errText = await res.text();
          setTestAiResult(`❌ Gemini Connection Failed: ${errText}`);
        }
      }
    } catch (err: any) {
      setTestAiResult(`❌ Connection Failed: ${err.message}`);
    } finally {
      setTestingAiKey(false);
    }
  };

  // Query candidates for proxy submission modal (filtered by tier with Focus Batch default)
  const { data: proxyCandidates = [] } = useQuery({
    queryKey: ['proxy-candidates', proxyCandidateFilter, proxyCandidateSearch],
    enabled: showProxyModal,
    queryFn: async () => {
      let q = supabase
        .from('exam_candidates')
        .select('id, name, email, unique_id, access_level, education_level, has_focus_mocks_access')
        .order('created_at', { ascending: false });

      if (proxyCandidateFilter === 'focus_batch') {
        q = q.or('access_level.eq.focus_batch,has_focus_mocks_access.eq.true');
      } else if (proxyCandidateFilter === 'materials_only') {
        q = q.eq('access_level', 'materials_only');
      } else if (proxyCandidateFilter === 'generic') {
        q = q.eq('access_level', 'generic').eq('has_focus_mocks_access', false);
      }

      if (proxyCandidateSearch.trim()) {
        q = q.or(`name.ilike.%${proxyCandidateSearch}%,email.ilike.%${proxyCandidateSearch}%,unique_id.ilike.%${proxyCandidateSearch}%`);
      }

      const { data, error } = await q.limit(60);
      if (error) {
        console.error("Error fetching proxy candidates:", error);
        throw error;
      }

      // Sort Focus Batch to top
      return (data || []).sort((a, b) => {
        const aIsFocus = a.access_level === 'focus_batch' || a.has_focus_mocks_access;
        const bIsFocus = b.access_level === 'focus_batch' || b.has_focus_mocks_access;
        if (aIsFocus && !bIsFocus) return -1;
        if (!aIsFocus && bIsFocus) return 1;
        return 0;
      });
    }
  });

  // Query tests for proxy submission modal
  const { data: proxyTests = [], isLoading: isLoadingProxyTests } = useQuery({
    queryKey: ['proxy-tests'],
    enabled: showProxyModal,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('exam_tests')
        .select('id, title, test_code, program_format, is_focus_batch, access_tier, status, category, exam_programs(name)')
        .eq('status', 'published')
        .order('created_at', { ascending: false });
      if (error) {
        console.error("Error fetching proxy tests:", error);
        throw error;
      }
      return data || [];
    }
  });

  // Unique tests represented in current attempts batch for dropdown
  const availableTests = useMemo(() => {
    const map = new Map<string, { id: string; title: string; test_code: string | null; count: number }>();
    attempts.forEach((a: any) => {
      if (!a.completed_at || a.status === 'in_progress' || Number(a.part_b_answered || 0) <= 0) return;
      const tid = a.test_id || a.exam_tests?.id || 'unknown';
      if (!map.has(tid)) {
        map.set(tid, {
          id: tid,
          title: a.exam_tests?.title || 'Unknown Test',
          test_code: a.exam_tests?.test_code || null,
          count: 0
        });
      }
      map.get(tid)!.count++;
    });
    return Array.from(map.values()).sort((a, b) => a.title.localeCompare(b.title));
  }, [attempts]);

  // Filter attempts strictly by completed status, Part B answered > 0, test dropdown, and search query
  const filteredAttempts = useMemo(() => {
    const validAttempts = attempts.filter((a: any) => 
      Boolean(a.completed_at) && 
      a.completed_at !== '1970-01-01T00:00:00.000Z' &&
      new Date(a.completed_at).getFullYear() > 1970 &&
      a.status !== 'in_progress' && 
      Number(a.part_b_answered || 0) > 0
    );

    let list = validAttempts;
    if (selectedTestFilter !== 'all') {
      list = list.filter((a: any) => (a.test_id === selectedTestFilter || a.exam_tests?.id === selectedTestFilter));
    }

    if (!searchQuery.trim()) return list;
    const q = searchQuery.toLowerCase().trim();
    return list.filter((a: any) => {
      const name = (a.exam_candidates?.name || '').toLowerCase();
      const email = (a.exam_candidates?.email || '').toLowerCase();
      const uid = (a.exam_candidates?.unique_id || '').toLowerCase();
      const title = (a.exam_tests?.title || '').toLowerCase();
      const code = (a.exam_tests?.test_code || '').toLowerCase();
      return name.includes(q) || email.includes(q) || uid.includes(q) || title.includes(q) || code.includes(q);
    });
  }, [attempts, searchQuery, selectedTestFilter]);

  // Check if student already has an attempt in database for this test
  const checkExistingSubmission = async (candidateId: string, testId: string, customQuestions?: any[]) => {
    if (!candidateId || !testId) {
      setProxyExistingAttempt(null);
      setProxyExistingResponses({});
      return;
    }

    setProxyCheckingExisting(true);
    try {
      const { data: attempts, error } = await supabase
        .from('exam_attempts')
        .select(`
          id, candidate_id, test_id, attempt_number, start_time, completed_at, status,
          part_b_answered, part_b_evaluation_status, created_at,
          exam_responses (
            id, question_id, file_url, answer_text, status, answer_changes
          )
        `)
        .eq('candidate_id', candidateId)
        .eq('test_id', testId)
        .order('attempt_number', { ascending: false });

      if (error) {
        console.warn("Could not check existing attempts:", error);
        return;
      }

      if (attempts && attempts.length > 0) {
        // Find attempt with the most information
        let bestAttempt: any = null;
        let bestScore = -1;
        for (const att of attempts) {
          const resps = (att as any).exam_responses || [];
          let score = 0;
          resps.forEach((r: any) => {
            const urls = parseFileUrls(r.file_url);
            if (urls.length > 0) score += urls.length * 10;
            if (r.answer_text && r.answer_text.trim()) score += 5;
          });
          if (att.status === 'completed') score += 2;
          if (score > bestScore) {
            bestScore = score;
            bestAttempt = att;
          }
        }
        if (!bestAttempt) bestAttempt = attempts[0];

        const existingMap: Record<string, { fileUrls: string[]; answerText: string }> = {};
        (bestAttempt.exam_responses || []).forEach((r: any) => {
          existingMap[r.question_id] = {
            fileUrls: parseFileUrls(r.file_url),
            answerText: r.answer_text || ''
          };
        });

        setProxyExistingAttempt(bestAttempt);
        setProxyExistingResponses(existingMap);
        setProxyMergeMode(true);

        // Pre-fill proxy responses with existing student files & notes
        const targetQuestions = customQuestions || proxyTestQuestions;
        if (targetQuestions.length > 0) {
          setProxyResponses(prev => {
            const updated = { ...prev };
            targetQuestions.forEach((q: any) => {
              const ex = existingMap[q.id];
              if (ex && (ex.fileUrls.length > 0 || ex.answerText)) {
                updated[q.id] = {
                  fileUrls: [...ex.fileUrls],
                  answerText: ex.answerText || ''
                };
              }
            });
            return updated;
          });
        }
      } else {
        setProxyExistingAttempt(null);
        setProxyExistingResponses({});
      }
    } catch (e) {
      console.error("Error checking existing submission:", e);
    } finally {
      setProxyCheckingExisting(false);
    }
  };

  const handleSelectProxyCandidate = (cand: any) => {
    setProxySelectedCandidate(cand);
    if (cand && proxySelectedTestId) {
      checkExistingSubmission(cand.id, proxySelectedTestId, proxyTestQuestions);
    } else {
      setProxyExistingAttempt(null);
      setProxyExistingResponses({});
    }
  };
  const handleSelectProxyTest = async (testId: string) => {
    setProxySelectedTestId(testId);
    setProxyTestQuestions([]);
    setProxyResponses({});
    if (!testId) {
      setProxyExistingAttempt(null);
      setProxyExistingResponses({});
      return;
    }

    setProxyLoadingQuestions(true);
    try {
      // 1. Fetch questions linked to this test via exam_test_questions
      const { data: tqData, error: tqErr } = await supabase
        .from('exam_test_questions')
        .select('question_id, marks')
        .eq('test_id', testId);

      if (tqErr) {
        console.warn("Could not fetch exam_test_questions:", tqErr);
      }

      const qIds = (tqData || []).map((t: any) => t.question_id);
      let questions: any[] = [];

      if (qIds.length > 0) {
        const { data: qs, error: qsErr } = await supabase
          .from('exam_questions')
          .select('*')
          .in('id', qIds);

        if (qsErr) throw qsErr;

        const marksMap = new Map((tqData || []).map((t: any) => [t.question_id, t.marks]));
        const allQuestions = (qs || []).map((q: any) => ({
          ...q,
          marks: marksMap.get(q.id) != null ? Number(marksMap.get(q.id)) : (q.marks || 10)
        }));

        // Filter Part B subjective questions, fallback to all if none tagged Part B
        const partB = allQuestions.filter((q: any) => q.part === 'B');
        questions = partB.length > 0 ? partB : allQuestions;
      }

      setProxyTestQuestions(questions);
      const initResp: Record<string, { fileUrls: string[]; answerText: string }> = {};
      questions.forEach((q: any) => {
        initResp[q.id] = { fileUrls: [], answerText: '' };
      });
      setProxyResponses(initResp);

      // Check if student already has a submission for this paper in DB
      if (proxySelectedCandidate?.id) {
        checkExistingSubmission(proxySelectedCandidate.id, testId, questions);
      }
    } catch (err: any) {
      console.error("Error loading test questions for proxy:", err);
      toast({ title: "Failed to load questions", description: err.message, variant: "destructive" });
    } finally {
      setProxyLoadingQuestions(false);
    }
  };

  // Compress image helper with 1400px & 0.75 quality
  const compressImageForProxy = (file: File): Promise<{ blob: Blob; ext: string }> => {
    return new Promise((resolve) => {
      if (!file.type.startsWith('image/')) {
        resolve({ blob: file, ext: file.name.split('.').pop() || 'dat' });
        return;
      }
      const reader = new FileReader();
      reader.onload = (e) => {
        const img = new Image();
        img.onload = () => {
          const MAX_DIM = 1400;
          let width = img.width;
          let height = img.height;
          if (width > height && width > MAX_DIM) {
            height = Math.round((height * MAX_DIM) / width);
            width = MAX_DIM;
          } else if (height > MAX_DIM) {
            width = Math.round((width * MAX_DIM) / height);
            height = MAX_DIM;
          }
          const canvas = document.createElement('canvas');
          canvas.width = width;
          canvas.height = height;
          const ctx = canvas.getContext('2d');
          if (!ctx) {
            resolve({ blob: file, ext: 'jpg' });
            return;
          }
          ctx.fillStyle = '#FFFFFF';
          ctx.fillRect(0, 0, width, height);
          ctx.drawImage(img, 0, 0, width, height);
          canvas.toBlob((blob) => {
            resolve({ blob: blob || file, ext: 'jpg' });
          }, 'image/jpeg', 0.75);
        };
        img.onerror = () => resolve({ blob: file, ext: 'jpg' });
        img.src = (e.target?.result as string) || '';
      };
      reader.onerror = () => resolve({ blob: file, ext: 'jpg' });
      reader.readAsDataURL(file);
    });
  };

  // Handle uploading sketches in proxy modal
  const handleProxyFileUpload = async (files: FileList | null, qId: string) => {
    if (!files || files.length === 0) return;
    setProxyUploadingQId(qId);
    try {
      const currentList = proxyResponses[qId]?.fileUrls || [];
      const newUrls = [...currentList];

      for (let i = 0; i < files.length; i++) {
        const file = files[i];
        const { blob, ext } = await compressImageForProxy(file);
        const fileName = `proxy_${Date.now()}_${Math.random().toString(36).substring(7)}.${ext}`;
        const filePath = `submissions/proxy_${proxySelectedCandidate?.id || 'admin'}/${qId}_${fileName}`;

        const { error: uploadError } = await supabase.storage
          .from('candidate-submissions')
          .upload(filePath, blob, {
            contentType: `image/${ext === 'jpg' ? 'jpeg' : ext}`,
            upsert: false
          });

        if (!uploadError) {
          const { data: { publicUrl } } = supabase.storage
            .from('candidate-submissions')
            .getPublicUrl(filePath);
          newUrls.push(publicUrl);
        } else {
          // Fallback to base64 if storage fails
          const reader = new FileReader();
          const base64 = await new Promise<string>((res) => {
            reader.onload = () => res(reader.result as string);
            reader.readAsDataURL(blob);
          });
          newUrls.push(base64);
        }
      }

      setProxyResponses(prev => ({
        ...prev,
        [qId]: { ...prev[qId], fileUrls: newUrls }
      }));
      toast({ title: "Sketches uploaded", description: `${files.length} file(s) attached.` });
    } catch (err: any) {
      toast({ title: "Upload error", description: err.message, variant: "destructive" });
    } finally {
      setProxyUploadingQId(null);
    }
  };

  // Submit on behalf of student (Merge or New Attempt)
  const handleSubmitProxy = async () => {
    if (!proxySelectedCandidate) {
      toast({ title: "Select a Candidate", description: "Please pick a student account.", variant: "destructive" });
      return;
    }
    if (!proxySelectedTestId) {
      toast({ title: "Select a Test", description: "Please choose an exam to submit.", variant: "destructive" });
      return;
    }

    setSubmittingProxy(true);
    try {
      const selectedTestObj = proxyTests.find((t: any) => t.id === proxySelectedTestId);
      const verifiedPaperCode = selectedTestObj?.test_code || selectedTestObj?.id || proxySelectedTestId;

      // Count answered Part B questions
      let answeredCount = 0;
      Object.values(proxyResponses).forEach(r => {
        if (r.fileUrls.length > 0 || r.answerText.trim()) answeredCount++;
      });

      if (proxyMergeMode && proxyExistingAttempt) {
        // --- 1. MERGE & UPDATE EXISTING ATTEMPT ---
        const { error: updateAttemptErr } = await supabase
          .from('exam_attempts')
          .update({
            completed_at: proxyExistingAttempt.completed_at || new Date().toISOString(),
            status: 'completed',
            part_b_answered: answeredCount,
            part_b_evaluation_status: 'pending'
          })
          .eq('id', proxyExistingAttempt.id);

        if (updateAttemptErr) throw updateAttemptErr;

        // Upsert or update exam_responses
        for (const q of proxyTestQuestions) {
          const resp = proxyResponses[q.id] || { fileUrls: [], answerText: '' };
          const existingResp = (proxyExistingAttempt.exam_responses || []).find((r: any) => r.question_id === q.id);
          const hasContent = resp.fileUrls.length > 0 || resp.answerText.trim().length > 0;
          const status = hasContent ? 'answered' : 'unseen';

          if (existingResp?.id) {
            await supabase
              .from('exam_responses')
              .update({
                status,
                file_url: resp.fileUrls.length > 0 ? JSON.stringify(resp.fileUrls) : null,
                answer_text: resp.answerText.trim() || null,
                time_spent: 300,
                answer_changes: (existingResp.answer_changes || 0) + 1
              })
              .eq('id', existingResp.id);
          } else {
            await supabase
              .from('exam_responses')
              .insert({
                attempt_id: proxyExistingAttempt.id,
                question_id: q.id,
                status,
                selected_options: [],
                answer_text: resp.answerText.trim() || null,
                file_url: resp.fileUrls.length > 0 ? JSON.stringify(resp.fileUrls) : null,
                time_spent: 300,
                answer_changes: 1,
                state_transitions: [{ action: 'admin_proxy_merge', timestamp: new Date().toISOString() }]
              });
          }
        }

        toast({
          title: "Submission Merged & Updated",
          description: `Existing Attempt #${proxyExistingAttempt.attempt_number || 1} for ${proxySelectedCandidate.name} has been updated with solutions. Verified Paper: ${verifiedPaperCode}.`
        });
      } else {
        // --- 2. CREATE NEW ATTEMPT ---
        const { data: prevAttempts } = await supabase
          .from('exam_attempts')
          .select('attempt_number')
          .eq('candidate_id', proxySelectedCandidate.id)
          .eq('test_id', proxySelectedTestId);

        const nextAttemptNumber = prevAttempts && prevAttempts.length > 0
          ? Math.max(...prevAttempts.map(a => a.attempt_number || 1)) + 1
          : 1;

        const { data: newAttempt, error: attemptError } = await supabase
          .from('exam_attempts')
          .insert({
            candidate_id: proxySelectedCandidate.id,
            test_id: proxySelectedTestId,
            start_time: new Date(Date.now() - 3600000).toISOString(),
            completed_at: new Date().toISOString(),
            status: 'completed',
            attempt_number: nextAttemptNumber,
            part_b_answered: answeredCount,
            part_b_evaluation_status: 'pending'
          })
          .select('id')
          .single();

        if (attemptError || !newAttempt) throw attemptError || new Error("Could not create attempt");

        const responsesToInsert: any[] = [];
        proxyTestQuestions.forEach(q => {
          const resp = proxyResponses[q.id] || { fileUrls: [], answerText: '' };
          responsesToInsert.push({
            attempt_id: newAttempt.id,
            question_id: q.id,
            status: resp.fileUrls.length > 0 || resp.answerText.trim() ? 'answered' : 'unseen',
            selected_options: [],
            answer_text: resp.answerText.trim() || null,
            file_url: resp.fileUrls.length > 0 ? JSON.stringify(resp.fileUrls) : null,
            time_spent: 300,
            answer_changes: 1,
            state_transitions: [{ action: 'admin_proxy_submission', timestamp: new Date().toISOString() }]
          });
        });

        if (responsesToInsert.length > 0) {
          const { error: respError } = await supabase
            .from('exam_responses')
            .insert(responsesToInsert);

          if (respError) throw respError;
        }

        toast({
          title: "Submission Created Successfully",
          description: `Submission on behalf of ${proxySelectedCandidate.name} recorded. Verified Paper: ${verifiedPaperCode}.`
        });
      }

      // Refresh list & reset modal
      queryClient.invalidateQueries({ queryKey: ['admin-part-b-attempts'] });
      setShowProxyModal(false);
      setActiveTab('pending');
    } catch (err: any) {
      toast({ title: "Submission failed", description: err.message, variant: "destructive" });
    } finally {
      setSubmittingProxy(false);
    }
  };

  useEffect(() => {
    setZoom(1);
    setRotation(0);
    setImageLoading(true);
    setImageError(false);
    setImageErrorReason(null);
    setResolvedUrlOverride(null);
    setSelectedQuestionMediaIndex(0);

    // Safety timeout: never leave candidate sketch stuck in loading state
    const timer = setTimeout(() => {
      setImageLoading(false);
    }, 2500);
    return () => clearTimeout(timer);
  }, [currentQIndex, selectedFileIndex, evaluatingAttempt?.id]);

  const handleAdminManualUpload = async (fileOrFiles: File | FileList | File[]) => {
    if (!evaluatingAttempt) return;
    const currentResp = responses[currentQIndex];
    if (!currentResp) return;

    const fileList: File[] = fileOrFiles instanceof File 
      ? [fileOrFiles] 
      : Array.from(fileOrFiles as any);

    if (fileList.length === 0) return;

    setAdminUploading(true);
    try {
      const currentUrls = parseFileUrls(currentResp.file_url);
      const validUrls = currentUrls.filter(u => !normalizeSubmissionUrl(u).isFilenameOnly);
      const newUrls = [...validUrls];

      for (const file of fileList) {
        const fileExt = file.name.split('.').pop() || 'jpg';
        const uniqueId = crypto.randomUUID().slice(0, 8);
        const filePath = `submissions/${evaluatingAttempt.id}/${currentResp.question_id}_manual_${uniqueId}.${fileExt}`;

        const { error: uploadError } = await supabase.storage
          .from('candidate-submissions')
          .upload(filePath, file, {
            contentType: file.type || 'image/jpeg',
            upsert: false
          });

        if (uploadError) throw uploadError;

        const { data: { publicUrl } } = supabase.storage
          .from('candidate-submissions')
          .getPublicUrl(filePath);

        newUrls.push(publicUrl);
      }

      // Upsert into exam_responses if not already recorded
      let responseId = currentResp.id;
      if (!responseId) {
        const { data: newResp, error: insErr } = await supabase
          .from('exam_responses')
          .insert({
            attempt_id: evaluatingAttempt.id,
            question_id: currentResp.question_id,
            status: 'answered',
            file_url: JSON.stringify(newUrls),
            selected_options: [],
            answer_text: null
          })
          .select('id')
          .single();
        if (insErr) throw insErr;
        responseId = newResp.id;
      } else {
        const { error: dbError } = await supabase
          .from('exam_responses')
          .update({ file_url: JSON.stringify(newUrls), status: 'answered' })
          .eq('id', responseId);

        if (dbError) throw dbError;
      }

      // Update in-memory responses state
      const updated = [...responses];
      updated[currentQIndex] = { ...currentResp, id: responseId, file_url: JSON.stringify(newUrls), status: 'answered' };
      setResponses(updated);
      setSelectedFileIndex(newUrls.length - 1);
      setResolvedUrlOverride(newUrls[newUrls.length - 1]);
      setImageError(false);
      setImageErrorReason(null);
      setImageLoading(false);

      toast({ 
        title: "Sketches Uploaded! 🎉", 
        description: `${fileList.length} page(s) attached and saved. You can now score or evaluate with AI.` 
      });
    } catch (err: any) {
      console.error("Admin upload failed:", err);
      toast({ title: "Upload Failed", description: err.message || "Could not attach image", variant: "destructive" });
    } finally {
      setAdminUploading(false);
    }
  };

  const handleUploadQuestionMedia = async (fileOrFiles: File | FileList | File[]) => {
    const currentResp = responses[currentQIndex];
    const currentQ = questions.find(q => q.id === currentResp?.question_id);
    if (!currentQ) {
      toast({ title: "No Question Selected", description: "Could not find current question", variant: "destructive" });
      return;
    }

    const fileList: File[] = fileOrFiles instanceof File 
      ? [fileOrFiles] 
      : Array.from(fileOrFiles as any);

    if (fileList.length === 0) return;

    setUploadingQuestionMedia(true);
    try {
      const existingUrls = parseQuestionMediaUrls(currentQ.media_url);
      const newUrls = [...existingUrls];

      for (const file of fileList) {
        const fileExt = file.name.split('.').pop() || 'jpg';
        const uniqueId = crypto.randomUUID().slice(0, 8);
        const filePath = `questions/${currentQ.id}_${uniqueId}.${fileExt}`;

        let uploadRes = await supabase.storage
          .from('question-media')
          .upload(filePath, file, { contentType: file.type || 'image/jpeg', upsert: false });

        let publicUrl = '';
        if (!uploadRes.error) {
          publicUrl = supabase.storage.from('question-media').getPublicUrl(filePath).data.publicUrl;
        } else {
          // Fallback to candidate-submissions bucket under submissions/ folder
          const subPath = `submissions/${filePath}`;
          const fallbackRes = await supabase.storage
            .from('candidate-submissions')
            .upload(subPath, file, { contentType: file.type || 'image/jpeg', upsert: false });
          if (fallbackRes.error) throw fallbackRes.error;
          publicUrl = supabase.storage.from('candidate-submissions').getPublicUrl(subPath).data.publicUrl;
        }

        newUrls.push(publicUrl);
      }

      const finalMediaUrl = newUrls.length === 1 ? newUrls[0] : JSON.stringify(newUrls);

      const { error: dbErr } = await supabase
        .from('exam_questions')
        .update({ media_url: finalMediaUrl })
        .eq('id', currentQ.id);

      if (dbErr) throw dbErr;

      setQuestions(prev => prev.map(q => q.id === currentQ.id ? { ...q, media_url: finalMediaUrl } : q));
      setSelectedQuestionMediaIndex(newUrls.length - 1);

      toast({
        title: "Question Reference Attached! 🎉",
        description: `${fileList.length} question reference image(s) saved permanently.`
      });
    } catch (err: any) {
      console.error("Upload question media failed:", err);
      toast({
        title: "Question Upload Failed",
        description: err.message || "Could not attach question image",
        variant: "destructive"
      });
    } finally {
      setUploadingQuestionMedia(false);
    }
  };

  const attemptSignedUrlRecovery = async (urlToRecover: string) => {
    let detectedReason: string | null = null;
    try {
      setRetryingSignedUrl(true);
      setImageErrorReason(null);
      const currentResp = responses[currentQIndex];

      // 1. First, try generating a direct signed URL from the existing path (works even for private buckets)
      let storagePath = '';
      if (urlToRecover.includes('/candidate-submissions/')) {
        storagePath = urlToRecover.split('/candidate-submissions/')[1];
      } else if (urlToRecover.startsWith('submissions/')) {
        storagePath = urlToRecover;
      }

      let candidateUrl = urlToRecover;
      let hasNewSignedUrl = false;
      if (storagePath) {
        storagePath = decodeURIComponent(storagePath.split('?')[0]);
        const { data: signedData } = await supabase.storage
          .from('candidate-submissions')
          .createSignedUrl(storagePath, 7200);

        if (signedData?.signedUrl) {
          candidateUrl = signedData.signedUrl;
          hasNewSignedUrl = true;
        }
      }

      // Probe HTTP status & content-type; auto-convert HEIC/HEIF if needed
      if (candidateUrl && (candidateUrl.startsWith('http://') || candidateUrl.startsWith('https://'))) {
        try {
          const probeRes = await fetch(candidateUrl);
          if (probeRes.ok) {
            const contentType = (probeRes.headers.get('content-type') || '').toLowerCase();
            if (isHeicFile(candidateUrl, contentType)) {
              const rawBlob = await probeRes.blob();
              const jpegBlob = await convertHeicBlobToJpeg(rawBlob, 0.9);
              const objectUrl = URL.createObjectURL(jpegBlob);
              setResolvedUrlOverride(objectUrl);
              setImageError(false);
              setImageErrorReason(null);
              setImageLoading(false);
              toast({ title: "HEIC Sketch Converted", description: "Converted iPhone HEIC image to JPEG for preview." });
              return;
            }
            if (hasNewSignedUrl) {
              setResolvedUrlOverride(candidateUrl);
              setImageError(false);
              setImageErrorReason(null);
              setImageLoading(true);
              return;
            }
            detectedReason = "File exists in storage, but the browser could not decode it as a standard image (corrupted or unsupported format).";
          } else if (probeRes.status === 404) {
            detectedReason = "File missing from storage (HTTP 404). The student's upload did not complete or was removed.";
          } else if (probeRes.status === 403 || probeRes.status === 401) {
            detectedReason = `Storage access denied (HTTP ${probeRes.status}). Check bucket or signed URL permissions.`;
          } else {
            detectedReason = `Storage returned HTTP ${probeRes.status} while loading this image.`;
          }
        } catch (probeErr) {
          console.warn("Image probe failed:", probeErr);
        }
      }

      // 2. Fallback: search storage folders for a file matching currentResp.question_id
      const foldersToSearch = [
        evaluatingAttempt?.id ? `submissions/${evaluatingAttempt.id}` : null,
        evaluatingAttempt?.candidate_id ? `submissions/proxy_${evaluatingAttempt.candidate_id}` : null,
        evaluatingAttempt?.candidate_id ? `submissions/${evaluatingAttempt.candidate_id}` : null,
        'submissions/draft',
      ].filter(Boolean) as string[];

      for (const folder of foldersToSearch) {
        const { data: listData } = await supabase.storage
          .from('candidate-submissions')
          .list(folder);

        if (listData && listData.length > 0 && currentResp?.question_id) {
          const targetFile = listData.find(f => f.name.includes(currentResp.question_id));
          if (targetFile) {
            const matchedPath = `${folder}/${targetFile.name}`;
            const { data: signedFallback } = await supabase.storage
              .from('candidate-submissions')
              .createSignedUrl(matchedPath, 7200);

            const { data: { publicUrl } } = supabase.storage
              .from('candidate-submissions')
              .getPublicUrl(matchedPath);

            let usableUrl = signedFallback?.signedUrl || publicUrl;

            if (isHeicFile(targetFile.name)) {
              try {
                const heicRes = await fetch(usableUrl);
                if (heicRes.ok) {
                  const jpegBlob = await convertHeicBlobToJpeg(await heicRes.blob(), 0.9);
                  usableUrl = URL.createObjectURL(jpegBlob);
                }
              } catch (heicErr) {
                console.warn("HEIC fallback conversion failed:", heicErr);
              }
            }

            await supabase.from('exam_responses').update({
              file_url: JSON.stringify([publicUrl])
            }).eq('id', currentResp.id);

            const updated = [...responses];
            updated[currentQIndex] = { ...currentResp, file_url: JSON.stringify([publicUrl]) };
            setResponses(updated);

            setResolvedUrlOverride(usableUrl);
            setImageError(false);
            setImageErrorReason(null);
            setImageLoading(true);
            toast({ title: "Found in Storage!", description: `Linked file: ${targetFile.name}` });
            return;
          }
        }
      }

      setImageErrorReason(detectedReason || "No matching image file was found in cloud storage. Use 'Attach Sketch File' or Ctrl+V to attach it.");
      toast({ 
        title: "No file found in cloud", 
        description: detectedReason || "Please use 'Attach Sketch File' or paste (Ctrl+V) the sketch directly.", 
        variant: "destructive" 
      });
      setImageError(true);
    } catch (e) {
      console.error("Signed URL recovery failed:", e);
      setImageErrorReason(detectedReason || "Unexpected error while recovering image from storage.");
      setImageError(true);
    } finally {
      setRetryingSignedUrl(false);
    }
  };

  // Clipboard paste listener: paste student drawing directly into evaluation
  useEffect(() => {
    const handlePaste = (e: ClipboardEvent) => {
      if (!evaluatingAttempt || !responses[currentQIndex]) return;
      const items = e.clipboardData?.items;
      if (!items) return;
      for (let i = 0; i < items.length; i++) {
        if (items[i].type.startsWith('image/')) {
          const file = items[i].getAsFile();
          if (file) {
            e.preventDefault();
            toast({ title: "Pasting Image...", description: "Attaching sketch from clipboard." });
            handleAdminManualUpload(file);
            break;
          }
        }
      }
    };
    window.addEventListener('paste', handlePaste);
    return () => window.removeEventListener('paste', handlePaste);
  }, [evaluatingAttempt, currentQIndex, responses]);

  // Note: fetchAttempts has been replaced by useQuery above

  const loadEvaluation = async (attempt: any) => {
    setLoading(true);
    setEvaluatingAttempt(attempt);
    try {
      // Get all Part B questions for this test with defensive marks retrieval
      let tqData: any[] = [];
      const tqRes = await supabase.from('exam_test_questions').select('question_id, marks').eq('test_id', attempt.test_id);
      if (tqRes.error && (tqRes.error.message?.includes('marks') || tqRes.error.code === '42703')) {
        const fallbackRes = await supabase.from('exam_test_questions').select('question_id').eq('test_id', attempt.test_id);
        tqData = fallbackRes.data || [];
      } else {
        tqData = tqRes.data || [];
      }
      const questionIds = tqData?.map(t => t.question_id) || [];
      
      const { data: qData } = await supabase.from('exam_questions').select('*').in('id', questionIds).eq('part', 'B');
      const marksMap = new Map((tqData || []).map(t => [t.question_id, t.marks]));
      const partBQs = (qData || []).map((q: any) => ({
        ...q,
        marks: marksMap.get(q.id) != null && Number(marksMap.get(q.id)) > 0 
          ? Number(marksMap.get(q.id)) 
          : (q.marks != null && Number(q.marks) > 0 ? Number(q.marks) : null)
      }));
      
      // Sort questions so it's consistent
      partBQs.sort((a, b) => a.id.localeCompare(b.id));
      
      const { data: rData } = await supabase.from('exam_responses').select('*').eq('attempt_id', attempt.id).in('question_id', partBQs.map(q => q.id));
      const awardedByQ = new Map((rData || []).map((r: any) => [r.question_id, r.marks_awarded]));
      const reconciledPartBQs = partBQs.map((q: any) => ({
        ...q,
        marks: q.marks != null
          ? resolvePartBMaxMarks(q, attempt.exam_tests, awardedByQ.get(q.id))
          : null
      }));
      setQuestions(reconciledPartBQs);
      
      // Map ALL Part B questions to response objects so unuploaded questions can be evaluated on-the-fly
      const mappedResponses = reconciledPartBQs.map(q => {
        const existing = (rData || []).find((r: any) => r.question_id === q.id);
        return existing || {
          attempt_id: attempt.id,
          question_id: q.id,
          file_url: null,
          answer_text: null,
          marks_awarded: null,
          rubric_marks: null,
          mentor_comments: null,
          mentor_improvements: null,
          mentor_loom_link: null,
          is_best_sketch: false,
          status: 'unseen'
        };
      });
      
      // Map to state
      setResponses(mappedResponses);
      setCurrentQIndex(0);
      
      if (mappedResponses.length > 0) {
        populateForm(mappedResponses[0]);
      }
      
    } catch (err: any) {
      toast({ title: "Failed to load evaluation details", description: err.message, variant: "destructive" });
      setEvaluatingAttempt(null);
    } finally {
      setLoading(false);
    }
  };
  
  const populateForm = (response: any) => {
    if (!response) return;
    setEvalForm({
      marks_awarded: response.marks_awarded !== null ? response.marks_awarded.toString() : "",
      rubric_marks: response.rubric_marks || {
        critical_thinking: "",
        ideation: "",
        storytelling: "",
        conceptualisation: "",
        representation: ""
      },
      mentor_comments: response.mentor_comments || "",
      mentor_improvements: response.mentor_improvements || "",
      mentor_loom_link: response.mentor_loom_link || "",
      is_best_sketch: Boolean(response.is_best_sketch)
    });
  };

  const toggleBestSketch = async () => {
    if (!evaluatingAttempt || responses.length === 0) return;
    const currentResponse = responses[currentQIndex];
    if (!currentResponse) return;

    const hasImage = parseFileUrls(currentResponse.file_url).length > 0;
    if (!hasImage) {
      toast({
        title: "No sketch image",
        description: "Only submissions with an uploaded sketch image can be featured as a Best Sketch.",
        variant: "destructive"
      });
      return;
    }

    const nextFeatured = !evalForm.is_best_sketch;
    const featuredAt = nextFeatured ? new Date().toISOString() : null;

    setEvalForm(prev => ({ ...prev, is_best_sketch: nextFeatured }));
    const updatedResponses = [...responses];
    updatedResponses[currentQIndex] = {
      ...currentResponse,
      is_best_sketch: nextFeatured,
      best_sketch_featured_at: featuredAt
    };
    setResponses(updatedResponses);

    try {
      if (currentResponse.id) {
        const { error } = await supabase
          .from('exam_responses')
          .update({
            is_best_sketch: nextFeatured,
            best_sketch_featured_at: featuredAt
          })
          .eq('id', currentResponse.id);
        if (error) throw error;
      }
      toast({
        title: nextFeatured ? "Featured in Best Sketches" : "Removed from Best Sketches",
        description: nextFeatured
          ? "Students can now reference this sketch in the Best Sketches gallery."
          : "This sketch is no longer featured in the student gallery."
      });
    } catch (err: any) {
      setEvalForm(prev => ({ ...prev, is_best_sketch: !nextFeatured }));
      updatedResponses[currentQIndex] = {
        ...currentResponse,
        is_best_sketch: !nextFeatured
      };
      setResponses(updatedResponses);
      toast({
        title: "Could not update Best Sketch status",
        description: err?.message || "Please ensure the Best Sketches SQL migration has been run.",
        variant: "destructive"
      });
    }
  };

  const saveCurrentQuestionDraft = async () => {
    if (!evaluatingAttempt || responses.length === 0) return;
    
    const currentResponse = responses[currentQIndex];
    if (!currentResponse) return;
    
    const roundedMarks = evalForm.marks_awarded !== "" && !isNaN(parseFloat(evalForm.marks_awarded))
      ? Math.max(0, Math.round(parseFloat(evalForm.marks_awarded) * 100) / 100)
      : null;

    // Update local state
    const updatedResponses = [...responses];
    updatedResponses[currentQIndex] = {
      ...currentResponse,
      marks_awarded: roundedMarks,
      rubric_marks: evalForm.rubric_marks,
      mentor_comments: evalForm.mentor_comments,
      mentor_improvements: evalForm.mentor_improvements,
      mentor_loom_link: evalForm.mentor_loom_link,
      is_best_sketch: evalForm.is_best_sketch
    };
    setResponses(updatedResponses);
    
    // Save to DB
    try {
      let responseId = currentResponse.id;
      if (!responseId) {
        const { data: newResp, error: insErr } = await supabase.from('exam_responses').insert({
          attempt_id: evaluatingAttempt.id,
          question_id: currentResponse.question_id,
          marks_awarded: roundedMarks,
          rubric_marks: evalForm.rubric_marks,
          mentor_comments: evalForm.mentor_comments || null,
          mentor_improvements: evalForm.mentor_improvements || null,
          mentor_loom_link: evalForm.mentor_loom_link || null,
          status: 'answered'
        }).select('id').single();
        if (insErr) throw insErr;
        responseId = newResp.id;
        updatedResponses[currentQIndex].id = responseId;
        setResponses(updatedResponses);
      } else {
        await supabase.from('exam_responses').update({
          marks_awarded: roundedMarks,
          rubric_marks: evalForm.rubric_marks,
          mentor_comments: evalForm.mentor_comments || null,
          mentor_improvements: evalForm.mentor_improvements || null,
          mentor_loom_link: evalForm.mentor_loom_link || null
        }).eq('id', responseId);
      }
      
      // Update attempt status to draft if it was pending
      if (evaluatingAttempt.part_b_evaluation_status === 'pending') {
        await supabase.from('exam_attempts').update({ part_b_evaluation_status: 'draft' }).eq('id', evaluatingAttempt.id);
        
        queryClient.setQueryData(['admin-part-b-attempts'], (old: any) => 
          (old || []).map((a: any) => a.id === evaluatingAttempt.id ? { ...a, part_b_evaluation_status: 'draft' } : a)
        );
        
        setEvaluatingAttempt({ ...evaluatingAttempt, part_b_evaluation_status: 'draft' });
      }
      
    } catch (err) {
      console.error(err);
    }
  };

  const handleNextQuestion = async () => {
    await saveCurrentQuestionDraft();
    if (currentQIndex < responses.length - 1) {
      setCurrentQIndex(currentQIndex + 1);
      populateForm(responses[currentQIndex + 1]);
    }
  };

  const handlePrevQuestion = async () => {
    await saveCurrentQuestionDraft();
    if (currentQIndex > 0) {
      setCurrentQIndex(currentQIndex - 1);
      populateForm(responses[currentQIndex - 1]);
    }
  };
  
  const submitCompleteEvaluation = async () => {
    await saveCurrentQuestionDraft();
    setSaving(true);
    try {
      // Calculate total score rounded to 2 decimal places
      let scorePartB = 0;
      responses.forEach(r => {
        if (r.marks_awarded) scorePartB += Math.max(0, parseFloat(r.marks_awarded));
      });
      // Add the currently viewed one just in case state isn't synced yet
      if (evalForm.marks_awarded !== "" && !isNaN(parseFloat(evalForm.marks_awarded))) {
         // Replace the currently viewed one in the sum calculation
         const currentRespId = responses[currentQIndex].id;
         scorePartB = 0;
         responses.forEach(r => {
            if (r.id === currentRespId) scorePartB += Math.max(0, parseFloat(evalForm.marks_awarded));
            else if (r.marks_awarded) scorePartB += Math.max(0, parseFloat(r.marks_awarded));
         });
      }
      
      scorePartB = Math.max(0, Math.round(scorePartB * 100) / 100);
      const totalScore = Math.max(0, Math.round(((evaluatingAttempt.score_part_a || 0) + scorePartB) * 100) / 100);
      
      // Update attempt
      await supabase.from('exam_attempts').update({
        score_part_b: scorePartB,
        total_score: totalScore,
        part_b_evaluation_status: 'completed',
        part_b_evaluated_at: new Date().toISOString()
      }).eq('id', evaluatingAttempt.id);
      
      // Trigger email notification via Edge Function
      try {
        await supabase.functions.invoke('send-evaluation-email', {
          body: {
            email: evaluatingAttempt.exam_candidates.email,
            candidateName: evaluatingAttempt.exam_candidates.name,
            testTitle: evaluatingAttempt.exam_tests?.title || 'Exam',
            score: totalScore.toFixed(2),
            loginUrl: `${window.location.origin}/portal/dashboard`
          }
        });
      } catch (err) {
        console.error("Failed to trigger email notification", err);
      }
      
      toast({ title: "Evaluation Complete!", description: `Candidate scored ${scorePartB} in Part B. Total Score: ${totalScore}. Email notification triggered.` });
      
      setShowConfirmModal(false);
      setEvaluatingAttempt(null);
      queryClient.invalidateQueries({ queryKey: ['admin-part-b-attempts'] });
      
    } catch (err: any) {
      toast({ title: "Failed", description: err.message, variant: "destructive" });
    } finally {
      setSaving(false);
    }
  };

  const getQuestionMaxMarks = (q: any) => {
    if (q?.marks && typeof q.marks === 'number' && q.marks > 0) return q.marks;
    const testTitleLower = (evaluatingAttempt?.exam_tests?.title || '').toLowerCase();
    const programNameLower = (evaluatingAttempt?.exam_tests?.exam_programs?.name || '').toLowerCase();
    const programFormatLower = (evaluatingAttempt?.exam_tests?.program_format || '').toLowerCase();

    const isUceed = testTitleLower.includes('uceed') || programNameLower.includes('uceed') || testTitleLower.includes('b.des') || testTitleLower.includes('bdes') || programFormatLower === 'bachelors';
    const isCeed = testTitleLower.includes('ceed') || programNameLower.includes('ceed') || testTitleLower.includes('m.des') || testTitleLower.includes('mdes') || programFormatLower === 'masters';

    if (isCeed && !testTitleLower.includes('uceed') && !programNameLower.includes('uceed')) {
      return 20;
    } else if (isUceed) {
      return 50;
    } else if (questions.length > 0) {
      return 100 / questions.length;
    }
    return 50;
  };

  const handleSingleAiEvaluate = async () => {
    const currentResp = responses[currentQIndex];
    const currentQ = questions.find(q => q.id === currentResp?.question_id);
    if (!currentResp || !currentQ) return;

    setAiEvaluatingSingle(true);
    try {
      const providerLabel = activeAiProvider === 'openai' ? `OpenAI (${configOpenaiModel})` : 'Google Gemini';
      toast({ title: `AI Evaluating with ${providerLabel}...`, description: "Analyzing sketch and formulating 30-40 word review & action plan." });

      const fileUrls = parseFileUrls(currentResp.file_url);
      const activeFileUrl = fileUrls.length > 0 ? normalizeSubmissionUrl(fileUrls[0]).url : null;
      const qMaxMarks = getQuestionMaxMarks(currentQ);
      const previousFeedback = responses
        .filter(
          (r) =>
            r.id !== currentResp.id &&
            r.mentor_comments &&
            r.mentor_comments !== "no answer provided"
        )
        .map((r) => ({
          comment: r.mentor_comments || "",
          improvement: r.mentor_improvements || ""
        }));

      const result = await evaluatePartBWithAI({
        questionText: currentQ.content_text || "",
        questionMediaUrl: currentQ.media_url ? resolveQuestionMediaUrl(currentQ.media_url) : null,
        candidateFileUrl: activeFileUrl,
        candidateAnswerText: currentResp.answer_text,
        maxMarks: qMaxMarks,
        provider: activeAiProvider,
        openaiKey: configOpenaiKey.trim() || undefined,
        openaiModel: configOpenaiModel,
        geminiKey: configGeminiKey.trim() || undefined,
        geminiModel: configGeminiModel,
        questionIndex: currentQIndex,
        previousFeedback,
      });

      setEvalForm(prev => ({
        ...prev,
        marks_awarded: result.marks_awarded.toString(),
        rubric_marks: {
          critical_thinking: String(result.rubric_marks.critical_thinking ?? ""),
          ideation: String(result.rubric_marks.ideation ?? ""),
          storytelling: String(result.rubric_marks.storytelling ?? ""),
          conceptualisation: String(result.rubric_marks.conceptualisation ?? ""),
          representation: String(result.rubric_marks.representation ?? "")
        },
        mentor_comments: result.mentor_comments,
        mentor_improvements: result.mentor_improvements || prev.mentor_improvements
      }));

      // Update response in state
      const updated = [...responses];
      updated[currentQIndex] = {
        ...currentResp,
        marks_awarded: result.marks_awarded,
        rubric_marks: result.rubric_marks,
        mentor_comments: result.mentor_comments,
        mentor_improvements: result.mentor_improvements || currentResp.mentor_improvements
      };
      setResponses(updated);

      toast({ 
        title: "AI Evaluation Ready", 
        description: `Scored ${result.marks_awarded}/${qMaxMarks} via ${providerLabel}. Please review and save.` 
      });
    } catch (err: any) {
      console.error("AI Evaluation failed:", err);
      toast({ title: "AI Evaluation Failed", description: err.message, variant: "destructive" });
    } finally {
      setAiEvaluatingSingle(false);
    }
  };

  const handleBatchAiEvaluate = async () => {
    if (!responses || responses.length === 0) return;
    setAiEvaluatingBatch(true);
    setShowBatchModal(true);
    setBatchProgress({ current: 0, total: responses.length, currentQuestion: "" });

    try {
      const updatedResponses = [...responses];

      let completedCount = 0;
      let successCount = 0;
      const failureErrors: string[] = [];

      const BATCH_CONCURRENCY = 1;
      const generatedFeedback: Array<{ comment: string; improvement: string }> = [];
      setBatchProgress({
        current: 0,
        total: responses.length,
        currentQuestion: `Evaluating ${responses.length} questions sequentially for tailored non-repetitive feedback...`
      });

      const evaluateOne = async (resp: (typeof responses)[number], i: number) => {
        const q = questions.find(item => item.id === resp.question_id);
        if (!q) return;

        const fileUrls = parseFileUrls(resp.file_url);
        const activeFileUrl = fileUrls.length > 0 ? normalizeSubmissionUrl(fileUrls[0]).url : null;
        const qMaxMarks = getQuestionMaxMarks(q);

        try {
          const result = await evaluatePartBWithAI({
            questionText: q.content_text || "",
            questionMediaUrl: q.media_url ? resolveQuestionMediaUrl(q.media_url) : null,
            candidateFileUrl: activeFileUrl,
            candidateAnswerText: resp.answer_text,
            maxMarks: qMaxMarks,
            provider: activeAiProvider,
            openaiKey: configOpenaiKey.trim() || undefined,
            openaiModel: configOpenaiModel,
            geminiKey: configGeminiKey.trim() || undefined,
            geminiModel: configGeminiModel,
            questionIndex: i,
            previousFeedback: [...generatedFeedback],
          });

          if (result.mentor_comments && result.mentor_comments !== "no answer provided") {
            generatedFeedback.push({
              comment: result.mentor_comments,
              improvement: result.mentor_improvements || ""
            });
          }

          updatedResponses[i] = {
            ...resp,
            marks_awarded: result.marks_awarded,
            rubric_marks: result.rubric_marks,
            mentor_comments: result.mentor_comments,
            mentor_improvements: result.mentor_improvements || resp.mentor_improvements
          };
          successCount++;

          // Save to database
          await supabase.from('exam_responses').update({
            marks_awarded: result.marks_awarded,
            rubric_marks: result.rubric_marks,
            mentor_comments: result.mentor_comments,
            mentor_improvements: result.mentor_improvements || null,
            ai_evaluated: true
          }).eq('id', resp.id);

        } catch (qErr: any) {
          const errMsg = qErr?.message || String(qErr);
          failureErrors.push(`Question ${i + 1}: ${errMsg}`);
          console.error(`AI failed for question ${i + 1}:`, qErr);
        } finally {
          completedCount++;
          setBatchProgress({
            current: completedCount,
            total: responses.length,
            currentQuestion: `Evaluated ${completedCount} of ${responses.length} questions...`
          });
        }
      };

      for (let start = 0; start < responses.length; start += BATCH_CONCURRENCY) {
        const chunk = responses.slice(start, start + BATCH_CONCURRENCY);
        await Promise.allSettled(
          chunk.map((resp, offset) => evaluateOne(resp, start + offset))
        );
      }

      setResponses(updatedResponses);
      if (updatedResponses[currentQIndex]) {
        populateForm(updatedResponses[currentQIndex]);
      }

      if (successCount > 0 && evaluatingAttempt.part_b_evaluation_status === 'pending') {
        await supabase.from('exam_attempts').update({ part_b_evaluation_status: 'draft' }).eq('id', evaluatingAttempt.id);
        setEvaluatingAttempt({ ...evaluatingAttempt, part_b_evaluation_status: 'draft' });
      }

      if (failureErrors.length === responses.length) {
        toast({ 
          title: "Batch AI Evaluation Failed", 
          description: failureErrors[0] || "All questions failed evaluation.", 
          variant: "destructive" 
        });
      } else if (failureErrors.length > 0) {
        toast({ 
          title: "Batch AI Evaluation Partial", 
          description: `${successCount} evaluated successfully, ${failureErrors.length} failed. (${failureErrors[0]})`, 
          variant: "destructive" 
        });
      } else {
        toast({ 
          title: "Batch AI Evaluation Finished!", 
          description: `All ${responses.length} Part B questions evaluated. Review responses and verify.` 
        });
      }
    } catch (err: any) {
      toast({ title: "Batch Evaluation Error", description: err.message, variant: "destructive" });
    } finally {
      setAiEvaluatingBatch(false);
      setShowBatchModal(false);
    }
  };

  if (isLoadingAttempts && !evaluatingAttempt) {
    return <div className="flex items-center justify-center py-20 text-foreground/40"><Loader2 className="w-8 h-8 animate-spin text-primary" /></div>;
  }

  // -------------------------------------------------------------
  // LIST VIEW
  // -------------------------------------------------------------
  if (!evaluatingAttempt) {
    return (
      <div className="space-y-6 pb-12 animate-in fade-in duration-300">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-semibold text-[#262626]">Part B Evaluations</h1>
            <p className="text-sm text-[#262626]/50 mt-1">Review and grade subjective candidate submissions.</p>
          </div>
          <div className="flex items-center gap-2.5">
            <Button
              onClick={() => setShowAiSettingsModal(true)}
              variant="outline"
              size="sm"
              className="h-9 px-3.5 text-xs font-semibold gap-1.5 border-black/15 hover:bg-black/5"
            >
              <Settings className="w-3.5 h-3.5 text-purple-600" />
              <span>AI Evaluator</span>
            </Button>
            <Button
              onClick={() => {
                setProxySelectedCandidate(null);
                setProxyCandidateFilter('focus_batch');
                setProxyCandidateSearch('');
                setProxySelectedTestId('');
                setProxyTestQuestions([]);
                setProxyResponses({});
                setShowProxyModal(true);
              }}
              size="sm"
              className="h-9 px-4 text-xs font-bold gap-1.5 bg-primary hover:bg-primary/90 text-white shadow-xs"
            >
              <Plus className="w-4 h-4" />
              <span>Submit on Behalf of Student</span>
            </Button>
          </div>
        </div>

        {/* Search & View Mode Switcher Toolbar */}
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 p-3 bg-white rounded-2xl border border-black/5 shadow-2xs">
          <div className="flex flex-wrap items-center gap-2.5">
            {/* Live Search Input */}
            <div className="relative w-full sm:w-72">
              <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-foreground/40" />
              <Input
                type="text"
                placeholder="Search student, DF ID, test code or title..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="h-9 pl-9 pr-3 text-xs bg-black/[0.02] border-black/10 rounded-xl"
              />
              {searchQuery && (
                <button 
                  onClick={() => setSearchQuery('')}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-foreground/40 hover:text-foreground text-xs"
                >
                  ✕
                </button>
              )}
            </div>

            {/* Test Paper Dropdown Filter */}
            <div className="flex items-center gap-1.5 bg-black/[0.03] border border-black/10 rounded-xl px-2.5 py-1">
              <Layers className="w-3.5 h-3.5 text-foreground/50 shrink-0" />
              <select
                value={selectedTestFilter}
                onChange={(e) => setSelectedTestFilter(e.target.value)}
                className="h-7 text-xs bg-transparent border-0 focus:outline-none text-[#262626] font-medium max-w-[260px] truncate cursor-pointer"
              >
                <option value="all">All Test Papers ({availableTests.reduce((sum, t) => sum + t.count, 0)})</option>
                {availableTests.map((t: any) => (
                  <option key={t.id} value={t.id}>
                    {t.test_code ? `[${t.test_code}] ` : ''}{t.title} ({t.count})
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Status Filter Tabs */}
          <div className="flex gap-1.5 p-1 bg-black/5 rounded-xl text-xs font-semibold self-start lg:self-auto">
            <button 
              onClick={() => { setActiveTab('pending'); setPage(0); }}
              className={`px-3 py-1.5 rounded-lg transition-all ${activeTab === 'pending' ? 'bg-white shadow-xs text-primary font-bold' : 'text-foreground/60 hover:text-foreground'}`}
            >
              Pending {activeTab === 'pending' && attemptsData?.total !== undefined && <span className="ml-1 opacity-70 font-mono">({attemptsData.total})</span>}
            </button>
            <button 
              onClick={() => { setActiveTab('draft'); setPage(0); }}
              className={`px-3 py-1.5 rounded-lg transition-all ${activeTab === 'draft' ? 'bg-white shadow-xs text-orange-600 font-bold' : 'text-foreground/60 hover:text-foreground'}`}
            >
              Drafts {activeTab === 'draft' && attemptsData?.total !== undefined && <span className="ml-1 opacity-70 font-mono">({attemptsData.total})</span>}
            </button>
            <button 
              onClick={() => { setActiveTab('completed'); setPage(0); }}
              className={`px-3 py-1.5 rounded-lg transition-all ${activeTab === 'completed' ? 'bg-white shadow-xs text-green-600 font-bold' : 'text-foreground/60 hover:text-foreground'}`}
            >
              Evaluated {activeTab === 'completed' && attemptsData?.total !== undefined && <span className="ml-1 opacity-70 font-mono">({attemptsData.total})</span>}
            </button>
          </div>
        </div>

        {/* Evaluations Table */}
        <div className="bg-white rounded-2xl border border-black/5 overflow-hidden shadow-2xs">
          <div className="grid grid-cols-12 gap-4 border-b border-black/5 p-4 bg-background/50 text-xs font-semibold text-foreground/50 uppercase tracking-widest hidden md:grid">
            <div className="col-span-3">Candidate</div>
            <div className="col-span-3">Test Paper</div>
            <div className="col-span-2">Submitted Date</div>
            <div className="col-span-2">Scores</div>
            <div className="col-span-2 text-right">Action</div>
          </div>
          <div className="divide-y divide-black/5">
            {filteredAttempts.map(attempt => (
              <div key={attempt.id} className="grid grid-cols-1 md:grid-cols-12 gap-4 py-3.5 px-4 items-center hover:bg-background/30 transition-colors text-sm">
                <div className="col-span-3 flex flex-col justify-center">
                  <p className="font-bold text-[#262626] leading-tight flex items-center gap-1.5">
                    <span>{attempt.exam_candidates?.name}</span>
                    {attempt.exam_candidates?.access_level === 'focus_batch' && (
                      <span className="px-1.5 py-0.5 rounded-full text-[10px] font-bold bg-green-100 text-green-700">
                        FB
                      </span>
                    )}
                  </p>
                  <p className="text-[11px] text-foreground/50 mt-0.5 font-mono">{attempt.exam_candidates?.unique_id}</p>
                </div>
                <div className="col-span-3 text-foreground/70 font-semibold truncate text-xs flex items-center gap-1.5" title={attempt.exam_tests?.title}>
                  {attempt.exam_tests?.test_code && (
                    <span className="bg-primary/10 text-primary border border-primary/20 px-2 py-0.5 rounded text-[10px] font-mono font-bold shrink-0">
                      {attempt.exam_tests.test_code}
                    </span>
                  )}
                  <span className="truncate">{attempt.exam_tests?.title || 'Unknown Test'}</span>
                </div>
                <div className="col-span-2 text-foreground/60 text-xs font-medium">
                  {formatSubmissionDate(attempt.completed_at)}
                </div>
                <div className="col-span-2 flex flex-wrap gap-1.5 items-center">
                  {attempt.total_part_a > 0 && (
                    <span className="px-1.5 py-0.5 bg-green-50 text-green-700 rounded text-[10px] font-bold border border-green-200">
                      A: {formatScore(attempt.score_part_a)}/{attempt.total_part_a}
                    </span>
                  )}
                  {attempt.score_part_b !== null && (
                    <span className="px-1.5 py-0.5 bg-orange-50 text-orange-700 rounded text-[10px] font-bold border border-orange-200">
                      B: {formatScore(attempt.score_part_b)}
                    </span>
                  )}
                  {attempt.total_score !== null && (
                    <span className="px-1.5 py-0.5 bg-primary/10 text-primary rounded text-[10px] font-black border border-primary/20">
                      Total: {formatScore(attempt.total_score)}
                    </span>
                  )}
                  {attempt.total_part_a === 0 && attempt.score_part_b === null && (
                    <span className="text-[11px] font-medium text-foreground/40 italic">Pending</span>
                  )}
                </div>
                <div className="col-span-2 flex justify-end">
                  <Button 
                    onClick={() => loadEvaluation(attempt)} 
                    variant={activeTab === 'completed' ? "outline" : "default"}
                    size="sm"
                    className={`h-7 px-3 font-bold text-xs rounded-md ${activeTab === 'completed' ? '' : 'bg-primary text-white hover:bg-primary/90 shadow-2xs'}`}
                  >
                    {activeTab === 'completed' ? 'Edit' : activeTab === 'draft' ? 'Resume' : 'Evaluate'}
                  </Button>
                </div>
              </div>
            ))}
            {filteredAttempts.length === 0 && (
              <div className="p-12 text-center text-foreground/40">
                <PenTool className="w-12 h-12 mx-auto mb-3 opacity-30" />
                <p>No evaluations found in this category.</p>
              </div>
            )}
          </div>
        </div>


        {/* Pagination */}
        {totalPages > 1 && (
          <div className="flex items-center justify-between">
            <span className="text-xs text-foreground/50">
              Page {page + 1} of {totalPages} &mdash; {attemptsData?.total} total
            </span>
            <div className="flex items-center gap-2">
              <Button variant="outline" size="sm" disabled={page === 0 || isLoadingAttempts} onClick={() => setPage(p => p - 1)} className="h-8 w-8 p-0">
                <ChevronLeft className="w-4 h-4" />
              </Button>
              <Button variant="outline" size="sm" disabled={page >= totalPages - 1 || isLoadingAttempts} onClick={() => setPage(p => p + 1)} className="h-8 w-8 p-0">
                <ChevronRight className="w-4 h-4" />
              </Button>
            </div>
          </div>
        )}

        {/* AI Configuration Modal (List View) */}
        <Dialog open={showAiSettingsModal} onOpenChange={setShowAiSettingsModal}>
          <DialogContent className="max-w-lg rounded-2xl p-6">
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2 text-lg">
                <Sparkles className="w-5 h-5 text-purple-600" />
                Configure AI Evaluator
              </DialogTitle>
              <DialogDescription>
                Choose between OpenAI (GPT-4o) or Google Gemini for evaluating sketches against NID rubrics.
              </DialogDescription>
            </DialogHeader>

            <div className="space-y-4 py-3">
              <div>
                <label className="block text-xs font-bold text-foreground/70 uppercase tracking-wider mb-2">
                  Active Provider
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => { 
                      setActiveAiProvider('openai'); 
                      setTestAiResult(null); 
                      try { localStorage.setItem("df_ai_provider", "openai"); } catch (e) {}
                    }}
                    className={`p-3 rounded-xl border text-left transition-all ${
                      activeAiProvider === 'openai' 
                        ? 'border-purple-600 bg-purple-50 text-purple-900 shadow-xs' 
                        : 'border-black/10 bg-white hover:bg-black/5 text-foreground/70'
                    }`}
                  >
                    <div className="font-bold text-xs flex items-center justify-between">
                      <span>OpenAI</span>
                      {activeAiProvider === 'openai' && <span className="text-[10px] bg-purple-600 text-white px-1.5 py-0.5 rounded">Active</span>}
                    </div>
                    <p className="text-[11px] text-foreground/50 mt-1">GPT-4o / GPT-4o-mini</p>
                  </button>

                  <button
                    type="button"
                    onClick={() => { 
                      setActiveAiProvider('gemini'); 
                      setTestAiResult(null); 
                      try { localStorage.setItem("df_ai_provider", "gemini"); } catch (e) {}
                    }}
                    className={`p-3 rounded-xl border text-left transition-all ${
                      activeAiProvider === 'gemini' 
                        ? 'border-purple-600 bg-purple-50 text-purple-900 shadow-xs' 
                        : 'border-black/10 bg-white hover:bg-black/5 text-foreground/70'
                    }`}
                  >
                    <div className="font-bold text-xs flex items-center justify-between">
                      <span>Google Gemini</span>
                      {activeAiProvider === 'gemini' && <span className="text-[10px] bg-purple-600 text-white px-1.5 py-0.5 rounded">Active</span>}
                    </div>
                    <p className="text-[11px] text-foreground/50 mt-1">gemini-flash-latest</p>
                  </button>
                </div>
              </div>

              {activeAiProvider === 'openai' ? (
                <div className="space-y-3 pt-2 border-t border-black/5">
                  <div>
                    <label className="block text-xs font-semibold text-foreground/80 mb-1">
                      OpenAI API Key
                    </label>
                    <input
                      type="password"
                      placeholder="sk-proj-..."
                      value={configOpenaiKey}
                      onChange={(e) => setConfigOpenaiKey(e.target.value)}
                      className="w-full text-xs p-2.5 rounded-lg border border-black/15 bg-white focus:outline-none focus:ring-2 focus:ring-purple-500 font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-foreground/80 mb-1">
                      Model
                    </label>
                    <select
                      value={configOpenaiModel}
                      onChange={(e) => setConfigOpenaiModel(e.target.value)}
                      className="w-full text-xs p-2.5 rounded-lg border border-black/15 bg-white focus:outline-none focus:ring-2 focus:ring-purple-500"
                    >
                      <option value="gpt-4o-mini">gpt-4o-mini (Faster & cost-effective)</option>
                      <option value="gpt-4o">gpt-4o (Highest reasoning & visual accuracy)</option>
                    </select>
                  </div>
                </div>
              ) : (
                <div className="space-y-3 pt-2 border-t border-black/5">
                  <div>
                    <label className="block text-xs font-semibold text-foreground/80 mb-1">
                      Gemini API Key
                    </label>
                    <input
                      type="password"
                      placeholder="AIzaSy..."
                      value={configGeminiKey}
                      onChange={(e) => setConfigGeminiKey(e.target.value)}
                      className="w-full text-xs p-2.5 rounded-lg border border-black/15 bg-white focus:outline-none focus:ring-2 focus:ring-purple-500 font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-foreground/80 mb-1">
                      Model
                    </label>
                    <select
                      value={configGeminiModel}
                      onChange={(e) => setConfigGeminiModel(e.target.value)}
                      className="w-full text-xs p-2.5 rounded-lg border border-black/15 bg-white focus:outline-none focus:ring-2 focus:ring-purple-500"
                    >
                      <option value="gemini-flash-latest">gemini-flash-latest (Recommended)</option>
                      <option value="gemini-2.0-flash">gemini-2.0-flash</option>
                    </select>
                  </div>
                </div>
              )}

              {testAiResult && (
                <div className={`p-3 rounded-lg text-xs leading-relaxed ${
                  testAiResult.startsWith("✅") 
                    ? "bg-emerald-50 text-emerald-900 border border-emerald-200" 
                    : testAiResult.startsWith("⚠️")
                    ? "bg-amber-50 text-amber-900 border border-amber-200 font-medium"
                    : "bg-red-50 text-red-900 border border-red-200"
                }`}>
                  {testAiResult}
                </div>
              )}
            </div>

            <DialogFooter className="gap-2 sm:gap-0">
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={testingAiKey}
                onClick={handleTestAiKey}
                className="text-xs font-semibold"
              >
                {testingAiKey ? <Loader2 className="w-3.5 h-3.5 animate-spin mr-1.5" /> : null}
                Test Connection
              </Button>
              <Button
                type="button"
                size="sm"
                disabled={savingAiSettings}
                onClick={handleSaveAiSettings}
                className="text-xs font-bold bg-purple-600 hover:bg-purple-700 text-white"
              >
                {savingAiSettings ? <Loader2 className="w-3.5 h-3.5 animate-spin mr-1.5" /> : null}
                Save Settings
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        {/* Admin Proxy Submission Modal (List View) */}
        <Dialog open={showProxyModal} onOpenChange={setShowProxyModal}>
          <DialogContent className="max-w-4xl max-h-[92vh] flex flex-col p-0 overflow-hidden rounded-2xl">
            <DialogHeader className="p-6 pb-4 border-b shrink-0">
              <DialogTitle className="text-xl font-bold text-[#262626] flex items-center gap-2">
                <Plus className="w-5 h-5 text-primary" />
                <span>Submit on Behalf of Student</span>
              </DialogTitle>
              <DialogDescription className="text-xs text-foreground/60">
                Create an exam submission for a student who could not complete their upload due to connectivity or technical issues.
              </DialogDescription>
            </DialogHeader>

            <div className="flex-1 overflow-y-auto p-6 space-y-6 custom-scrollbar">
              {/* Step 1: Candidate Selection */}
              <div>
                <div className="flex items-center justify-between mb-2">
                  <label className="block text-xs font-bold text-foreground/70 uppercase tracking-wider">
                    1. Select Student
                  </label>
                  {proxySelectedCandidate && (
                    <span className="text-[11px] font-medium text-emerald-600">Student selected</span>
                  )}
                </div>

                {/* Filter Tabs: Focus Batch (default) / Material / Generic / All */}
                <div className="flex flex-wrap items-center gap-1.5 p-1 bg-black/5 rounded-xl border border-black/5 w-fit mb-3">
                  <button
                    type="button"
                    onClick={() => setProxyCandidateFilter('focus_batch')}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                      proxyCandidateFilter === 'focus_batch'
                        ? 'bg-emerald-600 text-white shadow-xs font-bold'
                        : 'text-foreground/70 hover:text-foreground hover:bg-black/5'
                    }`}
                  >
                    Focus Batch
                  </button>
                  <button
                    type="button"
                    onClick={() => setProxyCandidateFilter('materials_only')}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                      proxyCandidateFilter === 'materials_only'
                        ? 'bg-blue-600 text-white shadow-xs font-bold'
                        : 'text-foreground/70 hover:text-foreground hover:bg-black/5'
                    }`}
                  >
                    Material
                  </button>
                  <button
                    type="button"
                    onClick={() => setProxyCandidateFilter('generic')}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                      proxyCandidateFilter === 'generic'
                        ? 'bg-zinc-800 text-white shadow-xs font-bold'
                        : 'text-foreground/70 hover:text-foreground hover:bg-black/5'
                    }`}
                  >
                    Generic
                  </button>
                  <button
                    type="button"
                    onClick={() => setProxyCandidateFilter('all')}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                      proxyCandidateFilter === 'all'
                        ? 'bg-zinc-800 text-white shadow-xs font-bold'
                        : 'text-foreground/70 hover:text-foreground hover:bg-black/5'
                    }`}
                  >
                    All Students
                  </button>
                </div>

                <div className="space-y-2">
                  <input
                    type="text"
                    placeholder="Search student by name, email, or DF ID…"
                    value={proxyCandidateSearch}
                    onChange={(e) => setProxyCandidateSearch(e.target.value)}
                    className="w-full text-xs p-2.5 rounded-xl border border-black/10 bg-background/50 focus:outline-none focus:ring-2 focus:ring-primary/20"
                  />

                  {proxySelectedCandidate ? (
                    <div className="p-3 rounded-xl bg-primary/5 border border-primary/20 flex items-center justify-between">
                      <div className="flex items-center gap-2.5">
                        <div className="w-8 h-8 rounded-full bg-primary/20 text-primary font-bold text-xs flex items-center justify-center">
                          {proxySelectedCandidate.name?.charAt(0) || 'S'}
                        </div>
                        <div>
                          <div className="text-xs font-bold text-[#262626] flex items-center gap-1.5">
                            <span>{proxySelectedCandidate.name}</span>
                            {(proxySelectedCandidate.access_level === 'focus_batch' || proxySelectedCandidate.has_focus_mocks_access) && (
                              <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-green-100 text-green-800 border border-green-200">
                                Focus Batch
                              </span>
                            )}
                            {proxySelectedCandidate.access_level === 'materials_only' && (
                              <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-blue-100 text-blue-800 border border-blue-200">
                                Material
                              </span>
                            )}
                            {proxySelectedCandidate.education_level && (
                              <span className="px-1.5 py-0.5 rounded text-[10px] font-medium bg-black/5 text-foreground/60">
                                {proxySelectedCandidate.education_level === 'bachelors' ? 'B.Des' : proxySelectedCandidate.education_level === 'masters' ? 'M.Des' : proxySelectedCandidate.education_level}
                              </span>
                            )}
                          </div>
                          <div className="text-[11px] text-foreground/50">{proxySelectedCandidate.email} • {proxySelectedCandidate.unique_id}</div>
                        </div>
                      </div>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => {
                          setProxySelectedCandidate(null);
                          setProxyExistingAttempt(null);
                          setProxyExistingResponses({});
                        }}
                        className="text-xs h-7 text-foreground/50 hover:text-red-600"
                      >
                        Change
                      </Button>
                    </div>
                  ) : (
                    <div className="max-h-48 overflow-y-auto border border-black/10 rounded-xl divide-y divide-black/5 bg-white">
                      {proxyCandidates.length === 0 ? (
                        <div className="p-4 text-center text-xs text-foreground/40">
                          No students found in {proxyCandidateFilter.replace('_', ' ')}
                        </div>
                      ) : (
                        proxyCandidates.map((cand: any) => {
                          const isFocus = cand.access_level === 'focus_batch' || cand.has_focus_mocks_access;
                          const isMaterial = cand.access_level === 'materials_only';
                          return (
                            <div
                              key={cand.id}
                              onClick={() => handleSelectProxyCandidate(cand)}
                              className="p-2.5 hover:bg-black/5 cursor-pointer flex items-center justify-between transition-colors"
                            >
                              <div>
                                <div className="text-xs font-semibold text-[#262626] flex items-center gap-1.5">
                                  <span>{cand.name}</span>
                                  {isFocus && (
                                    <span className="px-1.5 py-0.5 rounded text-[9px] font-bold bg-green-100 text-green-800 border border-green-200">
                                      Focus
                                    </span>
                                  )}
                                  {isMaterial && (
                                    <span className="px-1.5 py-0.5 rounded text-[9px] font-bold bg-blue-100 text-blue-800 border border-blue-200">
                                      Material
                                    </span>
                                  )}
                                  {!isFocus && !isMaterial && (
                                    <span className="px-1.5 py-0.5 rounded text-[9px] font-medium bg-black/5 text-foreground/60">
                                      Generic
                                    </span>
                                  )}
                                  {cand.education_level && (
                                    <span className="text-[10px] text-foreground/40">
                                      ({cand.education_level === 'bachelors' ? 'B.Des' : cand.education_level === 'masters' ? 'M.Des' : cand.education_level})
                                    </span>
                                  )}
                                </div>
                                <div className="text-[10px] text-foreground/50">{cand.email} • {cand.unique_id}</div>
                              </div>
                              <Button size="sm" variant="outline" className="h-6 text-[10px] px-2">Select</Button>
                            </div>
                          );
                        })
                      )}
                    </div>
                  )}
                </div>
              </div>

              {/* Step 2: Test Selection & Verified Paper Verification */}
              <div>
                <label className="block text-xs font-bold text-foreground/70 uppercase tracking-wider mb-2">
                  2. Select Exam Test
                </label>
                <select
                  value={proxySelectedTestId}
                  onChange={(e) => handleSelectProxyTest(e.target.value)}
                  className="w-full text-xs p-2.5 rounded-xl border border-black/10 bg-white focus:outline-none focus:ring-2 focus:ring-primary/20"
                >
                  <option value="">{isLoadingProxyTests ? "Loading tests..." : "-- Choose Test --"}</option>
                  {proxyTests.map((t: any) => {
                    const isFocus = t.is_focus_batch;
                    const prog = t.exam_programs?.name || (t.program_format === 'bachelors' ? 'B.Des' : t.program_format === 'masters' ? 'M.Des' : 'All');
                    return (
                      <option key={t.id} value={t.id}>
                        {t.test_code ? `[${t.test_code}] ` : ''}{t.title} • {isFocus ? 'Focus Batch' : 'Generic'} ({prog})
                      </option>
                    );
                  })}
                </select>

                {/* Verified Paper ID Display */}
                {proxySelectedTestId && (() => {
                  const selTest = proxyTests.find((t: any) => t.id === proxySelectedTestId);
                  return (
                    <div className="flex flex-wrap items-center gap-2 mt-2 px-3 py-2 rounded-xl bg-black/[0.03] border border-black/5 text-xs">
                      <span className="font-semibold text-foreground/60">Verified Paper ID:</span>
                      <code className="font-mono font-bold text-primary px-1.5 py-0.5 rounded bg-primary/10 border border-primary/20">
                        {selTest?.test_code || proxySelectedTestId}
                      </code>
                      <span className="text-foreground/40">•</span>
                      <span className="text-[#262626] font-medium">{selTest?.title}</span>
                    </div>
                  );
                })()}

                {proxyLoadingQuestions && (
                  <div className="flex items-center gap-2 mt-2 text-xs text-foreground/60">
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-primary" />
                    <span>Loading questions for selected exam...</span>
                  </div>
                )}

                {proxyCheckingExisting && (
                  <div className="flex items-center gap-2 mt-2 text-xs text-foreground/60">
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-amber-600" />
                    <span>Checking database for student's previous attempt on this paper...</span>
                  </div>
                )}

                {/* Existing Submission Detected Banner */}
                {proxyExistingAttempt && (
                  <div className="mt-3 p-4 rounded-xl border border-amber-300 bg-amber-50/80 space-y-3">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                      <div className="flex items-start gap-2.5">
                        <AlertCircle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="text-xs font-bold text-amber-950">
                              Existing Submission Found in Database (Attempt #{proxyExistingAttempt.attempt_number || 1})
                            </span>
                            <span className="px-1.5 py-0.2 rounded text-[10px] font-bold bg-amber-200/80 text-amber-900 border border-amber-300 capitalize">
                              {proxyExistingAttempt.status}
                            </span>
                          </div>
                          <p className="text-[11px] text-amber-900/80 mt-0.5">
                            Submitted: {formatSubmissionDate(proxyExistingAttempt.completed_at || proxyExistingAttempt.created_at)} • {
                              Object.values(proxyExistingResponses).reduce((sum, r) => sum + r.fileUrls.length, 0)
                            } sketch(es) already in system
                          </p>
                        </div>
                      </div>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => setShowViewExistingModal(true)}
                        className="h-8 text-xs font-bold bg-white hover:bg-amber-100/60 border-amber-300 text-amber-950 gap-1.5 shrink-0 shadow-2xs"
                      >
                        <Eye className="w-3.5 h-3.5 text-amber-700" />
                        <span>View Student Submission</span>
                      </Button>
                    </div>

                    <div className="pt-2.5 border-t border-amber-200/70 flex items-center justify-between">
                      <label className="flex items-center gap-2 cursor-pointer select-none">
                        <input
                          type="checkbox"
                          checked={proxyMergeMode}
                          onChange={(e) => {
                            const checked = e.target.checked;
                            setProxyMergeMode(checked);
                            if (checked) {
                              setProxyResponses(prev => {
                                const updated = { ...prev };
                                proxyTestQuestions.forEach(q => {
                                  const ex = proxyExistingResponses[q.id];
                                  if (ex && (ex.fileUrls.length > 0 || ex.answerText)) {
                                    updated[q.id] = {
                                      fileUrls: [...ex.fileUrls],
                                      answerText: ex.answerText || ''
                                    };
                                  }
                                });
                                return updated;
                              });
                            }
                          }}
                          className="w-4 h-4 rounded border-amber-400 text-primary focus:ring-primary/20 accent-primary"
                        />
                        <span className="text-xs font-bold text-amber-950">
                          Merge & Update Existing Attempt (Recommended)
                        </span>
                      </label>
                      <span className="text-[10px] text-amber-800/80 hidden sm:inline">
                        Prevents duplicate attempts & syncs backend upload directly
                      </span>
                    </div>
                  </div>
                )}
              </div>

              {/* Step 3: Question-wise Solutions */}
              {proxySelectedTestId && (
                <div className="space-y-4 pt-2">
                  <label className="block text-xs font-bold text-foreground/70 uppercase tracking-wider">
                    3. Upload Solutions Question-Wise ({proxyTestQuestions.length} Questions)
                  </label>

                  {proxyTestQuestions.length === 0 ? (
                    <div className="p-4 rounded-xl bg-black/5 text-center text-xs text-foreground/50">
                      {proxyLoadingQuestions ? "Loading questions..." : "This test has no Part B questions configured."}
                    </div>
                  ) : (
                    proxyTestQuestions.map((q, idx) => {
                      const resp = proxyResponses[q.id] || { fileUrls: [], answerText: '' };
                      return (
                        <div key={q.id} className="p-4 rounded-xl border border-black/10 bg-black/[0.01] space-y-3">
                          <div className="flex flex-col gap-1.5">
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-xs font-bold text-[#262626]">
                                Q{idx + 1}. {q.pyq_tag ? cleanPlainText(q.pyq_tag) : `Question ${idx + 1}`}
                              </span>
                              <span className="text-[11px] font-bold px-2 py-0.5 rounded bg-primary/10 text-primary border border-primary/20 shrink-0">
                                {resolvePartBMaxMarks(q, evaluatingAttempt?.exam_tests)} Marks
                              </span>
                            </div>
                            {q.content_text && (
                              <div className="text-xs text-foreground/80 bg-black/[0.03] p-3 rounded-lg border border-black/5 whitespace-pre-line leading-relaxed font-normal">
                                {cleanPlainText(q.content_text)}
                              </div>
                            )}
                          </div>

                          {/* Sketches Uploaded */}
                          <div>
                            <label className="block text-[11px] font-semibold text-foreground/60 mb-1.5">
                              Sketches / Photos ({resp.fileUrls.length} attached)
                            </label>

                            {resp.fileUrls.length > 0 && (
                              <div className="flex flex-wrap gap-2 mb-2">
                                {resp.fileUrls.map((url, i) => (
                                  <div key={i} className="relative w-16 h-16 rounded-lg overflow-hidden border border-black/10">
                                    <img src={url} alt="Thumbnail" className="w-full h-full object-cover" />
                                    <button
                                      type="button"
                                      onClick={() => {
                                        const updated = resp.fileUrls.filter((_, idx2) => idx2 !== i);
                                        setProxyResponses(p => ({
                                          ...p,
                                          [q.id]: { ...p[q.id], fileUrls: updated }
                                        }));
                                      }}
                                      className="absolute top-0.5 right-0.5 w-4 h-4 bg-black/70 hover:bg-red-600 text-white rounded-full flex items-center justify-center text-[9px]"
                                    >
                                      ✕
                                    </button>
                                  </div>
                                ))}
                              </div>
                            )}

                            <label className="cursor-pointer inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-black/15 bg-white hover:bg-black/5 text-xs font-semibold">
                              <input
                                type="file"
                                accept="image/*"
                                multiple
                                className="hidden"
                                disabled={proxyUploadingQId === q.id}
                                onChange={(e) => handleProxyFileUpload(e.target.files, q.id)}
                              />
                              {proxyUploadingQId === q.id ? (
                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              ) : (
                                <UploadCloud className="w-3.5 h-3.5 text-primary" />
                              )}
                              <span>{proxyUploadingQId === q.id ? 'Compressing & uploading...' : 'Attach Image Files'}</span>
                            </label>
                          </div>

                          {/* Concept notes */}
                          <div>
                            <label className="block text-[11px] font-semibold text-foreground/60 mb-1">
                              Student Notes / Concept Text
                            </label>
                            <textarea
                              rows={2}
                              value={resp.answerText}
                              onChange={(e) => {
                                const val = e.target.value;
                                setProxyResponses(p => ({
                                  ...p,
                                  [q.id]: { ...p[q.id], answerText: val }
                                }));
                              }}
                              placeholder="Type student's written response or problem statement notes..."
                              className="w-full text-xs p-2 rounded-lg border border-black/10 bg-white focus:outline-none focus:ring-1 focus:ring-primary/20 resize-y"
                            />
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              )}
            </div>

            <DialogFooter className="p-4 border-t bg-muted/20 shrink-0 gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setShowProxyModal(false)}
                className="text-xs"
              >
                Cancel
              </Button>
              <Button
                type="button"
                size="sm"
                disabled={submittingProxy || !proxySelectedCandidate || !proxySelectedTestId}
                onClick={handleSubmitProxy}
                className="text-xs font-bold bg-primary hover:bg-primary/90 text-white gap-1.5"
              >
                {submittingProxy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <FileCheck2 className="w-3.5 h-3.5" />}
                <span>
                  {proxyMergeMode && proxyExistingAttempt ? 'Merge & Update Existing Attempt' : 'Create Submission Entry'}
                </span>
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        {/* View Existing Student Submission Modal */}
        <Dialog open={showViewExistingModal} onOpenChange={setShowViewExistingModal}>
          <DialogContent className="max-w-3xl max-h-[85vh] flex flex-col p-0 overflow-hidden rounded-2xl">
            <DialogHeader className="p-5 border-b bg-amber-50/50 shrink-0">
              <div>
                <DialogTitle className="text-base font-bold text-amber-950 flex items-center gap-2">
                  <Eye className="w-4 h-4 text-amber-700" />
                  <span>Student Submission Preview • Attempt #{proxyExistingAttempt?.attempt_number || 1}</span>
                </DialogTitle>
                <DialogDescription className="text-xs text-amber-900/70 mt-0.5">
                  {(() => {
                    const previewTest = proxyTests.find((t: any) => t.id === proxySelectedTestId);
                    const previewLabel = previewTest
                      ? `${previewTest.test_code ? `[${previewTest.test_code}] ` : ''}${previewTest.title}`
                      : proxySelectedTestId;
                    return `Reviewing current database records for ${proxySelectedCandidate?.name} (${previewLabel}).`;
                  })()}
                </DialogDescription>
              </div>
            </DialogHeader>

            <div className="flex-1 overflow-y-auto p-5 space-y-4 custom-scrollbar bg-[#FAFAFA]">
              {proxyTestQuestions.map((q, idx) => {
                const ex = proxyExistingResponses[q.id] || { fileUrls: [], answerText: '' };
                return (
                  <div key={q.id} className="p-4 bg-white rounded-xl border border-black/10 shadow-2xs space-y-2.5">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-[#262626]">
                        Question {idx + 1} {q.pyq_tag ? `(${cleanPlainText(q.pyq_tag)})` : ''}
                      </span>
                      <span className="text-[11px] font-semibold px-2 py-0.5 rounded bg-black/5 text-foreground/70">
                        {ex.fileUrls.length} sketch(es)
                      </span>
                    </div>

                    {q.content_text && (
                      <p className="text-xs text-foreground/60 line-clamp-2">
                        {cleanPlainText(q.content_text)}
                      </p>
                    )}

                    {ex.fileUrls.length > 0 ? (
                      <div>
                        <span className="text-[10px] font-bold text-foreground/50 uppercase tracking-wider block mb-1.5">
                          Uploaded Sketches:
                        </span>
                        <div className="flex flex-wrap gap-2">
                          {ex.fileUrls.map((url, i) => {
                            const norm = normalizeSubmissionUrl(url);
                            return (
                              <a
                                key={i}
                                href={norm.url}
                                target="_blank"
                                rel="noreferrer"
                                className="group relative w-20 h-20 rounded-lg overflow-hidden border border-black/10 hover:border-primary transition-all bg-black/5"
                                title="Click to view full image"
                              >
                                <img src={norm.url} alt={`Sketch ${i + 1}`} className="w-full h-full object-cover group-hover:scale-105 transition-transform" />
                                <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 flex items-center justify-center transition-opacity text-white text-[10px] font-bold">
                                  View
                                </div>
                              </a>
                            );
                          })}
                        </div>
                      </div>
                    ) : (
                      <p className="text-xs italic text-foreground/40">No sketches uploaded by student for this question.</p>
                    )}

                    {ex.answerText && (
                      <div className="mt-2 p-2.5 rounded-lg bg-black/[0.02] border border-black/5 text-xs text-foreground/80">
                        <span className="font-semibold block text-[10px] text-foreground/50 uppercase mb-0.5">Student Notes:</span>
                        {ex.answerText}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            <DialogFooter className="p-4 border-t bg-white shrink-0">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setShowViewExistingModal(false)}
                className="text-xs"
              >
                Close Preview
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </div>
    );
  }

  // -------------------------------------------------------------
  // SIDE-BY-SIDE EVALUATION VIEW
  // -------------------------------------------------------------
  
  const currentResponse = responses[currentQIndex];
  const currentQ = questions.find(q => q.id === currentResponse?.question_id);
  
  // Determine max marks per question: UCEED = 50 marks/Q, CEED = 20 marks/Q
  const testTitleLower = (evaluatingAttempt?.exam_tests?.title || '').toLowerCase();
  const programNameLower = (evaluatingAttempt?.exam_tests?.exam_programs?.name || '').toLowerCase();
  const programFormatLower = (evaluatingAttempt?.exam_tests?.program_format || '').toLowerCase();

  const isUceed = testTitleLower.includes('uceed') || programNameLower.includes('uceed') || testTitleLower.includes('b.des') || testTitleLower.includes('bdes') || programFormatLower === 'bachelors';
  const isCeed = testTitleLower.includes('ceed') || programNameLower.includes('ceed') || testTitleLower.includes('m.des') || testTitleLower.includes('mdes') || programFormatLower === 'masters';

  let maxMarksPerQ = 50; // Default UCEED
  if (isCeed && !testTitleLower.includes('uceed') && !programNameLower.includes('uceed')) {
    maxMarksPerQ = 20;
  } else if (isUceed) {
    maxMarksPerQ = 50;
  } else if (questions.length > 0) {
    maxMarksPerQ = 100 / questions.length;
  }

  if (currentQ?.marks && typeof currentQ.marks === 'number' && currentQ.marks > 0) {
    maxMarksPerQ = currentQ.marks;
  }
  const currentAwardedVal =
    evalForm.marks_awarded !== "" && !isNaN(parseFloat(evalForm.marks_awarded))
      ? parseFloat(evalForm.marks_awarded)
      : (currentResponse?.marks_awarded != null ? Number(currentResponse.marks_awarded) : 0);
  if (currentAwardedVal > maxMarksPerQ) {
    maxMarksPerQ = resolvePartBMaxMarks({ marks: maxMarksPerQ }, evaluatingAttempt?.exam_tests, currentAwardedVal);
  }
  
  // Find current marks sum for the confirmation modal
  let currentSum = 0;
  responses.forEach(r => {
    if (r.id === currentResponse?.id) {
       currentSum += evalForm.marks_awarded !== "" && !isNaN(parseFloat(evalForm.marks_awarded)) ? parseFloat(evalForm.marks_awarded) : 0;
    } else {
       if (r.marks_awarded) currentSum += parseFloat(r.marks_awarded);
    }
  });

  return (
    <div className="fixed inset-0 lg:left-64 z-30 bg-[#F8F9FA] flex flex-col animate-in fade-in duration-300">
      {/* Top Nav */}
      <div className="h-16 bg-white border-b border-black/5 flex items-center justify-between px-6 shrink-0 z-10 shadow-sm">
        <div className="flex items-center gap-4">
          <Button variant="ghost" size="sm" onClick={() => { saveCurrentQuestionDraft(); setEvaluatingAttempt(null); }} className="text-foreground/60"><ArrowLeft className="w-4 h-4 mr-2" /> Back to List</Button>
          <div className="h-6 w-px bg-black/10 mx-2" />
          <h2 className="text-lg font-bold text-[#262626]">
             {evaluatingAttempt.exam_candidates.name} <span className="text-foreground/40 font-normal ml-2">({evaluatingAttempt.exam_candidates.unique_id})</span>
          </h2>
        </div>
        <div className="flex items-center gap-3">
          <Button 
            variant="outline" 
            disabled={aiEvaluatingBatch || aiEvaluatingSingle}
            onClick={handleBatchAiEvaluate}
            className="font-bold border-purple-200 text-purple-700 bg-purple-50/60 hover:bg-purple-100/70 gap-1.5"
          >
            {aiEvaluatingBatch ? <Loader2 className="w-4 h-4 animate-spin text-purple-600" /> : <Sparkles className="w-4 h-4 text-purple-600" />}
            Evaluate All with {activeAiProvider === 'openai' ? 'OpenAI' : 'Gemini'}
          </Button>
          <Button variant="outline" onClick={() => { saveCurrentQuestionDraft(); toast({ title: "Draft Saved" }); }} className="font-bold border-orange-200 text-orange-600 hover:bg-orange-50">
            Save Draft
          </Button>
          <Button onClick={() => setShowConfirmModal(true)} className="font-bold bg-green-600 text-white hover:bg-green-700">
            Verify & Complete
          </Button>
        </div>
      </div>

      <div className="flex-1 flex overflow-hidden">
        {/* Left Side: Question & Candidate Upload */}
        <div className="w-[70%] bg-[#F8F9FA] border-r border-black/5 flex flex-col overflow-y-auto custom-scrollbar p-6 lg:p-10">
          <div className="flex justify-between items-center mb-4">
            <span className="bg-primary/10 text-primary px-3 py-1 rounded text-sm font-bold uppercase tracking-widest">Part B - Subjective</span>
            <span className="text-sm font-bold text-foreground/50">Question {currentQIndex + 1} of {responses.length}</span>
          </div>
          
          {currentQ && (
            <div className="bg-white p-5 rounded-xl border border-black/5 shadow-sm mb-6 space-y-4">
              <div 
                className="text-sm text-[#262626] leading-relaxed max-w-full prose prose-sm prose-p:my-1 prose-img:max-h-[500px] prose-img:w-auto prose-img:rounded-xl prose-img:shadow-sm prose-img:my-2" 
                dangerouslySetInnerHTML={{ __html: sanitizeHtml((currentQ.content_text || '').replace(/(?:&nbsp;|\u00A0)/g, ' ')) }} 
              />
              {parseQuestionMediaUrls(currentQ.media_url).length > 0 && (
                <div className="pt-3 border-t border-black/5 space-y-3">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-bold text-foreground/60 uppercase tracking-wider">
                        Question Reference Image ({parseQuestionMediaUrls(currentQ.media_url).length} page{parseQuestionMediaUrls(currentQ.media_url).length > 1 ? 's' : ''})
                      </span>
                      {parseQuestionMediaUrls(currentQ.media_url).length > 1 && (
                        <div className="flex items-center gap-1 bg-black/5 p-0.5 rounded-md">
                          {parseQuestionMediaUrls(currentQ.media_url).map((_, qmIdx) => (
                            <button
                              key={qmIdx}
                              onClick={() => setSelectedQuestionMediaIndex(qmIdx)}
                              className={`px-2 py-0.5 rounded text-[11px] font-bold transition-colors ${selectedQuestionMediaIndex === qmIdx ? 'bg-primary text-white shadow-xs' : 'text-foreground/70 hover:bg-black/10'}`}
                            >
                              Page {qmIdx + 1}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                    <div className="flex items-center gap-1.5">
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => setFullscreenImage(parseQuestionMediaUrls(currentQ.media_url)[selectedQuestionMediaIndex] || parseQuestionMediaUrls(currentQ.media_url)[0])}
                        className="h-7 px-2 text-xs"
                      >
                        <Maximize className="w-3.5 h-3.5 mr-1" /> Full Screen
                      </Button>
                    </div>
                  </div>

                  <div className="rounded-xl border border-black/10 overflow-hidden bg-neutral-50/50 p-2 max-w-2xl relative group">
                    <img
                      src={parseQuestionMediaUrls(currentQ.media_url)[selectedQuestionMediaIndex] || parseQuestionMediaUrls(currentQ.media_url)[0]}
                      alt="Question Reference"
                      className="max-h-[450px] w-auto max-w-full rounded-lg object-contain mx-auto cursor-pointer"
                      onClick={() => setFullscreenImage(parseQuestionMediaUrls(currentQ.media_url)[selectedQuestionMediaIndex] || parseQuestionMediaUrls(currentQ.media_url)[0])}
                      onError={(e) => {
                        const target = e.currentTarget;
                        if (!target.src.includes('candidate-submissions')) {
                          target.src = normalizeSubmissionUrl(currentQ.media_url).url;
                        }
                      }}
                    />
                  </div>
                </div>
              )}
            </div>
          )}
          
          <div className="flex items-center justify-between mb-4">
            <h3 className="font-bold text-sm text-foreground/50 uppercase tracking-widest">Candidate Submission</h3>
            {parseFileUrls(currentResponse?.file_url).length > 1 && (
              <div className="flex items-center gap-1.5 bg-black/5 p-1 rounded-lg">
                {parseFileUrls(currentResponse?.file_url).map((_, pIdx) => (
                  <button
                    key={pIdx}
                    onClick={() => setSelectedFileIndex(pIdx)}
                    className={`px-2.5 py-1 rounded text-xs font-bold transition-colors ${selectedFileIndex === pIdx ? 'bg-primary text-white shadow-sm' : 'text-foreground/70 hover:bg-black/10'}`}
                  >
                    Page {pIdx + 1}
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="bg-white p-4 rounded-xl border border-black/5 shadow-sm flex-1 flex flex-col items-center justify-center min-h-[400px] overflow-hidden relative">
             {parseFileUrls(currentResponse?.file_url).length > 0 ? (
               <>
                 {(() => {
                   const fileUrls = parseFileUrls(currentResponse?.file_url);
                   const rawActive = fileUrls[selectedFileIndex] || fileUrls[0] || '';
                   const normalized = normalizeSubmissionUrl(rawActive);
                   const displayUrl = resolvedUrlOverride || normalized.url;

                   if (normalized.isFilenameOnly) {
                     return (
                       <div 
                         className="flex flex-col items-center justify-center p-8 bg-amber-50/60 rounded-xl border-2 border-dashed border-amber-300 text-center max-w-lg my-auto transition-all"
                         onDragOver={(e) => { e.preventDefault(); e.stopPropagation(); }}
                         onDrop={(e) => {
                           e.preventDefault();
                           e.stopPropagation();
                           const droppedFile = e.dataTransfer.files?.[0];
                           if (droppedFile && droppedFile.type.startsWith('image/')) {
                             handleAdminManualUpload(droppedFile);
                           }
                         }}
                       >
                         <div className="w-12 h-12 rounded-full bg-amber-100 flex items-center justify-center text-amber-600 mb-3">
                           <AlertCircle className="w-6 h-6" />
                         </div>
                         <h4 className="font-bold text-base text-amber-900 mb-1">Local Filename Recorded</h4>
                         <p className="font-mono text-xs bg-white px-3 py-1 rounded border border-amber-200 text-amber-800 mb-3 break-all max-w-sm">
                           {normalized.url}
                         </p>
                         <p className="text-xs text-amber-800 leading-relaxed mb-4 max-w-sm">
                           During submission, this file was recorded as an attachment by the candidate's browser, but cloud sync was interrupted. You can search storage or attach the sketch directly to evaluate.
                         </p>

                         <div className="flex flex-wrap items-center justify-center gap-2 mb-3">
                           <Button
                             size="sm"
                             variant="outline"
                             disabled={retryingSignedUrl || adminUploading}
                             onClick={() => attemptSignedUrlRecovery(`submissions/${evaluatingAttempt.id}/${currentResponse.question_id}_${normalized.url}`)}
                             className="text-xs gap-1.5 border-amber-300 text-amber-900 hover:bg-amber-100 bg-white"
                           >
                             {retryingSignedUrl ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RefreshCw className="w-3.5 h-3.5" />}
                             Search Storage
                           </Button>

                           <label className="cursor-pointer">
                             <input
                               type="file"
                               accept="image/*"
                               className="hidden"
                               disabled={adminUploading}
                               onChange={(e) => {
                                 const f = e.target.files?.[0];
                                 if (f) handleAdminManualUpload(f);
                               }}
                             />
                             <Button
                               size="sm"
                               disabled={adminUploading}
                               asChild
                               className="text-xs gap-1.5 bg-amber-600 hover:bg-amber-700 text-white font-medium"
                             >
                               <span>
                                 {adminUploading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <UploadCloud className="w-3.5 h-3.5" />}
                                 Attach Sketch File
                               </span>
                             </Button>
                           </label>
                         </div>

                         <span className="text-[11px] text-amber-700/80">
                           Or drag & drop the image here / paste directly (<kbd className="font-mono bg-white px-1 py-0.5 rounded border border-amber-300 text-[10px]">Ctrl+V</kbd>)
                         </span>
                       </div>
                     );
                   }

                   if (normalized.isDirectImage) {
                     return (
                       <div className="flex flex-col w-full h-full relative">
                         {/* Inspection Toolbar */}
                         <div className="flex items-center justify-between px-3 py-2 bg-black/[0.03] border-b border-black/5 rounded-t-xl mb-2 shrink-0">
                           <div className="flex items-center gap-1.5">
                             <Button
                               variant="ghost"
                               size="sm"
                               onClick={() => setZoom(prev => Math.min(3, +(prev + 0.25).toFixed(2)))}
                               className="h-8 px-2 text-xs"
                               title="Zoom In"
                             >
                               <ZoomIn className="w-3.5 h-3.5 mr-1" /> Zoom In
                             </Button>
                             <Button
                               variant="ghost"
                               size="sm"
                               onClick={() => setZoom(prev => Math.max(0.5, +(prev - 0.25).toFixed(2)))}
                               className="h-8 px-2 text-xs"
                               title="Zoom Out"
                             >
                               <ZoomOut className="w-3.5 h-3.5 mr-1" /> Zoom Out
                             </Button>
                             <Button
                               variant="ghost"
                               size="sm"
                               onClick={() => setRotation(prev => (prev + 90) % 360)}
                               className="h-8 px-2 text-xs"
                               title="Rotate 90°"
                             >
                               <RotateCw className="w-3.5 h-3.5 mr-1" /> Rotate
                             </Button>
                             {(zoom !== 1 || rotation !== 0) && (
                               <Button
                                 variant="ghost"
                                 size="sm"
                                 onClick={() => { setZoom(1); setRotation(0); }}
                                 className="h-8 px-2 text-[11px] text-foreground/50 hover:text-foreground"
                               >
                                 Reset ({Math.round(zoom * 100)}%)
                               </Button>
                             )}
                           </div>

                           <div className="flex items-center gap-1.5">
                             <label className="cursor-pointer">
                               <input
                                 type="file"
                                 accept="image/*"
                                 className="hidden"
                                 disabled={adminUploading}
                                 onChange={(e) => {
                                   const f = e.target.files?.[0];
                                   if (f) handleAdminManualUpload(f);
                                 }}
                               />
                               <Button
                                 variant="ghost"
                                 size="sm"
                                 asChild
                                 className="h-8 px-2 text-xs text-primary font-medium hover:bg-primary/5"
                                 title="Attach an additional or replacement sketch"
                               >
                                 <span>
                                   {adminUploading ? <Loader2 className="w-3.5 h-3.5 animate-spin mr-1" /> : <Plus className="w-3.5 h-3.5 mr-1" />}
                                   Add Page
                                 </span>
                               </Button>
                             </label>
                             <Button
                               variant="ghost"
                               size="sm"
                               onClick={() => setFullscreenImage(displayUrl)}
                               className="h-8 px-2 text-xs"
                             >
                               <Maximize className="w-3.5 h-3.5 mr-1" /> Full Screen
                             </Button>
                             <a
                               href={displayUrl}
                               target="_blank"
                               rel="noreferrer"
                               className="inline-flex items-center justify-center h-8 px-2 text-xs text-foreground/70 hover:text-foreground rounded-md hover:bg-black/5"
                               title="Open raw image in new tab"
                             >
                               <ExternalLink className="w-3.5 h-3.5 mr-1" /> Open
                             </a>
                           </div>
                         </div>

                         {/* Image Canvas Container */}
                         <div
                           className="flex-1 flex items-center justify-center relative overflow-hidden min-h-[380px] bg-[#FAFAFA] rounded-b-xl border border-black/5"
                           onDragOver={(e) => { e.preventDefault(); e.stopPropagation(); }}
                           onDrop={(e) => {
                             e.preventDefault();
                             e.stopPropagation();
                             const droppedFile = e.dataTransfer.files?.[0];
                             if (droppedFile && droppedFile.type.startsWith('image/')) {
                               handleAdminManualUpload(droppedFile);
                             }
                           }}
                         >
                           {imageLoading && !imageError && (
                             <div className="absolute inset-0 flex flex-col items-center justify-center bg-white/80 backdrop-blur-xs z-10 transition-opacity">
                               <Loader2 className="w-8 h-8 animate-spin text-primary mb-2" />
                               <span className="text-xs font-semibold text-foreground/60">Loading candidate sketch...</span>
                             </div>
                           )}

                           {imageError ? (
                             <div className="flex flex-col items-center justify-center p-6 text-center max-w-md">
                               <AlertCircle className="w-10 h-10 text-red-500 mb-2" />
                               <h4 className="font-bold text-sm text-[#262626] mb-1">Image Could Not Be Loaded</h4>
                               <p className="text-xs text-foreground/60 mb-4">
                                 {imageErrorReason || "The image URL was not accessible directly via public storage."}
                               </p>
                               <div className="flex gap-2">
                                 <Button
                                   size="sm"
                                   variant="outline"
                                   disabled={retryingSignedUrl}
                                   onClick={() => attemptSignedUrlRecovery(displayUrl)}
                                   className="text-xs gap-1.5"
                                 >
                                   {retryingSignedUrl ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RefreshCw className="w-3.5 h-3.5" />}
                                   Generate Secure Link
                                 </Button>
                                 <label className="cursor-pointer">
                                   <input
                                     type="file"
                                     accept="image/*"
                                     className="hidden"
                                     disabled={adminUploading}
                                     onChange={(e) => {
                                       const f = e.target.files?.[0];
                                       if (f) handleAdminManualUpload(f);
                                     }}
                                   />
                                   <Button
                                     size="sm"
                                     disabled={adminUploading}
                                     asChild
                                     className="text-xs gap-1.5 bg-primary text-white hover:bg-primary/90"
                                   >
                                     <span>
                                       {adminUploading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <UploadCloud className="w-3.5 h-3.5" />}
                                       Attach Sketch File
                                     </span>
                                   </Button>
                                 </label>
                                 <a
                                   href={displayUrl}
                                   target="_blank"
                                   rel="noreferrer"
                                   className="text-xs font-bold px-3 py-1.5 rounded-lg border border-black/10 hover:bg-black/5 inline-flex items-center gap-1"
                                 >
                                   <ExternalLink className="w-3.5 h-3.5" /> Direct URL
                                 </a>
                                </div>
                             </div>
                           ) : /\.pdf($|\?)/i.test(displayUrl) ? (
                             <div className="w-full h-full flex flex-col items-center justify-center gap-3 p-2">
                               <iframe
                                 src={displayUrl}
                                 title={`Candidate Submission PDF Page ${selectedFileIndex + 1}`}
                                 className="w-full h-[520px] rounded-lg border border-black/10"
                               />
                               <a
                                 href={displayUrl}
                                 target="_blank"
                                 rel="noreferrer"
                                 className="text-xs font-semibold text-primary hover:underline"
                               >
                                 Open PDF in New Tab
                               </a>
                             </div>
                           ) : (
                             <div className="w-full h-full flex items-center justify-center p-2 overflow-auto">
                                <img
                                  key={`${evaluatingAttempt?.id}-${currentQIndex}-${selectedFileIndex}-${displayUrl}`}
                                  ref={(img) => {
                                    if (img && img.complete && img.naturalWidth > 0) {
                                      setImageLoading(false);
                                    }
                                  }}
                                  src={displayUrl}
                                  alt={`Candidate Submission Page ${selectedFileIndex + 1}`}
                                  loading="eager"
                                  onLoad={() => setImageLoading(false)}
                                 onError={() => {
                                   setImageLoading(false);
                                   if (!resolvedUrlOverride && displayUrl.includes('candidate-submissions')) {
                                     attemptSignedUrlRecovery(displayUrl);
                                   } else {
                                     setImageError(true);
                                   }
                                 }}
                                 style={{
                                   transform: `scale(${zoom}) rotate(${rotation}deg)`,
                                   transformOrigin: 'center center',
                                   transition: 'transform 0.15s ease-out',
                                   maxHeight: zoom <= 1 ? '560px' : 'none',
                                   maxWidth: zoom <= 1 ? '100%' : 'none',
                                   objectFit: 'contain'
                                 }}
                                 className="rounded-lg shadow-xs select-none cursor-pointer"
                                 onClick={() => {
                                   if (zoom === 1) setFullscreenImage(displayUrl);
                                 }}
                               />
                             </div>
                           )}
                         </div>
                       </div>
                     );
                   }

                   return (
                     <div className="flex flex-col items-center justify-center p-8 bg-gray-50 rounded-xl border border-gray-200">
                       <FileText className="w-16 h-16 text-primary mb-3" />
                       <p className="font-bold text-sm mb-2">{normalized.url.split('/').pop()}</p>
                       <a href={normalized.url} target="_blank" rel="noreferrer" className="text-primary hover:underline font-bold text-xs">Open File ↗</a>
                     </div>
                   );
                 })()}
               </>
             ) : currentResponse?.answer_text ? (
               <div className="w-full h-full bg-background/50 rounded-lg p-6 border border-black/10 text-lg font-medium">
                 {currentResponse.answer_text}
               </div>
             ) : (
               <div 
                 className="flex flex-col items-center justify-center p-8 bg-neutral-50/80 rounded-2xl border-2 border-dashed border-black/15 text-center max-w-md my-auto transition-all hover:border-primary/50 hover:bg-primary/[0.02]"
                 onDragOver={(e) => { e.preventDefault(); e.stopPropagation(); }}
                 onDrop={(e) => {
                   e.preventDefault();
                   e.stopPropagation();
                   const droppedFiles = e.dataTransfer.files;
                   if (droppedFiles && droppedFiles.length > 0) {
                     handleAdminManualUpload(droppedFiles);
                   }
                 }}
               >
                 <div className="w-14 h-14 rounded-2xl bg-primary/10 flex items-center justify-center text-primary mb-3 shadow-xs">
                   <UploadCloud className="w-7 h-7" />
                 </div>
                 <h4 className="font-bold text-base text-[#262626] mb-1">No Candidate Sketch Uploaded</h4>
                 <p className="text-xs text-foreground/60 leading-relaxed mb-4 max-w-xs">
                   The student has not uploaded an image for this question. Attach their sketch sheet or pages here to evaluate against rubrics or run AI evaluation.
                 </p>

                 <div className="flex flex-wrap items-center justify-center gap-2 mb-3">
                   <label className="cursor-pointer">
                     <input
                       type="file"
                       accept="image/*"
                       multiple
                       className="hidden"
                       disabled={adminUploading}
                       onChange={(e) => {
                         if (e.target.files && e.target.files.length > 0) {
                           handleAdminManualUpload(e.target.files);
                         }
                       }}
                     />
                     <Button
                       size="sm"
                       disabled={adminUploading}
                       asChild
                       className="text-xs gap-1.5 bg-primary hover:bg-primary/90 text-white font-bold h-9 px-4 shadow-xs"
                     >
                       <span>
                         {adminUploading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <UploadCloud className="w-3.5 h-3.5" />}
                         Upload Question Sketch / Add Page
                       </span>
                     </Button>
                   </label>
                 </div>

                 <span className="text-[11px] text-foreground/50">
                   Drag & drop images here or paste directly (<kbd className="font-mono bg-white px-1.5 py-0.5 rounded border border-black/10 text-[10px]">Ctrl+V</kbd>)
                 </span>
               </div>
             )}
          </div>
        </div>

        {/* Right Side: Evaluation Form */}
        <div className="w-[30%] bg-white flex flex-col overflow-y-auto custom-scrollbar p-6 lg:p-8">
           <h3 className="text-lg font-bold text-[#262626] mb-5 flex items-center gap-2"><PenTool className="w-5 h-5 text-primary" /> Evaluation Form</h3>
           
           <div className="space-y-5 flex-1">
             {/* Gemini AI Auto-Evaluation Action */}
             <div className="p-3.5 bg-gradient-to-br from-purple-50 via-indigo-50/40 to-white border border-purple-200/80 rounded-xl shadow-xs space-y-2.5">
               <div className="flex items-center justify-between">
                 <span className="text-xs font-bold text-purple-900 flex items-center gap-1.5">
                   <Sparkles className="w-4 h-4 text-purple-600" /> AI Auto-Evaluation
                 </span>
                 <div className="flex items-center gap-1.5">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-purple-700 bg-purple-100/70 border border-purple-200 px-2 py-0.5 rounded">
                      {activeAiProvider === "openai" ? `ChatGPT (${configOpenaiModel})` : "Gemini"}
                    </span>
                    <button
                      type="button"
                      onClick={() => { setTestAiResult(null); setShowAiSettingsModal(true); }}
                      className="p-1 rounded text-purple-700 hover:text-purple-950 hover:bg-purple-100 transition-colors"
                      title="AI Settings & API Key"
                    >
                      <Settings className="w-3.5 h-3.5" />
                    </button>
                  </div>
               </div>
               <p className="text-[11px] text-purple-900/70 leading-snug">
                 Evaluates sketch against 5 design rubrics and crafts a 25–30 word critique.
               </p>
               <Button
                 type="button"
                 size="sm"
                 disabled={aiEvaluatingSingle || aiEvaluatingBatch}
                 onClick={handleSingleAiEvaluate}
                 className="w-full h-8 text-xs font-bold bg-purple-600 hover:bg-purple-700 text-white gap-1.5 shadow-xs"
               >
                 {aiEvaluatingSingle ? (
                   <>
                     <Loader2 className="w-3.5 h-3.5 animate-spin" />
                     Evaluating with {activeAiProvider === 'openai' ? 'OpenAI' : 'Gemini'}...
                   </>
                 ) : (
                   <>
                     <Sparkles className="w-3.5 h-3.5" />
                     Evaluate with {activeAiProvider === 'openai' ? `OpenAI (${configOpenaiModel})` : 'Gemini'}
                   </>
                 )}
               </Button>
             </div>

             {/* Marks Input via Rubric */}
             <div>
               <div className="flex items-center justify-between mb-3">
                 <label className="block text-xs font-bold text-foreground/70 uppercase tracking-wider">Rubric Evaluation</label>
                 <div className="text-right">
                   <span className="text-lg font-black text-primary">
                     {evalForm.marks_awarded ? (Math.round(parseFloat(evalForm.marks_awarded) * 100) / 100).toFixed(2).replace(/\.?0+$/, '') : '0'}
                   </span>
                   <span className="text-xs font-bold text-foreground/40 ml-1">/ {Number.isInteger(maxMarksPerQ) ? maxMarksPerQ : (Math.round(maxMarksPerQ * 100) / 100).toFixed(2)}</span>
                 </div>
               </div>
               
               <div className="grid grid-cols-2 gap-3">
                 {[
                   { key: 'critical_thinking', label: 'Critical Thinking' },
                   { key: 'ideation', label: 'Ideation' },
                   { key: 'storytelling', label: 'Storytelling' },
                   { key: 'conceptualisation', label: 'Conceptualisation' },
                   { key: 'representation', label: 'Representation' }
                 ].map(criteria => (
                   <div key={criteria.key} className="col-span-1">
                     <label className="block text-[10px] font-bold text-foreground/60 mb-1">{criteria.label}</label>
                     <div className="relative">
                       <input 
                         type="number" 
                         min="0"
                         step="0.01"
                         aria-label={`Score for ${criteria.label}`}
                         value={(evalForm.rubric_marks as any)[criteria.key]}
                         onChange={e => {
                           const maxPerCriteria = Math.round((maxMarksPerQ / 5) * 100) / 100;
                           let rawVal = e.target.value;
                           let cleanVal = "";
                           if (rawVal !== "") {
                             let num = parseFloat(rawVal);
                             if (isNaN(num) || num < 0) num = 0;
                             if (num > maxPerCriteria) num = maxPerCriteria;
                             // Limit strictly to 2 decimal places
                             num = Math.round(num * 100) / 100;
                             cleanVal = num.toString();
                           }
                           
                           const newRubric = { ...evalForm.rubric_marks, [criteria.key]: cleanVal };
                           
                           // Calculate total
                           let sum = 0;
                           Object.values(newRubric).forEach(v => {
                             if (v !== "" && !isNaN(parseFloat(v as string))) {
                               sum += Math.max(0, parseFloat(v as string));
                             }
                           });
                           
                           const roundedSum = Math.max(0, Math.round(sum * 100) / 100);
                           setEvalForm({ ...evalForm, rubric_marks: newRubric, marks_awarded: roundedSum.toString() });
                         }}
                         className="w-full h-9 border-2 border-primary/10 rounded-lg px-2 text-sm font-bold bg-primary/5 focus:outline-none focus:border-primary text-primary text-left [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
                         placeholder="0"
                       />
                       <div className="absolute right-2 top-1/2 -translate-y-1/2 text-[10px] font-bold text-foreground/30 pointer-events-none">/ {(maxMarksPerQ / 5).toFixed(2).replace(/\.?0+$/, '')}</div>
                     </div>
                   </div>
                 ))}
               </div>
             </div>
             
             {/* Comments */}
             <div>
               <div className="flex items-center justify-between mb-1.5">
                 <label className="flex items-center gap-1.5 text-xs font-bold text-foreground/70 uppercase tracking-wider">
                   <MessageSquare className="w-3.5 h-3.5" /> Mentor Comments
                 </label>
                 {(() => {
                   const wc = countWords(evalForm.mentor_comments);
                   const isOptimal = wc >= 30 && wc <= 55;
                   return (
                     <div className="flex items-center gap-2">
                       {!/what\s+went\s+well\s*:/i.test(evalForm.mentor_comments) && (
                         <button
                           type="button"
                           onClick={() =>
                             setEvalForm(prev => ({
                               ...prev,
                               mentor_comments: prev.mentor_comments.trim()
                                 ? `What went well: ${prev.mentor_comments.trim()}\nWhat didn't go well: `
                                 : `What went well: \nWhat didn't go well: `
                             }))
                           }
                           className="text-[10px] font-bold text-primary hover:underline"
                         >
                           + Insert 2-part template
                         </button>
                       )}
                       <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full transition-colors ${
                         isOptimal 
                           ? 'bg-emerald-100 text-emerald-800 border border-emerald-300' 
                           : wc > 0 
                           ? 'bg-blue-50 text-blue-700 border border-blue-200'
                           : 'text-foreground/40'
                       }`}>
                         {wc} words {isOptimal ? '✓ Optimal' : '(Target: 35–50 words)'}
                       </span>
                     </div>
                   );
                 })()}
               </div>
               <textarea 
                 aria-label="Mentor Comments"
                 value={evalForm.mentor_comments}
                 onChange={e => setEvalForm({ ...evalForm, mentor_comments: e.target.value })}
                 className="w-full h-24 border border-black/10 rounded-xl p-3 bg-[#F8F9FA] focus:bg-white focus:outline-none focus:border-primary/50 focus:ring-1 focus:ring-primary/50 text-sm resize-none"
                 placeholder={"What went well: ...\nWhat didn't go well: ..."}
               />
             </div>

             {/* Improvements */}
             <div>
               <label className="flex items-center gap-1.5 text-xs font-bold text-foreground/70 mb-1.5 uppercase tracking-wider"><CheckCircle2 className="w-3.5 h-3.5" /> Areas for Improvement</label>
               <textarea 
                 aria-label="Areas for Improvement"
                 value={evalForm.mentor_improvements}
                 onChange={e => setEvalForm({ ...evalForm, mentor_improvements: e.target.value })}
                 className="w-full h-20 border border-black/10 rounded-xl p-3 bg-[#F8F9FA] focus:bg-white focus:outline-none focus:border-primary/50 focus:ring-1 focus:ring-primary/50 text-sm resize-none"
                 placeholder="Specific tips on how to improve..."
               />
             </div>

             {/* Loom Link */}
             <div>
               <label className="flex items-center gap-1.5 text-xs font-bold text-foreground/70 mb-1.5 uppercase tracking-wider"><Video className="w-3.5 h-3.5" /> Loom Video Link (Optional)</label>
               <input 
                 type="url"
                 aria-label="Loom Video Link"
                 value={evalForm.mentor_loom_link}
                 onChange={e => setEvalForm({ ...evalForm, mentor_loom_link: e.target.value })}
                 className="w-full h-10 border border-black/10 rounded-xl px-3 bg-[#F8F9FA] focus:bg-white focus:outline-none focus:border-primary/50 focus:ring-1 focus:ring-primary/50 text-sm"
                 placeholder="https://www.loom.com/share/..."
               />
             </div>

             {/* Feature as Best Sketch Toggle */}
             <div className={`rounded-xl border p-3.5 transition-colors flex items-center justify-between gap-3 ${
               evalForm.is_best_sketch
                 ? 'bg-amber-50/90 border-amber-300'
                 : 'bg-[#F8F9FA] border-black/10'
             }`}>
               <div className="min-w-0">
                 <p className="text-xs font-bold text-[#262626] flex items-center gap-1.5">
                   <Star className={`w-3.5 h-3.5 ${evalForm.is_best_sketch ? 'fill-amber-500 text-amber-500' : 'text-foreground/50'}`} />
                   Feature as Best Sketch
                 </p>
                 <p className="text-[11px] text-foreground/60 mt-0.5">
                   Show in Student Portal Best Sketches gallery (first name + Focus Batch tag).
                 </p>
               </div>
               <Button
                 type="button"
                 size="sm"
                 variant={evalForm.is_best_sketch ? "default" : "outline"}
                 onClick={toggleBestSketch}
                 disabled={parseFileUrls(responses[currentQIndex]?.file_url).length === 0}
                 className={evalForm.is_best_sketch ? "bg-amber-500 hover:bg-amber-600 text-white shrink-0" : "shrink-0"}
               >
                 {evalForm.is_best_sketch ? "Featured" : "Feature"}
               </Button>
             </div>
           </div>
           
           {/* Navigation Bottom */}
           <div className="border-t border-black/10 pt-4 mt-5 flex justify-between items-center shrink-0">
             <Button variant="outline" onClick={handlePrevQuestion} disabled={currentQIndex === 0} className="shadow-sm font-bold h-10 px-4">
               <ArrowLeft className="w-4 h-4 mr-2" /> Previous
             </Button>
             <Button onClick={handleNextQuestion} disabled={currentQIndex === responses.length - 1} className="bg-black text-white hover:bg-black/80 shadow-sm font-bold h-10 px-6">
               Save & Next <ChevronRight className="w-4 h-4 ml-2" />
             </Button>
           </div>
        </div>
      </div>

      {/* Confirmation Modal */}
      <Dialog open={showConfirmModal} onOpenChange={setShowConfirmModal}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="text-xl font-bold text-[#262626]">Complete Evaluation?</DialogTitle>
            <DialogDescription className="text-foreground/70 font-medium pt-2">
              You are about to finalize the evaluation for {evaluatingAttempt.exam_candidates.name}. An email will be dispatched to notify them of their score.
            </DialogDescription>
          </DialogHeader>
          <div className="bg-green-50 border border-green-200 p-6 rounded-xl my-4 text-center">
            <p className="text-sm font-bold text-green-800 uppercase tracking-widest mb-2">Final Part B Score</p>
            <p className="text-5xl font-black text-green-600">{currentSum.toFixed(2)}</p>
            <p className="text-xs font-bold text-green-700/60 mt-2">Total marks awarded across {responses.length} questions</p>
          </div>
          <DialogFooter className="mt-2">
            <Button variant="outline" onClick={() => setShowConfirmModal(false)} className="w-full font-bold">
              Cancel
            </Button>
            <Button onClick={submitCompleteEvaluation} disabled={saving} className="w-full font-bold bg-green-600 text-white hover:bg-green-700">
              {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : 'Yes, Complete Evaluation'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Fullscreen Image Preview */}
      <Dialog open={!!fullscreenImage} onOpenChange={() => setFullscreenImage(null)}>
        <DialogContent className="max-w-[96vw] max-h-[96vh] w-[96vw] h-[96vh] p-0 overflow-hidden bg-black/95 border-none flex flex-col items-center justify-center">
          <div className="absolute top-4 right-4 z-50 flex items-center gap-2">
            <a
              href={fullscreenImage || ''}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center justify-center h-9 px-3 rounded-lg bg-white/10 hover:bg-white/20 text-white text-xs font-semibold backdrop-blur-sm transition-colors"
              title="Open full image in new tab"
            >
              <ExternalLink className="w-3.5 h-3.5 mr-1.5" /> Open Tab
            </a>
            <Button 
              variant="ghost" 
              size="icon" 
              onClick={() => setFullscreenImage(null)} 
              className="text-white hover:bg-white/20 h-9 w-9 rounded-lg transition-colors"
            >
              <X className="w-5 h-5" />
            </Button>
          </div>
          <div className="w-full h-full flex items-center justify-center p-6 overflow-auto">
            <img 
              src={fullscreenImage || ''} 
              alt="Candidate sketch fullscreen" 
              className="max-w-full max-h-[90vh] object-contain rounded shadow-2xl select-none" 
            />
          </div>
        </DialogContent>
      </Dialog>

      {/* AI Settings Modal */}
      <Dialog open={showAiSettingsModal} onOpenChange={setShowAiSettingsModal}>
        <DialogContent className="max-w-lg rounded-2xl p-6">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-lg font-bold">
              <Key className="w-5 h-5 text-purple-600" />
              AI Evaluator Settings
            </DialogTitle>
            <DialogDescription>
              Choose your AI provider and configure secret API keys for subjective design evaluation.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-2">
            <div>
              <label className="block text-xs font-bold text-foreground/70 uppercase mb-2">Active AI Provider</label>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => { 
                    setActiveAiProvider("openai"); 
                    setTestAiResult(null); 
                    try { localStorage.setItem("df_ai_provider", "openai"); } catch (e) {}
                  }}
                  className={`p-3 rounded-xl border text-left font-bold text-xs transition-all ${
                    activeAiProvider === "openai" 
                      ? "border-purple-600 bg-purple-50/60 text-purple-950 shadow-xs ring-1 ring-purple-600" 
                      : "border-black/10 hover:border-black/20 text-foreground/70"
                  }`}
                >
                  <div className="flex items-center justify-between mb-1">
                    <span>OpenAI (ChatGPT)</span>
                    <span className="text-[10px] px-1.5 py-0.5 bg-green-100 text-green-700 rounded font-semibold">Recommended</span>
                  </div>
                  <p className="text-[11px] font-normal text-foreground/60">GPT-4o-mini & GPT-4o Vision. No 20/day cap.</p>
                </button>

                <button
                  type="button"
                  onClick={() => { 
                    setActiveAiProvider("gemini"); 
                    setTestAiResult(null); 
                    try { localStorage.setItem("df_ai_provider", "gemini"); } catch (e) {}
                  }}
                  className={`p-3 rounded-xl border text-left font-bold text-xs transition-all ${
                    activeAiProvider === "gemini" 
                      ? "border-purple-600 bg-purple-50/60 text-purple-950 shadow-xs ring-1 ring-purple-600" 
                      : "border-black/10 hover:border-black/20 text-foreground/70"
                  }`}
                >
                  <div className="flex items-center justify-between mb-1">
                    <span>Google Gemini</span>
                  </div>
                  <p className="text-[11px] font-normal text-foreground/60">Gemini Flash Multimodal via AI Studio.</p>
                </button>
              </div>
            </div>

            {activeAiProvider === "openai" ? (
              <div className="space-y-3 bg-black/5 p-4 rounded-xl border border-black/5">
                <div>
                  <label className="block text-xs font-semibold text-foreground/80 mb-1">OpenAI API Key (sk-...)</label>
                  <input
                    type="password"
                    value={configOpenaiKey}
                    onChange={(e) => setConfigOpenaiKey(e.target.value)}
                    placeholder="sk-proj-..."
                    className="w-full text-xs font-mono p-2.5 rounded-lg border border-black/15 bg-white focus:outline-none focus:ring-2 focus:ring-purple-500"
                  />
                  <p className="text-[11px] text-foreground/50 mt-1">
                    From <a href="https://platform.openai.com/api-keys" target="_blank" rel="noreferrer" className="text-purple-600 underline">platform.openai.com/api-keys</a>
                  </p>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-foreground/80 mb-1">Model</label>
                  <select
                    value={configOpenaiModel}
                    onChange={(e) => setConfigOpenaiModel(e.target.value)}
                    className="w-full text-xs p-2.5 rounded-lg border border-black/15 bg-white focus:outline-none focus:ring-2 focus:ring-purple-500"
                  >
                    <option value="gpt-4o-mini">gpt-4o-mini (Fastest, High Vision Quality, ~$0.001/eval)</option>
                    <option value="gpt-4o">gpt-4o (Elite Reasoning & Highest Detail Vision)</option>
                  </select>
                </div>
              </div>
            ) : (
              <div className="space-y-3 bg-black/5 p-4 rounded-xl border border-black/5">
                <div>
                  <label className="block text-xs font-semibold text-foreground/80 mb-1">Gemini API Key</label>
                  <input
                    type="password"
                    value={configGeminiKey}
                    onChange={(e) => setConfigGeminiKey(e.target.value)}
                    placeholder="AIzaSy..."
                    className="w-full text-xs font-mono p-2.5 rounded-lg border border-black/15 bg-white focus:outline-none focus:ring-2 focus:ring-purple-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-foreground/80 mb-1">Gemini Model</label>
                  <select
                    value={configGeminiModel}
                    onChange={(e) => setConfigGeminiModel(e.target.value)}
                    className="w-full text-xs p-2.5 rounded-lg border border-black/15 bg-white focus:outline-none focus:ring-2 focus:ring-purple-500"
                  >
                    <option value="gemini-flash-latest">gemini-flash-latest (Recommended)</option>
                    <option value="gemini-2.0-flash">gemini-2.0-flash</option>
                  </select>
                </div>
              </div>
            )}

            {testAiResult && (
              <div className={`p-3 rounded-lg text-xs leading-relaxed ${
                testAiResult.startsWith("✅") 
                  ? "bg-emerald-50 text-emerald-900 border border-emerald-200" 
                  : testAiResult.startsWith("⚠️")
                  ? "bg-amber-50 text-amber-900 border border-amber-200 font-medium"
                  : "bg-red-50 text-red-900 border border-red-200"
              }`}>
                {testAiResult}
              </div>
            )}
          </div>

          <DialogFooter className="gap-2 sm:gap-0">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={testingAiKey}
              onClick={handleTestAiKey}
              className="text-xs font-semibold"
            >
              {testingAiKey ? <Loader2 className="w-3.5 h-3.5 animate-spin mr-1.5" /> : null}
              Test Connection
            </Button>
            <Button
              type="button"
              size="sm"
              disabled={savingAiSettings}
              onClick={handleSaveAiSettings}
              className="text-xs font-bold bg-purple-600 hover:bg-purple-700 text-white"
            >
              {savingAiSettings ? <Loader2 className="w-3.5 h-3.5 animate-spin mr-1.5" /> : null}
              Save Settings
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Batch AI Evaluation Progress Modal */}
      <Dialog open={showBatchModal} onOpenChange={() => {}}>
        <DialogContent className="max-w-md rounded-2xl p-6" onPointerDownOutside={(e) => e.preventDefault()}>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-lg">
              <Sparkles className="w-5 h-5 text-purple-600 animate-pulse" />
              Evaluating Part B with {activeAiProvider === 'openai' ? `OpenAI (${configOpenaiModel})` : 'Google Gemini'}
            </DialogTitle>
            <DialogDescription>
              Evaluating candidate responses against the 5 design rubrics and drafting 25–30 word reviews...
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-4">
            <div className="w-full bg-black/5 rounded-full h-3 overflow-hidden">
              <div 
                className="bg-purple-600 h-full transition-all duration-300 rounded-full"
                style={{ width: `${batchProgress.total > 0 ? (batchProgress.current / batchProgress.total) * 100 : 0}%` }}
              />
            </div>
            <div className="flex justify-between items-center text-xs text-foreground/60 font-semibold">
              <span>{batchProgress.currentQuestion || 'Processing...'}</span>
              <span>{batchProgress.current} / {batchProgress.total}</span>
            </div>
          </div>
        </DialogContent>
      </Dialog>

    </div>
  );
}
