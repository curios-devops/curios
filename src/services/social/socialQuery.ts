// Social Search query plan — code, not a model (CLAUDE.md rule 5): which sources to ask and with
// which words. A named platform narrows the sources; otherwise videos (Oriane) + Reddit + YouTube.

export type SocialSource = 'videos' | 'reddit' | 'youtube';
export type VideoPlatform = 'tiktok' | 'instagram' | 'youtube';

export interface SocialPlan {
  terms: string;
  platforms: VideoPlatform[]; // Oriane platform filter; empty = all three
  sources: SocialSource[];
}

const PLATFORM_WORDS: Array<[RegExp, 'reddit' | VideoPlatform]> = [
  [/\breddit\b|\bsubreddit\b|\br\/\w+/i, 'reddit'],
  [/\btik ?toks?\b/i, 'tiktok'],
  [/\binstagram\b|\binsta\b|\breels?\b|\big\b/i, 'instagram'],
  [/\byoutube\b|\byt\b|\bshorts\b/i, 'youtube'],
];

// Words that ask for social content but are not what the content is about (EN + ES and a few more).
const NOISE = new Set(`
a an the of on in at to for about from with by and or is are was were be been do does did what whats which who how why
people everyone users developers devs saying say says said think thinks talking talk discuss discussing discussion discussions opinion opinions
find show me get search look looking give list see latest recent new best top viral trending trend trends
video videos clip clips post posts thread threads content creators creator reel reels short shorts social media network networks
reddit subreddit tiktok tiktoks instagram insta ig youtube yt
el la los las un una unos unas de del en sobre con por para que qué quien quién como cómo y o es son
gente dice dicen opina opinan opiniones habla hablan hablando busca buscar encuentra encuéntrame muestra muéstrame mostrar dame ver
vídeos videos vídeo publicaciones publicación hilos hilo redes sociales comentarios últimos últimas nuevos
`.split(/\s+/).filter(Boolean));

export function planSocial(query: string): SocialPlan {
  const named = PLATFORM_WORDS.filter(([re]) => re.test(query)).map(([, p]) => p);
  const words = query
    .replace(/r\/\w+/gi, ' ')
    .split(/[^\p{L}\p{N}.+#'-]+/u)
    .map((w) => w.replace(/^['.-]+|['.-]+$/g, ''))
    .filter((w) => w && !NOISE.has(w.toLowerCase()));
  // Keep at most 6 words: Oriane matches all of them, so fewer words = more videos.
  const terms = (words.length ? words : query.trim().split(/\s+/)).slice(0, 6).join(' ');

  const videoPlatforms = named.filter((p): p is VideoPlatform => p !== 'reddit');
  const sources: SocialSource[] = [];
  if (!named.length || videoPlatforms.length) sources.push('videos');
  if (!named.length || named.includes('reddit')) sources.push('reddit');
  if (!named.length || named.includes('youtube')) sources.push('youtube');
  return { terms, platforms: videoPlatforms, sources };
}
