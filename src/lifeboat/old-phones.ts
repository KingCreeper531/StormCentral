/**
 * The one function the app's code for warnings uses that iPhones with iOS 12 (5s, 6) and Chrome before 73 don't have.
 * Without it a flood's or an emergency's text stopped the reading, and the whole list was missing without a word.
 * Imported first, before any of that code runs.
 */
if (!("matchAll" in String.prototype)) {
  Object.defineProperty(String.prototype, "matchAll", {
    configurable: true,
    writable: true,
    value: function (this: string, pattern: RegExp): RegExpExecArray[] {
      const re = new RegExp(pattern.source, pattern.flags);
      const found: RegExpExecArray[] = [];
      for (let m = re.exec(this); m; m = re.exec(this)) {
        found.push(m);
        // A match of nothing would be found at the same place for ever.
        if (!m[0]) re.lastIndex++;
      }
      return found;
    },
  });
}

export {};
