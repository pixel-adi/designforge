import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const RESEND_API_KEY = Deno.env.get("RESEND_API_KEY");

const ALLOWED_ORIGINS = [
  "https://www.designforge.co.in",
  "https://designforge.co.in",
  "http://localhost:5173",
  "http://localhost:3000",
  "http://localhost:5000",
  "http://localhost:5001",
];

function getCorsHeaders(req: Request) {
  const origin = req.headers.get("origin") || "";
  const allowed = ALLOWED_ORIGINS.includes(origin) ? origin : ALLOWED_ORIGINS[0];
  return {
    "Access-Control-Allow-Origin": allowed,
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
  };
}

function escapeHtml(raw: unknown): string {
  return String(raw ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function sanitizeLoginUrl(raw: unknown): string {
  const s = String(raw ?? "").trim();
  if (
    s.startsWith("https://www.designforge.co.in/") ||
    s.startsWith("https://designforge.co.in/")
  ) {
    return s;
  }
  return "https://www.designforge.co.in/portal/login";
}

Deno.serve(async (req) => {
  const corsHeaders = getCorsHeaders(req);
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const supabaseServiceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const supabase = createClient(supabaseUrl, supabaseServiceKey);

    // Require verified staff (admin or mentor) JWT
    const authHeader = req.headers.get("authorization") || "";
    const token = authHeader.replace(/^Bearer\s+/i, "").trim();
    if (!token) {
      return new Response(JSON.stringify({ error: "Missing authorization token" }), {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
        status: 401,
      });
    }

    const { data: { user: callerUser }, error: authErr } = await supabase.auth.getUser(token);
    if (authErr || !callerUser?.id) {
      return new Response(JSON.stringify({ error: "Invalid or expired authorization token" }), {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
        status: 401,
      });
    }

    const callerEmail = (callerUser.email || "").toLowerCase();
    const { data: staffRow } = await supabase
      .from("staff_users")
      .select("role")
      .eq("auth_user_id", callerUser.id)
      .maybeSingle();

    const isAuthorizedStaff =
      callerEmail.endsWith("@designforge.co.in") ||
      (staffRow && (staffRow.role === "admin" || staffRow.role === "mentor"));

    if (!isAuthorizedStaff) {
      return new Response(JSON.stringify({ error: "Access Denied: Only staff can send evaluation emails." }), {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
        status: 403,
      });
    }

    const { email, candidateName, testTitle, score, loginUrl } = await req.json();

    if (!RESEND_API_KEY) {
      throw new Error("RESEND_API_KEY is not set");
    }

    const targetEmail = String(email || "").trim().toLowerCase();
    if (!targetEmail || !targetEmail.includes("@")) {
      return new Response(JSON.stringify({ error: "Valid recipient email is required" }), {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
        status: 400,
      });
    }

    const safeName = escapeHtml(candidateName || "Candidate");
    const safeTitle = escapeHtml(testTitle || "Mock Test");
    const safeScore = escapeHtml(score ?? "");
    const safeUrl = escapeHtml(sanitizeLoginUrl(loginUrl));

    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Authorization": `Bearer ${RESEND_API_KEY}`,
      },
      body: JSON.stringify({
        from: "Designforge <evaluations@designforge.co.in>",
        to: targetEmail,
        subject: `Your Part B Results are in: ${String(testTitle || "Mock Test").slice(0, 120)}`,
        html: `
          <div style="font-family: system-ui, -apple-system, sans-serif; max-width: 500px; margin: 0 auto; color: #262626;">
            <h2>Evaluation Complete!</h2>
            <p>Hi ${safeName},</p>
            <p>Your subjective answers for <strong>${safeTitle}</strong> have been evaluated by a mentor.</p>
            
            <div style="background-color: #f0fdf4; border: 1px solid #bbf7d0; padding: 16px; border-radius: 8px; margin: 24px 0;">
              <p style="margin: 0; color: #166534; font-weight: bold; font-size: 16px;">Final Total Score: ${safeScore}</p>
            </div>
            
            <p>Log in to the portal and click <strong>"Review Attempt"</strong> on your test card to see your detailed breakdown, mentor feedback, and video recording.</p>
            
            <a href="${safeUrl}" style="display: inline-block; background-color: #ff3b30; color: white; padding: 12px 24px; text-decoration: none; border-radius: 6px; font-weight: bold; margin-top: 16px;">View Full Results</a>
            
            <p style="margin-top: 40px; font-size: 12px; color: #666;">- The Designforge Team</p>
          </div>
        `,
      }),
    });

    const data = await res.json();

    return new Response(JSON.stringify(data), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
      status: res.ok ? 200 : 400,
    });
  } catch (error: any) {
    return new Response(JSON.stringify({ error: error.message }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
      status: 400,
    });
  }
});
