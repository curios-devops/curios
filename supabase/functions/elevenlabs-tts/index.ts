/// <reference lib="deno.ns" />

/**
 * Supabase Edge Function: ElevenLabs TTS
 * Text-to-Speech via ElevenLabs API with caller verification, rate limiting, and text length caps.
 */
import {
  buildCorsHeaders,
  checkDurableRateLimit,
  checkRateLimit,
  getAllowedOrigins,
  isOriginAllowed,
  resolveCaller,
} from "../_shared/security.ts";

const env = (k: string) => Deno.env.get(k);
const rawApiKey = env("ELEVENLAB_API_KEY");
const ELEVENLABS_API_KEY = rawApiKey?.trim().replace(/[\r\n\s]+/g, "");
const ELEVENLABS_BASE_URL = "https://api.elevenlabs.io/v1";
const VOICE_ID_RE = /^[A-Za-z0-9_-]{8,64}$/;

function createJsonResponse(body: unknown, status: number, corsHeaders: Record<string, string>) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

function parseProviderError(errorText: string) {
  try {
    return JSON.parse(errorText);
  } catch {
    return null;
  }
}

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
    if (!ELEVENLABS_API_KEY) {
      return createJsonResponse({ error: "ElevenLabs API key not configured" }, 500, corsHeaders);
    }

    const caller = await resolveCaller(req, env, { allowGuest: true });
    if (!caller.ok) {
      return createJsonResponse({ error: caller.error }, caller.status, corsHeaders);
    }

    const perMin = checkRateLimit(
      "elevenlabs-tts:min",
      caller.actorKey,
      caller.kind === "user" ? 60 : 40,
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

    // Narration asks for one line at a time and guests are counted per IP (many readers can share one):
    // sized so a long Magazine read never goes silent.
    if (caller.kind === "guest") {
      const perHour = await checkDurableRateLimit(env, "elevenlabs-tts:hour", caller.actorKey, 600, 3_600_000);
      if (!perHour.allowed) {
        return new Response(JSON.stringify({ error: "Guest TTS limit reached" }), {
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

    const {
      text,
      voiceId = "EXAVITQu4vr4xnSDxMaL",
      stability = 0.5,
      similarityBoost = 0.75,
      style = 0,
      modelId,
    } = body as Record<string, unknown>;

    if (typeof text !== "string" || !text.trim()) {
      return createJsonResponse({ error: "Text is required" }, 400, corsHeaders);
    }

    const maxChars = caller.kind === "user" ? 5000 : 3000;
    if (text.length > maxChars) {
      return createJsonResponse(
        { error: `Text exceeds maximum length (${maxChars} chars)` },
        400,
        corsHeaders,
      );
    }

    const safeVoiceId = typeof voiceId === "string" && VOICE_ID_RE.test(voiceId.trim())
      ? voiceId.trim()
      : "EXAVITQu4vr4xnSDxMaL";

    const model_id = modelId === "eleven_v4_turbo" ? "eleven_v4_turbo" : "eleven_v4";

    const response = await fetch(`${ELEVENLABS_BASE_URL}/text-to-speech/${safeVoiceId}`, {
      method: "POST",
      headers: {
        Accept: "audio/mpeg",
        "Content-Type": "application/json",
        "xi-api-key": ELEVENLABS_API_KEY,
      },
      body: JSON.stringify({
        text: text.trim(),
        model_id,
        output_format: "mp3_44100_128",
        voice_settings: {
          stability: typeof stability === "number" ? Math.min(1, Math.max(0, stability)) : 0.5,
          similarity_boost: typeof similarityBoost === "number" ? Math.min(1, Math.max(0, similarityBoost)) : 0.75,
          style: typeof style === "number" ? Math.min(1, Math.max(0, style)) : 0,
          use_speaker_boost: true,
        },
      }),
    });

    if (!response.ok) {
      const errorText = await response.text();
      const providerError = parseProviderError(errorText);
      const providerCode = providerError?.detail?.status ?? null;
      const isRestrictedFreeTier = response.status === 401 && providerCode === "detected_unusual_activity";

      console.error("[ElevenLabs] API error", { status: response.status, providerCode });

      return createJsonResponse(
        {
          error: isRestrictedFreeTier
            ? "ElevenLabs account restricted for free-tier usage"
            : `ElevenLabs API error: ${response.status}`,
          provider: "elevenlabs",
          providerStatus: response.status,
          providerCode,
        },
        isRestrictedFreeTier ? 503 : 502,
        corsHeaders,
      );
    }

    const audioBuffer = await response.arrayBuffer();
    const uint8 = new Uint8Array(audioBuffer);
    let binary = "";
    const chunkSize = 8192;
    for (let i = 0; i < uint8.length; i += chunkSize) {
      binary += String.fromCharCode(...uint8.subarray(i, i + chunkSize));
    }
    const base64Audio = btoa(binary);

    return createJsonResponse(
      {
        audio: base64Audio,
        size: audioBuffer.byteLength,
      },
      200,
      corsHeaders,
    );
  } catch (error) {
    console.error("[ElevenLabs] Function error", error instanceof Error ? error.message : String(error));
    return createJsonResponse({ error: "Internal server error" }, 500, corsHeaders);
  }
});
