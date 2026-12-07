import type { ComponentType } from 'react';

/**
 * Promo animations for the pricing window, one self-contained folder each: src/promos/<name>/
 * with an index.tsx whose default export is a PricePromo. The window opens on the regular
 * monthly price (PROMO_REGULAR_MONTHLY), plays the animation over the Premium price and drops to
 * the promo price at `dropAtMs`.
 *
 * Nothing else imports a promo folder: delete it and the window simply shows the promo price
 * (struck-through regular one beside it), or swap in another folder for the next promo.
 * If several folders exist, the first one by name is used.
 */
export interface PricePromo {
  /** Positioned around the Premium price row (relative); plays once when the window opens. */
  Animation: ComponentType;
  /** When the regular price turns into the promo price (ms after the window opens). */
  dropAtMs: number;
}

const folders = import.meta.glob<{ default: PricePromo }>('./*/index.tsx', { eager: true });
const first = Object.keys(folders).sort()[0];

export const pricePromo: PricePromo | null = first ? folders[first].default : null;
