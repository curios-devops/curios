import { describe, it, expect, vi, beforeEach } from 'vitest';

let mockResponse: { data: unknown; error: unknown } = { data: null, error: null };

vi.mock('../../lib/supabase.ts', () => ({
  supabase: { functions: { invoke: async () => mockResponse } },
}));

import { classifyIntent } from './intentRouter.ts';

describe('classifyIntent (Auto mode router)', () => {
  // Movie 🍿 relies on this pass-through to catch titles/actors the local list can't know.
  it('passes the movie probability through', async () => {
    mockResponse = { data: { mode: 'search', buyProbability: 0.01, movieProbability: 0.93, backend: 'decisions' }, error: null };
    expect((await classifyIntent('what has Tom Hanks been in lately')).movieProbability).toBe(0.93);
  });
  // Music 🎵 has no local detection: Auto reaches the Music page only through this value.
  it('passes the music probability through', async () => {
    mockResponse = { data: { mode: 'search', buyProbability: 0, movieProbability: 0.01, musicProbability: 0.99, backend: 'decisions' }, error: null };
    expect((await classifyIntent('¿quién canta Despacito?')).musicProbability).toBe(0.99);
  });

  it('passes the game probability through, so Auto can open the Games page', async () => {
    mockResponse = { data: { mode: 'search', buyProbability: 0, movieProbability: 0.02, musicProbability: 0.01, gameProbability: 0.97, backend: 'decisions' }, error: null };
    expect((await classifyIntent('tips to beat Elden Ring')).gameProbability).toBe(0.97);
  });

  // Maps 🗺️ has no local detection: "restaurants near me open later" reaches the map only through this value.
  it('passes the maps probability through, so Auto can open the AI map', async () => {
    mockResponse = { data: { mode: 'search', buyProbability: 0.03, gameProbability: 0, mapsProbability: 0.94, backend: 'decisions' }, error: null };
    expect((await classifyIntent('restaurantes cerca abiertos en dos horas')).mapsProbability).toBe(0.94);
  });

  it('passes the social predicate through (it picks the Social page or tab)', async () => {
    mockResponse = { data: { mode: 'search', buyProbability: 0.02, socialProbability: 0.88, backend: 'decisions' }, error: null };
    expect((await classifyIntent('what are people saying about cursor on reddit')).socialProbability).toBe(0.88);
  });

  beforeEach(() => {
    mockResponse = { data: null, error: null };
  });

  // Auto exists to route people OUT of Search when another mode fits better — the router must
  // pass Video and Character through, not collapse them into search.
  it('passes the question language through, so Auto Detect can switch the interface to it', async () => {
    mockResponse = { data: { mode: 'search', buyProbability: 0, language: 'ca', backend: 'decisions' }, error: null };
    expect((await classifyIntent('Per què plou tant a Girona')).language).toBe('ca');
  });

  it('passes Video (movie) and Character decisions through', async () => {
    mockResponse = { data: { mode: 'movie', buyProbability: 0.02, backend: 'decisions' }, error: null };
    expect(await classifyIntent('how do black holes form')).toEqual({ mode: 'movie', buyProbability: 0.02, movieProbability: null, musicProbability: null, gameProbability: null, mapsProbability: null, socialProbability: null, language: null });

    mockResponse = { data: { mode: 'character', buyProbability: 0.01, backend: 'decisions' }, error: null };
    expect((await classifyIntent('can we practice my job interview')).mode).toBe('character');
  });

  // Cinematic was merged into Video and must never be a route target, even if the server sends it.
  it('maps retired or unknown modes to search', async () => {
    mockResponse = { data: { mode: 'cinematic', buyProbability: null }, error: null };
    expect(await classifyIntent('x')).toEqual({ mode: 'search', buyProbability: null, movieProbability: null, musicProbability: null, gameProbability: null, mapsProbability: null, socialProbability: null, language: null });
  });

  // buyProbability null tells the caller the server fell back and it must resolve buy intent
  // locally — a missing value must not be read as "no buy intent" (0).
  it('keeps buyProbability null when the server fell back', async () => {
    mockResponse = { data: { mode: 'search', backend: 'gpt-5' }, error: null };
    expect((await classifyIntent('best running shoes')).buyProbability).toBeNull();
  });

  // Auto must never block the user.
  it('degrades to search on errors and empty input', async () => {
    mockResponse = { data: null, error: new Error('boom') };
    expect(await classifyIntent('anything')).toEqual({ mode: 'search', buyProbability: null, movieProbability: null, musicProbability: null, gameProbability: null, mapsProbability: null, socialProbability: null, language: null });
    expect(await classifyIntent('   ')).toEqual({ mode: 'search', buyProbability: null, movieProbability: null, musicProbability: null, gameProbability: null, mapsProbability: null, socialProbability: null, language: null });
  });
});
