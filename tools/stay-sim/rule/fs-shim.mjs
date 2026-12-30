/** A disk in memory for kept-lists.ts. globalThis.__disk: Map(name -> {data, mtimeMs}); globalThis.__crash: "half" writes half and never comes back, "norename" writes whole and never comes back. */
const enc = (d) => (typeof d === "string" ? d : Buffer.from(d).toString());
const base = (p) => p.split("/").at(-1);
const disk = () => globalThis.__disk;
const no = () => Object.assign(new Error("ENOENT"), { code: "ENOENT" });
export const mkdirSync = () => {};
export const readdirSync = () => [...disk().keys()];
export const readFileSync = (p) => { const f = disk().get(base(p)); if (!f) throw no(); return f.data; };
export const rmSync = (p) => void disk().delete(base(p));
export const statSync = (p) => { const f = disk().get(base(p)); if (!f) throw no(); return { isFile: () => true, size: f.data.length, mtimeMs: f.mtimeMs }; };
export const rename = async (a, b) => { const f = disk().get(base(a)); if (!f) throw no(); disk().set(base(b), f); disk().delete(base(a)); };
export const rm = async (p) => void disk().delete(base(p));
export const writeFile = (p, d) => {
  const text = enc(d);
  if (globalThis.__crash === "half") { disk().set(base(p), { data: text.slice(0, text.length >> 1), mtimeMs: Date.now() }); return new Promise(() => {}); }
  disk().set(base(p), { data: text, mtimeMs: Date.now() });
  if (globalThis.__crash === "norename") return new Promise(() => {});
  return Promise.resolve();
};
export const writeFileSync = (p, d) => void disk().set(base(p), { data: enc(d), mtimeMs: Date.now() });
export const renameSync = (a, b) => { const f = disk().get(base(a)); if (!f) throw no(); disk().set(base(b), f); disk().delete(base(a)); };
