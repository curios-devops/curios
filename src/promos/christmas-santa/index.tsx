import type { PricePromo } from '../pricePromo';
import SantaSleigh from './SantaSleigh';

// Santa crosses the 2.6 s flight's middle — right over the price — at 1.3 s.
const promo: PricePromo = { Animation: SantaSleigh, dropAtMs: 1300 };
export default promo;
