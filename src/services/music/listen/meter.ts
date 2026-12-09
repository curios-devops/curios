// The listener's meter: loudness readings of the mic, and the pause that ends a sentence. Shared by
// the listener (SongListener) and the Avatar's open mic (useHandsFree).
import { LEVEL_MS } from './songRecognition.ts';

/** paused: resolves once there was sound and then a quiet second (someone finished talking; music
 *  rarely pauses). heardAny: whether the meter ever read sound — a meter that reads none can't be trusted. */
export function pauseAfterSound(stream: MediaStream, isOver: () => boolean, onLevel?: (rms: number) => void, alreadyHeard = false): { paused: Promise<void>; heardAny: () => boolean } {
  let heard = alreadyHeard; // a handed-off recording: they were already talking
  const paused = new Promise<void>((resolve) => {
    const ctx = new AudioContext();
    void ctx.resume(); // it can start suspended (no tap counted yet) and would read silence forever
    const analyser = ctx.createAnalyser();
    ctx.createMediaStreamSource(stream).connect(analyser);
    // Chrome may not pull a mic source that leads nowhere (the analyser then reads silence): end it
    // at the speakers, muted.
    const mute = ctx.createGain();
    mute.gain.value = 0;
    analyser.connect(mute).connect(ctx.destination);
    const samples = new Float32Array(analyser.fftSize);
    let quietSince = 0;
    const tick = setInterval(() => {
      analyser.getFloatTimeDomainData(samples);
      const rms = Math.sqrt(samples.reduce((sum, x) => sum + x * x, 0) / samples.length);
      onLevel?.(rms);
      const loud = rms > 0.02;
      if (loud) { heard = true; quietSince = 0; } else if (heard && !quietSince) quietSince = Date.now();
      const paused = heard && quietSince > 0 && Date.now() - quietSince >= 1000;
      if (paused || isOver()) { clearInterval(tick); void ctx.close(); }
      if (paused) resolve();
    }, LEVEL_MS);
  });
  return { paused, heardAny: () => heard };
}
