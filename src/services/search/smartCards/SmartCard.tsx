// The cards a Search answer can carry (cards.ts). Theme tokens only, so they sit in every theme,
// light or dark. Weather is fetched live from Open-Meteo (free, no key) and drawn after
// gluestack.io's weather pattern: a sky in the weather's own colours, the big temperature, the next
// hours and the coming days with their range bars.
import { useEffect, useState } from 'react';
import { Check, Clock, Cloud, CloudFog, CloudLightning, CloudRain, CloudSnow, CloudSun, Moon, Sun, type LucideIcon } from 'lucide-react';
import { useTranslation } from '../../../hooks/useTranslation';
import { useLanguage } from '../../../contexts/LanguageContext';
import type { SmartCard as Card } from './cards';

// The answer body breaks long words anywhere; a card's narrow columns must only break between words.
const frame = 'smart-card my-5 rounded-[var(--radius-2xl)] border p-4 sm:p-5 [word-break:normal] [overflow-wrap:normal]';
const frameStyle = { borderColor: 'var(--ui-border-default)', background: 'var(--ui-bg-elevated)' };

function Title({ children, sub }: { children: string; sub?: string }) {
  if (!children) return null;
  return (
    <div className="mb-3">
      <div className="text-[15px] font-semibold" style={{ color: 'var(--ui-text-primary)' }}>{children}</div>
      {sub && <div className="text-[13px] mt-0.5" style={{ color: 'var(--ui-text-muted)' }}>{sub}</div>}
    </div>
  );
}

// A matrix that holds in a phone's width: a label column and one narrow column per item; short
// values, the row's winner in an accent chip; the recommended item's column framed, its label in a
// pill on top (after the "works for everyone" column of agent-UI cards).
function Comparison({ card }: { card: Extract<Card, { type: 'comparison' }> }) {
  const n = card.items.length;
  const dense = n >= 4; // four columns in a phone's width: a size smaller, tighter chips
  const last = card.rows.length - 1;
  const ring = 'color-mix(in srgb, var(--accent-primary) 70%, transparent)';
  const col = (k: number, row: number): React.CSSProperties => (k !== card.pick ? {} : {
    borderLeft: `2px solid ${ring}`, borderRight: `2px solid ${ring}`,
    ...(row === -1 ? { borderTop: `2px solid ${ring}`, borderRadius: '14px 14px 0 0' } : {}),
    ...(row === last ? { borderBottom: `2px solid ${ring}`, borderRadius: '0 0 14px 14px' } : {}),
    background: 'color-mix(in srgb, var(--accent-primary) 5%, transparent)',
  });
  return (
    <div className={frame} style={frameStyle}>
      <Title sub={card.subtitle}>{card.title}</Title>
      <div className="rounded-[var(--radius-xl)] px-2 pb-2 sm:px-3 sm:pb-3" style={{ background: 'color-mix(in srgb, var(--ui-text-primary) 4%, transparent)', paddingTop: card.pickLabel ? 22 : 10 }}>
        <div className="grid items-stretch" style={{ gridTemplateColumns: `minmax(${dense ? 56 : 64}px, ${dense ? 1 : 1.2}fr) repeat(${n}, minmax(0, 1fr))` }}>
          <div />
          {card.items.map((it, k) => (
            <div key={it.name} className={`relative flex flex-col items-center justify-end text-center px-1 ${card.pickLabel ? 'pt-4' : 'pt-2'} pb-1.5 min-w-0`} style={col(k, -1)}>
              {k === card.pick && card.pickLabel && (
                <span className="absolute -top-3 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-full px-2 py-0.5 text-[10.5px] font-semibold" style={{ background: 'var(--accent-primary)', color: 'var(--ui-text-on-accent)' }}>{card.pickLabel}</span>
              )}
              <span className={`${dense ? 'text-[12px]' : 'text-[13px]'} font-semibold leading-tight`} style={{ color: 'var(--ui-text-primary)' }}>{it.name}</span>
              {it.price && <span className="text-[11.5px] mt-0.5" style={{ color: 'var(--ui-text-muted)' }}>{it.price}</span>}
            </div>
          ))}
          {card.rows.map((r, i) => (
            <div key={r.label} className="contents">
              <div className={`flex items-center py-1.5 pr-1 ${dense ? 'text-[12px]' : 'text-[12.5px]'} leading-tight min-w-0`} style={{ color: 'var(--ui-text-secondary)' }}>{r.label}</div>
              {r.values.map((v, k) => (
                <div key={k} className={`flex items-center justify-center ${dense ? 'px-0.5' : 'px-1'} py-1.5 text-center min-w-0`} style={col(k, i)}>
                  {!v ? <span style={{ color: 'var(--ui-text-muted)' }}>–</span>
                    : k === r.best ? <span className={`rounded-full py-0.5 font-medium leading-tight whitespace-nowrap ${dense ? 'px-1.5 text-[11.5px]' : 'px-2 text-[12px]'}`} style={{ background: 'color-mix(in srgb, var(--accent-primary) 14%, transparent)', color: 'var(--accent-primary)' }}>{v}</span>
                    : <span className={`${dense ? 'text-[11.5px]' : 'text-[12.5px]'} leading-tight`} style={{ color: 'var(--ui-text-primary)' }}>{v}</span>}
                </div>
              ))}
            </div>
          ))}
        </div>
      </div>
      {card.verdict && <p className="mt-3 text-[14px] flex gap-1.5" style={{ color: 'var(--ui-text-secondary)' }}><Check size={16} className="shrink-0 mt-0.5" style={{ color: 'var(--accent-primary)' }} />{card.verdict}</p>}
    </div>
  );
}

function Steps({ card }: { card: Extract<Card, { type: 'steps' }> }) {
  return (
    <div className={frame} style={frameStyle}>
      <Title>{card.title}</Title>
      {card.meta.length > 0 && (
        <div className="flex gap-2 flex-wrap mb-3 -mt-1">
          {card.meta.map((m) => <span key={m} className="flex items-center gap-1 text-[12px] rounded-full border px-2.5 py-0.5" style={{ borderColor: 'var(--ui-border-default)', color: 'var(--ui-text-secondary)' }}>{/\d\s*(min|h|hr|hora|hour|stunde|heure|ora|分|時間)/i.test(m) && <Clock size={12} />}{m}</span>)}
        </div>
      )}
      {card.ingredients.length > 0 && (
        <div className="mb-4 grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-1 text-[13.5px]" style={{ color: 'var(--ui-text-secondary)' }}>
          {card.ingredients.map((i) => <div key={i} className="flex gap-2"><span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full" style={{ background: 'var(--accent-primary)' }} />{i}</div>)}
        </div>
      )}
      <ol className="space-y-3">
        {card.steps.map((s, i) => (
          <li key={i} className="flex gap-3">
            <span className="h-7 w-7 shrink-0 rounded-full grid place-items-center text-[13px] font-semibold" style={{ background: 'var(--accent-primary)', color: 'var(--ui-text-on-accent)' }}>{i + 1}</span>
            <div className="pt-0.5">
              <div className="text-[14.5px] font-medium" style={{ color: 'var(--ui-text-primary)' }}>{s.title}</div>
              {s.detail && <div className="text-[13.5px] mt-0.5" style={{ color: 'var(--ui-text-muted)' }}>{s.detail}</div>}
            </div>
          </li>
        ))}
      </ol>
    </div>
  );
}

function Timeline({ card }: { card: Extract<Card, { type: 'timeline' }> }) {
  return (
    <div className={frame} style={frameStyle}>
      <Title>{card.title}</Title>
      <ol className="relative ml-1.5 border-l space-y-4" style={{ borderColor: 'var(--ui-border-default)', paddingLeft: 20 /* the answer's list styles would shrink pl-5 and push the dots off the line */ }}>
        {card.events.map((e, i) => (
          <li key={i} className="relative">
            <span className="absolute -left-[26px] top-1 h-3 w-3 rounded-full" style={{ background: 'var(--accent-primary)', boxShadow: '0 0 0 3px var(--ui-bg-elevated)' }} />
            <div className="text-[12px] font-semibold tracking-wide" style={{ color: 'var(--accent-primary)' }}>{e.date}</div>
            <div className="text-[14.5px] font-medium" style={{ color: 'var(--ui-text-primary)' }}>{e.title}</div>
            {e.detail && <div className="text-[13.5px] mt-0.5" style={{ color: 'var(--ui-text-muted)' }}>{e.detail}</div>}
          </li>
        ))}
      </ol>
    </div>
  );
}

function Facts({ card }: { card: Extract<Card, { type: 'facts' }> }) {
  return (
    <div className={frame} style={frameStyle}>
      <Title sub={card.subtitle}>{card.title}</Title>
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
        {card.facts.map((f) => (
          <div key={f.label} className="rounded-[var(--radius-xl)] p-3" style={{ background: 'var(--ui-bg-primary)', border: '1px solid var(--ui-border-default)' }}>
            <div className="text-[11.5px] uppercase tracking-wide" style={{ color: 'var(--ui-text-muted)' }}>{f.label}</div>
            <div className="text-[17px] font-semibold mt-1 leading-tight" style={{ color: 'var(--ui-text-primary)' }}>{f.value}</div>
          </div>
        ))}
      </div>
    </div>
  );
}

// ── Weather ──────────────────────────────────────────────────────────────────────────────
type Sky = 'clear' | 'cloudy' | 'foggy' | 'rainy' | 'snowy' | 'stormy';
/** WMO weather code → our six skies. */
export function skyOf(code: number): Sky {
  if (code <= 1) return 'clear';
  if (code <= 3) return 'cloudy';
  if (code <= 48) return 'foggy';
  if (code >= 95) return 'stormy';
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) return 'snowy';
  return 'rainy';
}
const ICON: Record<Sky, LucideIcon> = { clear: Sun, cloudy: CloudSun, foggy: CloudFog, rainy: CloudRain, snowy: CloudSnow, stormy: CloudLightning };
const iconFor = (sky: Sky, day: boolean): LucideIcon => (sky === 'clear' && !day ? Moon : sky === 'cloudy' && !day ? Cloud : ICON[sky]);
// The sky behind the card: day blue, night navy, grey for cloud / rain / storm.
const SKY_BG: Record<'day' | 'night' | 'grey', string> = {
  day: 'linear-gradient(180deg, #3D7BD9 0%, #6FA4E8 60%, #A9C9F0 100%)',
  night: 'linear-gradient(180deg, #0B1A36 0%, #1E3460 70%, #3A4F7A 100%)',
  grey: 'linear-gradient(180deg, #4B5563 0%, #6B7280 65%, #9CA3AF 100%)',
};

interface Forecast {
  name: string;
  now: { temp: number; sky: Sky; day: boolean };
  hours: { time: string; temp: number; sky: Sky; day: boolean }[];
  days: { day: string; lo: number; hi: number; sky: Sky }[];
}

async function fetchForecast(place: string, lang: string): Promise<Forecast | null> {
  const g = await fetch(`https://geocoding-api.open-meteo.com/v1/search?${new URLSearchParams({ name: place.split(',')[0].trim(), count: '1', language: lang })}`).then((r) => r.json()).catch(() => null);
  const hit = g?.results?.[0];
  if (!hit) return null;
  const q = new URLSearchParams({
    latitude: String(hit.latitude), longitude: String(hit.longitude), timezone: 'auto', forecast_days: '6', forecast_hours: '24',
    current: 'temperature_2m,weather_code,is_day', hourly: 'temperature_2m,weather_code,is_day', daily: 'temperature_2m_max,temperature_2m_min,weather_code',
  });
  const d = await fetch(`https://api.open-meteo.com/v1/forecast?${q}`).then((r) => r.json()).catch(() => null);
  if (!d?.current || !d?.daily) return null;
  const dayName = new Intl.DateTimeFormat(lang, { weekday: 'short' });
  return {
    name: hit.name,
    now: { temp: Math.round(d.current.temperature_2m), sky: skyOf(d.current.weather_code), day: d.current.is_day === 1 },
    hours: (d.hourly?.time ?? []).slice(1, 13).filter((_: string, i: number) => i % 2 === 0).map((t: string, k: number) => ({
      time: t.slice(11, 16), temp: Math.round(d.hourly.temperature_2m[1 + k * 2]), sky: skyOf(d.hourly.weather_code[1 + k * 2]), day: d.hourly.is_day[1 + k * 2] === 1,
    })),
    days: d.daily.time.map((t: string, i: number) => ({ day: dayName.format(new Date(`${t}T12:00`)), lo: Math.round(d.daily.temperature_2m_min[i]), hi: Math.round(d.daily.temperature_2m_max[i]), sky: skyOf(d.daily.weather_code[i]) })),
  };
}

function Weather({ place }: { place: string }) {
  const { t } = useTranslation();
  const { answerLanguage } = useLanguage();
  const [f, setF] = useState<Forecast | null | 'loading'>('loading');
  useEffect(() => {
    let live = true;
    void fetchForecast(place, answerLanguage || 'en').then((r) => { if (live) setF(r); });
    return () => { live = false; };
  }, [place, answerLanguage]);

  if (f === 'loading') return <div className={`${frame} h-48 animate-pulse`} style={frameStyle} />;
  if (!f) return null;
  const NowIcon = iconFor(f.now.sky, f.now.day);
  const bg = f.now.sky === 'clear' ? (f.now.day ? SKY_BG.day : SKY_BG.night) : f.now.day ? SKY_BG.grey : SKY_BG.night;
  const lo = Math.min(...f.days.map((d) => d.lo));
  const hi = Math.max(...f.days.map((d) => d.hi));
  const span = Math.max(1, hi - lo);
  return (
    <div className="smart-card my-5 rounded-[var(--radius-2xl)] overflow-hidden text-white p-4 sm:p-5" style={{ background: bg }}>
      <div className="flex items-start justify-between">
        <div>
          <div className="text-[17px] font-semibold">{f.name}</div>
          <div className="text-[56px] font-light leading-none mt-1">{f.now.temp}°</div>
          <div className="text-[14px] font-medium mt-1 opacity-90">{t(`greetWeather_${f.now.sky}` as never)} · H:{f.days[0]?.hi}° L:{f.days[0]?.lo}°</div>
        </div>
        <NowIcon size={52} strokeWidth={1.5} className={f.now.sky === 'clear' && f.now.day ? 'text-yellow-300' : ''} />
      </div>
      <div className="mt-4 rounded-[var(--radius-xl)] p-3 flex justify-between gap-2 overflow-x-auto" style={{ background: 'rgb(255 255 255 / 0.14)' }}>
        {f.hours.map((h) => {
          const I = iconFor(h.sky, h.day);
          return (
            <div key={h.time} className="flex flex-col items-center gap-1.5 min-w-[44px] text-[13px]">
              <span className="opacity-85">{h.time}</span>
              <I size={18} className={h.sky === 'clear' && h.day ? 'text-yellow-300' : ''} />
              <span className="font-semibold">{h.temp}°</span>
            </div>
          );
        })}
      </div>
      <div className="mt-3 rounded-[var(--radius-xl)] px-3 py-1" style={{ background: 'rgb(255 255 255 / 0.14)' }}>
        {f.days.map((d) => {
          const I = ICON[d.sky];
          return (
            <div key={d.day + d.lo} className="flex items-center gap-3 py-2 text-[14px] border-b last:border-b-0" style={{ borderColor: 'rgb(255 255 255 / 0.15)' }}>
              <span className="w-12 font-medium capitalize">{d.day}</span>
              <I size={18} className={d.sky === 'clear' ? 'text-yellow-300' : ''} />
              <span className="w-9 text-right opacity-75">{d.lo}°</span>
              <span className="relative flex-1 h-1.5 rounded-full" style={{ background: 'rgb(255 255 255 / 0.2)' }}>
                <span className="absolute inset-y-0 rounded-full" style={{ left: `${((d.lo - lo) / span) * 100}%`, right: `${((hi - d.hi) / span) * 100}%`, background: 'linear-gradient(90deg, #86EFAC, #FDE047)' }} />
              </span>
              <span className="w-9 font-semibold">{d.hi}°</span>
            </div>
          );
        })}
      </div>
      <div className="mt-2 text-[11px] opacity-70 text-right">Open-Meteo</div>
    </div>
  );
}

export default function SmartCard({ card }: { card: Card }) {
  switch (card.type) {
    case 'comparison': return <Comparison card={card} />;
    case 'steps': return <Steps card={card} />;
    case 'timeline': return <Timeline card={card} />;
    case 'facts': return <Facts card={card} />;
    case 'weather': return <Weather place={card.place} />;
  }
}

/** While a card is still streaming in. */
export function SmartCardPending() {
  return <div className={`${frame} h-32 animate-pulse`} style={frameStyle} aria-hidden />;
}
