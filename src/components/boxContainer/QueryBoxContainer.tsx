import { useState, useRef, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';

import type { ModeType } from '../boxContainerInput/ModeSelector.tsx';
import SearchTextArea from '../boxContainerInput/SearchTextArea.tsx';
import ReverseImageSearch, { type ReverseImageSearchHandle, type ReverseImageAttachment } from './ReverseImageSearch.tsx';
import ButtonBar from './ButtonBar.tsx';
import SignInModal from '../auth/SignInModal.tsx';
import { useSession } from '../../hooks/useSession.ts';
import { useTranslation } from '../../hooks/useTranslation.ts';
import { uploadAskFile, encodeAskFiles, type AskFileRef } from '../../utils/askFiles.ts';
import { useSubscription } from '../../hooks/useSubscription.ts';
import { logger } from '../../utils/logger.ts';
import { useVoiceRecording } from '../../hooks/useVoiceRecording.ts';
import { transcribeAudioWithFallback } from '../../services/stt/transcriptionService.ts';
import { listenLanguage } from '../../services/stt/language.ts';
import { classifyIntent, detectLanguage } from '../../services/auto/intentRouter.ts';
import { useLanguage } from '../../contexts/LanguageContext.tsx';
import { resolveBuyIntent } from '../../services/search/buyIntent.ts';
import { isMovieQuery } from '../../services/auto/movieDetection.ts';
import { socialLevel } from '../../services/social/socialRoute.ts';

const BUY_PROBABILITY_THRESHOLD = 0.5;
const MOVIE_PROBABILITY_THRESHOLD = 0.5;
const MUSIC_PROBABILITY_THRESHOLD = 0.5;
const GAME_PROBABILITY_THRESHOLD = 0.5;
const MAPS_PROBABILITY_THRESHOLD = 0.5;
import { warmMovieGpu } from '../../services/movie/warmupService.ts';
import { unlockFilmNarrator } from '../../services/movie/audio/paragraphNarrator.ts';

interface QueryBoxContainerProps {
  onModeChange?: (mode: ModeType) => void;
  rotateHint?: boolean;
}

export default function QueryBoxContainer({ onModeChange, rotateHint }: QueryBoxContainerProps) {
  const navigate = useNavigate();
  const { t } = useTranslation();
  const [query, setQuery] = useState(() => {
    // Restore any draft so a mobile reload (iOS discards backgrounded tabs and
    // reloads on return) doesn't wipe what the user was typing.
    try { return sessionStorage.getItem('home_search_draft') ?? ''; } catch { return ''; }
  });
  const [selectedMode, setSelectedMode] = useState<ModeType>('auto');
  const [isRouting, setIsRouting] = useState(false);
  const [showSignInModal, setShowSignInModal] = useState(false);
  const [signInContext, setSignInContext] = useState<'default' | 'reverse-image' | 'document'>('default');
  const [showAttachMenu, setShowAttachMenu] = useState(false);
  const [imageAttachments, setImageAttachments] = useState<ReverseImageAttachment[]>([]);
  const attachMenuRef = useRef<HTMLDivElement>(null);
  const reverseImageRef = useRef<ReverseImageSearchHandle>(null);
  const { session } = useSession();
  const { subscription } = useSubscription(session);
  const { autoDetect, followQuestion, currentLanguage } = useLanguage();
  const { isRecording, startRecording, stopRecording } = useVoiceRecording();
  const [isTranscribing, setIsTranscribing] = useState(false);

  // Notify parent when mode changes
  useEffect(() => {
    onModeChange?.(selectedMode);
  }, [selectedMode, onModeChange]);

  // Persist the draft query so it survives a reload/tab-discard on mobile.
  useEffect(() => {
    try { sessionStorage.setItem('home_search_draft', query); } catch { /* ignore */ }
  }, [query]);

  // Close attach menu on any tap/click outside (pointerdown: iOS sends no mousedown on plain areas)
  useEffect(() => {
    const handleClickOutside = (event: PointerEvent) => {
      if (attachMenuRef.current && !attachMenuRef.current.contains(event.target as Node)) {
        setShowAttachMenu(false);
      }
    };

    if (showAttachMenu) {
      document.addEventListener('pointerdown', handleClickOutside);
      return () => document.removeEventListener('pointerdown', handleClickOutside);
    }
  }, [showAttachMenu]);

  // Mode mapping for navigation
  const getModeRoute = (mode: ModeType): string => {
    switch (mode) {
      case 'auto':
        return '/fast-search';
      case 'search':
        return '/fast-search';
      case 'fastsearch':
        return '/fast-search';
      case 'stories':
        return '/stories-results';
      case 'movie':
      case 'movies':
        return '/movie-results';
      case 'clips':
        return '/movie-results?type=clip';
      case 'immersion':
        return '/movie-results?type=immersion';
      case 'games':
        return '/games-results';
      case 'music':
        return '/music-results';
      case 'maps':
        return '/maps-results';
      case 'social':
        return '/social-results';
      case 'character':
        return '/character';
      case 'avatar':
        return '/character?body=half'; // Avatar merged into Character (half body)
      default:
        return '/fast-search';
    }
  };

  const handleModeSelect = (mode: ModeType) => {
    setSelectedMode(mode);
    // Wake the self-hosted video GPU early — weights load while the user types the question.
    if (mode === 'movie') warmMovieGpu();
  };

  const handleModeClear = () => {
    setSelectedMode('auto');
  };

  const handleSearch = async () => {
    const trimmedQuery = query.trim();
    const hasImages = imageAttachments.length > 0;

    // Validate: need either text or images
    if (!trimmedQuery && !hasImages) return;

    // The film's narrator can only be unlocked in this tap. Video only: it would stop the viewer's music.
    if (selectedMode === 'movie') unlockFilmNarrator();

    // Regular search is free and open for all users — no quota gating.

    // The question's language (answers use it; with Auto Detect on, the interface too). Auto
    // mode's routing call answers it; any other route asks Decisions now, in parallel.
    const routedByDecisions = selectedMode === 'auto' && !hasImages && !isMovieQuery(trimmedQuery);
    const languageCheck = trimmedQuery && !routedByDecisions ? detectLanguage(trimmedQuery) : null;
    let questionLanguage: string | null = null;

    // Ask your file: photos and documents go to the private ask-files bucket; Search reads
    // them (through fetch-openai) as the sources of the answer.
    let fileRefs: AskFileRef[] = [];
    if (hasImages) {
      try {
        logger.info('Uploading files to ask about', { count: imageAttachments.length });
        fileRefs = await Promise.all(imageAttachments.map((att) => uploadAskFile(att.file)));
      } catch (error) {
        logger.error('File upload failed', { error });
        // TODO: Show error notification to user
        console.error('Failed to upload files:', error);
        return; // Don't proceed if the upload fails
      }
    }

    // Auto mode: detect intent and resolve to a concrete mode before routing.
    // Explicit modes (selectedMode !== 'auto') are honored as-is — no classification.
    let resolvedMode = selectedMode;
    let buyIntentDetected = false;
    let socialTab = false;
    // Movie 🍿: a film query in Auto or Video goes straight to Video with movie behavior —
    // local detection, so Auto also skips the router call. Other modes are left as chosen.
    let isMovie = (selectedMode === 'movies' && !hasImages) ||
      ((selectedMode === 'auto' || selectedMode === 'movie') && !hasImages && isMovieQuery(trimmedQuery));
    if (isMovie) {
      resolvedMode = 'movie';
      warmMovieGpu();
    } else if (hasImages) {
      // Attached files are the sources: Search answers from them, in any mode.
      resolvedMode = 'fastsearch';
    } else if (selectedMode === 'auto') {
      setIsRouting(true);
      // One Decisions API call answers both the mode and buy intent. Only when it fell back
      // (buyProbability null) do we run the local heuristic resolver. For now the sponsor
      // carousel only lives in Search, so a confirmed buy intent always wins the route.
      const intent = await classifyIntent(trimmedQuery);
      questionLanguage = intent.language;
      buyIntentDetected = intent.buyProbability !== null
        ? intent.buyProbability >= BUY_PROBABILITY_THRESHOLD
        : (await resolveBuyIntent(trimmedQuery)).isBuyIntent;
      // Social 💬 (what people post on TikTok, Instagram, YouTube, Reddit) — asking for posts
      // beats the topic, so it comes right after buying. Weaker → Search with the Social tab.
      const social = buyIntentDetected ? null : socialLevel(intent.socialProbability);
      const isSocial = social === 'page';
      socialTab = social === 'tab';
      // Movie 🍿 the local list missed (any title, actor, director, showtimes…).
      // Buying (e.g. merch, tickets deals) keeps priority for the sponsor carousel.
      isMovie = !buyIntentDetected && !isSocial && (intent.movieProbability ?? 0) >= MOVIE_PROBABILITY_THRESHOLD;
      // Music 🎵 (a song, singer, band or album) — same call, after buying and films.
      const isMusic = !buyIntentDetected && !isSocial && !isMovie && (intent.musicProbability ?? 0) >= MUSIC_PROBABILITY_THRESHOLD;
      // Games 🎮 (a video game or franchise) — same call, after music.
      const isGame = !buyIntentDetected && !isSocial && !isMovie && !isMusic && (intent.gameProbability ?? 0) >= GAME_PROBABILITY_THRESHOLD;
      // Maps 🗺️ (places, nearby, open later, where to stay, trips) — same call, after games.
      const isMaps = !buyIntentDetected && !isSocial && !isMovie && !isMusic && !isGame && (intent.mapsProbability ?? 0) >= MAPS_PROBABILITY_THRESHOLD;
      resolvedMode = buyIntentDetected ? 'fastsearch'
        : isSocial ? 'social'
        : isMovie ? 'movie'
        : isMusic ? 'music'
        : isGame ? 'games'
        : isMaps ? 'maps'
        : intent.mode === 'search' ? 'fastsearch'
        : intent.mode;
      setIsRouting(false);
      // Auto picked Movie → wake the video GPU now, before navigation.
      if (resolvedMode === 'movie') warmMovieGpu();
    }

    // The interface switches to the question's language before the results page opens.
    if (languageCheck) questionLanguage = await languageCheck;
    followQuestion(questionLanguage);

    const route = getModeRoute(resolvedMode);

    // Pass image URLs as URL parameters (comma-separated)
    const filesParam = fileRefs.length > 0 ? `&files=${encodeAskFiles(fileRefs)}` : '';
    // Already-confirmed buy intent → tell the Search page so it doesn't re-detect
    // (explicit "Search" mode selections still self-detect on the results page).
    const buyParam = buyIntentDetected ? '&buy=1' : '';
    const movieParam = isMovie ? '&movie=1' : '';
    // Some social intent, not enough for the Social page: Search also asks the social sources.
    const socialParam = socialTab && resolvedMode === 'fastsearch' ? '&social=1' : '';

    // Launched — drop the saved draft so we don't restore a stale query later.
    try { sessionStorage.removeItem('home_search_draft'); } catch { /* ignore */ }

    // No question with a file: the file's name stands in (Search summarizes or describes it).
    const askedQuery = trimmedQuery || fileRefs.map((f) => f.name).join(', ');
    navigate(`${route}${route.includes('?') ? '&' : '?'}q=${encodeURIComponent(askedQuery)}${filesParam}${buyParam}${movieParam}${socialParam}`);
  };

  // Enter no longer launches the search — it inserts a newline (use the arrow
  // button to submit). Shift+Enter also just adds a line.

  // Mic button: Record and transcribe into search box (does NOT navigate)
  const handleVoiceClick = async () => {
    // If already recording, stop and transcribe
    if (isRecording) {
      try {
        setIsTranscribing(true);
        const audioBlob = await stopRecording();

        if (!audioBlob) {
          logger.error('No audio blob received from recording');
          return;
        }

        logger.info('Transcribing audio...', { size: audioBlob.size });

        // Transcribe using ElevenLabs realtime first, then fallback to Whisper — in the spoken
        // language with Auto Detect on (it was always English), else the app's.
        const transcribedText = await transcribeAudioWithFallback(audioBlob, listenLanguage(autoDetect, currentLanguage?.code));

        logger.info('Transcription complete', { text: transcribedText });

        // Set the query in the search box (user can then choose Avatar or Regular search)
        setQuery(transcribedText);

      } catch (error) {
        logger.error('Voice transcription failed', { error });
        console.error('Voice transcription error:', error);
        // TODO: Show error notification to user
      } finally {
        setIsTranscribing(false);
      }
    } else {
      // Start recording
      await startRecording();
    }
  };

  return (
    <div className="w-full max-w-3xl mx-auto">
      {/* The floating composer (src/styles/home.css): glass surface, hairline ring, bottom glow;
          hover and focus are pure CSS. */}
      <div className="relative">
        <div
          data-search-box
          className={`home-composer flex flex-col ${imageAttachments.length > 0 ? '' : 'pt-3 sm:pt-4'}`}
        >
        {/* Reverse image attachments */}
        <ReverseImageSearch
          ref={reverseImageRef}
          onChange={setImageAttachments}
          session={session}
          isPro={!!subscription?.isPro}
          onSignInRequired={() => {
            setSignInContext('reverse-image');
            setShowSignInModal(true);
          }}
        />

        {/* Text input area */}
        <div className="relative px-4 sm:px-5 pb-2 min-h-[64px] sm:min-h-[88px]">
          <SearchTextArea
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            className="px-0"
            mode={selectedMode}
            rotateHint={rotateHint}
          />
        </div>

        {/* Button bar with mode selector and action buttons */}
        <ButtonBar
          selectedMode={selectedMode}
          onModeSelect={handleModeSelect}
          onModeClear={handleModeClear}
          showAttachMenu={showAttachMenu}
          setShowAttachMenu={setShowAttachMenu}
          reverseImageRef={reverseImageRef}
          onSearchClick={handleSearch}
          isRouting={isRouting}
          isSearchDisabled={!query.trim() && imageAttachments.length === 0}
          isSearchActive={query.trim().length > 0 || imageAttachments.length > 0}
          attachMenuRef={attachMenuRef}
          onVoiceClick={handleVoiceClick}
          isRecording={isRecording}
          isTranscribing={isTranscribing}
          onSignInRequired={() => { setSignInContext('default'); setShowSignInModal(true); }}
        />
      </div>
      </div>

      {/* Modals */}
      <SignInModal
        isOpen={showSignInModal}
        onClose={() => {
          setShowSignInModal(false);
          setSignInContext('default');
        }}
        currentLanguage={{ code: 'en', name: 'English', flag: '🇺🇸' }}
        title={
          signInContext === 'reverse-image' ? t('signInUploadPhotos') :
          signInContext === 'document' ? t('signInUploadFiles') :
          undefined
        }
        subtitle={
          signInContext === 'reverse-image' ? t('analyzePhotosFree') :
          signInContext === 'document' ? t('analyzeFilesFree') :
          undefined
        }
      />
    </div>
  );
}
