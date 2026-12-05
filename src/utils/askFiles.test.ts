import { describe, it, expect, vi } from 'vitest';

vi.mock('../lib/supabase', () => ({ supabase: {} }));
vi.mock('../config/env', () => ({ env: { uploads: { maxMbGuest: 3, maxMbFree: 5, maxMbPro: 20 } } }));

import { askFileMime, documentCapMb, decodeAskFiles, encodeAskFiles } from './askFiles';

describe('askFiles', () => {
  // Caps per account come from .env (VITE_UPLOAD_MAX_MB_*): guest 3, free 5, paid 20.
  it('caps a document by account', () => {
    expect(documentCapMb({ signedIn: false, isPro: false })).toBe(3);
    expect(documentCapMb({ signedIn: true, isPro: false })).toBe(5);
    expect(documentCapMb({ signedIn: true, isPro: true })).toBe(20);
  });

  it('accepts photos and documents, by MIME or by extension when the browser gives none', () => {
    expect(askFileMime({ name: 'a.jpg', type: 'image/jpeg' })).toBe('image/jpeg');
    expect(askFileMime({ name: 'Informe.pdf', type: 'application/pdf' })).toBe('application/pdf');
    expect(askFileMime({ name: 'notes.md', type: '' })).toBe('text/markdown');
    expect(askFileMime({ name: 'app.exe', type: 'application/octet-stream' })).toBeNull();
    expect(askFileMime({ name: 'clip.gif', type: 'image/gif' })).toBeNull();
  });

  // The URL param is user-editable: only our upload folder survives, at most 5 files.
  it('round-trips refs through the URL and drops anything outside uploads/', () => {
    const refs = [{ path: 'uploads/x.pdf', name: 'x.pdf', mime: 'application/pdf' }];
    expect(decodeAskFiles(decodeURIComponent(encodeAskFiles(refs)))).toEqual(refs);
    expect(decodeAskFiles(JSON.stringify([{ path: '../secret', name: 'a' }]))).toEqual([]);
    expect(decodeAskFiles('not json')).toEqual([]);
    expect(decodeAskFiles(JSON.stringify(Array(8).fill(refs[0])))).toHaveLength(5);
  });
});
