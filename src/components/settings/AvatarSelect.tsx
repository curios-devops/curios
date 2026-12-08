import { useEffect, useRef, useState } from 'react';
import { useSession } from '../../hooks/useSession';
import { useTranslation } from '../../hooks/useTranslation';
import { loadPrefs, savePrefs } from '../../services/character/characterPrefs';
import { HALF_BODY } from '../../services/character/halfBodyCatalog';
import { CHARACTERS } from '../../services/character/characterCatalog';

/** Settings → Avatar changed (the narrator "Same as avatar" follows it). */
export const AVATAR_CHANGED_EVENT = 'curios:avatar-changed';

interface Option { body: 'half' | 'full'; id: string; name: string; note: string; imageUrl: string }

// Mia and the half-body cast (Anam, then Nuance — English only), then full body (Vivix).
const OPTIONS: Option[] = [
  ...HALF_BODY.map((p) => ({ body: 'half' as const, id: p.id, name: p.name, note: p.englishOnly ? 'English' : p.tagline, imageUrl: p.imageUrl })),
  ...CHARACTERS.map((c) => ({ body: 'full' as const, id: c.id, name: c.name, note: 'Full body', imageUrl: c.imageUrl })),
];

// Who talks with you (Character prefs: body + presenter, in this browser and the account).
// Same dropdown pattern as NarratorVoiceSelect, with each avatar's face.
export default function AvatarSelect({ openUp = false }: { openUp?: boolean }) {
  const { session } = useSession();
  const { t } = useTranslation();
  const [prefs, setPrefs] = useState(() => loadPrefs(session?.user));
  const [isOpen, setIsOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => { setPrefs(loadPrefs(session?.user)); }, [session?.user]);
  useEffect(() => {
    const close = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) setIsOpen(false); };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, []);

  const currentId = prefs.body === 'full' ? prefs.fullId ?? CHARACTERS[0].id : prefs.halfId ?? HALF_BODY[0].id;
  const current = OPTIONS.find((o) => o.body === prefs.body && o.id === currentId) ?? OPTIONS[0];

  const choose = (o: Option) => {
    const next = { ...prefs, body: o.body, ...(o.body === 'full' ? { fullId: o.id } : { halfId: o.id }) };
    setPrefs(next);
    savePrefs(next, session?.user);
    window.dispatchEvent(new Event(AVATAR_CHANGED_EVENT));
    setIsOpen(false);
  };

  const face = (o: Option) => <img src={o.imageUrl} alt="" className="w-6 h-6 rounded-full object-cover shrink-0" loading="lazy" />;

  return (
    <div className="relative" ref={ref}>
      <button
        type="button"
        onClick={() => setIsOpen(!isOpen)}
        aria-label={t('settingsAvatar' as never)}
        className="h-[40px] px-3 gap-2 flex items-center justify-between transition-colors rounded-md border text-sm"
        style={{ backgroundColor: 'var(--ui-bg-secondary)', borderColor: 'var(--ui-border-default)', color: 'var(--ui-text-primary)' }}
      >
        {face(current)}
        {current.name}
        <svg className="w-[10px] h-[10px] text-gray-500 dark:text-gray-400" width="10" height="6" viewBox="0 0 10 6" fill="none">
          <path d="M1 1L5 5L9 1" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </button>
      {isOpen && (
        <div
          className={`absolute right-0 ${openUp ? 'bottom-full mb-2' : 'mt-2'} p-2 border shadow-lg z-50 w-max min-w-[240px] max-h-72 overflow-y-auto flex flex-col rounded-lg`}
          style={{ backgroundColor: 'var(--ui-bg-elevated)', borderColor: 'var(--ui-border-default)' }}
          role="listbox"
        >
          {OPTIONS.map((o) => {
            const active = o.body === current.body && o.id === current.id;
            return (
              <button
                key={`${o.body}-${o.id}`}
                type="button"
                role="option"
                aria-selected={active}
                onClick={() => choose(o)}
                className="px-2 py-1.5 rounded-md transition-colors w-full flex items-center gap-2 text-sm text-left"
                style={{ color: active ? 'var(--accent-primary)' : 'var(--ui-text-primary)' }}
                onMouseEnter={(e) => { e.currentTarget.style.backgroundColor = 'var(--ui-bg-secondary)'; }}
                onMouseLeave={(e) => { e.currentTarget.style.backgroundColor = 'transparent'; }}
              >
                {face(o)}
                <span className="flex-1">{o.name}</span>
                <span className="text-xs text-gray-500 dark:text-gray-400">{o.note}</span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
