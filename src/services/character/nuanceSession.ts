// Nuance Live session (English only). Unlike Anam, the persona has its own brain and voice and
// hears the user's mic directly, so follow-ups spoken to it are answered by Nuance. What we hand it
// is our researched answer to the first and typed questions, as an instruction to tell it in its
// own words (Nuance can't speak exact text). The SDK loads only when a Nuance persona is picked.

import type { Conversation } from '@nuancelabs/js-sdk';
import type { HalfBodyPreset } from './halfBodyCatalog';
import { invokeCharacter } from './talkTime';
import { mark } from './timing';

/** Nuance caps one instruction at 2,000 characters. */
const MAX_INSTRUCTION = 1900;

export interface LiveNuance {
  close: () => Promise<void>;
  /** Have the persona tell `answer` (to `question`) in its own words. */
  tell: (question: string, answer: string) => Promise<void>;
  /** Have the persona do this now (e.g. say goodbye). */
  instruct: (instructions: string) => Promise<void>;
  onSpeaking: (handler: (speaking: boolean) => void) => void;
  onSpokenText: (handler: (chunk: string) => void) => void;
}

export function tellInstruction(question: string, answer: string) {
  const text = `The user asked: "${question.slice(0, 300)}". Tell them this answer warmly in your own words, briefly, in English: ${answer}`;
  return text.slice(0, MAX_INSTRUCTION);
}

export async function startNuanceSession(
  preset: HalfBodyPreset,
  video: HTMLVideoElement,
  maxSeconds: number,
  onStatus: (status: 'connecting' | 'live' | 'closed' | 'error', detail?: string) => void,
): Promise<LiveNuance> {
  onStatus('connecting');
  const { createNuanceConversation } = await import('@nuancelabs/js-sdk');
  const systemPrompt = `You are ${preset.name}, a friendly guide in Curios, an app for curious people. Speak naturally and briefly, like a person on a video call. When the app gives you an answer to pass on, keep its facts.`;
  const conversation: Conversation = createNuanceConversation({
    token: async () => {
      mark('nuance token → request');
      const { token } = await invokeCharacter<{ token: string }>({ action: 'nuance-token', personaId: preset.nuancePersona, systemPrompt });
      return token;
    },
    maxSessionSeconds: Math.max(10, Math.round(maxSeconds)),
    mediaDevices: { cameraEnabled: false },
  });
  const audio = new Audio();
  audio.autoplay = true;
  const speakingHandlers: Array<(s: boolean) => void> = [];
  const textHandlers: Array<(chunk: string) => void> = [];
  let closing = false;

  conversation.onChange((e) => {
    if (e.type === 'tracks-changed') {
      conversation.avatar.videoTrack?.attach(video);
      conversation.avatar.audioTrack?.attach(audio);
    }
    if (e.type === 'avatar-presented') { mark('nuance presented (LIVE)'); onStatus('live'); }
    if (e.type === 'speaking-changed' && e.participant === 'avatar') speakingHandlers.forEach((h) => h(e.isSpeaking));
    if (e.type === 'session-ended' && !closing) onStatus('closed', e.message);
  });
  conversation.onInterfaceEvent((e) => {
    if (e.type === 'session.output_transcript.delta' && typeof e.delta === 'string') textHandlers.forEach((h) => h(e.delta as string));
  });

  // On stage once presented; an end before that (refused, no credits) fails the start.
  const presented = new Promise<void>((resolve, reject) => conversation.onChange((e) => {
    if (e.type === 'avatar-presented') resolve();
    if (e.type === 'session-ended') reject(e.error ?? new Error(e.message || 'Nuance ended the session'));
  }));
  await conversation.connect();
  await presented;

  return {
    tell: (question, answer) => conversation.sendInterfaceEvent({ type: 'response.create', response: { instructions: tellInstruction(question, answer) } }),
    instruct: (instructions) => conversation.sendInterfaceEvent({ type: 'response.create', response: { instructions: instructions.slice(0, MAX_INSTRUCTION) } }),
    onSpeaking: (h) => { speakingHandlers.push(h); },
    onSpokenText: (h) => { textHandlers.push(h); },
    close: async () => {
      if (closing) return;
      closing = true;
      try { await conversation.disconnect(); } catch { /* already ended */ }
      onStatus('closed');
    },
  };
}
