import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { INCOGNITO_EVENT, isIncognito, setIncognito } from './incognito';
import { isNetworkError } from '../components/OfflineError';

describe('incognito', () => {
  beforeEach(() => {
    const store = new Map<string, string>();
    vi.stubGlobal('localStorage', { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => store.set(k, v) });
    vi.stubGlobal('window', new EventTarget());
  });
  afterEach(() => vi.unstubAllGlobals());

  it('is off until the person turns it on, so photos show by default', () => {
    expect(isIncognito()).toBe(false);
  });

  it('turning it on is remembered and tells every open avatar to swap to the ghost', () => {
    const heard = vi.fn();
    window.addEventListener(INCOGNITO_EVENT, heard);
    setIncognito(true);
    expect(isIncognito()).toBe(true);
    expect(heard).toHaveBeenCalledTimes(1);
    setIncognito(false);
    expect(isIncognito()).toBe(false);
  });
});

describe('error screen: lost connection vs anything else', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('a chunk that failed to download while online reads as a lost connection ("Houston, we lost the connection")', () => {
    vi.stubGlobal('navigator', { onLine: true });
    expect(isNetworkError('Failed to fetch dynamically imported module: https://x/assets/MapsPage.js')).toBe(true);
    expect(isNetworkError('Importing a module script failed.')).toBe(true);
  });

  it('a real bug while online is not blamed on the connection', () => {
    vi.stubGlobal('navigator', { onLine: true });
    expect(isNetworkError("Cannot read properties of undefined (reading 'x')")).toBe(false);
  });

  it('anything while the device is offline is a lost connection', () => {
    vi.stubGlobal('navigator', { onLine: false });
    expect(isNetworkError('whatever')).toBe(true);
  });
});
