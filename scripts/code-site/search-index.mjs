/**
 * The search in the code: every word with the files it's in and its first line there, in small pieces by the word's first letters, so
 * a search loads one or two of them (code.js reads them). A piece knows its own files and needs no other to be understood.
 */
/** A piece larger than this is cut by one more letter. */
const LARGE = 120_000;
const MOST_FILES = 150;

/** "mañana" is found by "manana" too, and the other way round: letters lose their signs on both sides (code.js does the same). */
export const bare = (s) => s.replace(/[\u00c0-\u024f]/g, (c) => c.normalize("NFD")[0]);

export function wordsIn(line) {
  const found = new Set();
  for (const [w] of bare(line).matchAll(/[A-Za-z][A-Za-z0-9_]{2,40}/g)) {
    found.add(w.toLowerCase());
    // "tornadoWarning" is found by "warning" too.
    const pieces = w.match(/[A-Z]?[a-z0-9]+|[A-Z]+(?![a-z])/g);
    if (pieces && pieces.length > 1) for (const p of pieces) if (p.length > 2) found.add(p.toLowerCase());
  }
  return found;
}

export function index(texts, wanted = () => true) {
  const words = new Map();
  for (const [path, text] of texts) {
    if (!wanted(path)) continue;
    const here = new Set();
    text.split("\n").forEach((line, i) => {
      if (line.length > 2000) return;
      for (const w of wordsIn(line)) {
        if (here.has(w)) continue;
        here.add(w);
        if (!words.has(w)) words.set(w, []);
        words.get(w).push([path, i + 1]);
      }
    });
  }
  const shards = new Map();
  const cut = (list, length) => {
    const groups = new Map();
    for (const w of list) {
      const key = w.slice(0, length);
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(w);
    }
    for (const [key, group] of groups) {
      const shard = pack(group, words);
      if (JSON.stringify(shard).length > LARGE && length < 6 && group.length > 1 && group.some((w) => w.length > length)) {
        // Words that end right here stay under this name, beside the longer names.
        const whole = group.filter((w) => w.length <= length);
        if (whole.length) shards.set(key, pack(whole, words));
        cut(group.filter((w) => w.length > length), length + 1);
      } else shards.set(key, shard);
    }
  };
  cut([...words.keys()].sort(), 2);
  return { shards, words: words.size };
}

function pack(list, words) {
  const paths = [];
  const at = new Map();
  const w = {};
  for (const word of list) {
    const places = words.get(word);
    // A word in hundreds of files says nothing: some of them, and how many there are.
    w[word] = [places.length, ...places.slice(0, MOST_FILES).flatMap(([p, line]) => {
      if (!at.has(p)) at.set(p, paths.push(p) - 1);
      return [at.get(p), line];
    })];
  }
  return { p: paths, w };
}
