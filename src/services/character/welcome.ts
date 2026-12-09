// The Avatar's welcome, said the moment it is on stage, before the first answer: a greeting with
// the name, then a line of the moment — the hour, the weather and the temperature where the user
// is ("a cold morning in Barcelona, fancy a coffee?", "sunny midday, a walk in the sun", "the
// afternoon is for tapas", "wrap up and take an umbrella") — and a close that hands over to the
// answer ("and about your question, let me see…") or asks what to talk about. Written in code, not
// by a model: instant and free. One of ~20 lines per language, picked by the moment.

export type Situation =
  | 'coldMorning' | 'morning' | 'sunnyMidday' | 'midday' | 'hot' | 'afternoon' | 'evening'
  | 'coldEvening' | 'night' | 'rain' | 'storm' | 'snow' | 'fog';

export interface WelcomeMoment {
  hour: number;
  /** One word from weather-now: clear, cloudy, foggy, rainy, snowy, stormy (null: unknown). */
  weather: string | null;
  /** °C, null when unknown. */
  temp: number | null;
  city: string;
  name: string | null;
}

/** The moment the line speaks to. The sky first (rain is what you'd mention), then the hour. */
export function situation({ hour, weather, temp }: Pick<WelcomeMoment, 'hour' | 'weather' | 'temp'>): Situation {
  if (weather === 'stormy') return 'storm';
  if (weather === 'rainy') return 'rain';
  if (weather === 'snowy') return 'snow';
  if (hour >= 5 && hour < 11) return weather === 'foggy' ? 'fog' : temp !== null && temp <= 12 ? 'coldMorning' : 'morning';
  if (weather === 'foggy') return 'fog';
  if (temp !== null && temp >= 28 && hour < 20) return 'hot';
  if (hour >= 11 && hour < 15) return weather === 'clear' ? 'sunnyMidday' : 'midday';
  if (hour >= 15 && hour < 20) return 'afternoon';
  if (hour >= 20) return temp !== null && temp <= 8 ? 'coldEvening' : 'evening';
  return 'night';
}

type Lines = {
  greet: [morning: string, afternoon: string, evening: string];
  close: [question: string, none: string];
  moment: Record<Situation, string[]>;
};

// [ … ] is said only when every {placeholder} in it is known (no city → no " in {city}").
const LINES: Record<string, Lines> = {
  en: {
    greet: ['Good morning[, {name}]!', 'Good afternoon[, {name}]!', 'Good evening[, {name}]!'],
    close: ['And about your question, let me see…', 'What would you like to talk about?'],
    moment: {
      coldMorning: ['A chilly morning[ in {city}]. Fancy a warm coffee while we chat?', "It's cold out this morning[ in {city}]: wrap up and grab a coffee."],
      morning: ['What a nice morning[ in {city}] to start the day.', 'The morning[ in {city}] looks good. Coffee and off we go?'],
      sunnyMidday: ["It's sunny[ in {city}], perfect for a walk in the sunshine.", 'A sunny midday[ in {city}], great for lunch outdoors.'],
      midday: ["It's midday[ in {city}]. Thinking about lunch?"],
      hot: ["It's hot[ in {city}]. Find some shade and something cool to drink."],
      afternoon: ['The afternoon[ in {city}] is calling for a drink and some snacks. Are you in?', 'A lovely afternoon[ in {city}] for a snack and a good chat.'],
      evening: ['Evening is falling[ in {city}], time for a drink or a nice dinner.', 'A quiet evening[ in {city}], perfect for a chat.'],
      coldEvening: ['A cold night[ in {city}], just right for something warm.'],
      night: ["It's late[ in {city}]. A night of curiosity?"],
      rain: ["Wrap up and take an umbrella, it's raining[ in {city}].", 'A rainy day[ in {city}], perfect for staying in with something warm.'],
      storm: ["There's a storm[ in {city}], better stay indoors."],
      snow: ["It's snowing[ in {city}]! Wrap up warm."],
      fog: ["It's foggy[ in {city}], take it easy out there."],
    },
  },
  es: {
    greet: ['¡Buenos días[, {name}]!', '¡Buenas tardes[, {name}]!', '¡Buenas noches[, {name}]!'],
    close: ['Y sobre tu pregunta, déjame ver…', '¿De qué te apetece hablar?'],
    moment: {
      coldMorning: ['Mañana fría[ en {city}], ¿te apetece un café calentito mientras charlamos?', 'Hace fresco esta mañana[ en {city}]: abrígate bien y vamos con un café.'],
      morning: ['Qué buena mañana[ en {city}] para empezar el día con energía.', 'La mañana[ en {city}] pinta bien, ¿café y a por el día?'],
      sunnyMidday: ['Hace sol[ en {city}], ideal para un paseo aprovechando el buen tiempo.', 'Mediodía soleado[ en {city}], perfecto para comer en una terraza.'],
      midday: ['Ya es mediodía[ en {city}], ¿pensando en qué comer?'],
      hot: ['Hace calor[ en {city}]: busca una sombra y algo fresquito.'],
      afternoon: ['La tarde[ en {city}] está para unas tapas, ¿te apuntas?', 'Una tarde ideal[ en {city}] para merendar y charlar un rato.'],
      evening: ['Cae la noche[ en {city}], hora de unas tapas o de una buena cena.', 'Noche tranquila[ en {city}], perfecta para charlar un rato.'],
      coldEvening: ['Noche fría[ en {city}], ideal para algo calentito.'],
      night: ['Es tarde[ en {city}], ¿noche de curiosidad?'],
      rain: ['Abrígate y lleva paraguas, que está lloviendo[ en {city}].', 'Día de lluvia[ en {city}], perfecto para quedarse dentro con algo caliente.'],
      storm: ['Hay tormenta[ en {city}], mejor quedarse a cubierto.'],
      snow: ['¡Está nevando[ en {city}]! Abrígate bien.'],
      fog: ['Hay niebla[ en {city}], ve con calma.'],
    },
  },
  ca: {
    greet: ['Bon dia[, {name}]!', 'Bona tarda[, {name}]!', 'Bona nit[, {name}]!'],
    close: ["I sobre la teva pregunta, deixa'm veure…", 'De què et ve de gust parlar?'],
    moment: {
      coldMorning: ['Matí fred[ a {city}], et ve de gust un cafè calentó mentre xerrem?', "Fa fresca aquest matí[ a {city}]: abriga't bé i anem per un cafè."],
      morning: ['Quin bon matí[ a {city}] per començar el dia amb energia.', 'El matí[ a {city}] pinta bé: cafè i som-hi?'],
      sunnyMidday: ['Fa sol[ a {city}], ideal per a un passeig aprofitant el bon temps.', 'Migdia assolellat[ a {city}], perfecte per dinar en una terrassa.'],
      midday: ['Ja és migdia[ a {city}], pensant què dinar?'],
      hot: ['Fa calor[ a {city}]: busca una ombra i alguna cosa fresca.'],
      afternoon: ["La tarda[ a {city}] està per unes tapes, t'hi apuntes?", 'Una tarda ideal[ a {city}] per berenar i xerrar una estona.'],
      evening: ["Es fa fosc[ a {city}], hora d'unes tapes o d'un bon sopar.", 'Vespre tranquil[ a {city}], perfecte per xerrar una estona.'],
      coldEvening: ['Nit freda[ a {city}], ideal per a alguna cosa calenta.'],
      night: ['És tard[ a {city}], nit de curiositat?'],
      rain: ["Abriga't i agafa el paraigua, que plou[ a {city}].", 'Dia de pluja[ a {city}], perfecte per quedar-se a dins amb alguna cosa calenta.'],
      storm: ['Hi ha tempesta[ a {city}], millor quedar-se a cobert.'],
      snow: ["Neva[ a {city}]! Abriga't bé."],
      fog: ['Hi ha boira[ a {city}], ves amb calma.'],
    },
  },
  fr: {
    greet: ['Bonjour[ {name}] !', 'Bonjour[ {name}] !', 'Bonsoir[ {name}] !'],
    close: ['Et pour ta question, voyons voir…', 'De quoi as-tu envie de parler ?'],
    moment: {
      coldMorning: ["Matinée fraîche[ à {city}], un café bien chaud pendant qu'on discute ?", 'Il fait froid ce matin[ à {city}] : couvre-toi bien et prends un café.'],
      morning: ['Quelle belle matinée[ à {city}] pour bien commencer la journée.', "La matinée s'annonce belle[ à {city}]. Un café et c'est parti ?"],
      sunnyMidday: ['Il fait beau[ à {city}], parfait pour une balade au soleil.', 'Midi ensoleillé[ à {city}], idéal pour déjeuner en terrasse.'],
      midday: ["C'est déjà midi[ à {city}], tu penses au déjeuner ?"],
      hot: ["Il fait chaud[ à {city}] : trouve un peu d'ombre et quelque chose de frais."],
      afternoon: ["L'après-midi[ à {city}] appelle un petit apéro, partant ?", 'Bel après-midi[ à {city}] pour un goûter et une bonne discussion.'],
      evening: ["La nuit tombe[ à {city}], l'heure de l'apéro ou d'un bon dîner.", 'Soirée tranquille[ à {city}], parfaite pour discuter.'],
      coldEvening: ['Nuit froide[ à {city}], idéale pour quelque chose de chaud.'],
      night: ['Il est tard[ à {city}]. Une nuit de curiosité ?'],
      rain: ['Couvre-toi et prends un parapluie, il pleut[ à {city}].', 'Journée pluvieuse[ à {city}], parfaite pour rester au chaud.'],
      storm: ["Il y a de l'orage[ à {city}], mieux vaut rester à l'abri."],
      snow: ['Il neige[ à {city}] ! Couvre-toi bien.'],
      fog: ['Il y a du brouillard[ à {city}], prudence dehors.'],
    },
  },
  de: {
    greet: ['Guten Morgen[, {name}]!', 'Guten Tag[, {name}]!', 'Guten Abend[, {name}]!'],
    close: ['Und zu deiner Frage, lass mich mal sehen…', 'Worüber möchtest du sprechen?'],
    moment: {
      coldMorning: ['Ein kalter Morgen[ in {city}]. Lust auf einen warmen Kaffee, während wir plaudern?', 'Heute Morgen ist es frisch[ in {city}]: zieh dich warm an und hol dir einen Kaffee.'],
      morning: ['Was für ein schöner Morgen[ in {city}], um den Tag zu beginnen.', 'Der Morgen[ in {city}] sieht gut aus. Kaffee und los?'],
      sunnyMidday: ['Die Sonne scheint[ in {city}], perfekt für einen Spaziergang.', 'Sonniger Mittag[ in {city}], ideal zum Essen draußen.'],
      midday: ['Es ist Mittag[ in {city}]. Schon ans Essen gedacht?'],
      hot: ['Es ist heiß[ in {city}]: such dir etwas Schatten und was Kühles.'],
      afternoon: ['Der Nachmittag[ in {city}] ruft nach Kaffee und Kuchen, bist du dabei?', 'Ein schöner Nachmittag[ in {city}] für eine gute Unterhaltung.'],
      evening: ['Es wird Abend[ in {city}], Zeit für ein Feierabendgetränk oder ein gutes Essen.', 'Ein ruhiger Abend[ in {city}], perfekt zum Plaudern.'],
      coldEvening: ['Eine kalte Nacht[ in {city}], genau richtig für etwas Warmes.'],
      night: ['Es ist spät[ in {city}]. Eine Nacht voller Neugier?'],
      rain: ['Zieh dich warm an und nimm einen Schirm mit, es regnet[ in {city}].', 'Ein Regentag[ in {city}], perfekt, um mit etwas Warmem drinnen zu bleiben.'],
      storm: ['Es gewittert[ in {city}], bleib lieber drinnen.'],
      snow: ['Es schneit[ in {city}]! Zieh dich warm an.'],
      fog: ['Es ist neblig[ in {city}], lass es ruhig angehen.'],
    },
  },
  it: {
    greet: ['Buongiorno[, {name}]!', 'Buon pomeriggio[, {name}]!', 'Buonasera[, {name}]!'],
    close: ['E riguardo alla tua domanda, fammi vedere…', 'Di cosa ti va di parlare?'],
    moment: {
      coldMorning: ['Mattina fredda[ a {city}], ti va un caffè caldo mentre chiacchieriamo?', 'Fa freddo stamattina[ a {city}]: copriti bene e prendi un caffè.'],
      morning: ['Che bella mattina[ a {city}] per iniziare la giornata.', 'La mattina[ a {city}] promette bene. Caffè e si parte?'],
      sunnyMidday: ["C'è il sole[ a {city}], perfetto per una passeggiata.", "Mezzogiorno di sole[ a {city}], ideale per pranzare all'aperto."],
      midday: ['È già mezzogiorno[ a {city}], pensi al pranzo?'],
      hot: ["Fa caldo[ a {city}]: cerca un po' d'ombra e qualcosa di fresco."],
      afternoon: ['Il pomeriggio[ a {city}] chiama un aperitivo, ci stai?', 'Bel pomeriggio[ a {city}] per una merenda e una bella chiacchierata.'],
      evening: ['Scende la sera[ a {city}], ora di un aperitivo o di una buona cena.', 'Serata tranquilla[ a {city}], perfetta per chiacchierare.'],
      coldEvening: ['Notte fredda[ a {city}], ideale per qualcosa di caldo.'],
      night: ['È tardi[ a {city}]. Una notte di curiosità?'],
      rain: ["Copriti e prendi l'ombrello, sta piovendo[ a {city}].", 'Giornata di pioggia[ a {city}], perfetta per restare dentro con qualcosa di caldo.'],
      storm: ["C'è un temporale[ a {city}], meglio restare al riparo."],
      snow: ['Sta nevicando[ a {city}]! Copriti bene.'],
      fog: ["C'è nebbia[ a {city}], vai con calma."],
    },
  },
  pt: {
    greet: ['Bom dia[, {name}]!', 'Boa tarde[, {name}]!', 'Boa noite[, {name}]!'],
    close: ['E sobre a sua pergunta, deixa eu ver…', 'Sobre o que você quer conversar?'],
    moment: {
      coldMorning: ['Manhã fria[ em {city}], que tal um cafezinho quente enquanto conversamos?', 'Está frio esta manhã[ em {city}]: agasalhe-se e pegue um café.'],
      morning: ['Que manhã boa[ em {city}] para começar o dia.', 'A manhã[ em {city}] promete. Café e bora?'],
      sunnyMidday: ['Está fazendo sol[ em {city}], perfeito para um passeio aproveitando o tempo bom.', 'Meio-dia ensolarado[ em {city}], ótimo para almoçar ao ar livre.'],
      midday: ['Já é meio-dia[ em {city}], pensando no almoço?'],
      hot: ['Está calor[ em {city}]: procure uma sombra e algo gelado.'],
      afternoon: ['A tarde[ em {city}] pede uns petiscos, topa?', 'Uma tarde gostosa[ em {city}] para um lanche e uma boa conversa.'],
      evening: ['A noite está chegando[ em {city}], hora de uns petiscos ou de um bom jantar.', 'Noite tranquila[ em {city}], perfeita para conversar.'],
      coldEvening: ['Noite fria[ em {city}], ideal para algo quentinho.'],
      night: ['Já é tarde[ em {city}]. Uma noite de curiosidade?'],
      rain: ['Agasalhe-se e leve o guarda-chuva, está chovendo[ em {city}].', 'Dia de chuva[ em {city}], perfeito para ficar em casa com algo quentinho.'],
      storm: ['Tem tempestade[ em {city}], melhor ficar abrigado.'],
      snow: ['Está nevando[ em {city}]! Agasalhe-se bem.'],
      fog: ['Tem neblina[ em {city}], vá com calma.'],
    },
  },
  ja: {
    greet: ['[{name}さん、]おはようございます！', '[{name}さん、]こんにちは！', '[{name}さん、]こんばんは！'],
    close: ['ご質問についてですが、ちょっと見てみますね…', '何についてお話ししましょうか？'],
    moment: {
      coldMorning: ['[{city}は]寒い朝ですね。温かいコーヒーはいかがですか？', '冷える朝ですね。暖かくして、コーヒーでもどうぞ。'],
      morning: ['[{city}は]気持ちのいい朝ですね。今日も一日がんばりましょう。', 'いい朝ですね。コーヒーを飲んで出発しましょう。'],
      sunnyMidday: ['[{city}は]いいお天気ですね。日差しを楽しみながら散歩はいかがですか？', '晴れたお昼ですね。外でランチにぴったりです。'],
      midday: ['[{city}は]もうお昼ですね。お昼ごはんは何にしますか？'],
      hot: ['[{city}は]暑いですね。日陰で冷たいものでもどうぞ。'],
      afternoon: ['[{city}の]午後、ちょっと一杯いかがですか？', 'おやつとおしゃべりにぴったりの午後ですね。'],
      evening: ['[{city}は]日が暮れてきましたね。居酒屋か美味しい夕食の時間です。', '静かな夜ですね。ゆっくりお話ししましょう。'],
      coldEvening: ['[{city}は]寒い夜ですね。温かいものがぴったりです。'],
      night: ['[{city}は]もう遅い時間ですね。好奇心の夜ですか？'],
      rain: ['[{city}は]雨が降っています。暖かくして傘を持っていってくださいね。', '雨の日ですね。温かい飲み物でのんびりするのにぴったりです。'],
      storm: ['[{city}は]嵐です。屋内にいるのがいいですね。'],
      snow: ['[{city}は]雪が降っています！暖かくしてくださいね。'],
      fog: ['[{city}は]霧が出ています。気をつけてくださいね。'],
    },
  },
};

export const WELCOME_LANGUAGES = Object.keys(LINES);

/** Fills {name} / {city}; a [ … ] part goes away when one of its placeholders is unknown. */
function fill(line: string, values: Record<string, string>): string {
  const put = (s: string) => s.replace(/\{(\w+)\}/g, (_, k: string) => values[k] ?? '');
  return put(line.replace(/\[([^\]]*)\]/g, (_, part: string) =>
    [...part.matchAll(/\{(\w+)\}/g)].every(([, k]) => values[k]) ? part : ''));
}

/** The welcome in `language` (English when it has none). question: a question is about to be
 *  answered (close with "about your question, let me see…"), else ask what to talk about. */
export function welcomeLine(m: WelcomeMoment, language: string, question: boolean, random: () => number = Math.random): string {
  const lines = LINES[language.split('-')[0]] ?? LINES.en;
  const values = { name: m.name ?? '', city: m.city };
  const greet = lines.greet[m.hour >= 5 && m.hour < 12 ? 0 : m.hour >= 12 && m.hour < 20 ? 1 : 2];
  const options = lines.moment[situation(m)];
  const moment = options[Math.min(options.length - 1, Math.floor(random() * options.length))];
  const parts = [greet, moment, lines.close[question ? 0 : 1]].map((l) => fill(l, values));
  return parts.join(language.startsWith('ja') ? '' : ' ');
}
