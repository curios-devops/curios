// The one "something broke" screen, friendly and in the person's language: the router's
// errorElement (a page chunk that didn't load) and the app-wide ErrorBoundary (main.tsx) both show
// it. Most of the time the cause is a weak or lost connection, so it says so ("Houston, we lost the
// connection"), the astronaut drifts while it waits, and the page reloads by itself as soon as the
// connection comes back. Lives outside the providers, so it reads the language straight from storage.

import { useEffect } from 'react';
import { useRouteError } from 'react-router-dom';
import astronaut from '../assets/astronaut-offline.png';

// Substrings that indicate a dynamic-import / network failure (varies by browser).
const NETWORK_HINTS = [
  'importing a module script failed',
  'failed to fetch dynamically imported module',
  'error loading dynamically imported module',
  'dynamically imported module',
  'load failed',
  'networkerror',
  'failed to fetch',
];

type Copy = { lostTitle: string; lostBody: string; oopsTitle: string; oopsBody: string; refresh: string; waiting: string };

const COPY: Record<string, Copy> = {
  en: { lostTitle: 'Houston, we lost the connection', lostBody: 'Your internet seems to have drifted off. Check your connection and refresh the page — we’ll be right here.', oopsTitle: 'Houston, we have a problem', oopsBody: 'Something veered off course. Refresh the page and we’ll get back on track.', refresh: 'Refresh page', waiting: 'We’ll reload on our own as soon as you’re back online.' },
  es: { lostTitle: 'Houston, perdimos la conexión', lostBody: 'Parece que tu internet se fue de órbita. Revisa la conexión y refresca la página: aquí te esperamos.', oopsTitle: 'Houston, tenemos un problema', oopsBody: 'Algo se salió de su órbita. Refresca la página y volvemos al rumbo.', refresh: 'Refrescar página', waiting: 'Volveremos solos en cuanto regrese tu conexión.' },
  ca: { lostTitle: 'Houston, hem perdut la connexió', lostBody: 'Sembla que el teu internet ha sortit d’òrbita. Revisa la connexió i refresca la pàgina: t’esperem aquí.', oopsTitle: 'Houston, tenim un problema', oopsBody: 'Alguna cosa ha sortit d’òrbita. Refresca la pàgina i tornem al rumb.', refresh: 'Refresca la pàgina', waiting: 'Tornarem sols tan bon punt tornis a estar connectat.' },
  de: { lostTitle: 'Houston, wir haben die Verbindung verloren', lostBody: 'Dein Internet ist wohl aus der Umlaufbahn geraten. Prüfe die Verbindung und lade die Seite neu – wir warten hier.', oopsTitle: 'Houston, wir haben ein Problem', oopsBody: 'Etwas ist vom Kurs abgekommen. Lade die Seite neu, dann geht’s weiter.', refresh: 'Seite neu laden', waiting: 'Sobald du wieder online bist, laden wir von selbst neu.' },
  fr: { lostTitle: 'Houston, on a perdu la connexion', lostBody: 'Ton internet semble avoir quitté l’orbite. Vérifie ta connexion et actualise la page : on t’attend ici.', oopsTitle: 'Houston, on a un problème', oopsBody: 'Quelque chose a dévié de sa trajectoire. Actualise la page et on reprend le cap.', refresh: 'Actualiser la page', waiting: 'On rechargera tout seuls dès que tu seras de retour en ligne.' },
  it: { lostTitle: 'Houston, abbiamo perso la connessione', lostBody: 'Sembra che il tuo internet sia uscito dall’orbita. Controlla la connessione e ricarica la pagina: ti aspettiamo qui.', oopsTitle: 'Houston, abbiamo un problema', oopsBody: 'Qualcosa è uscito di rotta. Ricarica la pagina e torniamo in carreggiata.', refresh: 'Ricarica la pagina', waiting: 'Ricaricheremo da soli appena tornerai online.' },
  pt: { lostTitle: 'Houston, perdemos a conexão', lostBody: 'Parece que sua internet saiu de órbita. Verifique a conexão e atualize a página: estamos te esperando aqui.', oopsTitle: 'Houston, temos um problema', oopsBody: 'Algo saiu da rota. Atualize a página e voltamos ao curso.', refresh: 'Atualizar página', waiting: 'Vamos recarregar sozinhos assim que você voltar a ficar online.' },
  ja: { lostTitle: 'ヒューストン、接続が途切れました', lostBody: 'インターネットが軌道を外れたようです。接続を確認して、ページを再読み込みしてください。ここで待っています。', oopsTitle: 'ヒューストン、問題が発生しました', oopsBody: '何かが軌道を外れました。ページを再読み込みすれば元に戻ります。', refresh: 'ページを再読み込み', waiting: 'オンラインに戻ったら自動で再読み込みします。' },
};

function copyFor(): Copy {
  let code = '';
  try { code = localStorage.getItem('preferredLanguage') || ''; } catch { /* storage blocked */ }
  code = (code || navigator.language || 'en').slice(0, 2).toLowerCase();
  return COPY[code] ?? COPY.en;
}

export function isNetworkError(message: string): boolean {
  const m = message.toLowerCase();
  return !navigator.onLine || NETWORK_HINTS.some((hint) => m.includes(hint));
}

/** The screen itself; `message` is the error's, to tell a lost connection from anything else. */
export function ErrorScreen({ message = '' }: { message?: string }) {
  const lost = isNetworkError(message);
  const c = copyFor();

  // Back online: reload by itself.
  useEffect(() => {
    const back = () => window.location.reload();
    window.addEventListener('online', back);
    return () => window.removeEventListener('online', back);
  }, []);

  return (
    <div
      className="min-h-screen flex flex-col items-center justify-center px-6 text-center"
      style={{ backgroundColor: 'var(--ui-bg-primary)', color: 'var(--ui-text-primary)' }}
    >
      <div className="error-drift mb-6">
        <img src={astronaut} alt="" draggable={false} className="w-48 h-48 sm:w-60 sm:h-60 object-contain select-none" />
      </div>
      <h1 className="text-xl sm:text-2xl font-semibold mb-2">{lost ? c.lostTitle : c.oopsTitle}</h1>
      <p className="text-sm max-w-sm mb-6" style={{ color: 'var(--ui-text-muted)' }}>{lost ? c.lostBody : c.oopsBody}</p>
      <button
        type="button"
        onClick={() => window.location.reload()}
        className="inline-flex items-center gap-2 px-6 py-2.5 rounded-full text-sm font-medium text-[var(--ui-text-on-accent)] transition-opacity hover:opacity-90"
        style={{ backgroundColor: 'var(--accent-primary)' }}
      >
        {c.refresh}
      </button>
      {lost && (
        <p className="text-xs mt-4 flex items-center gap-2" style={{ color: 'var(--ui-text-tertiary)' }}>
          <span className="error-signal" aria-hidden><i /><i /><i /></span>
          {c.waiting}
        </p>
      )}
    </div>
  );
}

/** Router errorElement. */
export default function OfflineError() {
  const error = useRouteError() as { message?: string } | undefined;
  return <ErrorScreen message={error?.message || String(error ?? '')} />;
}
