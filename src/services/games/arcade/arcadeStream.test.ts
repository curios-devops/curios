import { describe, it, expect, vi, afterEach } from 'vitest';

vi.mock('../../../lib/supabase.ts', () => ({
  supabase: { auth: { getSession: async () => ({ data: { session: null } }) } },
}));

import { repairArcadeGame, STREAM_STALL_MS, type BuildEvent } from './arcadeService';

const enc = new TextEncoder();

/** A Response whose body sends `chunks` and then, unless `end`, stays open without a byte. */
function sse(chunks: string[], end = false): (url: string, init: RequestInit) => Promise<Response> {
  return async (_url, init) => {
    const body = new ReadableStream<Uint8Array>({
      start(c) {
        chunks.forEach((x) => c.enqueue(enc.encode(x)));
        if (end) c.close();
        init.signal?.addEventListener('abort', () => c.error(new DOMException('aborted', 'AbortError')));
      },
    });
    return new Response(body, { status: 200, headers: { 'Content-Type': 'text/event-stream' } });
  };
}

afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

// Seen live: a Zelda-like game threw mid-play, the studio went to "fixing a detail" and never
// came back. The repair now streams like a build and gives up when the stream goes silent.
describe('arcade repair stream', () => {
  it('reports progress and returns the fixed game', async () => {
    const fetchMock = vi.fn(sse([
      ': ping\n\n',
      'data: {"type":"progress","chars":1200}\n\n',
      'data: {"type":"done","game":{"id":"g1","code":"function init(){}"}}\n\n',
    ], true));
    vi.stubGlobal('fetch', fetchMock);
    const events: BuildEvent[] = [];
    const game = await repairArcadeGame('g1', 'boom', 'sonnet', 'es', (e) => events.push(e));
    expect(game.id).toBe('g1');
    expect(events).toEqual([{ type: 'progress', chars: 1200 }]); // the ping is not an event
    expect(JSON.parse(String(fetchMock.mock.calls[0][1].body)).repair).toEqual({ id: 'g1', error: 'boom' });
  });

  it('fails instead of hanging when the stream goes silent', async () => {
    vi.useFakeTimers();
    vi.stubGlobal('fetch', vi.fn(sse(['data: {"type":"progress","chars":10}\n\n'])));
    const result = repairArcadeGame('g1', 'boom', 'sonnet', 'es', () => {}).then(() => 'fixed', () => 'failed');
    await vi.advanceTimersByTimeAsync(STREAM_STALL_MS + 100);
    expect(await result).toBe('failed');
  });

  it('keeps waiting while the server pings (a slow model is not a dead stream)', async () => {
    vi.useFakeTimers();
    let ctrl!: ReadableStreamDefaultController<Uint8Array>;
    vi.stubGlobal('fetch', vi.fn(async () => new Response(new ReadableStream<Uint8Array>({ start(c) { ctrl = c; } }))));
    let settled = false;
    const result = repairArcadeGame('g1', 'boom', 'sonnet', 'es', () => {}).finally(() => { settled = true; });
    for (let i = 0; i < 6; i++) { // 90 s of pings every 15 s
      await vi.advanceTimersByTimeAsync(15_000);
      ctrl.enqueue(enc.encode(': ping\n\n'));
    }
    expect(settled).toBe(false);
    ctrl.enqueue(enc.encode('data: {"type":"done","game":{"id":"g1"}}\n\n'));
    expect((await result).id).toBe('g1');
  });
});
