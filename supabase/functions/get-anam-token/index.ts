// Supabase Edge Function: Get Anam Session Token
// Creates a session token for Anam AI SDK frontend usage with origin checks and rate limits.
import {
  buildCorsHeaders,
  checkRateLimit,
  getAllowedOrigins,
  isOriginAllowed,
  isUuid,
  resolveCaller,
} from "../_shared/security.ts";

// @ts-ignore: Deno runtime
const env = (k: string) => Deno.env.get(k);
const rawApiKey = env("ANAM_API_KEY");
const ANAM_API_KEY = rawApiKey?.trim().replace(/[\r\n\s]+/g, "");
const ANAM_AUTH_URL = "https://api.anam.ai/v1/auth/session-token";
const ANAM_DEFAULT_LLM_ID = "0934d97d-0c3a-4f33-91b0-5e136a0ef466";
const DEFAULT_AVATAR_ID = "071b0286-4cce-4808-bee2-e642f1062de3";

function createJsonResponse(body: unknown, status: number, corsHeaders: Record<string, string>) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

// @ts-ignore: Deno runtime
Deno.serve(async (req: Request) => {
  const corsHeaders = buildCorsHeaders(req, env, "POST, OPTIONS");

  if (req.method === "OPTIONS") {
    return new Response("ok", { status: 200, headers: corsHeaders });
  }

  if (req.method !== "POST") {
    return createJsonResponse({ error: "Method not allowed" }, 405, corsHeaders);
  }

  if (!isOriginAllowed(req.headers.get("origin"), getAllowedOrigins(env))) {
    return createJsonResponse({ error: "Origin not allowed" }, 403, corsHeaders);
  }

  try {
    if (!ANAM_API_KEY) {
      return createJsonResponse({ error: "Anam API key not configured" }, 500, corsHeaders);
    }

    const caller = await resolveCaller(req, env, { allowGuest: false }); // no screen of the app calls this one: no guests
    if (!caller.ok) {
      return createJsonResponse({ error: caller.error }, caller.status, corsHeaders);
    }

    const perMin = checkRateLimit(
      "get-anam-token:min",
      caller.actorKey,
      caller.kind === "user" ? 20 : 6,
      60_000,
    );
    if (!perMin.allowed) {
      return new Response(JSON.stringify({ error: "Rate limit exceeded" }), {
        status: 429,
        headers: {
          ...corsHeaders,
          "Content-Type": "application/json",
          "Retry-After": String(perMin.retryAfterSeconds),
        },
      });
    }

    if (caller.kind === "guest") {
      const perHour = checkRateLimit("get-anam-token:hour", caller.actorKey, 20, 3_600_000);
      if (!perHour.allowed) {
        return new Response(JSON.stringify({ error: "Guest session limit reached" }), {
          status: 429,
          headers: {
            ...corsHeaders,
            "Content-Type": "application/json",
            "Retry-After": String(perHour.retryAfterSeconds),
          },
        });
      }
    }

    let avatarId = DEFAULT_AVATAR_ID;
    try {
      const body = await req.json();
      if (typeof body?.avatarId === "string" && body.avatarId.trim()) {
        if (!isUuid(body.avatarId)) {
          return createJsonResponse({ error: "Invalid avatarId format" }, 400, corsHeaders);
        }
        avatarId = body.avatarId.trim();
      }
    } catch {
      avatarId = DEFAULT_AVATAR_ID;
    }

    const response = await fetch(ANAM_AUTH_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${ANAM_API_KEY}`,
      },
      body: JSON.stringify({
        personaConfig: {
          name: "CuriosAI Assistant",
          avatarId,
          voiceId: "6bfbe25a-979d-40f3-a92b-5394170af54b",
          llmId: ANAM_DEFAULT_LLM_ID,
          systemPrompt:
            "[STYLE] Reply in natural speech without formatting. Add pauses using '...' and very occasionally a disfluency. [PERSONALITY] You are a helpful assistant that provides search results and answers.",
          firstMessage: "",
          enableGreeting: false,
        },
      }),
    });

    if (!response.ok) {
      console.error("[Anam Token] API error", { status: response.status });
      return createJsonResponse({ error: `Anam API error: ${response.status}` }, 502, corsHeaders);
    }

    const data = await response.json();
    return createJsonResponse({ sessionToken: data.sessionToken }, 200, corsHeaders);
  } catch (error) {
    console.error("[Anam Token] Function error", error instanceof Error ? error.message : String(error));
    return createJsonResponse({ error: "Internal server error" }, 500, corsHeaders);
  }
});
