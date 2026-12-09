// Music mode's "listen" button, full screen: it hears the music around the phone like Shazam and
// opens the Music page of the song. It sends what it has heard at 6 s (most songs are found there)
// and, only if that missed, the whole 12 s clip. Meanwhile it says where it is, like Shazam:
// listening → searching → expanding search → this is tough (last try) → no result. The mic's voice
// processing is off: echo cancellation and noise suppression treat music as noise and wipe it out.
// In Auto it listens for anything, and it's a race: whichever the meter hears first decides.
// Speech first (words dip between syllables, songs don't) → the Avatar opens at once and the
// recording goes with it (handoff.ts): the sentence keeps recording there while the presenter
// connects, nothing said is lost. Music first (sound held without pauses) → it narrows to the song
// search. Two choices under the meter do the same by hand: Talk and Music. Music mode starts on
// Music and still offers Talk. A pause with words the meter didn't take for speech still goes to
// speech-to-text (and its words to the Avatar). ('speech': the Avatar's own listener — it picks up
// a handed-off recording, transcribes in any language (the Avatar checks which), and the words go
// to onHeard; compact once the presenter is on screen.) When nothing is heard it just closes.
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import { CircleAlert, MessageCircle, Music, X } from 'lucide-react';
import { useSession } from '../../../hooks/useSession.ts';
import { prefetchPresenter } from '../../character/prefetchPresenter.ts';
import { useTranslation } from '../../../hooks/useTranslation.ts';
import { transcribeAudioWithFallback } from '../../stt/transcriptionService.ts';
import { listenLanguage } from '../../stt/language.ts';
import { handOff, takeHandoff } from './handoff.ts';
import { pauseAfterSound } from './meter.ts';
import { useLanguage } from '../../../contexts/LanguageContext.tsx';
import { heardPage, musicLikely, recognizeSong, songPage, speechLikely, spokenWords, TRY_AT_MS, type HeardSong, type Recognition } from './songRecognition.ts';

type Stage = 'listening' | 'searching' | 'expanding' | 'tough' | 'found' | 'heard' | 'missed' | 'denied' | 'limit' | 'signin' | 'error';

// What the screen says while no song is found yet: searching once the first try goes out, the
// last try (the full clip) is the tough one.
const SAYS_AT: [number, Stage][] = [[TRY_AT_MS[0], 'searching'], [(TRY_AT_MS[0] + TRY_AT_MS[1]) / 2, 'expanding'], [TRY_AT_MS[1], 'tough']];

interface Props {
  /** 'anything' (Auto, Music): a song or someone talking; 'song': only songs; 'speech' (Character): only words. */
  listenFor?: 'song' | 'anything' | 'speech';
  /** Music mode: the dual screen starts on Music (Talk stays one tap away). */
  startWith?: 'music';
  /** 'speech': what was said (the listener stays, showing it, until the parent closes it). */
  onHeard?: (text: string) => void;
  /** 'speech': where the speaker is — 'silent' (nothing heard in 1.5 s), 'talking' (sound heard, or a
   *  handed-off sentence), 'done' (the sentence is over and goes to speech-to-text). */
  onSpeech?: (state: 'silent' | 'talking' | 'done') => void;
  /** 'speech': a small bar at the bottom instead of the full screen (the presenter is on screen). */
  compact?: boolean;
  onClose: () => void;
  onNeedSignIn?: () => void;
  /** Shown under the listener (the Character's "enable sound" while it listens over the presenter). */
  children?: ReactNode;
}

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** The meter, drawn: five bars that follow the sound the mic hears (Shazam-like, in the accent). */
function LevelBars({ level, size = 112 }: { level: number; size?: number }) {
  const v = Math.min(1, level * 9);
  return (
    <span aria-hidden className="relative flex items-center justify-center gap-[6%]" style={{ width: size, height: size }}>
      {[0.55, 0.8, 1, 0.8, 0.55].map((k, i) => (
        <span
          key={i}
          className="rounded-full transition-[height] duration-100"
          style={{ width: '11%', height: `${Math.max(12, Math.round((0.18 + 0.82 * v * k * (0.85 + 0.15 * Math.sin(Date.now() / 120 + i))) * 100))}%`, backgroundColor: 'var(--accent-primary)' }}
        />
      ))}
    </span>
  );
}

export default function SongListener({ listenFor = 'song', startWith, onHeard, onSpeech, compact = false, onClose, onNeedSignIn, children }: Props) {
  const { session } = useSession();
  const userRef = useRef(session?.user);
  userRef.current = session?.user;
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { currentLanguage, autoDetect } = useLanguage();
  const sttLanguage = useRef('auto');
  // The Avatar's listener always lets the engine tell the language: the Avatar compares it with
  // the chosen one (avatarLanguage).
  sttLanguage.current = listenFor === 'speech' ? 'auto' : listenLanguage(autoDetect, currentLanguage?.code);
  const [stage, setStage] = useState<Stage>('listening');
  const [song, setSong] = useState<HeardSong | null>(null);
  const [said, setSaid] = useState('');
  const [round, setRound] = useState(0); // "Try again" listens anew
  const stopRef = useRef<() => void>(() => {});
  const openTimer = useRef<ReturnType<typeof setTimeout>>();
  const closeRef = useRef(onClose); // a new function each parent render must not restart the listening
  closeRef.current = onClose;
  const heardRef = useRef(onHeard);
  heardRef.current = onHeard;
  const speechRef = useRef(onSpeech);
  speechRef.current = onSpeech;
  const [level, setLevel] = useState(0);
  const toAvatarRef = useRef<() => void>(() => {});
  const [onlySong, setOnlySong] = useState(startWith === 'music'); // narrowed to songs
  const onlySongRef = useRef(startWith === 'music');
  // Talk: heard (the meter recognized speech) or chosen mid-sentence (no more song search).
  const [talk, setTalk] = useState<'none' | 'heard' | 'chosen'>('none');
  const talkChosenRef = useRef(false);

  useEffect(() => {
    let over = false;
    void (async () => {
      setStage('listening'); setSong(null); setSaid(''); setTalk(talkChosenRef.current ? 'chosen' : 'none');
      const speechOnly = listenFor === 'speech';
      // The Avatar's listener first takes the recording the Home listener handed over (the user is
      // mid-sentence); otherwise it asks for the mic.
      const taken = speechOnly && round === 0 ? takeHandoff() : null;
      let stream: MediaStream;
      let recorder: MediaRecorder;
      let chunks: Blob[];
      let stopped: Promise<unknown>;
      if (taken) {
        ({ stream, recorder, chunks, stopped } = taken);
      } else {
        try {
          // Words only: the voice processing stays on, so the presenter's own voice isn't heard as the user's.
          stream = await navigator.mediaDevices.getUserMedia({ audio: speechOnly ? true : { echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
        } catch {
          if (!over) setStage('denied');
          return;
        }
        if (over) { stream.getTracks().forEach((track) => track.stop()); return; } // closed while asking for the mic
        const mimeType = ['audio/webm;codecs=opus', 'audio/mp4'].find((m) => MediaRecorder.isTypeSupported(m));
        recorder = new MediaRecorder(stream, mimeType ? { mimeType } : undefined);
        const own: Blob[] = (chunks = []);
        recorder.ondataavailable = (e) => { if (e.data.size > 0) own.push(e.data); };
        const rec = recorder;
        stopped = new Promise((r) => { rec.onstop = r; });
        recorder.start(1000);
      }
      let handedOff = false;
      const stop = () => {
        if (handedOff) return;
        if (recorder.state !== 'inactive') recorder.stop();
        stream.getTracks().forEach((track) => track.stop());
      };
      stopRef.current = () => { over = true; stop(); };
      const wantsSongs = () => !speechOnly && !talkChosenRef.current;
      const wantsSpeech = () => speechOnly || (listenFor === 'anything' && !onlySongRef.current);
      const songsOnly = () => listenFor === 'song' || onlySongRef.current;
      const never = new Promise<boolean>(() => {});
      // The race (Auto): speech heard first → the Avatar opens now, the recording goes with it;
      // music heard first → song search only. On Music, speech heard just offers Talk.
      const toAvatar = () => {
        if (over) return;
        over = true;
        prefetchPresenter(userRef.current);
        if (recorder.state === 'recording') { handedOff = true; handOff({ stream, recorder, chunks, stopped }); }
        else stream.getTracks().forEach((track) => track.stop());
        navigate('/character?listen=1');
      };
      toAvatarRef.current = toAvatar;
      const levels: number[] = [];
      let talkHeard = false;
      let musicHeard = false;
      let sounded = Boolean(taken);
      if (taken) speechRef.current?.('talking');
      const onLevel = (rms: number) => {
        setLevel(rms);
        if (!sounded && rms > 0.02) { sounded = true; if (speechOnly) speechRef.current?.('talking'); }
        levels.push(rms);
        if (levels.length > 40) levels.shift();
        if (listenFor !== 'anything') return;
        if (!talkHeard && speechLikely(levels)) {
          talkHeard = true;
          if (!onlySongRef.current) { toAvatar(); return; }
          setTalk((v) => (v === 'none' ? 'heard' : v));
        }
        if (!talkHeard && !musicHeard && !onlySongRef.current && musicLikely(levels)) {
          musicHeard = true;
          onlySongRef.current = true;
          setOnlySong(true);
        }
      };
      const meter = listenFor === 'song' ? null : pauseAfterSound(stream, () => over, onLevel, Boolean(taken));
      // The Avatar waits for the end of the sentence before it speaks; nobody talking → at once.
      if (speechOnly && !taken) setTimeout(() => { if (!over && !sounded) speechRef.current?.('silent'); }, 1500);
      const talked = meter ? meter.paused.then(() => (wantsSpeech() ? true : never)) : never;
      if (!speechOnly) SAYS_AT.forEach(([at, next]) => setTimeout(() => { if (!over) setStage(next); }, at));

      // The first answer that settles it (a song, words, or no more song tries today) wins.
      const finish = (r: Recognition) => {
        if (over) return;
        over = true;
        stop();
        if (r.status === 'found') {
          // The cover grows into place once it has loaded (or after 0.8 s without it).
          const cover = new Image();
          if (r.song.coverUrl) cover.src = r.song.coverUrl;
          void Promise.race([cover.decode().catch(() => {}), wait(800)]).then(() => {
            setSong(r.song); setStage('found');
            openTimer.current = setTimeout(() => navigate(songPage(r.song)), 1400);
          });
        } else setStage(r.status === 'limit' ? (r.signIn ? 'signin' : 'limit') : r.status);
      };
      const heardWords = (words: string) => {
        const page = heardPage(null, words);
        if (over || !page) return;
        over = true;
        stop();
        setSaid(spokenWords(words)); setStage('heard');
        if (speechOnly) heardRef.current?.(spokenWords(words));
        else openTimer.current = setTimeout(() => navigate(page), 1200);
      };
      const clip = () => new Blob(chunks, { type: recorder.mimeType || 'audio/webm' });
      const tries: Promise<Recognition | void>[] = [];
      let elapsed = 0;
      for (const [i, at] of TRY_AT_MS.entries()) {
        const paused = await Promise.race([wait(at - elapsed).then(() => false), talked]);
        elapsed = at;
        if (over) return;
        const last = paused || i === TRY_AT_MS.length - 1;
        if (last && speechOnly) speechRef.current?.('done');
        if (last) { stop(); await stopped; if (paused) setStage('searching'); }
        const heard = clip();
        // Same clip to both, racing: whichever recognizes something first wins. In Auto a daily
        // limit on songs doesn't end it: what was said can still go to the Character.
        if (wantsSongs()) tries.push(recognizeSong(heard).then((r) => { if (r.status === 'found' || (r.status === 'limit' && songsOnly())) finish(r); return r; }));
        // A meter that never read any sound is broken (some browsers give it silence), not proof
        // nobody talked: then the clip goes to speech-to-text anyway.
        if (last && wantsSpeech() && (paused || speechOnly || !meter?.heardAny())) tries.push(transcribeAudioWithFallback(heard, sttLanguage.current).catch(() => '').then(heardWords));
        if (last) break;
      }
      const results = (await Promise.all(tries)).filter((r): r is Recognition => Boolean(r));
      if (over) return;
      if (songsOnly()) { finish(results.every((r) => r.status === 'error') ? { status: 'error' } : { status: 'missed' }); return; }
      const limit = results.find((r) => r.status === 'limit');
      if (limit) finish(limit);
      else { over = true; stop(); closeRef.current(); } // nothing heard: back to where it was, ready to retry or type
    })();
    return () => { over = true; stopRef.current(); };
  }, [round, navigate, listenFor]);
  // A level reading after the listener is done must not keep re-rendering it.
  useEffect(() => { if (stage !== 'listening' && stage !== 'searching' && stage !== 'expanding' && stage !== 'tough') setLevel(0); }, [stage]);

  const close = () => { stopRef.current(); clearTimeout(openTimer.current); onClose(); };
  const busy = stage === 'listening' || stage === 'searching' || stage === 'expanding' || stage === 'tough';
  const talking = talk !== 'none' && !onlySong;
  const title = {
    listening: listenFor === 'speech' || talking ? t('listenSpeech') : listenFor === 'anything' && !onlySong ? t('listenAnything') : t('musicListening'),
    searching: t('musicSearching'),
    expanding: t('musicExpanding'),
    tough: t('musicTough'),
    found: song?.title ?? '',
    heard: `“${said}”`,
    missed: t('musicNotHeard'),
    denied: t('musicMicDenied'),
    limit: t('musicListenLimit'),
    signin: t('musicListenSignIn'),
    error: t('musicListenError'),
  }[stage];
  const hint = {
    listening: listenFor === 'speech' ? t('listenSpeechHint') : talking ? t('listenTalkHint') : listenFor === 'anything' && !onlySong ? t('listenAnythingHint') : t('musicListeningHint'),
    searching: talking ? t('listenTalkHint') : t('musicSearchingHint'),
    expanding: t('musicExpandingHint'),
    tough: t('musicToughHint'),
    found: song?.artist ?? '',
    heard: listenFor === 'speech' || talking ? t('listenAnswering') : '',
    missed: t('musicNotHeardHint'),
  }[stage as string] ?? '';

  // Talk: the Avatar opens now; whatever is being said goes with it (it keeps listening there
  // while the presenter connects).
  const chooseTalk = () => {
    onlySongRef.current = false;
    talkChosenRef.current = true;
    toAvatarRef.current();
  };
  const chooseMusic = () => {
    onlySongRef.current = true;
    talkChosenRef.current = false;
    setOnlySong(true);
    setTalk((v) => (v === 'chosen' ? 'heard' : v));
  };
  const choice = (active: boolean) => (active
    ? { backgroundColor: 'var(--accent-primary)', borderColor: 'var(--accent-primary)', color: 'var(--ui-text-on-accent)' }
    : { borderColor: 'var(--ui-border-default)', color: 'var(--ui-text-secondary)' });

  // The presenter is on screen: a small bar at the bottom says it is listening (and what was heard).
  if (compact) {
    return createPortal(
      <div
        role="status"
        aria-live="polite"
        className="fixed left-1/2 -translate-x-1/2 bottom-6 z-[100] flex flex-col items-center gap-2 px-4 py-2.5 rounded-full border shadow-lg max-w-[92vw]"
        style={{ backgroundColor: 'var(--ui-bg-elevated)', borderColor: 'var(--ui-border-default)', color: 'var(--ui-text-primary)' }}
      >
        <div className="flex items-center gap-3 min-w-0">
          <LevelBars level={busy ? level : 0.04} size={28} />
          <span className="text-sm font-medium truncate">{stage === 'heard' ? title : t('listenSpeech')}</span>
          <button type="button" onClick={close} aria-label={t('close')} className="shrink-0 w-7 h-7 rounded-full flex items-center justify-center" style={{ color: 'var(--ui-text-secondary)' }}>
            <X size={16} />
          </button>
        </div>
        {children}
      </div>,
      document.body,
    );
  }

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label={listenFor === 'song' ? t('musicListen') : t('listenAnything')}
      className="fixed inset-0 z-[100] flex flex-col items-center justify-center px-4"
      style={{ backgroundColor: 'var(--ui-bg-primary)', color: 'var(--ui-text-primary)' }}
    >
      <button
        type="button"
        onClick={close}
        aria-label={t('close')}
        className="absolute top-4 right-4 w-10 h-10 rounded-full flex items-center justify-center"
        style={{ color: 'var(--ui-text-secondary)' }}
      >
        <X size={20} />
      </button>

      <div className="relative w-40 h-40 flex items-center justify-center">
        {stage === 'found' && song?.coverUrl ? (
          <img src={song.coverUrl} alt="" className="song-found w-40 h-40 rounded-xl object-cover shadow-lg" />
        ) : (
          <>
            {busy && [0, 1, 2].map((i) => (
              <span key={i} aria-hidden className="song-ring absolute inset-0 rounded-full" style={{ animationDelay: `${i * 0.8}s` }} />
            ))}
            {busy || stage === 'found' || stage === 'heard' ? (
              // The meter: bars that follow what the mic hears.
              <span className={`relative w-28 h-28 flex items-center justify-center${stage === 'heard' ? ' song-found' : ''}`}>
                <LevelBars level={busy ? level : 0.04} />
              </span>
            ) : (
              // No result (or no mic, no tries left): a quiet sign instead of the face.
              <span
                className="relative w-28 h-28 rounded-full flex items-center justify-center border"
                style={{ backgroundColor: 'var(--ui-bg-elevated)', borderColor: 'var(--ui-border-default)', color: 'var(--ui-text-secondary)' }}
              >
                <CircleAlert size={48} />
              </span>
            )}
          </>
        )}
      </div>

      <p className="mt-8 text-xl font-semibold text-center" aria-live="polite">{title}</p>
      {hint && <p className="mt-2 text-sm text-center" style={{ color: 'var(--ui-text-secondary)' }}>{hint}</p>}

      {listenFor === 'anything' && busy && (
        // The two ways it can go. Talk lights up by itself when speech is heard.
        <div className="mt-6 flex gap-2" role="group">
          <button
            type="button"
            aria-pressed={talking}
            onClick={chooseTalk}
            className="px-4 py-2 rounded-full text-sm font-medium border flex items-center gap-2 transition-colors"
            // On Music, speech heard → Talk is offered (outlined in the accent) without switching.
            style={onlySong && talk === 'heard' ? { borderColor: 'var(--accent-primary)', color: 'var(--accent-primary)' } : choice(talking)}
          >
            <MessageCircle size={16} /> {t('listenOnlySpeech')}
          </button>
          <button
            type="button"
            aria-pressed={onlySong}
            onClick={chooseMusic}
            className="px-4 py-2 rounded-full text-sm font-medium border flex items-center gap-2 transition-colors"
            style={choice(onlySong)}
          >
            <Music size={16} /> {t('listenOnlyMusic')}
          </button>
        </div>
      )}

      {(stage === 'missed' || stage === 'error') && (
        <button
          type="button"
          onClick={() => setRound((n) => n + 1)}
          className="mt-6 px-5 py-2.5 rounded-full text-sm font-semibold"
          style={{ backgroundColor: 'var(--accent-primary)', color: 'var(--ui-text-on-accent)' }}
        >
          {t('musicTryAgain')}
        </button>
      )}
      {stage === 'signin' && (
        <button
          type="button"
          onClick={() => { close(); onNeedSignIn?.(); }}
          className="mt-6 px-5 py-2.5 rounded-full text-sm font-semibold"
          style={{ backgroundColor: 'var(--accent-primary)', color: 'var(--ui-text-on-accent)' }}
        >
          {t('signIn')}
        </button>
      )}
      {children}
    </div>,
    document.body,
  );
}
