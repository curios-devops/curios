// Which language to listen and answer in. Answers always follow the question's own language (Auto
// Detect only decides whether the interface follows it too); when it can't be told, the app's
// language; with no app language, the browser's.
export const browserLanguage = () => navigator.language.split('-')[0] || 'en';

export function answerLanguage(detected: string | null, appLanguage: string | null | undefined): string {
  return detected || appLanguage || browserLanguage();
}

/** Speech-to-text: 'auto' lets the engine tell the spoken language when Auto Detect is on. */
export const listenLanguage = (autoDetect: boolean, appLanguage: string | null | undefined): string =>
  autoDetect ? 'auto' : appLanguage || browserLanguage();

/**
 * The Avatar's answer language once the spoken one is known. Auto Detect on: the spoken language.
 * Off: the chosen (app) language — but speaking another one is asked about ('ask': "you're speaking
 * English, should the avatar answer in Spanish?"), never silently overridden either way.
 */
export function avatarLanguage(autoDetect: boolean, spoken: string | null, appLanguage: string): string | 'ask' {
  const said = spoken?.split('-')[0].toLowerCase() || null;
  if (autoDetect) return said || appLanguage;
  return !said || said === appLanguage.split('-')[0].toLowerCase() ? appLanguage : 'ask';
}
