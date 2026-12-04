import { beforeEach, describe, expect, it } from 'vitest';
import {
  buildCorsHeaders,
  checkDurableRateLimit,
  checkRateLimit,
  isOriginAllowed,
  isUuid,
  resetRateLimitsForTests,
  resolveCaller,
  timingSafeEqual,
  validateExternalMediaUrl,
} from './security.ts';

const makeEnv = (vars: Record<string, string>) => (k: string) => vars[k];

describe('edge security helpers', () => {
  beforeEach(() => {
    resetRateLimitsForTests();
  });

  describe('CORS origin checks', () => {
    it('reflects allowed production and local origins without using wildcard *', () => {
      const env = makeEnv({ ALLOWED_ORIGINS: 'https://curiosai.com,http://localhost:5173' });
      const req = new Request('https://example.com', {
        headers: { origin: 'https://curiosai.com' },
      });
      const headers = buildCorsHeaders(req, env);
      expect(headers['Access-Control-Allow-Origin']).toBe('https://curiosai.com');
      expect(headers['Access-Control-Allow-Origin']).not.toBe('*');
      expect(headers['Vary']).toBe('Origin');
    });

    it("lets this site's Netlify previews call the functions, so a PR can be tried before it ships", () => {
      const allowed = ['https://curiosai.com'];
      expect(isOriginAllowed('https://deploy-preview-93--curiosai.netlify.app', allowed)).toBe(true);
      expect(isOriginAllowed('https://curiosai.netlify.app', allowed)).toBe(true);
      expect(isOriginAllowed('https://curiosai-evil.netlify.app', allowed)).toBe(false);
      expect(isOriginAllowed('https://deploy-preview-1--other.netlify.app', allowed)).toBe(false);
    });

    it('rejects untrusted origins and falls back to primary origin header', () => {
      const allowed = ['https://curiosai.com'];
      expect(isOriginAllowed('https://evil.example', allowed)).toBe(false);
      expect(isOriginAllowed('https://sub.curiosai.com', allowed)).toBe(true);

      const req = new Request('https://example.com', {
        headers: { origin: 'https://evil.example' },
      });
      const headers = buildCorsHeaders(req, makeEnv({ ALLOWED_ORIGINS: 'https://curiosai.com' }));
      expect(headers['Access-Control-Allow-Origin']).toBe('https://curiosai.com');
    });
  });

  describe('resolveCaller', () => {
    const baseEnv = makeEnv({
      SUPABASE_URL: 'https://proj.supabase.co',
      SUPABASE_ANON_KEY: 'anon-key-public',
    });

    it('treats anon key bearer as a guest with hashed IP when allowGuest=true', async () => {
      const req = new Request('https://example.com', {
        headers: {
          authorization: 'Bearer anon-key-public',
          'x-forwarded-for': '203.0.113.10, 10.0.0.1',
        },
      });
      const caller = await resolveCaller(req, baseEnv, { allowGuest: true });
      expect(caller.ok).toBe(true);
      if (caller.ok) {
        expect(caller.kind).toBe('guest');
        expect(caller.userId).toBeNull();
        expect(caller.actorKey).toMatch(/^guest:[0-9a-f]{32}$/);
        expect(caller.ipHash).not.toContain('203.0.113.10');
      }
    });

    it('rejects guest when allowGuest=false', async () => {
      const req = new Request('https://example.com', {
        headers: { authorization: 'Bearer anon-key-public' },
      });
      const caller = await resolveCaller(req, baseEnv, { allowGuest: false });
      expect(caller).toEqual({ ok: false, status: 401, error: 'Authentication required' });
    });

    it('never grants user access to a forged token: guest where guests are allowed, 401 where they are not', async () => {
      const forged = () =>
        new Request('https://example.com', {
          headers: { authorization: 'Bearer header.payload.signature', 'x-forwarded-for': '203.0.113.10' },
        });
      const fakeFetch = async () => new Response('unauthorized', { status: 401 });

      const asGuest = await resolveCaller(forged(), baseEnv, { fetchImpl: fakeFetch as typeof fetch });
      expect(asGuest.ok).toBe(true);
      if (asGuest.ok) {
        expect(asGuest.kind).toBe('guest');
        expect(asGuest.userId).toBeNull();
      }

      const strict = await resolveCaller(forged(), baseEnv, {
        allowGuest: false,
        fetchImpl: fakeFetch as typeof fetch,
      });
      expect(strict).toEqual({
        ok: false,
        status: 401,
        error: 'Invalid or expired authorization token',
      });
    });

    it('asks Supabase Auth once per token, so per-line narration does not pay a round trip each line', async () => {
      let calls = 0;
      const okFetch = async () => {
        calls += 1;
        return new Response(JSON.stringify({ id: 'user-9' }), { status: 200 });
      };
      const req = () => new Request('https://example.com', { headers: { authorization: 'Bearer a.b.c' } });
      await resolveCaller(req(), baseEnv, { fetchImpl: okFetch as typeof fetch });
      const second = await resolveCaller(req(), baseEnv, { fetchImpl: okFetch as typeof fetch });
      expect(calls).toBe(1);
      expect(second.ok && second.kind === 'user' && second.userId).toBe('user-9');
    });

    it('verifies real user JWT via Supabase Auth and returns user context', async () => {
      const req = new Request('https://example.com', {
        headers: { authorization: 'Bearer hdr.pay.sig' },
      });
      const okFetch = async () =>
        new Response(JSON.stringify({ id: 'user-123', email: 'User@CuriosAI.com' }), { status: 200 });
      const caller = await resolveCaller(req, baseEnv, { fetchImpl: okFetch as typeof fetch });
      expect(caller.ok).toBe(true);
      if (caller.ok) {
        expect(caller.kind).toBe('user');
        expect(caller.userId).toBe('user-123');
        expect(caller.email).toBe('user@curiosai.com');
        expect(caller.actorKey).toBe('user:user-123');
      }
    });
  });

  describe('checkRateLimit', () => {
    it('allows requests up to the limit and blocks excess until window resets', () => {
      const r1 = checkRateLimit('tts', 'guest:abc', 2, 60_000, 1000);
      const r2 = checkRateLimit('tts', 'guest:abc', 2, 60_000, 2000);
      const r3 = checkRateLimit('tts', 'guest:abc', 2, 60_000, 3000);
      const r4 = checkRateLimit('tts', 'guest:abc', 2, 60_000, 62_000);

      expect(r1.allowed).toBe(true);
      expect(r1.remaining).toBe(1);
      expect(r2.allowed).toBe(true);
      expect(r2.remaining).toBe(0);
      expect(r3.allowed).toBe(false);
      expect(r3.retryAfterSeconds).toBeGreaterThan(0);
      expect(r4.allowed).toBe(true);
    });
  });

  describe('checkDurableRateLimit', () => {
    const dbEnv = makeEnv({ SUPABASE_URL: 'https://proj.supabase.co', SUPABASE_SERVICE_ROLE_KEY: 'service-role' });

    it('takes the verdict from Postgres, so a cold start cannot reset an hourly quota', async () => {
      let sent: { url: string; body: Record<string, unknown> } | null = null;
      const rpc = async (url: string, init: RequestInit) => {
        sent = { url, body: JSON.parse(String(init.body)) };
        return new Response(JSON.stringify([{ allowed: false, remaining: 0, retry_after_seconds: 1200 }]), { status: 200 });
      };
      const res = await checkDurableRateLimit(dbEnv, 'tts:hour', 'guest:abc', 600, 3_600_000, rpc as unknown as typeof fetch);
      expect(res).toEqual({ allowed: false, remaining: 0, retryAfterSeconds: 1200 });
      expect(sent!.url).toBe('https://proj.supabase.co/rest/v1/rpc/consume_edge_rate_limit');
      expect(sent!.body).toEqual({ p_bucket: 'tts:hour', p_actor: 'guest:abc', p_limit: 600, p_window_seconds: 3600 });
    });

    it('falls back to memory when the migration is missing, so guests are never locked out by a 404', async () => {
      const missing = async () => new Response('not found', { status: 404 });
      const first = await checkDurableRateLimit(dbEnv, 'tts:hour', 'guest:x', 1, 3_600_000, missing as unknown as typeof fetch);
      const second = await checkDurableRateLimit(dbEnv, 'tts:hour', 'guest:x', 1, 3_600_000, missing as unknown as typeof fetch);
      expect(first.allowed).toBe(true);
      expect(second.allowed).toBe(false);
    });
  });

  describe('validateExternalMediaUrl (SSRF protection)', () => {
    it('allows valid public HTTPS media URLs', () => {
      const res = validateExternalMediaUrl('https://cdn.example.com/audio/clip.mp3');
      expect(res.ok).toBe(true);
    });

    it('blocks non-HTTPS, metadata IPs, private RFC1918 ranges, localhost, and credentials', () => {
      const badUrls = [
        'http://cdn.example.com/audio.mp3',
        'https://169.254.169.254/latest/meta-data',
        'https://127.0.0.1:8080/secret',
        'https://10.0.0.5/internal',
        'https://192.168.1.1/admin',
        'https://172.16.0.10/internal',
        'https://localhost/test.mp3',
        'https://metadata.google.internal/computeMetadata/v1/',
        'https://user:pass@cdn.example.com/audio.mp3',
        'https://[::1]/audio.mp3',
      ];
      for (const u of badUrls) {
        expect(validateExternalMediaUrl(u).ok).toBe(false);
      }
    });
  });

  describe('timingSafeEqual and isUuid', () => {
    it('compares secrets safely and validates UUID format', () => {
      expect(timingSafeEqual('secret-123', 'secret-123')).toBe(true);
      expect(timingSafeEqual('secret-123', 'secret-124')).toBe(false);
      expect(timingSafeEqual('short', 'much-longer')).toBe(false);

      expect(isUuid('550e8400-e29b-41d4-a716-446655440000')).toBe(true);
      expect(isUuid('not-a-uuid')).toBe(false);
    });
  });
});
