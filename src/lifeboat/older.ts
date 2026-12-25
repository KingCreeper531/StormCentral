/**
 * What phones from before 2019 lack of what the app's own code uses: without one of these the page stayed empty, without
 * a warning and without a word. First of all that's loaded, as some of that code runs right away.
 */
/* eslint-disable @typescript-eslint/no-explicit-any -- they're there wherever this is checked */
const [list, text] = [Array.prototype as any, String.prototype as any];
if (!Object.fromEntries)
  (Object as any).fromEntries = (pairs: Iterable<[string, unknown]>) => {
    const made: Record<string, unknown> = {};
    for (const [key, value] of pairs) made[key] = value;
    return made;
  };
if (!text.matchAll)
  text.matchAll = function (this: string, pattern: RegExp) {
    const [found, each] = [[] as RegExpExecArray[], new RegExp(pattern)];
    for (let m = each.exec(this); m; m = each.exec(this)) {
      found.push(m);
      if (!m[0]) each.lastIndex++;
    }
    return found;
  };
if (!list.flat)
  list.flat = function (this: unknown[]) {
    return ([] as unknown[]).concat(...this);
  };
if (!list.flatMap)
  list.flatMap = function (this: unknown[], each: (item: unknown, i: number) => unknown) {
    return ([] as unknown[]).concat(...this.map((item, i) => each(item, i)));
  };
export {};
