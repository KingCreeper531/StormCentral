/**
 * What the app's code for warnings uses and older phones don't have: `matchAll` is missing on iPhones with iOS 12 (5s, 6),
 * the others before iOS 12.2 and in Chrome before 73 or 69. Without one of them the whole list was missing without a word,
 * or the page never started. Imported first, before any of that code runs. (`globalThis`: scripts/build-lifeboat.mjs.)
 */
const give = (to: object, name: string, value: (...of: never[]) => unknown) => {
  if (!(name in to)) Object.defineProperty(to, name, { configurable: true, writable: true, value });
};

give(String.prototype, "matchAll", function (this: string, pattern: RegExp): RegExpExecArray[] {
  const re = new RegExp(pattern.source, pattern.flags);
  const found: RegExpExecArray[] = [];
  for (let m = re.exec(this); m; m = re.exec(this)) {
    found.push(m);
    // A match of nothing would be found at the same place for ever.
    if (!m[0]) re.lastIndex++;
  }
  return found;
});
give(Object, "fromEntries", (pairs: Iterable<[string, unknown]>) => {
  const made: Record<string, unknown> = {};
  for (const [key, value] of pairs) made[key] = value;
  return made;
});
give(Array.prototype, "flat", function (this: unknown[]): unknown[] {
  return ([] as unknown[]).concat(...this);
});
give(Array.prototype, "flatMap", function (this: unknown[], each: (item: unknown, i: number) => unknown): unknown[] {
  return ([] as unknown[]).concat(...this.map((item, i) => each(item, i)));
});

export {};
