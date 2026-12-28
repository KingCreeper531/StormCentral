// @ts-check
/**
 * The licences of what's in the desktop shell (shell/), for the file that comes with it: every package of cargo's that goes
 * into this system's program, and the text its authors want to be passed on. Stops at one that isn't free for everybody.
 *   node scripts/shell-licenses.mjs <target> <file>
 */
import { spawnSync } from "node:child_process";
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

const FREE = /^(MIT|MIT-0|Apache-2\.0|Apache-2\.0 WITH LLVM-exception|0BSD|BSD-2-Clause|BSD-3-Clause|ISC|Zlib|Unlicense|CC0-1\.0|Unicode-3\.0|MPL-2\.0|CDLA-Permissive-2\.0)$/;
/** One of an "or" is enough, all of an "and" are needed. @param {string} said */
export function isFree(said) {
  const s = said.replaceAll("/", " OR ").trim();
  const split = (/** @type {string} */ word) => {
    const parts = [];
    let depth = 0, from = 0;
    for (let i = 0; i < s.length; i++) {
      if (s[i] === "(") depth++;
      else if (s[i] === ")") depth--;
      else if (!depth && s.startsWith(` ${word} `, i)) {
        parts.push(s.slice(from, i));
        from = i + word.length + 2;
      }
    }
    return [...parts, s.slice(from)];
  };
  const or = split("OR");
  if (or.length > 1) return or.some(isFree);
  const and = split("AND");
  if (and.length > 1) return and.every(isFree);
  return s.startsWith("(") && s.endsWith(")") ? isFree(s.slice(1, -1)) : FREE.test(s);
}

/** @param {string} target @param {string} file */
export function writeLicenses(target, file) {
  const r = spawnSync("cargo", ["metadata", "--format-version", "1", "--locked", "--filter-platform", target], { cwd: path.resolve(import.meta.dirname, "..", "shell"), encoding: "utf8", maxBuffer: 1 << 28 });
  if (r.status !== 0) throw new Error(r.stderr);
  const all = JSON.parse(r.stdout);
  /** @type {Map<string, any>} */
  const nodes = new Map(all.resolve.nodes.map((/** @type {any} */ n) => [n.id, n]));
  // What's in the program, not what only builds or tests it.
  const used = new Set();
  const go = (/** @type {string} */ id) => {
    if (used.has(id)) return;
    used.add(id);
    for (const d of nodes.get(id)?.deps ?? []) if (d.dep_kinds.some((/** @type {any} */ k) => k.kind === null)) go(d.pkg);
  };
  for (const p of all.packages) if (p.name === "storm-central" || p.name === "storm-setup") go(p.id);
  const packages = all.packages.filter((/** @type {any} */ p) => used.has(p.id) && p.source).sort((/** @type {any} */ a, /** @type {any} */ b) => a.name.localeCompare(b.name));
  const bad = packages.filter((/** @type {any} */ p) => !isFree(p.license ?? ""));
  if (bad.length) throw new Error(`Not free, or not said: ${bad.map((/** @type {any} */ p) => `${p.name} (${p.license})`).join(", ")}`);
  /** The same text once, with everything it's for. @type {Map<string, string[]>} */
  const texts = new Map();
  for (const p of packages) {
    const dir = path.dirname(p.manifest_path);
    // Also of what a package brings along in a folder of its own, as QuickJS in rquickjs-sys.
    const files = [dir, ...readdirSync(dir, { withFileTypes: true }).filter((d) => d.isDirectory() && !d.name.startsWith(".")).map((d) => path.join(dir, d.name))];
    for (const f of files.flatMap((at) => readdirSync(at).filter((f) => /^(licen[cs]e|copying|notice|copyright)/i.test(f)).map((f) => path.relative(dir, path.join(at, f))))) {
      let text = "";
      try { text = readFileSync(path.join(dir, f), "utf8").replace(/\r\n/g, "\n").trim(); } catch { continue; }
      if (text) texts.set(text, [...(texts.get(text) ?? []), `${p.name} ${p.version}`]);
    }
  }
  const list = packages.map((/** @type {any} */ p) => `${p.name} ${p.version}: ${p.license}${p.repository ? ` (${p.repository})` : ""}`).join("\n");
  const bodies = [...texts].map(([text, who]) => `${"=".repeat(80)}\n${[...new Set(who)].join(", ")}\n${"=".repeat(80)}\n\n${text}`).join("\n\n");
  const own = readFileSync(path.resolve(import.meta.dirname, "..", "LICENSE"), "utf8").trim();
  writeFileSync(file, `Storm Central\n\n${own}\n\nIt contains these packages:\n\n${list}\n\n${bodies}\n`);
  return packages.length;
}

if (process.argv[1] === import.meta.filename) console.log(`${writeLicenses(process.argv[2], process.argv[3])} packages`);
