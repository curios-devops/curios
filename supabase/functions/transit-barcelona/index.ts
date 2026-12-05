// Barcelona public transport: TMB's route planner (OpenTripPlanner over metro, bus, tram),
// leaving now. Keys stay here (TMB_APP_ID, TMB_APP_KEY). Body { from: [lng, lat], to: [lng, lat] },
// both inside Barcelona's area → TMB's JSON trimmed to { plan: { itineraries } }.
// Without keys, slow (> 3.5 s) or failing → an error at once; the app keeps Mapbox's routes.
import "jsr:@supabase/functions-js/edge-runtime.d.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });
// @ts-ignore: Deno env
const env = (k: string) => (Deno.env.get(k) ?? "").trim();

// Same area as the app's inBarcelona(): [w, s, e, n].
const BBOX = [1.92, 41.27, 2.33, 41.53];
const point = (v: unknown): [number, number] | null => {
  if (!Array.isArray(v) || v.length !== 2) return null;
  const [lng, lat] = v.map(Number);
  return lng >= BBOX[0] && lng <= BBOX[2] && lat >= BBOX[1] && lat <= BBOX[3] ? [lng, lat] : null;
};

/** TMB reads date and time on Barcelona's clock: "MM-DD-YYYY", "hh:mmam". */
function barcelonaNow(now = new Date()) {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-US", {
    timeZone: "Europe/Madrid", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hour12: true,
  }).formatToParts(now).map((x) => [x.type, x.value]));
  return { date: `${p.month}-${p.day}-${p.year}`, time: `${p.hour}:${p.minute}${String(p.dayPeriod).toLowerCase()}` };
}

// @ts-ignore: Deno global
Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (!env("TMB_APP_ID") || !env("TMB_APP_KEY")) return json({ error: "not configured" }, 503);
  const body = await req.json().catch(() => null);
  const from = point(body?.from), to = point(body?.to);
  if (!from || !to) return json({ error: "from and to must be [lng, lat] inside Barcelona" }, 400);

  const { date, time } = barcelonaNow();
  const q = new URLSearchParams({
    app_id: env("TMB_APP_ID"), app_key: env("TMB_APP_KEY"),
    fromPlace: `${from[1]},${from[0]}`, toPlace: `${to[1]},${to[0]}`,
    date, time, arriveBy: "false", mode: "TRANSIT,WALK", showIntermediateStops: "false", numItineraries: "3",
  });
  try {
    const res = await fetch(`https://api.tmb.cat/v1/planner/plan?${q}`, { signal: AbortSignal.timeout(3500) });
    if (!res.ok) return json({ error: `tmb ${res.status}` }, 502);
    const data = await res.json();
    return json({ plan: { itineraries: data?.plan?.itineraries ?? [] } });
  } catch {
    return json({ error: "tmb unavailable" }, 504);
  }
});
