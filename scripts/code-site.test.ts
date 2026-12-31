import { spawnSync } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import { answer } from "../src/lib/stormy/try/worker";
// @ts-expect-error plain JavaScript, run without the project's packages
import { wordsOf } from "./code-site/history.mjs";
// @ts-expect-error the same
import { index, wordsIn } from "./code-site/search-index.mjs";
// @ts-expect-error the same
import { esc, highlight, languageOf, markdown, opening } from "./code-site/text.mjs";
// @ts-expect-error the same
import { EXPLAINED, FOLDERS, HELD_BACK, PARTS, POINTS, PROGRAMS, RETOLD, TEXTS, TITLES } from "./code-site/words.mjs";
// @ts-expect-error the same
import { WORKER, worker } from "./code-try.mjs";
// @ts-expect-error the same
import { newest } from "../website/functions/api/latest.js";

const ROOT = path.join(import.meta.dirname, "..");
const read = (f: string) => readFileSync(path.join(ROOT, f), "utf8");
const plain = (html: string) => html.replace(/<\/?i(?: class="[a-z]")?>/g, "").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, "&");

describe("the reports form's check against spam", () => {
  // The page's half (reports.js) is one file for the browser, so its function is taken out by its text.
  const source = /  async function solve\(print\) \{\n[\s\S]*?\n  \}\n/.exec(read("scripts/code-site/reports.js"))![0];
  const solve = new Function(`return ${source}`)() as (print: string) => Promise<string>;
  it("solves what our server asks for", async () => {
    for (let i = 0; i < 3; i++) {
      const print = randomBytes(16).toString("hex");
      const [said, ...found] = (await solve(print)).split(".");
      expect([said, found.length]).toEqual([print, 8]);
      found.forEach((n, p) => expect(createHash("sha256").update(`${print}:${p}:${n}`).digest().readUInt16BE(0)).toBe(0));
    }
  }, 60_000);
});

describe("code with colors", () => {
  it.each(["src/lib/storm-eta.ts", "src/components/radar/reading-line.tsx", "website/index.html", "vps/setup.sh", ".github/workflows/release.yml", "src/lib/stormy/kernels/dealias.stormy", "scripts/build-places.py", "README.md", "android/app/src/main/java/io/github/kingcreeper531/stormcentral/AppUpdater.java"])("%s comes out as it went in, with no tag of its own", (f) => {
    const source = read(f);
    const lines: string[] = highlight(source, languageOf(f));
    for (const l of lines) expect(l.replace(/<\/?i(?: class="[a-z]")?>/g, "")).not.toMatch(/[<>]/);
    expect(lines.map(plain).join("\n")).toBe(source.replace(/\n$/, ""));
  });

  it("shows a script in a file as text", () => {
    expect(highlight(`const a = "</code><script>alert(1)</script>";`, "js")[0]).not.toContain("<script");
    expect(esc(`"><img onerror='x'>`)).toBe("&quot;&gt;&lt;img onerror=&#39;x&#39;&gt;");
  });

  it("knows what a file says about itself", () => {
    expect(opening("/**\n * Reads the radar's own files.\n *\n * More.\n */\nexport {}", "js")).toBe("Reads the radar's own files.");
    expect(opening("/* eslint-disable */\nlet a", "js")).toBe("");
  });
});

describe("our longer texts", () => {
  const link = (to: string) => (/^https:/.test(to) ? to : null);
  it("makes no tag, script or address that isn't ours", () => {
    const { html } = markdown('# <img src=x onerror=alert(1)>\n\n<script>alert(1)</script> [a](javascript:alert(1)) [b](https://example.com/"onmouseover="x) `<b>`\n\n| <i>a</i> | b |\n|---|---|\n| <script> | 2 |\n', { link });
    expect(html).not.toMatch(/<(?:script|img|b>|i>)/);
    expect(html).not.toContain("javascript:");
    expect(html).not.toMatch(/"onmouseover/);
    // A link inside an address: put back there, its quotes would end the address and what follows would be the page's own.
    const nested = markdown('<https://x.com/[a](https://y.com/autofocus/onfocus=alert(1)//)> [b](https://x.com/`c`d) ![e](https://x.com/[f](https://y.com/g))', { link: (to: string) => to }).html;
    expect(nested).not.toMatch(/href="[^"]*</);
    expect(nested.replace(/<a href="[^"<>]*">|<\/a>|<\/?(?:p|code)>/g, "")).not.toMatch(/[<>]/);
  });
  it("keeps lists in lists, tables and links in bold", () => {
    const { html, heads } = markdown("## Two\n\n- a\n  - **[b](https://example.com)**\n- c\n\n1. one\n2. two\n", { link });
    expect(html).toBe('<h2 id="two">Two</h2><ul><li>a<ul><li><strong><a href="https://example.com">b</a></strong></li></ul></li><li>c</li></ul><ol><li>one</li><li>two</li></ol>');
    expect(heads).toHaveLength(1);
  });
});

describe("the words of a change", () => {
  it("leaves out who is credited by a tool, and a text that is for those who build", () => {
    expect(wordsOf("Snow is snow (#510)", "Plain words.\n\nCo-authored-by: a <a@b.c>")).toEqual({ number: "510", title: "Snow is snow", text: "Plain words." });
    expect(wordsOf("A title", "Uses the DISPATCH_TOKEN.").text).toBe("");
    expect(wordsOf("A title", "As the owner asked.").text).toBe("");
    expect(wordsOf("A title", "The address is a build setting (NEXT_PUBLIC_PLACE).").text).toBe("");
    expect(wordsOf("The map stays (#366) (#366)", "")).toEqual({ number: "366", title: "The map stays", text: "" });
  });

  it("tells a change again whose title names a person or a tool", () => {
    for (const [number, title] of Object.entries(RETOLD)) expect(wordsOf(`Somebody by name (#${number})`, "Their text.")).toEqual({ number, title, text: "" });
  });

  it("shows no change line by line that is in a document or in a file that's gone", () => {
    const build = read("scripts/code-site/build.mjs");
    expect(build).toContain("const GONE = (p) => !has.has(p) || /\\.md$/i.test(p);");
    expect(build).toContain("TEXT.test(f.path) && !HELD_BACK.test(f.path) &&");
    expect(build).toContain("f.add !== null && !GONE(f.path) &&");
    const held = ["src/lib/auth", "src/lib/server", "src/lib/automod"].flatMap((d) => readdirSync(path.join(ROOT, d)).map((f) => `${d}/${f}`)).filter((f) => HELD_BACK.test(f));
    expect(held).toEqual(expect.arrayContaining(["src/lib/auth/session.ts", "src/lib/server/roles.test.ts", "src/lib/server/warngen-repo.test.ts", "src/lib/automod/examples.ts", "src/lib/automod/examples-unseen.ts"]));
  });
});

describe("what we wrote about the files", () => {
  it("names only files and folders that are there", () => {
    for (const [p] of PARTS) expect(existsSync(path.join(ROOT, p)), p).toBe(true);
    for (const p of [...Object.keys(FOLDERS), ...Object.keys(TITLES), ...POINTS.map((x: string[]) => x[4]!), ...TEXTS.map((x: string[]) => x[1]!)]) expect(existsSync(path.join(ROOT, p)), p).toBe(true);
    const kernels = readdirSync(path.join(ROOT, "src/lib/stormy/kernels")).filter((f) => f.endsWith(".stormy")).map((f) => f.replace(".stormy", ""));
    expect(Object.keys(PROGRAMS).sort()).toEqual(kernels.sort());
  });

  it.each(Object.keys(EXPLAINED))("explains %s beside the lines it means", (f) => {
    const lines = read(f).split("\n");
    const at = EXPLAINED[f].parts.map((p: { from: string }) => lines.findIndex((l) => l.startsWith(p.from)));
    expect(at[0]).toBe(0);
    expect([...at].sort((a: number, b: number) => a - b)).toEqual(at);
    expect(new Set(at).size).toBe(at.length);
  });

  it("the shares told of the debris program are the ones it has", () => {
    const source = read("src/lib/stormy/kernels/debris.stormy");
    for (const share of ["0.3 * ramp(dbz", "0.4 * trapezoid(c,", "0.2 * trapezoid(db", "0.06 * ramp(abs(n)", "0.04 * ramp(w"]) expect(source).toContain(share);
  });
});

describe("the search in the code", () => {
  it("finds a word inside a longer name", () => {
    expect([...wordsIn("const tornadoWarning = NWS_LIST")]).toEqual(expect.arrayContaining(["tornadowarning", "tornado", "warning", "nws_list", "list"]));
    expect([...wordsIn("Lluvia mañana, qué")]).toEqual(["lluvia", "manana", "que"]);
  });
  it("packs every word under the start of its name", () => {
    const { shards } = index(new Map([["a.ts", "tornado\nto top"], ["b.ts", "x\ntornado"]]));
    expect(shards.get("to")).toEqual({ p: ["a.ts", "b.ts"], w: { top: [1, 0, 2], tornado: [2, 0, 1, 1, 2] } });
  });
});

describe("trying Stormy", () => {
  const debris = read("src/lib/stormy/kernels/debris.stormy");
  it("runs the app's own program on one place", () => {
    expect(answer({ source: debris, values: { echo: 42, cc: 0.87, zdr: 0.5, nrot: 1, spread: 6 } })).toMatchObject({ name: "probability", results: [{ name: "to", unit: "percent", value: expect.closeTo(83.571, 2) }] });
  });
  it("asks for the numbers it needs, and says what is wrong", () => {
    expect(answer({ source: debris, values: {} })).toMatchObject({ need: true, params: [{ name: "echo", unit: "dBZ" }, {}, {}, {}, {}] });
    expect(answer({ source: "export fn a(x: f64 kt) -> f64 mps { return x }", values: { x: 1 } })).toMatchObject({ error: expect.stringContaining("to mps") });
    expect(answer({ source: "fn a() {}", values: {} })).toMatchObject({ error: expect.stringContaining("export fn") });
  });
  it("website/code-try.js is up to date (npm run code:try)", async () => {
    expect(readFileSync(WORKER, "utf8")).toBe(await worker());
  });
});

describe("the newest version for the download buttons", () => {
  const assets = [{ name: "StormCentral-1.2.3.apk", size: 5, browser_download_url: "https://evil.example/x.apk" }, { name: "other.exe", size: 1 }];
  it("takes GitHub's list, and only our own files at our own address", async () => {
    const rel = await newest(async () => Response.json({ tag_name: "v1.2.3", assets }));
    expect(rel.assets).toEqual([{ name: "StormCentral-1.2.3.apk", size: 5, browser_download_url: "https://github.com/KingCreeper531/StormCentral/releases/download/v1.2.3/StormCentral-1.2.3.apk" }]);
  });
  it("goes the other way when GitHub's API has had enough", async () => {
    const ask = vi.fn(async (url: string) => {
      if (url.includes("api.github.com")) return new Response("", { status: 403 });
      if (url.endsWith("/latest")) return new Response(null, { status: 302, headers: { Location: "https://github.com/KingCreeper531/StormCentral/releases/tag/v1.2.3" } });
      return new Response(null, { status: url.endsWith(".dmg") ? 404 : 302 });
    });
    const rel = await newest(ask);
    expect(rel.tag_name).toBe("v1.2.3");
    expect(rel.assets).toHaveLength(6);
    expect(rel.assets.every((a: { size: null }) => a.size === null)).toBe(true);
  });
  it("says nothing when nobody answers", async () => {
    expect(await newest(async () => Promise.reject(new Error("no line")))).toBeNull();
  });
});

describe("the website's links", () => {
  const pages = readdirSync(path.join(ROOT, "website")).filter((f) => f.endsWith(".html"));
  it("lead to our own code pages, not to GitHub, but for the folders that prove a discovery and, until we have a page for it, where people suggest one", () => {
    for (const f of pages) for (const [to] of read(`website/${f}`).matchAll(/https:\/\/github\.com\/KingCreeper531[^"\s]*/g)) expect(`${f} ${to}`).toMatch(/^discoveries\.html .*\/(?:issues$|(?:tree|blob)\/[\w-]+\/research\/)/);
  });
  it("ask no other site for the downloads", () => {
    expect(read("website/main.js")).not.toContain("api.github.com");
    for (const f of ["website/_headers", "website/vercel.json"]) expect(read(f)).not.toContain("api.github.com");
  });
  it("what is made for the code pages is never committed", () => {
    expect(read(".gitignore")).toContain("/website/code/");
  });
});

describe("while Cloudflare builds the website", () => {
  /** The script in a small repository of its own, with a stand-in for the generator. */
  const build = (o: { node: string; live?: string; shallow?: boolean; noGit?: boolean }) => {
    const dir = mkdtempSync(path.join(tmpdir(), "code-site-"));
    try {
      const run = (cmd: string, args: string[], cwd = dir, env: Record<string, string> = {}) => spawnSync(cmd, args, { cwd, encoding: "utf8", env: { ...process.env, GIT_CONFIG_GLOBAL: "/dev/null", ...env } });
      const repo = path.join(dir, "repo");
      mkdirSync(path.join(repo, "website"), { recursive: true });
      cpSync(path.join(ROOT, "scripts/code-site"), path.join(repo, "scripts/code-site"), { recursive: true });
      writeFileSync(path.join(repo, "scripts/code-site/build.mjs"), o.node);
      writeFileSync(path.join(repo, "website/index.html"), "hi");
      const git = (...a: string[]) => run("git", ["-c", "user.name=a", "-c", "user.email=a@example.com", ...a], repo);
      git("init", "-q", "-b", "main");
      git("add", "-A");
      git("commit", "-q", "-m", "one");
      git("commit", "-q", "--allow-empty", "-m", "two");
      const site = git("rev-parse", "HEAD:website").stdout.trim();
      let at = repo;
      if (o.shallow) {
        at = path.join(dir, "copy");
        run("git", ["clone", "-q", "--depth", "1", `file://${repo}`, at]);
      }
      if (o.noGit) rmSync(path.join(at, ".git"), { recursive: true });
      const live = path.join(dir, "live.txt");
      if (o.live !== undefined) writeFileSync(live, o.live === "same" ? `${site}\n` : o.live);
      const r = run("bash", ["../scripts/code-site/cloudflare.sh"], path.join(at, "website"), { CODE_REPO: `file://${repo}`, CODE_LIVE: `file://${live}`, CODE_LONGEST: "2" });
      const file = (f: string) => (existsSync(path.join(at, "website/code", f)) ? readFileSync(path.join(at, "website/code", f), "utf8") : null);
      return { code: r.status, out: r.stdout + r.stderr, site, index: file("index.html"), mark: file("website.txt"), versions: file("versions/index.html"), half: file("half.html"), changes: run("git", ["rev-list", "--count", "HEAD"], at).stdout.trim() };
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  };
  const GOOD = 'import { mkdirSync, writeFileSync } from "node:fs"; mkdirSync("website/code", { recursive: true }); writeFileSync("website/code/index.html", "made");';
  const BAD = 'import { mkdirSync, writeFileSync } from "node:fs"; mkdirSync("website/code", { recursive: true }); writeFileSync("website/code/half.html", "x"); throw new Error("no");';

  it("makes the pages, with the whole history also from a copy that has only the newest change", () => {
    const r = build({ node: GOOD, shallow: true });
    expect(r).toMatchObject({ code: 0, index: "made", mark: `${r.site}\n`, changes: "2" });
  });
  it("lets the website out without them when it has changed, or nobody can say what is up", () => {
    for (const live of ["0123456789abcdef", undefined]) {
      const r = build({ node: BAD, live });
      expect(r).toMatchObject({ code: 0, half: null, mark: "none\n" });
      expect(r.index).toContain("will be back soon");
      expect(r.versions).toContain("releases/latest");
    }
  });
  it("fails when only the code pages would have changed: those of before stay up", () => {
    expect(build({ node: BAD, live: "same" })).toMatchObject({ code: 1, index: null });
  });
  it("doesn't wait for one that never ends", () => {
    expect(build({ node: "setInterval(() => {}, 1000)" })).toMatchObject({ code: 0, mark: "none\n" });
  });
  it("lets the website out when git gives no answer: nothing known is never the same as nothing there", () => {
    for (const live of [undefined, "", "same"]) expect(build({ node: BAD, live, noGit: true }), String(live)).toMatchObject({ code: 0, mark: "none\n" });
  });
});

describe("the website's security rules", () => {
  it("let only the Reports pages ask the app, only their form load Cloudflare's check, and neither run what's written into them", () => {
    const [before, reports, form] = read("website/_headers").split(/^\/code\/reports\/(?:\*|new\/)$/m);
    // The rule for all pages. (The page for when our server is down has its own, and asks the app whether it's back.)
    const everywhere = before!.split("\n/assets/*")[0];
    expect(everywhere).toContain("Content-Security-Policy: default-src 'self'");
    expect(everywhere).not.toMatch(/app\.stormcentralwx\.com|challenges\.cloudflare\.com/);
    for (const rules of [reports!, form!]) {
      expect(rules).toMatch(/^\n {2}! Content-Security-Policy\n {2}Content-Security-Policy: default-src 'none'; script-src 'self' 'inline-speculation-rules'[ ;].*connect-src 'self' https:\/\/app\.stormcentralwx\.com;.*frame-ancestors 'none'; base-uri 'none'/);
      expect(rules).not.toMatch(/script-src[^;]*unsafe|https:(?!\/\/(?:app\.stormcentralwx|challenges\.cloudflare)\.com)/);
    }
    expect(reports).not.toContain("challenges.cloudflare.com");
    expect(form).toMatch(/script-src 'self' 'inline-speculation-rules' https:\/\/challenges\.cloudflare\.com;.*frame-src https:\/\/challenges\.cloudflare\.com;/);
  });
});
