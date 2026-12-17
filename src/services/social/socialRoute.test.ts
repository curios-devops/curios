import { describe, expect, it } from 'vitest';
import { socialLevel } from './socialRoute';

// Below the tab threshold an ordinary search must not call the social providers (they cost).
describe('socialLevel', () => {
  it('opens the Social page on clear social intent', () => {
    expect(socialLevel(0.9)).toBe('page');
    expect(socialLevel(0.5)).toBe('page');
  });
  it('keeps Search but adds the Social tab on some intent', () => {
    expect(socialLevel(0.3)).toBe('tab');
  });
  it('stays out of ordinary searches and when the classifier had no answer', () => {
    expect(socialLevel(0.1)).toBeNull();
    expect(socialLevel(null)).toBeNull();
    expect(socialLevel(undefined)).toBeNull();
  });
});
