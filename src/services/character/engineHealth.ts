// The two half-body services back each other up: when one fails to start (or isn't set up), its
// avatars step aside for a while and the other's take over — Anam down → Nuance (English) only,
// Nuance down → Anam only. Both down → a friendly "come back later" message. Kept in this tab.

export type Engine = 'anam' | 'nuance';

const KEY = 'curios_avatar_engine_down';
const DOWN_MS = 10 * 60_000;

function read(): Partial<Record<Engine, number>> {
  try { return JSON.parse(sessionStorage.getItem(KEY) || '{}'); } catch { return {}; }
}

export function markDown(engine: Engine, ms = DOWN_MS) {
  try { sessionStorage.setItem(KEY, JSON.stringify({ ...read(), [engine]: Date.now() + ms })); } catch { /* storage blocked */ }
}

export function isDown(engine: Engine): boolean {
  return (read()[engine] ?? 0) > Date.now();
}

/** The other service, when it's up. */
export function backupFor(engine: Engine): Engine | null {
  const other: Engine = engine === 'anam' ? 'nuance' : 'anam';
  return isDown(other) ? null : other;
}
