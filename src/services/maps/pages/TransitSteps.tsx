// A trip written out under the place card (MapsPage), Google / Apple Maps style: transit (the
// legs) or car / on foot / by bike (Mapbox's turns, TurnSteps).
import type { CSSProperties } from 'react';
import { ArrowUp, ArrowUpLeft, ArrowUpRight, Bus, CornerUpLeft, CornerUpRight, Footprints, MapPin, Navigation, RotateCw, TrainFront, Undo2, type LucideIcon } from 'lucide-react';
import { useTranslation } from '../../../hooks/useTranslation.ts';
import { formatDuration, type Route } from '../directions';
import { formatDistance } from '../geometry';

/** Black or white text, whichever reads on a line's colour (L4's yellow needs black). */
function inkOn(hex: string): string {
  const n = parseInt(hex.slice(1), 16), r = n >> 16, g = (n >> 8) & 255, b = n & 255;
  return 0.299 * r + 0.587 * g + 0.114 * b > 160 ? '#000' : '#fff';
}

/** A transit trip written out, Google / Apple Maps style: a timeline of walks (dotted) and rides
 *  (the line's colour), each with where, towards where, when, and how many stops. */
export default function TransitSteps({ route, destination }: { route: Route; destination: string }) {
  const { t } = useTranslation();
  const legs = route.legs ?? [];
  const mins = (s?: number) => (s ? formatDuration(s) : '');
  return (
    <section aria-label={t('mapsSteps')} className="maps-steps mt-1">
      <ol>
        {legs.map((l, i) => {
          if (l.walk) {
            const to = l.to ?? (i === legs.length - 1 ? destination : legs[i + 1]?.from);
            return (
              <li key={i} className="maps-step" data-walk="">
                <span className="maps-step-rail" aria-hidden><span className="maps-step-icon"><Footprints size={14} /></span></span>
                <div className="maps-step-body">
                  <div className="font-medium text-[var(--ui-text-primary)]">{to ? t('mapsStepWalkTo').replace('{place}', to) : t('mapsStepWalk')}</div>
                  <div className="text-xs text-[var(--ui-text-muted)]">{[mins(l.durationS), l.distanceM ? formatDistance(l.distanceM) : ''].filter(Boolean).join(' · ')}</div>
                </div>
              </li>
            );
          }
          const Ride = l.kind === 'BUS' ? Bus : TrainFront;
          const tint = l.color ?? 'var(--accent-primary)';
          const ink = l.color ? inkOn(l.color) : 'var(--ui-text-on-accent)';
          return (
            <li key={i} className="maps-step" style={{ '--leg': tint } as CSSProperties}>
              <span className="maps-step-rail" aria-hidden><span className="maps-step-icon" style={{ background: tint, color: ink }}><Ride size={14} /></span></span>
              <div className="maps-step-body">
                <div className="flex items-baseline justify-between gap-2">
                  <span className="font-medium text-[var(--ui-text-primary)] truncate">{l.from ?? ''}</span>
                  {l.start && <span className="text-xs tabular-nums text-[var(--ui-text-secondary)] shrink-0">{l.start}</span>}
                </div>
                <div className="mt-1 flex items-center gap-2 flex-wrap">
                  <span className="maps-line-pill" style={{ background: tint, color: ink }}>{l.line}</span>
                  {l.headsign && <span className="text-sm text-[var(--ui-text-secondary)]">{t('mapsStepTowards').replace('{place}', l.headsign)}</span>}
                </div>
                <div className="mt-1 text-xs text-[var(--ui-text-muted)]">{[l.stops ? t('mapsStepStops').replace('{n}', String(l.stops)) : '', mins(l.durationS)].filter(Boolean).join(' · ')}</div>
                {l.to && (
                  <div className="mt-2 flex items-baseline justify-between gap-2">
                    <span className="text-sm text-[var(--ui-text-primary)] truncate">{t('mapsStepGetOff').replace('{place}', l.to)}</span>
                    {l.end && <span className="text-xs tabular-nums text-[var(--ui-text-secondary)] shrink-0">{l.end}</span>}
                  </div>
                )}
              </div>
            </li>
          );
        })}
        <li className="maps-step" data-end="">
          <span className="maps-step-rail" aria-hidden><span className="maps-step-icon"><MapPin size={14} /></span></span>
          <div className="maps-step-body font-medium text-[var(--ui-text-primary)]">{destination}</div>
        </li>
      </ol>
    </section>
  );
}

/** The arrow for a turn, from Mapbox's maneuver type and modifier. */
function turnIcon(type: string, modifier?: string): LucideIcon {
  if (type === 'depart') return Navigation;
  if (type === 'arrive') return MapPin;
  if (type.includes('roundabout') || type === 'rotary') return RotateCw;
  if (modifier === 'uturn') return Undo2;
  if (modifier === 'left' || modifier === 'sharp left') return CornerUpLeft;
  if (modifier === 'right' || modifier === 'sharp right') return CornerUpRight;
  if (modifier === 'slight left') return ArrowUpLeft;
  if (modifier === 'slight right') return ArrowUpRight;
  return ArrowUp;
}

/** A car, walk or bike route written out: each turn as Mapbox says it, and how far to the next. */
export function TurnSteps({ route }: { route: Route }) {
  const { t } = useTranslation();
  const steps = route.steps ?? [];
  return (
    <section aria-label={t('mapsSteps')} className="maps-steps mt-1">
      <ol>
        {steps.map((st, i) => {
          const Icon = turnIcon(st.type, st.modifier);
          const end = st.type === 'arrive' || i === steps.length - 1;
          return (
            <li key={i} className="maps-step" data-turn="" data-end={end ? '' : undefined}>
              <span className="maps-step-rail" aria-hidden><span className="maps-step-icon"><Icon size={14} /></span></span>
              <div className="maps-step-body">
                <div className="text-sm text-[var(--ui-text-primary)]">{st.instruction}</div>
                {!end && st.distanceM > 0 && (
                  <div className="text-xs text-[var(--ui-text-muted)]">{[formatDistance(st.distanceM), st.durationS >= 60 ? formatDuration(st.durationS) : ''].filter(Boolean).join(' · ')}</div>
                )}
              </div>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
