import { beforeEach, describe, expect, it } from 'vitest';
import { backupFor, isDown, markDown } from './engineHealth';

// A Map-backed sessionStorage (tests run without a browser).
beforeEach(() => {
  const store = new Map<string, string>();
  globalThis.sessionStorage = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => { store.set(k, v); },
  } as unknown as Storage;
});

describe('Anam and Nuance back each other up', () => {
  it('Anam down → Nuance takes over; Nuance down → Anam takes over', () => {
    markDown('anam');
    expect(isDown('anam')).toBe(true);
    expect(backupFor('anam')).toBe('nuance');
    expect(backupFor('nuance')).toBeNull(); // Nuance's backup (Anam) is down
  });

  it('both down → no backup, so the page shows the "come back later" message', () => {
    markDown('anam');
    markDown('nuance');
    expect(backupFor('anam')).toBeNull();
    expect(backupFor('nuance')).toBeNull();
  });

  it('a service is only set aside for a while, then offered again', () => {
    markDown('nuance', -1); // already expired
    expect(isDown('nuance')).toBe(false);
  });
});
