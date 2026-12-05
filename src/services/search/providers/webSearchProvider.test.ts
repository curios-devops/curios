import { describe, it, expect, vi, beforeEach } from 'vitest';

const calls: { engine: string; opts: unknown }[] = [];
const fake = (engine: string, n: number) => Array.from({ length: n }, (_, i) => ({ title: `${engine}${i}`, url: `https://${engine}.test/${i}`, snippet: '' }));
let counts = { exa: 0, tavily: 0, octen: 0 };

vi.mock('./engines/exaService', () => ({
  searchExa: async (_q: string, _n: number, opts: unknown) => {
    calls.push({ engine: 'exa', opts });
    return fake('exa', counts.exa);
  },
}));
vi.mock('../../../commonService/searchTools/tavilyService', () => ({
  searchWithTavily: async (_q: string, _d: string, opts: unknown) => {
    calls.push({ engine: 'tavily', opts });
    return { results: fake('tavily', counts.tavily).map((r) => ({ ...r, content: '' })), images: [] };
  },
}));
vi.mock('./engines/octenService', () => ({
  searchOcten: async (_q: string, opts: unknown) => { calls.push({ engine: 'octen', opts }); return { web: fake('octen', counts.octen), images: [] }; },
}));
vi.mock('../searchLocale', () => ({
  searchLocale: async () => ({ language: 'es', countryCode: 'cl', countryName: 'chile' }),
  SEARCH_COUNT: 20,
  MIN_FILTERED: 10,
}));

import { executeWebSearch, withinTime } from './webSearchProvider';

describe('executeWebSearch — Exa → Tavily → Octen', () => {
  beforeEach(() => { calls.length = 0; counts = { exa: 0, tavily: 0, octen: 0 }; });

  // One engine when it suffices: extra engines cost money.
  it('stops at Exa when it brings 10 or more, filtered by the reader\'s country', async () => {
    counts.exa = 14;
    expect(await executeWebSearch('q')).toHaveLength(14);
    expect(calls.map((c) => c.engine)).toEqual(['exa']);
    expect(calls[0].opts).toEqual({ userLocation: 'cl' });
  });

  // Fewer than 10 → fallback with the filters lifted, so more sources come in.
  it('falls back in order without filters and merges until there are 10', async () => {
    counts = { exa: 4, tavily: 8, octen: 9 };
    const results = await executeWebSearch('q');
    expect(calls.map((c) => c.engine)).toEqual(['exa', 'tavily']);
    expect(calls[1].opts).toEqual({ maxResults: 20 });
    expect(results.map((r) => r.url)).toContain('https://exa.test/0');
    expect(results).toHaveLength(12);
  });

  it('reaches Octen only when Exa and Tavily together stay under 10', async () => {
    counts = { exa: 2, tavily: 3, octen: 9 };
    const results = await executeWebSearch('q');
    expect(calls.map((c) => c.engine)).toEqual(['exa', 'tavily', 'octen']);
    expect(calls[2].opts).toEqual({ count: 20 });
    expect(results).toHaveLength(14);
  });

  it('never returns more than 20', async () => {
    counts = { exa: 5, tavily: 20, octen: 0 };
    expect(await executeWebSearch('q')).toHaveLength(20);
  });
});

describe('withinTime', () => {
  // A slow engine must not hold the answer: the next engine runs instead.
  it('gives up on an engine slower than the wait', async () => {
    const slow = new Promise<number[]>((r) => setTimeout(() => r([1]), 50));
    expect(await withinTime(slow, 10)).toEqual([]);
  });

  it('treats an error as no results', async () => {
    expect(await withinTime(Promise.reject(new Error('x')), 10)).toEqual([]);
  });
});
