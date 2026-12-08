// Incognito (Settings → General): the person's photo is swapped for a little ghost wherever we show
// it (header, sidebar). Kept on this device.
import { useEffect, useState } from 'react';

const KEY = 'curios_incognito';
export const INCOGNITO_EVENT = 'curios:incognito-changed';

export function isIncognito(): boolean {
  try { return localStorage.getItem(KEY) === 'on'; } catch { return false; }
}

export function setIncognito(on: boolean) {
  try { localStorage.setItem(KEY, on ? 'on' : 'off'); } catch { /* storage blocked */ }
  window.dispatchEvent(new Event(INCOGNITO_EVENT));
}

export function useIncognito(): [boolean, (on: boolean) => void] {
  const [on, setOn] = useState(isIncognito);
  useEffect(() => {
    const sync = () => setOn(isIncognito());
    window.addEventListener(INCOGNITO_EVENT, sync);
    return () => window.removeEventListener(INCOGNITO_EVENT, sync);
  }, []);
  return [on, setIncognito];
}
