import { describe, expect, it } from 'vitest';
import { AskFileError, resolveAskFiles, validAskPath } from './askFiles.ts';

const sign = (path: string) => Promise.resolve(`https://signed/${path}`);
const size = (bytes: number) => () => Promise.resolve(bytes);
const msg = (blocks: unknown[]) => [{ role: 'user', content: blocks }];

describe('resolveAskFiles', () => {
  // The model must receive the file itself, not just its name.
  it('turns documents into input_file and photos into input_image, leaving text untouched', async () => {
    const out = await resolveAskFiles(msg([
      { type: 'input_text', text: 'Summarize' },
      { type: 'ask_file', path: 'uploads/a.pdf', name: 'a.pdf', mime: 'application/pdf' },
      { type: 'ask_file', path: 'uploads/b.jpg', mime: 'image/jpeg' },
    ]), sign, size(10), null);
    expect(out[0].content).toEqual([
      { type: 'input_text', text: 'Summarize' },
      { type: 'input_file', file_url: 'https://signed/uploads/a.pdf' },
      { type: 'input_image', image_url: 'https://signed/uploads/b.jpg', detail: 'auto' },
    ]);
  });

  // Files are private: only our upload folder can be signed.
  it('rejects paths outside uploads/', async () => {
    for (const p of ['../secret', 'uploads/../x', 'other/a.pdf', 'uploads/a/b.pdf']) expect(validAskPath(p)).toBe(false);
    await expect(resolveAskFiles(msg([{ type: 'ask_file', path: 'other/a.pdf' }]), sign, size(1), null)).rejects.toBeInstanceOf(AskFileError);
  });

  // Guests are capped on the server too (3 MB by default).
  it('rejects a file over the caller\'s cap with 413', async () => {
    await expect(resolveAskFiles(msg([{ type: 'ask_file', path: 'uploads/a.pdf' }]), sign, size(4e6), 3 * 1024 * 1024))
      .rejects.toMatchObject({ status: 413 });
  });

  it('passes messages without files through unchanged', async () => {
    const m = [{ role: 'user', content: 'hello' }];
    expect(await resolveAskFiles(m, sign, size(1), null)).toEqual(m);
  });
});
