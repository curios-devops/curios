import { describe, expect, it } from 'vitest';
import { appSettings } from './appSettings';
import { DEFAULT_THEME, DEFAULT_THEME_MODE, PICKER_IDS } from './themePresets';

describe('themes from app-settings.md', () => {
  it('new visitors start on System, which follows the device (light or dark)', () => {
    expect(appSettings.themes.start).toBe('system');
    expect(DEFAULT_THEME).toBe('system');
    expect(DEFAULT_THEME_MODE).toBe('system');
  });

  it('the picker offers exactly the four themes switched ON, and Sky is gone', () => {
    expect(PICKER_IDS).toEqual(['space', 'terra', 'modern', 'system']);
    expect(PICKER_IDS).not.toContain('sky');
  });

  it('the default is always one the picker offers', () => {
    expect(PICKER_IDS).toContain(DEFAULT_THEME);
  });
});
