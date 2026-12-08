import { describe, expect, it } from 'vitest';
import { cardHint, splitAnswer, stripCards, toCard, CARD_INSTRUCTIONS } from './cards';
import { skyOf } from './SmartCard';

const block = (json: string) => '```curios-card\n' + json + '\n```';
const comparison = JSON.stringify({ type: 'comparison', title: 'Phones', items: [{ name: 'A' }, { name: 'B' }], rows: [{ label: 'Camera', values: ['Good', 'Best'], best: 1 }, { label: 'Battery', values: ['24 h', '30 h'] }], pick: 1, pickLabel: 'Best value', verdict: 'B for most' });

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
    expect(toCard({ type: 'comparison', items: [{ name: 'Only one' }], rows: [{ label: 'a', values: ['1'] }, { label: 'b', values: ['2'] }] })).toBeNull();
    // Two items but nothing to line up (the old pros/cons shape): no matrix, the prose answers.
    expect(toCard({ type: 'comparison', items: [{ name: 'A', pros: ['x'] }, { name: 'B', cons: ['y'] }] })).toBeNull();
    expect(toCard({ type: 'timeline', events: [{ date: '1', title: 'a' }, { date: '2', title: 'b' }] })).toBeNull();
    expect(toCard({ type: 'facts', facts: [{ label: 'a', value: '1' }] })).toBeNull();
  });

  it('the comparison is a matrix: every row has one cell per item, and marks point at real columns', () => {
    const card = toCard({
      type: 'comparison', title: 'Phones', items: [{ name: 'A' }, { name: 'B' }, { name: 'C' }],
      rows: [{ label: 'Camera', values: ['Good', 'Best'], best: 1 }, { label: 'Price', values: ['$1', '$2', '$3', '$4'], best: 7 }],
      pick: 5, pickLabel: 'Winner',
    });
    expect(card?.type).toBe('comparison');
    if (card?.type !== 'comparison') return;
    // A short row is padded (drawn as a dash) and a long one cut, so the columns never shift.
    expect(card.rows.map((r) => r.values)).toEqual([['Good', 'Best', ''], ['$1', '$2', '$3']]);
    // A "best" or "pick" outside the columns would frame nothing: dropped, with the pick's label.
    expect(card.rows[1].best).toBeUndefined();
    expect(card.pick).toBeUndefined();
    expect(card.pickLabel).toBeUndefined();
  });

  it('a row with the same value for every item is dropped (live "iPhone vs Pixel" had "Dos | Dos", "Tres | Tres")', () => {
    const card = toCard({
      type: 'comparison', items: [{ name: 'A' }, { name: 'B' }],
      rows: [{ label: 'Sizes', values: ['Two', 'two'] }, { label: 'OS', values: ['iOS', 'Android'] }, { label: 'Price', values: ['$999', '$899'], best: 1 }],
    });
    expect(card?.type === 'comparison' && card.rows.map((r) => r.label)).toEqual(['OS', 'Price']);
    // Nothing left to tell them apart: no card at all, the prose answers.
    expect(toCard({ type: 'comparison', items: [{ name: 'A' }, { name: 'B' }], rows: [{ label: 'x', values: ['1', '1'] }, { label: 'y', values: ['2', '2'] }] })).toBeNull();
  });

  it('questions that plainly ask for a card get it asked for by name (iPhone vs Pixel came back as text)', () => {
    expect(cardHint('iPhone vs Pixel')).toBe('comparison');
    expect(cardHint('iPhone o Pixel?')).toBe('comparison');
    expect(cardHint('diferencias entre Python y JavaScript')).toBe('comparison');
    expect(cardHint('weather in Lisbon')).toBe('weather');
    expect(cardHint('qué tiempo hace en Madrid')).toBe('weather');
    expect(cardHint('receta de tortilla de patatas')).toBe('steps');
    expect(cardHint('history of the Roman Empire')).toBe('timeline');
    expect(cardHint('población de Japón')).toBe('facts');
    // Ordinary questions are left to the model: no card forced on them.
    expect(cardHint('why is the sky blue')).toBeNull();
    expect(cardHint('what does the Fed decision mean for mortgage rates and savings accounts')).toBeNull();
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
