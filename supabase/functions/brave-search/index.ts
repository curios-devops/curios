// Supabase Edge Function for Brave Search API (server-side proxy with Guest & User rate limiting)
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import {
  buildCorsHeaders,
  checkRateLimit,
  getAllowedOrigins,
  isOriginAllowed,
  resolveCaller,
} from "../_shared/security.ts";

// @ts-ignore: Deno is available in Supabase Edge Functions runtime
const env = (k: string) => Deno.env.get(k);
const VALID_TYPES = new Set(["web", "images", "news", "videos"]);

// @ts-ignore
Deno.serve(async (req: Request) => {
  const corsHeaders = buildCorsHeaders(req, env, "POST, OPTIONS");

  if (req.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: corsHeaders });
  }

  if (req.method !== "POST") {
    return new Response(JSON.stringify({ error: "Method not allowed" }), {
      status: 405,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }

  const origin = req.headers.get("origin");
  if (!isOriginAllowed(origin, getAllowedOrigins(env))) {
    return new Response(JSON.stringify({ error: "Origin not allowed" }), {
      status: 403,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }

  try {
    const caller = await resolveCaller(req, env, { allowGuest: false }); // no screen of the app calls this one: no guests
    if (!caller.ok) {
      return new Response(JSON.stringify({ error: caller.error }), {
        status: caller.status,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const perMinuteLimit = caller.kind === "user" ? 60 : 20;
    const rate = checkRateLimit("brave-search:min", caller.actorKey, perMinuteLimit, 60_000);
    if (!rate.allowed) {
      return new Response(JSON.stringify({ error: "Rate limit exceeded" }), {
        status: 429,
        headers: {
          ...corsHeaders,
          "Content-Type": "application/json",
          "Retry-After": String(rate.retryAfterSeconds),
        },
      });
    }

    if (caller.kind === "guest") {
      const hourly = checkRateLimit("brave-search:hour", caller.actorKey, 80, 3_600_000);
      if (!hourly.allowed) {
        return new Response(JSON.stringify({ error: "Guest hourly search limit reached" }), {
          status: 429,
          headers: {
            ...corsHeaders,
            "Content-Type": "application/json",
            "Retry-After": String(hourly.retryAfterSeconds),
          },
        });
      }
    }

    const braveApiKey = env("BRAVE_API_KEY")?.trim();
    if (!braveApiKey) {
      return new Response(JSON.stringify({ error: "Brave API key not configured" }), {
        status: 500,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    let requestBody: { query?: unknown; types?: unknown; type?: unknown };
    try {
      requestBody = await req.json();
    } catch {
      return new Response(JSON.stringify({ error: "Invalid JSON in request body" }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const rawQuery = typeof requestBody?.query === "string" ? requestBody.query.trim() : "";
    if (!rawQuery) {
      return new Response(JSON.stringify({ error: "Query parameter is required" }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }
    const query = rawQuery.slice(0, 400);

    const requestedTypes = Array.isArray(requestBody?.types)
      ? requestBody.types
      : [typeof requestBody?.type === "string" ? requestBody.type : "web"];
    const types = requestedTypes
      .filter((t): t is string => typeof t === "string" && VALID_TYPES.has(t))
      .slice(0, 4);
    if (types.length === 0) types.push("web");

    const getApiUrl = (type: string, q: string): string => {
      if (type === "web") {
        return `https://api.search.brave.com/res/v1/web/search?q=${encodeURIComponent(q)}&text_decorations=false&extra_snippets=true`;
      }
      if (type === "images") {
        return `https://api.search.brave.com/res/v1/images/search?q=${encodeURIComponent(q)}&safesearch=strict&count=20&search_lang=en&country=us&spellcheck=1`;
      }
      if (type === "news") {
        return `https://api.search.brave.com/res/v1/news/search?q=${encodeURIComponent(q)}&count=20&search_lang=en&country=us&spellcheck=1`;
      }
      if (type === "videos") {
        return `https://api.search.brave.com/res/v1/videos/search?q=${encodeURIComponent(q)}&count=20&search_lang=en&country=us&spellcheck=1`;
      }
      return "";
    };

    const results: Record<string, unknown> = {};
    const errors: Record<string, unknown> = {};
    await Promise.all(
      types.map(async (type) => {
        const apiUrl = getApiUrl(type, query);
        if (!apiUrl) {
          errors[type] = "Invalid type";
          return;
        }
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), 30_000);
        try {
          const response = await fetch(apiUrl, {
            method: "GET",
            headers: {
              Accept: "application/json",
              "X-Subscription-Token": braveApiKey,
            },
            signal: controller.signal,
          });
          clearTimeout(timeoutId);
          if (!response.ok) {
            errors[type] = { status: response.status };
            return;
          }
          results[type] = await response.json();
        } catch (fetchError) {
          clearTimeout(timeoutId);
          errors[type] = fetchError instanceof Error ? fetchError.message : "Unknown error";
        }
      }),
    );

    return new Response(
      JSON.stringify({
        success: true,
        query,
        types,
        results,
        errors: Object.keys(errors).length > 0 ? errors : undefined,
      }),
      {
        status: 200,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      },
    );
  } catch (error) {
    console.error("brave-search error:", error instanceof Error ? error.message : String(error));
    return new Response(JSON.stringify({ error: "Internal server error" }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
