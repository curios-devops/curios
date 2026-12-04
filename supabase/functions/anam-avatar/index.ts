/**
 * Supabase Edge Function: Anam Avatar
 * Generates video avatar using Anam API with audio input.
 * Includes caller verification, rate limiting, and SSRF validation for audioUrl.
 */
import {
  buildCorsHeaders,
  checkRateLimit,
  getAllowedOrigins,
  isOriginAllowed,
  resolveCaller,
  validateExternalMediaUrl,
} from "../_shared/security.ts";

// @ts-ignore: Deno runtime
const env = (k: string) => Deno.env.get(k);
const rawApiKey = env("ANAM_API_KEY");
const ANAM_API_KEY = rawApiKey?.trim().replace(/[\r\n\s]+/g, "");
const ANAM_BASE_URL = "https://api.anam.ai/v1";
const MAX_AUDIO_BYTES = 15 * 1024 * 1024;
const MAX_AUDIO_BASE64_LEN = 20 * 1024 * 1024;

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
      "anam-avatar:min",
      caller.actorKey,
      caller.kind === "user" ? 15 : 4,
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
      const perHour = checkRateLimit("anam-avatar:hour", caller.actorKey, 12, 3_600_000);
      if (!perHour.allowed) {
        return new Response(JSON.stringify({ error: "Guest avatar limit reached" }), {
          status: 429,
          headers: {
            ...corsHeaders,
            "Content-Type": "application/json",
            "Retry-After": String(perHour.retryAfterSeconds),
          },
        });
      }
    }

    const body = await req.json().catch(() => null);
    if (!body || typeof body !== "object") {
      return createJsonResponse({ error: "Invalid JSON body" }, 400, corsHeaders);
    }

    const { audioBase64, audioUrl, personaId } = body as {
      audioBase64?: unknown;
      audioUrl?: unknown;
      personaId?: unknown;
    };

    if (!audioBase64 && !audioUrl) {
      return createJsonResponse({ error: "Audio data (base64 or URL) is required" }, 400, corsHeaders);
    }

    let audioData: string;
    if (typeof audioBase64 === "string" && audioBase64.length > 0) {
      if (audioBase64.length > MAX_AUDIO_BASE64_LEN) {
        return createJsonResponse({ error: "Audio payload exceeds maximum size" }, 413, corsHeaders);
      }
      audioData = audioBase64;
    } else if (typeof audioUrl === "string") {
      const urlCheck = validateExternalMediaUrl(audioUrl);
      if (!urlCheck.ok) {
        return createJsonResponse({ error: `Invalid audioUrl: ${urlCheck.reason}` }, 400, corsHeaders);
      }
      const audioResponse = await fetch(urlCheck.url, {
        redirect: "error",
        signal: AbortSignal.timeout(15_000),
      });
      if (!audioResponse.ok) {
        return createJsonResponse({ error: `Failed to fetch audio (${audioResponse.status})` }, 400, corsHeaders);
      }
      const contentType = (audioResponse.headers.get("content-type") || "").toLowerCase();
      if (
        contentType &&
        !contentType.startsWith("audio/") &&
        !contentType.startsWith("application/octet-stream")
      ) {
        return createJsonResponse({ error: "audioUrl must resolve to an audio file" }, 400, corsHeaders);
      }
      const audioBuffer = await audioResponse.arrayBuffer();
      if (audioBuffer.byteLength > MAX_AUDIO_BYTES) {
        return createJsonResponse({ error: "Remote audio exceeds 15 MB limit" }, 413, corsHeaders);
      }
      const uint8 = new Uint8Array(audioBuffer);
      let binary = "";
      const chunkSize = 8192;
      for (let i = 0; i < uint8.length; i += chunkSize) {
        binary += String.fromCharCode(...uint8.subarray(i, i + chunkSize));
      }
      audioData = btoa(binary);
    } else {
      return createJsonResponse({ error: "Invalid audio payload" }, 400, corsHeaders);
    }

    const safePersonaId = typeof personaId === "string" && personaId.trim()
      ? personaId.trim().slice(0, 128)
      : undefined;

    const anamResponse = await fetch(`${ANAM_BASE_URL}/avatars/generate`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${ANAM_API_KEY}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        audio: audioData,
        persona_id: safePersonaId,
        format: "mp4",
        resolution: "512x512",
      }),
    });

    if (!anamResponse.ok) {
      console.error("[Anam] API error", { status: anamResponse.status });
      return createJsonResponse(
        {
          error: `Anam API error: ${anamResponse.status}`,
          provider: "anam",
          providerStatus: anamResponse.status,
        },
        502,
        corsHeaders,
      );
    }

    const anamData = await anamResponse.json();
    return createJsonResponse(
      {
        videoUrl: anamData.video_url || null,
        video: anamData.video || null,
        duration: anamData.duration || null,
      },
      200,
      corsHeaders,
    );
  } catch (error) {
    console.error("[Anam] Function error", error instanceof Error ? error.message : String(error));
    return createJsonResponse({ error: "Internal server error" }, 500, corsHeaders);
  }
});
