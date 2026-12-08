import { useEffect, useRef, useState } from 'react';
import { useSession } from '../../hooks/useSession';
import { supabase } from '../../lib/supabase';
import { PROFILE_UPDATED_EVENT } from '../../utils/userName';

interface AccountSectionProps {
  username: string;
  email: string;
  onSignOut: () => void;
}

/** Profile photos: public bucket `avatars`, one folder per user (RLS: only you write yours). */
const AVATAR_BUCKET = 'avatars';
const AVATAR_MAX_MB = 5;


const linkStyle = { color: 'var(--accent-primary)' } as const;
const inputClass = 'mt-2 w-full max-w-sm rounded-lg border px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-[var(--accent-primary)]';
const inputStyle = { backgroundColor: 'var(--ui-bg-secondary)', borderColor: 'var(--ui-border-default)', color: 'var(--ui-text-primary)' } as const;

function Row({ title, children, action }: { title: string; children: React.ReactNode; action?: React.ReactNode }) {
  return (
    <div className="py-6">
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0 flex-1">
          <h3 className="font-semibold" style={{ color: 'var(--ui-text-primary)' }}>{title}</h3>
          <div className="text-sm mt-1" style={{ color: 'var(--ui-text-secondary)' }}>{children}</div>
        </div>
        {action}
      </div>
    </div>
  );
}

/** One editable line: shows the value, Edit opens a field with Save / Cancel. */
function EditableRow({ title, value, type, note, onSave }: {
  title: string;
  value: string;
  type: 'text' | 'email';
  /** Shown under the value when it can't be edited here (e.g. a Google account's email). */
  note?: string;
  onSave?: (next: string) => Promise<string | null>;
}) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(value);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  const save = async () => {
    const next = draft.trim();
    if (!onSave || !next || next === value) { setEditing(false); return; }
    setBusy(true);
    try {
      const done = await onSave(next);
      setMessage(done ? { ok: true, text: done } : null);
      setEditing(false);
    } catch (e) {
      setMessage({ ok: false, text: e instanceof Error ? e.message : 'Could not save. Try again.' });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Row
      title={title}
      action={onSave && !editing ? (
        <button type="button" className="text-sm transition-opacity hover:opacity-80" style={linkStyle}
          onClick={() => { setDraft(value); setMessage(null); setEditing(true); }}>
          Edit
        </button>
      ) : undefined}
    >
      {editing ? (
        <form onSubmit={(e) => { e.preventDefault(); void save(); }}>
          <input
            autoFocus
            type={type}
            value={draft}
            maxLength={type === 'text' ? 40 : 254}
            onChange={(e) => setDraft(e.target.value)}
            className={inputClass}
            style={inputStyle}
          />
          <div className="mt-3 flex items-center gap-4">
            <button type="submit" disabled={busy} className="text-sm font-medium disabled:opacity-50" style={linkStyle}>
              {busy ? 'Saving…' : 'Save'}
            </button>
            <button type="button" disabled={busy} className="text-sm" onClick={() => setEditing(false)}>Cancel</button>
          </div>
        </form>
      ) : (
        <>
          <span className="break-all">{value}</span>
          {note && <span className="block text-xs mt-1" style={{ color: 'var(--ui-text-muted)' }}>{note}</span>}
        </>
      )}
      {message && (
        <span className={`block text-xs mt-2 ${message.ok ? '' : 'text-red-500'}`} style={message.ok ? { color: 'var(--ui-text-muted)' } : undefined}>
          {message.text}
        </span>
      )}
    </Row>
  );
}

/**
 * Settings → Account (signed-in users, free and Pro). The name and the email are saved to Supabase
 * (auth + profiles); the photo shows for everyone, and people who signed up with email can upload
 * one (Google accounts bring theirs from Google).
 */
export default function AccountSection({ username, email, onSignOut }: AccountSectionProps) {
  const { session } = useSession();
  const user = session?.user;
  const provider = (user?.app_metadata?.provider as string | undefined) ?? 'email';
  const emailAccount = provider === 'email';
  const providerName = provider.charAt(0).toUpperCase() + provider.slice(1);

  const [photo, setPhoto] = useState<string | null>(null);
  const [photoBusy, setPhotoBusy] = useState(false);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!user) return;
    const m = (user.user_metadata ?? {}) as Record<string, unknown>;
    const fromMeta = [m.avatar_url, m.picture].find((v): v is string => typeof v === 'string' && !!v.trim()) ?? null;
    setPhoto(fromMeta);
    supabase.from('profiles').select('avatar_url').eq('id', user.id).maybeSingle()
      .then(({ data }) => { if (data?.avatar_url) setPhoto(data.avatar_url); });
  }, [user]);

  const saveName = async (name: string) => {
    if (!user) return null;
    const { error } = await supabase.auth.updateUser({ data: { display_name: name } });
    if (error) throw error;
    const { error: profileError } = await supabase.from('profiles').update({ display_name: name }).eq('id', user.id);
    if (profileError) throw profileError;
    return 'Saved.';
  };

  const saveEmail = async (next: string) => {
    const { error } = await supabase.auth.updateUser({ email: next });
    if (error) throw error;
    // Supabase changes it (and profiles.email, at the next sign-in) once the link is confirmed.
    return `We sent a confirmation link to ${next}. Your email changes once you open it.`;
  };

  const uploadPhoto = async (file: File) => {
    if (!user) return;
    setPhotoError(null);
    if (!file.type.startsWith('image/')) { setPhotoError('Choose an image (JPG, PNG, WebP).'); return; }
    if (file.size > AVATAR_MAX_MB * 1024 * 1024) { setPhotoError(`The photo must be under ${AVATAR_MAX_MB} MB.`); return; }
    setPhotoBusy(true);
    try {
      const ext = (file.name.split('.').pop() || 'jpg').toLowerCase().replace(/[^a-z0-9]/g, '') || 'jpg';
      const path = `${user.id}/avatar-${Date.now()}.${ext}`;
      const { error } = await supabase.storage.from(AVATAR_BUCKET).upload(path, file, { contentType: file.type, upsert: false });
      if (error) throw error;
      const url = supabase.storage.from(AVATAR_BUCKET).getPublicUrl(path).data.publicUrl;
      const { error: profileError } = await supabase.from('profiles').update({ avatar_url: url }).eq('id', user.id);
      if (profileError) throw profileError;
      setPhoto(url);
      window.dispatchEvent(new CustomEvent(PROFILE_UPDATED_EVENT, { detail: { avatarUrl: url } }));
    } catch (e) {
      setPhotoError(e instanceof Error ? e.message : 'Upload failed. Try again.');
    } finally {
      setPhotoBusy(false);
    }
  };

  const initial = (username || email || '?').trim()[0]?.toUpperCase() ?? '?';

  return (
    <div className="space-y-4">
      <h2 className="text-xl font-semibold" style={{ color: 'var(--ui-text-primary)' }}>Account</h2>
      <div className="rounded-xl border" style={{ backgroundColor: 'var(--ui-bg-elevated)', borderColor: 'var(--ui-border-default)' }}>
        <div className="divide-y mx-6" style={{ borderColor: 'var(--ui-border-subtle)' }}>
          {/* Photo */}
          <Row
            title="Photo"
            action={emailAccount ? (
              <>
                <button type="button" disabled={photoBusy} className="text-sm transition-opacity hover:opacity-80 disabled:opacity-50" style={linkStyle}
                  onClick={() => fileRef.current?.click()}>
                  {photoBusy ? 'Uploading…' : photo ? 'Change' : 'Upload'}
                </button>
                <input ref={fileRef} type="file" accept="image/*" className="hidden"
                  onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void uploadPhoto(f); }} />
              </>
            ) : undefined}
          >
            <div className="flex items-center gap-3 mt-1">
              <span
                className="w-12 h-12 rounded-full overflow-hidden flex items-center justify-center text-base font-semibold shrink-0"
                style={{ backgroundColor: 'var(--accent-primary)', color: 'var(--ui-text-on-accent)' }}
              >
                {photo ? <img src={photo} alt="" className="w-full h-full object-cover" onError={() => setPhoto(null)} /> : initial}
              </span>
              {!emailAccount && <span className="text-xs" style={{ color: 'var(--ui-text-muted)' }}>From your {providerName} account</span>}
            </div>
            {photoError && <span className="block text-xs mt-2 text-red-500">{photoError}</span>}
          </Row>

          <EditableRow title="Username" value={username} type="text" onSave={saveName} />

          <EditableRow
            title="Email"
            value={email}
            type="email"
            onSave={emailAccount ? saveEmail : undefined}
            note={emailAccount ? undefined : `Managed by your ${providerName} account`}
          />

          {/* Sign Out */}
          <Row
            title="Sign out"
            action={<button onClick={onSignOut} className="text-red-500 hover:text-red-400 transition-colors text-sm">Sign out</button>}
          >
            Sign out of your account
          </Row>
        </div>
      </div>
    </div>
  );
}
