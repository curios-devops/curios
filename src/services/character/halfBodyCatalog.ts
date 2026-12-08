// Half-body cast. Two engines:
//   • Anam: renders a talking upper body and speaks exactly the text we stream to it (our answer,
//     any language) — no director, no actions. Each avatar gets an ElevenLabs-backed Anam voice of
//     the matching gender.
//   • Nuance Live: a persona with its own brain and voice that hears the user directly. English
//     only, so a question in another language goes to Mia instead (see pickEngine).
// Mia is ours: Anam persona "Mia" (custom avatar from Cora, model cara-3, voice Lauren).

const IMG = 'https://newgxnc1uqs0jnqm.public.blob.vercel-storage.com/avatars/stock';
const ANAM_IMG = (id: string) => `https://lab.anam.ai/api/avatars/${id}/image/landscape`;

export interface HalfBodyPreset {
  id: string;
  name: string;
  tagline: string;
  imageUrl: string;
  engine: 'anam' | 'nuance';
  /** Anam: avatar + voice (+ the model our own avatars run on). */
  anamAvatarId?: string;
  anamVoiceId?: string;
  avatarModel?: string;
  /** Nuance Live persona id. */
  nuancePersona?: 'sam' | 'sonia' | 'mira';
  /** Speaks English only (Nuance). */
  englishOnly?: boolean;
  gender: 'female' | 'male';
  tags: string[];
}

// Anam voices (ElevenLabs-backed) by gender.
const VOICE = {
  lauren: 'f43c69a7-451f-554c-93a8-a3e8080efcb9', // F, US — warm, empathetic (Mia)
  jessica: '58430801-bfd6-5474-86bc-4e9e2139425e', // F, US — playful, bright, warm
  miaMoore: 'c4b38290-af46-5065-9f9c-db481ee04c5e', // F, GB — studio presenter
  lucy: 'de23e340-1416-4dd8-977d-065a7ca11697', // F, GB — fresh & casual
  blondie: 'a73ada90-a9c9-5e10-92a0-0c637ae744e7', // F, GB — relaxed
  archer: '3cdb3dc6-1946-5042-adf3-993ba638d582', // M, GB
  dani: '2d96e0ff-6667-4d7d-a908-f5e4d6ee0bcd', // M, ES — confident, natural
  martin: '12ecaa5e-cf87-5aad-b25b-8588b8490bc7', // M — round and polished
  marcel: '793e8179-19b1-41a5-87a8-69b258c87138', // M — warm, conversational
};

const anam = (p: Omit<HalfBodyPreset, 'engine'>): HalfBodyPreset => ({ ...p, engine: 'anam' });
const nuance = (id: 'sam' | 'sonia' | 'mira', name: string, tagline: string): HalfBodyPreset => ({
  id: `nuance-${id}`, name, tagline, imageUrl: `/avatars/nuance-${id}.jpg`, engine: 'nuance', nuancePersona: id,
  englishOnly: true, gender: 'female', tags: ['english', 'nuance', 'woman'],
});

export const MIA_ID = 'mia';

export const HALF_BODY: HalfBodyPreset[] = [
  anam({ id: MIA_ID, name: 'Mia', tagline: 'Your Curios guide', imageUrl: ANAM_IMG('d869f401-6471-49df-bec1-4d475b36567f'), anamAvatarId: 'd869f401-6471-49df-bec1-4d475b36567f', anamVoiceId: VOICE.lauren, avatarModel: 'cara-3', gender: 'female', tags: ['curios', 'guide', 'host', 'woman'] }),
  anam({ id: 'liv', name: 'Liv', tagline: 'Friendly guide', imageUrl: `${IMG}/liv_home.webp`, anamAvatarId: '071b0286-4cce-4808-bee2-e642f1062de3', anamVoiceId: VOICE.jessica, gender: 'female', tags: ['friendly', 'home', 'woman'] }),
  anam({ id: 'gabriel', name: 'Gabriel', tagline: 'Business advisor', imageUrl: `${IMG}/gabriel_table.webp`, anamAvatarId: '6cc28442-cccd-42a8-b6e4-24b7210a09c5', anamVoiceId: VOICE.archer, gender: 'male', tags: ['business', 'finance', 'man'] }),
  anam({ id: 'finn', name: 'Finn', tagline: 'Tech explainer', imageUrl: `${IMG}/finn_lean.webp`, anamAvatarId: '8a339c9f-0666-46bd-ab27-e90acd0409dc', anamVoiceId: VOICE.dani, gender: 'male', tags: ['tech', 'science', 'man'] }),
  anam({ id: 'sophie', name: 'Sophie', tagline: 'Lifestyle & culture', imageUrl: `${IMG}/sophie_sofa.webp`, anamAvatarId: '6dbc1e47-7768-403e-878a-94d7fcc3677b', anamVoiceId: VOICE.lucy, gender: 'female', tags: ['lifestyle', 'culture', 'woman'] }),
  anam({ id: 'richard', name: 'Richard', tagline: 'History & ideas', imageUrl: `${IMG}/richard_table.webp`, anamAvatarId: '19d18eb0-5346-4d50-a77f-26b3723ed79d', anamVoiceId: VOICE.martin, gender: 'male', tags: ['history', 'philosophy', 'man'] }),
  anam({ id: 'astrid', name: 'Astrid', tagline: 'Health & science', imageUrl: `${IMG}/astrid_desk.webp`, anamAvatarId: 'bdaaedfa-00f2-417a-8239-8bb89adec682', anamVoiceId: VOICE.blondie, gender: 'female', tags: ['health', 'science', 'woman'] }),
  anam({ id: 'leo-desk', name: 'Leo', tagline: 'Everyday answers', imageUrl: `${IMG}/leo_desk.1.webp`, anamAvatarId: 'aa5d6abd-416f-4dd4-a123-b5b29bf1644a', anamVoiceId: VOICE.marcel, gender: 'male', tags: ['general', 'man'] }),
  anam({ id: 'mia-studio', name: 'Mia Studio', tagline: 'Studio host', imageUrl: `${IMG}/mia_studio.webp`, anamAvatarId: 'edf6fdcb-acab-44b8-b974-ded72665ee26', anamVoiceId: VOICE.miaMoore, gender: 'female', tags: ['news', 'host', 'woman'] }),
  anam({ id: 'hana', name: 'Hana', tagline: 'Design & creativity', imageUrl: ANAM_IMG('cc97774e-853d-4ca0-b31c-d1d927251b00'), anamAvatarId: 'cc97774e-853d-4ca0-b31c-d1d927251b00', anamVoiceId: VOICE.lucy, gender: 'female', tags: ['design', 'art', 'woman'] }),
  anam({ id: 'simon', name: 'Simon', tagline: 'Books & big ideas', imageUrl: ANAM_IMG('9ed85ab6-595b-4491-8f55-94379560e1cf'), anamAvatarId: '9ed85ab6-595b-4491-8f55-94379560e1cf', anamVoiceId: VOICE.marcel, gender: 'male', tags: ['books', 'ideas', 'man'] }),
  anam({ id: 'layla', name: 'Layla', tagline: 'Career coach', imageUrl: ANAM_IMG('ae2ea8c1-db28-47e3-b6ea-493e4ed3c554'), anamAvatarId: 'ae2ea8c1-db28-47e3-b6ea-493e4ed3c554', anamVoiceId: VOICE.miaMoore, gender: 'female', tags: ['career', 'work', 'woman'] }),
  anam({ id: 'pablo', name: 'Pablo', tagline: 'Travel & food', imageUrl: ANAM_IMG('8dd64886-ce4b-47d5-b837-619660854768'), anamAvatarId: '8dd64886-ce4b-47d5-b837-619660854768', anamVoiceId: VOICE.dani, gender: 'male', tags: ['travel', 'food', 'man'] }),
  anam({ id: 'evelyn', name: 'Evelyn', tagline: 'Wellbeing', imageUrl: ANAM_IMG('290ef1d5-9201-40f4-8c88-394a6317f10d'), anamAvatarId: '290ef1d5-9201-40f4-8c88-394a6317f10d', anamVoiceId: VOICE.blondie, gender: 'female', tags: ['wellbeing', 'health', 'woman'] }),
  anam({ id: 'kevin', name: 'Kevin', tagline: 'Sports & games', imageUrl: ANAM_IMG('ccf00c0e-7302-455b-ace2-057e0cf58127'), anamAvatarId: 'ccf00c0e-7302-455b-ace2-057e0cf58127', anamVoiceId: VOICE.archer, gender: 'male', tags: ['sports', 'games', 'man'] }),
  anam({ id: 'julia', name: 'Julia', tagline: 'Family & home', imageUrl: ANAM_IMG('edcb8f1a-334f-4cdb-871c-5c513db806a7'), anamAvatarId: 'edcb8f1a-334f-4cdb-871c-5c513db806a7', anamVoiceId: VOICE.jessica, gender: 'female', tags: ['family', 'home', 'woman'] }),
  anam({ id: 'william', name: 'William', tagline: 'Money & markets', imageUrl: ANAM_IMG('81b70170-2e80-4e4b-a6fb-e04ac110dc4b'), anamAvatarId: '81b70170-2e80-4e4b-a6fb-e04ac110dc4b', anamVoiceId: VOICE.martin, gender: 'male', tags: ['money', 'finance', 'man'] }),
  nuance('mira', 'Mira', 'English · Nuance Live'),
  nuance('sonia', 'Sonia', 'English · Nuance Live'),
  nuance('sam', 'Sam', 'English · Nuance Live'),
];

export const DEFAULT_HALF_BODY_ID = MIA_ID;
// The picker's first row: Mia, then two men, a woman and a Nuance persona.
export const FEATURED_HALF_BODY = [MIA_ID, 'gabriel', 'liv', 'finn', 'nuance-mira'];

export function findHalfBody(id: string | null | undefined): HalfBodyPreset {
  return HALF_BODY.find((p) => p.id === id) ?? HALF_BODY.find((p) => p.id === DEFAULT_HALF_BODY_ID)!;
}

/** English-only presenters answer English questions; any other language goes to Mia. */
export function presenterForLanguage(preset: HalfBodyPreset, language: string | null | undefined): HalfBodyPreset {
  if (!preset.englishOnly || !language || language.toLowerCase().startsWith('en')) return preset;
  return findHalfBody(MIA_ID);
}
