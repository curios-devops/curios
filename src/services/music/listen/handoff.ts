// The listener's recording, handed from the Home listener to the Avatar page: speech was heard, the
// Avatar opens at once, and the sentence being said keeps recording there — nothing said is lost
// and the mic isn't asked for again. One use, and only while fresh.

export interface Handoff {
  stream: MediaStream;
  recorder: MediaRecorder;
  /** Filled by the recorder as it goes (the clip so far, then the rest). */
  chunks: Blob[];
  stopped: Promise<unknown>;
  at: number;
}

const FRESH_MS = 8000;
let held: Handoff | null = null;

export function handOff(h: Omit<Handoff, 'at'>) {
  dropHandoff();
  held = { ...h, at: Date.now() };
  // Nobody picked it up (the page never opened): stop the mic.
  const mine = held;
  setTimeout(() => { if (held === mine) dropHandoff(); }, FRESH_MS);
}

export function takeHandoff(): Handoff | null {
  const h = held;
  if (h && Date.now() - h.at < FRESH_MS && h.recorder.state === 'recording') { held = null; return h; }
  dropHandoff();
  return null;
}

function dropHandoff() {
  if (!held) return;
  if (held.recorder.state !== 'inactive') held.recorder.stop();
  held.stream.getTracks().forEach((t) => t.stop());
  held = null;
}
