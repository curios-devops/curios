// The signed-in person's photo (OAuth picture first, then the profiles row, then a new one saved in
// Settings → Account) and their initials for when there is none or it fails to load.
import { useEffect, useState } from 'react';
import type { User } from '@supabase/supabase-js';
import { supabase } from '../lib/supabase';
import { getUserDisplayName, PROFILE_UPDATED_EVENT } from '../utils/userName';

// Two-letter initials (first + last name), or the email initial as a fallback.
export function getInitials(name: string | null, email: string): string {
  if (name) {
    const parts = name.trim().split(/\s+/);
    if (parts.length >= 2) return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
    return name.slice(0, 2).toUpperCase();
  }
  return (email[0] || '?').toUpperCase();
}

// OAuth providers (Google) put the profile picture in user_metadata — prefer it
// so a signed-up-with-Google user always sees their photo, not initials.
function metadataAvatar(user: User): string | null {
  const m = (user.user_metadata ?? {}) as Record<string, unknown>;
  for (const key of ['avatar_url', 'picture']) {
    const v = m[key];
    if (typeof v === 'string' && v.trim()) return v.trim();
  }
  return null;
}

export function useUserPhoto(user: User | null | undefined) {
  const [url, setUrl] = useState<string | null>(() => (user ? metadataAvatar(user) : null));
  const [broken, setBroken] = useState(false);

  useEffect(() => {
    if (!user?.id) return;
    supabase.from('profiles').select('avatar_url').eq('id', user.id).maybeSingle()
      .then(({ data, error }) => { if (!error && data?.avatar_url) { setUrl(data.avatar_url); setBroken(false); } });
  }, [user?.id]);

  // A new photo from Settings → Account shows at once.
  useEffect(() => {
    const onUpdate = (e: Event) => {
      const next = (e as CustomEvent<{ avatarUrl?: string }>).detail?.avatarUrl;
      if (next) { setUrl(next); setBroken(false); }
    };
    window.addEventListener(PROFILE_UPDATED_EVENT, onUpdate);
    return () => window.removeEventListener(PROFILE_UPDATED_EVENT, onUpdate);
  }, []);

  const email = user?.email || '';
  return {
    photo: url && !broken ? url : null,
    onPhotoError: () => setBroken(true),
    initials: getInitials(getUserDisplayName(user), email),
    displayName: getUserDisplayName(user) ?? email.split('@')[0],
  };
}
