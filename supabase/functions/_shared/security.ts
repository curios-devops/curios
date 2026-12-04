// Shared security helpers for Supabase Edge Functions:
// - Restricted CORS headers (env-driven allowlist, no blind `*` on paid/auth endpoints)
// - Real caller identity resolution (distinguishes verified Supabase users vs Guest via IP hash)
// - In-memory per-actor rate limiting (prevents burst/abuse while preserving Guest UX)
// - SSRF-safe external URL validation (for audioUrl/media fetches)
// - Constant-time secret comparison

export type EnvGetter = (name: string) => string | undefined;

export interface CallerContext {
  ok: true;
  kind: 'user' | 'guest';
  userId: string | null;
  email: string | null;
  ipHash: string;
  actorKey: string;
}

export interface CallerError {
  ok: false;
  status: number;
  error: string;
}

export type CallerResult = CallerContext | CallerError;

const DEFAULT_ALLOWED_ORIGINS = [
  'https://curiosai.com',
  'https://www.curiosai.com',
  'http://localhost:5173',
  'http://127.0.0.1:5173',
  'http://localhost:8888',
  'http://127.0.0.1:8888',
];

export function getAllowedOrigins(env: EnvGetter): string[] {
  const raw = env('ALLOWED_ORIGINS');
  if (!raw || !raw.trim()) return DEFAULT_ALLOWED_ORIGINS;
  const parsed = raw
    .split(',')
    .map((o) => o.trim().replace(/\/+$/, ''))
    .filter(Boolean);
  return parsed.length > 0 ? parsed : DEFAULT_ALLOWED_ORIGINS;
}

export function isOriginAllowed(origin: string | null, allowedOrigins: string[]): boolean {
  if (!origin) return true; // Non-browser / server-to-server call (no Origin header)
  const normalized = origin.trim().replace(/\/+$/, '');
  if (allowedOrigins.includes(normalized)) return true;

  try {
    const parsed = new URL(normalized);
    if (parsed.protocol === 'https:' && parsed.hostname.endsWith('.curiosai.com')) {
      return true;
    }
    // This site's own Netlify deploys: deploy-preview-N--curiosai.netlify.app, branch--curiosai…, curiosai.netlify.app.
    if (parsed.protocol === 'https:' && (parsed.hostname === 'curiosai.netlify.app' || parsed.hostname.endsWith('--curiosai.netlify.app'))) {
      return true;
    }
    if (
      (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1') &&
      allowedOrigins.some((a) => a.includes('localhost') || a.includes('127.0.0.1'))
    ) {
      return true;
    }
  } catch {
    return false;
  }
  return false;
}

export function buildCorsHeaders(
  req: Request,
  env: EnvGetter,
  methods = 'POST, OPTIONS',
): Record<string, string> {
  const allowed = getAllowedOrigins(env);
  const origin = req.headers.get('origin');
  const normalizedOrigin = origin?.trim().replace(/\/+$/, '') || '';
  const allowOrigin =
    normalizedOrigin && isOriginAllowed(normalizedOrigin, allowed)
      ? normalizedOrigin
      : allowed[0];

  return {
    'Access-Control-Allow-Origin': allowOrigin,
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-retention-secret',
    'Access-Control-Allow-Methods': methods,
    'Vary': 'Origin',
    'X-Content-Type-Options': 'nosniff',
  };
}

export function getClientIp(req: Request): string {
  const forwarded = req.headers.get('x-forwarded-for');
  if (forwarded) {
    const first = forwarded.split(',')[0]?.trim();
    if (first) return first;
  }
  return (
    req.headers.get('cf-connecting-ip')?.trim() ||
    req.headers.get('x-real-ip')?.trim() ||
    'unknown'
  );
}

export async function hashIp(req: Request, salt = ''): Promise<string> {
  const ip = getClientIp(req);
  const data = new TextEncoder().encode(`${ip}|${salt}`);
  const digest = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(digest))
    .slice(0, 16)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export function isJwtShape(token: string): boolean {
  const parts = token.split('.');
  return parts.length === 3 && parts.every((p) => p.length > 0);
}

export interface ResolveCallerOptions {
  allowGuest?: boolean;
  requireBearerHeader?: boolean;
  fetchImpl?: typeof fetch;
}

interface VerifiedUser {
  ok: true;
  userId: string;
  email: string | null;
}

interface UnverifiedUser {
  ok: false;
  status: number;
  error: string;
}

// Narration asks once per line; a short cache keeps that from becoming one Auth round trip per line.
const verifiedTokens = new Map<string, { userId: string; email: string | null; until: number }>();
const TOKEN_CACHE_MS = 60_000;
const MAX_CACHED_TOKENS = 2000;

function jwtExpiryMs(token: string): number | null {
  try {
    const payload = token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
    const exp = (JSON.parse(atob(payload)) as { exp?: unknown }).exp;
    return typeof exp === 'number' ? exp * 1000 : null;
  } catch {
    return null;
  }
}

async function verifyUserToken(
  token: string,
  supabaseUrl: string,
  anonKey: string,
  fetchImpl: typeof fetch,
): Promise<VerifiedUser | UnverifiedUser> {
  if (!isJwtShape(token)) {
    return { ok: false, status: 401, error: 'Invalid authorization token' };
  }
  const now = Date.now();
  const cached = verifiedTokens.get(token);
  if (cached && cached.until > now) {
    return { ok: true, userId: cached.userId, email: cached.email };
  }
  if (!supabaseUrl || !anonKey) {
    return { ok: false, status: 500, error: 'Auth verification environment is not configured' };
  }
  try {
    const res = await fetchImpl(`${supabaseUrl}/auth/v1/user`, {
      headers: {
        apikey: anonKey,
        Authorization: `Bearer ${token}`,
      },
    });
    if (!res.ok) {
      return { ok: false, status: 401, error: 'Invalid or expired authorization token' };
    }
    const user = (await res.json().catch(() => null)) as { id?: unknown; email?: unknown } | null;
    const userId = typeof user?.id === 'string' && user.id.trim() ? user.id.trim() : null;
    if (!userId) {
      return { ok: false, status: 401, error: 'Invalid user session' };
    }
    const email = typeof user?.email === 'string' ? user.email.trim().toLowerCase() : null;
    if (verifiedTokens.size >= MAX_CACHED_TOKENS) verifiedTokens.clear();
    const exp = jwtExpiryMs(token);
    verifiedTokens.set(token, { userId, email, until: Math.min(now + TOKEN_CACHE_MS, exp ?? now + TOKEN_CACHE_MS) });
    return { ok: true, userId, email };
  } catch {
    return { ok: false, status: 502, error: 'Auth verification failed' };
  }
}

export async function resolveCaller(
  req: Request,
  env: EnvGetter,
  options: ResolveCallerOptions = {},
): Promise<CallerResult> {
  const { allowGuest = true, requireBearerHeader = false, fetchImpl = fetch } = options;
  const supabaseUrl = (env('SUPABASE_URL') ?? '').trim().replace(/\/+$/, '');
  const anonKey = (env('SUPABASE_ANON_KEY') ?? '').trim();
  const ipHash = await hashIp(req, supabaseUrl);

  const authHeader = req.headers.get('authorization') ?? '';
  if (requireBearerHeader && !authHeader.toLowerCase().startsWith('bearer ')) {
    return { ok: false, status: 401, error: 'Missing authorization' };
  }

  const token = authHeader.replace(/^Bearer\s+/i, '').trim();
  const isAnonToken = !token || (anonKey !== '' && token === anonKey);

  // If a token other than the public anon key is supplied, verify it with Supabase Auth.
  if (!isAnonToken) {
    const verified = await verifyUserToken(token, supabaseUrl, anonKey, fetchImpl);
    if (verified.ok) {
      return {
        ok: true,
        kind: 'user',
        userId: verified.userId,
        email: verified.email,
        ipHash,
        actorKey: `user:${verified.userId}`,
      };
    }
    // A token we cannot verify earns exactly what no token earns: guest, where guests are allowed.
    // The app now sends the session JWT, so a revoked or stale session must not break the screen.
    if (!allowGuest) {
      return { ok: false, status: verified.status, error: verified.error };
    }
  }

  if (!allowGuest) {
    return { ok: false, status: 401, error: 'Authentication required' };
  }

  return {
    ok: true,
    kind: 'guest',
    userId: null,
    email: null,
    ipHash,
    actorKey: `guest:${ipHash}`,
  };
}

interface RateBucketEntry {
  count: number;
  resetAt: number;
}

const rateBuckets = new Map<string, RateBucketEntry>();
const MAX_RATE_BUCKETS = 5000;

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  retryAfterSeconds: number;
}

export function checkRateLimit(
  namespace: string,
  actorKey: string,
  limit: number,
  windowMs: number,
  nowMs = Date.now(),
): RateLimitResult {
  if (limit <= 0) {
    return { allowed: false, remaining: 0, retryAfterSeconds: Math.ceil(windowMs / 1000) };
  }

  if (rateBuckets.size > MAX_RATE_BUCKETS) {
    for (const [key, entry] of rateBuckets.entries()) {
      if (entry.resetAt <= nowMs) rateBuckets.delete(key);
    }
    if (rateBuckets.size > MAX_RATE_BUCKETS) {
      rateBuckets.clear();
    }
  }

  const key = `${namespace}:${actorKey}`;
  const existing = rateBuckets.get(key);
  if (!existing || existing.resetAt <= nowMs) {
    rateBuckets.set(key, { count: 1, resetAt: nowMs + windowMs });
    return {
      allowed: true,
      remaining: Math.max(0, limit - 1),
      retryAfterSeconds: Math.ceil(windowMs / 1000),
    };
  }

  if (existing.count >= limit) {
    return {
      allowed: false,
      remaining: 0,
      retryAfterSeconds: Math.max(1, Math.ceil((existing.resetAt - nowMs) / 1000)),
    };
  }

  existing.count += 1;
  return {
    allowed: true,
    remaining: Math.max(0, limit - existing.count),
    retryAfterSeconds: Math.max(1, Math.ceil((existing.resetAt - nowMs) / 1000)),
  };
}

/**
 * Hourly limits that must survive cold starts and hold across isolates. Counts in Postgres through
 * consume_edge_rate_limit (migration 20261204120000_edge_rate_limits); until that migration is applied,
 * or if the database cannot answer, it falls back to this isolate's memory so callers are never locked out.
 */
export async function checkDurableRateLimit(
  env: EnvGetter,
  namespace: string,
  actorKey: string,
  limit: number,
  windowMs: number,
  fetchImpl: typeof fetch = fetch,
): Promise<RateLimitResult> {
  const supabaseUrl = (env('SUPABASE_URL') ?? '').trim().replace(/\/+$/, '');
  const serviceKey = (env('SUPABASE_SERVICE_ROLE_KEY') ?? '').trim();
  if (supabaseUrl && serviceKey && limit > 0) {
    try {
      const res = await fetchImpl(`${supabaseUrl}/rest/v1/rpc/consume_edge_rate_limit`, {
        method: 'POST',
        headers: {
          apikey: serviceKey,
          Authorization: `Bearer ${serviceKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          p_bucket: namespace,
          p_actor: actorKey,
          p_limit: limit,
          p_window_seconds: Math.ceil(windowMs / 1000),
        }),
      });
      if (res.ok) {
        const rows = (await res.json().catch(() => null)) as unknown;
        const row = (Array.isArray(rows) ? rows[0] : rows) as
          | { allowed?: unknown; remaining?: unknown; retry_after_seconds?: unknown }
          | null;
        if (row && typeof row.allowed === 'boolean') {
          return {
            allowed: row.allowed,
            remaining: typeof row.remaining === 'number' ? row.remaining : 0,
            retryAfterSeconds: Math.max(1, typeof row.retry_after_seconds === 'number' ? row.retry_after_seconds : 1),
          };
        }
      }
    } catch {
      // Fall through to the in-memory count.
    }
  }
  return checkRateLimit(namespace, actorKey, limit, windowMs);
}

export function resetRateLimitsForTests(): void {
  rateBuckets.clear();
  verifiedTokens.clear();
}

export function timingSafeEqual(a: string, b: string): boolean {
  const aBytes = new TextEncoder().encode(a);
  const bBytes = new TextEncoder().encode(b);
  const len = Math.max(aBytes.length, bBytes.length);
  let diff = aBytes.length ^ bBytes.length;
  for (let i = 0; i < len; i += 1) {
    diff |= (aBytes[i] ?? 0) ^ (bBytes[i] ?? 0);
  }
  return diff === 0;
}

export function isUuid(value: string | null | undefined): boolean {
  if (!value) return false;
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value.trim());
}

function isPrivateIpv4(hostname: string): boolean {
  const parts = hostname.split('.');
  if (parts.length !== 4 || parts.some((p) => !/^\d{1,3}$/.test(p))) return false;
  const nums = parts.map((p) => Number(p));
  if (nums.some((n) => n < 0 || n > 255)) return false;

  const [a, b] = nums;
  if (a === 0 || a === 10 || a === 127) return true;
  if (a === 169 && b === 254) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  if (a === 100 && b >= 64 && b <= 127) return true;
  if (a >= 224) return true;
  return false;
}

function isPrivateHost(hostname: string): boolean {
  const host = hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (
    host === 'localhost' ||
    host === '0.0.0.0' ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    host.endsWith('.localhost') ||
    host === 'metadata.google.internal'
  ) {
    return true;
  }

  // Numeric/integer/hex IP aliases (e.g. 2130706433, 0x7f000001)
  if (/^(0x[0-9a-f]+|\d+)$/i.test(host)) return true;

  if (isPrivateIpv4(host)) return true;

  // IPv6 loopback, unspecified, link-local, unique-local, IPv4-mapped
  if (host.includes(':')) {
    if (
      host === '::' ||
      host === '::1' ||
      host.startsWith('fe80:') ||
      host.startsWith('fc') ||
      host.startsWith('fd') ||
      host.startsWith('::ffff:')
    ) {
      return true;
    }
  }

  return false;
}

export interface UrlValidationResult {
  ok: true;
  url: string;
}

export interface UrlValidationError {
  ok: false;
  reason: string;
}

export function validateExternalMediaUrl(rawUrl: string): UrlValidationResult | UrlValidationError {
  if (typeof rawUrl !== 'string' || !rawUrl.trim()) {
    return { ok: false, reason: 'URL is required' };
  }
  const trimmed = rawUrl.trim();
  if (trimmed.length > 2048) {
    return { ok: false, reason: 'URL exceeds maximum length' };
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { ok: false, reason: 'Invalid URL format' };
  }

  if (parsed.protocol !== 'https:') {
    return { ok: false, reason: 'Only HTTPS URLs are permitted' };
  }
  if (parsed.username || parsed.password) {
    return { ok: false, reason: 'Embedded URL credentials are not allowed' };
  }
  if (isPrivateHost(parsed.hostname)) {
    return { ok: false, reason: 'Private or internal network hosts are not allowed' };
  }

  return { ok: true, url: parsed.toString() };
}
