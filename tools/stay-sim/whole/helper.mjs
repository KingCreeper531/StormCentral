/** helper.ts without a process: `kill` is kill -9, `stop` as the version does it. */
export function keptHelper(_f, _r, patience) {
  let now = null; const W = globalThis.__W;
  const start = () => { if (now) return now; now = { dead: false }; const c = now; now.answer = W.as(c, () => W.reader()); W.starts++; return now; };
  const h = { ask(q) { const c = start(); return new Promise((resolve, reject) => { const t = W.after(null, patience, () => { if (now === c) now = null; W.took++; h.end(c); reject(new Error("took too long")); }); c.reject = (e) => { W.clear(t); reject(e); };
      void W.as(c, () => c.answer(q)).then((a) => { if (c.dead || t.off) return; W.clear(t); c.reject = null; resolve(a); }); }); },
    end(c) { if (c.dead) return; W.as(c, () => c.answer.end()); c.dead = true; W.drop(c); },
    stop() { if (now) h.end(now); now = null; },
    kill9() { if (!now) return; const c = now; now = null; c.dead = true; W.drop(c); c.reject?.(new Error("ended (SIGKILL)")); } };
  W.helper = h; return h; }
