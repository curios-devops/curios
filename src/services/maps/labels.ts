// High-density label layout for the AI map, in screen pixels. Every label starts beside its
// anchor (the icon), then: try the 8 spots around it (beside, above, below, diagonals),
// spring-repel what still collides, an anti-collision pass, and a leader line (drawn as a
// bowed curve) when a label ended up away from its anchor. Pure: the page measures label
// boxes and projects anchors, this returns where to put them.

export interface LabelIn {
  id: string;
  /** Anchor in px (the icon centre). */
  x: number;
  y: number;
  w: number;
  h: number;
  /** Higher keeps its best spot first. */
  priority?: number;
}

export interface LabelOut {
  id: string;
  /** Top-left of the label box. */
  left: number;
  top: number;
  /** Draw a pointer from the box to the anchor. */
  leader: boolean;
}

interface Box { left: number; top: number; w: number; h: number }

const GAP = 12; // icon radius + breathing room
const overlapArea = (a: Box, b: Box) =>
  Math.max(0, Math.min(a.left + a.w, b.left + b.w) - Math.max(a.left, b.left)) *
  Math.max(0, Math.min(a.top + a.h, b.top + b.h) - Math.max(a.top, b.top));

function candidates(l: LabelIn): Box[] {
  const { x, y, w, h } = l;
  return [
    { left: x + GAP, top: y - h / 2, w, h }, // beside, right (words sit next to icons)
    { left: x - GAP - w, top: y - h / 2, w, h }, // left
    { left: x - w / 2, top: y + GAP, w, h }, // below
    { left: x - w / 2, top: y - GAP - h, w, h }, // above
    { left: x + GAP * 0.7, top: y + GAP * 0.7, w, h },
    { left: x + GAP * 0.7, top: y - GAP * 0.7 - h, w, h },
    { left: x - GAP * 0.7 - w, top: y + GAP * 0.7, w, h },
    { left: x - GAP * 0.7 - w, top: y - GAP * 0.7 - h, w, h },
  ];
}

/** Icons are obstacles too: a label must not cover another place's icon. */
const iconBox = (l: LabelIn): Box => ({ left: l.x - 11, top: l.y - 11, w: 22, h: 22 });

export function layoutLabels(items: LabelIn[], view: { width: number; height: number }, margin = 8): LabelOut[] {
  const clamp = (b: Box): Box => ({
    ...b,
    left: Math.min(Math.max(b.left, margin), view.width - margin - b.w),
    top: Math.min(Math.max(b.top, margin), view.height - margin - b.h),
  });
  const order = items.map((l, i) => ({ l, i })).sort((a, b) => (b.l.priority ?? 0) - (a.l.priority ?? 0));
  const icons = items.map(iconBox);
  const placed: (Box | null)[] = items.map(() => null);

  // 1. Greedy: each label takes the free-est of its 8 spots.
  for (const { l, i } of order) {
    let best: Box | null = null;
    let bestScore = Infinity;
    candidates(l).forEach((c0, rank) => {
      const c = clamp(c0);
      let score = rank * 0.5; // prefer beside-right, then left, below, above
      placed.forEach((p) => { if (p) score += overlapArea(c, p); });
      icons.forEach((ib, j) => { if (j !== i) score += overlapArea(c, ib) * 2; });
      if (score < bestScore) { bestScore = score; best = c; }
    });
    placed[i] = best;
  }

  // 2. Spring repel + anti-collision: push overlapping boxes apart along the short axis,
  //    while a weak spring pulls each back toward its anchor.
  const boxes = placed as Box[];
  for (let iter = 0; iter < 80; iter++) {
    let moved = false;
    for (let a = 0; a < boxes.length; a++) {
      for (let b = a + 1; b < boxes.length; b++) {
        const A = boxes[a];
        const B = boxes[b];
        if (overlapArea(A, B) === 0) continue;
        const dx = (A.left + A.w / 2) - (B.left + B.w / 2);
        const dy = (A.top + A.h / 2) - (B.top + B.h / 2);
        const ox = (A.w + B.w) / 2 - Math.abs(dx);
        const oy = (A.h + B.h) / 2 - Math.abs(dy);
        if (oy <= ox) {
          const s = (oy / 2 + 0.5) * (dy >= 0 ? 1 : -1);
          boxes[a] = clamp({ ...A, top: A.top + s });
          boxes[b] = clamp({ ...B, top: B.top - s });
        } else {
          const s = (ox / 2 + 0.5) * (dx >= 0 ? 1 : -1);
          boxes[a] = clamp({ ...A, left: A.left + s });
          boxes[b] = clamp({ ...B, left: B.left - s });
        }
        moved = true;
      }
    }
    if (!moved) break;
  }

  return items.map((l, i) => {
    const b = boxes[i];
    // Distance from the anchor to the nearest edge of its box.
    const nx = Math.max(b.left - l.x, 0, l.x - (b.left + b.w));
    const ny = Math.max(b.top - l.y, 0, l.y - (b.top + b.h));
    return { id: l.id, left: b.left, top: b.top, leader: Math.hypot(nx, ny) > GAP + 10 };
  });
}

/** A bowed SVG path from the label box edge to its anchor (labels "as if a human did it"). */
export function leaderPath(out: LabelOut, l: LabelIn): string {
  const bx = Math.min(Math.max(l.x, out.left), out.left + l.w);
  const by = Math.min(Math.max(l.y, out.top), out.top + l.h);
  const mx = (bx + l.x) / 2;
  const my = (by + l.y) / 2;
  const dx = l.x - bx;
  const dy = l.y - by;
  const bow = 0.18;
  return `M${bx.toFixed(1)},${by.toFixed(1)} Q${(mx - dy * bow).toFixed(1)},${(my + dx * bow).toFixed(1)} ${l.x.toFixed(1)},${l.y.toFixed(1)}`;
}

/** Total pairwise overlap (px²) — 0 means no label covers another. */
export function totalOverlap(out: LabelOut[], items: LabelIn[]): number {
  let sum = 0;
  for (let a = 0; a < out.length; a++) {
    for (let b = a + 1; b < out.length; b++) {
      sum += overlapArea({ left: out[a].left, top: out[a].top, w: items[a].w, h: items[a].h }, { left: out[b].left, top: out[b].top, w: items[b].w, h: items[b].h });
    }
  }
  return sum;
}
