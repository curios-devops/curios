import { describe, expect, it } from 'vitest';
import { splitAnswer, stripCards, toCard, CARD_INSTRUCTIONS } from './cards';
import { skyOf } from './SmartCard';

const block = (json: string) => '```curios-card\n' + json + '\n```';
const comparison = JSON.stringify({ type: 'comparison', title: 'Phones', items: [{ name: 'A', pros: ['fast'], cons: [] }, { name: 'B', pros: [], cons: ['heavy'] }], verdict: 'A for most' });

describe('smart cards in a Search answer', () => {
  it('draws the card where the model put it, between the prose', () => {
    const parts = splitAnswer(`## Title\nIntro.\n\n${block(comparison)}\n\n### Bottom line\nDone.`);
    expect(parts.map((p) => p.kind)).toEqual(['text', 'card', 'text']);
    expect(parts[1].kind === 'card' && parts[1].card.type).toBe('comparison');
  });

  it('while the block is still streaming, shows a placeholder instead of half a JSON', () => {
    const parts = splitAnswer('Intro.\n```curios-card\n{"type":"compa');
    expect(parts.map((p) => p.kind)).toEqual(['text', 'pending']);
  });

  it('a block that is not valid JSON or not a known card is dropped, never shown raw', () => {
    expect(splitAnswer(`Intro.\n${block('{oops')}\nEnd.`).map((p) => p.kind)).toEqual(['text', 'text']);
    expect(splitAnswer(`Intro.\n${block('{"type":"poem","lines":[]}')}`).map((p) => p.kind)).toEqual(['text']);
  });

  it('a card too thin to be worth a component is dropped (one item is not a comparison)', () => {
    expect(toCard({ type: 'comparison', items: [{ name: 'Only one', pros: [], cons: [] }] })).toBeNull();
    expect(toCard({ type: 'timeline', events: [{ date: '1', title: 'a' }, { date: '2', title: 'b' }] })).toBeNull();
    expect(toCard({ type: 'facts', facts: [{ label: 'a', value: '1' }] })).toBeNull();
  });

  it('weather carries only the place: the numbers are fetched live, never the model\'s guess', () => {
    expect(toCard({ type: 'weather', place: 'Lisbon', temp: 99 })).toEqual({ type: 'weather', place: 'Lisbon' });
  });

  it('the saved and shared article keeps the prose without the card JSON', () => {
    const saved = stripCards(`Intro.\n\n${block(comparison)}\n\nEnd.`);
    expect(saved).not.toContain('curios-card');
    expect(saved).not.toContain('"type"');
    expect(saved).toContain('Intro.');
    expect(saved).toContain('End.');
  });

  it('the prompt teaches the five cases and asks for at most one card', () => {
    for (const type of ['comparison', 'steps', 'timeline', 'facts', 'weather']) expect(CARD_INSTRUCTIONS).toContain(`"type":"${type}"`);
    expect(CARD_INSTRUCTIONS).toMatch(/Never more than one card/);
  });

  it('weather codes map to the six skies the card draws', () => {
    expect([0, 2, 45, 61, 73, 95].map(skyOf)).toEqual(['clear', 'cloudy', 'foggy', 'rainy', 'snowy', 'stormy']);
  });
});
