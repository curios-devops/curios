import { describe, expect, it } from 'vitest';
import { planSocial } from './socialQuery';

// The plan decides which paid sources get called, so a named platform must narrow it, and the
// words sent must be what the posts are about (Oriane matches all of them).
describe('planSocial', () => {
  it('asks only Reddit when the user names Reddit', () => {
    const plan = planSocial('What are people saying about Claude Code on Reddit?');
    expect(plan.sources).toEqual(['reddit']);
    expect(plan.terms).toBe('Claude Code');
  });

  it('asks the video index only for TikTok, filtered to TikTok', () => {
    const plan = planSocial('Find TikTok videos about AI agents.');
    expect(plan.sources).toEqual(['videos']);
    expect(plan.platforms).toEqual(['tiktok']);
    expect(plan.terms).toBe('AI agents');
  });

  it('keeps the place and topic for Instagram', () => {
    const plan = planSocial('Show me Instagram posts about Barcelona startups');
    expect(plan.platforms).toEqual(['instagram']);
    expect(plan.terms).toBe('Barcelona startups');
  });

  it('asks YouTube in both the video index and Monid', () => {
    expect(planSocial('youtube reviews of the new iPhone').sources).toEqual(['videos', 'youtube']);
  });

  it('asks every source when no platform is named', () => {
    const plan = planSocial('What are developers saying about Cursor?');
    expect(plan.sources).toEqual(['videos', 'reddit', 'youtube']);
    expect(plan.platforms).toEqual([]);
    expect(plan.terms).toBe('Cursor');
  });

  it('understands Spanish', () => {
    expect(planSocial('¿Qué dice la gente en TikTok sobre la Sagrada Familia?').terms).toBe('Sagrada Familia');
  });

  it('never sends empty words', () => {
    expect(planSocial('tiktok videos').terms).toBe('tiktok videos');
  });
});
