import { supabase } from "@/lib/supabaseClient";

export interface RubricMarks {
  critical_thinking: number | string;
  ideation: number | string;
  storytelling: number | string;
  conceptualisation: number | string;
  representation: number | string;
}

export interface EvaluationResult {
  rubric_marks: RubricMarks;
  marks_awarded: number;
  mentor_comments: string;
  mentor_improvements: string;
  word_count: number;
}

export interface AISettings {
  provider: "openai" | "gemini";
  openaiKey: string;
  openaiModel: string;
  geminiKey: string;
  geminiModel: string;
}

/**
 * Fetch AI configuration from system_settings (OpenAI & Gemini)
 */
export async function getAISettings(): Promise<AISettings> {
  let openaiKey = "";
  let openaiModel = "gpt-4o-mini";
  let geminiKey = "";
  let geminiModel = "gemini-flash-latest";
  let provider: "openai" | "gemini" = "openai";

  // 1. Fetch persistent system_settings from DB as baseline
  try {
    const { data } = await supabase
      .from("system_settings")
      .select("key, value");

    const dbOpenai = data?.find(d => d.key === "openai_api_key")?.value;
    if (dbOpenai) openaiKey = dbOpenai;
    const dbOpenaiModel = data?.find(d => d.key === "openai_api_model")?.value;
    if (dbOpenaiModel) openaiModel = dbOpenaiModel;
    const dbGemini = data?.find(d => d.key === "gemini_api_key")?.value;
    if (dbGemini) geminiKey = dbGemini;
    const dbGeminiModel = data?.find(d => d.key === "gemini_api_model")?.value;
    if (dbGeminiModel) geminiModel = dbGeminiModel;

    const explicitProvider = data?.find(d => d.key === "ai_evaluation_provider")?.value as "openai" | "gemini" | undefined;
    if (explicitProvider) provider = explicitProvider;
  } catch (err) {
    console.warn("Could not read settings from DB, using cached/default settings:", err);
  }

  // 2. Layer localStorage on top: Active admin session settings MUST take precedence over DB
  try {
    if (typeof window !== "undefined") {
      const localProvider = localStorage.getItem("df_ai_provider") as "openai" | "gemini" | null;
      if (localProvider) provider = localProvider;
      const localOpenaiKey = localStorage.getItem("df_openai_api_key");
      if (localOpenaiKey) openaiKey = localOpenaiKey;
      const localOpenaiModel = localStorage.getItem("df_openai_api_model");
      if (localOpenaiModel) openaiModel = localOpenaiModel;
      const localGeminiKey = localStorage.getItem("df_gemini_api_key");
      if (localGeminiKey) geminiKey = localGeminiKey;
      const localGeminiModel = localStorage.getItem("df_gemini_api_model");
      if (localGeminiModel) geminiModel = localGeminiModel;
    }
  } catch (e) {}

  if (geminiModel.startsWith("gemini-1.5") || geminiModel === "gemini-2.5-flash") {
    geminiModel = "gemini-flash-latest";
  }

  return {
    provider,
    openaiKey,
    openaiModel,
    geminiKey,
    geminiModel
  };
}

/**
 * Fetch Gemini API configurations from system_settings (legacy wrapper)
 */
export async function getGeminiSettings(): Promise<{ apiKey: string; model: string }> {
  try {
    const { data } = await supabase
      .from("system_settings")
      .select("key, value");

    const apiKey = data?.find(d => d.key === "gemini_api_key")?.value || "";
    let model = data?.find(d => d.key === "gemini_api_model")?.value || "gemini-flash-latest";

    if (model.startsWith("gemini-1.5") || model === "gemini-2.5-flash") {
      model = "gemini-flash-latest";
    }

    return { apiKey, model };
  } catch (err) {
    console.error("Failed to fetch Gemini settings:", err);
    return { apiKey: "", model: "gemini-flash-latest" };
  }
}

/**
 * Fast asynchronous Blob to Base64 using native browser FileReader (C++ engine)
 */
function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const res = (reader.result as string) || "";
      const base64 = res.split(",")[1] || "";
      resolve(base64);
    };
    reader.onerror = reject;
    reader.readAsDataURL(blob);
  });
}

/**
 * Downscale and compress image to max 1200px dimension at 0.8 JPEG quality.
 * Shrinks 5MB-10MB mobile sketch uploads to ~100KB-180KB, reducing base64
 * upload payload by 98% and speeding up Gemini inference by 5x-10x.
 */
async function optimizeImageForGemini(url: string, maxDim = 1200, quality = 0.8): Promise<{ mimeType: string; data: string } | null> {
  try {
    if (url.startsWith("data:")) {
      const parts = url.split(",");
      const mimeMatch = parts[0].match(/:(.*?);/);
      const mimeType = mimeMatch ? mimeMatch[1] : "image/jpeg";
      return { mimeType, data: parts[1] };
    }

    // Try canvas downscaling first if in browser environment
    if (typeof window !== "undefined" && typeof Image !== "undefined") {
      try {
        const compressed = await new Promise<{ mimeType: string; data: string } | null>((resolve) => {
          const img = new Image();
          img.crossOrigin = "anonymous";
          const timer = setTimeout(() => resolve(null), 3500); // 3.5s timeout guard

          img.onload = () => {
            clearTimeout(timer);
            try {
              let { width, height } = img;
              if (width > maxDim || height > maxDim) {
                if (width > height) {
                  height = Math.round((height * maxDim) / width);
                  width = maxDim;
                } else {
                  width = Math.round((width * maxDim) / height);
                  height = maxDim;
                }
              }
              const canvas = document.createElement("canvas");
              canvas.width = width;
              canvas.height = height;
              const ctx = canvas.getContext("2d");
              if (!ctx) {
                resolve(null);
                return;
              }
              ctx.drawImage(img, 0, 0, width, height);
              const dataUrl = canvas.toDataURL("image/jpeg", quality);
              const base64Data = dataUrl.split(",")[1] || "";
              resolve({ mimeType: "image/jpeg", data: base64Data });
            } catch {
              resolve(null);
            }
          };

          img.onerror = () => {
            clearTimeout(timer);
            resolve(null);
          };

          img.src = url;
        });

        if (compressed) return compressed;
      } catch (canvasErr) {
        console.warn("Canvas compression skipped, using fast blob:", canvasErr);
      }
    }

    // High-performance direct fetch fallback
    const res = await fetch(url);
    if (!res.ok) return null;
    const blob = await res.blob();
    const base64 = await blobToBase64(blob);
    return {
      mimeType: blob.type || "image/jpeg",
      data: base64
    };
  } catch (e) {
    console.warn("Could not load image for Gemini evaluation:", url, e);
    return null;
  }
}

/**
 * Word count helper
 */
export function countWords(text: string): number {
  if (!text) return 0;
  return text.trim().split(/\s+/).filter(Boolean).length;
}

export interface ParsedMentorFeedback {
  wentWell: string;
  didntGoWell: string;
  isStructured: boolean;
}

/**
 * Splits structured two-part mentor feedback ("What went well: ... / What didn't go well: ...")
 * while gracefully falling back for legacy single-paragraph comments.
 */
export function parseMentorFeedback(comments?: string | null): ParsedMentorFeedback {
  const raw = (comments || "").trim();
  if (!raw) {
    return { wentWell: "", didntGoWell: "", isStructured: false };
  }

  const match = raw.match(
    /what\s+went\s+well\s*:\s*([\s\S]*?)(?:\n+\s*what\s+didn['’]?t\s+go\s+well\s*:\s*([\s\S]*))?$/i
  );
  if (match) {
    return {
      wentWell: (match[1] || "").trim(),
      didntGoWell: (match[2] || "").trim(),
      isStructured: true
    };
  }

  const didntOnly = raw.match(/^what\s+didn['’]?t\s+go\s+well\s*:\s*([\s\S]*)$/i);
  if (didntOnly) {
    return {
      wentWell: "",
      didntGoWell: (didntOnly[1] || "").trim(),
      isStructured: true
    };
  }

  return { wentWell: raw, didntGoWell: "", isStructured: false };
}

/**
 * Removes hyphens, en-dashes, and em-dashes so mentor feedback reads naturally without dash punctuation.
 */
export function sanitizeMentorText(text: string): string {
  if (!text) return "";
  return text
    .replace(/\s*[—–]\s*/g, ", ")
    .replace(/\s+-\s+/g, ", ")
    .replace(/([a-zA-Z0-9])-([a-zA-Z0-9])/g, "$1 $2")
    .replace(/[-–—]/g, "")
    .replace(/,\s*,/g, ",")
    .replace(/[ \t]{2,}/g, " ")
    .trim();
}

/**
 * Ensures mentor comments have a clean, natural length without mid-sentence chopping.
 */
export function adjustToWordLimit(text: string, minWords = 30, maxWords = 40): { text: string; wordCount: number } {
  if (!text) return { text: "", wordCount: 0 };
  const words = text.trim().split(/\s+/).filter(Boolean);
  const count = words.length;

  if (count <= maxWords) {
    return { text: words.join(" "), wordCount: count };
  }

  // Prefer ending at a complete sentence boundary near maxWords (allow up to +6 words to avoid cutting a sentence)
  const searchEnd = Math.min(words.length, maxWords + 6);
  for (let i = searchEnd - 1; i >= Math.max(minWords - 1, 0); i--) {
    if (/[.!?]$/.test(words[i])) {
      const cleanSentence = words.slice(0, i + 1).join(" ");
      return { text: cleanSentence, wordCount: countWords(cleanSentence) };
    }
  }

  // Fallback: truncate cleanly at maxWords
  const truncated = words.slice(0, maxWords).join(" ");
  const cleanText = truncated.replace(/[,;:\-\s]+$/, "") + ".";
  return { text: cleanText, wordCount: countWords(cleanText) };
}

/**
 * Performs a fetch request with an AbortController timeout and automatic retry
 * with exponential backoff for transient network failures, rate limits (429), and 5xx errors.
 */
async function fetchWithRetry(
  url: string,
  init: RequestInit,
  providerLabel: string,
  retries = 2,
  timeoutMs = 45000
): Promise<Response> {
  let lastError: unknown;

  for (let attempt = 0; attempt <= retries; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const response = await fetch(url, { ...init, signal: controller.signal });
      clearTimeout(timer);

      if ((response.status === 429 || response.status >= 500) && attempt < retries) {
        const delayMs = 800 * Math.pow(2, attempt);
        await new Promise((resolve) => setTimeout(resolve, delayMs));
        continue;
      }

      return response;
    } catch (err: any) {
      clearTimeout(timer);
      lastError = err;

      if (attempt < retries) {
        const delayMs = 800 * Math.pow(2, attempt);
        await new Promise((resolve) => setTimeout(resolve, delayMs));
        continue;
      }
    }
  }

  const isTimeout =
    lastError instanceof DOMException && lastError.name === "AbortError";
  const reason = isTimeout
    ? `Request timed out after ${Math.round(timeoutMs / 1000)}s`
    : (lastError as any)?.message || "Failed to fetch";

  throw new Error(
    `${providerLabel} network error (${reason}). Check your internet connection, VPN/ad-blocker, or API key.`
  );
}

export interface PreviousFeedbackSnippet {
  comment: string;
  improvement: string;
}

const CRITIQUE_OPENING_LENSES = [
  "Focus your critique primarily on spatial perspective, eye level, and 3D volume construction.",
  "Focus your critique primarily on ergonomics, hand grip, reach, and physical user interaction.",
  "Focus your critique primarily on joinery, material realism, and mechanical/structural logic.",
  "Focus your critique primarily on human scale, environment context, and storytelling sequence.",
  "Focus your critique primarily on line weight hierarchy, callouts, and visual communication clarity.",
  "Focus your critique primarily on conceptual differentiation, unstated constraints, and real world usability."
];

/**
 * Builds a deeply observant, human-mentor evaluation prompt reflecting 30+ years of NID / IIT IDC studio teaching.
 */
export function buildMentorEvaluationPrompt(
  questionText: string,
  maxMarks: number,
  maxPerCriteria: number,
  options?: {
    questionIndex?: number;
    previousFeedback?: PreviousFeedbackSnippet[];
  }
): string {
  const lensIndex = (options?.questionIndex ?? 0) % CRITIQUE_OPENING_LENSES.length;
  const openingLens = CRITIQUE_OPENING_LENSES[lensIndex];

  const prior = (options?.previousFeedback || []).slice(-6);
  const antiRepetitionBlock =
    prior.length > 0
      ? `\n\nSTRICT ANTI-REPETITION MANDATE (CRITICAL):
Earlier questions in this same student's paper already received the feedback below. You MUST NOT reuse their opening phrasing, sentence templates, critique angle, adjectives, or design precedents. If a prior question flagged a generic concept, diagnose a completely different concrete flaw in THIS submission:
${prior
  .map(
    (p, idx) =>
      `- Prior Q${idx + 1} comment: "${p.comment}" | Prior improvement: "${p.improvement}"`
  )
  .join("\n")}`
      : "";

  return `You are a seasoned Design Mentor with 20 years of studio teaching and jury experience across NID, IIT, NIFT, MIT, UAL, and RCA.
You are reviewing a student's Part B design and sketching submission over their drawing board in a calm, perceptive, lived-in studio voice.

EXAM QUESTION (UNDERSTAND THE DEEP CONTEXT & CORE ASK):
${questionText.replace(/<[^>]*>/g, " ")}

CORE EVALUATION DIRECTIVES:
1. QUESTION-SPECIFIC GROUNDING (CRITICAL):
   - Deconstruct the exact ask of THIS question: What specific product, space, graphic, or system is being designed? Who is the user? What physical context, interaction sequence, scale, or ergonomics are implied?
   - Both 'what_went_well' and 'what_didnt_go_well' MUST explicitly name the specific artifact/subject from THIS EXAM QUESTION and cite concrete visual details from THIS sketch. NEVER invent or repeat an unrelated object name (such as "tool organizer") if it is not in this question.

2. HUMAN STUDIO VOICE & TWO-PART CRITIQUE (NEVER AI-GENERATED, ZERO HYPHENS):
   - ${openingLens}
   - Write like a real veteran studio professor speaking across a desk: natural, varied sentence rhythm, zero textbook polish, zero robotic templates.
   - ZERO HYPHENS OR DASHES: NEVER use hyphens (-), en-dashes (–), or em-dashes (—) anywhere in what_went_well, what_didnt_go_well, or mentor_improvements. Write compound phrases as separate words ("one handed", "eye level", "line weight", "time boxed") and use commas or periods instead of dashes.
   - Break the mentor critique cleanly into two JSON fields:
     (a) 'what_went_well' (12 to 18 WORDS): Subtle, grounded strength quietly noting one specific visual or conceptual choice that genuinely works in THIS question, without flattery or over appreciation.
     (b) 'what_didnt_go_well' (22 to 32 WORDS): Honest, question-specific diagnostic gap (if the concept is a predictable first thought cliché, explain specifically what part of THIS design feels standard and dock Ideation—never use vague boilerplate), plus one sharp revealing guiding question tailored to THIS brief, and one specific real world design precedent or object matched to THIS brief to look up.
   - BANNED FLATTERY & AI BOILERPLATE (NEVER USE): "Excellent work", "Brilliant", "Amazing", "Outstanding", "Good attempt", "Nice effort", "Strong effort", "Well done", "Your sketch shows", "Needs improvement in", "Focus on", "Practice more", "feels somewhat generic", "feels generic", "lacking unique features", "lacks unique features", "lacks uniqueness", "delve", "testament", "tapestry", "blend of", "commendable", "it is imperative", "overall", "effective use of", "thoughtfully", "showcases", "demonstrates".
   - Cite at least 2 concrete, observable details from this submission across both fields (e.g., horizon drift, missing hand grip or human scale cue, flat elevation instead of 3/4 view, uniform line weight, unlabelled hinge or fold mechanism, or a specific gap in their written note).

3. STRICT FORMAT & WORD TARGETS:
   - 'what_went_well' (12 to 18 WORDS): Grounded, specific strength with zero hyphens or dashes.
   - 'what_didnt_go_well' (22 to 32 WORDS): Diagnostic gap + generic idea flag if applicable + revealing question + real world design example, with zero hyphens or dashes.
   - 'mentor_improvements' (40 to 60 WORDS, NUMBERED STEPS): Write 2 or 3 numbered actionable steps ("1. ... 2. ... 3. ...") with zero hyphens or dashes. Each step must name the exact flaw in this answer and a concrete fix or studio drill (e.g., an orthographic or exploded callout to add, a 10 minute perspective or line weight drill, or an annotation check).

4. REAL-EXAM JURY MARKING CALIBRATION (Total: ${maxMarks}, Max ${maxPerCriteria} per criteria):
   Mark strictly like an actual NID DAT, CEED, and UCEED Part B jury (no inflation, no pity marks):
   - Off-topic, rushed, or barely started sketches: 10% to 25% of max marks.
   - Generic first-thought or surface-level solutions: cap Ideation at 40% to 45% even if neatly drawn.
   - Average, partially resolved answers: 40% to 55% of max marks.
   - Strong, original, well-communicated concepts with clear ergonomics/mechanics: 60% to 75% of max marks.
   - Exceptional, jury-ready distinction work: 80%+ (rare; award only when concept, storytelling, and drawing craft are all sharp).
   - Score each criterion independently in realistic jury increments (e.g. 0.5 steps when appropriate; NEVER assign identical marks across all 5):
     - Critical Thinking (0 to ${maxPerCriteria}): Did they grasp user pain points and unstated constraints?
     - Ideation (0 to ${maxPerCriteria}): Originality and divergence, moving past the first cliché.
     - Storytelling (0 to ${maxPerCriteria}): Human context, scale, and clear interaction narrative.
     - Conceptualisation (0 to ${maxPerCriteria}): Ergonomics, mechanics, and physical logic.
     - Representation (0 to ${maxPerCriteria}): Perspective, line weight hierarchy, and visual communication.${antiRepetitionBlock}`;
}

/**
 * Evaluate a single Part B subjective response using Gemini
 */
export async function evaluatePartBWithGemini(params: {
  questionText: string;
  questionMediaUrl?: string | null;
  candidateFileUrl?: string | null;
  candidateAnswerText?: string | null;
  maxMarks: number;
  apiKey?: string;
  model?: string;
  questionIndex?: number;
  previousFeedback?: PreviousFeedbackSnippet[];
}): Promise<EvaluationResult> {
  const { questionText, questionMediaUrl, candidateFileUrl, candidateAnswerText, maxMarks, questionIndex, previousFeedback } = params;

  let apiKey = params.apiKey;
  let model = params.model || "gemini-flash-latest";

  if (!apiKey) {
    const settings = await getGeminiSettings();
    apiKey = settings.apiKey;
    if (settings.model) model = settings.model;
  }

  if (!apiKey) {
    throw new Error("Gemini API key is not configured. Please add it in Admin Settings.");
  }

  const maxPerCriteria = Math.round((maxMarks / 5) * 10) / 10;

  // Build multimodal content parts
  const contentParts: any[] = [];

  // Add system instruction / prompt with veteran 30-yr NID/IIT mentor persona
  const systemPrompt = buildMentorEvaluationPrompt(questionText, maxMarks, maxPerCriteria, {
    questionIndex,
    previousFeedback
  });
  contentParts.push({ text: systemPrompt });

  // Attach reference image if question has one (optimized & downscaled)
  if (questionMediaUrl) {
    const refImg = await optimizeImageForGemini(questionMediaUrl);
    if (refImg) {
      contentParts.push({ text: "[Question Reference Image]:" });
      contentParts.push({
        inlineData: {
          mimeType: refImg.mimeType,
          data: refImg.data
        }
      });
    }
  }

  // Attach student sketch submission if available (parallel downscaling & fetching)
  if (candidateFileUrl) {
    let rawUrls: string[] = [];
    try {
      if (candidateFileUrl.startsWith("[")) {
        rawUrls = JSON.parse(candidateFileUrl);
      } else {
        rawUrls = [candidateFileUrl];
      }
    } catch {
      rawUrls = [candidateFileUrl];
    }

    const urlsToFetch = rawUrls.slice(0, 3);
    const optimizedSketches = await Promise.all(
      urlsToFetch.map(u => optimizeImageForGemini(u))
    );

    optimizedSketches.forEach((sketchImg, i) => {
      if (sketchImg) {
        contentParts.push({ text: `[Student Submission Sketch Page ${i + 1}]:` });
        contentParts.push({
          inlineData: {
            mimeType: sketchImg.mimeType,
            data: sketchImg.data
          }
        });
      }
    });
  }

  // Attach student text answer if present
  if (candidateAnswerText && candidateAnswerText.trim()) {
    contentParts.push({
      text: `[Student Written Explanation / Concept Note]:\n${candidateAnswerText}`
    });
  }

  // Define JSON schema
  const responseSchema = {
    type: "OBJECT",
    properties: {
      critical_thinking: { type: "NUMBER", description: `Score between 0 and ${maxPerCriteria}` },
      ideation: { type: "NUMBER", description: `Score between 0 and ${maxPerCriteria}` },
      storytelling: { type: "NUMBER", description: `Score between 0 and ${maxPerCriteria}` },
      conceptualisation: { type: "NUMBER", description: `Score between 0 and ${maxPerCriteria}` },
      representation: { type: "NUMBER", description: `Score between 0 and ${maxPerCriteria}` },
      what_went_well: { type: "STRING", description: "Subtle, grounded strength citing 1 specific detail in this submission (12-18 words, zero hyphens)" },
      what_didnt_go_well: { type: "STRING", description: "Diagnostic gap, generic idea flag if applicable, 1 revealing guiding question, and 1 real world design example (22-32 words, zero hyphens)" },
      mentor_improvements: { type: "STRING", description: "2-3 numbered actionable steps (1. ... 2. ... 3. ...) naming exact flaws in this answer and concrete studio drills (40-60 words)" }
    },
    required: [
      "critical_thinking",
      "ideation",
      "storytelling",
      "conceptualisation",
      "representation",
      "what_went_well",
      "what_didnt_go_well",
      "mentor_improvements"
    ]
  };

  const payload = {
    contents: [{ parts: contentParts }],
    generationConfig: {
      temperature: 0.75,
      maxOutputTokens: 1024,
      responseMimeType: "application/json",
      responseSchema
    }
  };

  let response = await fetchWithRetry(
    `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload)
    },
    "Gemini"
  );

  if (!response.ok && model !== "gemini-flash-latest") {
    response = await fetchWithRetry(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-flash-latest:generateContent?key=${apiKey}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload)
      },
      "Gemini"
    );
  }

  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(`Gemini API Error (${response.status}): ${errorText}`);
  }

  const resData = await response.json();
  const rawText = resData.candidates?.[0]?.content?.parts?.[0]?.text;

  if (!rawText) {
    throw new Error("No evaluation response received from Gemini.");
  }

  const parsed = JSON.parse(rawText);

  // Clamp and format rubric values strictly to 2 decimal places and min 0
  const clampScore = (val: any) => {
    const num = parseFloat(val);
    if (isNaN(num)) return 0;
    return Math.max(0, Math.min(maxPerCriteria, Math.round(num * 100) / 100));
  };

  const critical_thinking = clampScore(parsed.critical_thinking);
  const ideation = clampScore(parsed.ideation);
  const storytelling = clampScore(parsed.storytelling);
  const conceptualisation = clampScore(parsed.conceptualisation);
  const representation = clampScore(parsed.representation);

  const totalSum = Math.max(0, Math.round((critical_thinking + ideation + storytelling + conceptualisation + representation) * 100) / 100);

  const cleanWentWell = adjustToWordLimit(sanitizeMentorText(parsed.what_went_well || ""), 10, 22).text;
  const cleanDidntGoWell = adjustToWordLimit(sanitizeMentorText(parsed.what_didnt_go_well || ""), 18, 36).text;
  const fallbackCombined = sanitizeMentorText(parsed.mentor_comments || "");
  const assembledComments =
    cleanWentWell || cleanDidntGoWell
      ? `What went well: ${cleanWentWell}\nWhat didn't go well: ${cleanDidntGoWell}`.trim()
      : adjustToWordLimit(fallbackCombined, 35, 52).text;
  const cleanImprovements = sanitizeMentorText(parsed.mentor_improvements || "");
  const wordCount = countWords(assembledComments);

  return {
    rubric_marks: {
      critical_thinking: critical_thinking.toFixed(2).replace(/\.?0+$/, ''),
      ideation: ideation.toFixed(2).replace(/\.?0+$/, ''),
      storytelling: storytelling.toFixed(2).replace(/\.?0+$/, ''),
      conceptualisation: conceptualisation.toFixed(2).replace(/\.?0+$/, ''),
      representation: representation.toFixed(2).replace(/\.?0+$/, '')
    },
    marks_awarded: totalSum,
    mentor_comments: assembledComments,
    mentor_improvements: cleanImprovements,
    word_count: wordCount
  };
}

/**
 * Evaluate a single Part B subjective response using OpenAI (ChatGPT / GPT-4o / GPT-4o-mini)
 */
export async function evaluatePartBWithOpenAI(params: {
  questionText: string;
  questionMediaUrl?: string | null;
  candidateFileUrl?: string | null;
  candidateAnswerText?: string | null;
  maxMarks: number;
  apiKey?: string;
  model?: string;
  questionIndex?: number;
  previousFeedback?: PreviousFeedbackSnippet[];
}): Promise<EvaluationResult> {
  const { questionText, questionMediaUrl, candidateFileUrl, candidateAnswerText, maxMarks, questionIndex, previousFeedback } = params;

  let apiKey = params.apiKey;
  let model = params.model;

  if (!apiKey) {
    const settings = await getAISettings();
    apiKey = settings.openaiKey;
    if (!model) model = settings.openaiModel;
  }

  if (!model) model = "gpt-4o-mini";

  if (!apiKey) {
    throw new Error("OpenAI API key is not configured. Please add it in AI Settings.");
  }

  const maxPerCriteria = Math.round((maxMarks / 5) * 10) / 10;

  const systemPrompt = `${buildMentorEvaluationPrompt(questionText, maxMarks, maxPerCriteria, {
    questionIndex,
    previousFeedback
  })}

OUTPUT FORMAT:
Return a strictly valid JSON object with EXACTLY these keys:
{
  "critical_thinking": number (0 to ${maxPerCriteria}),
  "ideation": number (0 to ${maxPerCriteria}),
  "storytelling": number (0 to ${maxPerCriteria}),
  "conceptualisation": number (0 to ${maxPerCriteria}),
  "representation": number (0 to ${maxPerCriteria}),
  "what_went_well": string (subtle, grounded strength citing 1 concrete detail from this submission, 12-18 words, zero hyphens),
  "what_didnt_go_well": string (honest diagnostic gap, generic idea flag if applicable, 1 revealing guiding question, and 1 real world design example, 22-32 words, zero hyphens),
  "mentor_improvements": string (2-3 numbered actionable steps e.g. "1. ... 2. ... 3. ..." naming exact flaws in this answer and concrete studio drills, 40-60 words)
}`;

  const userContent: any[] = [];
  userContent.push({
    type: "text",
    text: `Please evaluate this student submission strictly according to the exam rubric.`
  });

  if (questionMediaUrl) {
    const refImg = await optimizeImageForGemini(questionMediaUrl);
    if (refImg) {
      userContent.push({
        type: "image_url",
        image_url: {
          url: `data:${refImg.mimeType};base64,${refImg.data}`,
          detail: "low"
        }
      });
    }
  }

  if (candidateFileUrl) {
    let rawUrls: string[] = [];
    try {
      if (candidateFileUrl.startsWith("[")) {
        rawUrls = JSON.parse(candidateFileUrl);
      } else {
        rawUrls = [candidateFileUrl];
      }
    } catch {
      rawUrls = [candidateFileUrl];
    }

    const urlsToFetch = rawUrls.slice(0, 3);
    const optimizedSketches = await Promise.all(
      urlsToFetch.map(u => optimizeImageForGemini(u))
    );

    optimizedSketches.forEach((sketchImg, i) => {
      if (sketchImg) {
        userContent.push({
          type: "text",
          text: `[Student Submission Sketch Page ${i + 1}]:`
        });
        userContent.push({
          type: "image_url",
          image_url: {
            url: `data:${sketchImg.mimeType};base64,${sketchImg.data}`,
            detail: "high"
          }
        });
      }
    });
  }

  if (candidateAnswerText && candidateAnswerText.trim()) {
    userContent.push({
      type: "text",
      text: `[Student Written Explanation / Concept Note]:\n${candidateAnswerText}`
    });
  }

  const response = await fetchWithRetry(
    "https://api.openai.com/v1/chat/completions",
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Authorization": `Bearer ${apiKey}`
      },
      body: JSON.stringify({
        model: model || "gpt-4o-mini",
        messages: [
          { role: "system", content: systemPrompt },
          { role: "user", content: userContent }
        ],
        response_format: { type: "json_object" },
        temperature: 0.75,
        max_tokens: 1024
      })
    },
    "OpenAI"
  );

  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(`OpenAI API Error (${response.status}): ${errorText}`);
  }

  const resData = await response.json();
  const rawText = resData.choices?.[0]?.message?.content;
  if (!rawText) {
    throw new Error("No evaluation response received from OpenAI.");
  }

  const parsed = JSON.parse(rawText);

  const clampScore = (val: any) => {
    const num = parseFloat(val);
    if (isNaN(num)) return 0;
    return Math.max(0, Math.min(maxPerCriteria, Math.round(num * 100) / 100));
  };

  const critical_thinking = clampScore(parsed.critical_thinking);
  const ideation = clampScore(parsed.ideation);
  const storytelling = clampScore(parsed.storytelling);
  const conceptualisation = clampScore(parsed.conceptualisation);
  const representation = clampScore(parsed.representation);

  const totalSum = Math.max(0, Math.round((critical_thinking + ideation + storytelling + conceptualisation + representation) * 100) / 100);

  const cleanWentWell = adjustToWordLimit(sanitizeMentorText(parsed.what_went_well || ""), 10, 22).text;
  const cleanDidntGoWell = adjustToWordLimit(sanitizeMentorText(parsed.what_didnt_go_well || ""), 18, 36).text;
  const fallbackCombined = sanitizeMentorText(parsed.mentor_comments || "");
  const assembledComments =
    cleanWentWell || cleanDidntGoWell
      ? `What went well: ${cleanWentWell}\nWhat didn't go well: ${cleanDidntGoWell}`.trim()
      : adjustToWordLimit(fallbackCombined, 35, 52).text;
  const cleanImprovements = sanitizeMentorText(parsed.mentor_improvements || "");
  const wordCount = countWords(assembledComments);

  return {
    rubric_marks: {
      critical_thinking: critical_thinking.toFixed(2).replace(/\.?0+$/, ''),
      ideation: ideation.toFixed(2).replace(/\.?0+$/, ''),
      storytelling: storytelling.toFixed(2).replace(/\.?0+$/, ''),
      conceptualisation: conceptualisation.toFixed(2).replace(/\.?0+$/, ''),
      representation: representation.toFixed(2).replace(/\.?0+$/, '')
    },
    marks_awarded: totalSum,
    mentor_comments: assembledComments,
    mentor_improvements: cleanImprovements,
    word_count: wordCount
  };
}

/**
 * Unified Part B Evaluator: Automatically routes to OpenAI (ChatGPT) or Gemini based on active configuration
 */
export async function evaluatePartBWithAI(params: {
  questionText: string;
  questionMediaUrl?: string | null;
  candidateFileUrl?: string | null;
  candidateAnswerText?: string | null;
  maxMarks: number;
  provider?: "openai" | "gemini";
  openaiKey?: string;
  openaiModel?: string;
  geminiKey?: string;
  geminiModel?: string;
  questionIndex?: number;
  previousFeedback?: PreviousFeedbackSnippet[];
}): Promise<EvaluationResult> {
  const hasAnswerImage = (() => {
    const raw = params.candidateFileUrl?.trim();
    if (!raw) return false;
    if (raw.startsWith("[")) {
      try {
        const parsed = JSON.parse(raw);
        return Array.isArray(parsed) && parsed.some((u) => typeof u === "string" && u.trim().length > 0);
      } catch {
        return true;
      }
    }
    return true;
  })();

  if (!hasAnswerImage) {
    return {
      rubric_marks: {
        critical_thinking: "0",
        ideation: "0",
        storytelling: "0",
        conceptualisation: "0",
        representation: "0"
      },
      marks_awarded: 0,
      mentor_comments: "no answer provided",
      mentor_improvements: "",
      word_count: 3
    };
  }

  const settings = await getAISettings();

  const provider = params.provider || settings.provider || "openai";
  const openaiKey = (params.openaiKey?.trim() || settings.openaiKey || "").trim();
  const openaiModel = params.openaiModel || settings.openaiModel || "gpt-4o-mini";
  const geminiKey = (params.geminiKey?.trim() || settings.geminiKey || "").trim();
  const geminiModel = params.geminiModel || settings.geminiModel || "gemini-flash-latest";

  if (provider === "openai") {
    if (!openaiKey) {
      throw new Error("OpenAI (ChatGPT) is selected as the evaluator, but no OpenAI API key was found. Please configure your OpenAI API key in AI Settings.");
    }
    return evaluatePartBWithOpenAI({
      ...params,
      apiKey: openaiKey,
      model: openaiModel
    });
  }

  if (provider === "gemini") {
    if (!geminiKey) {
      throw new Error("Google Gemini is selected as the evaluator, but no Gemini API key was found. Please configure your Gemini API key in AI Settings.");
    }
    return evaluatePartBWithGemini({
      ...params,
      apiKey: geminiKey,
      model: geminiModel
    });
  }

  throw new Error(`Unsupported AI evaluation provider: ${provider}`);
}
