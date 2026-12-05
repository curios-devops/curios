// The reader's place, once per visit: IP geolocation from /api/geo (Netlify edge), else the
// time zone's city ("America/Santiago" → "Santiago"; a time zone like Europe/Madrid covers
// all of Spain, so it's only the fallback). Magazine's Local and Terra's DAY/NIGHT use it;
// search uses the country (empty when unknown — then it filters by language only).
export interface ReaderGeo {
  city: string;
  lat: number | null;
  lng: number | null;
  /** Country name ("Chile"), '' when unknown. */
  country: string;
  /** ISO 3166-1 alpha-2 ("CL"), '' when unknown. */
  countryCode: string;
}

const tzCity = () => (Intl.DateTimeFormat().resolvedOptions().timeZone?.split('/').pop() ?? '').replace(/_/g, ' ');
const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const str = (v: unknown) => (typeof v === 'string' ? v : '');

let lookup: Promise<ReaderGeo> | null = null;
export const readerGeo = (): Promise<ReaderGeo> => (lookup ??= fetch('/api/geo', { signal: AbortSignal.timeout(2000) })
  .then((r) => r.json() as Promise<{ city?: string; country?: string; countryCode?: string; latitude?: number; longitude?: number }>)
  .then((g) => ({ city: g.city || tzCity(), lat: num(g.latitude), lng: num(g.longitude), country: str(g.country), countryCode: str(g.countryCode) }))
  .catch(() => ({ city: tzCity(), lat: null, lng: null, country: '', countryCode: '' })));
