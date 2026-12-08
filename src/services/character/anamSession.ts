// Half-body live session (Anam). Anam renders a talking upper body and speaks
// exactly the text we stream (its own LLM is off: llmId CUSTOMER_CLIENT_V1;
// input audio disabled — our mic flow transcribes and asks the question).
//
// Speech can be queued before the session is ready: the answer starts
// generating in parallel with the connection, and chunks are flushed as soon
// as the avatar is streaming.

import { createClient, AnamEvent } from '@anam-ai/js-sdk';
import type { HalfBodyPreset } from './halfBodyCatalog';
import { mark } from './timing';
import { invokeCharacter } from './talkTime';

type Client = ReturnType<typeof createClient>;
type TalkStream = ReturnType<Client['createTalkMessageStream']>;

/** Text sink that buffers until a live Anam client is attached. */
export class SpeechQueue {
  private pending: Array<{ text: string; end: boolean }> = [];
  private stream: TalkStream | null = null;
  private client: Client | null = null;

  attach(client: Client) {
    this.client = client;
    const queued = this.pending;
    this.pending = [];
    for (const p of queued) this.write(p.text, p.end);
  }

  push(text: string) { this.write(text, false); }
  end() { this.write('', true); }

  private write(text: string, end: boolean) {
    if (!this.client) { this.pending.push({ text, end }); return; }
    if (!this.stream) this.stream = this.client.createTalkMessageStream();
    void this.stream.streamMessageChunk(text, end).catch(() => undefined);
    if (end) this.stream = null; // next answer opens a fresh stream
  }
}

export interface LiveAnam {
  close: () => Promise<void>;
  attachSpeech: (q: SpeechQueue) => void;
  onSpeaking: (handler: (speaking: boolean) => void) => void;
  /** Text the avatar is saying, as it says it (exact captions). */
  onSpokenText: (handler: (chunk: string, endOfSpeech: boolean) => void) => void;
}

type Token = { sessionToken: string; timing?: Record<string, unknown> };
const requestToken = (preset: HalfBodyPreset) =>
  invokeCharacter<Token>({ action: 'anam-token', avatarId: preset.anamAvatarId, voiceId: preset.anamVoiceId, avatarModel: preset.avatarModel });

// A token asked for ahead (the listener heard someone talking): the page that opens next picks it
// up instead of waiting for one. Kept briefly; one use.
const TOKEN_FRESH_MS = 45_000;
let early: { avatarId: string; at: number; token: Promise<Token> } | null = null;

/** Ask for the presenter's session token now, so it's ready when the Avatar page opens. */
export function prefetchAnamToken(preset: HalfBodyPreset) {
  if (preset.engine !== 'anam' || !preset.anamAvatarId) return;
  if (early && early.avatarId === preset.anamAvatarId && Date.now() - early.at < TOKEN_FRESH_MS) return;
  const token = requestToken(preset);
  token.catch(() => undefined); // a failed early token is simply asked for again later
  early = { avatarId: preset.anamAvatarId, at: Date.now(), token };
}

function takeToken(preset: HalfBodyPreset): Promise<Token> {
  const ready = early;
  early = null;
  if (ready && ready.avatarId === preset.anamAvatarId && Date.now() - ready.at < TOKEN_FRESH_MS) {
    return ready.token.catch(() => requestToken(preset));
  }
  return requestToken(preset);
}

export async function startAnamSession(
  preset: HalfBodyPreset,
  videoElementId: string,
  onStatus: (status: 'connecting' | 'live' | 'closed' | 'error', detail?: string) => void,
): Promise<LiveAnam> {
  onStatus('connecting');
  mark('anam token → request');
  const data = await takeToken(preset); // DailyLimitError when today's talk time is used up
  if (!data?.sessionToken) throw new Error('Could not start Anam');
  mark('anam token ← response', data.timing);

  const client = createClient(data.sessionToken, { disableInputAudio: true });
  const speakingHandlers: Array<(s: boolean) => void> = [];
  const textHandlers: Array<(chunk: string, end: boolean) => void> = [];
  let closing = false;

  client.addListener(AnamEvent.VIDEO_PLAY_STARTED, () => { mark('anam first video frame (LIVE)'); onStatus('live'); });
  client.addListener(AnamEvent.CONNECTION_CLOSED, () => { if (!closing) onStatus('closed'); });
  // Persona speech events: content chunks while talking, endOfSpeech when done.
  client.addListener(AnamEvent.MESSAGE_STREAM_EVENT_RECEIVED, ((e: { role?: string; content?: string; endOfSpeech?: boolean }) => {
    if (e.role && e.role !== 'persona') return;
    speakingHandlers.forEach((h) => h(!e.endOfSpeech));
    textHandlers.forEach((h) => h(e.content ?? '', !!e.endOfSpeech));
  }) as never);

  const ready = new Promise<void>((resolve) => client.addListener(AnamEvent.SESSION_READY, () => { mark('anam session ready'); resolve(); }));
  await client.streamToVideoElement(videoElementId);
  await ready;

  return {
    attachSpeech: (q) => q.attach(client),
    onSpeaking: (h) => { speakingHandlers.push(h); },
    onSpokenText: (h) => { textHandlers.push(h); },
    close: async () => {
      if (closing) return;
      closing = true;
      try { await client.stopStreaming(); } catch { /* already stopped */ }
      onStatus('closed');
    },
  };
}
