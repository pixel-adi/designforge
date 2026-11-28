import { useEffect, useState, useRef, useMemo } from "react";
import { supabase } from "@/lib/supabaseClient";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { FileQuestion, Trash2, PlusCircle, Save, Loader2, Image as ImageIcon, X, CheckCircle2, Download, Upload, Filter, Settings, Sparkles, AlertCircle, AlertTriangle, Copy, Brain, Eraser } from "lucide-react";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useToast } from "@/hooks/use-toast";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import Papa from "papaparse";
import ReactQuill from "react-quill-new";
import "react-quill-new/dist/quill.snow.css";
import { sanitizeHtml } from "@/lib/sanitize";
import { runStartupCacheCleanup, safeSessionSet } from "@/lib/cacheManager";
import {
  LEVEL_OPTIONS,
  STREAM_OPTIONS,
  CATEGORY_OPTIONS,
  RELEVANCE_OPTIONS,
  MASTER_CSV_HEADERS,
  splitCommaTags,
  mergeUniqueTags,
  inferQuestionCategory,
  getRowValIgnoreCase,
  detectCsvFormat,
} from "@/pages/portal/question-bank/taxonomy";

interface Question {
  id: string;
  external_id?: string | null;
  type: 'MCQ' | 'MSQ' | 'NAT' | 'SUBJECTIVE';
  part: 'A' | 'B';
  difficulty: 'Low' | 'Medium' | 'High';
  level?: string | null;
  stream?: string | null;
  question_category?: string | null;
  topic?: string | null;
  focus_area?: string[] | null;
  content_text: string;
  show_deliverable?: string | null;
  what_it_tests?: string | null;
  best_approach?: string | null;
  evaluation_criteria?: string[] | null;
  context_card?: string | null;
  pyq_relevance?: string | null;
  pyq_years?: string[] | null;
  related_pyqs?: string | null;
  related_pyq_ids?: string[] | null;
  media_url?: string;
  topics: string[];
  pyq_tag?: string;
  // Preserve legacy hidden fields during full-row edits
  marks?: number | null;
  negative_marks?: number | null;
  nat_answer_min?: number | null;
  nat_answer_max?: number | null;
  solution_text?: string | null;
  solution_media_url?: string | null;
  subjective_guidelines?: string | null;
  exam_options?: any[];
}

interface OptionInput {
  id?: string;
  content_text: string;
  media_url?: string;
  is_correct: boolean;
  file?: File | null;
}

const emptyQuestion: Omit<Question, "id"> = {
  external_id: '',
  type: 'MCQ',
  part: 'A',
  difficulty: 'Medium',
  level: '',
  stream: '',
  question_category: 'ORIGINAL',
  topic: '',
  focus_area: [],
  content_text: '',
  show_deliverable: '',
  what_it_tests: '',
  best_approach: '',
  evaluation_criteria: [],
  context_card: '',
  pyq_relevance: '',
  pyq_years: [],
  related_pyqs: '',
  related_pyq_ids: [],
  topics: [],
  pyq_tag: ''
};

const sampleQuestion: Question = {
  id: 'sample-123',
  part: 'A',
  type: 'MCQ',
  difficulty: 'High',
  content_text: '[SAMPLE PREVIEW] Identify the perspective used in the given drawing. Which vanishing points apply?',
  topics: ['Perspective', 'Spatial Ability'],
  pyq_tag: 'CEED 2023',
};

function LocalImagePreview({ file, alt, className }: { file: File; alt: string; className?: string }) {
  const [src, setSrc] = useState<string>("");
  
  useEffect(() => {
    const url = URL.createObjectURL(file);
    setSrc(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);
  
  if (!src) return null;
  return <img src={src} alt={alt} className={className} />;
}

const normalizeText = (text: string) => {
  return text.replace(/<[^>]*>/g, '').replace(/(?:&nbsp;|\u00A0|\s)+/g, ' ').trim().toLowerCase();
};

export default function AdminExamQuestions() {
  const { toast } = useToast();
  const [questions, setQuestions] = useState<Question[]>([]);
  const [initialLoading, setInitialLoading] = useState(true);
  const [tableLoading, setTableLoading] = useState(false);
  const [masterPyqTags, setMasterPyqTags] = useState<string[]>([]);
  
  const [newQuestion, setNewQuestion] = useState<Omit<Question, "id">>(emptyQuestion);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [savingNew, setSavingNew] = useState(false);
  const [newQuestionTopics, setNewQuestionTopics] = useState<string[]>([]);
  const [currentTopicInput, setCurrentTopicInput] = useState<string>("");

  const addTopicTag = (val: string) => {
    const tagsToAdd = val.split(",")
      .map(t => t.trim())
      .filter(t => t.length > 0 && !newQuestionTopics.includes(t));
    if (tagsToAdd.length > 0) {
      setNewQuestionTopics([...newQuestionTopics, ...tagsToAdd]);
    }
    setCurrentTopicInput("");
  };

  const removeTopicTag = (tag: string) => {
    setNewQuestionTopics(newQuestionTopics.filter(t => t !== tag));
  };

  const handleTagKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter' || e.key === ',') {
      e.preventDefault();
      addTopicTag(currentTopicInput);
    }
  };

  const handleTagBlur = () => {
    if (currentTopicInput.trim()) {
      addTopicTag(currentTopicInput);
    }
  };
  
  // Media State
  const [questionMediaFile, setQuestionMediaFile] = useState<File | null>(null);
  const [questionMediaPreview, setQuestionMediaPreview] = useState<string | null>(null);

  // Options State
  const [options, setOptions] = useState<OptionInput[]>([]);

  // Modals
  const [previewOpen, setPreviewOpen] = useState(false);
  const [bulkPreviewOpen, setBulkPreviewOpen] = useState(false);

  // Filters & State
  const [filterPart, setFilterPart] = useState<string>("ALL");
  const [filterType, setFilterType] = useState<string>("ALL");
  const [filterPyq, setFilterPyq] = useState<string>("ALL");
  const [filterDifficulty, setFilterDifficulty] = useState<string>("ALL");
  const [filterCategory, setFilterCategory] = useState<string>("ALL");
  const [filterLevel, setFilterLevel] = useState<string>("ALL");
  const [filterStream, setFilterStream] = useState<string>("ALL");
  const [filterCleanupOnly, setFilterCleanupOnly] = useState<boolean>(false);
  const [exportingCsv, setExportingCsv] = useState<boolean>(false);
  const [showStudioMetadata, setShowStudioMetadata] = useState<boolean>(false);
  const [searchTopic, setSearchTopic] = useState<string>("");
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [debouncedSearchQuery, setDebouncedSearchQuery] = useState<string>("");
  const [debouncedSearchTopic, setDebouncedSearchTopic] = useState<string>("");

  useEffect(() => {
    const handler = setTimeout(() => setDebouncedSearchQuery(searchQuery), 350);
    return () => clearTimeout(handler);
  }, [searchQuery]);

  useEffect(() => {
    const handler = setTimeout(() => setDebouncedSearchTopic(searchTopic), 350);
    return () => clearTimeout(handler);
  }, [searchTopic]);
  const [filterInvalidOnly, setFilterInvalidOnly] = useState<boolean>(false);
  const [currentPage, setCurrentPage] = useState<number>(1);
  const itemsPerPage = 20;
  const [hideSample, setHideSample] = useState<boolean>(false);

  // Direct Mock Creation from Bank Selection
  const [selectedQuestionsForMock, setSelectedQuestionsForMock] = useState<Question[]>([]);

  const toggleSelectForMock = (q: Question) => {
    setSelectedQuestionsForMock(prev => {
      const exists = prev.some(item => item.id === q.id);
      if (exists) return prev.filter(item => item.id !== q.id);
      return [...prev, q];
    });
  };

  const handleCreateMockFromSelected = () => {
    if (selectedQuestionsForMock.length === 0) {
      return toast({ title: "No questions selected", description: "Please select questions to create a mock test.", variant: "destructive" });
    }
    try {
      sessionStorage.setItem('df_preselected_questions', JSON.stringify(selectedQuestionsForMock));
      window.location.href = '/admin/exam-tests';
    } catch (e: any) {
      toast({ title: "Error", description: "Failed to forward questions to builder.", variant: "destructive" });
    }
  };

  // Load Master PYQ tags once independently (cached in sessionStorage for 5m)
  useEffect(() => {
    runStartupCacheCleanup();
    const loadMasterPyqTags = async () => {
      try {
        const cachedRaw = sessionStorage.getItem('df_master_pyq_tags_v1');
        if (cachedRaw) {
          const cached = JSON.parse(cachedRaw);
          if (cached && Array.isArray(cached.tags) && Date.now() - (cached.ts || 0) < 5 * 60 * 1000) {
            setMasterPyqTags(cached.tags);
            return;
          }
        }
        const { data } = await supabase
          .from("exam_questions")
          .select("pyq_tag")
          .not("pyq_tag", "is", null)
          .limit(5000);
        if (data) {
          const tags = new Set<string>();
          data.forEach((r: any) => {
            if (r.pyq_tag && r.pyq_tag.trim()) tags.add(r.pyq_tag.trim());
          });
          const sorted = Array.from(tags).sort();
          setMasterPyqTags(sorted);
          safeSessionSet('df_master_pyq_tags_v1', JSON.stringify({ tags: sorted, ts: Date.now() }));
        }
      } catch (e) {
        console.warn("Could not load master pyq tags:", e);
      }
    };
    loadMasterPyqTags();
  }, []);

  // Bulk Upload State
  const fileInputRef = useRef<HTMLInputElement>(null);
  const folderInputRef = useRef<HTMLInputElement>(null);
  const [bulkImagesMap, setBulkImagesMap] = useState<Map<string, File>>(new Map());
  const [bulkImagesPreviewMap, setBulkImagesPreviewMap] = useState<Map<string, string>>(new Map());
  const [bulkQuestions, setBulkQuestions] = useState<any[]>([]);
  const [isUploadingBulk, setIsUploadingBulk] = useState(false);
  const [bulkSelectedIds, setBulkSelectedIds] = useState<string[]>([]);
  const [bulkFilterType, setBulkFilterType] = useState<string>("ALL");

  // AI Importer State
  const [isAdmin, setIsAdmin] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [geminiKey, setGeminiKey] = useState("");
  const [geminiModel, setGeminiModel] = useState("gemini-flash-latest");
  const [aiImporterOpen, setAiImporterOpen] = useState(false);
  const [questionPdfFile, setQuestionPdfFile] = useState<File | null>(null);
  const [answerKeyPdfFile, setAnswerKeyPdfFile] = useState<File | null>(null);
  const [aiPyqTag, setAiPyqTag] = useState("");
  const [isProcessingAI, setIsProcessingAI] = useState(false);
  const [aiProcessingStatus, setAiProcessingStatus] = useState("");
  const [aiProcessingProgress, setAiProcessingProgress] = useState(0);
  const [autoSolve, setAutoSolve] = useState(false);
  const [cleanWatermarks, setCleanWatermarks] = useState(false);

  const [testingKey, setTestingKey] = useState(false);
  const [testResult, setTestResult] = useState<string | null>(null);

  const [startPage, setStartPage] = useState<number>(1);
  const [endPage, setEndPage] = useState<number>(10);
  const [totalPages, setTotalPages] = useState<number | null>(null);

  // Fix Invalid Questions Modal State
  const [fixModalOpen, setFixModalOpen] = useState(false);
  const [fixSelectedQuestionId, setFixSelectedQuestionId] = useState<string | null>(null);
  const [fixQuestionData, setFixQuestionData] = useState<Omit<Question, "id">>(emptyQuestion);
  const [fixTopics, setFixTopics] = useState<string[]>([]);
  const [fixCurrentTopicInput, setFixCurrentTopicInput] = useState<string>("");
  const [fixOptions, setFixOptions] = useState<OptionInput[]>([]);
  const [fixMediaFile, setFixMediaFile] = useState<File | null>(null);
  const [fixMediaPreview, setFixMediaPreview] = useState<string | null>(null);
  const [isSavingFix, setIsSavingFix] = useState(false);
  const [isLoadingFixOptions, setIsLoadingFixOptions] = useState(false);
  const [isBulkMergingDuplicates, setIsBulkMergingDuplicates] = useState(false);
  const [isPurgingDuplicates, setIsPurgingDuplicates] = useState(false);
  const [fixModalTab, setFixModalTab] = useState<'invalid' | 'duplicate'>('invalid');

  // Bulk Item Editor Modal State
  const [bulkEditingItem, setBulkEditingItem] = useState<any | null>(null);
  const [bulkEditData, setBulkEditData] = useState<{
    type: 'MCQ' | 'MSQ' | 'NAT' | 'SUBJECTIVE';
    part: 'A' | 'B';
    difficulty: 'Low' | 'Medium' | 'High';
    content_text: string;
    media_filename?: string;
    media_exists?: boolean;
    pyq_tag?: string;
  }>({
    type: 'MCQ',
    part: 'A',
    difficulty: 'Medium',
    content_text: '',
    pyq_tag: ''
  });
  const [bulkEditTopics, setBulkEditTopics] = useState<string[]>([]);
  const [bulkEditCurrentTopicInput, setBulkEditCurrentTopicInput] = useState<string>("");
  const [bulkEditOptions, setBulkEditOptions] = useState<any[]>([]);
  const [bulkEditMediaFile, setBulkEditMediaFile] = useState<File | null>(null);
  const [bulkEditMediaPreview, setBulkEditMediaPreview] = useState<string | null>(null);


  useEffect(() => { 
    checkAdminRole();
    fetchGeminiKey();
  }, []);

  const checkAdminRole = async () => {
    const { data: { session } } = await supabase.auth.getSession();
    if (!session) return;
    const email = session.user?.email || "";
    if (email.toLowerCase().endsWith("@designforge.co.in")) {
      setIsAdmin(true);
      return;
    }
    const { data: staff } = await supabase
      .from("staff_users")
      .select("role")
      .eq("auth_user_id", session.user.id)
      .maybeSingle();
    if (staff && staff.role === "admin") {
      setIsAdmin(true);
    }
  };

  const fetchGeminiKey = async () => {
    try {
      const { data } = await supabase
        .from("system_settings")
        .select("key, value");
      if (data) {
        const keyItem = data.find(d => d.key === "gemini_api_key");
        const modelItem = data.find(d => d.key === "gemini_api_model");
        if (keyItem) setGeminiKey(keyItem.value);
        if (modelItem) setGeminiModel(modelItem.value);
      }
    } catch (err) {
      console.error("Failed to fetch API key:", err);
    }
  };

  const saveGeminiKey = async () => {
    try {
      const { error: err1 } = await supabase
        .from("system_settings")
        .upsert({ key: "gemini_api_key", value: geminiKey });
      const { error: err2 } = await supabase
        .from("system_settings")
        .upsert({ key: "gemini_api_model", value: geminiModel });
      if (err1 || err2) throw err1 || err2;
      toast({ title: "Settings Saved", description: "Gemini API configurations updated successfully." });
      setShowSettings(false);
    } catch (err: any) {
      toast({ title: "Failed to save settings", description: err.message, variant: "destructive" });
    }
  };

  const testApiKey = async () => {
    if (!geminiKey) {
      setTestResult("❌ Please enter an API key first.");
      return;
    }
    setTestingKey(true);
    setTestResult(null);
    try {
      const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models?key=${geminiKey}`);
      if (!response.ok) {
        const errorText = await response.text();
        setTestResult(`❌ Connection Failed: ${response.status} - ${errorText}`);
        return;
      }
      const data = await response.json();
      const models = data.models || [];
      if (models.length === 0) {
        setTestResult("⚠️ Connected, but no generative models are available for this key.");
      } else {
        const modelNames = models.map((m: any) => m.name.replace("models/", "")).join(", ");
        setTestResult(`✅ Success! Available Models: ${modelNames}`);
      }
    } catch (err: any) {
      setTestResult(`❌ Connection Failed: ${err.message}`);
    } finally {
      setTestingKey(false);
    }
  };

  const fileToBase64 = (file: File): Promise<string> => {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        const base64 = (reader.result as string).split(',')[1];
        resolve(base64);
      };
      reader.onerror = error => reject(error);
      reader.readAsDataURL(file);
    });
  };

  const fetchGeminiSettings = async () => {
    const { data } = await supabase
      .from("system_settings")
      .select("key, value");
    const key = data?.find(d => d.key === "gemini_api_key")?.value || "";
    let model = data?.find(d => d.key === "gemini_api_model")?.value || "gemini-flash-latest";
    if (model.startsWith("gemini-1.5") || model === "gemini-2.5-flash") {
      model = "gemini-flash-latest";
    }
    return { key, model };
  };

  const sleep = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

  const fetchWithRetry = async (url: string, options: RequestInit, retries = 3, delay = 2000): Promise<Response> => {
    for (let i = 0; i < retries; i++) {
      try {
        const response = await fetch(url, options);
        if (response.status === 429 || response.status === 503) {
          console.warn(`Request failed with status ${response.status}. Retrying in ${delay}ms... (Attempt ${i + 1}/${retries})`);
          setAiProcessingStatus(`Server busy (${response.status}). Retrying attempt ${i + 1} of ${retries}...`);
          await sleep(delay);
          delay *= 1.5;
          continue;
        }
        return response;
      } catch (err) {
        if (i === retries - 1) throw err;
        console.warn(`Fetch error occurred. Retrying in ${delay}ms...`, err);
        await sleep(delay);
        delay *= 1.5;
      }
    }
    throw new Error("API call failed after maximum retries.");
  };

  // Phase 3: Canvas Watermark Pre-Processor — removes light watermarks via luminance thresholding
  const cleanWatermarksFromCanvas = (context: CanvasRenderingContext2D, width: number, height: number) => {
    const imageData = context.getImageData(0, 0, width, height);
    const d = imageData.data;
    for (let i = 0; i < d.length; i += 4) {
      const r = d[i], g = d[i + 1], b = d[i + 2];
      // Calculate perceived luminance (ITU-R BT.601)
      const lum = 0.299 * r + 0.587 * g + 0.114 * b;
      
      if (lum > 200) {
        // Light gray/white watermark pixels → force pure white
        d[i] = 255; d[i + 1] = 255; d[i + 2] = 255;
      } else if (lum > 160 && lum <= 200) {
        // Mid-gray area (likely faint watermark text) → lighten aggressively
        const factor = (lum - 160) / 40; // 0 at lum=160, 1 at lum=200
        d[i] = Math.round(r + (255 - r) * factor * 0.8);
        d[i + 1] = Math.round(g + (255 - g) * factor * 0.8);
        d[i + 2] = Math.round(b + (255 - b) * factor * 0.8);
      } else if (lum < 80) {
        // Dark pixels (real content: text, lines, diagrams) → sharpen/darken slightly
        d[i] = Math.max(0, r - 20);
        d[i + 1] = Math.max(0, g - 20);
        d[i + 2] = Math.max(0, b - 20);
      }
      // Colored watermark detection: if a pixel has strong color saturation but is light, whiten it
      const maxC = Math.max(r, g, b);
      const minC = Math.min(r, g, b);
      const saturation = maxC > 0 ? (maxC - minC) / maxC : 0;
      if (lum > 150 && saturation > 0.15 && saturation < 0.6) {
        // Light, moderately saturated pixel — likely a colored watermark
        d[i] = 255; d[i + 1] = 255; d[i + 2] = 255;
      }
    }
    context.putImageData(imageData, 0, 0);
  };

  const renderPageToImageBase64 = async (pdfDoc: any, pageNum: number): Promise<string> => {
    const page = await pdfDoc.getPage(pageNum);
    const scale = 1.5; 
    const viewport = page.getViewport({ scale });
    
    const canvas = document.createElement("canvas");
    const context = canvas.getContext("2d")!;
    canvas.width = viewport.width;
    canvas.height = viewport.height;
    
    // Fill canvas background with white to prevent black background transparency issues
    context.fillStyle = "#ffffff";
    context.fillRect(0, 0, canvas.width, canvas.height);
    
    await page.render({ canvasContext: context, viewport }).promise;
    
    // Apply watermark cleaning if enabled
    if (cleanWatermarks) {
      cleanWatermarksFromCanvas(context, canvas.width, canvas.height);
    }
    
    return new Promise<string>((resolve, reject) => {
      canvas.toBlob((blob) => {
        if (!blob) {
          reject(new Error(`Failed to render page ${pageNum} to blob`));
          return;
        }
        const reader = new FileReader();
        reader.onloadend = () => {
          const base64 = (reader.result as string).split(',')[1];
          resolve(base64);
        };
        reader.onerror = reject;
        reader.readAsDataURL(blob);
      }, "image/jpeg", 0.85);
    });
  };

  const processAIImporter = async () => {
    if (!questionPdfFile) {
      toast({ title: "Question Paper required", description: "Please upload the Question Paper PDF.", variant: "destructive" });
      return;
    }
    if (!autoSolve && !answerKeyPdfFile) {
      toast({ title: "Answer Key required", description: "Please upload the Answer Key PDF, or enable Auto-Solve mode.", variant: "destructive" });
      return;
    }

    setAiProcessingStatus("Fetching API credentials...");
    setAiProcessingProgress(2);
    const { key, model } = await fetchGeminiSettings();
    if (!key) {
      toast({ title: "API Key Missing", description: "Please click the gear icon to set your Gemini API key first.", variant: "destructive" });
      return;
    }

    setIsProcessingAI(true);
    try {
      setAiProcessingStatus("Loading PDF documents...");
      setAiProcessingProgress(5);

      // Load PDFJS doc for rendering pages
      const arrayBuffer = await questionPdfFile.arrayBuffer();
      const pdfjsLib = await import("pdfjs-dist");
      pdfjsLib.GlobalWorkerOptions.workerSrc = `//cdnjs.cloudflare.com/ajax/libs/pdf.js/${pdfjsLib.version}/pdf.worker.min.js`;

      const loadingTask = pdfjsLib.getDocument({ data: arrayBuffer });
      const pdfDoc = await loadingTask.promise;

      const aPdfBase64 = answerKeyPdfFile ? await fileToBase64(answerKeyPdfFile) : null;

      const actualEndPage = Math.min(endPage, pdfDoc.numPages);
      const actualStartPage = Math.max(1, Math.min(startPage, actualEndPage));
      const totalPagesToProcess = actualEndPage - actualStartPage + 1;

      const BATCH_SIZE = 3;
      const allRawQuestions: any[] = [];

      // Calculate number of batches
      const totalBatches = Math.ceil(totalPagesToProcess / BATCH_SIZE);
      let batchIndex = 0;

      for (let batchStart = actualStartPage; batchStart <= actualEndPage; batchStart += BATCH_SIZE) {
        const batchEnd = Math.min(batchStart + BATCH_SIZE - 1, actualEndPage);
        const batchProgressStart = 10 + Math.floor((batchIndex / totalBatches) * 70);
        const batchProgressEnd = 10 + Math.floor(((batchIndex + 1) / totalBatches) * 70);

        setAiProcessingStatus(`Rendering pages ${batchStart} to ${batchEnd}...`);
        setAiProcessingProgress(batchProgressStart);

        // Render each page in the batch
        const pageImageParts: any[] = [];
        for (let p = batchStart; p <= batchEnd; p++) {
          const stepProgress = batchProgressStart + Math.floor(((p - batchStart) / (batchEnd - batchStart + 1)) * (batchProgressEnd - batchProgressStart) * 0.3);
          setAiProcessingProgress(stepProgress);
          
          const base64Image = await renderPageToImageBase64(pdfDoc, p);
          pageImageParts.push({ text: `This image represents Page ${p} of the Question Paper PDF:` });
          pageImageParts.push({
            inlineData: {
              mimeType: "image/jpeg",
              data: base64Image
            }
          });
        }

        const answerKeyInstructions = autoSolve
          ? `You do NOT have an Answer Key PDF for this paper. You are an expert examiner for NID, UCEED, CEED, and NIFT design entrance exams. You must SOLVE each question independently using your own reasoning.

        For each question:
        1. Read the text and analyze any diagrams/illustrations carefully.
        2. For MCQ: Determine the single correct option through reasoning. Set is_correct: true for that option only.
        3. For MSQ: Determine ALL correct options through reasoning. Set is_correct: true for each correct option.
        4. For NAT: Perform calculation/reasoning and provide the exact numerical answer or range in options[0].content_text.
        5. For SUBJECTIVE (Part B): Set options to empty array [].
        6. Provide a clear step-by-step explanation of your reasoning in the "explanation" field.
        7. Assign a "confidence_score": "HIGH" (unambiguous, clear answer), "MEDIUM" (probable but not 100% certain), or "LOW" (ambiguous/subjective, needs human review).
        8. Set "is_ai_solved" to true for all questions.`
          : `You have an Answer Key PDF provided separately. Use it to resolve the correct option(s) for each question.
        * is_correct: true or false (resolve correctness strictly from the Answer Key PDF!)
        * Set "is_ai_solved" to false for all questions.
        * Set "confidence_score" to "HIGH" for all questions (since answers come from the official key).
        * Set "explanation" to an empty string.`;

        const currentPrompt = `You are an expert exam extraction AI. Your task is to extract all questions (Part A and Part B) from the provided Question Paper page images.
        
        CRITICAL PAGE RANGE RULE:
        We are providing you with page images representing Page ${batchStart} to Page ${batchEnd} of the Question Paper PDF.
        You must ONLY extract questions that are located on these pages. Do not extract questions from any other pages. If no questions are found on these pages, return an empty array.
        For any question extracted, make sure the "diagram_page" or options "diagram_page" is set to the correct original page number (between ${batchStart} and ${batchEnd}) where that diagram is located.
        
        ANSWER RESOLUTION:
        ${answerKeyInstructions}
        
        CRITICAL SEGREGATION & FORMATTING RULES:
        * MCQ: If a question has EXACTLY ONE correct option, type MUST be "MCQ".
        * MSQ: If a question has MORE THAN ONE correct option, type MUST be "MSQ".
        * NAT: If the question requires a numerical input (no options are shown in the paper), type MUST be "NAT". The options array MUST contain exactly one option, where content_text is the correct numerical answer (value or range, e.g., "14.5" or "14-15"), and is_correct MUST be true.
        * SUBJECTIVE: If the question is a drawing, sketching, or design-based descriptive question (Part B), type MUST be "SUBJECTIVE". Options array MUST be empty [].
        
        For each question, extract:
        1. part: "A" or "B"
        2. type: "MCQ", "MSQ", "NAT", or "SUBJECTIVE"
        3. difficulty: Make a reasonable guess of "Low", "Medium", or "High"
        4. content_text: The complete question text.
           * Output clean plain text.
           * DO NOT include any HTML tags (such as <p>, <b>, <i>, <ul>, <li>, span, etc.).
           * Strip off any question numbering or index prefix (e.g. strip "Q1.", "Question 1:", "12.", "15.", etc. from the beginning so the question text starts directly with the content). If a question spans across page boundaries, merge the text completely.
        5. topics: Guess relevant design/theory topics (array of strings, e.g. ["Perspective", "Color Theory", "Visualization"])
        6. pyq_tag: Use the provided PYQ Tag: "${aiPyqTag}"
        7. has_diagram: true if the question body contains a diagram, sketch, drawing, photo, table, or visual illustration. Otherwise false.
        8. diagram_page: The 1-based page number (must be between ${batchStart} and ${batchEnd}) where the diagram is located. If has_diagram is false, this MUST be -1.
        9. diagram_bbox: Bounding box coordinates [ymin, xmin, ymax, xmax] normalized from 0 to 1000. If has_diagram is false, this MUST be an empty array [].
        10. options: MCQ and MSQ questions MUST have exactly 4 options. NAT questions MUST have exactly 1 option (the correct answer key/value where is_correct is true). SUBJECTIVE questions MUST have 0 options (empty array []).
            Each option has:
            - content_text: Option text.
              * Output clean plain text.
              * DO NOT include any HTML tags.
              * Strip option prefix labels (e.g. strip "A.", "B.", "a)", "b)", "(a)", "(b)", etc. from the beginning so only the option content remains).
            - is_correct: true or false
            - has_diagram: true if the option itself is an image/diagram. Otherwise false.
            - diagram_page: The page number (between ${batchStart} and ${batchEnd}) where the option diagram is located. If has_diagram is false, this MUST be -1.
            - diagram_bbox: Bounding box coordinates [ymin, xmin, ymax, xmax] for the option image, normalized 0 to 1000. If has_diagram is false, this MUST be an empty array [].
        11. is_ai_solved: boolean
        12. confidence_score: "HIGH", "MEDIUM", or "LOW"
        13. explanation: Step-by-step reasoning for the answer (or empty string if answer key was used)
            
        Ensure the output is valid JSON matching the specified schema. Output ONLY the JSON block. Do not include markdown code block quotes.`;

        // Build content parts — conditionally include answer key
        const contentParts: any[] = [
          { text: currentPrompt },
          ...pageImageParts,
        ];
        if (aPdfBase64) {
          contentParts.push({ text: "Here is the Answer Key PDF:" });
          contentParts.push({
            inlineData: {
              mimeType: "application/pdf",
              data: aPdfBase64
            }
          });
        }

        // Extended response schema with auto-solve fields
        const responseSchema = {
          type: "OBJECT",
          properties: {
            questions: {
              type: "ARRAY",
              items: {
                type: "OBJECT",
                properties: {
                  part: { type: "STRING", enum: ["A", "B"] },
                  type: { type: "STRING", enum: ["MCQ", "MSQ", "NAT", "SUBJECTIVE"] },
                  difficulty: { type: "STRING", enum: ["Low", "Medium", "High"] },
                  content_text: { type: "STRING" },
                  topics: { type: "ARRAY", items: { type: "STRING" } },
                  pyq_tag: { type: "STRING" },
                  has_diagram: { type: "BOOLEAN" },
                  diagram_page: { type: "INTEGER" },
                  diagram_bbox: { type: "ARRAY", items: { type: "NUMBER" } },
                  is_ai_solved: { type: "BOOLEAN" },
                  confidence_score: { type: "STRING", enum: ["HIGH", "MEDIUM", "LOW"] },
                  explanation: { type: "STRING" },
                  options: {
                    type: "ARRAY",
                    items: {
                      type: "OBJECT",
                      properties: {
                        content_text: { type: "STRING" },
                        is_correct: { type: "BOOLEAN" },
                        has_diagram: { type: "BOOLEAN" },
                        diagram_page: { type: "INTEGER" },
                        diagram_bbox: { type: "ARRAY", items: { type: "NUMBER" } }
                      },
                      required: ["content_text", "is_correct", "has_diagram", "diagram_page", "diagram_bbox"]
                    }
                  }
                },
                required: ["part", "type", "difficulty", "content_text", "topics", "has_diagram", "diagram_page", "diagram_bbox", "options", "is_ai_solved", "confidence_score", "explanation"]
              }
            }
          },
          required: ["questions"]
        };

        const safetySettings = [
          { category: "HARM_CATEGORY_HARASSMENT", threshold: "BLOCK_NONE" },
          { category: "HARM_CATEGORY_HATE_SPEECH", threshold: "BLOCK_NONE" },
          { category: "HARM_CATEGORY_SEXUALLY_EXPLICIT", threshold: "BLOCK_NONE" },
          { category: "HARM_CATEGORY_DANGEROUS_CONTENT", threshold: "BLOCK_NONE" }
        ];

        let success = false;
        let attempts = 0;
        const maxAttempts = 2;
        let batchQuestions: any[] = [];

        while (!success && attempts < maxAttempts) {
          attempts++;
          setAiProcessingStatus(`${autoSolve ? '🧠 AI Solving' : 'Analyzing'} pages ${batchStart}-${batchEnd} (Attempt ${attempts} of ${maxAttempts})...`);
          setAiProcessingProgress(batchProgressStart + Math.floor((batchProgressEnd - batchProgressStart) * 0.4));

          try {
            let response;
            try {
              response = await fetchWithRetry(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${key}`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                  contents: [{ parts: contentParts }],
                  generationConfig: {
                    temperature: autoSolve ? 0.1 : 0.0,
                    responseMimeType: "application/json",
                    responseSchema
                  },
                  safetySettings
                })
              });
            } catch (e) {
              console.error("First fetch failed for batch", batchStart, e);
            }

            if ((!response || !response.ok) && model !== "gemini-flash-latest") {
              console.warn(`Model ${model} failed for batch ${batchStart}, trying fallback to gemini-flash-latest...`);
              try {
                response = await fetchWithRetry(`https://generativelanguage.googleapis.com/v1beta/models/gemini-flash-latest:generateContent?key=${key}`, {
                  method: "POST",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify({
                    contents: [{ parts: contentParts }],
                    generationConfig: {
                      temperature: autoSolve ? 0.1 : 0.0,
                      responseMimeType: "application/json",
                      responseSchema
                    },
                    safetySettings
                  })
                });
              } catch (fallbackErr) {
                console.error("Fallback fetch failed for batch", batchStart, fallbackErr);
              }
            }

            if (!response || !response.ok) {
              const errorText = response ? await response.text() : "Network Error";
              throw new Error(`Gemini API Error: ${response ? response.status : 'Fetch Failed'} - ${errorText}`);
            }

            const resData = await response.json();
            const extractedText = resData.candidates?.[0]?.content?.parts?.[0]?.text;
            if (!extractedText) {
              console.error("Gemini Response Data:", resData);
              const candidate = resData.candidates?.[0];
              const finishReason = candidate?.finishReason;
              const safetyRatings = candidate?.safetyRatings;
              const blockReason = resData.promptFeedback?.blockReason;
              
              let details = "";
              if (finishReason) details += ` Finish reason: ${finishReason}.`;
              if (blockReason) details += ` Prompt block reason: ${blockReason}.`;
              if (safetyRatings) {
                const triggered = safetyRatings.filter((r: any) => r.blocked || r.probability === "HIGH" || r.probability === "MEDIUM");
                if (triggered.length > 0) {
                  details += ` Blocked safety categories: ${triggered.map((t: any) => t.category).join(", ")}.`;
                }
              }
              
              throw new Error(`No data returned from Gemini AI.${details || " Check browser console for full API response."}`);
            }

            const extractedJson = JSON.parse(extractedText);
            batchQuestions = extractedJson.questions || [];
            success = true;
          } catch (batchErr: any) {
            console.error(`Batch ${batchStart}-${batchEnd} error:`, batchErr);
            if (attempts >= maxAttempts) {
              throw new Error(`Failed to extract pages ${batchStart}-${batchEnd}: ${batchErr.message}`);
            }
            await sleep(2000);
          }
        }

        allRawQuestions.push(...batchQuestions);
        batchIndex++;
        setAiProcessingProgress(batchProgressEnd);
      }

      setAiProcessingStatus(`Deduplicating questions...`);
      setAiProcessingProgress(82);

      // Deduplicate questions from batches on content_text
      const seenContents = new Set<string>();
      const uniqueRawQuestions: any[] = [];
      for (const q of allRawQuestions) {
        const norm = normalizeText(q.content_text || "");
        if (!seenContents.has(norm)) {
          seenContents.add(norm);
          uniqueRawQuestions.push(q);
        }
      }

      setAiProcessingStatus(`Extracted ${uniqueRawQuestions.length} unique questions. Cropping diagrams...`);
      setAiProcessingProgress(85);

      // Crop diagrams using our already loaded pdfDoc to avoid double loading
      const processedQuestions = await cropDiagramsFromPDF(uniqueRawQuestions, pdfDoc);

      setAiProcessingProgress(100);
      setBulkQuestions(processedQuestions);
      setBulkPreviewOpen(true);
      setAiImporterOpen(false);
      toast({ title: "AI Extraction Complete", description: `Successfully processed ${uniqueRawQuestions.length} questions.` });
    } catch (err: any) {
      console.error(err);
      toast({ title: "AI Importer Failed", description: err.message, variant: "destructive" });
    } finally {
      setIsProcessingAI(false);
      setAiProcessingProgress(0);
    }
  };

  const fetchAllExistingQuestions = async (): Promise<Map<string, string>> => {
    const existingMap = new Map<string, string>();
    let from = 0;
    const step = 1000;
    let hasMore = true;

    while (hasMore) {
      const { data, error } = await supabase
        .from("exam_questions")
        .select("id, content_text")
        .range(from, from + step - 1);

      if (error) throw error;

      if (data && data.length > 0) {
        data.forEach(q => {
          existingMap.set(normalizeText(q.content_text || ""), q.id);
        });
        if (data.length < step) {
          hasMore = false;
        } else {
          from += step;
        }
      } else {
        hasMore = false;
      }
    }
    return existingMap;
  };

  const fetchExistingQuestionIndexes = async (): Promise<{
    byUuid: Set<string>;
    byExternalId: Map<string, string>;
    byText: Map<string, string>;
  }> => {
    const byUuid = new Set<string>();
    const byExternalId = new Map<string, string>();
    const byText = new Map<string, string>();
    let from = 0;
    const step = 1000;
    let hasMore = true;
    let supportsExternalId = true;

    while (hasMore) {
      const selectCols = supportsExternalId ? "id, external_id, content_text" : "id, content_text";
      const { data, error } = await supabase
        .from("exam_questions")
        .select(selectCols)
        .range(from, from + step - 1);

      if (error) {
        if (supportsExternalId && /external_id/i.test(error.message || "")) {
          supportsExternalId = false;
          continue;
        }
        throw error;
      }

      if (data && data.length > 0) {
        data.forEach((q: any) => {
          if (q.id) byUuid.add(q.id);
          if (q.external_id && String(q.external_id).trim()) {
            byExternalId.set(String(q.external_id).trim().toLowerCase(), q.id);
          }
          byText.set(normalizeText(q.content_text || ""), q.id);
        });
        if (data.length < step) hasMore = false;
        else from += step;
      } else {
        hasMore = false;
      }
    }
    return { byUuid, byExternalId, byText };
  };

  const cropDiagramsFromPDF = async (rawQuestions: any[], existingPdfDoc?: any) => {
    if (!questionPdfFile) return rawQuestions;

    let pdfDoc = existingPdfDoc;
    if (!pdfDoc) {
      const arrayBuffer = await questionPdfFile.arrayBuffer();
      const pdfjsLib = await import("pdfjs-dist");
      pdfjsLib.GlobalWorkerOptions.workerSrc = `//cdnjs.cloudflare.com/ajax/libs/pdf.js/${pdfjsLib.version}/pdf.worker.min.js`;

      const loadingTask = pdfjsLib.getDocument({ data: arrayBuffer });
      pdfDoc = await loadingTask.promise;
    }

    const imageMap = new Map<string, File>();
    const processed = [];

    for (let index = 0; index < rawQuestions.length; index++) {
      const q = rawQuestions[index];
      const opts = [];

      const cropProgress = 85 + Math.floor((index / rawQuestions.length) * 13);
      setAiProcessingProgress(cropProgress);

      let qMediaFilename = "";
      let qMediaExists = true;

      // Crop Question Image
      if (q.has_diagram && q.diagram_page && q.diagram_bbox && q.diagram_page <= pdfDoc.numPages) {
        try {
          const filename = `ai_q_${index}_main.png`;
          const file = await extractRegionAsFile(pdfDoc, q.diagram_page, q.diagram_bbox, filename);
          if (file) {
            imageMap.set(filename, file);
            qMediaFilename = filename;
            qMediaExists = true;
          }
        } catch (err) {
          console.error("Failed to crop question diagram:", err);
          qMediaExists = false;
        }
      }

      // Crop Option Images
      if (q.options && q.options.length > 0) {
        for (let oIdx = 0; oIdx < q.options.length; oIdx++) {
          const opt = q.options[oIdx];
          let optMediaFilename = "";
          let optMediaExists = true;

          if (opt.has_diagram && opt.diagram_page && opt.diagram_bbox && opt.diagram_page <= pdfDoc.numPages) {
            try {
              const filename = `ai_q_${index}_opt_${oIdx}.png`;
              const file = await extractRegionAsFile(pdfDoc, opt.diagram_page, opt.diagram_bbox, filename);
              if (file) {
                imageMap.set(filename, file);
                optMediaFilename = filename;
                optMediaExists = true;
              }
            } catch (err) {
              console.error("Failed to crop option diagram:", err);
              optMediaExists = false;
            }
          }

          opts.push({
            content_text: opt.content_text,
            is_correct: opt.is_correct,
            media_filename: optMediaFilename,
            media_exists: optMediaExists
          });
        }
      }

      processed.push({
        _tempId: `bulk-ai-${index}`,
        part: q.part,
        type: q.type,
        difficulty: q.difficulty,
        content_text: q.content_text,
        topics: q.topics || [],
        pyq_tag: q.pyq_tag || "",
        options: opts,
        media_filename: qMediaFilename,
        media_exists: qMediaExists,
        is_duplicate: false,
        existing_id: null as string | null,
        duplicate_action: 'create',
        status: 'pending'
      });
    }

    // Merge generated images into bulkImagesMap
    setBulkImagesMap(prev => {
      const next = new Map(prev);
      imageMap.forEach((v, k) => next.set(k, v));
      return next;
    });

    // Generate object URLs for previewing and merge them
    const previewUrlsMap = new Map<string, string>();
    imageMap.forEach((file, filename) => {
      previewUrlsMap.set(filename, URL.createObjectURL(file));
    });

    setBulkImagesPreviewMap(prev => {
      const next = new Map(prev);
      previewUrlsMap.forEach((v, k) => next.set(k, v));
      return next;
    });

    // Run duplicate check on the processed questions
    let existingMap = new Map<string, string>();
    try {
      existingMap = await fetchAllExistingQuestions();
    } catch (err) {
      console.error("Failed to check duplicates in cropDiagramsFromPDF:", err);
    }

    processed.forEach(q => {
      const norm = normalizeText(q.content_text || "");
      const existingId = existingMap.get(norm);
      if (existingId) {
        q.is_duplicate = true;
        q.existing_id = existingId;
        q.duplicate_action = 'skip';
      }
    });

    return processed;
  };

  const clearBulkState = () => {
    bulkImagesPreviewMap.forEach(url => {
      try {
        URL.revokeObjectURL(url);
      } catch (e) {
        console.error("Failed to revoke URL:", e);
      }
    });
    setBulkQuestions([]);
    setBulkImagesMap(new Map());
    setBulkImagesPreviewMap(new Map());
    setBulkSelectedIds([]);
    setBulkPreviewOpen(false);
  };

  const extractRegionAsFile = async (pdfDoc: any, pageNum: number, bbox: number[], filename: string): Promise<File | null> => {
    const page = await pdfDoc.getPage(pageNum);
    const scale = 2.0; 
    const viewport = page.getViewport({ scale });
    
    const canvas = document.createElement("canvas");
    const context = canvas.getContext("2d")!;
    canvas.width = viewport.width;
    canvas.height = viewport.height;
    
    // Fill canvas background with white to prevent black background transparency issues
    context.fillStyle = "#ffffff";
    context.fillRect(0, 0, canvas.width, canvas.height);
    
    await page.render({ canvasContext: context, viewport }).promise;

    const yMinPx = (bbox[0] / 1000) * canvas.height;
    const xMinPx = (bbox[1] / 1000) * canvas.width;
    const yMaxPx = (bbox[2] / 1000) * canvas.height;
    const xMaxPx = (bbox[3] / 1000) * canvas.width;

    let width = xMaxPx - xMinPx;
    let height = yMaxPx - yMinPx;

    // Apply 5% padding to each side to avoid cuts (10% extra space overall)
    const padX = width * 0.05;
    const padY = height * 0.05;

    const xMinFinal = Math.max(0, xMinPx - padX);
    const yMinFinal = Math.max(0, yMinPx - padY);
    const xMaxFinal = Math.min(canvas.width, xMaxPx + padX);
    const yMaxFinal = Math.min(canvas.height, yMaxPx + padY);

    const finalWidth = xMaxFinal - xMinFinal;
    const finalHeight = yMaxFinal - yMinFinal;

    if (finalWidth <= 0 || finalHeight <= 0) return null;

    const cropCanvas = document.createElement("canvas");
    const cropCtx = cropCanvas.getContext("2d")!;
    cropCanvas.width = finalWidth;
    cropCanvas.height = finalHeight;
    
    // Fill crop canvas with white to be safe
    cropCtx.fillStyle = "#ffffff";
    cropCtx.fillRect(0, 0, finalWidth, finalHeight);
    cropCtx.drawImage(canvas, xMinFinal, yMinFinal, finalWidth, finalHeight, 0, 0, finalWidth, finalHeight);

    const blob = await new Promise<Blob>((res) => cropCanvas.toBlob((b) => res(b!), "image/png"));
    return new File([blob], filename, { type: "image/png" });
  };

  const [totalServerQuestionsCount, setTotalServerQuestionsCount] = useState<number>(0);
  const [allAuditQuestions, setAllAuditQuestions] = useState<Question[]>([]);

  const fetchRequestIdRef = useRef(0);

  const fetchQuestions = async (pageToFetch = currentPage) => {
    const requestId = ++fetchRequestIdRef.current;
    setTableLoading(true);
    try {
      const from = (pageToFetch - 1) * itemsPerPage;
      const to = pageToFetch * itemsPerPage - 1;

      let query = supabase
        .from("exam_questions")
        .select(
          "*, exam_options(id, question_id, is_correct, content_text, media_url)",
          pageToFetch === 1 || totalServerQuestionsCount === 0 ? { count: "exact" } : undefined
        );

      if (filterPart !== "ALL") query = query.eq("part", filterPart);
      if (filterType !== "ALL") query = query.eq("type", filterType);
      if (filterPyq !== "ALL") query = query.eq("pyq_tag", filterPyq);
      if (filterDifficulty !== "ALL") query = query.eq("difficulty", filterDifficulty);
      if (filterCategory !== "ALL") query = query.eq("question_category", filterCategory);
      if (filterLevel !== "ALL") query = query.eq("level", filterLevel);
      if (filterStream !== "ALL") query = query.eq("stream", filterStream);
      if (filterCleanupOnly) query = query.or("stream.is.null,level.is.null");
      if (debouncedSearchQuery.trim()) query = query.ilike("content_text", `%${debouncedSearchQuery.trim()}%`);
      if (debouncedSearchTopic.trim()) query = query.contains("topics", [debouncedSearchTopic.trim()]);

      const { data, count, error } = await query
        .order("created_at", { ascending: false })
        .range(from, to);

      // Discard stale out-of-order responses
      if (requestId !== fetchRequestIdRef.current) return;

      if (error) throw error;

      setQuestions(data || []);
      if (count !== null && count !== undefined) {
        setTotalServerQuestionsCount(count);
      }
    } catch (error: any) {
      if (requestId === fetchRequestIdRef.current) {
        toast({ title: "Error fetching questions", description: error.message, variant: "destructive" });
      }
    } finally {
      if (requestId === fetchRequestIdRef.current) {
        setTableLoading(false);
        setInitialLoading(false);
      }
    }
  };

  const fetchAuditSummary = async () => {
    try {
      const { data: qData } = await supabase
        .from("exam_questions")
        .select("id, content_text, part, type, pyq_tag, created_at, topics");
      if (!qData) return;

      let allOpts: { question_id: string; is_correct: boolean }[] = [];
      let optsFrom = 0;
      const optsStep = 1000;
      let optsHasMore = true;

      while (optsHasMore) {
        const { data: opts } = await supabase
          .from("exam_options")
          .select("question_id, is_correct")
          .range(optsFrom, optsFrom + optsStep - 1);

        if (opts && opts.length > 0) {
          allOpts.push(...opts);
          if (opts.length < optsStep) optsHasMore = false;
          else optsFrom += optsStep;
        } else {
          optsHasMore = false;
        }
      }

      const optionsCountMap = new Map<string, { total: number; hasCorrect: boolean }>();
      allOpts.forEach(o => {
        if (!optionsCountMap.has(o.question_id)) {
          optionsCountMap.set(o.question_id, { total: 0, hasCorrect: false });
        }
        const info = optionsCountMap.get(o.question_id)!;
        info.total += 1;
        if (o.is_correct) info.hasCorrect = true;
      });

      const fullAuditQuestions: Question[] = qData.map(q => {
        const optInfo = optionsCountMap.get(q.id);
        const mockOpts = optInfo
          ? Array.from({ length: optInfo.total }).map((_, i) => ({
              id: `${q.id}_${i}`,
              is_correct: i === 0 ? optInfo.hasCorrect : false
            }))
          : [];
        return {
          ...q,
          exam_options: mockOpts
        } as unknown as Question;
      });

      setAllAuditQuestions(fullAuditQuestions);
    } catch (err) {
      console.error("Error building audit summary:", err);
    }
  };

  const fetchOptionsForEdit = async (questionId: string) => {
    const { data } = await supabase.from("exam_options").select("*").eq("question_id", questionId);
    if (data) {
      setOptions(data.map(opt => ({
        id: opt.id,
        content_text: opt.content_text || '',
        media_url: opt.media_url,
        is_correct: opt.is_correct
      })));
    }
  };

  const handleQuestionPdfChange = async (file: File | null) => {
    setQuestionPdfFile(file);
    if (!file) {
      setTotalPages(null);
      return;
    }
    try {
      const arrayBuffer = await file.arrayBuffer();
      const pdfjsLib = await import("pdfjs-dist");
      pdfjsLib.GlobalWorkerOptions.workerSrc = `//cdnjs.cloudflare.com/ajax/libs/pdf.js/${pdfjsLib.version}/pdf.worker.min.js`;
      const loadingTask = pdfjsLib.getDocument({ data: arrayBuffer });
      const pdfDoc = await loadingTask.promise;
      setTotalPages(pdfDoc.numPages);
      setStartPage(1);
      setEndPage(pdfDoc.numPages);
    } catch (err) {
      console.error("Failed to parse PDF pages:", err);
    }
  };

  const handleQuestionFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      const file = e.target.files[0];
      setQuestionMediaFile(file);
      setQuestionMediaPreview(URL.createObjectURL(file));
    }
  };

  const uploadFileToSupabase = async (file: File, pyqPrefix?: string, customFileName?: string) => {
    const fileExt = file.name.split('.').pop();
    const cleanPrefix = pyqPrefix ? pyqPrefix.replace(/[^a-zA-Z0-9]/g, "").toUpperCase() : "";
    const prefixSegment = cleanPrefix ? `${cleanPrefix}_` : "";
    const fileName = customFileName || `${prefixSegment}${Math.random().toString(36).substring(2, 15)}_${Date.now()}.${fileExt}`;
    const { data, error } = await supabase.storage.from('question-media').upload(fileName, file);
    if (error) throw error;
    const { data: { publicUrl } } = supabase.storage.from('question-media').getPublicUrl(fileName);
    return publicUrl;
  };

  const addOption = () => {
    setOptions([...options, { content_text: '', is_correct: newQuestion.type === 'NAT' ? true : false }]);
  };

  const updateOption = (index: number, field: keyof OptionInput, value: any) => {
    const newOptions = [...options];
    newOptions[index] = { ...newOptions[index], [field]: value };
    setOptions(newOptions);
  };

  const updateOptionFile = (index: number, file: File | null) => {
    const newOptions = [...options];
    newOptions[index].file = file;
    setOptions(newOptions);
  };

  const removeOption = (index: number) => {
    setOptions(options.filter((_, i) => i !== index));
  };

  const triggerPreview = () => {
    if (!newQuestion.content_text.trim()) {
      toast({ title: "Validation Error", description: "Question content is required.", variant: "destructive" });
      return;
    }
    if ((newQuestion.type === 'MCQ' || newQuestion.type === 'MSQ') && options.length < 2) {
      toast({ title: "Validation Error", description: "MCQ/MSQ requires at least 2 options.", variant: "destructive" });
      return;
    }
    if (newQuestion.type === 'MCQ' && options.filter(o => o.is_correct).length !== 1) {
      toast({ title: "Validation Error", description: "MCQ requires exactly 1 correct option.", variant: "destructive" });
      return;
    }
    if (newQuestion.type === 'NAT' && options.length < 1) {
      toast({ title: "Validation Error", description: "NAT requires at least 1 acceptable answer.", variant: "destructive" });
      return;
    }
    setPreviewOpen(true);
  };

  const confirmAndSave = async () => {
    setSavingNew(true);
    try {
      let finalQuestionMediaUrl = newQuestion.media_url;

      if (questionMediaFile) {
        finalQuestionMediaUrl = await uploadFileToSupabase(questionMediaFile, newQuestion.pyq_tag);
      }

      const mergedTopics = mergeUniqueTags(
        newQuestion.topic ? [newQuestion.topic] : [],
        newQuestionTopics,
        newQuestion.focus_area || []
      );

      const cleanContextCard = (newQuestion.context_card || '').trim();
      const questionToSave: Record<string, any> = { 
        ...newQuestion,
        external_id: (newQuestion.external_id || '').trim() || null,
        level: (newQuestion.level || '').trim() || null,
        stream: (newQuestion.stream || '').trim() || null,
        question_category: (newQuestion.question_category || 'ORIGINAL').trim() || 'ORIGINAL',
        topic: (newQuestion.topic || '').trim() || null,
        focus_area: mergedTopics,
        show_deliverable: (newQuestion.show_deliverable || '').trim() || null,
        what_it_tests: (newQuestion.what_it_tests || '').trim() || null,
        best_approach: (newQuestion.best_approach || '').trim() || null,
        evaluation_criteria: (newQuestion.evaluation_criteria || []).filter(Boolean),
        context_card: cleanContextCard && cleanContextCard.toLowerCase() !== 'none' ? cleanContextCard : null,
        pyq_relevance: (newQuestion.pyq_relevance || '').trim() || null,
        pyq_years: (newQuestion.pyq_years || []).filter(Boolean),
        related_pyqs: (newQuestion.related_pyqs || '').trim() || null,
        related_pyq_ids: (newQuestion.related_pyq_ids || []).filter(Boolean),
        pyq_tag: (newQuestion.pyq_tag || '').trim() || null,
        topics: mergedTopics,
        media_url: finalQuestionMediaUrl
      };
      
      let finalQuestionId = editingId;

      if (editingId) {
        const { error } = await supabase.from("exam_questions").update(questionToSave).eq("id", editingId);
        if (error) throw error;
        
        await supabase.from("exam_options").delete().eq("question_id", editingId);
      } else {
        const { data, error } = await supabase.from("exam_questions").insert(questionToSave).select().single();
        if (error) throw error;
        finalQuestionId = data.id;
      }

      if ((newQuestion.type === 'MCQ' || newQuestion.type === 'MSQ' || newQuestion.type === 'NAT') && finalQuestionId) {
        for (const opt of options) {
          let optMediaUrl = opt.media_url;
          if (opt.file) {
            optMediaUrl = await uploadFileToSupabase(opt.file, newQuestion.pyq_tag);
          }
          await supabase.from("exam_options").insert({
            question_id: finalQuestionId,
            content_text: opt.content_text,
            media_url: optMediaUrl,
            is_correct: opt.is_correct
          });
        }
      }
      
      toast({ title: "Success", description: "Question saved successfully!" });
      cancelEdit();
      await fetchQuestions();
    } catch (error: any) {
      toast({ title: "Save failed", description: error.message, variant: "destructive" });
    } finally {
      setSavingNew(false);
      setPreviewOpen(false);
    }
  };

  const editQuestion = (q: Question) => {
    setEditingId(q.id === 'sample-123' ? null : q.id); // Sample edits become a new question
    const mergedTags = mergeUniqueTags(q.topics || [], q.focus_area || []);
    setNewQuestion({
      external_id: q.external_id || '',
      type: q.type,
      part: q.part,
      difficulty: q.difficulty,
      level: q.level || '',
      stream: q.stream || '',
      question_category: q.question_category || inferQuestionCategory({ pyqTag: q.pyq_tag, externalId: q.external_id || undefined, contextCard: q.context_card }),
      topic: q.topic || '',
      focus_area: q.focus_area || [],
      content_text: q.content_text,
      show_deliverable: q.show_deliverable || '',
      what_it_tests: q.what_it_tests || '',
      best_approach: q.best_approach || '',
      evaluation_criteria: q.evaluation_criteria || [],
      context_card: q.context_card || '',
      pyq_relevance: q.pyq_relevance || '',
      pyq_years: q.pyq_years || [],
      related_pyqs: q.related_pyqs || '',
      related_pyq_ids: q.related_pyq_ids || [],
      media_url: q.media_url,
      topics: mergedTags,
      pyq_tag: q.pyq_tag || '',
      // Preserve existing hidden fields so saving never nulls them out
      marks: q.marks,
      negative_marks: q.negative_marks,
      nat_answer_min: q.nat_answer_min,
      nat_answer_max: q.nat_answer_max,
      solution_text: q.solution_text,
      solution_media_url: q.solution_media_url,
      subjective_guidelines: q.subjective_guidelines,
    });
    if (q.best_approach || q.show_deliverable || q.what_it_tests || q.context_card || q.external_id) {
      setShowStudioMetadata(true);
    }
    setNewQuestionTopics(mergedTags);
    setCurrentTopicInput("");
    setQuestionMediaPreview(q.media_url || null);
    setQuestionMediaFile(null);
    if (q.id !== 'sample-123') {
      fetchOptionsForEdit(q.id);
    } else {
      setOptions([]); // Or you could mock options for the sample here if you wanted
    }
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const cancelEdit = () => {
    setEditingId(null);
    setNewQuestion(emptyQuestion);
    setNewQuestionTopics([]);
    setCurrentTopicInput("");
    setOptions([]);
    setQuestionMediaFile(null);
    setQuestionMediaPreview(null);
  };

  const deleteQuestion = async (id: string) => {
    if (!confirm("Are you sure you want to delete this question?")) return;
    if (id === 'sample-123') {
      setHideSample(true);
      toast({ title: "Sample removed" });
      return;
    }
    
    const { error } = await supabase.from("exam_questions").delete().eq("id", id);
    if (error) {
      toast({ title: "Deletion failed", description: error.message, variant: "destructive" });
    } else {
      setQuestions(questions.filter(q => q.id !== id));
      toast({ title: "Question deleted" });
    }
  };

  // Bulk Upload & Export Logic
  const downloadSampleCSV = () => {
    const sampleRows = [
      [
        '', 'NID2022-SAMPLE-Q01', 'A', 'MCQ', 'PYQ', 'B.Des', 'General / Aptitude', 'Medium', 'Perspective',
        'Perspective, Spatial Theory', 'Which perspective is shown in the given diagram?', '', 'perspective_q1.png',
        'Spatial projection recognition', 'Identify vanishing points on the horizon line first.', 'Accuracy',
        'None', 'High', 'NID 2022', '', '',
        'One-point', 'FALSE', '', 'Two-point', 'TRUE', '', 'Three-point', 'FALSE', '', 'Isometric', 'FALSE', ''
      ],
      [
        '', 'B01-Q01', 'B', 'SUBJECTIVE', 'DRILL', 'B.Des', 'Ceramic & Glass Design', 'Medium', 'Material vocabulary',
        'Terminology, Concept sketch, Ceramic and Glass, Annotation',
        'Define translucency and opacity. Explain how each could help a bedside lamp shade communicate a different mood.',
        'Two labelled shade sketches and a brief definition of each term.', '',
        'Precise definitions and the difference between them shown through one visual example.',
        'Define each term in one line. Draw the same example twice, changing only the concept. Annotate the difference.',
        'Accuracy of definitions, Clarity of visual example, Quality of annotation, Presentation and completeness',
        'None', 'Medium', 'NID 2021, NID 2022', 'NID 2021: Strategy terminology; NID 2022: Visual merchandising', 'NID2021-08-Q01, NID2022-01-Q02',
        '', '', '', '', '', '', '', '', '', '', '', ''
      ],
      [
        '', 'CA-B-Q75', 'B', 'SUBJECTIVE', 'CURRENT_AFFAIRS', 'B.Des', 'Information Design', 'Medium', 'Infographic on road deaths',
        'Information graphics, Diagram, Information design, Road safety',
        'India recorded more than five lakh road accidents in 2025. Design an infographic for a college notice board that turns the national figure into something personal.',
        'One complete infographic with a unit key and a single call to action.', '',
        'Honest, readable explanation through correct encoding, clear structure and keys.',
        'List what the reader must do. Choose the simplest structure. Encode quantities proportionally and add a key.',
        'Accuracy of information, Structure and reading path, Legibility of keys and labels, Responsible handling of road safety',
        'ROAD', 'Medium', 'NID 2021, NID 2022, NID 2023', 'NID 2023: Historical timeline; NID 2021: Hierarchy and icon design', 'NID2023-07-Q03, NID2021-03-Q01',
        '', '', '', '', '', '', '', '', '', '', '', ''
      ]
    ];

    const csvString = Papa.unparse({
      fields: [...MASTER_CSV_HEADERS],
      data: sampleRows
    });
    const blob = new Blob([csvString], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.setAttribute("download", "designforge_master_questions_template.csv");
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  };

  const handleExportCsv = async () => {
    setExportingCsv(true);
    try {
      let query = supabase
        .from("exam_questions")
        .select("*, exam_options(id, question_id, is_correct, content_text, media_url)");

      if (filterPart !== "ALL") query = query.eq("part", filterPart);
      if (filterType !== "ALL") query = query.eq("type", filterType);
      if (filterPyq !== "ALL") query = query.eq("pyq_tag", filterPyq);
      if (filterDifficulty !== "ALL") query = query.eq("difficulty", filterDifficulty);
      if (filterCategory !== "ALL") query = query.eq("question_category", filterCategory);
      if (filterLevel !== "ALL") query = query.eq("level", filterLevel);
      if (filterStream !== "ALL") query = query.eq("stream", filterStream);
      if (filterCleanupOnly) query = query.or("stream.is.null,level.is.null");
      if (debouncedSearchQuery.trim()) query = query.ilike("content_text", `%${debouncedSearchQuery.trim()}%`);
      if (debouncedSearchTopic.trim()) query = query.contains("topics", [debouncedSearchTopic.trim()]);

      const { data, error } = await query
        .order("created_at", { ascending: false })
        .limit(500);

      if (error) throw error;
      if (!data || data.length === 0) {
        toast({ title: "Nothing to export", description: "No questions match the current filters." });
        return;
      }

      const rows = data.map((q: any) => {
        const opts = q.exam_options || [];
        const focusMerged = mergeUniqueTags(q.focus_area || [], q.topics || []);
        const pyqYearsStr = (q.pyq_years && q.pyq_years.length > 0)
          ? q.pyq_years.join(", ")
          : (q.pyq_tag || "");
        const inferredCat = q.question_category || inferQuestionCategory({
          pyqTag: q.pyq_tag,
          externalId: q.external_id,
          contextCard: q.context_card
        });

        const baseRow: Record<string, string> = {
          'DB UUID': q.id || '',
          'ID': q.external_id || '',
          'Part': q.part || 'A',
          'Type': q.type || 'MCQ',
          'Category': inferredCat,
          'Level': q.level || '',
          'Stream': q.stream || '',
          'Difficulty': q.difficulty || 'Medium',
          'Topic': q.topic || focusMerged[0] || '',
          'Focus Area': focusMerged.join(', '),
          'Question': q.content_text || '',
          'Show': q.show_deliverable || '',
          'Question Image': q.media_url || '',
          'What It Tests': q.what_it_tests || '',
          'Best Approach': q.best_approach || q.solution_text || '',
          'Evaluation Criteria': Array.isArray(q.evaluation_criteria) ? q.evaluation_criteria.join(', ') : '',
          'Context Card': q.context_card || 'None',
          'PYQ Relevance': q.pyq_relevance || '',
          'PYQ Years': pyqYearsStr,
          'Related PYQs': q.related_pyqs || '',
          'Related PYQ IDs': Array.isArray(q.related_pyq_ids) ? q.related_pyq_ids.join(', ') : '',
        };

        for (let i = 1; i <= 4; i++) {
          const opt = opts[i - 1];
          baseRow[`Option ${i}`] = opt?.content_text || '';
          baseRow[`Is Correct ${i}`] = opt ? (opt.is_correct ? 'TRUE' : 'FALSE') : '';
          baseRow[`Option Image ${i}`] = opt?.media_url || '';
        }
        return MASTER_CSV_HEADERS.map(h => baseRow[h] ?? '');
      });

      const csvString = Papa.unparse({ fields: [...MASTER_CSV_HEADERS], data: rows });
      const blob = new Blob([csvString], { type: "text/csv;charset=utf-8;" });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      const dateStr = new Date().toISOString().slice(0, 10);
      link.setAttribute("download", `designforge_questions_export_${dateStr}.csv`);
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);

      toast({ title: "Exported for Cleanup", description: `Exported ${data.length} questions with DB UUIDs preserved.` });
    } catch (err: any) {
      toast({ title: "Export Failed", description: err.message, variant: "destructive" });
    } finally {
      setExportingCsv(false);
    }
  };

  const parseCsvRowsUnified = (
    rawRows: any[],
    headers: string[],
    indexes: { byUuid: Set<string>; byExternalId: Map<string, string>; byText: Map<string, string> },
    lookupMap: Map<string, string> = new Map()
  ) => {
    const format = detectCsvFormat(headers);
    const headerSet = new Set(headers.map(h => h.toLowerCase().trim()));
    const getBaseName = (path: string) => (path ? path.replace(/\\/g, "/").split("/").pop() || "" : "");

    const checkImage = (val?: string) => {
      const clean = (val || "").trim();
      if (!clean) return { name: "", url: "", exists: true };
      if (/^https?:\/\//i.test(clean)) return { name: "", url: clean, exists: true };
      const baseName = getBaseName(clean).toLowerCase().trim();
      if (!baseName) return { name: "", url: "", exists: true };
      const originalName = lookupMap.get(baseName);
      return { name: originalName || baseName, url: "", exists: !!originalName };
    };

    return rawRows.map((row: any, index: number) => {
      const dbUuid = (getRowValIgnoreCase(row, ['DB UUID', 'UUID', 'db_uuid']) || '').trim();
      const externalId = (getRowValIgnoreCase(row, ['ID', 'External ID', 'Question ID']) || '').trim();
      const content = (getRowValIgnoreCase(row, ['Question', 'Content Text', 'ContentText', 'Text']) || '').trim();

      const opts: any[] = [];
      for (let i = 1; i <= 4; i++) {
        const optVal = getRowValIgnoreCase(row, [`Option ${i}`, `Option${i}`]);
        if (optVal !== undefined && optVal.trim() !== "") {
          const optImageVal = getRowValIgnoreCase(row, [`Option Image ${i}`, `OptionImage${i}`, `Option ${i} Image`]);
          const optImage = checkImage(optImageVal);
          const isCorrectVal = getRowValIgnoreCase(row, [`Is Correct ${i}`, `IsCorrect${i}`, `Correct ${i}`]);
          opts.push({
            content_text: optVal.trim(),
            is_correct: isCorrectVal?.toString().toUpperCase() === 'TRUE',
            media_filename: optImage.name,
            media_url: optImage.url || undefined,
            media_exists: optImage.exists
          });
        }
      }

      const rawPartStr = (getRowValIgnoreCase(row, ['Part', 'Section']) || '').trim().toUpperCase();
      const rawTypeStr = (getRowValIgnoreCase(row, ['Type', 'Question Type', 'QuestionType']) || '').trim().toUpperCase();

      // Infer Part & Type safely: 16-col studio CSVs without Part/Type/Options default to Part B SUBJECTIVE
      let resolvedPart: 'A' | 'B' = rawPartStr === 'B' ? 'B' : (rawPartStr === 'A' ? 'A' : (opts.length > 0 || rawTypeStr === 'NAT' ? 'A' : 'B'));
      let resolvedType: 'MCQ' | 'MSQ' | 'NAT' | 'SUBJECTIVE' = 'SUBJECTIVE';

      const isSubjective =
        rawTypeStr === 'SUBJECTIVE' ||
        rawTypeStr === 'DESCRIPTIVE' ||
        rawTypeStr === 'SKETCH' ||
        rawTypeStr === 'DRAWING' ||
        resolvedPart === 'B' ||
        opts.length === 0;

      if (isSubjective) {
        const natAns = getRowValIgnoreCase(row, ['Answer', 'Correct Answer', 'NAT Answer', 'Option 1']);
        if (rawTypeStr === 'NAT' && natAns) {
          resolvedType = 'NAT';
          resolvedPart = 'A';
          if (opts.length === 0) {
            opts.push({ content_text: natAns.trim(), is_correct: true, media_filename: '', media_exists: true });
          }
        } else {
          resolvedType = 'SUBJECTIVE';
          resolvedPart = 'B';
        }
      } else {
        const correctCount = opts.filter((o: any) => o.is_correct).length;
        if (rawTypeStr === 'MSQ' || correctCount > 1) {
          resolvedType = 'MSQ';
          resolvedPart = 'A';
        } else if (rawTypeStr === 'NAT') {
          resolvedType = 'NAT';
          resolvedPart = 'A';
        } else {
          resolvedType = 'MCQ';
          resolvedPart = 'A';
        }
      }

      const diffValRaw = (getRowValIgnoreCase(row, ['Difficulty']) || '').trim();
      const rawDiff = diffValRaw.toLowerCase();
      let finalDiff: 'Low' | 'Medium' | 'High' = 'Medium';
      if (rawDiff === 'easy' || rawDiff === 'low') finalDiff = 'Low';
      else if (rawDiff === 'hard' || rawDiff === 'high') finalDiff = 'High';

      const levelVal = (getRowValIgnoreCase(row, ['Level']) || '').trim();
      const streamVal = (getRowValIgnoreCase(row, ['Stream']) || '').trim();
      const topicVal = (getRowValIgnoreCase(row, ['Topic']) || '').trim();
      const focusAreaTags = splitCommaTags(getRowValIgnoreCase(row, ['Focus Area', 'FocusArea']));
      // Note: In the 16-col studio CSV, "PYQ Tags" contains topic/skill tags (NOT exam years)
      const studioTopicTags = splitCommaTags(getRowValIgnoreCase(row, ['PYQ Tags', 'Topics (comma separated)', 'Topics']));
      const mergedFocusArea = mergeUniqueTags(topicVal ? [topicVal] : [], focusAreaTags, studioTopicTags);

      const showVal = (getRowValIgnoreCase(row, ['Show', 'Deliverable']) || '').trim();
      const whatItTestsVal = (getRowValIgnoreCase(row, ['What It Tests', 'WhatItTests']) || '').trim();
      const bestApproachVal = (getRowValIgnoreCase(row, ['Best Approach', 'BestApproach', 'Solution']) || '').trim();
      const evalCriteriaTags = splitCommaTags(getRowValIgnoreCase(row, ['Evaluation Criteria', 'EvaluationCriteria']));
      const rawContextCard = (getRowValIgnoreCase(row, ['Context Card', 'ContextCard']) || '').trim();
      const contextCardVal = rawContextCard && rawContextCard.toLowerCase() !== 'none' ? rawContextCard : '';
      const pyqRelevanceVal = (getRowValIgnoreCase(row, ['PYQ Relevance', 'PYQRelevance']) || '').trim();
      const pyqYearsTags = splitCommaTags(getRowValIgnoreCase(row, ['PYQ Years', 'PYQYears']));
      const legacyPyqTag = (getRowValIgnoreCase(row, ['PYQ Tag', 'PYQTag', 'Tag']) || '').trim();
      const relatedPyqsVal = (getRowValIgnoreCase(row, ['Related PYQs', 'RelatedPYQs']) || '').trim();
      const relatedPyqIdsTags = splitCommaTags(getRowValIgnoreCase(row, ['Related PYQ IDs', 'RelatedPYQIDs']));

      const explicitCat = getRowValIgnoreCase(row, ['Category', 'Question Category']);
      const resolvedCategory = inferQuestionCategory({
        explicitCategory: explicitCat,
        externalId,
        contextCard: contextCardVal,
        pyqTag: legacyPyqTag,
        pyqYears: pyqYearsTags,
        hasLevelOrStream: Boolean(levelVal || streamVal)
      });

      // Keep legacy pyq_tag clean so non-PYQ drills / Current Affairs never pollute strict "Only PYQs" mock generators
      const resolvedPyqTag =
        legacyPyqTag ||
        (resolvedCategory === 'PYQ' && pyqYearsTags.length > 0 ? pyqYearsTags[0] : '') ||
        (resolvedCategory === 'CURRENT_AFFAIRS' ? 'Current Affairs' : '');

      const qImageVal = getRowValIgnoreCase(row, ['Question Image', 'QuestionImage', 'media_filename', 'Image', 'Media']);
      const qImage = checkImage(qImageVal);

      // 3-tier match: DB UUID -> External ID -> Normalized Content Text
      let matchedId: string | null = null;
      let matchType: 'uuid' | 'external_id' | 'text' | null = null;
      if (dbUuid && indexes.byUuid.has(dbUuid)) {
        matchedId = dbUuid;
        matchType = 'uuid';
      } else if (externalId && indexes.byExternalId.has(externalId.toLowerCase())) {
        matchedId = indexes.byExternalId.get(externalId.toLowerCase())!;
        matchType = 'external_id';
      } else if (content) {
        const byTxt = indexes.byText.get(normalizeText(content));
        if (byTxt) {
          matchedId = byTxt;
          matchType = 'text';
        }
      }

      const isDuplicate = !!matchedId;
      // UUID & External ID matches default to 'overwrite' (in-place patch), text matches default to 'skip' for safety
      const defaultAction = matchType === 'uuid' || matchType === 'external_id' ? 'overwrite' : (isDuplicate ? 'skip' : 'create');

      return {
        _tempId: `bulk-${index}`,
        _csvFormat: format,
        _matchType: matchType,
        _hasExplicitPart: rawPartStr !== '',
        _hasExplicitType: rawTypeStr !== '',
        _hasExplicitDifficulty: diffValRaw !== '',
        _hasExplicitOptions: opts.length > 0 && headerSet.has('option 1'),
        _hasExplicitPyqTag: legacyPyqTag !== '' || (resolvedCategory === 'PYQ' && pyqYearsTags.length > 0),
        external_id: externalId,
        part: resolvedPart,
        type: resolvedType,
        question_category: resolvedCategory,
        level: levelVal,
        stream: streamVal,
        difficulty: finalDiff,
        topic: topicVal,
        focus_area: mergedFocusArea,
        content_text: content,
        show_deliverable: showVal,
        what_it_tests: whatItTestsVal,
        best_approach: bestApproachVal,
        evaluation_criteria: evalCriteriaTags,
        context_card: contextCardVal,
        pyq_relevance: pyqRelevanceVal,
        pyq_years: pyqYearsTags.length > 0 ? pyqYearsTags : (legacyPyqTag ? [legacyPyqTag] : []),
        related_pyqs: relatedPyqsVal,
        related_pyq_ids: relatedPyqIdsTags,
        topics: mergedFocusArea,
        pyq_tag: resolvedPyqTag,
        options: resolvedType === 'SUBJECTIVE' ? [] : opts,
        media_filename: qImage.name,
        media_url: qImage.url || undefined,
        media_exists: qImage.exists,
        is_duplicate: isDuplicate,
        existing_id: matchedId,
        duplicate_action: defaultAction,
        status: matchType === 'uuid' || matchType === 'external_id' ? 'approved' : 'pending'
      };
    }).filter(q => q.content_text.trim() !== "");
  };

  const handleCSVUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setBulkImagesMap(new Map());

    let indexes = { byUuid: new Set<string>(), byExternalId: new Map<string, string>(), byText: new Map<string, string>() };
    try {
      indexes = await fetchExistingQuestionIndexes();
    } catch (err: any) {
      toast({ title: "Failed to check duplicates", description: err.message, variant: "destructive" });
    }

    Papa.parse(file, {
      header: true,
      skipEmptyLines: true,
      complete: (results) => {
        const headers = results.meta?.fields || [];
        const parsed = parseCsvRowsUnified(results.data, headers, indexes);
        setBulkQuestions(parsed);
        setBulkPreviewOpen(true);
        if (fileInputRef.current) fileInputRef.current.value = '';
      }
    });
  };

  const handleFolderUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;

    const fileArray = Array.from(files);
    const csvFile = fileArray.find(f => f.name.toLowerCase().endsWith(".csv"));
    if (!csvFile) {
      toast({ 
        title: "CSV File Not Found", 
        description: "Please make sure your folder contains a single .csv file with the question data.", 
        variant: "destructive" 
      });
      if (folderInputRef.current) folderInputRef.current.value = '';
      return;
    }

    const allowedExtensions = ["png", "jpg", "jpeg", "webp", "gif"];
    const imageMap = new Map<string, File>();
    const lookupMap = new Map<string, string>();

    fileArray.forEach(f => {
      const ext = f.name.split('.').pop()?.toLowerCase() || "";
      if (allowedExtensions.includes(ext)) {
        imageMap.set(f.name, f);
        lookupMap.set(f.name.toLowerCase().trim(), f.name);
      }
    });

    setBulkImagesMap(imageMap);

    const previewUrlsMap = new Map<string, string>();
    imageMap.forEach((file, filename) => {
      previewUrlsMap.set(filename, URL.createObjectURL(file));
    });
    setBulkImagesPreviewMap(previewUrlsMap);

    let indexes = { byUuid: new Set<string>(), byExternalId: new Map<string, string>(), byText: new Map<string, string>() };
    try {
      indexes = await fetchExistingQuestionIndexes();
    } catch (err: any) {
      toast({ title: "Failed to check duplicates", description: err.message, variant: "destructive" });
    }

    Papa.parse(csvFile, {
      header: true,
      skipEmptyLines: true,
      complete: (results) => {
        const headers = results.meta?.fields || [];
        const parsed = parseCsvRowsUnified(results.data, headers, indexes, lookupMap);
        setBulkQuestions(parsed);
        setBulkPreviewOpen(true);
        if (folderInputRef.current) folderInputRef.current.value = '';
      }
    });
  };

  const toggleBulkStatus = (id: string, newStatus: 'approved' | 'rejected') => {
    setBulkQuestions(bulkQuestions.map(q => q._tempId === id ? { ...q, status: newStatus } : q));
  };

  const toggleBulkSelection = (id: string) => {
    setBulkSelectedIds(prev => prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]);
  };

  const handleBulkAction = (action: 'approved' | 'rejected') => {
    setBulkQuestions(bq => bq.map(q => bulkSelectedIds.includes(q._tempId) ? { ...q, status: action } : q));
    setBulkSelectedIds([]); // clear selection after action
  };

  const updateDuplicateAction = (id: string, action: 'skip' | 'overwrite' | 'create') => {
    setBulkQuestions(bulkQuestions.map(q => q._tempId === id ? { ...q, duplicate_action: action } : q));
  };

  const setAllDuplicateActions = (action: 'skip' | 'overwrite' | 'create') => {
    setBulkQuestions(bulkQuestions.map(q => q.is_duplicate ? { ...q, duplicate_action: action } : q));
    toast({ 
      title: `Bulk Resolution Updated`, 
      description: `All duplicate questions have been set to "${action === 'skip' ? 'Skip Import' : action === 'overwrite' ? 'Overwrite & Replace' : 'Create New Copy'}"` 
    });
  };

  const filteredBulkQuestions = bulkQuestions.filter(q => bulkFilterType === "ALL" || q.type === bulkFilterType);

  const saveApprovedBulkQuestions = async () => {
    setIsUploadingBulk(true);
    // Filter questions that are approved AND NOT marked as duplicate-skip
    const approved = bulkQuestions.filter(q => q.status === 'approved' && q.duplicate_action !== 'skip');
    if (approved.length === 0) {
      toast({ title: "Nothing to save", description: "No approved questions to save (or duplicates were skipped)." });
      setIsUploadingBulk(false);
      return;
    }

    // Block saving if any approved question contains referenced but missing images
    const hasMissingImages = approved.some(q => 
      Boolean(q.media_filename && !q.media_exists) || 
      q.options.some((opt: any) => Boolean(opt.media_filename && !opt.media_exists))
    );

    if (hasMissingImages) {
      toast({ 
        title: "Validation Error", 
        description: "Some approved questions reference missing images. Please reject them or upload the correct files before saving.", 
        variant: "destructive" 
      });
      setIsUploadingBulk(false);
      return;
    }
    
    try {
      // 1. Gather all unique files that need to be uploaded
      const filesToUpload = new Set<string>();
      approved.forEach(q => {
        if (q.media_filename && bulkImagesMap.has(q.media_filename)) {
          filesToUpload.add(q.media_filename);
        }
        q.options.forEach((opt: any) => {
          if (opt.media_filename && bulkImagesMap.has(opt.media_filename)) {
            filesToUpload.add(opt.media_filename);
          }
        });
      });

      // 2. Upload all files in parallel
      const uploadedUrls = new Map<string, string>();
      if (filesToUpload.size > 0) {
        const customFileNamesMap = new Map<string, string>();
        const prefixCounters = new Map<string, number>();

        Array.from(filesToUpload).forEach((filename) => {
          const fileExt = filename.split('.').pop() || "png";

          // Find PYQ tag for this file from the approved questions referencing it
          const refQ = approved.find(q => 
            q.media_filename === filename || 
            q.options.some((opt: any) => opt.media_filename === filename)
          );
          
          const pyqTag = refQ?.pyq_tag || "IMG";
          const cleanPrefix = pyqTag.replace(/[^a-zA-Z0-9]/g, "").toUpperCase() || "IMG";
          
          const currentCount = (prefixCounters.get(cleanPrefix) || 0) + 1;
          prefixCounters.set(cleanPrefix, currentCount);

          // Format: CEED2020_img_1_abcd.png
          const uniqueSuffix = Math.random().toString(36).substring(2, 6);
          const customName = `${cleanPrefix}_img_${currentCount}_${uniqueSuffix}.${fileExt}`;
          customFileNamesMap.set(filename, customName);
        });

        const uploadPromises = Array.from(filesToUpload).map(async (filename) => {
          const file = bulkImagesMap.get(filename)!;
          const customName = customFileNamesMap.get(filename);
          const publicUrl = await uploadFileToSupabase(file, undefined, customName);
          return { filename, publicUrl };
        });
        const uploadResults = await Promise.all(uploadPromises);
        uploadResults.forEach(r => uploadedUrls.set(r.filename, r.publicUrl));
      }

      // 3. Separate questions into inserts and overwrites (upserts)
      const approvedWithIds = approved.map(q => {
        const dbId = q.duplicate_action === 'overwrite' ? q.existing_id : crypto.randomUUID();
        return {
          ...q,
          db_id: dbId
        };
      });

      // Deduplicate the list by db_id to prevent "ON CONFLICT DO UPDATE command cannot affect row a second time"
      const uniqueApprovedMap = new Map<string, any>();
      approvedWithIds.forEach(q => {
        if (q.db_id) {
          // In case of duplicates in the batch, the later one in the list wins
          uniqueApprovedMap.set(q.db_id, q);
        }
      });
      const uniqueApproved = Array.from(uniqueApprovedMap.values());

      const newItems = uniqueApproved.filter(q => q.duplicate_action !== 'overwrite');
      const patchItems = uniqueApproved.filter(q => q.duplicate_action === 'overwrite');

      // 4. Only delete old options for overridden questions that explicitly supplied new options in CSV
      const idsToReplaceOptions = patchItems
        .filter(q => q._hasExplicitOptions && q.options && q.options.length > 0)
        .map(q => q.db_id);

      if (idsToReplaceOptions.length > 0) {
        const { error: optDelErr } = await supabase.from('exam_options').delete().in('question_id', idsToReplaceOptions);
        if (optDelErr) throw optDelErr;
      }

      // 5A. Insert brand-new questions
      if (newItems.length > 0) {
        const questionsToInsert = newItems.map(q => ({
          id: q.db_id,
          external_id: q.external_id || null,
          part: q.part,
          type: q.type,
          question_category: q.question_category || 'ORIGINAL',
          level: q.level || null,
          stream: q.stream || null,
          difficulty: q.difficulty,
          topic: q.topic || null,
          focus_area: q.focus_area && q.focus_area.length > 0 ? q.focus_area : null,
          content_text: q.content_text,
          show_deliverable: q.show_deliverable || null,
          what_it_tests: q.what_it_tests || null,
          best_approach: q.best_approach || null,
          evaluation_criteria: q.evaluation_criteria && q.evaluation_criteria.length > 0 ? q.evaluation_criteria : null,
          context_card: q.context_card || null,
          pyq_relevance: q.pyq_relevance || null,
          pyq_years: q.pyq_years && q.pyq_years.length > 0 ? q.pyq_years : null,
          related_pyqs: q.related_pyqs || null,
          related_pyq_ids: q.related_pyq_ids && q.related_pyq_ids.length > 0 ? q.related_pyq_ids : null,
          topics: q.topics || [],
          pyq_tag: q.pyq_tag || null,
          media_url: q.media_filename ? (uploadedUrls.get(q.media_filename) || null) : (q.media_url || null)
        }));

        const { error: qErr } = await supabase.from('exam_questions').insert(questionsToInsert);
        if (qErr) throw qErr;
      }

      // 5B. Sparse-delta patch updates for existing questions (ZERO nullification of blank cells)
      if (patchItems.length > 0) {
        for (let i = 0; i < patchItems.length; i += 20) {
          const chunk = patchItems.slice(i, i + 20);
          await Promise.all(chunk.map(async (q) => {
            const patchPayload: Record<string, any> = {};
            if (q.content_text) patchPayload.content_text = q.content_text;
            if (q.external_id) patchPayload.external_id = q.external_id;
            if (q._hasExplicitPart) patchPayload.part = q.part;
            if (q._hasExplicitType) patchPayload.type = q.type;
            if (q._hasExplicitDifficulty) patchPayload.difficulty = q.difficulty;
            if (q.question_category) patchPayload.question_category = q.question_category;
            if (q.level) patchPayload.level = q.level;
            if (q.stream) patchPayload.stream = q.stream;
            if (q.topic) patchPayload.topic = q.topic;
            if (q.focus_area && q.focus_area.length > 0) patchPayload.focus_area = q.focus_area;
            if (q.topics && q.topics.length > 0) patchPayload.topics = q.topics;
            if (q.show_deliverable) patchPayload.show_deliverable = q.show_deliverable;
            if (q.what_it_tests) patchPayload.what_it_tests = q.what_it_tests;
            if (q.best_approach) patchPayload.best_approach = q.best_approach;
            if (q.evaluation_criteria && q.evaluation_criteria.length > 0) patchPayload.evaluation_criteria = q.evaluation_criteria;
            if (q.context_card) patchPayload.context_card = q.context_card;
            if (q.pyq_relevance) patchPayload.pyq_relevance = q.pyq_relevance;
            if (q.pyq_years && q.pyq_years.length > 0) patchPayload.pyq_years = q.pyq_years;
            if (q.related_pyqs) patchPayload.related_pyqs = q.related_pyqs;
            if (q.related_pyq_ids && q.related_pyq_ids.length > 0) patchPayload.related_pyq_ids = q.related_pyq_ids;
            if (q._hasExplicitPyqTag && q.pyq_tag) patchPayload.pyq_tag = q.pyq_tag;

            const resolvedMedia = q.media_filename ? uploadedUrls.get(q.media_filename) : q.media_url;
            if (resolvedMedia) patchPayload.media_url = resolvedMedia;

            if (Object.keys(patchPayload).length > 0) {
              const { error: upErr } = await supabase.from('exam_questions').update(patchPayload).eq('id', q.db_id);
              if (upErr) throw upErr;
            }
          }));
        }
      }

      // 6. Flatten new options with matched question_id and prepare for insert
      const optionsToInsert: any[] = [];
      uniqueApproved.forEach(q => {
        const shouldInsertOpts = q.duplicate_action !== 'overwrite' || (q._hasExplicitOptions && q.options && q.options.length > 0);
        if (shouldInsertOpts && (q.type === 'MCQ' || q.type === 'MSQ' || q.type === 'NAT') && q.options && q.options.length > 0) {
          q.options.forEach((opt: any) => {
            optionsToInsert.push({
              question_id: q.db_id,
              content_text: opt.content_text,
              is_correct: opt.is_correct,
              media_url: opt.media_filename ? (uploadedUrls.get(opt.media_filename) || null) : (opt.media_url || null)
            });
          });
        }
      });

      // 7. Bulk insert options (1 DB call)
      if (optionsToInsert.length > 0) {
        const { error: optErr } = await supabase.from('exam_options').insert(optionsToInsert);
        if (optErr) throw optErr;
      }

      toast({ title: "Bulk Upload Successful", description: `${approved.length} questions saved.` });
      clearBulkState();
      fetchQuestions();
    } catch (err: any) {
      toast({ title: "Bulk Upload Failed", description: err.message, variant: "destructive" });
    } finally {
      setIsUploadingBulk(false);
    }
  };

  const auditTargetList = useMemo(() => {
    return allAuditQuestions.length > 0 ? allAuditQuestions : questions;
  }, [allAuditQuestions, questions]);

  const uniquePyqTags = useMemo(() => {
    const tags = new Set<string>(masterPyqTags);
    auditTargetList.forEach(q => {
      if (q.pyq_tag) tags.add(q.pyq_tag.trim());
    });
    return Array.from(tags).sort();
  }, [masterPyqTags, auditTargetList]);

  const isSubstantialTextForDuplicate = (text: string) => {
    const norm = normalizeText(text || '');
    if (!norm || norm.length < 35) return false;
    
    const genericPhrases = [
      "which of the following",
      "refer to the image",
      "refer to the figure",
      "select the correct",
      "match the following",
      "identify the correct",
      "choose the correct",
      "answer the following",
      "read the following",
      "based on the image",
      "based on the given"
    ];
    
    if (genericPhrases.some(p => norm === p || (norm.length < 45 && norm.startsWith(p)))) {
      return false;
    }
    return true;
  };

  const duplicateQuestionsMap = useMemo(() => {
    const map = new Map<string, Question[]>();
    auditTargetList.forEach(q => {
      const norm = normalizeText(q.content_text || '');
      if (isSubstantialTextForDuplicate(norm)) {
        const pyqKey = (q.pyq_tag || '').trim().toLowerCase();
        const key = `${pyqKey}:::${norm}`;
        if (!map.has(key)) map.set(key, []);
        map.get(key)!.push(q);
      }
    });
    return map;
  }, [auditTargetList]);

  const duplicateQuestionsCount = useMemo(() => {
    let count = 0;
    duplicateQuestionsMap.forEach(list => {
      if (list.length > 1) {
        count += list.length - 1;
      }
    });
    return count;
  }, [duplicateQuestionsMap]);

  const isQuestionInvalid = (q: Question) => {
    if (q.part === 'B' || q.type === 'SUBJECTIVE') return false;
    const opts = q.exam_options || [];
    if (opts.length === 0) return true;
    if (q.type === 'MCQ' || q.type === 'MSQ' || q.type === 'NAT') {
      const hasCorrect = opts.some(opt => opt.is_correct);
      if (!hasCorrect) return true;
    }
    return false;
  };

  const copyOptionsFromDuplicate = async (duplicateQ: Question) => {
    try {
      setIsLoadingFixOptions(true);
      const { data } = await supabase.from("exam_options").select("*").eq("question_id", duplicateQ.id);
      if (data && data.length > 0) {
        setFixOptions(data.map(opt => ({
          id: opt.id,
          content_text: opt.content_text || '',
          media_url: opt.media_url,
          is_correct: opt.is_correct
        })));
        toast({ title: "Options Copied! 📋", description: "Options copied from duplicate question. Click 'Save & Resolve' to apply." });
      } else {
        toast({ title: "No options found", description: "The duplicate question does not have saved options.", variant: "destructive" });
      }
    } catch (err: any) {
      toast({ title: "Error copying options", description: err.message, variant: "destructive" });
    } finally {
      setIsLoadingFixOptions(false);
    }
  };

  const deleteDuplicateQuestionFromBank = async (dupId: string) => {
    if (!confirm("Are you sure you want to delete this duplicate question from the repository?")) return;
    try {
      const { error } = await supabase.from("exam_questions").delete().eq("id", dupId);
      if (error) throw error;
      setQuestions(prev => prev.filter(q => q.id !== dupId));
      toast({ title: "Duplicate Deleted", description: "The duplicate question was removed from the question bank." });
    } catch (err: any) {
      toast({ title: "Error deleting duplicate", description: err.message, variant: "destructive" });
    }
  };

  const bulkAutoMergeDuplicates = async () => {
    if (duplicateQuestionsCount === 0) return;
    if (!confirm(`Are you sure you want to auto-merge options for duplicate questions? This will copy options from complete questions to empty duplicate questions.`)) return;

    setIsBulkMergingDuplicates(true);
    try {
      let mergedCount = 0;
      const questionsToUpdate = [...questions];

      const duplicateGroups = Array.from(duplicateQuestionsMap.values());
      for (const list of duplicateGroups) {
        if (list.length < 2) continue;

        const sourceQuestion = list.find((q: Question) => q.exam_options && q.exam_options.length > 0 && q.exam_options.some((o: any) => o.is_correct));
        if (!sourceQuestion) continue;

        const { data: sourceOpts } = await supabase.from("exam_options").select("*").eq("question_id", sourceQuestion.id);
        if (!sourceOpts || sourceOpts.length === 0) continue;

        const targetQuestions = list.filter((q: Question) => q.id !== sourceQuestion.id && (!q.exam_options || q.exam_options.length === 0 || !q.exam_options.some((o: any) => o.is_correct)));

        for (const target of targetQuestions) {
          await supabase.from("exam_options").delete().eq("question_id", target.id);

          const optionsToInsert = sourceOpts.map(o => ({
            question_id: target.id,
            content_text: o.content_text || '',
            media_url: o.media_url || null,
            is_correct: o.is_correct
          }));

          const { data: newInserted, error: insErr } = await supabase.from("exam_options").insert(optionsToInsert).select();
          if (insErr) {
            console.error(`Failed to copy options for target question ${target.id}:`, insErr);
            continue;
          }

          const targetIdx = questionsToUpdate.findIndex(q => q.id === target.id);
          if (targetIdx !== -1) {
            questionsToUpdate[targetIdx] = {
              ...questionsToUpdate[targetIdx],
              exam_options: (newInserted || []).map(o => ({ id: o.id, is_correct: o.is_correct, content_text: o.content_text, media_url: o.media_url }))
            };
          }
          mergedCount++;
        }
      }

      setQuestions(questionsToUpdate);
      if (mergedCount > 0) {
        toast({ title: "Auto-Merge Complete! 🎉", description: `Successfully copied correct options into ${mergedCount} duplicate question(s).` });
      } else {
        toast({ title: "No Mergeable Duplicates", description: "No incomplete duplicate questions found that could be populated from a complete question." });
      }
    } catch (err: any) {
      toast({ title: "Bulk Merge Failed", description: err.message, variant: "destructive" });
    } finally {
      setIsBulkMergingDuplicates(false);
    }
  };

  const bulkPurgeDuplicates = async () => {
    if (duplicateQuestionsCount === 0) return;
    if (!confirm(`Are you sure you want to delete all ${duplicateQuestionsCount} redundant duplicate questions? For each identical question group, 1 complete question will be kept and redundant copies will be deleted.`)) return;

    setIsPurgingDuplicates(true);
    try {
      const redundantIds: string[] = [];
      const duplicateGroups = Array.from(duplicateQuestionsMap.values());

      for (const list of duplicateGroups) {
        if (list.length < 2) continue;

        const sorted = [...list].sort((a, b) => {
          const aHasCorrect = a.exam_options?.some((o: any) => o.is_correct) ? 1 : 0;
          const bHasCorrect = b.exam_options?.some((o: any) => o.is_correct) ? 1 : 0;
          if (bHasCorrect !== aHasCorrect) return bHasCorrect - aHasCorrect;

          const aOptLen = a.exam_options?.length || 0;
          const bOptLen = b.exam_options?.length || 0;
          if (bOptLen !== aOptLen) return bOptLen - aOptLen;

          return a.id.localeCompare(b.id);
        });

        const toDelete = sorted.slice(1);
        toDelete.forEach((q: Question) => redundantIds.push(q.id));
      }

      if (redundantIds.length === 0) {
        toast({ title: "No Duplicates Found", description: "No redundant duplicate questions to purge." });
        return;
      }

      const chunkSize = 200;
      for (let i = 0; i < redundantIds.length; i += chunkSize) {
        const chunk = redundantIds.slice(i, i + chunkSize);
        const { error } = await supabase.from("exam_questions").delete().in("id", chunk);
        if (error) throw error;
      }

      setQuestions(prev => prev.filter(q => !redundantIds.includes(q.id)));
      toast({ title: "Duplicates Purged! 🧹", description: `Deleted ${redundantIds.length} redundant duplicate question(s) from your repository.` });
    } catch (err: any) {
      toast({ title: "Purge Failed", description: err.message, variant: "destructive" });
    } finally {
      setIsPurgingDuplicates(false);
    }
  };

  const flaggedQuestionsList = useMemo(() => {
    return auditTargetList.filter(isQuestionInvalid);
  }, [auditTargetList]);

  const loadQuestionOptionsForFix = async (q: Question) => {
    setIsLoadingFixOptions(true);
    try {
      const { data } = await supabase.from("exam_options").select("*").eq("question_id", q.id);
      if (data && data.length > 0) {
        setQuestions(prev => prev.map(item => {
          if (item.id === q.id) {
            return {
              ...item,
              exam_options: data.map(opt => ({ id: opt.id, is_correct: opt.is_correct, content_text: opt.content_text, media_url: opt.media_url }))
            };
          }
          return item;
        }));
        setFixOptions(data.map(opt => ({
          id: opt.id,
          content_text: opt.content_text || '',
          media_url: opt.media_url,
          is_correct: opt.is_correct
        })));
      } else {
        if (q.type === 'NAT') {
          setFixOptions([{ content_text: '', is_correct: true }]);
        } else if (q.type === 'SUBJECTIVE') {
          setFixOptions([]);
        } else {
          setFixOptions([
            { content_text: '', is_correct: false },
            { content_text: '', is_correct: false },
            { content_text: '', is_correct: false },
            { content_text: '', is_correct: false },
          ]);
        }
      }
    } catch (err) {
      console.error("Error loading options for fix:", err);
    } finally {
      setIsLoadingFixOptions(false);
    }
  };

  const selectQuestionForFix = (q: Question) => {
    setFixSelectedQuestionId(q.id);
    setFixQuestionData({
      type: q.type,
      part: q.part,
      difficulty: q.difficulty,
      content_text: q.content_text || '',
      media_url: q.media_url,
      topics: q.topics || [],
      pyq_tag: q.pyq_tag || ''
    });
    setFixTopics(q.topics || []);
    setFixCurrentTopicInput("");
    setFixMediaPreview(q.media_url || null);
    setFixMediaFile(null);
    loadQuestionOptionsForFix(q);
  };

  const duplicateQuestionsList = useMemo(() => {
    const dups: Question[] = [];
    const groups = Array.from(duplicateQuestionsMap.values());
    groups.forEach((list) => {
      if (list.length > 1) {
        dups.push(...list);
      }
    });
    return dups;
  }, [duplicateQuestionsMap]);

  const openFixModal = (initialTab: 'invalid' | 'duplicate' = 'invalid') => {
    setFixModalTab(initialTab);
    if (initialTab === 'duplicate') {
      const duplicateList: Question[] = [];
      const groups = Array.from(duplicateQuestionsMap.values());
      groups.forEach(list => {
        if (list.length > 1) duplicateList.push(...list);
      });
      if (duplicateList.length > 0) {
        selectQuestionForFix(duplicateList[0]);
      } else {
        setFixSelectedQuestionId(null);
      }
    } else {
      const invalidList = questions.filter(isQuestionInvalid);
      if (invalidList.length > 0) {
        selectQuestionForFix(invalidList[0]);
      } else {
        setFixSelectedQuestionId(null);
      }
    }
    setFixModalOpen(true);
  };

  const closeFixModal = () => {
    setFixModalOpen(false);
    setFixSelectedQuestionId(null);
    setFixOptions([]);
  };

  const addFixOption = () => {
    setFixOptions([...fixOptions, { content_text: '', is_correct: fixQuestionData.type === 'NAT' ? true : false }]);
  };

  const updateFixOption = (index: number, field: keyof OptionInput, value: any) => {
    const newOpts = [...fixOptions];
    newOpts[index] = { ...newOpts[index], [field]: value };
    setFixOptions(newOpts);
  };

  const updateFixOptionFile = (index: number, file: File | null) => {
    const newOpts = [...fixOptions];
    newOpts[index].file = file;
    setFixOptions(newOpts);
  };

  const removeFixOption = (index: number) => {
    setFixOptions(fixOptions.filter((_, i) => i !== index));
  };

  const saveFixAndResolve = async () => {
    if (!fixSelectedQuestionId) return;

    if (!fixQuestionData.content_text.trim()) {
      toast({ title: "Validation Error", description: "Question content is required.", variant: "destructive" });
      return;
    }
    if ((fixQuestionData.type === 'MCQ' || fixQuestionData.type === 'MSQ') && fixOptions.length < 2) {
      toast({ title: "Validation Error", description: "MCQ/MSQ requires at least 2 options.", variant: "destructive" });
      return;
    }
    if (fixQuestionData.type === 'MCQ' && fixOptions.filter(o => o.is_correct).length !== 1) {
      toast({ title: "Validation Error", description: "MCQ requires exactly 1 correct option.", variant: "destructive" });
      return;
    }
    if (fixQuestionData.type === 'MSQ' && !fixOptions.some(o => o.is_correct)) {
      toast({ title: "Validation Error", description: "MSQ requires at least 1 correct option.", variant: "destructive" });
      return;
    }
    if (fixQuestionData.type === 'NAT' && fixOptions.length < 1) {
      toast({ title: "Validation Error", description: "NAT requires at least 1 acceptable answer.", variant: "destructive" });
      return;
    }

    setIsSavingFix(true);
    try {
      let finalMediaUrl = fixQuestionData.media_url;
      if (fixMediaFile) {
        finalMediaUrl = await uploadFileToSupabase(fixMediaFile, fixQuestionData.pyq_tag);
      }

      const questionToSave = {
        type: fixQuestionData.type,
        part: fixQuestionData.part,
        difficulty: fixQuestionData.difficulty,
        content_text: fixQuestionData.content_text,
        media_url: finalMediaUrl,
        topics: fixTopics,
        pyq_tag: fixQuestionData.pyq_tag
      };

      const { error: qErr } = await supabase.from("exam_questions").update(questionToSave).eq("id", fixSelectedQuestionId);
      if (qErr) throw qErr;

      await supabase.from("exam_options").delete().eq("question_id", fixSelectedQuestionId);

      const newSavedOpts: any[] = [];
      if (fixQuestionData.type === 'MCQ' || fixQuestionData.type === 'MSQ' || fixQuestionData.type === 'NAT') {
        for (const opt of fixOptions) {
          let optMediaUrl = opt.media_url;
          if (opt.file) {
            optMediaUrl = await uploadFileToSupabase(opt.file, fixQuestionData.pyq_tag);
          }
          const { data: optData, error: optErr } = await supabase.from("exam_options").insert({
            question_id: fixSelectedQuestionId,
            content_text: opt.content_text,
            media_url: optMediaUrl,
            is_correct: opt.is_correct
          }).select().single();
          if (optErr) throw optErr;
          if (optData) newSavedOpts.push(optData);
        }
      }

      const updatedQuestions = questions.map(q => {
        if (q.id === fixSelectedQuestionId) {
          return {
            ...q,
            ...questionToSave,
            exam_options: newSavedOpts.map(o => ({ id: o.id, is_correct: o.is_correct, content_text: o.content_text, media_url: o.media_url }))
          };
        }
        return q;
      });

      setQuestions(updatedQuestions);
      toast({ title: "Question Resolved", description: "Options saved and question removed from audit warning!" });

      const remainingInvalid = updatedQuestions.filter(isQuestionInvalid);
      if (remainingInvalid.length > 0) {
        const nextQ = remainingInvalid.find(q => q.id !== fixSelectedQuestionId) || remainingInvalid[0];
        selectQuestionForFix(nextQ);
      } else {
        closeFixModal();
        toast({ title: "Audit Complete! 🎉", description: "All flagged questions have been resolved." });
      }
    } catch (err: any) {
      toast({ title: "Error resolving question", description: err.message, variant: "destructive" });
    } finally {
      setIsSavingFix(false);
    }
  };

  const deleteFixQuestion = async () => {
    if (!fixSelectedQuestionId) return;
    if (!confirm("Are you sure you want to delete this question?")) return;

    setIsSavingFix(true);
    try {
      const { error } = await supabase.from("exam_questions").delete().eq("id", fixSelectedQuestionId);
      if (error) throw error;

      const updatedQuestions = questions.filter(q => q.id !== fixSelectedQuestionId);
      setQuestions(updatedQuestions);
      toast({ title: "Deleted", description: "Question deleted and removed from audit." });

      const remainingInvalid = updatedQuestions.filter(isQuestionInvalid);
      if (remainingInvalid.length > 0) {
        selectQuestionForFix(remainingInvalid[0]);
      } else {
        closeFixModal();
      }
    } catch (err: any) {
      toast({ title: "Error deleting question", description: err.message, variant: "destructive" });
    } finally {
      setIsSavingFix(false);
    }
  };

  const openBulkItemEditor = (bq: any) => {
    setBulkEditingItem(bq);
    setBulkEditData({
      type: bq.type || 'MCQ',
      part: bq.part || 'A',
      difficulty: bq.difficulty || 'Medium',
      content_text: bq.content_text || '',
      media_filename: bq.media_filename,
      media_exists: bq.media_exists,
      pyq_tag: bq.pyq_tag || ''
    });
    setBulkEditTopics(bq.topics || []);
    setBulkEditCurrentTopicInput("");
    setBulkEditOptions((bq.options || []).map((opt: any) => ({
      content_text: opt.content_text || '',
      is_correct: !!opt.is_correct,
      media_filename: opt.media_filename,
      media_exists: opt.media_exists
    })));

    setBulkEditMediaFile(null);
    if (bq.media_filename && bq.media_exists && bulkImagesPreviewMap.has(bq.media_filename)) {
      setBulkEditMediaPreview(bulkImagesPreviewMap.get(bq.media_filename) || null);
    } else {
      setBulkEditMediaPreview(null);
    }
  };

  const closeBulkItemEditor = () => {
    setBulkEditingItem(null);
    setBulkEditMediaFile(null);
    setBulkEditMediaPreview(null);
  };

  const addBulkEditOption = () => {
    setBulkEditOptions([...bulkEditOptions, { content_text: '', is_correct: bulkEditData.type === 'NAT' ? true : false }]);
  };

  const updateBulkEditOption = (index: number, field: string, value: any) => {
    const newOpts = [...bulkEditOptions];
    newOpts[index] = { ...newOpts[index], [field]: value };
    setBulkEditOptions(newOpts);
  };

  const removeBulkEditOption = (index: number) => {
    setBulkEditOptions(bulkEditOptions.filter((_, i) => i !== index));
  };

  const addBulkEditTopicTag = (val: string) => {
    const tagsToAdd = val.split(",")
      .map(t => t.trim())
      .filter(t => t.length > 0 && !bulkEditTopics.includes(t));
    if (tagsToAdd.length > 0) {
      setBulkEditTopics([...bulkEditTopics, ...tagsToAdd]);
    }
    setBulkEditCurrentTopicInput("");
  };

  const removeBulkEditTopicTag = (tag: string) => {
    setBulkEditTopics(bulkEditTopics.filter(t => t !== tag));
  };

  const saveBulkItemEdits = () => {
    if (!bulkEditingItem) return;

    if (!bulkEditData.content_text.trim()) {
      toast({ title: "Validation Error", description: "Question content is required.", variant: "destructive" });
      return;
    }
    if ((bulkEditData.type === 'MCQ' || bulkEditData.type === 'MSQ') && bulkEditOptions.length < 2) {
      toast({ title: "Validation Error", description: "MCQ/MSQ requires at least 2 options.", variant: "destructive" });
      return;
    }
    if (bulkEditData.type === 'MCQ' && bulkEditOptions.filter(o => o.is_correct).length !== 1) {
      toast({ title: "Validation Error", description: "MCQ requires exactly 1 correct option.", variant: "destructive" });
      return;
    }
    if (bulkEditData.type === 'MSQ' && !bulkEditOptions.some(o => o.is_correct)) {
      toast({ title: "Validation Error", description: "MSQ requires at least 1 correct option.", variant: "destructive" });
      return;
    }
    if (bulkEditData.type === 'NAT' && bulkEditOptions.length < 1) {
      toast({ title: "Validation Error", description: "NAT requires at least 1 acceptable answer.", variant: "destructive" });
      return;
    }

    let updatedMediaFilename = bulkEditData.media_filename;
    let updatedMediaExists = bulkEditData.media_exists;

    if (bulkEditMediaFile) {
      const newFilename = bulkEditMediaFile.name;
      const previewUrl = URL.createObjectURL(bulkEditMediaFile);
      bulkImagesMap.set(newFilename, bulkEditMediaFile);
      bulkImagesPreviewMap.set(newFilename, previewUrl);
      updatedMediaFilename = newFilename;
      updatedMediaExists = true;
    }

    setBulkQuestions(prev => prev.map(q => {
      if (q._tempId !== bulkEditingItem._tempId) return q;
      return {
        ...q,
        type: bulkEditData.type,
        part: bulkEditData.part,
        difficulty: bulkEditData.difficulty,
        content_text: bulkEditData.content_text,
        media_filename: updatedMediaFilename,
        media_exists: updatedMediaExists,
        pyq_tag: bulkEditData.pyq_tag,
        topics: bulkEditTopics,
        options: bulkEditOptions.map(opt => {
          let optMediaFilename = opt.media_filename;
          let optMediaExists = opt.media_exists;
          if (opt.file) {
            optMediaFilename = opt.file.name;
            optMediaExists = true;
            bulkImagesMap.set(opt.file.name, opt.file);
            bulkImagesPreviewMap.set(opt.file.name, URL.createObjectURL(opt.file));
          }
          return {
            content_text: opt.content_text,
            is_correct: opt.is_correct,
            media_filename: optMediaFilename,
            media_exists: optMediaExists
          };
        })
      };
    }));

    toast({ title: "Updated", description: "Question details updated successfully!" });
    closeBulkItemEditor();
  };

  const activeFixDuplicateMatch = useMemo(() => {
    if (!fixSelectedQuestionId || !fixQuestionData.content_text) return null;
    if (!isSubstantialTextForDuplicate(fixQuestionData.content_text)) return null;
    const norm = normalizeText(fixQuestionData.content_text);
    const pyqKey = (fixQuestionData.pyq_tag || '').trim().toLowerCase();
    const key = `${pyqKey}:::${norm}`;
    const matches = duplicateQuestionsMap.get(key) || [];
    return matches.find(q => q.id !== fixSelectedQuestionId) || null;
  }, [fixSelectedQuestionId, fixQuestionData.content_text, fixQuestionData.pyq_tag, duplicateQuestionsMap]);

  const [duplicateMatchOptions, setDuplicateMatchOptions] = useState<any[]>([]);

  useEffect(() => {
    if (activeFixDuplicateMatch) {
      supabase.from("exam_options").select("*").eq("question_id", activeFixDuplicateMatch.id).then(({ data }) => {
        if (data) setDuplicateMatchOptions(data);
      });
    } else {
      setDuplicateMatchOptions([]);
    }
  }, [activeFixDuplicateMatch]);

  const invalidQuestionsCount = useMemo(() => {
    return auditTargetList.filter(isQuestionInvalid).length;
  }, [auditTargetList]);

  // Synchronized Filter & Pagination Trigger (Prevents race conditions)
  const isInitialFilterMount = useRef(true);
  useEffect(() => {
    if (isInitialFilterMount.current) {
      isInitialFilterMount.current = false;
      return;
    }
    // When filters change, reset page to 1
    if (currentPage !== 1) {
      setCurrentPage(1);
    } else {
      fetchQuestions(1);
    }
  }, [filterPart, filterType, filterPyq, filterDifficulty, filterCategory, filterLevel, filterStream, filterCleanupOnly, debouncedSearchQuery, debouncedSearchTopic, filterInvalidOnly]);

  useEffect(() => {
    fetchQuestions(currentPage);
  }, [currentPage]);

  useEffect(() => {
    const idleTimer = setTimeout(() => {
      fetchAuditSummary();
    }, 1500);
    return () => clearTimeout(idleTimer);
  }, []);

  const totalQuestionPages = Math.max(1, Math.ceil(totalServerQuestionsCount / itemsPerPage));
  const displayQuestions = questions.length > 0 
    ? questions
    : (hideSample ? [] : [sampleQuestion]);

  // Initial loading only; subsequent filter changes keep the controls mounted
  if (initialLoading) return <div className="flex items-center justify-center py-20 text-foreground/40"><Loader2 className="w-8 h-8 animate-spin text-primary" /></div>;

  return (
    <div className="space-y-4 pb-8">
      {/* COMPACT HEADER AND ACTIONS IN SAME ROW */}
      <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-4 border-b border-black/5 pb-4">
        <div>
          <h1 className="text-xl font-bold text-[#262626] tracking-tight">Exam Questions Repository</h1>
          <p className="text-xs text-[#262626]/50">Manage Part A & B questions, media, and bulk uploads.</p>
        </div>
        
        <div className="flex flex-wrap items-center gap-2">
          {/* Standard Bulk Upload & Cleanup Export Pills */}
          <div className="flex items-center gap-1 bg-muted/65 p-0.5 rounded-lg border border-black/5">
            <Button variant="ghost" size="sm" onClick={downloadSampleCSV} className="text-[11px] h-7 px-2.5 gap-1 hover:bg-white rounded text-muted-foreground hover:text-foreground">
              <Download className="w-3 h-3" /> Master CSV
            </Button>
            <div className="w-[1px] h-3 bg-border/60" />
            <Button variant="ghost" size="sm" onClick={handleExportCsv} disabled={exportingCsv} className="text-[11px] h-7 px-2.5 gap-1 hover:bg-white rounded text-primary font-semibold">
              {exportingCsv ? <Loader2 className="w-3 h-3 animate-spin" /> : <Download className="w-3 h-3" />} Export Filtered
            </Button>
            <div className="w-[1px] h-3 bg-border/60" />
            <input type="file" accept=".csv" ref={fileInputRef} onChange={handleCSVUpload} className="hidden" />
            <Button variant="ghost" size="sm" onClick={() => fileInputRef.current?.click()} className="text-[11px] h-7 px-2.5 gap-1 hover:bg-white rounded">
              <Upload className="w-3 h-3" /> CSV Upload
            </Button>
            <input 
              type="file" 
              accept=".csv,image/*" 
              {...{ webkitdirectory: "", directory: "" }} 
              ref={folderInputRef} 
              onChange={handleFolderUpload} 
              className="hidden" 
            />
            <Button variant="ghost" size="sm" onClick={() => folderInputRef.current?.click()} className="text-[11px] h-7 px-2.5 gap-1 hover:bg-white rounded">
              <Upload className="w-3 h-3" /> Folder Upload
            </Button>
          </div>

          {/* Premium AI Actions */}
          <div className="flex items-center gap-1.5">
            <Button 
              variant="default" 
              size="sm" 
              onClick={() => setAiImporterOpen(true)} 
              className="gap-1.5 text-[11px] h-7.5 px-3 bg-gradient-to-r from-violet-600 to-indigo-600 hover:from-violet-700 hover:to-indigo-700 text-white font-semibold shadow-sm shadow-indigo-100/50 rounded-lg"
            >
              <Sparkles className="w-3 h-3" /> AI Importer
            </Button>
            {isAdmin && (
              <Button variant="outline" size="icon" onClick={() => setShowSettings(true)} className="h-7.5 w-7.5 rounded-lg border-primary/20 text-muted-foreground hover:text-foreground hover:bg-muted">
                <Settings className="w-3.5 h-3.5" />
              </Button>
            )}
          </div>
        </div>
      </div>


      {/* Audit Warning for Questions Missing Answers */}
      {invalidQuestionsCount > 0 && (
        <div className="bg-red-50 border border-red-200 text-red-800 p-4 rounded-xl flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 text-xs font-semibold leading-relaxed animate-in fade-in slide-in-from-top-4 duration-300">
          <div className="flex items-start gap-2.5">
            <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
            <div>
              <span className="font-bold block text-sm mb-0.5">Audit Warning: Missing Answers Detected ⚠️</span>
              There are <span className="font-black text-red-950 underline cursor-pointer hover:text-red-700 transition-colors" onClick={() => openFixModal('invalid')}>{invalidQuestionsCount}</span> questions in your repository that lack options or correct answers. Candidates will receive 0/empty marks for these items.
            </div>
          </div>
          <Button 
            variant="outline" 
            size="sm"
            onClick={() => openFixModal('invalid')}
            className="border-red-200 text-red-800 hover:bg-red-100/50 shrink-0 font-bold h-8 text-[11px] rounded-lg transition-colors bg-white shadow-sm"
          >
            Fix Now
          </Button>
        </div>
      )}

      {/* Duplicate Questions Notice */}
      {duplicateQuestionsCount > 0 && (
        <div className="bg-amber-50 border border-amber-200 text-amber-900 p-4 rounded-xl flex flex-col lg:flex-row items-start lg:items-center justify-between gap-4 text-xs font-semibold leading-relaxed animate-in fade-in slide-in-from-top-4 duration-300">
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
            <div>
              <span className="font-bold block text-sm mb-0.5">Duplicate Questions Detected ⚠️</span>
              Found <span className="font-black text-amber-950 underline">{duplicateQuestionsCount}</span> duplicate question(s) with identical content text in your repository. Take bulk action or review item-by-item:
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0 w-full sm:w-auto justify-end">
            <Button
              size="sm"
              onClick={bulkAutoMergeDuplicates}
              disabled={isBulkMergingDuplicates}
              className="bg-amber-600 hover:bg-amber-700 text-white font-bold h-8 text-[11px] rounded-lg gap-1.5 shadow-sm"
            >
              {isBulkMergingDuplicates ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Copy className="w-3.5 h-3.5" />} Auto-Merge & Copy Options
            </Button>
            <Button
              size="sm"
              onClick={bulkPurgeDuplicates}
              disabled={isPurgingDuplicates}
              variant="destructive"
              className="bg-red-600 hover:bg-red-700 text-white font-bold h-8 text-[11px] rounded-lg gap-1.5 shadow-sm"
            >
              {isPurgingDuplicates ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Trash2 className="w-3.5 h-3.5" />} Purge Redundant Duplicates
            </Button>
            <Button 
              variant="outline" 
              size="sm"
              onClick={() => openFixModal('duplicate')}
              className="border-amber-300 text-amber-900 hover:bg-amber-100 font-bold h-8 text-[11px] rounded-lg transition-colors bg-white shadow-sm"
            >
              Review Duplicates
            </Button>
          </div>
        </div>
      )}

      {/* COMPACT TOP SECTION: ADD/EDIT */}
      <div className={`bg-white rounded-2xl border ${editingId ? 'border-orange-200 shadow-md ring-1 ring-orange-100' : 'border-primary/10 shadow-sm'} p-4 space-y-4 transition-all duration-300`}>
        <div className="flex items-center justify-between border-b border-black/5 pb-2">
          <h2 className="text-sm font-semibold text-[#262626] flex items-center gap-1.5">
            {editingId ? <FileQuestion className="w-4 h-4 text-orange-500" /> : <PlusCircle className="w-4 h-4 text-primary" />} 
            {editingId ? "Edit Question" : "Add New Question"}
          </h2>
          {editingId && (
            <Button variant="ghost" size="sm" onClick={cancelEdit} className="text-foreground/50 hover:text-foreground h-7 px-2 text-xs">
              Cancel Edit
            </Button>
          )}
        </div>
        
        <div className="flex flex-col lg:flex-row gap-5">
          {/* Left Column / Sidebar (Selection, Tag Options, Save) - Smaller width */}
          <div className="w-full lg:w-[26%] bg-background/30 p-4 rounded-xl border border-black/5 space-y-3.5 flex flex-col justify-between">
            <div className="space-y-3">
              <h3 className="text-[10px] font-bold uppercase tracking-wider text-foreground/55 border-b border-black/5 pb-1.5">Parameters</h3>
              
              <div>
                <Label className="text-[10px] text-[#262626]/60 font-semibold">Part</Label>
                <Select 
                  key={`${editingId}-${newQuestion.part}`}
                  value={newQuestion.part} 
                  onValueChange={(val: any) => {
                    if (val === 'B') {
                      setNewQuestion({...newQuestion, part: val, type: 'SUBJECTIVE'});
                    } else if (val === 'A' && newQuestion.type === 'SUBJECTIVE') {
                      setNewQuestion({...newQuestion, part: val, type: 'MCQ'});
                    } else {
                      setNewQuestion({...newQuestion, part: val});
                    }
                  }}
                >
                  <SelectTrigger className="h-8 text-xs bg-white mt-1"><SelectValue placeholder="Select Part" /></SelectTrigger>
                  <SelectContent className="max-h-52 overflow-y-auto">
                    <SelectItem value="A">Part A (Objective)</SelectItem>
                    <SelectItem value="B">Part B (Subjective)</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div>
                <Label className="text-[10px] text-[#262626]/60 font-semibold">Type</Label>
                <Select 
                  key={`${editingId}-${newQuestion.type}`}
                  value={newQuestion.type} 
                  onValueChange={(val: any) => setNewQuestion({...newQuestion, type: val})}
                  disabled={newQuestion.part === 'B'}
                >
                  <SelectTrigger className="h-8 text-xs bg-white mt-1"><SelectValue placeholder="Select Type" /></SelectTrigger>
                  <SelectContent className="max-h-52 overflow-y-auto">
                    {newQuestion.part === 'A' ? (
                      <>
                        <SelectItem value="MCQ">MCQ</SelectItem>
                        <SelectItem value="MSQ">MSQ</SelectItem>
                        <SelectItem value="NAT">NAT</SelectItem>
                      </>
                    ) : (
                      <SelectItem value="SUBJECTIVE">Subjective</SelectItem>
                    )}
                  </SelectContent>
                </Select>
              </div>

              <div>
                <Label className="text-[10px] text-[#262626]/60 font-semibold">Difficulty</Label>
                <Select 
                  key={`${editingId}-${newQuestion.difficulty}`}
                  value={newQuestion.difficulty} 
                  onValueChange={(val: any) => setNewQuestion({...newQuestion, difficulty: val})}
                >
                  <SelectTrigger className="h-8 text-xs bg-white mt-1"><SelectValue placeholder="Select Difficulty" /></SelectTrigger>
                  <SelectContent className="max-h-52 overflow-y-auto">
                    <SelectItem value="Low">Low</SelectItem>
                    <SelectItem value="Medium">Medium</SelectItem>
                    <SelectItem value="High">High</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div>
                <Label className="text-[10px] text-[#262626]/60 font-semibold">Category</Label>
                <Select 
                  key={`${editingId}-${newQuestion.question_category}`}
                  value={newQuestion.question_category || 'ORIGINAL'} 
                  onValueChange={(val: any) => setNewQuestion({...newQuestion, question_category: val})}
                >
                  <SelectTrigger className="h-8 text-xs bg-white mt-1"><SelectValue placeholder="Category" /></SelectTrigger>
                  <SelectContent className="max-h-52 overflow-y-auto">
                    {CATEGORY_OPTIONS.map(cat => (
                      <SelectItem key={cat.id} value={cat.id}>{cat.shortLabel}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <Label className="text-[10px] text-[#262626]/60 font-semibold">Level</Label>
                  <Select 
                    key={`${editingId}-${newQuestion.level}`}
                    value={newQuestion.level || '__NONE__'} 
                    onValueChange={(val: string) => setNewQuestion({...newQuestion, level: val === '__NONE__' ? '' : val})}
                  >
                    <SelectTrigger className="h-8 text-xs bg-white mt-1"><SelectValue placeholder="Level" /></SelectTrigger>
                    <SelectContent className="max-h-52 overflow-y-auto">
                      <SelectItem value="__NONE__">Unassigned</SelectItem>
                      {LEVEL_OPTIONS.map(lvl => (
                        <SelectItem key={lvl} value={lvl}>{lvl}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div>
                  <Label className="text-[10px] text-[#262626]/60 font-semibold">PYQ Relevance</Label>
                  <Select 
                    key={`${editingId}-${newQuestion.pyq_relevance}`}
                    value={newQuestion.pyq_relevance || '__NONE__'} 
                    onValueChange={(val: string) => setNewQuestion({...newQuestion, pyq_relevance: val === '__NONE__' ? '' : val})}
                  >
                    <SelectTrigger className="h-8 text-xs bg-white mt-1"><SelectValue placeholder="Relevance" /></SelectTrigger>
                    <SelectContent className="max-h-52 overflow-y-auto">
                      <SelectItem value="__NONE__">None</SelectItem>
                      {RELEVANCE_OPTIONS.map(rel => (
                        <SelectItem key={rel} value={rel}>{rel}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>

              <div>
                <Label className="text-[10px] text-[#262626]/60 font-semibold">Stream / Discipline</Label>
                <Select 
                  key={`${editingId}-${newQuestion.stream}`}
                  value={newQuestion.stream || '__NONE__'} 
                  onValueChange={(val: string) => setNewQuestion({...newQuestion, stream: val === '__NONE__' ? '' : val})}
                >
                  <SelectTrigger className="h-8 text-xs bg-white mt-1"><SelectValue placeholder="Select Stream" /></SelectTrigger>
                  <SelectContent className="max-h-56 overflow-y-auto">
                    <SelectItem value="__NONE__">Unassigned</SelectItem>
                    {STREAM_OPTIONS.map(st => (
                      <SelectItem key={st} value={st}>{st}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div>
                <Label className="text-[10px] text-[#262626]/60 font-semibold">PYQ Years / Tag</Label>
                <Input 
                  value={newQuestion.pyq_tag || ''} 
                  onChange={(e) => setNewQuestion({...newQuestion, pyq_tag: e.target.value})}
                  placeholder="e.g. CEED 2024 or NID 2022"
                  className="h-8 text-xs mt-1 bg-white" 
                />
              </div>

              <div>
                <Label className="text-[10px] text-[#262626]/60 font-semibold">Focus Area / Topics</Label>
                <div className="mt-1 flex flex-wrap gap-1 p-1.5 bg-white rounded-lg border border-black/10 focus-within:border-primary/50 focus-within:ring-1 focus-within:ring-primary/10 transition-all min-h-[34px]">
                  {newQuestionTopics.map((tag) => (
                    <span key={tag} className="inline-flex items-center gap-0.5 bg-primary/10 text-primary text-[10px] px-1.5 py-0.5 rounded-md font-medium border border-primary/20">
                      {tag}
                      <button 
                        type="button" 
                        onClick={() => removeTopicTag(tag)} 
                        className="text-primary/70 hover:text-primary hover:bg-primary/20 rounded-full p-0.5 transition-colors shrink-0"
                      >
                        <X className="w-2.5 h-2.5" />
                      </button>
                    </span>
                  ))}
                  <input
                    type="text"
                    placeholder={newQuestionTopics.length === 0 ? "Type tag & Enter..." : ""}
                    value={currentTopicInput}
                    onChange={(e) => setCurrentTopicInput(e.target.value)}
                    onKeyDown={handleTagKeyDown}
                    onBlur={handleTagBlur}
                    className="flex-1 bg-transparent border-0 outline-none text-[11px] px-0.5 min-w-[80px] h-5 text-foreground placeholder:text-muted-foreground/50"
                  />
                </div>
              </div>
            </div>

            <div className="pt-3 border-t border-black/5 mt-3">
              <Button 
                variant="default" 
                onClick={triggerPreview} 
                disabled={savingNew} 
                className={`w-full h-9 gap-1.5 font-medium text-xs transition-all shadow-sm ${editingId ? 'bg-orange-500 hover:bg-orange-600 border-orange-500 text-white' : 'bg-primary hover:bg-primary/95 text-white'}`}
              >
                {editingId ? "Save Changes" : "Save Question"}
              </Button>
            </div>
          </div>

          {/* Right Column (Main Form Content & Options) - Larger width */}
          <div className="w-full lg:w-[74%] space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {/* Question Content */}
              <div className="md:col-span-2">
                <Label className="text-xs text-[#262626]/60 font-semibold mb-1 block">Question Content</Label>
                <div className="bg-white rounded-md border border-black/10 overflow-hidden">
                  <ReactQuill 
                    theme="snow" 
                    value={newQuestion.content_text} 
                    onChange={(content) => setNewQuestion({...newQuestion, content_text: content})}
                    placeholder="Enter the question text here..."
                    className="h-[90px] mb-[45px]"
                    modules={{
                      toolbar: [
                        ['bold', 'italic', 'underline'],
                        [{'list': 'bullet'}, {'list': 'ordered'}],
                      ],
                    }}
                  />
                </div>
              </div>

              {/* Question Media */}
              <div className="md:col-span-1">
                <Label className="text-xs text-[#262626]/60 font-semibold mb-1 block">Question Media (Optional)</Label>
                <div className="border border-dashed border-black/10 rounded-xl p-3 flex flex-col items-center justify-center text-center h-[135px] relative overflow-hidden bg-background/50 hover:bg-background transition-colors mt-0.5">
                  {questionMediaPreview ? (
                    <>
                      <img src={questionMediaPreview} alt="Preview" className="absolute inset-0 w-full h-full object-contain p-2 z-0" />
                      <button onClick={() => { setQuestionMediaFile(null); setQuestionMediaPreview(null); setNewQuestion({...newQuestion, media_url: undefined}); }} className="absolute top-2 right-2 bg-white rounded-full p-1 shadow-md hover:bg-red-50 text-red-500 z-10 border">
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </>
                  ) : (
                    <>
                      <ImageIcon className="w-5 h-5 text-foreground/40 mb-1" />
                      <span className="text-[11px] text-foreground/60">Click to upload image</span>
                      <input type="file" accept="image/*,video/*" className="absolute inset-0 opacity-0 cursor-pointer" onChange={handleQuestionFileChange} />
                    </>
                  )}
                </div>
              </div>
            </div>

            {/* Collapsible Studio Guidance & Rich Metadata (V2) */}
            <div className="border border-black/5 rounded-xl bg-background/35 overflow-hidden">
              <button
                type="button"
                onClick={() => setShowStudioMetadata(prev => !prev)}
                className="w-full px-4 py-2.5 flex items-center justify-between text-xs font-bold text-[#262626]/75 hover:bg-black/5 transition-colors"
              >
                <span className="flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5 text-primary" />
                  Studio Guidance, Context Card & PYQ Metadata (Optional)
                </span>
                <span className="text-[10px] text-primary font-semibold">{showStudioMetadata ? 'Hide' : 'Expand'}</span>
              </button>
              {showStudioMetadata && (
                <div className="p-4 pt-2 border-t border-black/5 grid grid-cols-1 md:grid-cols-2 gap-3 bg-white/60">
                  <div>
                    <Label className="text-[10px] text-[#262626]/60 font-semibold">External Question ID</Label>
                    <Input
                      value={newQuestion.external_id || ''}
                      onChange={(e) => setNewQuestion({ ...newQuestion, external_id: e.target.value })}
                      placeholder="e.g. B01-Q01 or CA-B-Q75"
                      className="h-8 text-xs mt-1 bg-white font-mono"
                    />
                  </div>
                  <div>
                    <Label className="text-[10px] text-[#262626]/60 font-semibold">Primary Topic</Label>
                    <Input
                      value={newQuestion.topic || ''}
                      onChange={(e) => setNewQuestion({ ...newQuestion, topic: e.target.value })}
                      placeholder="e.g. Material vocabulary"
                      className="h-8 text-xs mt-1 bg-white"
                    />
                  </div>
                  <div className="md:col-span-2">
                    <Label className="text-[10px] text-[#262626]/60 font-semibold">Show (Expected Deliverable)</Label>
                    <Input
                      value={newQuestion.show_deliverable || ''}
                      onChange={(e) => setNewQuestion({ ...newQuestion, show_deliverable: e.target.value })}
                      placeholder="e.g. Two labelled shade sketches and a brief definition of each term."
                      className="h-8 text-xs mt-1 bg-white"
                    />
                  </div>
                  <div>
                    <Label className="text-[10px] text-[#262626]/60 font-semibold">What It Tests</Label>
                    <Textarea
                      value={newQuestion.what_it_tests || ''}
                      onChange={(e) => setNewQuestion({ ...newQuestion, what_it_tests: e.target.value })}
                      placeholder="Assessment intent..."
                      className="min-h-[64px] text-xs mt-1 bg-white"
                    />
                  </div>
                  <div>
                    <Label className="text-[10px] text-[#262626]/60 font-semibold">Best Approach (Model Strategy)</Label>
                    <Textarea
                      value={newQuestion.best_approach || ''}
                      onChange={(e) => setNewQuestion({ ...newQuestion, best_approach: e.target.value })}
                      placeholder="Step-by-step solving approach..."
                      className="min-h-[64px] text-xs mt-1 bg-white"
                    />
                  </div>
                  <div className="md:col-span-2">
                    <Label className="text-[10px] text-[#262626]/60 font-semibold">Evaluation Criteria (comma separated)</Label>
                    <Input
                      value={(newQuestion.evaluation_criteria || []).join(', ')}
                      onChange={(e) => setNewQuestion({ ...newQuestion, evaluation_criteria: splitCommaTags(e.target.value) })}
                      placeholder="e.g. Accuracy of definitions, Clarity of visual example, Quality of annotation"
                      className="h-8 text-xs mt-1 bg-white"
                    />
                  </div>
                  <div>
                    <Label className="text-[10px] text-[#262626]/60 font-semibold">Context Card (Current Affairs Slug)</Label>
                    <Input
                      value={newQuestion.context_card || ''}
                      onChange={(e) => setNewQuestion({ ...newQuestion, context_card: e.target.value })}
                      placeholder="e.g. ROAD, PLASTIC (leave blank for None)"
                      className="h-8 text-xs mt-1 bg-white font-mono"
                    />
                  </div>
                  <div>
                    <Label className="text-[10px] text-[#262626]/60 font-semibold">PYQ Years (comma separated)</Label>
                    <Input
                      value={(newQuestion.pyq_years || []).join(', ')}
                      onChange={(e) => setNewQuestion({ ...newQuestion, pyq_years: splitCommaTags(e.target.value) })}
                      placeholder="e.g. NID 2021, NID 2022"
                      className="h-8 text-xs mt-1 bg-white"
                    />
                  </div>
                  <div>
                    <Label className="text-[10px] text-[#262626]/60 font-semibold">Related PYQs (Text)</Label>
                    <Input
                      value={newQuestion.related_pyqs || ''}
                      onChange={(e) => setNewQuestion({ ...newQuestion, related_pyqs: e.target.value })}
                      placeholder="e.g. NID 2021: Strategy terminology; NID 2022: ..."
                      className="h-8 text-xs mt-1 bg-white"
                    />
                  </div>
                  <div>
                    <Label className="text-[10px] text-[#262626]/60 font-semibold">Related PYQ IDs (comma separated)</Label>
                    <Input
                      value={(newQuestion.related_pyq_ids || []).join(', ')}
                      onChange={(e) => setNewQuestion({ ...newQuestion, related_pyq_ids: splitCommaTags(e.target.value) })}
                      placeholder="e.g. NID2021-08-Q01, NID2022-01-Q02"
                      className="h-8 text-xs mt-1 bg-white font-mono"
                    />
                  </div>
                </div>
              )}
            </div>

            {/* Options Management (Only for MCQ/MSQ/NAT) */}
            {(newQuestion.type === 'MCQ' || newQuestion.type === 'MSQ' || newQuestion.type === 'NAT') && (
              <div className="border border-black/5 rounded-xl p-4 bg-background/45">
                <div className="flex items-center justify-between mb-3">
                  <Label className="text-xs font-bold uppercase tracking-wider text-foreground/60">
                    {newQuestion.type === 'NAT' ? "Acceptable Answers (Exact Matches)" : "Answer Options"}
                  </Label>
                  <Button size="sm" variant="outline" onClick={addOption} className="h-7 gap-1 bg-white border-black/10 hover:bg-muted text-[10px]">
                    <PlusCircle className="w-3 h-3 text-primary" /> 
                    {newQuestion.type === 'NAT' ? "Add Answer" : "Add Option"}
                  </Button>
                </div>
                
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {options.map((opt, idx) => (
                    <div key={idx} className={`flex items-start gap-2 p-2 rounded-lg border transition-all ${opt.is_correct ? 'border-green-300 bg-green-50/30' : 'border-black/5 bg-white'}`}>
                      {/* Correct Checkbox (Hidden for NAT) */}
                      {newQuestion.type !== 'NAT' && (
                        <button 
                          onClick={() => {
                            if (newQuestion.type === 'MCQ') {
                              const newOpts = options.map((o, i) => ({ ...o, is_correct: i === idx ? !o.is_correct : false }));
                              setOptions(newOpts);
                            } else {
                              updateOption(idx, 'is_correct', !opt.is_correct);
                            }
                          }}
                          className={`mt-1 shrink-0 w-4 h-4 rounded-full border flex items-center justify-center transition-colors ${opt.is_correct ? 'bg-green-500 border-green-600 text-white' : 'border-black/20 text-transparent hover:border-black/35'}`}
                        >
                          <CheckCircle2 className="w-3 h-3" />
                        </button>
                      )}
                      
                      {/* NAT specific icon indicator */}
                      {newQuestion.type === 'NAT' && (
                        <div className="mt-1 shrink-0 w-4 h-4 rounded-full bg-green-500 text-white flex items-center justify-center">
                          <CheckCircle2 className="w-3 h-3" />
                        </div>
                      )}
                      
                      <div className="flex-1 space-y-1.5">
                        <Input 
                          value={opt.content_text} 
                          onChange={(e) => updateOption(idx, 'content_text', e.target.value)} 
                          placeholder={newQuestion.type === 'NAT' ? `Answer ${idx + 1}` : `Option ${idx + 1}...`}
                          className="h-7 bg-transparent text-[11px]"
                        />
                        {/* Option Media Upload (Hide for NAT) */}
                        {newQuestion.type !== 'NAT' && (
                          <div className="flex items-center gap-1.5">
                            <Label className="text-[8px] text-foreground/50 border border-dashed border-black/20 rounded px-1.5 py-0.5 cursor-pointer hover:bg-black/5 flex items-center gap-0.5">
                              <ImageIcon className="w-2 h-2" /> 
                              {opt.file ? opt.file.name : (opt.media_url ? "Attached" : "Attach Image")}
                              <input type="file" accept="image/*" className="hidden" onChange={(e) => updateOptionFile(idx, e.target.files ? e.target.files[0] : null)} />
                            </Label>
                            {(opt.file || opt.media_url) && (
                              <button onClick={() => { updateOptionFile(idx, null); updateOption(idx, 'media_url', undefined); }} className="text-[8px] text-red-500 hover:underline font-medium">Remove</button>
                            )}
                          </div>
                        )}
                      </div>

                      <button onClick={() => removeOption(idx)} className="mt-1 shrink-0 p-0.5 text-foreground/30 hover:text-red-500 transition-colors">
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </div>
                  ))}
                </div>
                {options.length === 0 && (
                  <div className="text-[11px] text-foreground/40 italic text-center py-2.5 bg-white/50 rounded-lg border border-dashed border-black/5 mt-1">
                    {newQuestion.type === 'NAT' ? 'No acceptable answers added. Click "Add Answer".' : 'No options added yet. Click "Add Option".'}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </div>

    <div className="border-t border-[#262626]/10 pt-8" />

      {/* BOTTOM SECTION: EXISTING LIST & FILTERS */}
      <div>
        <div className="bg-white rounded-2xl border border-black/5 overflow-hidden shadow-sm">
          {/* COMBINED MINIMAL TOOLBAR & FILTER HEADER */}
          <div className="p-3.5 bg-muted/40 border-b border-black/5 flex flex-col xl:flex-row items-center justify-between gap-3.5">
            <div className="flex items-center gap-2 shrink-0 self-start xl:self-auto">
              <h3 className="text-sm font-semibold text-[#262626]">Question Bank</h3>
              <span className="text-[10px] bg-primary/10 text-primary px-2 py-0.5 rounded-full font-bold">
                {questions.length} of {totalServerQuestionsCount} Items
              </span>
              {tableLoading && (
                <span className="flex items-center gap-1 text-[11px] font-semibold text-primary animate-pulse">
                  <Loader2 className="w-3 h-3 animate-spin" /> Loading...
                </span>
              )}
            </div>
            
            {/* Integrated Compact Filters */}
            <div className="flex flex-wrap items-center gap-2 w-full xl:w-auto xl:justify-end">
              <Input 
                placeholder="Search text..." 
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="h-8 text-xs bg-white border-black/10 rounded-lg w-full sm:w-48"
              />
              <Input 
                placeholder="Search topics..." 
                value={searchTopic}
                onChange={(e) => setSearchTopic(e.target.value)}
                className="h-8 text-xs bg-white border-black/10 rounded-lg w-full sm:w-40"
              />
              <Select value={filterPyq} onValueChange={(val) => setFilterPyq(val)}>
                <SelectTrigger className="h-8 text-xs bg-white border-black/10 rounded-lg min-w-[140px] w-full sm:w-auto"><SelectValue placeholder="All PYQs" /></SelectTrigger>
                <SelectContent className="max-h-52 overflow-y-auto min-w-[180px] whitespace-nowrap">
                  <SelectItem value="ALL">All PYQs</SelectItem>
                  {uniquePyqTags.map(tag => (
                    <SelectItem key={tag} value={tag}>{tag}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Select value={filterPart} onValueChange={(val) => setFilterPart(val)}>
                <SelectTrigger className="h-8 text-xs bg-white border-black/10 rounded-lg w-full sm:w-28"><SelectValue placeholder="Part" /></SelectTrigger>
                <SelectContent className="max-h-52 overflow-y-auto min-w-[130px] whitespace-nowrap">
                  <SelectItem value="ALL">Part (All)</SelectItem>
                  <SelectItem value="A">Part A</SelectItem>
                  <SelectItem value="B">Part B</SelectItem>
                </SelectContent>
              </Select>
              <Select value={filterType} onValueChange={(val) => setFilterType(val)}>
                <SelectTrigger className="h-8 text-xs bg-white border-black/10 rounded-lg w-full sm:w-32"><SelectValue placeholder="Type" /></SelectTrigger>
                <SelectContent className="max-h-52 overflow-y-auto min-w-[140px] whitespace-nowrap">
                  <SelectItem value="ALL">Type (All)</SelectItem>
                  <SelectItem value="MCQ">MCQ</SelectItem>
                  <SelectItem value="MSQ">MSQ</SelectItem>
                  <SelectItem value="NAT">NAT</SelectItem>
                  <SelectItem value="SUBJECTIVE">SUB</SelectItem>
                </SelectContent>
              </Select>
              <Select value={filterDifficulty} onValueChange={(val) => setFilterDifficulty(val)}>
                <SelectTrigger className="h-8 text-xs bg-white border-black/10 rounded-lg w-full sm:w-28"><SelectValue placeholder="Diff" /></SelectTrigger>
                <SelectContent className="max-h-52 overflow-y-auto min-w-[120px]">
                  <SelectItem value="ALL">Diff (All)</SelectItem>
                  <SelectItem value="Low">Low</SelectItem>
                  <SelectItem value="Medium">Medium</SelectItem>
                  <SelectItem value="High">High</SelectItem>
                </SelectContent>
              </Select>
              <Select value={filterCategory} onValueChange={(val) => setFilterCategory(val)}>
                <SelectTrigger className="h-8 text-xs bg-white border-black/10 rounded-lg w-full sm:w-32"><SelectValue placeholder="Category" /></SelectTrigger>
                <SelectContent className="max-h-52 overflow-y-auto min-w-[160px]">
                  <SelectItem value="ALL">Category (All)</SelectItem>
                  {CATEGORY_OPTIONS.map(c => (
                    <SelectItem key={c.id} value={c.id}>{c.shortLabel}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Select value={filterLevel} onValueChange={(val) => setFilterLevel(val)}>
                <SelectTrigger className="h-8 text-xs bg-white border-black/10 rounded-lg w-full sm:w-28"><SelectValue placeholder="Level" /></SelectTrigger>
                <SelectContent className="max-h-52 overflow-y-auto min-w-[120px]">
                  <SelectItem value="ALL">Level (All)</SelectItem>
                  {LEVEL_OPTIONS.map(l => (
                    <SelectItem key={l} value={l}>{l}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Select value={filterStream} onValueChange={(val) => setFilterStream(val)}>
                <SelectTrigger className="h-8 text-xs bg-white border-black/10 rounded-lg w-full sm:w-36"><SelectValue placeholder="Stream" /></SelectTrigger>
                <SelectContent className="max-h-56 overflow-y-auto min-w-[200px]">
                  <SelectItem value="ALL">Stream (All)</SelectItem>
                  {STREAM_OPTIONS.map(s => (
                    <SelectItem key={s} value={s}>{s}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Button
                type="button"
                size="sm"
                variant={filterCleanupOnly ? "default" : "outline"}
                onClick={() => setFilterCleanupOnly(prev => !prev)}
                className={`h-8 text-xs rounded-lg px-2.5 ${filterCleanupOnly ? 'bg-amber-600 hover:bg-amber-700 text-white' : 'bg-white border-black/10 text-foreground/70'}`}
                title="Show questions missing Stream or Level for gradual cleanup"
              >
                Needs Cleanup
              </Button>
            </div>
          </div>

          {/* List Header */}
          <div className="grid grid-cols-12 gap-4 border-b border-black/5 p-4 bg-background/50 text-xs font-semibold text-foreground/50 uppercase tracking-widest hidden md:grid items-center">
            <div className="col-span-1 flex items-center gap-2">
              <input 
                type="checkbox"
                aria-label="Select all on this page"
                checked={displayQuestions.length > 0 && displayQuestions.every(q => selectedQuestionsForMock.some(sq => sq.id === q.id))}
                onChange={(e) => {
                  if (e.target.checked) {
                    const toAdd = displayQuestions.filter(q => !selectedQuestionsForMock.some(sq => sq.id === q.id));
                    setSelectedQuestionsForMock(prev => [...prev, ...toAdd]);
                  } else {
                    const pageIds = new Set(displayQuestions.map(q => q.id));
                    setSelectedQuestionsForMock(prev => prev.filter(q => !pageIds.has(q.id)));
                  }
                }}
                className="w-4 h-4 accent-primary cursor-pointer rounded"
              />
              <span>Part</span>
            </div>
            <div className="col-span-1">Type</div>
            <div className="col-span-4">Content Snippet</div>
            <div className="col-span-1">Media</div>
            <div className="col-span-2">Tags / PYQ</div>
            <div className="col-span-1 text-center">Diff</div>
            <div className="col-span-2 text-right">Actions</div>
          </div>

          {/* List Body */}
          <div className="divide-y divide-black/5 relative min-h-[160px]">
            {tableLoading && (
              <div className="absolute inset-0 bg-white/60 backdrop-blur-xs flex items-center justify-center z-10">
                <Loader2 className="w-6 h-6 animate-spin text-primary" />
              </div>
            )}
            {displayQuestions.map((q) => (
              <div key={q.id} className="grid grid-cols-1 md:grid-cols-12 gap-4 p-4 items-center hover:bg-background/30 transition-colors text-sm">
                
                <div className="col-span-1 font-bold text-foreground/70 flex items-center gap-2">
                  <input 
                    type="checkbox"
                    aria-label={`Select question ${q.id}`}
                    checked={selectedQuestionsForMock.some(sq => sq.id === q.id)}
                    onChange={() => toggleSelectForMock(q)}
                    className="w-4 h-4 accent-primary cursor-pointer rounded shrink-0"
                  />
                  <span>Part {q.part}</span>
                </div>

                <div className="col-span-1">
                  <span className="bg-primary/10 text-primary px-2 py-1 rounded text-xs font-bold">{q.type}</span>
                </div>

                <div className="col-span-1 md:col-span-4 text-foreground/80 line-clamp-2 pr-4 break-words whitespace-normal [&_p]:inline [&_ul]:list-disc [&_ul]:ml-4 [&_ol]:list-decimal [&_ol]:ml-4" dangerouslySetInnerHTML={{ __html: sanitizeHtml((q.content_text || '').replace(/(?:&nbsp;|\u00A0)/g, ' ').replace(/\n/g, '<br/>')) }}>
                </div>

                <div className="col-span-1">
                  {q.media_url ? <ImageIcon className="w-4 h-4 text-primary" /> : <span className="text-foreground/30">-</span>}
                </div>

                <div className="col-span-1 md:col-span-2 flex flex-col gap-1">
                  {q.pyq_tag && <span className="text-xs font-medium text-orange-600">{q.pyq_tag}</span>}
                  {q.topics && q.topics.length > 0 && (
                    <span className="text-[10px] text-foreground/50 truncate" title={q.topics.join(', ')}>
                      {q.topics.join(', ')}
                    </span>
                  )}
                </div>

                <div className="col-span-1 text-center">
                  <span className={`text-xs px-2 py-1 rounded-full ${
                    q.difficulty === 'High' ? 'bg-red-100 text-red-700' : 
                    q.difficulty === 'Medium' ? 'bg-yellow-100 text-yellow-700' : 'bg-green-100 text-green-700'
                  }`}>
                    {q.difficulty}
                  </span>
                </div>

                <div className="col-span-1 md:col-span-2 flex items-center gap-2 md:justify-end mt-4 md:mt-0 pt-4 md:pt-0 border-t border-black/5 md:border-t-0">
                  <Button variant="outline" size="sm" onClick={() => editQuestion(q)} className="w-full md:w-auto text-xs hover:bg-black/5 border-black/10 h-8">
                    Edit
                  </Button>
                  <Button variant="outline" size="sm" onClick={() => deleteQuestion(q.id)} className="w-full md:w-auto text-xs text-red-500 hover:text-red-600 hover:bg-red-50 border-red-100 h-8">
                    <Trash2 className="w-3 h-3" />
                  </Button>
                </div>
              </div>
            ))}
            
            {displayQuestions.length === 0 && (
              <div className="p-12 text-center text-[#262626]/30 text-sm">
                No questions found matching the filters.
              </div>
            )}

            {/* Pagination Controls */}
            {totalQuestionPages > 1 && (
              <div className="flex items-center justify-between border-t border-black/5 p-4 bg-background/30">
                <span className="text-xs text-foreground/50">
                  Showing {Math.min(totalServerQuestionsCount, (currentPage - 1) * itemsPerPage + 1)}-{Math.min(totalServerQuestionsCount, currentPage * itemsPerPage)} of {totalServerQuestionsCount} questions
                </span>
                <div className="flex items-center gap-1">
                  <Button 
                    variant="outline" 
                    size="sm" 
                    onClick={() => setCurrentPage(prev => Math.max(1, prev - 1))}
                    disabled={currentPage === 1}
                    className="h-8 text-xs gap-1 border-black/10"
                  >
                    Previous
                  </Button>
                  {Array.from({ length: totalQuestionPages }).map((_, i) => {
                    const page = i + 1;
                    // Show only pages close to currentPage if totalQuestionPages is large
                    if (totalQuestionPages > 6 && Math.abs(page - currentPage) > 1 && page !== 1 && page !== totalQuestionPages) {
                      if (page === 2 || page === totalQuestionPages - 1) {
                        return <span key={page} className="px-1 text-foreground/30 text-xs">...</span>;
                      }
                      return null;
                    }
                    return (
                      <Button
                        key={page}
                        variant={currentPage === page ? "default" : "outline"}
                        size="sm"
                        onClick={() => setCurrentPage(page)}
                        className={`h-8 w-8 text-xs border-black/10 ${currentPage === page ? 'bg-primary text-white hover:bg-primary/90' : ''}`}
                      >
                        {page}
                      </Button>
                    );
                  })}
                  <Button 
                    variant="outline" 
                    size="sm" 
                    onClick={() => setCurrentPage(prev => Math.min(totalQuestionPages, prev + 1))}
                    disabled={currentPage === totalQuestionPages}
                    className="h-8 text-xs gap-1 border-black/10"
                  >
                    Next
                  </Button>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* FLOATING ACTION BAR FOR MOCK CREATION */}
      {selectedQuestionsForMock.length > 0 && (
        <div className="fixed bottom-6 left-1/2 -translate-x-1/2 z-50 flex items-center gap-4 px-6 py-3 bg-[#111111] text-white rounded-2xl shadow-2xl border border-white/10 backdrop-blur-md animate-in fade-in slide-in-from-bottom-4 duration-200">
          <div className="flex items-center gap-2">
            <span className="flex h-7 w-7 items-center justify-center rounded-full bg-primary text-xs font-bold text-white">
              {selectedQuestionsForMock.length}
            </span>
            <div className="text-xs">
              <span className="font-semibold text-white">Questions selected</span>
              <span className="text-white/60 ml-2">
                (Part A: {selectedQuestionsForMock.filter(q => q.part === 'A').length}, Part B: {selectedQuestionsForMock.filter(q => q.part === 'B').length})
              </span>
            </div>
          </div>
          <div className="h-4 w-px bg-white/20" />
          <div className="flex items-center gap-2">
            <Button
              size="sm"
              variant="ghost"
              onClick={() => setSelectedQuestionsForMock([])}
              className="text-xs text-white/70 hover:text-white hover:bg-white/10 h-8 px-3"
            >
              Clear
            </Button>
            <Button
              size="sm"
              onClick={handleCreateMockFromSelected}
              className="text-xs bg-primary hover:bg-primary/90 text-white font-medium h-8 px-4 rounded-lg shadow-sm"
            >
              Create Mock from Selected →
            </Button>
          </div>
        </div>
      )}

      {/* PREVIEW MODAL */}
      <Dialog open={previewOpen} onOpenChange={setPreviewOpen}>
        <DialogContent className="max-w-[75vw] w-[75vw] max-h-[75vh] overflow-y-auto shadow-2xl rounded-2xl">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2"><FileQuestion className="w-5 h-5 text-primary" /> Question Preview</DialogTitle>
            <DialogDescription>Review the question details before saving to the database.</DialogDescription>
          </DialogHeader>
          
          <div className="py-4 space-y-6">
            <div className="flex gap-2">
               <span className="bg-primary/10 text-primary px-2 py-1 rounded text-xs font-bold">{newQuestion.type}</span>
               <span className="bg-black/5 text-foreground/70 px-2 py-1 rounded text-xs font-bold">Part {newQuestion.part}</span>
               <span className="bg-black/5 text-foreground/70 px-2 py-1 rounded text-xs font-bold">{newQuestion.difficulty} Diff</span>
               {newQuestion.pyq_tag && <span className="bg-orange-100 text-orange-700 px-2 py-1 rounded text-xs font-bold">{newQuestion.pyq_tag}</span>}
            </div>

            <div className="p-4 bg-background rounded-xl border border-black/5 shadow-sm text-[#262626] overflow-hidden">
              <div className="w-full break-words whitespace-normal leading-relaxed [&_p]:mb-4 last:[&_p]:mb-0 [&_p:empty]:h-6 [&_ul]:list-disc [&_ul]:ml-6 [&_ul]:mb-4 [&_ol]:list-decimal [&_ol]:ml-6 [&_ol]:mb-4" dangerouslySetInnerHTML={{ __html: sanitizeHtml((newQuestion.content_text || '').replace(/(?:&nbsp;|\u00A0)/g, ' ').replace(/\n/g, '<br/>')) }}></div>
              {questionMediaPreview && (
                <div className="mt-4 rounded-lg overflow-hidden border border-black/10 inline-block max-w-full">
                  <img src={questionMediaPreview} alt="Question Media" className="max-h-64 object-contain" />
                </div>
              )}
            </div>

            {(newQuestion.type === 'MCQ' || newQuestion.type === 'MSQ' || newQuestion.type === 'NAT') && (
              <div className="space-y-3">
                <Label className="text-sm font-semibold">{newQuestion.type === 'NAT' ? 'Acceptable Answers' : 'Options Preview'}</Label>
                {options.map((opt, idx) => (
                  <div key={idx} className={`flex items-start gap-3 p-3 rounded-lg border ${opt.is_correct ? 'border-green-500 bg-green-50' : 'border-black/10 bg-white'}`}>
                    {newQuestion.type !== 'NAT' && (
                      <div className="mt-0.5 shrink-0 w-5 h-5 rounded-full border border-black/20 flex items-center justify-center font-semibold text-xs text-foreground/50">
                        {String.fromCharCode(65 + idx)}
                      </div>
                    )}
                    <div className="flex-1">
                      <p className="text-sm font-medium">{opt.content_text}</p>
                      {(opt.file || opt.media_url) && newQuestion.type !== 'NAT' && (
                        <div className="mt-2 text-xs text-primary flex items-center gap-1"><ImageIcon className="w-3 h-3" /> Image attached</div>
                      )}
                    </div>
                    {opt.is_correct && <CheckCircle2 className="w-5 h-5 text-green-600 shrink-0" />}
                  </div>
                ))}
              </div>
            )}
          </div>

          <DialogFooter className="border-t border-black/5 pt-4">
            <Button variant="outline" onClick={() => setPreviewOpen(false)} disabled={savingNew}>Continue Editing</Button>
            <Button onClick={confirmAndSave} disabled={savingNew} className="bg-primary hover:bg-primary/90 gap-2">
              {savingNew ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
              {savingNew ? "Saving..." : "Confirm & Save"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* BULK UPLOAD PREVIEW MODAL */}
      <Dialog open={bulkPreviewOpen} onOpenChange={(open) => { if (!open) clearBulkState(); }}>
        <DialogContent className="max-w-[95vw] w-[95vw] h-[90vh] flex flex-col p-0 overflow-hidden shadow-2xl rounded-2xl">
          <DialogHeader className="p-6 border-b border-black/5 shrink-0">
            <DialogTitle className="flex items-center gap-2"><Upload className="w-5 h-5 text-primary" /> Bulk Upload Preview</DialogTitle>
            <DialogDescription>Review the parsed questions. Select questions to approve or reject them.</DialogDescription>
            
            {/* Filters & Bulk Actions */}
            <div className="flex flex-col gap-4 pt-4 border-t mt-4 border-black/5">
              <div className="flex flex-col md:flex-row justify-between gap-4">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-sm text-foreground/50 mr-2">Filter:</span>
                  {['ALL', 'MCQ', 'MSQ', 'NAT', 'SUBJECTIVE'].map(type => (
                    <button
                      key={type}
                      onClick={() => setBulkFilterType(type)}
                      className={`px-3 py-1 text-xs font-bold rounded-full border transition-colors ${bulkFilterType === type ? 'bg-primary text-white border-primary' : 'bg-white border-black/10 text-foreground/70 hover:bg-black/5'}`}
                    >
                      {type}
                    </button>
                  ))}
                </div>
                
                <div className="flex items-center gap-2">
                  <span className="text-sm text-foreground/50 mr-2">{bulkSelectedIds.length} selected</span>
                  <Button size="sm" variant="outline" onClick={() => setBulkSelectedIds(bulkSelectedIds.length === filteredBulkQuestions.length ? [] : filteredBulkQuestions.map(q => q._tempId))}>
                    {bulkSelectedIds.length === filteredBulkQuestions.length ? 'Deselect All' : 'Select All'}
                  </Button>
                  <Button size="sm" onClick={() => handleBulkAction('approved')} disabled={bulkSelectedIds.length === 0} className="bg-green-600 hover:bg-green-700 text-white">
                    Approve Selected
                  </Button>
                  <Button size="sm" variant="destructive" onClick={() => handleBulkAction('rejected')} disabled={bulkSelectedIds.length === 0}>
                    Reject Selected
                  </Button>
                </div>
              </div>

              {/* Global Duplicate Actions */}
              {bulkQuestions.some(q => q.is_duplicate) && (
                <div className="flex items-center gap-2 border-t pt-3 border-black/5 flex-wrap">
                  <span className="text-xs text-foreground/60 font-semibold bg-amber-50 text-amber-800 border border-amber-200 px-2.5 py-1 rounded-md">
                    ⚠️ Duplicate Resolution for All:
                  </span>
                  <Button size="sm" variant="outline" className="text-xs border-amber-200 bg-amber-50/50 hover:bg-amber-50 text-amber-800 h-8" onClick={() => setAllDuplicateActions('skip')}>
                    Skip All
                  </Button>
                  <Button size="sm" variant="outline" className="text-xs border-amber-200 bg-amber-50/50 hover:bg-amber-50 text-amber-800 h-8" onClick={() => setAllDuplicateActions('overwrite')}>
                    Overwrite & Replace All
                  </Button>
                  <Button size="sm" variant="outline" className="text-xs border-amber-200 bg-amber-50/50 hover:bg-amber-50 text-amber-800 h-8" onClick={() => setAllDuplicateActions('create')}>
                    Create Copy All
                  </Button>
                </div>
              )}
            </div>
          </DialogHeader>

          <div className="flex-1 overflow-y-auto p-6 space-y-4">
            {filteredBulkQuestions.map((bq, idx) => (
              <div key={bq._tempId} className={`p-4 rounded-xl border flex gap-4 ${bq.status === 'approved' ? 'border-green-400 bg-green-50/50' : bq.status === 'rejected' ? 'border-red-200 bg-red-50/50 opacity-60' : 'border-black/10 bg-white'}`}>
                <div className="pt-1">
                  <input 
                    type="checkbox" 
                    className="w-4 h-4 text-primary rounded border-black/20 focus:ring-primary accent-primary cursor-pointer"
                    checked={bulkSelectedIds.includes(bq._tempId)}
                    onChange={() => toggleBulkSelection(bq._tempId)}
                  />
                </div>
                <div className="flex-1">
                  <div className="flex justify-between items-start mb-2">
                    <div className="flex gap-2 flex-wrap">
                      <span className="text-xs font-bold bg-primary/10 text-primary px-2 py-1 rounded">Part {bq.part}</span>
                      <span className="text-xs font-bold bg-black/5 text-foreground/70 px-2 py-1 rounded">{bq.type}</span>
                      <span className="text-xs font-bold bg-black/5 text-foreground/70 px-2 py-1 rounded capitalize">{bq.difficulty}</span>
                      {bq.external_id && <span className="text-xs font-mono font-bold bg-slate-100 text-slate-800 px-2 py-1 rounded">{bq.external_id}</span>}
                      {bq.level && <span className="text-xs font-bold bg-blue-50 text-blue-700 border border-blue-200 px-2 py-1 rounded">{bq.level}</span>}
                      {bq.stream && <span className="text-xs font-bold bg-emerald-50 text-emerald-700 border border-emerald-200 px-2 py-1 rounded">{bq.stream}</span>}
                      {bq.question_category && <span className="text-xs font-bold bg-purple-50 text-purple-700 border border-purple-200 px-2 py-1 rounded">{bq.question_category}</span>}
                      {bq._matchType === 'uuid' && <span className="text-xs font-bold bg-amber-100 text-amber-800 px-2 py-1 rounded">UUID Patch</span>}
                      {bq._matchType === 'external_id' && <span className="text-xs font-bold bg-amber-100 text-amber-800 px-2 py-1 rounded">ID Patch</span>}
                      {bq.is_ai_solved && (
                        <span className={`text-xs font-bold px-2 py-1 rounded flex items-center gap-1 ${
                          bq.confidence_score === 'HIGH' ? 'bg-violet-100 text-violet-800 border border-violet-200' :
                          bq.confidence_score === 'MEDIUM' ? 'bg-amber-100 text-amber-800 border border-amber-200' :
                          'bg-red-100 text-red-700 border border-red-200'
                        }`}>
                          <Brain className="w-3 h-3" />
                          🤖 AI-Solved · {bq.confidence_score}
                        </span>
                      )}
                    </div>
                    <div className="flex gap-2 items-center">
                      <Button 
                        size="sm" 
                        variant="outline" 
                        onClick={() => openBulkItemEditor(bq)} 
                        className="h-8 text-xs gap-1.5 border-primary/30 text-primary hover:bg-primary/5 font-bold rounded-lg shadow-sm"
                      >
                        <FileQuestion className="w-3.5 h-3.5" /> Edit Details
                      </Button>
                      <Button size="sm" variant={bq.status === 'approved' ? 'default' : 'outline'} className={bq.status === 'approved' ? 'bg-green-600 hover:bg-green-700' : ''} onClick={() => toggleBulkStatus(bq._tempId, 'approved')}>
                        Approve
                      </Button>
                      <Button size="sm" variant={bq.status === 'rejected' ? 'destructive' : 'outline'} onClick={() => toggleBulkStatus(bq._tempId, 'rejected')}>
                        Reject
                      </Button>
                    </div>
                  </div>
                  
                  <div className="mt-2 space-y-1">
                    <Label className="text-[10px] font-semibold text-foreground/40">Question Text (Editable)</Label>
                    <Textarea 
                      value={bq.content_text} 
                      onChange={(e) => {
                        const val = e.target.value;
                        setBulkQuestions(prev => prev.map(q => q._tempId === bq._tempId ? { ...q, content_text: val } : q));
                      }}
                      className="text-sm font-medium w-full min-h-[60px] bg-background border border-black/10 rounded-xl p-2.5 focus:ring-1 focus:ring-primary focus:border-primary"
                    />
                  </div>

                  {/* AI Explanation & Confidence Warning */}
                  {bq.is_ai_solved && (
                    <div className="mt-2 space-y-2">
                      {/* Confidence warning banner for LOW/MEDIUM */}
                      {(bq.confidence_score === 'LOW' || bq.confidence_score === 'MEDIUM') && (
                        <div className={`text-xs rounded-lg p-2.5 flex items-start gap-2 ${
                          bq.confidence_score === 'LOW' 
                            ? 'border border-red-200 bg-red-50 text-red-800' 
                            : 'border border-amber-200 bg-amber-50 text-amber-800'
                        }`}>
                          <AlertTriangle className={`w-3.5 h-3.5 mt-0.5 shrink-0 ${bq.confidence_score === 'LOW' ? 'text-red-600' : 'text-amber-600'}`} />
                          <div>
                            <span className="font-bold">
                              {bq.confidence_score === 'LOW' ? '⚠️ Low Confidence — Human Review Needed' : '⚡ Medium Confidence — Verify Answer'}
                            </span>
                            <p className="mt-0.5 text-[10px] leading-relaxed opacity-80">
                              {bq.confidence_score === 'LOW' 
                                ? 'Gemini is uncertain about this answer. Please verify the correct option manually before approving.'
                                : 'Gemini is fairly confident but not 100% sure. Consider double-checking the selected answer.'}
                            </p>
                          </div>
                        </div>
                      )}
                      
                      {/* Collapsible explanation */}
                      {bq.explanation && (
                        <details className="text-xs border border-violet-200 bg-violet-50/50 rounded-lg overflow-hidden group">
                          <summary className="cursor-pointer p-2 font-bold text-violet-800 hover:bg-violet-50 transition-colors flex items-center gap-1.5 select-none">
                            <Brain className="w-3 h-3 text-violet-600" />
                            AI Reasoning Explanation
                          </summary>
                          <div className="p-3 pt-0 text-[11px] text-violet-900/80 leading-relaxed whitespace-pre-wrap border-t border-violet-200/60">
                            {bq.explanation}
                          </div>
                        </details>
                      )}
                    </div>
                  )}

                  {/* Duplicate warning and conflict resolution selection */}
                  {bq.is_duplicate && (
                    <div className="mt-2 text-xs border border-amber-200 bg-amber-50 text-amber-800 rounded-lg p-3 space-y-2">
                      <div className="flex items-center gap-1.5 font-semibold">
                        <span>⚠️ Existing duplicate detected in repository.</span>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="text-foreground/60">Resolve conflict:</span>
                        <select
                          value={bq.duplicate_action}
                          onChange={(e) => updateDuplicateAction(bq._tempId, e.target.value as any)}
                          className="bg-white border border-amber-300 rounded px-2 py-0.5 text-xs text-foreground/80 outline-none focus:ring-1 focus:ring-amber-500 font-medium cursor-pointer"
                        >
                          <option value="skip">Skip Import</option>
                          <option value="overwrite">Overwrite & Replace</option>
                          <option value="create">Create New Copy</option>
                        </select>
                      </div>
                    </div>
                  )}
                  
                  {/* Inline Question Image Preview & Warning */}
                  {bq.media_filename && (
                    <div className="mt-2">
                      {bq.media_exists && bulkImagesPreviewMap.has(bq.media_filename) ? (
                        <div className="inline-block border rounded-lg overflow-hidden bg-background">
                          <img 
                            src={bulkImagesPreviewMap.get(bq.media_filename)} 
                            alt="Question Image Preview" 
                            className="max-h-32 object-contain" 
                          />
                        </div>
                      ) : bq.media_exists ? (
                        <div className="text-xs text-foreground/40">Loading image...</div>
                      ) : (
                        <div className="text-xs font-semibold text-red-500 bg-red-50 border border-red-100 rounded-lg p-2 flex items-center gap-1.5 w-fit">
                          <span>⚠️ Missing question image file:</span>
                          <code className="bg-red-100 px-1 py-0.5 rounded font-mono">{bq.media_filename}</code>
                        </div>
                      )}
                    </div>
                  )}

                  {/* Options List with Option Images & Warnings */}
                  {bq.options && bq.options.length > 0 && (
                    <div className="mt-3 pl-4 border-l-2 border-black/10 space-y-2">
                      {bq.options.map((opt: any, oIdx: number) => (
                        <div key={oIdx} className="text-xs space-y-1">
                          <div className="flex items-center gap-2 w-full">
                            {opt.is_correct ? <CheckCircle2 className="w-3.5 h-3.5 text-green-600 shrink-0" /> : <div className="w-3.5 h-3.5 shrink-0 border rounded-full border-black/20" />}
                            <Input
                              value={opt.content_text}
                              onChange={(e) => {
                                const val = e.target.value;
                                setBulkQuestions(prev => prev.map(q => {
                                  if (q._tempId !== bq._tempId) return q;
                                  const newOpts = [...q.options];
                                  newOpts[oIdx] = { ...newOpts[oIdx], content_text: val };
                                  return { ...q, options: newOpts };
                                }));
                              }}
                              className="h-8 text-xs bg-background border border-black/10 rounded-lg px-2.5 py-1 w-full"
                            />
                            {opt.media_filename && !opt.media_exists && (
                              <span className="text-[10px] font-semibold text-red-500 bg-red-50 px-1.5 py-0.5 rounded border border-red-100 font-mono ml-2 shrink-0">
                                ⚠️ Missing image: {opt.media_filename}
                              </span>
                            )}
                          </div>
                          {opt.media_filename && opt.media_exists && bulkImagesPreviewMap.has(opt.media_filename) && (
                            <div className="pl-5">
                              <div className="inline-block border rounded-md overflow-hidden bg-background">
                                <img 
                                  src={bulkImagesPreviewMap.get(opt.media_filename)} 
                                  alt="Option Image Preview" 
                                  className="max-h-20 object-contain" 
                                />
                              </div>
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            ))}
          </div>

          <DialogFooter className="p-6 border-t border-black/5 shrink-0 flex items-center justify-end gap-2">
             <Button variant="outline" onClick={clearBulkState} disabled={isUploadingBulk}>Cancel</Button>
             <Button 
               onClick={saveApprovedBulkQuestions} 
               disabled={
                 isUploadingBulk || 
                 !bulkQuestions.some(q => q.status === 'approved' && q.duplicate_action !== 'skip') ||
                 bulkQuestions.some(q => 
                   q.status === 'approved' && 
                   q.duplicate_action !== 'skip' && 
                   (Boolean(q.media_filename && !q.media_exists) || q.options.some((opt: any) => Boolean(opt.media_filename && !opt.media_exists)))
                 )
               } 
               className="bg-primary hover:bg-primary/90 gap-2"
             >
               {isUploadingBulk && <Loader2 className="w-4 h-4 animate-spin" />}
               Save Approved Questions
             </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* SETTINGS MODAL FOR GEMINI KEY */}
      <Dialog open={showSettings} onOpenChange={setShowSettings}>
        <DialogContent className="sm:max-w-[480px] w-[90vw] flex flex-col p-6 gap-0 shadow-2xl rounded-2xl overflow-hidden">
          <DialogHeader className="mb-4">
            <DialogTitle className="flex items-center gap-2"><Settings className="w-5 h-5 text-primary" /> AI Importer Settings</DialogTitle>
            <DialogDescription>Configure the Google Gemini API key and model selection.</DialogDescription>
          </DialogHeader>
          
          <div className="flex-1 space-y-4 py-2">
            <div className="space-y-2">
              <Label htmlFor="gemini-key">Google Gemini API Key</Label>
              <Input 
                id="gemini-key"
                type="password"
                placeholder="AIzaSy..."
                value={geminiKey}
                onChange={(e) => setGeminiKey(e.target.value)}
              />
              <p className="text-xs text-foreground/40 leading-normal">
                You can obtain a free API key by visiting <a href="https://aistudio.google.com/" target="_blank" rel="noreferrer" className="text-primary hover:underline">Google AI Studio</a>. No billing setup or credit cards are required.
              </p>
            </div>
 
            <div className="space-y-2">
              <Label htmlFor="gemini-model">Gemini Model Selection</Label>
              <Select value={geminiModel} onValueChange={setGeminiModel}>
                <SelectTrigger id="gemini-model">
                  <SelectValue placeholder="Select model" />
                </SelectTrigger>
                <SelectContent className="max-h-52 overflow-y-auto">
                  <SelectItem value="gemini-flash-latest">Gemini Flash Latest (Recommended — Always Active & Free)</SelectItem>
                  <SelectItem value="gemini-pro-latest">Gemini Pro Latest (Best Quality — Free with limits)</SelectItem>
                  <SelectItem value="gemini-3.5-flash">Gemini 3.5 Flash (Newest Release)</SelectItem>
                  <SelectItem value="gemini-2.0-flash">Gemini 2.0 Flash (Fast Alternative)</SelectItem>
                </SelectContent>
              </Select>
            </div>
 
            <div className="pt-2 flex flex-col gap-2">
              <Button 
                type="button" 
                variant="outline" 
                size="sm" 
                onClick={testApiKey} 
                disabled={testingKey}
                className="w-full text-xs"
              >
                {testingKey ? "Testing..." : "Test API Key Connection"}
              </Button>
              {testResult && (
                <div className="text-[11px] p-3 rounded-xl border border-black/5 bg-black/5 leading-relaxed break-words whitespace-pre-wrap font-mono max-h-[150px] overflow-y-auto text-foreground/80 w-full">
                  {testResult}
                </div>
              )}
            </div>
          </div>
 
          <DialogFooter className="border-t border-black/5 pt-4 mt-4">
            <Button variant="outline" onClick={() => setShowSettings(false)}>Cancel</Button>
            <Button onClick={saveGeminiKey} className="bg-primary hover:bg-primary/90">Save Settings</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* AI IMPORTER MODAL */}
      <Dialog open={aiImporterOpen} onOpenChange={setAiImporterOpen}>
        <DialogContent className="max-w-xl shadow-2xl rounded-2xl">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2"><Sparkles className="w-5 h-5 text-primary" /> AI Paper Importer</DialogTitle>
            <DialogDescription>Extract text, options, correct answers, and diagrams automatically using Google Gemini 1.5 Pro.</DialogDescription>
          </DialogHeader>
          
          {!isProcessingAI ? (
            <div className="py-4 space-y-4">
              <div className="space-y-2">
                <Label htmlFor="ai-pyq-tag">PYQ Tag / Exam Label</Label>
                <Input 
                  id="ai-pyq-tag"
                  placeholder="e.g. CEED 2024"
                  value={aiPyqTag}
                  onChange={(e) => setAiPyqTag(e.target.value)}
                />
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label>Question Paper PDF</Label>
                  <div className="border border-dashed border-black/10 rounded-xl p-4 text-center hover:bg-black/5 cursor-pointer relative transition-colors">
                    <input
                      type="file"
                      accept=".pdf"
                      onChange={(e) => handleQuestionPdfChange(e.target.files?.[0] || null)}
                      className="absolute inset-0 opacity-0 cursor-pointer"
                    />
                    <Upload className="w-6 h-6 text-foreground/30 mx-auto mb-2" />
                    <span className="text-xs font-medium block truncate">
                      {questionPdfFile ? questionPdfFile.name : "Select PDF"}
                    </span>
                  </div>
                </div>

                <div className="space-y-2">
                  <Label className={`${autoSolve ? 'text-foreground/30' : ''} transition-colors`}>Answer Key PDF {autoSolve ? '(Optional)' : ''}</Label>
                  <div className={`border border-dashed rounded-xl p-4 text-center relative transition-all ${
                    autoSolve 
                      ? 'border-black/5 bg-black/[0.02] cursor-default opacity-50' 
                      : 'border-black/10 hover:bg-black/5 cursor-pointer'
                  }`}>
                    <input
                      type="file"
                      accept=".pdf"
                      onChange={(e) => setAnswerKeyPdfFile(e.target.files?.[0] || null)}
                      className={`absolute inset-0 opacity-0 ${autoSolve ? 'pointer-events-none' : 'cursor-pointer'}`}
                      disabled={autoSolve}
                    />
                    <Upload className="w-6 h-6 text-foreground/30 mx-auto mb-2" />
                    <span className="text-xs font-medium block truncate">
                      {autoSolve ? 'Not needed' : (answerKeyPdfFile ? answerKeyPdfFile.name : "Select PDF")}
                    </span>
                  </div>
                </div>
              </div>

              {/* Auto-Solve Toggle */}
              <div className="border border-black/5 rounded-xl p-3 space-y-3 bg-gradient-to-r from-violet-50/50 to-blue-50/50">
                <button
                  type="button"
                  onClick={() => {
                    const next = !autoSolve;
                    setAutoSolve(next);
                    if (next) setAnswerKeyPdfFile(null);
                  }}
                  className="w-full flex items-center justify-between gap-3 group"
                >
                  <div className="flex items-center gap-2.5">
                    <div className={`w-8 h-8 rounded-lg flex items-center justify-center transition-all ${
                      autoSolve 
                        ? 'bg-violet-600 text-white shadow-sm shadow-violet-200' 
                        : 'bg-black/5 text-foreground/40'
                    }`}>
                      <Brain className="w-4 h-4" />
                    </div>
                    <div className="text-left">
                      <span className="text-xs font-bold block">Auto-Solve with Gemini AI</span>
                      <span className="text-[10px] text-foreground/50">Let Gemini solve questions when no Answer Key is available</span>
                    </div>
                  </div>
                  <div className={`w-10 h-[22px] rounded-full p-0.5 transition-all ${
                    autoSolve ? 'bg-violet-600' : 'bg-black/10'
                  }`}>
                    <div className={`w-[18px] h-[18px] rounded-full bg-white shadow-sm transition-all ${
                      autoSolve ? 'translate-x-[18px]' : 'translate-x-0'
                    }`} />
                  </div>
                </button>

                {autoSolve && (
                  <div className="flex items-start gap-2 p-2 rounded-lg bg-amber-50 border border-amber-200/60">
                    <AlertTriangle className="w-3.5 h-3.5 text-amber-600 mt-0.5 shrink-0" />
                    <p className="text-[10px] text-amber-800 leading-relaxed">
                      <b>Note:</b> Gemini will reason through each question and provide answers with confidence scores. Low-confidence answers will be flagged for your review before saving.
                    </p>
                  </div>
                )}
              </div>

              {/* Watermark Cleaning Toggle */}
              <button
                type="button"
                onClick={() => setCleanWatermarks(!cleanWatermarks)}
                className="w-full flex items-center justify-between gap-3 border border-black/5 rounded-xl p-3 hover:bg-black/[0.02] transition-colors"
              >
                <div className="flex items-center gap-2.5">
                  <div className={`w-8 h-8 rounded-lg flex items-center justify-center transition-all ${
                    cleanWatermarks 
                      ? 'bg-emerald-600 text-white shadow-sm shadow-emerald-200' 
                      : 'bg-black/5 text-foreground/40'
                  }`}>
                    <Eraser className="w-4 h-4" />
                  </div>
                  <div className="text-left">
                    <span className="text-xs font-bold block">Clean Watermarks</span>
                    <span className="text-[10px] text-foreground/50">Remove light watermarks from page images before AI processing</span>
                  </div>
                </div>
                <div className={`w-10 h-[22px] rounded-full p-0.5 transition-all ${
                  cleanWatermarks ? 'bg-emerald-600' : 'bg-black/10'
                }`}>
                  <div className={`w-[18px] h-[18px] rounded-full bg-white shadow-sm transition-all ${
                    cleanWatermarks ? 'translate-x-[18px]' : 'translate-x-0'
                  }`} />
                </div>
              </button>

              <div className="grid grid-cols-2 gap-4 border-t pt-4 border-black/5">
                <div className="space-y-2">
                  <Label htmlFor="start-page">Start Page to Parse</Label>
                  <Input 
                    id="start-page"
                    type="number"
                    min={1}
                    max={totalPages || 100}
                    value={startPage}
                    onChange={(e) => setStartPage(Math.max(1, parseInt(e.target.value) || 1))}
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="end-page">End Page to Parse {totalPages ? `(of ${totalPages})` : ""}</Label>
                  <Input 
                    id="end-page"
                    type="number"
                    min={startPage}
                    max={totalPages || 100}
                    value={endPage}
                    onChange={(e) => setEndPage(Math.max(startPage, parseInt(e.target.value) || startPage))}
                  />
                </div>
              </div>
              <p className="text-[10px] text-foreground/40 leading-normal">
                💡 <b>Tip:</b> Parsing page ranges (e.g. 5-10 pages at a time) prevents hitting AI response size limits and ensures no questions get missed.
              </p>
            </div>
          ) : (
            <div className="py-8 flex flex-col items-center justify-center space-y-6">
              <div className="relative flex items-center justify-center">
                <Loader2 className="w-10 h-10 animate-spin text-primary absolute opacity-20" />
                <span className="text-xs font-bold text-primary">{aiProcessingProgress}%</span>
              </div>
              
              <div className="w-full space-y-2 px-4">
                <div className="w-full bg-black/5 rounded-full h-2.5 overflow-hidden">
                  <div 
                    className="bg-primary h-full transition-all duration-300 ease-out rounded-full" 
                    style={{ width: `${aiProcessingProgress}%` }}
                  />
                </div>
                <div className="flex justify-between text-[10px] text-foreground/40 font-medium">
                  <span>{aiProcessingStatus}</span>
                  <span>{aiProcessingProgress}%</span>
                </div>
              </div>
              
              <p className="text-xs text-foreground/40 text-center max-w-sm">
                Processing pages in small batches to ensure 100% extraction completeness and crop diagrams accurately. Please keep this modal open.
              </p>
            </div>
          )}

          {!isProcessingAI && (
            <DialogFooter className="border-t border-black/5 pt-4">
              <Button variant="outline" onClick={() => setAiImporterOpen(false)}>Cancel</Button>
              <Button 
                onClick={processAIImporter} 
                disabled={!questionPdfFile || (!autoSolve && !answerKeyPdfFile) || !aiPyqTag}
                className="bg-primary hover:bg-primary/90 gap-2"
              >
                <Sparkles className="w-4 h-4" /> Start Extraction
              </Button>
            </DialogFooter>
          )}
        </DialogContent>
      </Dialog>

      {/* AUDIT RESOLUTION / FIX INVALID QUESTIONS MODAL */}
      <Dialog open={fixModalOpen} onOpenChange={(open) => { if (!open) closeFixModal(); }}>
        <DialogContent className="left-[50%] top-[50%] translate-x-[-50%] translate-y-[-50%] w-[96vw] max-w-[1450px] h-[92vh] flex flex-col p-0 overflow-hidden shadow-2xl rounded-2xl border border-black/10">
          <DialogHeader className="px-6 py-4 border-b border-black/5 shrink-0 bg-red-50/50 flex flex-row items-center justify-between">
            <div>
              <DialogTitle className="flex items-center gap-2 text-base font-bold text-red-950">
                <AlertCircle className="w-5 h-5 text-red-600" /> Audit Resolution: Fix Missing Answers & Duplicates
              </DialogTitle>
              <DialogDescription className="text-xs text-red-800/80 mt-0.5">
                Resolve questions lacking options or correct answers directly, or copy/merge duplicate questions.
              </DialogDescription>
            </div>
            <div className="flex items-center gap-2">
              <span className="text-xs font-bold bg-red-100 border border-red-200 text-red-800 px-3 py-1 rounded-full shadow-sm">
                {invalidQuestionsCount} Flagged Question{invalidQuestionsCount === 1 ? '' : 's'} Left
              </span>
            </div>
          </DialogHeader>

          {/* Modal Main Content (Split view: Flagged Questions List on Left, Editor on Right) */}
          <div className="flex-1 flex flex-col md:flex-row overflow-hidden bg-background/30">
            {/* Left Sidebar: Question List */}
            <div className="w-full md:w-[320px] border-r border-black/5 flex flex-col bg-white shrink-0">
              <div className="p-2 border-b border-black/5 bg-muted/30 flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => {
                    setFixModalTab('invalid');
                    if (flaggedQuestionsList.length > 0) selectQuestionForFix(flaggedQuestionsList[0]);
                  }}
                  className={`flex-1 py-1.5 px-2 text-[11px] font-bold rounded-md transition-all flex items-center justify-center gap-1 ${
                    fixModalTab === 'invalid'
                      ? 'bg-white text-red-950 shadow-sm border border-black/10 ring-1 ring-red-200'
                      : 'text-foreground/60 hover:bg-black/5'
                  }`}
                >
                  <AlertCircle className="w-3.5 h-3.5 text-red-600" /> Missing ({flaggedQuestionsList.length})
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setFixModalTab('duplicate');
                    if (duplicateQuestionsList.length > 0) selectQuestionForFix(duplicateQuestionsList[0]);
                  }}
                  className={`flex-1 py-1.5 px-2 text-[11px] font-bold rounded-md transition-all flex items-center justify-center gap-1 ${
                    fixModalTab === 'duplicate'
                      ? 'bg-white text-amber-950 shadow-sm border border-black/10 ring-1 ring-amber-200'
                      : 'text-foreground/60 hover:bg-black/5'
                  }`}
                >
                  <AlertTriangle className="w-3.5 h-3.5 text-amber-600" /> Duplicates ({duplicateQuestionsList.length})
                </button>
              </div>
              
              <div className="flex-1 overflow-y-auto p-2 space-y-2">
                {(fixModalTab === 'invalid' ? flaggedQuestionsList : duplicateQuestionsList).map((q, index) => {
                  const isSelected = fixSelectedQuestionId === q.id;
                  const hasNoOptions = !q.exam_options || q.exam_options.length === 0;
                  const hasNoCorrect = !hasNoOptions && (q.type === 'MCQ' || q.type === 'MSQ' || q.type === 'NAT') && !q.exam_options?.some((o: any) => o.is_correct);

                  return (
                    <div 
                      key={q.id}
                      onClick={() => selectQuestionForFix(q)}
                      className={`p-3 rounded-xl border text-xs cursor-pointer transition-all ${
                        isSelected 
                          ? 'border-primary bg-primary/5 shadow-sm ring-1 ring-primary/20' 
                          : 'border-black/5 bg-white hover:bg-black/5'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1 mb-1.5">
                        <div className="flex items-center gap-1.5">
                          <span className="font-bold text-[10px] bg-black/5 text-foreground/70 px-1.5 py-0.5 rounded">#{index + 1}</span>
                          <span className="font-bold text-[10px] bg-primary/10 text-primary px-1.5 py-0.5 rounded">Part {q.part}</span>
                          <span className="font-bold text-[10px] bg-black/5 text-foreground/70 px-1.5 py-0.5 rounded">{q.type}</span>
                        </div>
                        {fixModalTab === 'invalid' ? (
                          hasNoOptions ? (
                            <span className="text-[10px] font-bold bg-red-100 text-red-700 px-1.5 py-0.5 rounded border border-red-200">No Options</span>
                          ) : hasNoCorrect ? (
                            <span className="text-[10px] font-bold bg-amber-100 text-amber-800 px-1.5 py-0.5 rounded border border-amber-200">No Answer</span>
                          ) : null
                        ) : (
                          <span className="text-[10px] font-bold bg-amber-100 text-amber-800 px-1.5 py-0.5 rounded border border-amber-200">Duplicate</span>
                        )}
                      </div>
                      <p className="text-[11px] font-medium text-foreground/80 line-clamp-2 leading-relaxed">
                        {normalizeText(q.content_text || '') || "(No text content)"}
                      </p>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Right Pane: Question Editor */}
            {fixSelectedQuestionId ? (
              <div className="flex-1 flex flex-col overflow-y-auto p-5 bg-white space-y-4">
                {isLoadingFixOptions ? (
                  <div className="flex-1 flex items-center justify-center text-muted-foreground py-12">
                    <Loader2 className="w-6 h-6 animate-spin text-primary mr-2" /> Loading question details...
                  </div>
                ) : (
                  <>
                    {/* Header bar inside editor */}
                    <div className="flex items-center justify-between border-b pb-3 border-black/5">
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-bold bg-primary/10 text-primary px-2.5 py-1 rounded-md">Part {fixQuestionData.part}</span>
                        <span className="text-xs font-bold bg-black/5 text-foreground/70 px-2.5 py-1 rounded-md">{fixQuestionData.type}</span>
                        <span className="text-xs text-foreground/50">ID: {fixSelectedQuestionId.substring(0, 8)}...</span>
                      </div>
                      <div className="flex items-center gap-2">
                        <Button 
                          variant="ghost" 
                          size="sm" 
                          onClick={deleteFixQuestion}
                          disabled={isSavingFix}
                          className="text-red-600 hover:text-red-700 hover:bg-red-50 h-7 text-xs gap-1"
                        >
                          <Trash2 className="w-3.5 h-3.5" /> Delete Question
                        </Button>
                      </div>
                    </div>

                    {/* Duplicate Side-by-Side Comparison Card */}
                    {activeFixDuplicateMatch && (
                      <div className="p-4 bg-amber-50/90 border border-amber-300 rounded-2xl space-y-3 shadow-sm animate-in fade-in duration-200">
                        <div className="flex items-center justify-between">
                          <div className="flex items-center gap-2 text-amber-950 font-bold text-xs">
                            <AlertTriangle className="w-4.5 h-4.5 text-amber-600 shrink-0" />
                            <span>⚠️ Duplicate Question Pair Comparison</span>
                          </div>
                          <span className="text-[10px] font-bold bg-amber-200/80 text-amber-900 px-2.5 py-0.5 rounded-full border border-amber-300">
                            Side-by-Side Verification
                          </span>
                        </div>

                        <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
                          {/* Box 1: Currently Selected Item in Editor */}
                          <div className="bg-white p-3 rounded-xl border border-black/10 text-xs space-y-2 flex flex-col justify-between">
                            <div>
                              <div className="flex items-center justify-between border-b pb-1.5 border-black/5 mb-1.5">
                                <span className="font-bold text-primary flex items-center gap-1">
                                  <span>Active Editor Question</span>
                                </span>
                                <span className="text-[10px] font-bold bg-primary/10 text-primary px-2 py-0.5 rounded">
                                  {fixQuestionData.pyq_tag || 'No Tag'}
                                </span>
                              </div>
                              <p className="text-[11px] font-medium text-foreground/80 line-clamp-3 leading-relaxed">
                                {normalizeText(fixQuestionData.content_text || '') || "(No text content)"}
                              </p>
                            </div>
                            <div className="text-[10px] text-muted-foreground flex items-center justify-between pt-2 border-t border-black/5">
                              <span>Current Options: {fixOptions.length}</span>
                              {fixOptions.some(o => o.is_correct) ? (
                                <span className="font-bold text-green-700 flex items-center gap-1">
                                  <CheckCircle2 className="w-3 h-3 text-green-600" /> Has Correct Answer
                                </span>
                              ) : (
                                <span className="font-bold text-red-600">✗ Missing Answer</span>
                              )}
                            </div>
                          </div>

                          {/* Box 2: Existing Duplicate Twin in Database */}
                          <div className="bg-white p-3 rounded-xl border border-amber-300 text-xs space-y-2 shadow-sm flex flex-col justify-between">
                            <div>
                              <div className="flex items-center justify-between border-b pb-1.5 border-black/5 mb-1.5">
                                <span className="font-bold text-amber-900 flex items-center gap-1">
                                  <span>Existing Database Twin</span>
                                </span>
                                <span className="text-[10px] bg-amber-100 text-amber-950 font-bold px-2 py-0.5 rounded border border-amber-300">
                                  {activeFixDuplicateMatch.pyq_tag || 'No Tag'}
                                </span>
                              </div>
                              <p className="text-[11px] font-medium text-foreground/80 line-clamp-3 leading-relaxed mb-2">
                                {normalizeText(activeFixDuplicateMatch.content_text || '')}
                              </p>
                              
                              {/* Saved options preview */}
                              <div className="space-y-1">
                                <span className="text-[10px] font-bold text-foreground/70 block">Saved Options in Twin:</span>
                                {duplicateMatchOptions.length > 0 ? (
                                  <div className="space-y-1 max-h-28 overflow-y-auto pr-1">
                                    {duplicateMatchOptions.map((opt: any, i: number) => (
                                      <div 
                                        key={i} 
                                        className={`p-1.5 rounded text-[10px] border transition-colors ${
                                          opt.is_correct 
                                            ? 'bg-green-50 border-green-400 text-green-950 font-bold flex items-center justify-between' 
                                            : 'bg-black/5 border-black/5 text-foreground/70'
                                        }`}
                                      >
                                        <span className="truncate max-w-[200px]">{opt.content_text || `Option ${i + 1}`}</span>
                                        {opt.is_correct && <CheckCircle2 className="w-3 h-3 text-green-600 shrink-0 ml-1" />}
                                      </div>
                                    ))}
                                  </div>
                                ) : (
                                  <span className="text-[10px] text-amber-800 italic block">(No options loaded)</span>
                                )}
                              </div>
                            </div>
                            <div className="text-[10px] text-muted-foreground flex items-center justify-between pt-2 border-t border-black/5 mt-2">
                              <span>ID: {activeFixDuplicateMatch.id.substring(0, 8)}...</span>
                              <span className="font-semibold text-foreground/70">Part {activeFixDuplicateMatch.part} • {activeFixDuplicateMatch.type}</span>
                            </div>
                          </div>
                        </div>

                        {/* Visual Actions Bar */}
                        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2 pt-2 border-t border-amber-300/60">
                          <p className="text-[11px] text-amber-900/80 leading-normal">
                            🔒 <b>Merge Safety:</b> Copying options will populate the active item while preserving the original twin question intact in the database.
                          </p>
                          <div className="flex items-center gap-2 shrink-0 w-full sm:w-auto justify-end">
                            {duplicateMatchOptions.length > 0 && (
                              <Button
                                size="sm"
                                variant="outline"
                                onClick={() => copyOptionsFromDuplicate(activeFixDuplicateMatch)}
                                className="h-8 text-xs bg-white border-amber-300 hover:bg-amber-100 text-amber-950 font-bold gap-1.5 shadow-sm"
                              >
                                <Copy className="w-3.5 h-3.5 text-amber-700" /> Copy Options into Editor
                              </Button>
                            )}
                            <Button
                              size="sm"
                              variant="destructive"
                              onClick={() => deleteDuplicateQuestionFromBank(activeFixDuplicateMatch.id)}
                              className="h-8 text-xs bg-red-600 hover:bg-red-700 text-white font-bold gap-1.5 shadow-sm"
                            >
                              <Trash2 className="w-3.5 h-3.5" /> Delete Twin ({activeFixDuplicateMatch.pyq_tag || 'Duplicate'})
                            </Button>
                          </div>
                        </div>
                      </div>
                    )}

                    {/* Parameters Row */}
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 bg-muted/20 p-3 rounded-xl border border-black/5">
                      <div>
                        <Label className="text-[10px] text-[#262626]/60 font-semibold">Part</Label>
                        <Select 
                          value={fixQuestionData.part} 
                          onValueChange={(val: any) => {
                            if (val === 'B') {
                              setFixQuestionData({...fixQuestionData, part: val, type: 'SUBJECTIVE'});
                            } else if (val === 'A' && fixQuestionData.type === 'SUBJECTIVE') {
                              setFixQuestionData({...fixQuestionData, part: val, type: 'MCQ'});
                            } else {
                              setFixQuestionData({...fixQuestionData, part: val});
                            }
                          }}
                        >
                          <SelectTrigger className="h-8 text-xs bg-white mt-1"><SelectValue placeholder="Select Part" /></SelectTrigger>
                          <SelectContent>
                            <SelectItem value="A">Part A (Objective)</SelectItem>
                            <SelectItem value="B">Part B (Subjective)</SelectItem>
                          </SelectContent>
                        </Select>
                      </div>

                      <div>
                        <Label className="text-[10px] text-[#262626]/60 font-semibold">Type</Label>
                        <Select 
                          value={fixQuestionData.type} 
                          onValueChange={(val: any) => setFixQuestionData({...fixQuestionData, type: val})}
                          disabled={fixQuestionData.part === 'B'}
                        >
                          <SelectTrigger className="h-8 text-xs bg-white mt-1"><SelectValue placeholder="Select Type" /></SelectTrigger>
                          <SelectContent>
                            {fixQuestionData.part === 'A' ? (
                              <>
                                <SelectItem value="MCQ">MCQ</SelectItem>
                                <SelectItem value="MSQ">MSQ</SelectItem>
                                <SelectItem value="NAT">NAT</SelectItem>
                              </>
                            ) : (
                              <SelectItem value="SUBJECTIVE">Subjective</SelectItem>
                            )}
                          </SelectContent>
                        </Select>
                      </div>

                      <div>
                        <Label className="text-[10px] text-[#262626]/60 font-semibold">Difficulty</Label>
                        <Select 
                          value={fixQuestionData.difficulty} 
                          onValueChange={(val: any) => setFixQuestionData({...fixQuestionData, difficulty: val})}
                        >
                          <SelectTrigger className="h-8 text-xs bg-white mt-1"><SelectValue placeholder="Select Difficulty" /></SelectTrigger>
                          <SelectContent>
                            <SelectItem value="Low">Low</SelectItem>
                            <SelectItem value="Medium">Medium</SelectItem>
                            <SelectItem value="High">High</SelectItem>
                          </SelectContent>
                        </Select>
                      </div>

                      <div>
                        <Label className="text-[10px] text-[#262626]/60 font-semibold">PYQ Tag</Label>
                        <Input 
                          value={fixQuestionData.pyq_tag || ''} 
                          onChange={(e) => setFixQuestionData({...fixQuestionData, pyq_tag: e.target.value})}
                          placeholder="e.g. CEED 2022"
                          className="h-8 text-xs mt-1 bg-white" 
                        />
                      </div>
                    </div>

                    {/* Question Content & Media */}
                    <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
                      <div className="lg:col-span-2">
                        <Label className="text-xs text-[#262626]/60 font-semibold mb-1 block">Question Content</Label>
                        <div className="bg-white rounded-md border border-black/10 overflow-hidden">
                          <ReactQuill 
                            theme="snow" 
                            value={fixQuestionData.content_text} 
                            onChange={(content) => setFixQuestionData({...fixQuestionData, content_text: content})}
                            placeholder="Enter the question text here..."
                            className="h-[80px] mb-[45px]"
                            modules={{
                              toolbar: [
                                ['bold', 'italic', 'underline'],
                                [{'list': 'bullet'}, {'list': 'ordered'}],
                              ],
                            }}
                          />
                        </div>
                      </div>

                      <div className="lg:col-span-1">
                        <Label className="text-xs text-[#262626]/60 font-semibold mb-1 block">Question Media (Optional)</Label>
                        <div className="border border-dashed border-black/10 rounded-xl p-3 flex flex-col items-center justify-center text-center h-[125px] relative overflow-hidden bg-background/50 hover:bg-background transition-colors mt-0.5">
                          {fixMediaPreview ? (
                            <>
                              <img src={fixMediaPreview} alt="Preview" className="absolute inset-0 w-full h-full object-contain p-2 z-0" />
                              <button onClick={() => { setFixMediaFile(null); setFixMediaPreview(null); setFixQuestionData({...fixQuestionData, media_url: undefined}); }} className="absolute top-2 right-2 bg-white rounded-full p-1 shadow-md hover:bg-red-50 text-red-500 z-10 border">
                                <X className="w-3.5 h-3.5" />
                              </button>
                            </>
                          ) : (
                            <>
                              <ImageIcon className="w-5 h-5 text-foreground/40 mb-1" />
                              <span className="text-[11px] text-foreground/60">Click to upload image</span>
                              <input 
                                type="file" 
                                accept="image/*,video/*" 
                                className="absolute inset-0 opacity-0 cursor-pointer" 
                                onChange={(e) => {
                                  if (e.target.files && e.target.files[0]) {
                                    const file = e.target.files[0];
                                    setFixMediaFile(file);
                                    setFixMediaPreview(URL.createObjectURL(file));
                                  }
                                }} 
                              />
                            </>
                          )}
                        </div>
                      </div>
                    </div>

                    {/* Options & Answers Section */}
                    {(fixQuestionData.type === 'MCQ' || fixQuestionData.type === 'MSQ' || fixQuestionData.type === 'NAT') && (
                      <div className="border border-black/10 rounded-xl p-4 bg-red-50/20">
                        <div className="flex items-center justify-between mb-3">
                          <div>
                            <Label className="text-xs font-bold uppercase tracking-wider text-red-900 block">
                              {fixQuestionData.type === 'NAT' ? "Acceptable Numerical Answers" : "Options & Correct Answer"}
                            </Label>
                            <p className="text-[10px] text-red-700/70">
                              {fixQuestionData.type === 'MCQ' ? "Check the radio button for the single correct answer." : fixQuestionData.type === 'MSQ' ? "Check boxes for all correct options." : "Provide acceptable numerical values."}
                            </p>
                          </div>
                          <Button size="sm" variant="outline" onClick={addFixOption} className="h-7 gap-1 bg-white border-black/10 hover:bg-muted text-[11px] font-semibold">
                            <PlusCircle className="w-3.5 h-3.5 text-primary" /> 
                            {fixQuestionData.type === 'NAT' ? "Add Answer" : "Add Option"}
                          </Button>
                        </div>

                        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                          {fixOptions.map((opt, idx) => (
                            <div key={idx} className={`flex items-start gap-2 p-2.5 rounded-lg border transition-all ${opt.is_correct ? 'border-green-400 bg-green-50/60 shadow-sm ring-1 ring-green-400/30' : 'border-black/10 bg-white'}`}>
                              {/* Correct Checkbox (Hidden for NAT) */}
                              {fixQuestionData.type !== 'NAT' && (
                                <button 
                                  type="button"
                                  onClick={() => {
                                    if (fixQuestionData.type === 'MCQ') {
                                      const newOpts = fixOptions.map((o, i) => ({ ...o, is_correct: i === idx ? !o.is_correct : false }));
                                      setFixOptions(newOpts);
                                    } else {
                                      updateFixOption(idx, 'is_correct', !opt.is_correct);
                                    }
                                  }}
                                  className={`mt-1.5 shrink-0 w-4 h-4 rounded-full border flex items-center justify-center transition-colors ${opt.is_correct ? 'bg-green-600 border-green-600 text-white' : 'border-black/20 text-transparent hover:border-black/40'}`}
                                >
                                  <CheckCircle2 className="w-3.5 h-3.5" />
                                </button>
                              )}
                              
                              {fixQuestionData.type === 'NAT' && (
                                <div className="mt-1.5 shrink-0 w-4 h-4 rounded-full bg-green-600 text-white flex items-center justify-center">
                                  <CheckCircle2 className="w-3.5 h-3.5" />
                                </div>
                              )}

                              <div className="flex-1 space-y-1.5">
                                <Input 
                                  value={opt.content_text} 
                                  onChange={(e) => updateFixOption(idx, 'content_text', e.target.value)} 
                                  placeholder={fixQuestionData.type === 'NAT' ? `Numerical Answer ${idx + 1}` : `Option ${idx + 1}...`}
                                  className="h-8 bg-white text-xs font-medium"
                                />

                                {fixQuestionData.type !== 'NAT' && (
                                  <div className="flex items-center gap-2">
                                    {opt.media_url || opt.file ? (
                                      <div className="flex items-center gap-1 bg-black/5 px-2 py-0.5 rounded text-[10px]">
                                        <ImageIcon className="w-3 h-3 text-primary" />
                                        <span className="truncate max-w-[100px]">{opt.file ? opt.file.name : "Image attached"}</span>
                                        <button type="button" onClick={() => { updateFixOption(idx, 'media_url', undefined); updateFixOptionFile(idx, null); }} className="text-red-500 hover:text-red-700">
                                          <X className="w-3 h-3" />
                                        </button>
                                      </div>
                                    ) : (
                                      <label className="text-[10px] text-primary font-semibold flex items-center gap-1 cursor-pointer hover:underline">
                                        <ImageIcon className="w-3 h-3" /> Add Option Image
                                        <input type="file" accept="image/*" className="hidden" onChange={(e) => e.target.files?.[0] && updateFixOptionFile(idx, e.target.files[0])} />
                                      </label>
                                    )}
                                  </div>
                                )}
                              </div>

                              <button type="button" onClick={() => removeFixOption(idx)} className="mt-1 text-foreground/40 hover:text-red-600 p-1">
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </>
                )}
              </div>
            ) : (
              <div className="flex-1 flex items-center justify-center p-8 text-center text-muted-foreground bg-white">
                <div className="space-y-3 max-w-sm">
                  <CheckCircle2 className="w-12 h-12 text-green-500 mx-auto animate-bounce" />
                  <h3 className="text-base font-bold text-foreground">All missing answers resolved!</h3>
                  <p className="text-xs text-muted-foreground">Every question in your repository now has complete options and correct answers assigned.</p>
                  <Button onClick={closeFixModal} className="mt-2 bg-green-600 hover:bg-green-700 text-white">Done</Button>
                </div>
              </div>
            )}
          </div>

          {/* Modal Footer */}
          <DialogFooter className="px-6 py-3 border-t border-black/5 shrink-0 bg-white flex items-center justify-between">
            <Button variant="outline" size="sm" onClick={closeFixModal}>
              Close
            </Button>

            {fixSelectedQuestionId && (
              <div className="flex items-center gap-2">
                <Button 
                  variant="default" 
                  size="sm" 
                  onClick={saveFixAndResolve} 
                  disabled={isSavingFix}
                  className="bg-green-600 hover:bg-green-700 text-white font-bold h-9 px-4 gap-1.5 shadow-sm"
                >
                  {isSavingFix ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle2 className="w-4 h-4" />} Save & Resolve
                </Button>
              </div>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* BULK ITEM FULL-SCREEN EDITOR MODAL */}
      <Dialog open={bulkEditingItem !== null} onOpenChange={(open) => { if (!open) closeBulkItemEditor(); }}>
        <DialogContent className="max-w-[95vw] w-[95vw] lg:max-w-[1100px] h-[90vh] flex flex-col p-0 overflow-hidden shadow-2xl rounded-2xl">
          <DialogHeader className="px-6 py-4 border-b border-black/5 shrink-0 bg-primary/5 flex flex-row items-center justify-between">
            <div>
              <DialogTitle className="flex items-center gap-2 text-base font-bold text-primary">
                <FileQuestion className="w-5 h-5 text-primary" /> Edit Parsed Bulk Question
              </DialogTitle>
              <DialogDescription className="text-xs text-foreground/60 mt-0.5">
                Modify categorization, question text, media, options, and correct answers before uploading.
              </DialogDescription>
            </div>
            {bulkEditingItem && (
              <div className="flex items-center gap-2">
                <span className="text-xs font-bold bg-primary/10 text-primary px-3 py-1 rounded-full">
                  Part {bulkEditData.part} • {bulkEditData.type}
                </span>
              </div>
            )}
          </DialogHeader>

          {/* Dialog Body */}
          {bulkEditingItem && (
            <div className="flex-1 flex flex-col overflow-y-auto p-6 bg-white space-y-4">
              {/* Parameters Row */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 bg-muted/20 p-3 rounded-xl border border-black/5">
                <div>
                  <Label className="text-[10px] text-[#262626]/60 font-semibold">Part</Label>
                  <Select 
                    value={bulkEditData.part} 
                    onValueChange={(val: any) => {
                      if (val === 'B') {
                        setBulkEditData({...bulkEditData, part: val, type: 'SUBJECTIVE'});
                      } else if (val === 'A' && bulkEditData.type === 'SUBJECTIVE') {
                        setBulkEditData({...bulkEditData, part: val, type: 'MCQ'});
                      } else {
                        setBulkEditData({...bulkEditData, part: val});
                      }
                    }}
                  >
                    <SelectTrigger className="h-8 text-xs bg-white mt-1"><SelectValue placeholder="Select Part" /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="A">Part A (Objective)</SelectItem>
                      <SelectItem value="B">Part B (Subjective)</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                <div>
                  <Label className="text-[10px] text-[#262626]/60 font-semibold">Type</Label>
                  <Select 
                    value={bulkEditData.type} 
                    onValueChange={(val: any) => setBulkEditData({...bulkEditData, type: val})}
                    disabled={bulkEditData.part === 'B'}
                  >
                    <SelectTrigger className="h-8 text-xs bg-white mt-1"><SelectValue placeholder="Select Type" /></SelectTrigger>
                    <SelectContent>
                      {bulkEditData.part === 'A' ? (
                        <>
                          <SelectItem value="MCQ">MCQ</SelectItem>
                          <SelectItem value="MSQ">MSQ</SelectItem>
                          <SelectItem value="NAT">NAT</SelectItem>
                        </>
                      ) : (
                        <SelectItem value="SUBJECTIVE">Subjective</SelectItem>
                      )}
                    </SelectContent>
                  </Select>
                </div>

                <div>
                  <Label className="text-[10px] text-[#262626]/60 font-semibold">Difficulty</Label>
                  <Select 
                    value={bulkEditData.difficulty} 
                    onValueChange={(val: any) => setBulkEditData({...bulkEditData, difficulty: val})}
                  >
                    <SelectTrigger className="h-8 text-xs bg-white mt-1"><SelectValue placeholder="Select Difficulty" /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="Low">Low</SelectItem>
                      <SelectItem value="Medium">Medium</SelectItem>
                      <SelectItem value="High">High</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                <div>
                  <Label className="text-[10px] text-[#262626]/60 font-semibold">PYQ Tag</Label>
                  <Input 
                    value={bulkEditData.pyq_tag || ''} 
                    onChange={(e) => setBulkEditData({...bulkEditData, pyq_tag: e.target.value})}
                    placeholder="e.g. CEED 2023"
                    className="h-8 text-xs mt-1 bg-white" 
                  />
                </div>
              </div>

              {/* Topics / Tags Row */}
              <div>
                <Label className="text-xs text-[#262626]/60 font-semibold mb-1 block">Topics / Tags</Label>
                <div className="flex flex-wrap gap-1 p-1.5 bg-white rounded-lg border border-black/10 min-h-[36px]">
                  {bulkEditTopics.map((tag) => (
                    <span key={tag} className="inline-flex items-center gap-0.5 bg-primary/10 text-primary text-[10px] px-2 py-0.5 rounded-md font-semibold border border-primary/20">
                      {tag}
                      <button type="button" onClick={() => removeBulkEditTopicTag(tag)} className="text-primary/70 hover:text-primary p-0.5">
                        <X className="w-2.5 h-2.5" />
                      </button>
                    </span>
                  ))}
                  <input
                    type="text"
                    placeholder="Type tag & press Enter or comma..."
                    value={bulkEditCurrentTopicInput}
                    onChange={(e) => setBulkEditCurrentTopicInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ',') {
                        e.preventDefault();
                        addBulkEditTopicTag(bulkEditCurrentTopicInput);
                      }
                    }}
                    onBlur={() => { if (bulkEditCurrentTopicInput.trim()) addBulkEditTopicTag(bulkEditCurrentTopicInput); }}
                    className="flex-1 bg-transparent border-0 outline-none text-xs px-1 min-w-[120px] h-6"
                  />
                </div>
              </div>

              {/* Question Content & Media */}
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
                <div className="lg:col-span-2">
                  <Label className="text-xs text-[#262626]/60 font-semibold mb-1 block">Question Content</Label>
                  <Textarea 
                    value={bulkEditData.content_text} 
                    onChange={(e) => setBulkEditData({...bulkEditData, content_text: e.target.value})}
                    placeholder="Enter question content text..."
                    className="h-[120px] text-sm font-medium bg-white border border-black/10 rounded-xl p-3"
                  />
                </div>

                <div className="lg:col-span-1">
                  <Label className="text-xs text-[#262626]/60 font-semibold mb-1 block">Question Media (Image)</Label>
                  <div className="border border-dashed border-black/10 rounded-xl p-3 flex flex-col items-center justify-center text-center h-[120px] relative overflow-hidden bg-background/50 hover:bg-background transition-colors">
                    {bulkEditMediaPreview ? (
                      <>
                        <img src={bulkEditMediaPreview} alt="Question Media Preview" className="absolute inset-0 w-full h-full object-contain p-2 z-0" />
                        <button 
                          onClick={() => {
                            setBulkEditMediaFile(null);
                            setBulkEditMediaPreview(null);
                            setBulkEditData({...bulkEditData, media_filename: undefined, media_exists: false});
                          }} 
                          className="absolute top-2 right-2 bg-white rounded-full p-1 shadow-md hover:bg-red-50 text-red-500 z-10 border"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </>
                    ) : (
                      <>
                        <ImageIcon className="w-5 h-5 text-foreground/40 mb-1" />
                        <span className="text-[11px] text-foreground/60">Upload Question Image</span>
                        <input 
                          type="file" 
                          accept="image/*" 
                          className="absolute inset-0 opacity-0 cursor-pointer"
                          onChange={(e) => {
                            if (e.target.files && e.target.files[0]) {
                              const file = e.target.files[0];
                              setBulkEditMediaFile(file);
                              setBulkEditMediaPreview(URL.createObjectURL(file));
                            }
                          }}
                        />
                      </>
                    )}
                  </div>
                </div>
              </div>

              {/* Options & Answers Section */}
              {(bulkEditData.type === 'MCQ' || bulkEditData.type === 'MSQ' || bulkEditData.type === 'NAT') && (
                <div className="border border-black/10 rounded-xl p-4 bg-muted/20 space-y-3">
                  <div className="flex items-center justify-between">
                    <div>
                      <Label className="text-xs font-bold uppercase tracking-wider text-foreground/70 block">
                        {bulkEditData.type === 'NAT' ? "Acceptable Numerical Answers" : "Options & Correct Answer"}
                      </Label>
                      <p className="text-[10px] text-foreground/50">
                        {bulkEditData.type === 'MCQ' ? "Check the radio button for the single correct answer." : bulkEditData.type === 'MSQ' ? "Check boxes for all correct options." : "Provide acceptable numerical values."}
                      </p>
                    </div>
                    <Button size="sm" variant="outline" onClick={addBulkEditOption} className="h-7 gap-1 bg-white border-black/10 hover:bg-muted text-[11px] font-semibold">
                      <PlusCircle className="w-3.5 h-3.5 text-primary" /> 
                      {bulkEditData.type === 'NAT' ? "Add Answer" : "Add Option"}
                    </Button>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    {bulkEditOptions.map((opt, idx) => (
                      <div key={idx} className={`flex items-start gap-2 p-2.5 rounded-lg border transition-all ${opt.is_correct ? 'border-green-400 bg-green-50/60 shadow-sm' : 'border-black/10 bg-white'}`}>
                        {/* Correct Checkbox / Toggle */}
                        {bulkEditData.type !== 'NAT' && (
                          <button 
                            type="button"
                            onClick={() => {
                              if (bulkEditData.type === 'MCQ') {
                                const newOpts = bulkEditOptions.map((o, i) => ({ ...o, is_correct: i === idx ? !o.is_correct : false }));
                                setBulkEditOptions(newOpts);
                              } else {
                                updateBulkEditOption(idx, 'is_correct', !opt.is_correct);
                              }
                            }}
                            className={`mt-1.5 shrink-0 w-4 h-4 rounded-full border flex items-center justify-center transition-colors ${opt.is_correct ? 'bg-green-600 border-green-600 text-white' : 'border-black/20 text-transparent hover:border-black/40'}`}
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                        
                        {bulkEditData.type === 'NAT' && (
                          <div className="mt-1.5 shrink-0 w-4 h-4 rounded-full bg-green-600 text-white flex items-center justify-center">
                            <CheckCircle2 className="w-3.5 h-3.5" />
                          </div>
                        )}

                        <div className="flex-1 space-y-1.5">
                          <Input 
                            value={opt.content_text} 
                            onChange={(e) => updateBulkEditOption(idx, 'content_text', e.target.value)} 
                            placeholder={bulkEditData.type === 'NAT' ? `Numerical Answer ${idx + 1}` : `Option ${idx + 1}...`}
                            className="h-8 bg-white text-xs font-medium"
                          />

                          {/* Option image upload / preview */}
                          {bulkEditData.type !== 'NAT' && (
                            <div className="flex items-center gap-2">
                              {opt.media_filename && opt.media_exists && bulkImagesPreviewMap.has(opt.media_filename) ? (
                                <div className="flex items-center gap-1 bg-black/5 px-2 py-0.5 rounded text-[10px]">
                                  <ImageIcon className="w-3 h-3 text-primary" />
                                  <span className="truncate max-w-[100px]">{opt.media_filename}</span>
                                </div>
                              ) : opt.file ? (
                                <div className="flex items-center gap-1 bg-black/5 px-2 py-0.5 rounded text-[10px]">
                                  <ImageIcon className="w-3 h-3 text-primary" />
                                  <span className="truncate max-w-[100px]">{opt.file.name}</span>
                                  <button type="button" onClick={() => updateBulkEditOption(idx, 'file', null)} className="text-red-500 hover:text-red-700">
                                    <X className="w-3 h-3" />
                                  </button>
                                </div>
                              ) : (
                                <label className="text-[10px] text-primary font-semibold flex items-center gap-1 cursor-pointer hover:underline">
                                  <ImageIcon className="w-3 h-3" /> Attach Image
                                  <input 
                                    type="file" 
                                    accept="image/*" 
                                    className="hidden" 
                                    onChange={(e) => {
                                      if (e.target.files && e.target.files[0]) {
                                        updateBulkEditOption(idx, 'file', e.target.files[0]);
                                      }
                                    }} 
                                  />
                                </label>
                              )}
                            </div>
                          )}
                        </div>

                        <button type="button" onClick={() => removeBulkEditOption(idx)} className="mt-1 text-foreground/40 hover:text-red-600 p-1">
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Dialog Footer */}
          <DialogFooter className="px-6 py-3 border-t border-black/5 shrink-0 bg-white flex items-center justify-between">
            <Button variant="outline" size="sm" onClick={closeBulkItemEditor}>
              Cancel
            </Button>
            <Button 
              size="sm" 
              onClick={saveBulkItemEdits}
              className="bg-primary hover:bg-primary/90 text-white font-bold h-9 px-4 gap-1.5 shadow-sm"
            >
              <CheckCircle2 className="w-4 h-4" /> Save Item Changes
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
