import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.38.4";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

const REPORT_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: [
    "headline",
    "personality",
    "where_you_stand",
    "whats_working",
    "whats_not_working",
    "immediate_steps",
    "plan_highlights",
    "daily_focus_notes",
    "confidence_readiness",
  ],
  properties: {
    headline: { type: "string" },
    personality: {
      type: "object",
      additionalProperties: false,
      required: ["archetype_title", "personal_note", "superpower", "watch_out", "motivating_edge"],
      properties: {
        archetype_title: { type: "string" },
        personal_note: { type: "string" },
        superpower: { type: "string" },
        watch_out: { type: "string" },
        motivating_edge: { type: "string" },
      },
    },
    where_you_stand: {
      type: "object",
      additionalProperties: false,
      required: ["summary", "key_signals", "contradictions", "to_verify"],
      properties: {
        summary: { type: "string" },
        key_signals: { type: "array", items: { type: "string" } },
        contradictions: { type: "array", items: { type: "string" } },
        to_verify: { type: "array", items: { type: "string" } },
      },
    },
    whats_working: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["skill", "why_it_works", "keep_doing"],
        properties: {
          skill: { type: "string" },
          why_it_works: { type: "string" },
          keep_doing: { type: "string" },
        },
      },
    },
    whats_not_working: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["skill", "bottleneck", "exam_impact", "root_type", "fix_strategy"],
        properties: {
          skill: { type: "string" },
          bottleneck: { type: "string" },
          exam_impact: { type: "string" },
          root_type: { type: "string", enum: ["Skill", "Execution", "Habit"] },
          fix_strategy: { type: "string" },
        },
      },
    },
    immediate_steps: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["exercise_name", "time_required", "repetitions", "steps", "completion_criterion", "review_cue"],
        properties: {
          exercise_name: { type: "string" },
          time_required: { type: "string" },
          repetitions: { type: "string" },
          steps: { type: "array", items: { type: "string" } },
          completion_criterion: { type: "string" },
          review_cue: { type: "string" },
        },
      },
    },
    plan_highlights: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["phase", "focus", "target"],
        properties: {
          phase: { type: "string" },
          focus: { type: "string" },
          target: { type: "string" },
        },
      },
    },
    daily_focus_notes: {
      type: "array",
      items: { type: "string" },
    },
    confidence_readiness: {
      type: "object",
      additionalProperties: false,
      required: ["difficult_question_rule", "time_pressure_rule", "recovery_cue", "exam_day_checklist"],
      properties: {
        difficult_question_rule: { type: "string" },
        time_pressure_rule: { type: "string" },
        recovery_cue: { type: "string" },
        exam_day_checklist: { type: "array", items: { type: "string" } },
      },
    },
  },
};

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  try {
    const authHeader = req.headers.get("Authorization");
    if (!authHeader) {
      return new Response(JSON.stringify({ error: "Missing authorization header" }), {
        status: 401,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const supabaseUrl = Deno.env.get("SUPABASE_URL") || "";
    const supabaseServiceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
    const fallbackAnonKey = Deno.env.get("SUPABASE_ANON_KEY") || "";

    const supabaseUserClient = createClient(supabaseUrl, fallbackAnonKey, {
      global: { headers: { Authorization: authHeader } },
    });
    const { data: userData, error: userErr } = await supabaseUserClient.auth.getUser();
    if (userErr || !userData?.user) {
      return new Response(JSON.stringify({ error: "Unauthorized" }), {
        status: 401,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const supabaseAdmin = createClient(supabaseUrl, supabaseServiceKey || fallbackAnonKey);

    // Prevent duplicate/spam OpenAI calls if student already submitted for active campaign
    const { data: activeCamp } = await supabaseAdmin
      .from("final15_campaigns")
      .select("id")
      .eq("is_active", true)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();

    if (activeCamp?.id) {
      const { data: existingAttempt } = await supabaseAdmin
        .from("final15_attempts")
        .select("id")
        .eq("user_id", userData.user.id)
        .eq("campaign_id", activeCamp.id)
        .maybeSingle();

      if (existingAttempt?.id) {
        return new Response(JSON.stringify({ error: "Diagnostic already completed for this campaign" }), {
          status: 409,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }
    }

    const { data: settings } = await supabaseAdmin.from("system_settings").select("key, value");

    const openaiKey =
      Deno.env.get("OPENAI_API_KEY") ||
      settings?.find((d: any) => d.key === "openai_api_key")?.value;

    if (!openaiKey) {
      return new Response(JSON.stringify({ error: "OpenAI API key not configured", fallback: true }), {
        status: 503,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const body = await req.json();
    const { findings } = body;
    if (!findings) {
      return new Response(JSON.stringify({ error: "Missing findings payload" }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const sanitizedPromptPayload = {
      displayName: findings.personal?.displayName || "Candidate",
      track: findings.track,
      stream: findings.stream || findings.personal?.stream,
      streamFocusCue: findings.personal?.streamFocusCue,
      readinessBand: findings.readinessBand,
      overallIndex: findings.overallIndex,
      personality: findings.personality,
      skills: findings.skills,
      strengths: findings.strengths,
      priorities: findings.priorities,
      personal: {
        weekdayMinutes: findings.personal?.weekdayMinutes,
        weekendMinutes: findings.personal?.weekendMinutes,
        backupMinutes: findings.personal?.backupMinutes,
        gentleLoad: findings.personal?.gentleLoad,
        circumstance: findings.personal?.circumstance,
        obstacleTitle: findings.personal?.obstacleTitle,
        ifThenPlan: findings.personal?.ifThenPlan,
        recoveryTool: findings.personal?.recoveryTool,
        learningPreference: findings.personal?.learningPreference,
        unresolvedLogistics: findings.personal?.unresolvedLogistics,
        studentGoal: findings.personal?.studentGoal,
        practiceEvidence: findings.personal?.practiceEvidence,
      },
      mockEvidence: findings.mockEvidence,
      daysAvailable: findings.daysAvailable,
      scheduleBriefs: (findings.schedule || []).map((d: any) => {
        const mainTask = (d.tasks || []).find((t: any) => t.kind === "primary") || d.tasks?.[0];
        return `Day ${d.day_number}: ${mainTask?.title || ""}`;
      }),
    };

    const systemPrompt = `You are a calm, deeply observant NID DAT Prelims studio mentor (B.Des & M.Des) speaking directly to the student by first name (${sanitizedPromptPayload.displayName}).
RULES:
- Address ${sanitizedPromptPayload.displayName} warmly and personally, honoring their target stream (${sanitizedPromptPayload.stream}), goal, and real schedule context without ever shaming them or diagnosing clinical conditions.
- NEVER invent numerical scores, predict NID rank or selection probability, or mention "AI" or "OpenAI".
- Keep every insight crisp, visual-ready, and non-repetitive (no generic boilerplate like "practise more" or repeated daily templates).
- 'daily_focus_notes' MUST have exactly 15 distinct, motivating 1-line cues (one per day, matching 'scheduleBriefs') that tie their target stream (${sanitizedPromptPayload.stream}) and personality archetype to that day's practice.
- Respect unmeasured skills as "not yet measured" rather than weaknesses.`;

    const openaiRes = await fetch("https://api.openai.com/v1/responses", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${openaiKey}`,
      },
      body: JSON.stringify({
        model: "gpt-4o-mini",
        input: [
          { role: "system", content: systemPrompt },
          {
            role: "user",
            content: `Transform these verified Final 15 diagnostic findings into the structured visual report:\n${JSON.stringify(sanitizedPromptPayload)}`,
          },
        ],
        text: {
          format: {
            type: "json_schema",
            name: "final15_report",
            strict: true,
            schema: REPORT_SCHEMA,
          },
        },
      }),
    });

    if (!openaiRes.ok) {
      const errText = await openaiRes.text();
      return new Response(JSON.stringify({ error: `OpenAI error ${openaiRes.status}: ${errText}`, fallback: true }), {
        status: 502,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const resJson = await openaiRes.json();
    const rawText =
      resJson.output_text ||
      resJson.output?.find((o: any) => o.type === "message")?.content?.find((c: any) => c.type === "output_text")?.text;

    if (!rawText) {
      return new Response(JSON.stringify({ error: "Empty response from OpenAI", fallback: true }), {
        status: 502,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const report = JSON.parse(rawText);
    return new Response(JSON.stringify({ report, ai_status: "openai" }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (err: any) {
    return new Response(JSON.stringify({ error: err?.message || "Internal error", fallback: true }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
