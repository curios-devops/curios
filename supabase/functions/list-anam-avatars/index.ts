// Read-only view of our Anam catalog (stock + our custom avatars, and the voices), for picking the
// cast of the Avatar: GET ?kind=avatars|voices|personas&search=…&page=1. Nothing is created or changed.
const ANAM_API_KEY = (Deno.env.get('ANAM_API_KEY') || '').replace(/\s+/g, '');

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'GET, OPTIONS',
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });

const pick = (r: Record<string, unknown>, keys: string[]) =>
  Object.fromEntries(keys.filter((k) => r[k] !== undefined && r[k] !== null).map((k) => [k, r[k]]));

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'GET') return json({ error: 'Method not allowed' }, 405);
  if (!ANAM_API_KEY) return json({ error: 'Anam API key not configured' }, 500);

  const params = new URL(req.url).searchParams;
  const kind = (['voices', 'personas'] as const).find((k) => k === params.get('kind')) ?? 'avatars';
  const url = new URL(`https://api.anam.ai/v1/${kind}`);
  url.searchParams.set('page', String(Math.max(1, Number(params.get('page')) || 1)));
  url.searchParams.set('perPage', '100');
  const search = params.get('search');
  if (search) url.searchParams.set('search', search.slice(0, 60));

  const res = await fetch(url, { headers: { Authorization: `Bearer ${ANAM_API_KEY}` } });
  if (!res.ok) return json({ error: `Anam API error: ${res.status}` }, 502);
  const data = await res.json();
  const rows: Record<string, unknown>[] = Array.isArray(data?.data) ? data.data : Array.isArray(data) ? data : [];
  const keys = {
    avatars: ['id', 'displayName', 'name', 'variantName', 'gender', 'imageUrl', 'videoUrl', 'model', 'avatarModel', 'createdByOrganizationId', 'isCustom', 'description'],
    voices: ['id', 'displayName', 'name', 'gender', 'country', 'language', 'provider', 'providerVoiceId', 'description'],
    personas: ['id', 'name', 'description', 'avatar', 'voice', 'avatarModel', 'languageCode'],
  }[kind];
  return json({ [kind]: rows.map((r) => pick(r, keys)), meta: data?.meta ?? null });
});
