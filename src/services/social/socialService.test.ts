import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../lib/edgeAuth', () => ({ edgeBearerToken: async () => 'anon' }));

import { mergeSocial, runSocialSearch, type SocialResult } from './socialService';

const video = (id: string, platform: SocialResult['platform'] = 'tiktok'): SocialResult => ({
  id: `${platform}:${id}`, platform, type: 'video', title: id, url: `https://x/${id}`, source: 'oriane',
});
const thread = (id: string): SocialResult => ({
  id: `reddit:${id}`, platform: 'reddit', type: 'thread', title: id, url: `https://r/${id}`, source: 'monid',
});

let answers: Record<string, () => Promise<Response>>;
const calls: string[] = [];

beforeEach(() => {
  calls.length = 0;
  vi.stubGlobal('fetch', vi.fn(async (_url: string, init: RequestInit) => {
    const { source } = JSON.parse(String(init.body));
    calls.push(source);
    return answers[source]();
  }));
});
afterEach(() => vi.unstubAllGlobals());

const ok = (results: SocialResult[]) => async () => new Response(JSON.stringify({ results }), { status: 200 });

describe('runSocialSearch', () => {
  it('shows each source as it answers and merges them, videos first', async () => {
    answers = { videos: ok([video('a')]), reddit: ok([thread('t')]), youtube: ok([video('y', 'youtube')]) };
    const updates: number[] = [];
    const results = await runSocialSearch('what are people saying about zebras', (_r, pending) => updates.push(pending));
    expect(updates).toHaveLength(3);
    expect(updates[updates.length - 1]).toBe(0);
    expect(results.map((r) => r.type)).toEqual(['video', 'video', 'thread']);
  });

  it('keeps the sources that answered when another one fails (partial results are not empty)', async () => {
    answers = {
      videos: async () => new Response('boom', { status: 500 }),
      reddit: async () => { throw new TypeError('network'); },
      youtube: ok([video('y', 'youtube')]),
    };
    const results = await runSocialSearch('opinions about giraffes', () => {});
    expect(results.map((r) => r.id)).toEqual(['youtube:y']);
  });

  it('ends empty when every source is empty or down, so the page falls back to Search', async () => {
    answers = { videos: ok([]), reddit: async () => new Response('{}', { status: 502 }), youtube: ok([]) };
    expect(await runSocialSearch('posts about okapis', () => {})).toEqual([]);
  });

  it('does not call a source twice for the same question', async () => {
    answers = { videos: ok([video('b')]), reddit: ok([]), youtube: ok([]) };
    await runSocialSearch('videos about lemurs', () => {});
    await runSocialSearch('videos about lemurs', () => {});
    expect(calls).toHaveLength(3);
  });

  it('asks a failed source again next time', async () => {
    answers = { videos: async () => new Response('x', { status: 500 }), reddit: ok([]), youtube: ok([]) };
    await runSocialSearch('clips about tapirs', () => {});
    answers.videos = ok([video('c')]);
    const results = await runSocialSearch('clips about tapirs', () => {});
    expect(results.map((r) => r.id)).toEqual(['tiktok:c']);
  });
});

describe('mergeSocial', () => {
  it('keeps one card per video when two sources return it', () => {
    const merged = mergeSocial([video('same', 'youtube')], [{ ...video('same', 'youtube'), source: 'monid' }, video('new')]);
    expect(merged.map((r) => r.id)).toEqual(['youtube:same', 'tiktok:new']);
  });
});
