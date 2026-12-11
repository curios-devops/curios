export type UserType = 'free' | 'premium' | 'guest';

import { useState, useEffect, lazy, Suspense } from 'react';
import { useSession } from '../hooks/useSession.ts';
import { useNavigate } from 'react-router-dom';
import UserBadge from '../components/common/UserBadge.tsx';
import { appSettings } from '../config/appSettings.ts';
import InputContainer from '../components/boxContainer/InputContainer.tsx';
import CookieConsentModal from '../components/common/CookieConsentModal.tsx';
import CookieBanner from '../components/common/CookieBanner.tsx';
import GuestSignUpBanner from '../components/GuestSignUpBanner.tsx';
import StandardUserBanner from '../components/StandardUserBanner.tsx';
import SignUpModal from '../components/auth/SignUpModal.tsx';
import SignInModal from '../components/auth/SignInModal.tsx';
import { useSubscription } from '../hooks/useSubscription.ts';
import { languages } from '../types/language.ts';
import { useTranslation } from '../hooks/useTranslation.ts';
import { useAccentColor } from '../hooks/useAccentColor.ts';
import { useTheme } from '../components/theme/ThemeContext.tsx';
import type { ModeType } from '../components/boxContainerInput/ModeSelector.tsx';
import ProCreditsBattery from '../components/ProCreditsBattery.tsx';
import HomeDiscovery from '../services/space/components/HomeDiscovery.tsx';
import EnhancedVideoCard from '../services/movie/components/EnhancedVideoCard.tsx';
import AnimatedHomeTitle from '../components/AnimatedHomeTitle.tsx';
import CuriosLogo, { SANTA_RED } from '../components/common/CuriosLogo.tsx';
import ChristmasSnow from '../components/home/ChristmasSnow.tsx';
import ChristmasStars from '../components/home/ChristmasStars.tsx';
import { christmasLanding } from '../config/season.ts';
import DayNightToggle from '../components/theme/DayNightToggle.tsx';
import HomeTiles from '../components/home/HomeTiles.tsx';
import SilkBackground from '../components/home/SilkBackground.tsx';
import DotField from '../components/home/DotField.tsx';
import ShootingStars from '../components/home/ShootingStars.tsx';
import { getUserFirstName } from '../utils/userName.ts';
import { useWelcomeScreen } from '../hooks/useWelcomeScreen.ts';

// Lazy load ProModal to avoid loading Stripe unnecessarily
/** The Christmas C: the map palette's green ink (DESIGN.md → Map, AREA_COLORS). */
const CHRISTMAS_GREEN = '#4E8C3F';

const SUBTITLE_SEEN_KEY = 'curios_intro_seen';

const ProModal = lazy(() => import('../components/subscription/ProModal.tsx'));

export default function Home() {
  const { session, isLoading: sessionLoading } = useSession();
  const navigate = useNavigate();
  const { subscription } = useSubscription(session);
  const accentColors = useAccentColor();
  const { theme, accentColor: selectedAccentColor } = useTheme();
  const isGrayAccent = selectedAccentColor === 'gray';
  const isDarkMode =
    theme === 'dark' ||
    (theme === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches);

  const getStartedBackground = isGrayAccent
    ? isDarkMode
      ? '#F3F4F6'
      : '#111827'
    : accentColors.primary;
  const getStartedText = isGrayAccent
    ? isDarkMode
      ? '#111827'
      : '#F3F4F6'
    : 'var(--ui-text-on-accent)';

  const getStartedHover = isGrayAccent
    ? isDarkMode
      ? '#E5E7EB'
      : '#1F2937'
    : accentColors.hover;
  const isWelcome = useWelcomeScreen();
  // The "visual curiosity engine" line introduces Curios to newcomers only: never for a
  // signed-in user, nor on a later visit (remembered on this device), nor back on Home.
  const [firstVisit] = useState(() => !localStorage.getItem(SUBTITLE_SEEN_KEY));
  const showSubtitle = isWelcome && firstVisit && !session;
  // Someone we know: signed in, this device signed in before, or a later visit.
  const [knownUser] = useState(() => { try { return localStorage.getItem('curios_known_user') === '1'; } catch { return false; } });
  const returning = !!session || knownUser || !firstVisit;
  // Christmas look (app-settings.md → SEASON): the landing of a first visit only; someone coming
  // back (and Home after another page) gets the usual page.
  const christmas = isWelcome && christmasLanding() && !returning;
  // System (gluestack.io): a newcomer gets the blue silk and the sweeping border; once we know them
  // the calm rapidnative.com page: only the question, no logo mark, nothing moving.
  const homeLook = selectedAccentColor === 'system' ? (returning ? 'sober' : 'silk') : undefined;
  const sober = homeLook === 'sober';
  // Space, coming back: the dot field born at the question box (DotField.tsx, after alphasignal).
  const spaceDots = selectedAccentColor === 'space' && returning;
  // The big mark's effect rotates per visit: Search's radar ping, the classic pulse, or eyes
  // that follow the pointer. ?logo=ping|pulse|eyes forces one (to preview it).
  const [logoEffect] = useState<'ping' | 'pulse' | 'eyes'>(() => {
    const forced = new URLSearchParams(window.location.search).get('logo');
    if (forced === 'ping' || forced === 'pulse' || forced === 'eyes') return forced;
    return (['ping', 'pulse', 'eyes'] as const)[Math.floor(Math.random() * 3)];
  });
  const [showSignUpModal, setShowSignUpModal] = useState(false);
  const [showSignInModal, setShowSignInModal] = useState(false);
  const [showProModal, setShowProModal] = useState(false);
  // Failed-payment notice: shown once per session when the subscription is past_due
  const [pastDueDismissed, setPastDueDismissed] = useState(
    () => sessionStorage.getItem('curios_past_due_notice') === 'dismissed'
  );
  const isPastDue = subscription?.status === 'past_due';
  const showPastDueNotice = isPastDue && !pastDueDismissed && !showProModal;
  const dismissPastDueNotice = () => {
    sessionStorage.setItem('curios_past_due_notice', 'dismissed');
    setPastDueDismissed(true);
  };
  const [bannerEnabled, setBannerEnabled] = useState(false);
  const [showCookieModal, setShowCookieModal] = useState(false);
  const [cookiesAccepted, setCookiesAccepted] = useState(() => !!localStorage.getItem('cookieConsent'));
  const [, setCurrentMode] = useState<ModeType>('search');
  // Placeholder hint rotation starts 2s after the headline finishes typing.
  const [titleDone, setTitleDone] = useState(false);
  const [rotateHint, setRotateHint] = useState(false);
  useEffect(() => {
    if (showSubtitle && titleDone) localStorage.setItem(SUBTITLE_SEEN_KEY, '1');
  }, [showSubtitle, titleDone]);
  useEffect(() => {
    if (!titleDone) return;
    const timer = setTimeout(() => setRotateHint(true), 2000);
    return () => clearTimeout(timer);
  }, [titleDone]);


  const isGuest = !session; // Guest = not logged in
  const isStandard = session && !subscription?.isActive; // Logged in but not pro
  const isPro = !!session && !!subscription?.isActive; // Logged in with active subscription

  // Handle cleanup when returning from Stripe checkout (canceled or completed)
  useEffect(() => {
    const wasCheckoutPending = sessionStorage.getItem('stripe_checkout_pending');
    
    if (wasCheckoutPending === 'true') {
      console.log('Detected return from Stripe checkout - cleaning up');
      
      // Clear the flag
      sessionStorage.removeItem('stripe_checkout_pending');
      
      // Remove any Stripe-injected scripts or iframes that might cause issues
      try {
        // Remove Stripe.js script if it was loaded
        const stripeScripts = document.querySelectorAll('script[src*="stripe"]');
        stripeScripts.forEach(script => script.remove());
        
        // Remove any Stripe iframes that might have been injected
        const stripeIframes = document.querySelectorAll('iframe[name*="stripe"], iframe[src*="stripe"]');
        stripeIframes.forEach(iframe => iframe.remove());
        
        console.log('Stripe cleanup completed');
      } catch (error) {
        console.error('Error during Stripe cleanup:', error);
      }
    }
  }, []);

  const handleAcceptAllCookies = () => {
    localStorage.setItem('cookieConsent', 'all');
    setBannerEnabled(true);
    setCookiesAccepted(true); // This will hide the banner
    setShowCookieModal(false);
  };

  const handleNecessaryCookies = () => {
    localStorage.setItem('cookieConsent', 'necessary');
    setBannerEnabled(true);
    setCookiesAccepted(true); // This will hide the banner
    setShowCookieModal(false);
  };

  const handleCloseCookieModal = () => {
    setShowCookieModal(false);
  };

  const handleShowSignUp = () => {
    setShowSignUpModal(true);
  };

  const { t } = useTranslation();
  const showCookieBanner = isGuest && !cookiesAccepted;

  return (
    <div
      className="nebula-sky min-h-screen relative isolate transition-colors duration-200"
      data-home-look={homeLook}
      data-space-look={spaceDots ? 'dots' : undefined}
      style={{
        backgroundColor: 'var(--ui-bg-primary)',
        color: 'var(--ui-text-primary)',
        paddingTop: 'clamp(112px, 17vh, 168px)',
      }}
    >
      {/* Tiles lit from behind (src/styles/home.css); decorative, under everything. Not in Space:
          its black sky has only the stars. */}
      {selectedAccentColor !== 'space' && selectedAccentColor !== 'system' && <HomeTiles />}
      {homeLook === 'silk' && <SilkBackground dark={isDarkMode} />}
      {/* Space at Christmas: stars over the whole hero, down to the question box. */}
      {christmas && selectedAccentColor === 'space' && <ChristmasStars />}
      {spaceDots && <DotField dark={isDarkMode} />}
      {selectedAccentColor === 'space' && <ShootingStars />}
      {/* Top right: Login and Get Started buttons. Theme is now chosen from the
          sidebar (icons next to the logo); accent color moved to Settings
          (signed-in only) — see Sidebar.tsx / GeneralSection.tsx. */}
      {/* On desktop, show in current position. On mobile, these are hidden and shown in the header */}
      {/* top offset clears the fixed promo banner (~36px) that overlays the top edge. */}
      <div className="absolute right-6 flex items-center gap-4 mobile:hidden" style={{ top: appSettings.banner.enabled ? 52 : 16 }}>
        <DayNightToggle />
        {/* Pro Credits battery, between Day · Night and Upgrade / sign-in. */}
        <ProCreditsBattery />
        {isPro && session ? (
          // Pro: their photo (or initials, or the incognito ghost) with a small crown; opens Settings.
          <button type="button" onClick={() => navigate('/settings')} aria-label={t('settings') || 'Settings'} className="rounded-full">
            <UserBadge user={session.user} size={40} pro title={t('premiumActive') || 'Premium Subscription Active'} />
          </button>
        ) : isStandard ? (
          <button
            className="h-10 px-6 rounded-full flex items-center justify-center font-medium transition-all"
            style={{
              backgroundColor: getStartedBackground,
              color: getStartedText,
              border: '1px solid transparent',
              fontSize: '15px',
              fontWeight: '500',
              boxShadow: '0 0 0 0 transparent',
              transitionTimingFunction: 'cubic-bezier(0.4, 0, 0.2, 1)',
            }}
            onMouseEnter={(e) => {
              e.currentTarget.style.backgroundColor = getStartedHover;
              e.currentTarget.style.boxShadow = '0 4px 12px rgba(0, 0, 0, 0.15)';
            }}
            onMouseLeave={(e) => {
              e.currentTarget.style.backgroundColor = getStartedBackground;
              e.currentTarget.style.color = getStartedText;
              e.currentTarget.style.boxShadow = '0 0 0 0 transparent';
            }}
            type="button"
            onClick={() => setShowProModal(true)}
          >
            {t('upgrade') || 'Upgrade'}
          </button>
        ) : (
          <>
            <button
              className="h-10 px-6 rounded-full flex items-center justify-center font-medium transition-all"
              style={{
                backgroundColor: 'transparent',
                color: 'var(--ui-text-primary)',
                border: '1.5px solid var(--ui-border-default)',
                fontSize: '15px',
                fontWeight: '500',
                transitionTimingFunction: 'cubic-bezier(0.4, 0, 0.2, 1)',
              }}
              onMouseEnter={(e) => {
                e.currentTarget.style.backgroundColor = 'var(--ui-bg-secondary)';
                e.currentTarget.style.borderColor = accentColors.primary;
              }}
              onMouseLeave={(e) => {
                e.currentTarget.style.backgroundColor = 'transparent';
                e.currentTarget.style.borderColor = 'var(--ui-border-default)';
              }}
              type="button"
              onClick={() => setShowSignInModal(true)}
            >
              {t('logIn') || 'Log in'}
            </button>
            {/* Guests: a Sign up button (in every theme). */}
            <button
              className="h-10 px-6 rounded-full flex items-center justify-center font-medium transition-all"
              style={{
                backgroundColor: getStartedBackground,
                color: getStartedText,
                border: '1px solid transparent',
                fontSize: '15px',
                fontWeight: '500',
                boxShadow: '0 0 0 0 transparent',
                transitionTimingFunction: 'cubic-bezier(0.4, 0, 0.2, 1)',
              }}
              onMouseEnter={(e) => {
                e.currentTarget.style.backgroundColor = getStartedHover;
                e.currentTarget.style.boxShadow = '0 4px 12px rgba(0, 0, 0, 0.15)';
              }}
              onMouseLeave={(e) => {
                e.currentTarget.style.backgroundColor = getStartedBackground;
                e.currentTarget.style.color = getStartedText;
                e.currentTarget.style.boxShadow = '0 0 0 0 transparent';
              }}
              type="button"
              onClick={handleShowSignUp}
            >
              {appSettings.getStarted.mode === 'icon' ? t('signUp') : appSettings.getStarted.text}
            </button>
          </>
        )}
      </div>

      {/* The latest freshly finished enhanced video surfaces here, ABOVE the title + input
          box. Clicking it reopens the saved movie page; once viewed it drops into the
          Discover feed below. */}
      <EnhancedVideoCard />

      <div className="max-w-[720px] mx-auto px-6 sm:px-8">
        <div className="relative flex flex-col items-center justify-center">
          {/* Big logo mark above the title, only on the welcome screen (first time on Home this
              visit) — absolute so the title/input keep their position. */}
          {/* Space gets a starry sky with a Christmas star; every other theme, the snow. */}
          {christmas && !sober && selectedAccentColor !== 'space' && <ChristmasSnow />}
          {isWelcome && !sober && (
            <div className="absolute bottom-full left-1/2 -translate-x-1/2 mb-6" data-logo-mark data-christmas={christmas ? "" : undefined}>
              <div className="home-enter">
              <CuriosLogo
                size={56}
                // Christmas: a green C (the map palette's green ink) with the red centre and a hat.
                frameColor={christmas ? CHRISTMAS_GREEN : appSettings.logoMark.iconColor}
                colorOverride={christmas ? SANTA_RED : appSettings.logoMark.dotColor === 'accent' ? undefined : appSettings.logoMark.dotColor}
                hat={christmas}
                pulse={appSettings.logoMark.dotPulse}
                ping={appSettings.logoMark.dotPulse && logoEffect === 'ping'}
                eyes={logoEffect === 'eyes'}
              />
              </div>
            </div>
          )}
          <AnimatedHomeTitle
            name={getUserFirstName(session?.user)}
            christmas={christmas && !sober}
            sober={sober}
            onDone={() => setTitleDone(true)}
            // 2026 redesign: Pamba's section-headline type ("How Pamba works, end
            // to end": Bricolage Grotesque 36px/700, −0.9px). To revert, swap
            // "font-bricolage" for "font-space-grotesk" (previous) or
            // "font-legacy-home-title" (original).
            className="home-title text-center font-bricolage"
            // Size and weight are tokens a theme can override (Terra: xerj's display caps).
            style={{
              color: 'var(--ui-text-primary)',
              fontWeight: 'var(--home-title-weight, 700)' as unknown as number,
              letterSpacing: 'var(--home-title-tracking, -0.025em)',
              lineHeight: 'var(--home-title-leading, 1.02)',
              fontSize: 'var(--home-title-size, clamp(34px, 7.2vw, 60px))',
            }}
          />
          {/* Newcomers only (see showSubtitle). Its words rise in one by one once the headline is
              typed; the line keeps its space while hidden so nothing jumps. */}
          {showSubtitle && (
            <p className="home-subtitle mt-4 sm:mt-5 max-w-[34rem] text-center text-base sm:text-lg" data-on={titleDone && !sessionLoading ? '' : undefined}>
              {t('homeSubtitle').split(' ').map((w, i) => (
                <span key={i} className="home-word" style={{ animationDelay: `${i * 70}ms` }}>{w} </span>
              ))}
            </p>
          )}
        </div>
        {/* relative z-30: the box's mode menu can open downward over the Discover cards (this
            wrapper's animation transform would otherwise trap it below them). */}
        <div className="home-composer-enter relative z-30 mt-8 sm:mt-10">
          <div className="home-composer-frame">
            <InputContainer onModeChange={setCurrentMode} rotateHint={rotateHint} />
          </div>
        </div>
      </div>

      {/* Finite "Discover" strip under the search box (Curiosity Launcher pattern). */}
      <HomeDiscovery />

      {/* Cookie banner: bottom-right */}
      <CookieBanner onClick={() => setShowCookieModal(true)} hidden={!showCookieBanner} />

      {/* Guest Sign Up Banner - only show for guest users and after cookie consent */}
      {isGuest && <GuestSignUpBanner isEnabled={bannerEnabled} />}

      {/* Standard User Banner - only show for logged-in free tier users */}
      {isStandard && <StandardUserBanner />}

      {/* Cookie Consent Modal - only show when banner pressed and not accepted */}
      {showCookieModal && isGuest && !cookiesAccepted && (
        <CookieConsentModal
          onAcceptAll={handleAcceptAllCookies}
          onNecessaryOnly={handleNecessaryCookies}
          onClose={handleCloseCookieModal}
          onShowSignUp={handleShowSignUp}
          positionRight={true}
        />
      )}

      {/* Sign Up Modal triggered by cookie consent */}
      {showSignUpModal && (
        <SignUpModal
          isOpen={showSignUpModal}
          onClose={() => setShowSignUpModal(false)}
          currentLanguage={languages[0]} // English
        />
      )}

      {/* Sign In Modal triggered by login button */}
      {showSignInModal && (
        <SignInModal
          isOpen={showSignInModal}
          onClose={() => setShowSignInModal(false)}
          currentLanguage={languages[0]} // English
        />
      )}

      {/* Pro upgrade modal triggered by top-bar Upgrade button (lazy loaded) */}
      {showProModal && (
        <Suspense fallback={null}>
          <ProModal isOpen={showProModal} onClose={() => setShowProModal(false)} />
        </Suspense>
      )}

      {/* Failed-payment notice: card declined, account temporarily on the free plan */}
      {showPastDueNotice && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50">
          <div
            className="w-full max-w-md p-6 rounded-2xl border"
            style={{ backgroundColor: 'var(--ui-bg-elevated)', borderColor: 'var(--ui-border-default)' }}
          >
            <h3 className="text-lg font-medium" style={{ color: 'var(--ui-text-primary)' }}>
              We couldn’t process your payment
            </h3>
            <p className="text-sm mt-2" style={{ color: 'var(--ui-text-secondary)' }}>
              Your card didn’t go through, so your account is temporarily on the free plan
              (3 Pro credits per day). Reactivate your Premium subscription to get your
              full benefits back.
            </p>
            <div className="flex justify-end gap-3 mt-6">
              <button
                type="button"
                onClick={dismissPastDueNotice}
                className="text-sm px-4 py-2 rounded-lg transition-colors"
                style={{ color: 'var(--ui-text-secondary)' }}
              >
                Not now
              </button>
              <button
                type="button"
                onClick={() => { dismissPastDueNotice(); setShowProModal(true); }}
                className="text-sm px-4 py-2 rounded-lg text-[var(--ui-text-on-accent)] transition-colors"
                style={{ backgroundColor: accentColors.primary }}
              >
                Reactivate now
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}