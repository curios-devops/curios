// OpenStreetMap opening_hours, the common subset ("Mo-Fr 09:00-18:00; Sa 10:00-14:00; Su off",
// "24/7", "Mo-Su 12:00-15:00,19:00-23:30", overnight "18:00-02:00"). Enough to answer "will it
// be open at 21:00?". Anything we can't read (PH, months, sunrise…) → null = hours unknown.

const DAYS = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'];

type Range = [number, number]; // minutes from midnight; end may exceed 1440 (overnight)
type Week = (Range[] | undefined)[]; // index = day (0 = Sunday); undefined = not mentioned

function parseDays(spec: string): number[] | null {
  const out = new Set<number>();
  for (const part of spec.split(',')) {
    const m = part.trim().match(/^(Mo|Tu|We|Th|Fr|Sa|Su)(?:\s*-\s*(Mo|Tu|We|Th|Fr|Sa|Su))?$/);
    if (!m) return null;
    const a = DAYS.indexOf(m[1]);
    const b = m[2] ? DAYS.indexOf(m[2]) : a;
    // Mo-Su wraps correctly when a > b (e.g. Fr-Mo).
    for (let d = a, n = 0; n < 7; d = (d + 1) % 7, n++) {
      out.add(d);
      if (d === b) break;
    }
  }
  return [...out];
}

function parseTimes(spec: string): Range[] | null {
  const out: Range[] = [];
  for (const part of spec.split(',')) {
    const m = part.trim().match(/^(\d{1,2}):(\d{2})\s*-\s*(\d{1,2}):(\d{2})\+?$/);
    if (!m) return null;
    const start = +m[1] * 60 + +m[2];
    let end = +m[3] * 60 + +m[4];
    if (end <= start) end += 1440; // overnight
    out.push([start, end]);
  }
  return out;
}

/** Parse into a week; null when the spec uses syntax we don't read. */
export function parseOpeningHours(spec: string | undefined | null): Week | null {
  if (!spec) return null;
  const s = spec.trim();
  if (s === '24/7') return Array.from({ length: 7 }, () => [[0, 1440] as Range]);
  const week: Week = Array(7).fill(undefined);
  for (const raw of s.split(';')) {
    const rule = raw.trim();
    if (!rule) continue;
    const m = rule.match(/^((?:(?:Mo|Tu|We|Th|Fr|Sa|Su)(?:\s*-\s*(?:Mo|Tu|We|Th|Fr|Sa|Su))?\s*,?\s*)+)?\s*(.*)$/);
    if (!m) return null;
    const days = m[1] ? parseDays(m[1].trim().replace(/,$/, '')) : [0, 1, 2, 3, 4, 5, 6];
    if (!days) return null;
    const rest = m[2].trim();
    const times = /^(off|closed)$/i.test(rest) ? [] : parseTimes(rest);
    if (!times) return null;
    for (const d of days) week[d] = times; // later rules override earlier ones for their days
  }
  return week;
}

/**
 * Open at this moment? `when` is a wall-clock time at the place (use placeTime()).
 * true / false, or null when the hours are unknown or unreadable.
 */
export function isOpenAt(spec: string | undefined | null, when: Date): boolean | null {
  const week = parseOpeningHours(spec);
  if (!week || week.every((d) => d === undefined)) return null;
  const day = when.getDay();
  const min = when.getHours() * 60 + when.getMinutes();
  const today = week[day];
  if (today?.some(([a, b]) => min >= a && min < b)) return true;
  // Yesterday's overnight range spilling past midnight.
  const yesterday = week[(day + 6) % 7];
  if (yesterday?.some(([, b]) => b > 1440 && min < b - 1440)) return true;
  return today === undefined && yesterday === undefined ? null : false;
}

/**
 * The wall clock at a place: `utcOffsetSec` from the weather lookup (Open-Meteo, timezone=auto),
 * as a Date whose local getters read the place's time. Without an offset, the device's time.
 */
export function placeTime(at: Date, utcOffsetSec: number | null): Date {
  if (utcOffsetSec === null) return at;
  const utc = at.getTime() + at.getTimezoneOffset() * 60000;
  return new Date(utc + utcOffsetSec * 1000);
}

/** "18:00" style label for a Date's local wall clock. */
export const clock = (d: Date) => `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;

/** Mapbox (and Google) style hours: day 0 = Sunday, times "HHMM"; a close may fall the next day. */
export interface HoursPeriod { open: { day: number; time: string }; close?: { day: number; time: string } }

/**
 * Periods → an OSM opening_hours spec ("Mo-Sa 09:00-21:30; Su off"), so one reader answers
 * "open at 21:00?" for every source and the place card shows one format. Days with no period
 * are "off": a place that publishes hours is closed on the days it leaves out.
 */
export function periodsToSpec(periods: HoursPeriod[] | undefined | null): string {
  if (!periods?.length) return '';
  if (periods.length === 1 && !periods[0].close) return '24/7';
  const hm = (t: string) => `${t.slice(0, 2)}:${t.slice(2, 4)}`;
  const byDay: string[][] = Array.from({ length: 7 }, () => []);
  for (const p of periods) {
    if (!p.close || p.open.day < 0 || p.open.day > 6) continue;
    const end = p.close.day !== p.open.day && p.close.time === '0000' ? '24:00' : hm(p.close.time);
    byDay[p.open.day].push(`${hm(p.open.time)}-${end}`);
  }
  const ORDER = [1, 2, 3, 4, 5, 6, 0]; // Mo…Su
  const times = (d: number) => byDay[d].join(',') || 'off';
  const rules: string[] = [];
  for (let i = 0; i < 7;) {
    let j = i;
    while (j + 1 < 7 && times(ORDER[j + 1]) === times(ORDER[i])) j++;
    rules.push(`${DAYS[ORDER[i]]}${j > i ? `-${DAYS[ORDER[j]]}` : ''} ${times(ORDER[i])}`);
    i = j + 1;
  }
  return rules.join('; ');
}
