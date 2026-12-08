// Sleigh bells for Santa's flight, made with the Web Audio API (no sound file). Each shake is a
// handful of small bells: a high tone with inharmonic partials and a quick ring-out. The bells
// fade in, pan from left to right with the sleigh, and fade out. The window opens on a tap, so the
// browser lets it play; it stays quiet.

const PARTIALS = [1, 2.76, 5.4]; // a small bell's inharmonic ratios

function bell(ctx: AudioContext, out: AudioNode, at: number, freq: number, gain: number) {
  const env = ctx.createGain();
  env.gain.setValueAtTime(0, at);
  env.gain.linearRampToValueAtTime(gain, at + 0.004);
  env.gain.exponentialRampToValueAtTime(0.0001, at + 0.35);
  env.connect(out);
  PARTIALS.forEach((ratio, i) => {
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.value = freq * ratio;
    g.gain.value = 1 / (i + 1.5);
    osc.connect(g).connect(env);
    osc.start(at);
    osc.stop(at + 0.4);
  });
}

/** Plays the bells for `seconds`; returns a stop function. */
export function playSleighBells(seconds: number): () => void {
  const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctx) return () => {};
  const ctx = new Ctx();
  const master = ctx.createGain();
  const pan = ctx.createStereoPanner();
  const t0 = ctx.currentTime + 0.05;
  master.gain.setValueAtTime(0, t0);
  master.gain.linearRampToValueAtTime(0.09, t0 + seconds * 0.2);
  master.gain.setValueAtTime(0.09, t0 + seconds * 0.75);
  master.gain.linearRampToValueAtTime(0, t0 + seconds);
  pan.pan.setValueAtTime(-0.8, t0);
  pan.pan.linearRampToValueAtTime(0.8, t0 + seconds);
  master.connect(pan).connect(ctx.destination);

  // A shake about every 0.24 s (the reindeer's trot), each a cluster of 3–5 bells.
  for (let t = 0; t < seconds; t += 0.24) {
    const n = 3 + Math.floor(Math.random() * 3);
    for (let i = 0; i < n; i++) {
      bell(ctx, master, t0 + t + Math.random() * 0.07, 2600 + Math.random() * 1900, 0.5 + Math.random() * 0.5);
    }
  }
  const done = window.setTimeout(() => void ctx.close(), (seconds + 0.6) * 1000);
  return () => {
    window.clearTimeout(done);
    void ctx.close();
  };
}
