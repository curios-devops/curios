import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';

const getSession = vi.fn();
vi.mock('./supabase', () => ({ supabase: { auth: { getSession } } }));

import { edgeBearerToken } from './edgeAuth';

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return sourceFiles(path);
    return /\.(ts|tsx)$/.test(name) && !/\.test\./.test(name) ? [path] : [];
  });
}

describe('edgeBearerToken', () => {
  afterEach(() => getSession.mockReset());

  it("sends a signed-in person's own JWT, so they stop sharing their network's guest quota", async () => {
    getSession.mockResolvedValue({ data: { session: { access_token: 'user.jwt.token' } } });
    expect(await edgeBearerToken()).toBe('user.jwt.token');
  });

  it('falls back to the public anon key for guests and when the session cannot be read', async () => {
    const anon = import.meta.env.VITE_SUPABASE_ANON_KEY ?? '';
    getSession.mockResolvedValue({ data: { session: null } });
    expect(await edgeBearerToken()).toBe(anon);
    getSession.mockRejectedValue(new Error('storage unavailable'));
    expect(await edgeBearerToken()).toBe(anon);
  });

  it('is the only way app code authenticates to edge functions (no hard-wired anon bearer)', () => {
    // Dev-only test page, and an unload beacon that cannot await the session.
    const allowed = new Set(['src/components/TestEdgeFunctions.tsx', 'src/services/character/characterSession.ts']);
    const offenders = sourceFiles(join(process.cwd(), 'src'))
      .map((file) => relative(process.cwd(), file))
      .filter((file) => !allowed.has(file))
      .filter((file) =>
        /Bearer \$\{(?:SUPABASE_ANON_KEY|anonKey|supabaseAnonKey|import\.meta\.env\.VITE_SUPABASE_ANON_KEY|env\.supabase\.anonKey)\}/.test(
          readFileSync(file, 'utf8'),
        ),
      );
    expect(offenders).toEqual([]);
  });
});
