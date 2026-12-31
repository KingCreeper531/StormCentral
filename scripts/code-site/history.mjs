/** What git knows, read in a few passes over the whole history: the files, the changes, and which change touched which file. */
import { execFileSync, spawn } from "node:child_process";
import { RETOLD } from "./words.mjs";

const git = (root, ...args) => execFileSync("git", ["-C", root, ...args], { encoding: "utf8", maxBuffer: 2 ** 30 });

/** The project's own time: every date on the pages is in it. */
const ZONE = "America/New_York";
const day = new Intl.DateTimeFormat("en-US", { timeZone: ZONE, dateStyle: "long" });
const time = new Intl.DateTimeFormat("en-US", { timeZone: ZONE, timeStyle: "short" });
const month = new Intl.DateTimeFormat("en-CA", { timeZone: ZONE, year: "numeric", month: "2-digit" });
export const dayOf = (at) => day.format(at);
export const timeOf = (at) => time.format(at).replace(/\s/g, " ");
export const monthOf = (at) => month.format(at).slice(0, 7);

/**
 * The words of a change as we show them. Lines that are for tools (who else is credited, where a run is) go. A text that is
 * more a note among those who build than news stays in git: only its title is shown then.
 */
const TRAILER = /^\s*(?:co-authored-by|signed-off-by|[\w-]+-session|generated (?:with|by)|reviewed-by)\b.*$/gim;
const INSIDE = /\b(?:claude|anthropic|haiku|sonnet|opus|fable|gpt|qwen|openai|chatgpt|the owner|secrets?|tokens?|api key)\b|\b[A-Z][A-Z0-9]*_[A-Z0-9_]{2,}\b|https?:\/\/|@[\w-]+\.\w/i;
export function wordsOf(subject, body) {
  const number = subject.match(/\(#(\d+)\)\s*$/)?.[1] ?? null;
  if (RETOLD[number]) return { number, title: RETOLD[number], text: "" };
  const title = subject.replace(/(?:\s*\(#\d+\))+\s*$/, "").trim();
  const text = body.replace(TRAILER, "").replace(/\n{3,}/g, "\n\n").trim();
  return { number, title, text: text.length <= 1500 && !INSIDE.test(text) ? text : "" };
}

export function files(root, ref) {
  return git(root, "ls-tree", "-r", "-l", "-z", ref).split("\0").filter(Boolean).flatMap((row) => {
    const [info, path] = row.split("\t");
    const [mode, type, sha, size] = info.split(/\s+/);
    // A link inside the repository or another repository in it has no contents of its own.
    return type === "blob" && mode !== "120000" ? [{ path, sha, size: Number(size) }] : [];
  });
}

/** Every change, the newest first, with its files: { sha, id, number, at, title, text, files: [{ path, add, del }] }. `add` is null for what isn't text. */
export function changes(root, ref) {
  const out = git(root, "log", ref, "--first-parent", "-m", "--no-renames", "--numstat", "-z", "--format=%x01%H%x02%ct%x02%s%x02%b%x02");
  // Only a \x01 before a checksum begins a change, and the files come after the last \x02: a text may have such signs in it.
  return out.split(/\x01(?=[0-9a-f]{40}\x02)/).slice(1).map((row) => {
    const [sha, at, subject, ...more] = row.split("\x02");
    const rest = more.pop() ?? "";
    const body = more.join(" ");
    const words = wordsOf(subject, body);
    const touched = rest.split("\0").map((l) => l.replace(/^\n+/, "")).filter(Boolean).map((l) => {
      const [add, del, path] = l.split("\t");
      return { path, add: add === "-" ? null : Number(add), del: del === "-" ? null : Number(del) };
    });
    return { sha, id: words.number ?? sha.slice(0, 8), at: Number(at) * 1000, ...words, files: touched.filter((f) => f.path) };
  });
}

/** The contents of many files with one git: a Map from each checksum to its bytes. */
export function contents(root, shas) {
  return new Promise((resolve, reject) => {
    const p = spawn("git", ["-C", root, "cat-file", "--batch"], { stdio: ["pipe", "pipe", "inherit"] });
    const parts = [];
    p.stdout.on("data", (d) => parts.push(d));
    p.on("error", reject);
    p.on("close", (code) => {
      if (code) return reject(new Error(`git cat-file ended with ${code}`));
      const all = Buffer.concat(parts);
      const found = new Map();
      for (let i = 0; i < all.length; ) {
        const end = all.indexOf(10, i);
        const [sha, type, size] = all.toString("utf8", i, end).split(" ");
        if (type === "missing") return reject(new Error(`git has no ${sha}`));
        found.set(sha, all.subarray(end + 1, end + 1 + Number(size)));
        i = end + 2 + Number(size);
      }
      resolve(found);
    });
    p.stdin.end(`${shas.join("\n")}\n`);
  });
}

/** What a change did to the files `wanted`, as { path, hunks: [{ at, lines }] }, cut after `most` lines a file and `all` in all. */
export function difference(root, sha, wanted, { most = 300, all = 2000 } = {}) {
  if (!wanted.length) return { files: [], cut: false };
  const raw = git(root, "show", sha, "--first-parent", "-m", "--no-renames", "--format=", "--no-color", "--no-ext-diff", "-U3", "--src-prefix=a/", "--dst-prefix=b/", "--", ...wanted.map((p) => `:(literal)${p}`));
  const found = [];
  let left = all;
  let cut = false;
  for (const part of raw.split(/^diff --git /m).slice(1)) {
    const lines = part.split("\n");
    const first = lines.findIndex((l) => l.startsWith("@@"));
    if (first < 0) continue;
    const name = lines.slice(0, first).find((l) => l.startsWith("+++ b/"))?.slice(6) ?? lines.slice(0, first).find((l) => l.startsWith("--- a/"))?.slice(6);
    const path = name?.replace(/\t$/, "");
    if (!path || !wanted.includes(path)) continue;
    const take = Math.min(most, left);
    const body = lines.slice(first).filter((l) => l !== "" && !l.startsWith("\\"));
    const shown = body.slice(0, take);
    if (body.length > shown.length) cut = true;
    left -= shown.length;
    if (shown.length) found.push({ path, lines: shown, more: body.length - shown.length });
    if (left <= 0) {
      cut = true;
      break;
    }
  }
  return { files: found, cut };
}
