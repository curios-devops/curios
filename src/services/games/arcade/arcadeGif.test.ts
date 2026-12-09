import { describe, expect, it } from 'vitest';
import { encodeGif, GIF_MAX_BYTES } from './arcadeGif';

// A w×h frame: a square of `on` colour that moves with i, on black.
function frame(w: number, h: number, i: number) {
  const data = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const p = (y * w + x) * 4, on = Math.abs(x - i * 4) < 6 && Math.abs(y - h / 2) < 6;
    data.set(on ? [255, 220, 0, 255] : [0, 0, 0, 255], p);
  }
  return { data, width: w, height: h };
}
const u16 = (b: Uint8Array, at: number) => b[at] | (b[at + 1] << 8);
// Image descriptors (0x2C right after a graphic-control block ending in 0x00): one per frame.
const frameCount = (b: Uint8Array) => { let n = 0; for (let i = 0; i < b.length - 9; i++) if (b[i] === 0x00 && b[i + 1] === 0x2c && b[i - 7] === 0x21 && b[i - 6] === 0xf9) n++; return n; };

describe('the shared link GIF', () => {
  // The game's pixels are blown up by whole steps (sharp pixel art) to fit a 480 px preview.
  it('is a looping GIF of every frame, scaled by whole pixels up to 480 px', () => {
    const gif = encodeGif(Array.from({ length: 12 }, (_, i) => frame(160, 120, i)))!;
    expect(new TextDecoder().decode(gif.slice(0, 6))).toBe('GIF89a');
    expect([u16(gif, 6), u16(gif, 8)]).toEqual([480, 360]);
    expect(frameCount(gif)).toBe(12);
    expect(new TextDecoder().decode(gif)).toContain('NETSCAPE2.0'); // loops
  });
  it('gives up (the still picture stays) on frames of different sizes or none', () => {
    expect(encodeGif([])).toBeNull();
    expect(encodeGif([frame(16, 16, 0), frame(32, 16, 1)])).toBeNull();
  });
  // Previews drop heavy images: noise never compresses, so it shrinks until it fits or gives up.
  it('never exceeds what link previews load', () => {
    const noise = Array.from({ length: 30 }, () => {
      const f = frame(160, 120, 0);
      for (let j = 0; j < f.data.length; j += 4) f.data.set([Math.random() * 255, Math.random() * 255, Math.random() * 255], j);
      return f;
    });
    const gif = encodeGif(noise);
    expect(gif === null || gif.length <= GIF_MAX_BYTES).toBe(true);
  });
});
