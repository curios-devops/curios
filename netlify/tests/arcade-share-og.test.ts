// Outside netlify/edge-functions on purpose: Netlify bundles every file there as an edge function.
import { beforeAll, describe, expect, it } from 'vitest';

let buildPage: (g: unknown, id: string, animated?: boolean) => string;
beforeAll(async () => {
  (globalThis as { Deno?: unknown }).Deno = { env: { get: () => undefined } };
  ({ buildPage } = await import('../edge-functions/arcade-share-og.js'));
});

const game = { title: 'Chomp Maze', inspired_by: 'Pac-Man', how_to: 'Come puntos', art: { shot: 'https://x/shot.jpg', gif: 'https://x/play.gif' } };
const image = (html: string) => html.match(/og:image" content="([^"]+)"/)?.[1];

describe('arcade link previews', () => {
  // Discord, Telegram and Slack play GIFs; WhatsApp, X… would show only its first frame.
  it('shows the game in play to previews that animate, the still to the rest', () => {
    expect(image(buildPage(game, 'id', true))).toBe('https://x/play.gif');
    expect(image(buildPage(game, 'id', false))).toBe('https://x/shot.jpg');
  });
  it('falls back to the still when the game has no GIF', () => {
    expect(image(buildPage({ ...game, art: { shot: 'https://x/shot.jpg' } }, 'id', true))).toBe('https://x/shot.jpg');
  });
});
