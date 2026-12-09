// The shared link's GIF: the playtest's frames (the game in play, ArcadeRuntime FRAMES) as a looping
// GIF, blown up by whole pixels so the pixel art stays sharp. One palette for every frame, so it
// doesn't flicker. Too big for a link preview → null (the still picture stays).
import { applyPalette, GIFEncoder, quantize } from 'gifenc';

/** At most this many bytes: link previews (Discord, Telegram) give up on heavier images. */
export const GIF_MAX_BYTES = 1_500_000;

export function encodeGif(frames: { data: Uint8ClampedArray; width: number; height: number }[], maxSide = 480, delayMs = 133): Uint8Array | null {
  const first = frames[0];
  if (!first || frames.some((f) => f.width !== first.width || f.height !== first.height)) return null;
  const { width: w, height: h } = first;
  // Colours from every frame at once, so the palette doesn't flicker.
  const all = new Uint8ClampedArray(frames.length * w * h * 4);
  frames.forEach((f, i) => all.set(f.data, i * w * h * 4));
  // rgb444 buckets: fast even on painted backgrounds (rgb565 takes seconds on busy frames).
  const palette = quantize(all, 256, { format: 'rgb444' });
  for (let k = Math.max(1, Math.floor(maxSide / Math.max(w, h))); k >= 1; k--) {
    const gif = GIFEncoder();
    const W = w * k, H = h * k;
    const big = new Uint8Array(W * H);
    let fits = true;
    for (const f of frames) {
      const index = applyPalette(f.data, palette, 'rgb444');
      for (let y = 0; y < H; y++) {
        const row = ((y / k) | 0) * w;
        for (let x = 0; x < W; x++) big[y * W + x] = index[row + ((x / k) | 0)];
      }
      gif.writeFrame(big, W, H, { palette, delay: delayMs });
      if (gif.bytesView().length > GIF_MAX_BYTES) { fits = false; break; } // stop early: smaller, or none
    }
    if (!fits) continue;
    gif.finish();
    const bytes = gif.bytes();
    if (bytes.length <= GIF_MAX_BYTES) return bytes;
  }
  return null;
}
