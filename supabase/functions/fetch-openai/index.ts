// deno-lint-ignore-file no-import-prefix
// Simplified Supabase Edge Function for OpenAI API calls
// Supports both streaming and non-streaming modes for chat completions
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.39.0";
import {
  buildCorsHeaders,
  checkDurableRateLimit,
  checkRateLimit,
  getAllowedOrigins,
  isOriginAllowed,
  resolveCaller,
} from "../_shared/security.ts";
import { ASK_FILES_BUCKET, AskFileError, resolveAskFiles } from "./askFiles.ts";

// @ts-ignore: Deno.env is available in Supabase Edge Functions runtime
const env = (k: string) => Deno.env.get(k);
const ALLOWED_IMAGE_BUCKETS = new Set([
  "movie-assets",
  "story-images",
  "curios-images",
  "reverse-image-searches",
]);

// @ts-ignore: Deno.env is available in Supabase Edge Functions runtime
const OPENAI_API_KEY = Deno.env.get("OPENAI_API_KEY");
// @ts-ignore: Deno.env is available in Supabase Edge Functions runtime
const OPENAI_ORG_ID = Deno.env.get("OPENAI_ORG_ID");
const OPENAI_CHAT_URL = "https://api.openai.com/v1/chat/completions";
const OPENAI_RESPONSES_URL = "https://api.openai.com/v1/responses";
const OPENAI_IMAGE_URL = "https://api.openai.com/v1/images/generations";
const DEFAULT_MODEL = "gpt-4.1-mini-2025-04-14";
// Sol/Astra JSON (Video agents, Cinematic plan) can pass 28s; the edge function allows 150s.
const TIMEOUT_MS = 55000;
const STREAMING_TIMEOUT_MS = 60000; // 60 seconds for streaming (longer to allow full response)
const IMAGE_TIMEOUT_MS = 120000; // 120s — gpt-image-2 (medium/high, 1536x1024) can take ~40-60s

// GPT-5 and GPT-6 (Luna/Sol/Astra) are reasoning models served via the Responses API.
function isGpt5Model(model: string): boolean {
  return /^gpt-[56](?:[-_.]|$)/i.test(model);
}

// Each family accepts different reasoning efforts: gpt-6 Sol/Astra reject 'minimal'/'none'
// (low|medium only), gpt-6 Luna takes 'none' as its fastest setting.
function normalizeReasoning(model: string, reasoning: { effort?: string } | undefined): { effort: string } {
  const effort = reasoning?.effort || 'low';
  if (!/^gpt-6/i.test(model)) return { effort };
  if (effort === 'minimal' || effort === 'none') return { effort: /luna/i.test(model) ? 'none' : 'low' };
  return { effort };
}

const isMediaBlock = (item: unknown) =>
  !!item && typeof item === 'object' && ['input_image', 'input_file'].includes(String((item as { type?: unknown }).type));

function normalizeResponsesInput(messages: Array<{ role?: string; content?: unknown }>): Array<{ role: string; content: unknown }> {
  return messages.map((message) => {
    const role = typeof message?.role === 'string' ? message.role : 'user';
    const rawContent = message?.content;

    if (typeof rawContent === 'string') {
      return { role, content: rawContent };
    }

    // Ask your file: keep images and files (signed by resolveAskFiles) next to the text.
    if (Array.isArray(rawContent) && rawContent.some(isMediaBlock)) {
      return {
        role,
        content: rawContent.map((item) => {
          if (isMediaBlock(item)) return item;
          if (typeof item === 'string') return { type: 'input_text', text: item };
          const text = item && typeof item === 'object' ? (item as { text?: unknown }).text : '';
          return { type: 'input_text', text: typeof text === 'string' ? text : '' };
        }),
      };
    }

    if (Array.isArray(rawContent)) {
      const joined = rawContent
        .map((item) => {
          if (typeof item === 'string') return item;
          if (item && typeof item === 'object' && 'text' in item) {
            const textValue = (item as { text?: unknown }).text;
            return typeof textValue === 'string' ? textValue : '';
          }
          return '';
        })
        .filter(Boolean)
        .join('\n');
      return { role, content: joined };
    }

    return { role, content: String(rawContent ?? '') };
  });
}

function extractResponsesSSEContent(event: Record<string, unknown>): string {
  if (event.type === 'response.output_text.delta' && typeof event.delta === 'string') {
    return event.delta;
  }

  if (event.type === 'response.delta' && event.delta && typeof event.delta === 'object') {
    const deltaObj = event.delta as { text?: unknown; output_text?: unknown };
    if (typeof deltaObj.text === 'string') return deltaObj.text;
    if (typeof deltaObj.output_text === 'string') return deltaObj.output_text;
  }

  return '';
}

function extractResponsesOutputText(data: Record<string, unknown>): string {
  if (typeof data.output_text === 'string' && data.output_text.length > 0) {
    return data.output_text;
  }

  if (Array.isArray(data.output_text)) {
    const combined = data.output_text
      .map((item) => {
        if (typeof item === 'string') return item;
        if (item && typeof item === 'object') {
          const text = (item as { text?: unknown }).text;
          return typeof text === 'string' ? text : '';
        }
        return '';
      })
      .filter(Boolean)
      .join('');

    if (combined.length > 0) {
      return combined;
    }
  }

  const output = data.output;
  if (!Array.isArray(output)) {
    return '';
  }

  const parts: string[] = [];
  for (const item of output) {
    if (!item || typeof item !== 'object') continue;

    const directText = (item as { text?: unknown; output_text?: unknown }).text;
    if (typeof directText === 'string' && directText.length > 0) {
      parts.push(directText);
    }

    const directOutputText = (item as { output_text?: unknown }).output_text;
    if (typeof directOutputText === 'string' && directOutputText.length > 0) {
      parts.push(directOutputText);
    }

    const content = (item as { content?: unknown }).content;
    if (!Array.isArray(content)) continue;

    for (const block of content) {
      if (!block || typeof block !== 'object') continue;
      const text = (block as { text?: unknown; output_text?: unknown }).text;
      if (typeof text === 'string' && text.length > 0) {
        parts.push(text);
      }

      const blockOutputText = (block as { output_text?: unknown }).output_text;
      if (typeof blockOutputText === 'string' && blockOutputText.length > 0) {
        parts.push(blockOutputText);
      }
    }
  }

  if (parts.length > 0) {
    return parts.join('');
  }

  const fallbackCandidates: string[] = [];
  const collectTextValues = (value: unknown): void => {
    if (!value) return;
    if (typeof value === 'string') {
      if (value.trim().length > 0) fallbackCandidates.push(value);
      return;
    }
    if (Array.isArray(value)) {
      for (const item of value) collectTextValues(item);
      return;
    }
    if (typeof value === 'object') {
      const obj = value as Record<string, unknown>;
      if (typeof obj.text === 'string' && obj.text.trim().length > 0) fallbackCandidates.push(obj.text);
      if (typeof obj.output_text === 'string' && obj.output_text.trim().length > 0) fallbackCandidates.push(obj.output_text);
      if (obj.text && typeof obj.text === 'object') {
        const nestedTextValue = (obj.text as Record<string, unknown>).value;
        if (typeof nestedTextValue === 'string' && nestedTextValue.trim().length > 0) {
          fallbackCandidates.push(nestedTextValue);
        }
      }
      if (typeof obj.value === 'string' && obj.value.trim().length > 0) fallbackCandidates.push(obj.value);
      if (obj.content !== undefined) collectTextValues(obj.content);
      if (obj.output !== undefined) collectTextValues(obj.output);
    }
  };

  collectTextValues(data);
  return fallbackCandidates.join('');
}

function shouldRetryForIncompleteMaxTokens(
  useResponsesApi: boolean,
  data: Record<string, unknown>,
): boolean {
  if (!useResponsesApi) return false;

  const status = data.status;
  if (status !== 'incomplete') return false;

  const incompleteDetails = data.incomplete_details;
  if (!incompleteDetails || typeof incompleteDetails !== 'object') return false;

  const reason = (incompleteDetails as { reason?: unknown }).reason;
  return reason === 'max_output_tokens';
}

// @ts-ignore: Deno.serve is the entry point for Supabase Edge Functions
Deno.serve(async (req: Request) => {
  const corsHeaders = buildCorsHeaders(req, env, "POST, OPTIONS");
  const streamingCorsHeaders = {
    ...corsHeaders,
    "Content-Type": "text/event-stream",
    "Cache-Control": "no-cache",
    "Connection": "keep-alive",
  };

  // Handle CORS preflight
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  if (req.method !== "POST") {
    return new Response(JSON.stringify({ error: "Method not allowed" }), {
      status: 405,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }

  if (!isOriginAllowed(req.headers.get("origin"), getAllowedOrigins(env))) {
    return new Response(JSON.stringify({ error: "Origin not allowed" }), {
      status: 403,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }

  // Verify caller identity (verified user JWT, or Guest via public anon key within rate/cost limits)
  const caller = await resolveCaller(req, env, { allowGuest: true, requireBearerHeader: true });
  if (!caller.ok) {
    return new Response(JSON.stringify({ error: caller.error }), {
      status: caller.status,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }

  const perMin = checkRateLimit(
    "fetch-openai:min",
    caller.actorKey,
    caller.kind === "user" ? 80 : 60,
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

  // Guests are counted per IP, and a phone carrier's NAT puts many readers behind one: sized to stop
  // abuse, not a reader. Signed-in people send their session JWT and get their own bucket.
  if (caller.kind === "guest") {
    const perHour = await checkDurableRateLimit(env, "fetch-openai:hour", caller.actorKey, 600, 3_600_000);
    if (!perHour.allowed) {
      return new Response(JSON.stringify({ error: "Guest rate limit exceeded" }), {
        status: 429,
        headers: {
          ...corsHeaders,
          "Content-Type": "application/json",
          "Retry-After": String(perHour.retryAfterSeconds),
        },
      });
    }
  }

  try {
    const body = await req.json();
    
    // Check if this is an image generation request
    if (body.imageGeneration) {
      if (caller.kind === "guest") {
        const imgRate = await checkDurableRateLimit(env, "fetch-openai:guest-img", caller.actorKey, 60, 3_600_000);
        if (!imgRate.allowed) {
          return new Response(JSON.stringify({ error: "Guest image generation limit reached" }), {
            status: 429,
            headers: {
              ...corsHeaders,
              "Content-Type": "application/json",
              "Retry-After": String(imgRate.retryAfterSeconds),
            },
          });
        }
      }

      // Build gpt-image-1 payload (Guests capped to low quality & n=1)
      const imagePayload = {
        model: body.model || "gpt-image-1",
        prompt: String(body.prompt || "").slice(0, 4000),
        size: body.size || "1024x1536",
        quality: caller.kind === "guest" ? "low" : (body.quality || "low"),
        n: caller.kind === "guest" ? 1 : Math.min(4, Math.max(1, Number(body.n) || 1)),
      };

      // Call OpenAI Image API with timeout
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), IMAGE_TIMEOUT_MS);

      const headers: Record<string, string> = {
        "Content-Type": "application/json",
        "Authorization": `Bearer ${OPENAI_API_KEY}`
      };
      
      // Add organization header if available
      if (OPENAI_ORG_ID) {
        headers["OpenAI-Organization"] = OPENAI_ORG_ID;
      }

      const response = await fetch(OPENAI_IMAGE_URL, {
        method: "POST",
        headers,
        body: JSON.stringify(imagePayload),
        signal: controller.signal
      });

      clearTimeout(timeoutId);

      if (!response.ok) {
        const error = await response.text();
        console.error('OpenAI Image API error:', { status: response.status, error });
        return new Response(JSON.stringify({ error: `OpenAI Image error: ${response.status}`, details: error }), {
          status: response.status,
          headers: corsHeaders
        });
      }

      const data = await response.json();
      if (!data.data || data.data.length === 0) {
        throw new Error('No image data in OpenAI response');
      }

      const first = data.data[0];
      let imageUrl: string | undefined = first.url; // DALL-E returns a url
      const revisedPrompt = first.revised_prompt;

      // gpt-image-1/2 return base64 only. If a storageBucket is requested, upload the
      // PNG server-side (service role → works for guests) and return a public URL.
      // Otherwise fall back to a data URL so the caller still gets a usable image.
      if (!imageUrl && first.b64_json) {
        if (body.storageBucket) {
          if (typeof body.storageBucket !== "string" || !ALLOWED_IMAGE_BUCKETS.has(body.storageBucket)) {
            return new Response(JSON.stringify({ error: "Invalid storageBucket" }), {
              status: 400,
              headers: { ...corsHeaders, "Content-Type": "application/json" },
            });
          }
          const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
          const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
          const rawPath = typeof body.storagePath === "string" ? body.storagePath.replace(/^\/+/, "") : "";
          const safePath = rawPath && !rawPath.includes("..") ? rawPath : `ai-images/${crypto.randomUUID()}.png`;
          const path = safePath;
          const bytes = Uint8Array.from(atob(first.b64_json), (c) => c.charCodeAt(0));
          const supabase = createClient(supabaseUrl, serviceKey);
          const { error: upErr } = await supabase.storage
            .from(body.storageBucket)
            .upload(path, bytes, { contentType: "image/png", upsert: true });
          if (upErr) {
            console.error('Image storage upload error:', upErr.message);
            return new Response(JSON.stringify({ error: `Image upload failed: ${upErr.message}` }), {
              status: 500,
              headers: corsHeaders
            });
          }
          imageUrl = supabase.storage.from(body.storageBucket).getPublicUrl(path).data.publicUrl;
          // Don't echo the multi-MB base64 back when we have a hosted URL.
          return new Response(JSON.stringify({ url: imageUrl, revised_prompt: revisedPrompt }), {
            headers: { ...corsHeaders, "Content-Type": "application/json" }
          });
        }
        imageUrl = `data:image/png;base64,${first.b64_json}`;
      }

      return new Response(JSON.stringify({
        url: imageUrl,
        revised_prompt: revisedPrompt,
        openai: data
      }), {
        headers: {
          ...corsHeaders,
          "Content-Type": "application/json"
        }
      });
    }

    // Check if this is a TTS request
    if (body.tts) {
      // Parse TTS parameters from prompt
      let ttsParams;
      try {
        ttsParams = typeof body.prompt === 'string' ? JSON.parse(body.prompt) : body.prompt;
      } catch {
        return new Response(JSON.stringify({ error: 'Invalid TTS parameters' }), {
          status: 400,
          headers: corsHeaders
        });
      }

      const ttsPayload = {
        model: ttsParams.model || 'tts-1',
        input: ttsParams.input,
        voice: ttsParams.voice || 'alloy',
        response_format: ttsParams.response_format || 'mp3'
      };

      // Call OpenAI TTS API
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), TIMEOUT_MS);

      const headers: Record<string, string> = {
        "Content-Type": "application/json",
        "Authorization": `Bearer ${OPENAI_API_KEY}`
      };
      
      if (OPENAI_ORG_ID) {
        headers["OpenAI-Organization"] = OPENAI_ORG_ID;
      }

      const response = await fetch('https://api.openai.com/v1/audio/speech', {
        method: "POST",
        headers,
        body: JSON.stringify(ttsPayload),
        signal: controller.signal
      });

      clearTimeout(timeoutId);

      if (!response.ok) {
        const error = await response.text();
        console.error('OpenAI TTS API error:', { status: response.status, error });
        return new Response(JSON.stringify({ error: `OpenAI TTS error: ${response.status}`, details: error }), {
          status: response.status,
          headers: corsHeaders
        });
      }

      // Return audio blob directly
      const audioBlob = await response.blob();
      return new Response(audioBlob, {
        headers: {
          ...corsHeaders,
          "Content-Type": "audio/mpeg"
        }
      });
    }

    // Otherwise, handle as chat completion request
    const { prompt, stream: enableStreaming } = body;
    
    // Parse prompt
    let parsedPrompt;
    try {
      parsedPrompt = typeof prompt === 'string' ? JSON.parse(prompt) : prompt;
    } catch {
      parsedPrompt = { messages: [{ role: 'user', content: prompt }] };
    }

    // Build OpenAI payload - add stream option if requested
    const model = parsedPrompt.model || DEFAULT_MODEL;
    const gpt5 = isGpt5Model(model);
    const useResponsesApi = gpt5;

    const payload: Record<string, unknown> = {
      model,
    };

    // Callers send either chat-style `messages` or Responses-style `input`.
    const normalizedMessages = parsedPrompt.messages || parsedPrompt.input || [{ role: "user", content: String(prompt) }];

    if (useResponsesApi) {
      // Ask your file: sign the attached photos / documents (private ask-files bucket).
      let withFiles = normalizedMessages;
      if (JSON.stringify(normalizedMessages).includes('"ask_file"')) try {
        const storage = createClient(env("SUPABASE_URL") ?? "", env("SUPABASE_SERVICE_ROLE_KEY") ?? "").storage.from(ASK_FILES_BUCKET);
        const guestMb = Number(env("UPLOAD_MAX_MB_GUEST")) || 3;
        withFiles = await resolveAskFiles(
          normalizedMessages,
          async (path, seconds) => (await storage.createSignedUrl(path, seconds)).data?.signedUrl ?? null,
          async (url) => {
            const head = await fetch(url, { method: "HEAD" }).catch(() => null);
            const len = Number(head?.headers.get("content-length"));
            return Number.isFinite(len) && len > 0 ? len : null;
          },
          caller.kind === "guest" ? guestMb * 1024 * 1024 : null,
        );
      } catch (e) {
        const status = e instanceof AskFileError ? e.status : 500;
        return new Response(JSON.stringify({ error: e instanceof Error ? e.message : "File error" }), {
          status,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }
      payload.input = normalizeResponsesInput(withFiles);
    } else {
      payload.messages = normalizedMessages;
    }

    // GPT-5 family on Responses API uses max_output_tokens.
    const maxAllowedTokens = caller.kind === "guest" ? 4000 : 16000;
    const requestedTokens = Math.min(
      maxAllowedTokens,
      Math.max(64, Number(parsedPrompt.max_output_tokens) || 2000),
    );
    if (gpt5 && useResponsesApi) {
      payload.max_output_tokens = requestedTokens;
      payload.reasoning = normalizeReasoning(model, parsedPrompt.reasoning);
      // JSON mode on the Responses API lives under text.format (works streamed too: Movie's
      // storyboard streams so each swipe's frame can start as soon as that swipe is written).
      if (parsedPrompt.response_format?.type === 'json_object') {
        payload.text = { format: { type: 'json_object' } };
      }

      // Add tools if provided (for web_search, code_interpreter, etc.)
      if (parsedPrompt.tools) {
        payload.tools = parsedPrompt.tools;
      }
    } else if (gpt5) {
      payload.max_completion_tokens = requestedTokens;
    } else {
      payload.temperature = parsedPrompt.temperature || 0.7;
      payload.max_tokens = requestedTokens;
    }

    // Only add response_format for non-streaming requests (JSON mode not compatible with streaming)
    // For streaming, we'll handle the response as plain text and parse later
      if (!enableStreaming && !useResponsesApi) {
        // Only add response_format if explicitly requested in the prompt
        if (parsedPrompt.response_format) {
          payload.response_format = parsedPrompt.response_format;
        }
    }

    // Enable streaming if requested
    if (enableStreaming) {
      payload.stream = true;
    }

    // Call OpenAI with timeout (longer timeout for streaming)
    const controller = new AbortController();
    // Callers may ask for more time (complex Video questions); never past the edge limit.
    const requested = Number(parsedPrompt.timeout_ms) || 0;
    const callTimeout = Math.min(Math.max(requested, enableStreaming ? STREAMING_TIMEOUT_MS : TIMEOUT_MS), 140000);
    const timeoutId = setTimeout(() => controller.abort(), callTimeout);

    const chatHeaders: Record<string, string> = {
      "Content-Type": "application/json",
      "Authorization": `Bearer ${OPENAI_API_KEY}`
    };
    
    // Add organization header if available
    if (OPENAI_ORG_ID) {
      chatHeaders["OpenAI-Organization"] = OPENAI_ORG_ID;
    }

    const targetUrl = useResponsesApi ? OPENAI_RESPONSES_URL : OPENAI_CHAT_URL;

    const response = await fetch(targetUrl, {
      method: "POST",
      headers: chatHeaders,
      body: JSON.stringify(payload),
      signal: controller.signal
    });

    clearTimeout(timeoutId);

    if (!response.ok) {
      const error = await response.text();
      console.error('OpenAI API error:', { status: response.status, error, payload });
      return new Response(JSON.stringify({ 
        error: `OpenAI error: ${response.status}`,
        details: error,
        payload_info: {
          endpoint: useResponsesApi ? 'responses' : 'chat.completions',
          model: payload.model,
          max_tokens: payload.max_tokens,
          max_completion_tokens: payload.max_completion_tokens,
          max_output_tokens: payload.max_output_tokens,
          messages_count: Array.isArray(payload.messages) ? payload.messages.length : undefined,
          input_count: Array.isArray(payload.input) ? payload.input.length : undefined,
        }
      }), {
        status: response.status,
        headers: corsHeaders
      });
    }

    // Handle streaming response
    if (enableStreaming && response.body) {
      // Create a TransformStream to process SSE data and forward it
      const encoder = new TextEncoder();
      const decoder = new TextDecoder();
      let buffer = ''; // Buffer for incomplete lines

      const transformStream = new TransformStream({
        transform(chunk, controller) {
          // Append to buffer instead of processing immediately
          buffer += decoder.decode(chunk, { stream: true });
          const lines = buffer.split('\n');

          // Keep last line in buffer (might be incomplete)
          buffer = lines.pop() || '';

          for (const line of lines) {
            if (!line.trim()) continue; // Skip empty lines

            if (line.startsWith('data: ')) {
              const data = line.slice(6);
              if (data === '[DONE]') {
                // Send done signal
                console.log('[STREAM] Received [DONE] signal');
                controller.enqueue(encoder.encode('data: [DONE]\n\n'));
                continue;
              }

              try {
                const parsed = JSON.parse(data);
                const eventType = parsed.type || 'unknown';

                const content = useResponsesApi
                  ? extractResponsesSSEContent(parsed)
                  : (parsed.choices?.[0]?.delta?.content || '');

                if (content) {
                  // Forward the content chunk as SSE
                  console.log(`[STREAM] Forwarding content chunk: type=${eventType}, length=${content.length}`);
                  controller.enqueue(encoder.encode(`data: ${JSON.stringify({ content })}\n\n`));
                } else {
                  // Log events without content for debugging
                  console.log(`[STREAM] Event without content: type=${eventType}`);
                }

                if (useResponsesApi && parsed.type === 'response.completed') {
                  console.log('[STREAM] Response completed, sending [DONE]');
                  controller.enqueue(encoder.encode('data: [DONE]\n\n'));
                }
              } catch (error) {
                // Log parse errors for debugging
                console.error('[STREAM] Parse error:', error, 'Data:', data.substring(0, 200));
              }
            }
          }
        },
        flush() {
          // Process any remaining buffered data
          if (buffer.trim()) {
            console.log('[STREAM] Flushing remaining buffer:', buffer.substring(0, 100));
          }
        }
      });
      
      // Pipe the OpenAI response through our transform
      const readableStream = response.body.pipeThrough(transformStream);
      
      return new Response(readableStream, {
        headers: streamingCorsHeaders
      });
    }

    // Non-streaming response
    let data = await response.json();
    let content = useResponsesApi
      ? extractResponsesOutputText(data as Record<string, unknown>)
      : data.choices?.[0]?.message?.content;

  if (shouldRetryForIncompleteMaxTokens(useResponsesApi, data as Record<string, unknown>)) {
      const originalContent = String(content || '');
      const runRetry = async (previousMaxOutputTokens: number, label: 'first' | 'second') => {
        const retryMaxOutputTokens = Math.max(previousMaxOutputTokens * 2, 160);
        const retryPayload = {
          ...payload,
          max_output_tokens: retryMaxOutputTokens,
          reasoning: normalizeReasoning(model, { effort: 'low' }),
        };

        console.warn(`Retrying Responses request (${label}) after incomplete max_output_tokens`, {
          model,
          previous_max_output_tokens: previousMaxOutputTokens,
          retry_max_output_tokens: retryMaxOutputTokens,
        });

        const retryResponse = await fetch(targetUrl, {
          method: "POST",
          headers: chatHeaders,
          body: JSON.stringify(retryPayload),
          signal: controller.signal
        });

        if (!retryResponse.ok) {
          const retryError = await retryResponse.text();
          console.error('OpenAI retry error:', { status: retryResponse.status, retryError, label });
          return new Response(JSON.stringify({
            error: `OpenAI retry error: ${retryResponse.status}`,
            details: retryError,
            retry: label,
          }), {
            status: retryResponse.status,
            headers: corsHeaders,
          });
        }

        const retryData = await retryResponse.json();
        const retryContent = extractResponsesOutputText(retryData as Record<string, unknown>);
        return { retryData, retryContent, retryMaxOutputTokens };
      };

      const initialMaxOutputTokens = Number(payload.max_output_tokens || 0);
      const firstRetryResult = await runRetry(initialMaxOutputTokens, 'first');
      if (firstRetryResult instanceof Response) return firstRetryResult;

      data = firstRetryResult.retryData;
      content = firstRetryResult.retryContent || originalContent;

      if (shouldRetryForIncompleteMaxTokens(useResponsesApi, data as Record<string, unknown>)) {
        const secondRetryResult = await runRetry(firstRetryResult.retryMaxOutputTokens, 'second');
        if (secondRetryResult instanceof Response) return secondRetryResult;

        data = secondRetryResult.retryData;
        const secondContent = secondRetryResult.retryContent;
        content = secondContent && secondContent.trim().length > 0 ? secondContent : content;
      }
    }
    
    if (!content) {
      const diagnosticInfo = useResponsesApi
        ? {
            endpoint: 'responses',
            has_output_text: Object.prototype.hasOwnProperty.call(data, 'output_text'),
            output_text_type: Array.isArray((data as Record<string, unknown>).output_text)
              ? 'array'
              : typeof (data as Record<string, unknown>).output_text,
            output_type: Array.isArray((data as Record<string, unknown>).output)
              ? 'array'
              : typeof (data as Record<string, unknown>).output,
            output_length: Array.isArray((data as Record<string, unknown>).output)
              ? ((data as Record<string, unknown>).output as unknown[]).length
              : null,
          }
        : { endpoint: 'chat.completions' };

      console.error('No content extracted from OpenAI response', diagnosticInfo);

      return new Response(JSON.stringify({
        error: 'No content in OpenAI response',
        diagnostic: diagnosticInfo,
        openai: data,
      }), {
        status: 502,
        headers: {
          ...corsHeaders,
          "Content-Type": "application/json"
        }
      });
    }

    return new Response(JSON.stringify({
      text: content,
      openai: data
    }), {
      headers: {
        ...corsHeaders,
        "Content-Type": "application/json"
      }
    });

  } catch (err) {
    console.error('Edge function error:', err);
    const errorMessage = err instanceof Error ? err.message : String(err);
    return new Response(JSON.stringify({ error: errorMessage }), {
      status: 500,
      headers: corsHeaders
    });
  }
});
