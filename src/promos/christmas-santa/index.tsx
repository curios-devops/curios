import type { PricePromo } from '../pricePromo';
import SantaSleigh, { FLIGHT_S } from './SantaSleigh';

// Santa is right over the price at the middle of his flight.
const promo: PricePromo = { Animation: SantaSleigh, dropAtMs: (FLIGHT_S * 1000) / 2 };
export default promo;
