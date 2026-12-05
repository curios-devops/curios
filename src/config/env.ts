// import process from "node:process"; // Removed for browser compatibility
import { logger } from '../utils/logger';

// Environment variable validation and configuration
const requiredEnvVars = {
  VITE_SUPABASE_URL: typeof import.meta !== 'undefined' ? import.meta.env?.VITE_SUPABASE_URL : undefined,
  VITE_SUPABASE_ANON_KEY: typeof import.meta !== 'undefined' ? import.meta.env?.VITE_SUPABASE_ANON_KEY : undefined
} as const;

// Optional environment variables with fallbacks (public client values only — never private API keys)
const optionalEnvVars = {
  VITE_ADSENSE_PUB_ID: (typeof import.meta !== 'undefined' ? import.meta.env?.VITE_ADSENSE_PUB_ID : '') || '',
  VITE_ADSENSE_SIDEBAR_SLOT: (typeof import.meta !== 'undefined' ? import.meta.env?.VITE_ADSENSE_SIDEBAR_SLOT : '') || '',
  VITE_STRIPE_PUBLISHABLE_KEY: (typeof import.meta !== 'undefined' ? import.meta.env?.VITE_STRIPE_PUBLISHABLE_KEY : '') || '',
  VITE_STRIPE_MONTHLY_PRICE_ID: (typeof import.meta !== 'undefined' ? import.meta.env?.VITE_STRIPE_MONTHLY_PRICE_ID : '') || '',
  VITE_STRIPE_YEARLY_PRICE_ID: (typeof import.meta !== 'undefined' ? import.meta.env?.VITE_STRIPE_YEARLY_PRICE_ID : '') || '',
  VITE_ANAM_AVATAR_CORA_ID: (typeof import.meta !== 'undefined' ? import.meta.env?.VITE_ANAM_AVATAR_CORA_ID : '') || '',
  VITE_ANAM_AVATAR_LIZ_ID: (typeof import.meta !== 'undefined' ? import.meta.env?.VITE_ANAM_AVATAR_LIZ_ID : '') || '',
  VITE_ANAM_AVATAR_ASTRID_ID: (typeof import.meta !== 'undefined' ? import.meta.env?.VITE_ANAM_AVATAR_ASTRID_ID : '') || '',
  VITE_ANAM_AVATAR_LEO_ID: (typeof import.meta !== 'undefined' ? import.meta.env?.VITE_ANAM_AVATAR_LEO_ID : '') || '',
  VITE_ANAM_AVATAR_FINN_ID: (typeof import.meta !== 'undefined' ? import.meta.env?.VITE_ANAM_AVATAR_FINN_ID : '') || '',
  VITE_ANAM_AVATAR_PABLO_ID: (typeof import.meta !== 'undefined' ? import.meta.env?.VITE_ANAM_AVATAR_PABLO_ID : '') || '',
  VITE_ELEVENLABS_STT_MODEL_ID: (typeof import.meta !== 'undefined' ? import.meta.env?.VITE_ELEVENLABS_STT_MODEL_ID : '') || '',
  // How many discovery cards show on the Home page (finite strip, anti-doomscroll).
  VITE_HOME_FEED_COUNT: (typeof import.meta !== 'undefined' ? import.meta.env?.VITE_HOME_FEED_COUNT : '') || '',
  // Max size (MB) of one uploaded document, per account: guest / free / paid.
  VITE_UPLOAD_MAX_MB_GUEST: (typeof import.meta !== 'undefined' ? import.meta.env?.VITE_UPLOAD_MAX_MB_GUEST : '') || '',
  VITE_UPLOAD_MAX_MB_FREE: (typeof import.meta !== 'undefined' ? import.meta.env?.VITE_UPLOAD_MAX_MB_FREE : '') || '',
  VITE_UPLOAD_MAX_MB_PRO: (typeof import.meta !== 'undefined' ? import.meta.env?.VITE_UPLOAD_MAX_MB_PRO : '') || '',
} as const;

// Validate required environment variables
Object.entries(requiredEnvVars).forEach(([key, value]) => {
  if (!value) {
    logger.error(`Missing required environment variable: ${key}`);
  }
});

export const env = {
  supabase: {
    url: requiredEnvVars.VITE_SUPABASE_URL || '',
    anonKey: requiredEnvVars.VITE_SUPABASE_ANON_KEY || '',
  },
  // All LLM, search, speech, image, and video API keys live server-side in Supabase Edge Functions.
  adsense: {
    pubId: optionalEnvVars.VITE_ADSENSE_PUB_ID,
    sidebarSlot: optionalEnvVars.VITE_ADSENSE_SIDEBAR_SLOT,
  },
  // Stripe secrets live only in Supabase function secrets — never in VITE_* (they'd ship in the bundle).
  stripe: {
    publishableKey: optionalEnvVars.VITE_STRIPE_PUBLISHABLE_KEY,
    prices: {
      month: optionalEnvVars.VITE_STRIPE_MONTHLY_PRICE_ID,
      year: optionalEnvVars.VITE_STRIPE_YEARLY_PRICE_ID,
    }
  },
  anam: {
    avatars: {
      cora: optionalEnvVars.VITE_ANAM_AVATAR_CORA_ID,
      liz: optionalEnvVars.VITE_ANAM_AVATAR_LIZ_ID,
      astrid: optionalEnvVars.VITE_ANAM_AVATAR_ASTRID_ID,
      leo: optionalEnvVars.VITE_ANAM_AVATAR_LEO_ID,
      finn: optionalEnvVars.VITE_ANAM_AVATAR_FINN_ID,
      pablo: optionalEnvVars.VITE_ANAM_AVATAR_PABLO_ID,
    }
  },
  elevenLabs: {
    sttModelId: optionalEnvVars.VITE_ELEVENLABS_STT_MODEL_ID || 'scribe_v2_realtime',
  },
  home: {
    // Finite Home discovery strip size; tune via VITE_HOME_FEED_COUNT without code changes.
    feedCount: Math.max(1, parseInt(optionalEnvVars.VITE_HOME_FEED_COUNT, 10) || 9),
  },
  // Ask your file: per-document size caps in MB (the ask-files bucket's hard limit is 20 MB).
  uploads: {
    maxMbGuest: Math.max(0.1, parseFloat(optionalEnvVars.VITE_UPLOAD_MAX_MB_GUEST) || 3),
    maxMbFree: Math.max(0.1, parseFloat(optionalEnvVars.VITE_UPLOAD_MAX_MB_FREE) || 5),
    maxMbPro: Math.min(20, Math.max(0.1, parseFloat(optionalEnvVars.VITE_UPLOAD_MAX_MB_PRO) || 20)),
  },
} as const;