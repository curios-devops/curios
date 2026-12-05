// The seasonal landing (app-settings.md → SEASON). Christmas shows from 1 December to 6 January
// (Epiphany), so the setting can stay on all year and the landing goes back to normal by itself.
import { appSettings } from './appSettings.ts';

export function isChristmasTime(date = new Date()): boolean {
  const month = date.getMonth(); // 0 = January
  return month === 11 || (month === 0 && date.getDate() <= 6);
}

/** True when the welcome screen wears its Christmas look today. */
export const christmasLanding = (date = new Date()): boolean =>
  appSettings.season === 'christmas' && isChristmasTime(date);
