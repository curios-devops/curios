// Smart cards in Search answers. When a question is better answered by a component than by prose
// (ChatGPT-style), the answer model writes one fenced block, ```curios-card {json}```, where it
// belongs in the answer; the page draws it as a card (SmartCard.tsx). No extra model call: the same
// answer stream carries it. A block that doesn't parse or doesn't fit a known shape is dropped, so a
// bad card never shows raw JSON.
//
// The cases (picked as typical "a card says it better" questions):
//   comparison — products / options side by side: pros, cons, price, a verdict ("iPhone vs Pixel")
//   steps      — how-to or a recipe: optional ingredients, numbered steps, time / difficulty
//   timeline   — history and sequences of events ("history of the Roman Empire")
//   facts      — the key numbers of a country, person, company, planet… ("population of Japan")
//   weather    — the forecast for a place; the card fetches it live (never the model's guess)

export type SmartCard =
  | { type: 'comparison'; title: string; items: { name: string; tag?: string; price?: string; rating?: number; pros: string[]; cons: string[] }[]; verdict?: string }
  | { type: 'steps'; title: string; meta: string[]; ingredients: string[]; steps: { title: string; detail?: string }[] }
  | { type: 'timeline'; title: string; events: { date: string; title: string; detail?: string }[] }
  | { type: 'facts'; title: string; subtitle?: string; facts: { label: string; value: string }[] }
  | { type: 'weather'; place: string };

export type AnswerPart = { kind: 'text'; text: string } | { kind: 'card'; card: SmartCard } | { kind: 'pending' };

const OPEN = /```\s*curios-card\s*\n?/i;
const FENCE = '```';

const str = (v: unknown, max = 160): string => (typeof v === 'string' ? v.trim().slice(0, max) : typeof v === 'number' ? String(v) : '');
const strs = (v: unknown, max = 8): string[] => (Array.isArray(v) ? v.map((x) => str(x)).filter(Boolean).slice(0, max) : []);
const list = (v: unknown, max: number): Record<string, unknown>[] =>
  Array.isArray(v) ? v.filter((x): x is Record<string, unknown> => !!x && typeof x === 'object').slice(0, max) : [];

/** A parsed block → a card of a known shape, or null. */
export function toCard(raw: unknown): SmartCard | null {
  if (!raw || typeof raw !== 'object') return null;
  const o = raw as Record<string, unknown>;
  switch (o.type) {
    case 'comparison': {
      const items = list(o.items, 4)
        .map((i) => ({ name: str(i.name, 60), tag: str(i.tag, 40) || undefined, price: str(i.price, 30) || undefined, rating: typeof i.rating === 'number' && i.rating > 0 && i.rating <= 5 ? i.rating : undefined, pros: strs(i.pros, 4), cons: strs(i.cons, 4) }))
        .filter((i) => i.name);
      return items.length >= 2 ? { type: 'comparison', title: str(o.title, 90), items, verdict: str(o.verdict, 240) || undefined } : null;
    }
    case 'steps': {
      const steps = list(o.steps, 10).map((s) => ({ title: str(s.title, 120), detail: str(s.detail, 260) || undefined })).filter((s) => s.title);
      return steps.length >= 2 ? { type: 'steps', title: str(o.title, 90), meta: strs(o.meta, 3), ingredients: strs(o.ingredients, 16), steps } : null;
    }
    case 'timeline': {
      const events = list(o.events, 10).map((e) => ({ date: str(e.date, 30), title: str(e.title, 120), detail: str(e.detail, 220) || undefined })).filter((e) => e.date && e.title);
      return events.length >= 3 ? { type: 'timeline', title: str(o.title, 90), events } : null;
    }
    case 'facts': {
      const facts = list(o.facts, 8).map((f) => ({ label: str(f.label, 40), value: str(f.value, 60) })).filter((f) => f.label && f.value);
      return facts.length >= 3 ? { type: 'facts', title: str(o.title, 90), subtitle: str(o.subtitle, 120) || undefined, facts } : null;
    }
    case 'weather': {
      const place = str(o.place, 80);
      return place ? { type: 'weather', place } : null;
    }
    default:
      return null;
  }
}

/**
 * The answer split into prose and cards, in order. While the answer streams, a block that has
 * opened but not closed yet becomes 'pending' (the page shows a placeholder, never half a JSON).
 */
export function splitAnswer(text: string): AnswerPart[] {
  const parts: AnswerPart[] = [];
  let rest = text;
  for (;;) {
    const m = OPEN.exec(rest);
    if (!m) break;
    const before = rest.slice(0, m.index);
    if (before.trim()) parts.push({ kind: 'text', text: before });
    const bodyStart = m.index + m[0].length;
    const end = rest.indexOf(FENCE, bodyStart);
    if (end < 0) { parts.push({ kind: 'pending' }); return parts; }
    try {
      const card = toCard(JSON.parse(rest.slice(bodyStart, end)));
      if (card) parts.push({ kind: 'card', card });
    } catch { /* not JSON: dropped */ }
    rest = rest.slice(end + FENCE.length);
  }
  if (rest.trim()) parts.push({ kind: 'text', text: rest });
  return parts;
}

/** The prose without its cards (saved / shared article, read-aloud, follow-up context). */
export function stripCards(text: string): string {
  return splitAnswer(text).filter((p) => p.kind === 'text').map((p) => (p as { text: string }).text).join('\n').replace(/\n{3,}/g, '\n\n').trim();
}

/** What the answer prompt adds so the model knows when and how to write a card. */
export const CARD_INSTRUCTIONS = `Smart card (optional): if — and only if — the question is clearly one of these cases, add ONE card where it fits best (usually right after the introduction), as a fenced block:
\`\`\`curios-card
{ ...json on one or several lines... }
\`\`\`
Cases and their JSON (all text in the answer's language, every value grounded in the sources):
- Comparing 2–4 products or options → {"type":"comparison","title":"…","items":[{"name":"…","tag":"Best for …","price":"…","rating":4.5,"pros":["…"],"cons":["…"]}],"verdict":"one sentence"}
- How-to, a recipe or a procedure → {"type":"steps","title":"…","meta":["25 min","Easy"],"ingredients":["…"],"steps":[{"title":"…","detail":"…"}]} (ingredients only for recipes; 3–8 steps)
- History or a sequence of events → {"type":"timeline","title":"…","events":[{"date":"1969","title":"…","detail":"…"}]} (3–8 events)
- The key numbers of a country, person, company, place or thing → {"type":"facts","title":"…","subtitle":"…","facts":[{"label":"Population","value":"125 million"}]} (4–8 facts)
- The weather or forecast somewhere → {"type":"weather","place":"City, Country"} (no numbers: the card fetches the live forecast; keep the prose short and don't invent temperatures)
Never more than one card. No card for opinions, news, explanations or anything prose does as well. The prose still answers on its own; don't repeat the card's contents as a list.`;
