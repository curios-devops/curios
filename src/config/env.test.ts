import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { env } from './env.ts';

// Anything named VITE_ ships inside the public bundle. Only these are meant to be public: the
// Supabase anon key, Stripe's publishable key and Mapbox's public (pk.) token, which the map
// itself needs in the browser and Mapbox restricts by URL, and the ArcGIS key for satellite
// tiles (a "public application" key: basemap tiles only, restricted by referrer in Esri's console).
const PUBLIC_KEYS = new Set(['VITE_SUPABASE_ANON_KEY', 'VITE_STRIPE_PUBLISHABLE_KEY', 'VITE_MAPBOX_TOKEN', 'VITE_ARCGIS_KEY']);

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return sourceFiles(path);
    return /\.(ts|tsx|js|jsx)$/.test(name) ? [path] : [];
  });
}

describe('frontend env configuration', () => {
  it('never exposes private third-party API keys on the client env object', () => {
    const keys = Object.keys(env);
    expect(keys).not.toContain('rapidapi');
    expect(keys).not.toContain('brave');
    expect(keys).not.toContain('tavily');
    expect(keys).not.toContain('google');
    expect(keys).not.toContain('pexels');
    expect(keys).not.toContain('openai');
  });

  it('reads no private key, secret or token from VITE_ vars anywhere in the app, so none can reach the bundle', () => {
    const leaks: string[] = [];
    for (const file of sourceFiles(join(process.cwd(), 'src'))) {
      for (const [name] of readFileSync(file, 'utf8').matchAll(/VITE_[A-Z0-9_]*(?:KEY|SECRET|TOKEN)[A-Z0-9_]*/g)) {
        if (!PUBLIC_KEYS.has(name)) leaks.push(`${file}: ${name}`);
      }
    }
    expect(leaks).toEqual([]);
  });

  it('keeps home feed count bounded to at least 1', () => {
    expect(env.home.feedCount).toBeGreaterThanOrEqual(1);
  });
});
