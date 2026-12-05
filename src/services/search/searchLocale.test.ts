import { describe, it, expect, beforeEach, vi } from 'vitest';

vi.mock('../../utils/readerGeo', () => ({ readerGeo: async () => geo }));
let geo = { city: '', lat: null, lng: null, country: '', countryCode: '' };

// Node test env: a minimal localStorage and a phone set to Portuguese (Brazil).
const store = new Map<string, string>();
const localStorage = {
  getItem: (k: string) => store.get(k) ?? null,
  setItem: (k: string, v: string) => { store.set(k, v); },
  clear: () => store.clear(),
};
vi.stubGlobal('localStorage', localStorage);
vi.stubGlobal('navigator', { language: 'pt-BR' });

describe('searchLocale — the language and country searches start filtered by', () => {
  beforeEach(() => {
    vi.resetModules();
    localStorage.clear();
    geo = { city: '', lat: null, lng: null, country: '', countryCode: '' };
  });

  // The question's detected (or picked) language wins over everything stored.
  it('uses the language LanguageContext reported', async () => {
    const m = await import('./searchLocale');
    localStorage.setItem('preferredLanguage', 'fr');
    m.noteSearchLanguage('es');
    expect(m.searchLanguage()).toBe('es');
  });

  it('then the saved choice, then the browser language', async () => {
    const m = await import('./searchLocale');
    localStorage.setItem('preferredLanguage', 'de');
    expect(m.searchLanguage()).toBe('de');
    localStorage.clear();
    expect(m.searchLanguage()).toBe('pt');
  });

  // Country unknown → filter by language only (empty country, engines skip it).
  it('gives the country from the device location, empty when unknown', async () => {
    const m = await import('./searchLocale');
    expect((await m.searchLocale()).countryCode).toBe('');
    geo = { ...geo, country: 'Chile', countryCode: 'CL' };
    expect(await m.searchLocale()).toMatchObject({ countryCode: 'cl', countryName: 'chile' });
  });
});
