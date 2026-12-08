import { useEffect, useMemo, useRef, type CSSProperties } from 'react';
import { useTranslation, type TranslationKey } from '../hooks/useTranslation.ts';
import { localWeather, peekLocalWeather } from '../utils/localWeather.ts';

interface AnimatedHomeTitleProps {
  name: string | null;
  className?: string;
  style?: CSSProperties;
  /** Christmas landing: "Merry Christmas from Curios" over "What are you curious about today?". */
  christmas?: boolean;
  /** Only the question, underlined in blue (System for a returning visitor, after rapidnative.com). */
  sober?: boolean;
  /** Fires once both lines have landed. */
  onDone?: () => void;
}

/** Local time of day → greeting key. */
function getTimeGreetingKey(date = new Date()): TranslationKey {
  const hour = date.getHours();
  if (hour >= 5 && hour < 12) return 'greetMorning';
  if (hour >= 12 && hour < 18) return 'greetAfternoon';
  if (hour >= 18 && hour < 22) return 'greetEvening';
  return 'greetNight';
}

/** "Clear skies in Barcelona" — only when the weather is already known (never waited for). */
function weatherGreeting(t: (key: TranslationKey) => string): string | null {
  const local = peekLocalWeather();
  if (!local?.weather || !local.city) return null;
  return t('greetWeatherCity').replace('{weather}', t(`greetWeather_${local.weather}` as TranslationKey)).replace('{city}', local.city);
}

/** Time-of-day greetings (and now and then the weather in the reader's city); the name is omitted when there is none. */
function buildSalutations(name: string | null, t: (key: TranslationKey) => string): string[] {
  // [with name, without name] — some greetings read differently with no name ("Hello there").
  const pairs: [TranslationKey, TranslationKey][] = [
    [getTimeGreetingKey(), getTimeGreetingKey()],
    ['greetHello', 'greetHelloThere'],
    ['greetHey', 'greetHeyThere'],
    ['greetWelcomeBack', 'greetWelcomeBack'],
    ['greetHi', 'greetHiThere'],
    ['greetNiceToSeeYou', 'greetNiceToSeeYou'],
  ];
  const greetings = pairs.map(([withKey, withoutKey]) =>
    name
      ? t('greetWithName').replace('{greeting}', t(withKey)).replace('{name}', name)
      : t(withoutKey)
  );
  const weather = weatherGreeting(t);
  if (weather) greetings.push(name ? t('greetWithName').replace('{greeting}', weather).replace('{name}', name) : weather);
  return greetings;
}

const HOME_PROMPTS = 9; // homePrompt_1 … homePrompt_9 in locales/home

/**
 * Two-line editorial headline: a time-of-day greeting (now and then the weather in the reader's city)
 * over one of the open prompts ("Where should we begin?"), each line rising out of a mask. Replaces
 * the 2025 typewriter; the words and their rotation are the same.
 */
export default function AnimatedHomeTitle({ name, className, style, christmas = false, sober = false, onDone }: AnimatedHomeTitleProps) {
  const { t } = useTranslation();
  // Second line: one of a few open prompts ("Where should we begin?"), picked per visit.
  const QUESTION = useMemo(() => t(`homePrompt_${christmas ? 5 : 1 + Math.floor(Math.random() * HOME_PROMPTS)}` as never), [t, christmas]);
  const salutation = useMemo(() => {
    if (christmas) return t('greetChristmas');
    const all = buildSalutations(name, t);
    return all[Math.floor(Math.random() * all.length)];
  }, [name, t, christmas]);
  const onDoneRef = useRef(onDone);
  onDoneRef.current = onDone;
  // City and weather for a later greeting (and the Character), looked up in the background.
  useEffect(() => { void localWeather(); }, []);

  // The placeholder hints start rotating once both lines have landed.
  useEffect(() => {
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const timer = setTimeout(() => onDoneRef.current?.(), reduced ? 0 : 1250);
    return () => clearTimeout(timer);
  }, []);

  return (
    <h1 className={className} style={style} aria-label={sober ? QUESTION : `${salutation}. ${QUESTION}`}>
      {!sober && <span className="home-line-mask" aria-hidden>
        <span className={`home-line home-title__greeting${christmas ? ' home-title__greeting--christmas' : ''}`} style={{ animationDelay: '200ms', fontSize: '0.56em', marginBottom: '0.2em' }}>
          {salutation}
        </span>
      </span>}
      <span className="home-line-mask" aria-hidden>
        <span className="home-line" style={{ animationDelay: '290ms', color: 'var(--home-question-color, inherit)' }}>
          {sober ? (
            <span className="home-underline">
              {QUESTION}
              <svg viewBox="0 0 300 16" preserveAspectRatio="none" aria-hidden><path d="M4 11 C70 5 150 5 210 8 C250 10 280 7 296 5" /></svg>
            </span>
          ) : QUESTION}
        </span>
      </span>
    </h1>
  );
}
