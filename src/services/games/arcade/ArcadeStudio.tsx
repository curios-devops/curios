// Curios Arcade co-creation: before building, the studio asks 1-3 questions the way Claude does —
// one at a time, a few options with the first one recommended (e.g. "Pac-Man 2D clásico"), or
// the player's own answer. Luna writes the questions for each game; fixed ones if it can't.
// Each answer carries what it means for the build (2D/3D, a style, a line for the writer). Then
// the build with real progress (the model's output is streamed) and play. "Remake" asks what to
// improve and uses the next model up. One Pro credit per build.
import { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight } from 'lucide-react';
import { useTranslation } from '../../../hooks/useTranslation.ts';
import { useLanguage } from '../../../contexts/LanguageContext.tsx';
import { useProCredits } from '../../../providers/ProCreditsProvider.tsx';
import type { GameInfo } from '../gamesSearch.ts';
import ArcadeScreen, { PIXEL_FONT, usePixelFont } from './ArcadeScreen.tsx';
import {
  arcadeModel, fetchArcadeQuestions, generateArcadeGame, improveArcadeGame, nextArcadeModel, offers3D, repairArcadeGame,
  type ArcadeGame, type ArcadeMode, type ArcadeOption, type ArcadeQuestion, type BuildEvent,
} from './arcadeService.ts';
import { relevantCategories, type CategoryId } from './arcadeStyles.ts';
import { PLAYTEST_PROBLEMS, type PlaytestProblem } from './arcadeRuntime.ts';

const norm = (s: string) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();

// Typical length of the model's answer, to turn streamed characters into a percentage.
const EXPECTED_CHARS: Record<ArcadeMode, number> = { '2d': 3500, '3d': 4500 };

export default function ArcadeStudio({ info, query, onClose }: { info: GameInfo; query: string; onClose: () => void }) {
  usePixelFont();
  const { t } = useTranslation();
  const { currentLanguage } = useLanguage();
  const { requestProAccess, tier } = useProCredits();

  // The original question may carry an intent for the game ("doom but with cats").
  const prefill = norm(query) !== norm(info.name) ? query : '';

  const [phase, setPhase] = useState<'ask' | 'improve' | 'build' | 'play' | 'error'>('ask');
  // Style categories that fit the inspiration's genres (a shooter never gets "cozy").
  const styles = relevantCategories(info.genres).map((c) => c.id);
  const can3d = offers3D(info.genres, query);
  // Starts by perceived difficulty; every remake moves one model up.
  const [model, setModel] = useState(() => arcadeModel(info.genres));
  const [fixes, setFixes] = useState<string[]>([]);
  const [feedback, setFeedback] = useState('');
  const [mode, setMode] = useState<ArcadeMode>('2d');
  // The inspiration's look for the model (colors, mood).
  const world = info.screenshots[0] ?? info.imageUrl;

  // The questions (null while Luna writes them), the one on screen, and the answers so far.
  const [questions, setQuestions] = useState<ArcadeQuestion[] | null>(null);
  const [step, setStep] = useState(0);
  const [answers, setAnswers] = useState<ArcadeOption[]>([]);
  const [other, setOther] = useState('');
  useEffect(() => {
    let live = true;
    // Fixed question when Luna can't answer: which version, the classic first (3D when it fits).
    // No vague "with a twist" option: the player can type their own.
    const fixed = (): ArcadeQuestion[] => [{
      header: t('arcadeHVersion'),
      question: t('arcadeQVersion'),
      options: [
        { label: `${info.name} 2D`, description: t('arcadeOptClassic'), mode: '2d', style: '', idea: '' },
        ...(can3d ? [{ label: `${info.name} 3D`, description: t('arcade3D'), mode: '3d' as const, style: '', idea: '' }] : []),
      ],
    }];
    fetchArcadeQuestions({ inspiredBy: info.name, genres: info.genres, description: info.description, query: prefill, can3d, styles }, currentLanguage.code)
      .then((qs) => { if (live) setQuestions(qs.length ? qs : fixed()); })
      .catch(() => { if (live) setQuestions(fixed()); });
    return () => { live = false; };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [info.name, currentLanguage.code]); // once per game and language
  const [pct, setPct] = useState(0);
  const [fixing, setFixing] = useState(false);
  const [painting, setPainting] = useState(false);
  const [game, setGame] = useState<ArcadeGame | null>(null);
  const repairedRef = useRef(false);

  // While the model is still thinking (before its first characters), creep towards 12%.
  useEffect(() => {
    if (phase !== 'build') return;
    const id = setInterval(() => setPct((p) => (p < 12 ? p + 0.5 : p)), 400);
    return () => clearInterval(id);
  }, [phase]);

  const onBuildEvent = useCallback((e: BuildEvent) => {
    if (e.type === 'fixing') { setFixing(true); setPct(93); }
    else if (e.type === 'painting') { setPainting(true); setPct(94); }
    else setPct((p) => Math.max(p, 12 + 80 * Math.min(1, e.chars / EXPECTED_CHARS[mode])));
  }, [mode]);

  // One credit, then stream the build (a new game, or a better version of the current one).
  const run = async (make: () => Promise<ArcadeGame>, onAccess?: () => void) => {
    const outMessage = tier === 'guest' ? t('creditsOutArcadeGuest') : tier === 'free' ? t('creditsOutArcadeFree') : undefined;
    if (!(await requestProAccess(outMessage))) return;
    onAccess?.();
    repairedRef.current = false;
    setFixing(false);
    setPainting(false);
    setPct(3);
    setPhase('build');
    try {
      const made = await make();
      setGame(made);
      if (made.level) setModel(made.level);
      setPhase('play');
    } catch {
      setPhase('error');
    }
  };

  // The answers decide the build: 3D if one asked for it, the last style picked (else the one
  // that fits the genres best), and the writer's lines joined into the idea.
  const build = (picked: ArcadeOption[]) => {
    const chosenMode: ArcadeMode = picked.some((a) => a.mode === '3d') ? '3d' : '2d';
    const style = ([...picked].reverse().find((a) => a.style)?.style ?? styles[0]) as CategoryId;
    const idea = [prefill, ...picked.map((a) => a.idea)].map((x) => x.trim().replace(/[.\s]+$/, '')).filter(Boolean).join('. ');
    setMode(chosenMode);
    return run(() => generateArcadeGame(
    {
      inspiredBy: info.name,
      genres: info.genres,
      description: info.description,
      screenshot: world,
      year: info.year,
      platforms: info.platforms,
      language: currentLanguage.code,
      mode: chosenMode,
      style,
      idea,
      model,
    },
    onBuildEvent,
  ));
  };

  // One answer per question; the last one builds.
  const answer = (a: ArcadeOption) => {
    const picked = [...answers.slice(0, step), a];
    setAnswers(picked);
    setOther('');
    if (questions && step + 1 < questions.length) setStep(step + 1);
    else void build(picked);
  };
  const answerOther = () => {
    const text = other.trim();
    if (text) answer({ label: text, description: '', mode: '2d', style: '', idea: text });
  };

  const improve = () => {
    if (!game) return;
    // The model only moves up once the credit is granted.
    const stronger = nextArcadeModel(model);
    const text = [...fixes, feedback.trim()].filter(Boolean).join('. ');
    return run(() => improveArcadeGame(game.id, text, stronger, currentLanguage.code, onBuildEvent), () => setModel(stronger));
  };

  // The game threw (smoke test or mid-play), or its playtest found it can't be played or is
  // silent → one free fix of the same game by the next model up, then give up. The bar follows
  // the rewrite like a build (it used to sit at 95% with no news until the answer came, or never).
  const fix = useCallback((message: string) => {
    if (!game) return;
    repairedRef.current = true;
    setFixing(true);
    setPainting(false);
    setPct(3);
    setPhase('build');
    repairArcadeGame(game.id, message, model, currentLanguage.code, onBuildEvent)
      .then((fixed) => { setGame(fixed); if (fixed.level) setModel(fixed.level); setPhase('play'); })
      .catch(() => setPhase('error'));
  }, [game, model, currentLanguage.code, onBuildEvent]);
  const onGameError = useCallback((message: string) => {
    if (!game || repairedRef.current) setPhase('error');
    else fix(message);
  }, [game, fix]);
  // After the fix a silent game is still played; one the controls can't move is not.
  const onProblems = useCallback((problems: PlaytestProblem[]) => {
    if (!repairedRef.current) { fix(problems.map((p) => PLAYTEST_PROBLEMS[p]).join(' ')); return true; }
    if (problems.includes('input')) { setPhase('error'); return true; }
    return false;
  }, [fix]);

  // Remake = "what should we improve?" (needs a game; after a failed build, start over).
  const remake = () => {
    setFixes([]);
    setFeedback('');
    setStep(0);
    setPhase(game ? 'improve' : 'ask');
  };
  const FIXES = [t('arcadeFixFaithful'), t('arcadeFixHarder'), t('arcadeFixEasier'), t('arcadeFixGraphics'), t('arcadeFixControls')];

  if (phase === 'play' || (phase === 'error' && game)) {
    return <ArcadeScreen game={game} failed={phase === 'error'} onClose={onClose} onError={onGameError} onProblems={onProblems} onRemake={remake} />;
  }

  const stepMessage = painting ? t('arcadeStepPainting')
    : fixing ? t('arcadeStepFixing')
    : pct < 12 ? t('arcadeStepThinking')
    : pct < 30 ? t('arcadeStepWorld')
    : pct < 55 ? t('arcadeStepHero')
    : pct < 80 ? t('arcadeStepEnemies')
    : t('arcadeStepTuning');
  const chosen = (on: boolean) => ({ borderColor: on ? 'var(--accent-primary)' : '#333' });
  const q = questions?.[step];

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-[#0d0d0d] text-[#eee]" style={{ fontFamily: PIXEL_FONT, fontVariantLigatures: 'none' }}>
      <div className="flex items-center gap-2 px-2 py-3 border-b-2 border-night-800">
        <button type="button" onClick={onClose} className="w-9 h-9 flex items-center justify-center" aria-label={t('arcadeBack')}>
          <ArrowLeft size={20} />
        </button>
        <div className="flex-1 min-w-0">
          <p className="text-base font-semibold truncate">{t('arcadeStudioTitle')}</p>
          <p className="text-[11px] text-[#999] truncate">{t('arcadeInspiredBy').replace('{name}', info.name)}</p>
        </div>
      </div>

      <div className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden px-5 py-3 flex flex-col [&>*]:flex-shrink-0">
        {phase === 'ask' && (
          <>
            <div className="flex items-center justify-between mb-2">
              <span className="px-2 py-0.5 rounded-md border border-[#333] text-[10px] uppercase text-[#bbb]">{q?.header || t('arcadeStudioTitle')}</span>
              {questions && questions.length > 1 && <span className="text-[11px] text-[#888]">{step + 1}/{questions.length}</span>}
            </div>
            {!q ? (
              <div className="flex flex-col gap-2 mt-1" aria-busy="true">
                <span className="h-5 w-3/4 rounded-md bg-night-800 animate-pulse mb-2" />
                {[0, 1, 2].map((i) => <span key={i} className="h-14 rounded-md bg-night-800 animate-pulse" />)}
              </div>
            ) : (
              <>
                <h2 className="text-base font-semibold mb-3">{q.question}</h2>
                <div className="flex flex-col gap-2">
                  {q.options.map((o, i) => (
                    <button
                      key={o.label}
                      type="button"
                      onClick={() => answer(o)}
                      className="w-full px-3 py-2.5 rounded-md border-2 text-left"
                      style={chosen(answers[step]?.label === o.label || (i === 0 && !answers[step]))}
                    >
                      <span className="flex items-center gap-2">
                        <span className="text-sm font-semibold">{o.label}</span>
                        {i === 0 && (
                          <span className="px-1.5 py-0.5 rounded text-[9px] uppercase" style={{ backgroundColor: 'var(--accent-primary)', color: 'var(--ui-text-on-accent)' }}>
                            {t('arcadeRecommended')}
                          </span>
                        )}
                      </span>
                      {o.description && <span className="block mt-1 text-[11px] text-[#999]">{o.description}</span>}
                    </button>
                  ))}
                </div>
                <div className="mt-3 flex gap-2">
                  <input
                    value={other}
                    onChange={(e) => setOther(e.target.value.slice(0, 140))}
                    onKeyDown={(e) => { if (e.key === 'Enter') answerOther(); }}
                    placeholder={t('arcadeOtherPlaceholder')}
                    maxLength={140}
                    aria-label={t('arcadeOtherPlaceholder')}
                    className="flex-1 min-w-0 h-11 px-3 rounded-md border-2 border-[#333] bg-transparent text-sm outline-none placeholder:text-[#666] focus:border-[var(--accent-primary)]"
                    style={{ fontFamily: PIXEL_FONT, fontVariantLigatures: 'none' }}
                  />
                  <button
                    type="button"
                    onClick={answerOther}
                    disabled={!other.trim()}
                    aria-label={t('arcadeBuild')}
                    className="w-11 h-11 flex-shrink-0 rounded-md flex items-center justify-center disabled:opacity-40"
                    style={{ backgroundColor: 'var(--accent-primary)', color: 'var(--ui-text-on-accent)' }}
                  >
                    <ArrowRight size={18} />
                  </button>
                </div>
                {step > 0 && (
                  <button type="button" onClick={() => setStep(step - 1)} className="mt-4 self-start flex items-center gap-1 text-xs text-[#999]">
                    <ArrowLeft size={14} /> {t('arcadeBack')}
                  </button>
                )}
              </>
            )}
          </>
        )}

        {phase === 'improve' && (
          <>
            <h2 className="text-lg font-semibold mb-1">{t('arcadeQImprove')}</h2>
            <p className="text-xs text-[#999] mb-4">{model === nextArcadeModel(model) ? t('arcadeImproveTop') : t('arcadeImproveNote')}</p>
            <div className="flex flex-wrap gap-2 mb-4">
              {FIXES.map((f) => {
                const on = fixes.includes(f);
                return (
                  <button
                    key={f}
                    type="button"
                    onClick={() => setFixes((xs) => (on ? xs.filter((x) => x !== f) : [...xs, f]))}
                    className="px-3 py-2 rounded-md border-2 text-sm"
                    style={chosen(on)}
                  >
                    {f}
                  </button>
                );
              })}
            </div>
            <input
              value={feedback}
              onChange={(e) => setFeedback(e.target.value.slice(0, 140))}
              onKeyDown={(e) => { if (e.key === 'Enter') void improve(); }}
              placeholder={t('arcadeImproveHint')}
              maxLength={140}
              className="h-11 px-3 rounded-md border-2 border-[#333] bg-transparent text-sm outline-none focus:border-[var(--accent-primary)]"
              style={{ fontFamily: PIXEL_FONT, fontVariantLigatures: 'none' }}
            />
            <button
              type="button"
              onClick={() => void improve()}
              className="mt-4 h-12 rounded-md text-base font-semibold"
              style={{ backgroundColor: 'var(--accent-primary)', color: 'var(--ui-text-on-accent)' }}
            >
              {t('arcadeImprove')}
            </button>
          </>
        )}

        {phase === 'build' && (
          <div className="flex-1 flex flex-col items-center justify-center gap-4">
            <p className="text-sm text-[#bbb]">{stepMessage}</p>
            {/* Pixel progress bar: 20 blocks */}
            <div className="flex gap-1">
              {Array.from({ length: 20 }, (_, i) => (
                <span
                  key={i}
                  className="w-3 h-5"
                  style={{ backgroundColor: i < Math.round(pct / 5) ? 'var(--accent-primary)' : '#2a2a2a' }}
                />
              ))}
            </div>
            <p className="text-3xl font-semibold">{Math.round(pct)}%</p>
          </div>
        )}

        {phase === 'error' && (
          <div className="flex-1 flex flex-col items-center justify-center gap-4 text-center">
            <p className="text-sm text-[#bbb]">{t('arcadeError')}</p>
            <button type="button" onClick={remake} className="h-11 px-5 rounded-md border-2 border-[#333] text-sm">
              {t('arcadeRemake')}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
