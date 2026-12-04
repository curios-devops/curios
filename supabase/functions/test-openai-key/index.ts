// Disabled debug endpoint — never expose OPENAI_API_KEY in HTTP responses.
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { buildCorsHeaders } from "../_shared/security.ts";

// @ts-ignore: Deno global
const env = (k: string) => Deno.env.get(k);

// @ts-ignore: Deno global
Deno.serve((req: Request) => {
  const corsHeaders = buildCorsHeaders(req, env, "GET, POST, OPTIONS");
  if (req.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: corsHeaders });
  }
  return new Response(
    JSON.stringify({ error: "Endpoint disabled for security" }),
    {
      status: 410,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    },
  );
});
