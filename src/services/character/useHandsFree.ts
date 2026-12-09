// The Avatar's open mic: the conversation goes on by voice without pressing anything. While it is
// on and the presenter is neither speaking nor thinking, it listens; someone talks and pauses → the
// utterance (an audio clip) goes to onUtterance, and it waits for the next turn. The voice
// processing stays on (echo cancellation), so the presenter's own voice isn't taken for the user's.
import { useEffect, useRef, useState } from 'react';
import { pauseAfterSound } from '../music/listen/meter';

/** After the presenter stops speaking, wait this long before listening (its last word's tail). */
const REARM_MS = 600;

export function useHandsFree(active: boolean, onUtterance: (clip: Blob) => void): { listening: boolean; error: string | null } {
  const [listening, setListening] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const handler = useRef(onUtterance);
  handler.current = onUtterance;

  useEffect(() => {
    if (!active) return;
    let over = false;
    let stream: MediaStream | null = null;
    let recorder: MediaRecorder | null = null;
    const timer = setTimeout(async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      } catch {
        if (!over) setError('Microphone access is needed to talk.');
        return;
      }
      if (over) { stream.getTracks().forEach((t) => t.stop()); return; }
      setError(null);
      const mimeType = ['audio/webm;codecs=opus', 'audio/mp4'].find((m) => MediaRecorder.isTypeSupported(m));
      const rec = (recorder = new MediaRecorder(stream, mimeType ? { mimeType } : undefined));
      const chunks: Blob[] = [];
      rec.ondataavailable = (e) => { if (e.data.size > 0) chunks.push(e.data); };
      const stopped = new Promise((r) => { rec.onstop = r; });
      rec.start(500);
      setListening(true);
      const meter = pauseAfterSound(stream, () => over);
      await meter.paused;
      if (over) return;
      over = true;
      rec.stop();
      stream.getTracks().forEach((t) => t.stop());
      await stopped;
      setListening(false);
      handler.current(new Blob(chunks, { type: rec.mimeType || 'audio/webm' }));
    }, REARM_MS);
    return () => {
      over = true;
      clearTimeout(timer);
      if (recorder && recorder.state !== 'inactive') recorder.stop();
      stream?.getTracks().forEach((t) => t.stop());
      setListening(false);
    };
  }, [active]);

  return { listening, error };
}
