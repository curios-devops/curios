import { describe, expect, it } from 'vitest';
import { situation, welcomeLine, WELCOME_LANGUAGES } from './welcome';
import { avatarLanguage } from '../stt/language';

const first = () => 0;
const at = (hour: number, weather: string | null, temp: number | null, extra: Partial<{ city: string; name: string | null }> = {}) =>
  ({ hour, weather, temp, city: 'Barcelona', name: 'Marcelo', ...extra });

describe('the Avatar welcome speaks to the moment where the user is', () => {
  // The user's examples: early and cold → coffee; sunny midday → a walk; afternoon → tapas; rain → umbrella.
  it('offers a coffee on a cold morning, a walk at a sunny midday, tapas in the afternoon, an umbrella in the rain', () => {
    expect(situation({ hour: 8, weather: 'cloudy', temp: 7 })).toBe('coldMorning');
    expect(welcomeLine(at(8, 'cloudy', 7), 'es', true, first)).toBe('¡Buenos días, Marcelo! Mañana fría en Barcelona, ¿te apetece un café calentito mientras charlamos? Y sobre tu pregunta, déjame ver…');
    expect(welcomeLine(at(13, 'clear', 22), 'es', true, first)).toContain('paseo aprovechando el buen tiempo');
    expect(welcomeLine(at(18, 'cloudy', 18), 'es', true, first)).toContain('tapas');
    expect(welcomeLine(at(8, 'rainy', 9), 'es', true, first)).toContain('paraguas');
  });
  it('mentions the heat over the hour, and a stormy sky over everything', () => {
    expect(situation({ hour: 16, weather: 'clear', temp: 33 })).toBe('hot');
    expect(situation({ hour: 9, weather: 'stormy', temp: 33 })).toBe('storm');
    expect(situation({ hour: 2, weather: 'clear', temp: 15 })).toBe('night');
    expect(situation({ hour: 22, weather: 'clear', temp: 4 })).toBe('coldEvening');
  });
  // Without a question yet, it asks what to talk about instead of "let me see".
  it('hands over to the answer when a question is waiting, else asks what to talk about', () => {
    expect(welcomeLine(at(10, null, null), 'en', false, first)).toMatch(/What would you like to talk about\?$/);
    expect(welcomeLine(at(10, null, null), 'en', true, first)).toMatch(/let me see…$/);
  });
  // A guest with no name and a city that couldn't be told: no "Good morning, !" or " in ." left over.
  it('leaves out the name and the city when they are not known', () => {
    const line = welcomeLine(at(8, 'cloudy', 7, { name: null, city: '' }), 'en', true, first);
    expect(line).toBe('Good morning! A chilly morning. Fancy a warm coffee while we chat? And about your question, let me see…');
    expect(welcomeLine(at(8, 'cloudy', 7, { name: null, city: '' }), 'ja', true, first)).not.toMatch(/[[\]{}]|さん/);
  });
  it('has every moment in every app language, and English for any other', () => {
    expect(WELCOME_LANGUAGES.sort()).toEqual(['ca', 'de', 'en', 'es', 'fr', 'it', 'ja', 'pt']);
    for (const lang of WELCOME_LANGUAGES) for (let h = 0; h < 24; h++) for (const w of ['clear', 'rainy', 'foggy', null]) {
      expect(welcomeLine(at(h, w, 10), lang, true)).not.toMatch(/[[\]{}]|undefined/);
    }
    expect(welcomeLine(at(8, null, null), 'ko', true, first)).toMatch(/^Good morning/);
  });
});

describe('the language the Avatar answers in', () => {
  // Auto Detect (the default): speaking Spanish gets Spanish, whatever the app is set to.
  it('follows the spoken language with Auto Detect on', () => {
    expect(avatarLanguage(true, 'es', 'en')).toBe('es');
    expect(avatarLanguage(true, null, 'en')).toBe('en');
  });
  // Off: the chosen language holds; speaking another one is asked about, not silently switched.
  it('keeps the chosen language with Auto Detect off, and asks when another one is spoken', () => {
    expect(avatarLanguage(false, 'es', 'es')).toBe('es');
    expect(avatarLanguage(false, 'es-ES', 'es')).toBe('es');
    expect(avatarLanguage(false, null, 'es')).toBe('es');
    expect(avatarLanguage(false, 'en', 'es')).toBe('ask');
  });
});

describe('the first answer after the welcome', () => {
  // Live test: the welcome ended in "let me see…" and the answer opened with another "¡Hola!".
  it('is told not to greet again', async () => {
    // speechAnswer's search imports read window at load; a bare stand-in is enough here.
    (globalThis as { window?: unknown }).window ??= { location: { origin: 'https://x.test' } };
    const { openingBlock } = await import('./speechAnswer');
    expect(openingBlock({ first: false, welcomed: true, text: '' })).toMatch(/do not greet or say hello again/);
  });
});
