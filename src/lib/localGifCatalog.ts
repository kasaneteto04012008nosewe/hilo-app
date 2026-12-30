import catalogData from './localGifCatalogData.json';

export interface LocalCatalogGif {
  id: string;
  url: string;
  previewUrl: string;
  title: string;
  tags: string;
}

type RawCatalogEntry =
  | [string, string, string]
  | { id?: string; url: string; previewUrl?: string; title: string; tags: string };

function decodeCatalogEntry(entry: RawCatalogEntry, idx: number): LocalCatalogGif {
  if (!Array.isArray(entry)) {
    return {
      id: entry.id || `loc_${idx}`,
      url: entry.url,
      previewUrl: entry.previewUrl || entry.url,
      title: entry.title,
      tags: entry.tags,
    };
  }
  const [ref, title, tags] = entry;
  if (ref.startsWith('t:')) {
    const url = `https://media.tenor.com/${ref.slice(2)}.gif`;
    return { id: `loc_t_${idx}`, url, previewUrl: url, title, tags };
  }
  if (ref.startsWith('g:')) {
    const giphyId = ref.slice(2);
    return {
      id: `loc_g_${giphyId}`,
      url: `https://media.giphy.com/media/${giphyId}/giphy.gif`,
      previewUrl: `https://media.giphy.com/media/${giphyId}/200.gif`,
      title,
      tags,
    };
  }
  return { id: `loc_${idx}`, url: ref, previewUrl: ref, title, tags };
}

export const LOCAL_GIF_CATALOG: LocalCatalogGif[] = (
  catalogData as unknown as RawCatalogEntry[]
).map(decodeCatalogEntry);

const POPULAR_INDEX_CACHE: LocalCatalogGif[] = (() => {
  const buckets = new Map<string, LocalCatalogGif[]>();
  for (const item of LOCAL_GIF_CATALOG) {
    const cat = item.title.split(' · ')[0] || 'GIF';
    let list = buckets.get(cat);
    if (!list) {
      list = [];
      buckets.set(cat, list);
    }
    list.push(item);
  }
  const interleaved: LocalCatalogGif[] = [];
  const bucketLists = Array.from(buckets.values());
  let round = 0;
  while (interleaved.length < LOCAL_GIF_CATALOG.length) {
    let addedInRound = false;
    for (const list of bucketLists) {
      const pick = list[round];
      if (pick) {
        interleaved.push(pick);
        addedInRound = true;
      }
    }
    if (!addedInRound) break;
    round += 1;
  }
  return interleaved;
})();

const STOP_WORDS = new Set([
  // Articles & prepositions
  'de', 'la', 'el', 'los', 'las', 'un', 'una', 'unos', 'unas', 'y', 'o', 'en', 'con', 'para', 'por',
  'del', 'al', 'sin', 'sobre', 'entre', 'the', 'a', 'an', 'of', 'in', 'to', 'and', 'or', 'for', 'with',
  // Generic GIF fillers
  'gif', 'gifs', 'meme', 'memes', 'imagen', 'imagenes',
  // Conversational filler words so natural Spanish/English phrases match cleanly
  'que', 'muy', 'estoy', 'esta', 'estas', 'estan', 'tengo', 'tiene', 'tienes', 'como', 'cuando', 'donde',
  'quien', 'cual', 'pero', 'porque', 'pues', 'ese', 'esa', 'eso', 'esto', 'algo', 'todo', 'nada', 'ser',
  'hay', 'hoy', 'mas', 'tan', 'ya', 'me', 'te', 'se', 'lo', 'le', 'mi', 'tu', 'su', 'soy', 'eres', 'es',
  'son', 'ver', 'hacer', 'dar', 'ir', 'voy', 'va', 'puede', 'puedo', 'manches', 'wey', 'we', 'w', 'bro',
  'im', 'am', 'is', 'are', 'be', 'so', 'very', 'too', 'much', 'when', 'how', 'why', 'my', 'your', 'this',
  'that', 'it', 'you',
]);

// Bidirectional/semantic expansions (strict whole-word matched so no substring leaks occur)
const QUERY_SYNONYMS: Record<string, string[]> = {
  gato: ['cat', 'cats', 'kitty', 'kitten', 'neko', 'michi', 'gatito'],
  gatos: ['cat', 'cats', 'kitty', 'kitten', 'gato', 'michi'],
  michi: ['cat', 'gato', 'kitty'],
  michis: ['cat', 'cats', 'gato', 'kitty'],
  gatito: ['cat', 'kitten', 'kitty', 'gato'],
  gatitos: ['cat', 'cats', 'kitten', 'kitty', 'gato'],
  perro: ['dog', 'dogs', 'puppy', 'puppies', 'doggo', 'lomito', 'perrito'],
  perros: ['dog', 'dogs', 'puppy', 'perro', 'lomito'],
  lomito: ['dog', 'perro'],
  lomitos: ['dog', 'dogs', 'perro'],
  perrito: ['dog', 'puppy', 'perro'],
  perritos: ['dog', 'dogs', 'puppy', 'perro'],
  mono: ['monkey', 'monkeys', 'ape', 'monke', 'chango', 'simio'],
  chango: ['monkey', 'ape', 'mono'],
  pato: ['duck', 'ducks', 'duckling', 'patito'],
  patos: ['duck', 'ducks', 'pato'],
  capibara: ['capybara', 'carpincho'],
  carpincho: ['capybara', 'capibara'],
  rana: ['frog', 'pepe', 'kermit'],
  oso: ['panda', 'bear'],
  pinguino: ['penguin', 'penguins', 'pingu'],
  pinguinos: ['penguin', 'penguins'],
  mapache: ['raccoon', 'pedro'],
  pedro: ['pedro', 'raccoon'],
  arbol: ['tree', 'trees', 'forest', 'bosque'],
  arboles: ['tree', 'trees', 'arbol', 'forest'],
  bosque: ['forest', 'tree', 'trees', 'arbol'],
  flor: ['flower', 'flowers', 'rose', 'roses', 'flores'],
  flores: ['flower', 'flowers', 'flor', 'roses'],
  lluvia: ['rain', 'raining', 'rainy', 'storm', 'tormenta'],
  lloviendo: ['rain', 'raining', 'rainy', 'lluvia'],
  fuego: ['fire', 'flame', 'flames', 'burning', 'llamas'],
  llamas: ['fire', 'flames', 'fuego'],
  explosion: ['explode', 'exploding', 'boom', 'estallido'],
  explotar: ['explosion', 'explode', 'boom'],
  hola: ['hello', 'hey', 'hi', 'wave', 'saludo'],
  saludo: ['hello', 'wave', 'hola'],
  buenos: ['good morning', 'morning', 'buen dia', 'hello'],
  dias: ['good morning', 'morning', 'buen dia'],
  buen: ['good morning', 'morning'],
  dia: ['good morning', 'morning'],
  buenas: ['good night', 'goodnight', 'sleep', 'hello'],
  noches: ['good night', 'goodnight', 'sleep', 'sleeping'],
  noche: ['good night', 'goodnight', 'sleep'],
  gracias: ['thank you', 'thanks', 'agradecido'],
  perdon: ['sorry', 'apology', 'apologize', 'forgive', 'disculpa'],
  disculpa: ['sorry', 'apology', 'perdon'],
  adios: ['bye', 'goodbye', 'chao', 'ciao', 'despedida'],
  chao: ['bye', 'goodbye', 'adios'],
  si: ['yes', 'yep', 'yeah', 'nod', 'agree'],
  no: ['nope', 'nah', 'refuse', 'denied'],
  bien: ['ok', 'okay', 'thumbs up', 'nice', 'good job'],
  bueno: ['ok', 'good job', 'nice', 'bien'],
  chido: ['ok', 'nice', 'thumbs up', 'cool'],
  cool: ['ok', 'nice', 'thumbs up', 'chill'],
  ok: ['okay', 'thumbs up', 'nice', 'bien'],
  risa: ['lol', 'lmao', 'laugh', 'laughing', 'haha', 'funny', 'jajaja'],
  reir: ['lol', 'laugh', 'laughing', 'funny', 'risa'],
  jaja: ['lol', 'lmao', 'laugh', 'laughing', 'haha', 'risa'],
  jajaja: ['lol', 'lmao', 'laugh', 'laughing', 'haha', 'risa'],
  xd: ['lol', 'lmao', 'laugh', 'laughing', 'haha', 'funny'],
  chistoso: ['lol', 'funny', 'laugh', 'laughing', 'lmao', 'haha'],
  gracioso: ['funny', 'lol', 'laugh', 'laughing', 'risa'],
  divertido: ['funny', 'lol', 'laugh', 'risa'],
  triste: ['sad', 'cry', 'crying', 'sob', 'tears', 'llorar', 'pena'],
  llorar: ['cry', 'crying', 'sad', 'sob', 'tears', 'triste'],
  llorando: ['crying', 'cry', 'sad', 'triste'],
  llora: ['cry', 'crying', 'sad', 'triste'],
  amor: ['love', 'heart', 'hearts', 'romantic', 'corazon', 'te amo', 'te quiero'],
  amo: ['love', 'heart', 'amor'],
  quiero: ['love', 'heart', 'amor'],
  corazon: ['heart', 'hearts', 'love', 'amor'],
  abrazo: ['hug', 'hugs', 'hugging', 'cuddle', 'abrazar'],
  abrazos: ['hug', 'hugs', 'hugging', 'abrazo'],
  abrazar: ['hug', 'hugs', 'hugging', 'abrazo'],
  beso: ['kiss', 'kisses', 'kissing', 'besar', 'besito'],
  besos: ['kiss', 'kisses', 'kissing', 'beso'],
  besar: ['kiss', 'kissing', 'beso'],
  baile: ['dance', 'dancing', 'dancer', 'bailar', 'bailando'],
  bailar: ['dance', 'dancing', 'dancer', 'baile'],
  bailando: ['dance', 'dancing', 'baile'],
  baila: ['dance', 'dancing', 'baile'],
  feliz: ['happy', 'joy', 'excited', 'cheering', 'alegria', 'contento'],
  alegre: ['happy', 'feliz', 'joy'],
  alegria: ['happy', 'joy', 'feliz'],
  emocionado: ['excited', 'happy', 'feliz'],
  enojado: ['angry', 'mad', 'furious', 'rage', 'molesto', 'furioso', 'rabia'],
  molesto: ['angry', 'mad', 'annoyed', 'enojado'],
  furioso: ['furious', 'angry', 'mad', 'rage', 'enojado'],
  sorpresa: ['wow', 'omg', 'shocked', 'surprised', 'amazed'],
  asombrado: ['wow', 'shocked', 'amazed', 'sorpresa'],
  wtf: ['wow', 'omg', 'shocked', 'confused', 'what', 'huh'],
  nmms: ['wow', 'omg', 'shocked', 'what', 'wtf'],
  alv: ['wow', 'omg', 'shocked', 'explosion', 'fire'],
  aplausos: ['applause', 'clap', 'clapping', 'ovation', 'bravo', 'aplaudir'],
  aplaudir: ['applause', 'clap', 'clapping', 'aplausos'],
  pensando: ['think', 'thinking', 'hmm', 'pensar', 'duda'],
  pensar: ['think', 'thinking', 'pensando'],
  confundido: ['confused', 'confusion', 'what', 'huh', 'duda'],
  verguenza: ['facepalm', 'smh', 'cringe'],
  dormir: ['sleep', 'sleeping', 'sleepy', 'tired', 'nap', 'durmiendo'],
  durmiendo: ['sleeping', 'sleep', 'dormir'],
  duerme: ['sleep', 'sleeping', 'dormir'],
  sueno: ['sleep', 'sleepy', 'tired', 'dormir', 'zzz'],
  zzz: ['sleep', 'sleeping', 'sleepy', 'tired'],
  cansado: ['tired', 'sleepy', 'sleep', 'dormir'],
  cafe: ['coffee', 'espresso', 'latte', 'cafecito', 'morning'],
  comida: ['food', 'burger', 'hamburger', 'pizza', 'eating', 'hungry', 'comer'],
  hamburguesa: ['burger', 'hamburger', 'cheeseburger'],
  hambre: ['hungry', 'eating', 'food', 'comida', 'pizza', 'burger'],
  fiesta: ['party', 'celebrate', 'celebration', 'birthday', 'confetti', 'celebracion'],
  cumpleanos: ['birthday', 'party', 'fiesta'],
  dinero: ['money', 'cash', 'dollar', 'dollars', 'rich', 'plata'],
  plata: ['money', 'cash', 'dinero'],
  musica: ['music', 'musical', 'song', 'headphones', 'cancion'],
  cancion: ['song', 'music', 'musica'],
  juegos: ['gaming', 'gamer', 'controller', 'playing', 'videojuego', 'minecraft', 'roblox', 'fortnite'],
  gaming: ['gamer', 'controller', 'playing', 'videojuego', 'juegos', 'minecraft', 'roblox', 'fortnite', 'fnaf'],
  gamer: ['gaming', 'controller', 'playing', 'minecraft', 'fortnite', 'roblox'],
  jugar: ['gaming', 'gamer', 'playing', 'minecraft', 'roblox', 'fortnite'],
  bob: ['spongebob'],
  esponja: ['spongebob'],
  patricio: ['patrick', 'spongebob'],
  calamardo: ['squidward', 'spongebob'],
  homero: ['homer', 'simpsons'],
  simpson: ['simpsons', 'homer', 'bart'],
  arana: ['spiderman'],
  hombre: ['spiderman'],
  burro: ['shrek', 'donkey'],
  esqueleto: ['skeleton', 'skull', 'calavera'],
  calavera: ['skeleton', 'skull', 'esqueleto'],
  sospechoso: ['sus', 'impostor', 'among us'],
  futbol: ['soccer', 'football', 'goal', 'messi', 'ronaldo'],
  gol: ['goal', 'soccer', 'football'],
  coche: ['car', 'cars', 'drift', 'racing'],
  carro: ['car', 'cars', 'drift', 'racing'],
  auto: ['car', 'cars', 'drift', 'racing'],
  palomitas: ['popcorn'],
  brindis: ['cheers', 'toast'],
  salud: ['cheers', 'toast'],
  programar: ['coding', 'programming', 'programmer', 'hacker'],
  computadora: ['coding', 'computer', 'laptop', 'keyboard'],
  trabajo: ['work', 'working', 'office', 'oficina'],
  oficina: ['office', 'work', 'working'],
  miedo: ['scared', 'terrified', 'fear', 'susto'],
  susto: ['scared', 'terrified', 'miedo'],
  guino: ['wink', 'winking'],
  navidad: ['christmas', 'tree'],
  chill: ['chill guy', 'chillguy', 'capybara', 'sleep'],
  tranquilo: ['chill guy', 'chillguy', 'capybara'],
  gg: ['good game', 'victory', 'win', 'thumbs up', 'applause'],
  rip: ['wasted', 'dead', 'skeleton', 'tombstone'],
  muerto: ['dead', 'wasted', 'skeleton', 'rip'],
  f: ['rip', 'sad', 'crying'],
  teto: ['kasane teto', 'teto', 'vocaloid'],
  miku: ['hatsune miku', 'miku', 'vocaloid'],
};

export function normalizeGifSearchText(input: string): string {
  return input
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function getWordTokens(text: string): string[] {
  return text ? text.split(' ').filter(Boolean) : [];
}

function hasWholeWord(text: string, needle: string): boolean {
  if (!needle) return false;
  return ` ${text} `.includes(` ${needle} `);
}

function hasWordPrefix(tokens: string[], prefix: string): boolean {
  if (prefix.length < 4) return false;
  return tokens.some((t) => t.startsWith(prefix));
}

function expandToken(token: string): string[] {
  const syns = QUERY_SYNONYMS[token];
  if (!syns) return [token];
  return [token, ...syns.map((s) => normalizeGifSearchText(s)).filter(Boolean)];
}

export function scoreGifTextMatch(
  titleText: string,
  tagsText: string,
  rawQuery: string,
): number {
  const normQuery = normalizeGifSearchText(rawQuery);
  if (!normQuery) return 1;

  const title = normalizeGifSearchText(titleText);
  const tags = normalizeGifSearchText(tagsText);
  if (!title && !tags) return 0;

  if (title === normQuery) return 450;
  if (hasWholeWord(title, normQuery)) return 380;
  if (hasWholeWord(tags, normQuery)) return 340;

  const allTokens = normQuery.split(' ').filter(Boolean);
  let rawTokens = allTokens.filter(
    (t) => (t.length >= 2 || t === 'f' || t === 'w') && !STOP_WORDS.has(t),
  );
  if (rawTokens.length === 0) {
    rawTokens = allTokens.filter((t) => t.length >= 1 && !STOP_WORDS.has(t));
  }
  if (rawTokens.length === 0) return 0;

  const titleTokens = getWordTokens(title);
  const tagTokens = getWordTokens(tags);

  let matchedCount = 0;
  let totalScore = 0;

  for (const tok of rawTokens) {
    const candidates = expandToken(tok);
    let bestForToken = 0;

    for (const cand of candidates) {
      const isLiteral = cand === tok;
      if (hasWholeWord(title, cand)) {
        bestForToken = Math.max(bestForToken, isLiteral ? 76 : 64);
      } else if (hasWholeWord(tags, cand)) {
        bestForToken = Math.max(bestForToken, isLiteral ? 58 : 48);
      } else if (isLiteral && tok.length >= 4) {
        if (hasWordPrefix(titleTokens, tok)) {
          bestForToken = Math.max(bestForToken, 42);
        } else if (hasWordPrefix(tagTokens, tok)) {
          bestForToken = Math.max(bestForToken, 34);
        }
      }
    }

    if (bestForToken > 0) {
      matchedCount += 1;
      totalScore += bestForToken;
    }
  }

  if (matchedCount === 0) return 0;

  // Single meaningful token must match strictly; multi-token queries rank full matches way above partial matches
  if (rawTokens.length === 1) {
    return totalScore;
  }

  if (matchedCount === rawTokens.length) {
    return 250 + totalScore;
  }

  // Partial word-level match for multi-word queries so "gato bailando" / "gato chistoso" returns rich relevant grids
  return totalScore;
}

export function searchBuiltInLocalCatalog(
  query: string,
  limit = 48,
  offset = 0,
): LocalCatalogGif[] {
  const safeOffset = Math.max(offset, 0);
  const norm = normalizeGifSearchText(query);
  if (!norm) {
    return POPULAR_INDEX_CACHE.slice(safeOffset, safeOffset + limit);
  }

  const scored: Array<{ item: LocalCatalogGif; score: number }> = [];
  for (const item of LOCAL_GIF_CATALOG) {
    const score = scoreGifTextMatch(item.title, item.tags, norm);
    if (score > 0) {
      scored.push({ item, score });
    }
  }

  scored.sort((a, b) => b.score - a.score);
  return scored.slice(safeOffset, safeOffset + limit).map((s) => s.item);
}
