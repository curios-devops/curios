// The signed-in person in a circle: their photo, else their initials on the accent, or the
// incognito ghost when that's on. Pro shows a small crown in a circle at the bottom right.
import { Crown } from 'lucide-react';
import type { User } from '@supabase/supabase-js';
import { useUserPhoto } from '../../hooks/useUserPhoto';
import { useIncognito } from '../../utils/incognito';
import GhostIcon from './GhostIcon';

export default function UserBadge({ user, size = 40, pro = false, title }: { user: User; size?: number; pro?: boolean; title?: string }) {
  const { photo, onPhotoError, initials, displayName } = useUserPhoto(user);
  const [incognito] = useIncognito();
  const crown = Math.max(14, Math.round(size * 0.42));
  return (
    <span className="relative inline-block shrink-0" style={{ width: size, height: size }} title={title ?? displayName}>
      <span
        className="w-full h-full rounded-full flex items-center justify-center font-semibold overflow-hidden"
        style={{
          backgroundColor: incognito ? 'var(--ui-bg-secondary)' : 'var(--accent-primary)',
          color: incognito ? 'var(--ui-text-primary)' : 'var(--ui-text-on-accent)',
          fontSize: Math.round(size * 0.38),
          border: incognito ? '1px solid var(--ui-border-default)' : undefined,
        }}
      >
        {incognito
          ? <GhostIcon size={Math.round(size * 0.62)} eyeColor="var(--ui-bg-secondary)" />
          : photo
            ? <img src={photo} alt={displayName} className="w-full h-full object-cover" onError={onPhotoError} />
            : initials}
      </span>
      {pro && (
        <span
          className="absolute -bottom-0.5 -right-0.5 rounded-full flex items-center justify-center"
          style={{ width: crown, height: crown, backgroundColor: 'var(--accent-primary)', color: 'var(--ui-text-on-accent)', boxShadow: '0 0 0 2px var(--ui-bg-primary)' }}
        >
          <Crown size={Math.round(crown * 0.6)} strokeWidth={2.4} />
        </span>
      )}
    </span>
  );
}
