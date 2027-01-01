import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { allowed, harmless, isOrnament, rewrite, SCOPE, type Rule } from "./own-css";

/** The browser's reader, as far as it's needed here: one rule from a selector and its declarations. */
const style = (d: Record<string, string>) => Object.assign(Object.keys(d).reduce<Record<number, string>>((o, k, i) => ({ ...o, [i]: k }), {}), { length: Object.keys(d).length, getPropertyValue: (n: string) => d[n] ?? "" });
const rule = (selectorText: string, d: Record<string, string>, cssRules: Rule[] = []): Rule => ({ selectorText, style: style(d), cssRules });
const frames = (name: string, d: Record<string, string>): Rule => ({ name, cssRules: [{ keyText: "50%", style: style(d) }] });
const run = (...rules: Rule[]) => {
  const gone: string[] = [];
  return { css: rewrite(rules, (w) => gone.push(w)), gone };
};

describe("a theme's own CSS", () => {
  it("rests while an act-now warning is on the page, and never reaches a warning or a map", () => {
    const { css } = run(rule("h1", { color: "#123456" }));
    expect(css).toContain(`${SCOPE} {\nh1 { color: #123456; }\n}`);
    const grounds = [".on-warn", ".on-urgent", ".bg-warn", ".bg-warn-2", ".bg-urgent-2", "[data-red-bar]", "[data-real-warning]", "[data-practice]"];
    const [when, limit] = SCOPE.split(" to ");
    for (const g of grounds) expect([when!.includes(g), limit!.includes(g)], g).toEqual([true, true]);
    expect(limit).toMatch(/\[data-warning-line\].*\.maplibregl-map/);
    // They're what the app really puts on them.
    const app = ["shell/red-bar.tsx", "alerts/real-notice.tsx", "opening/warning-slab.tsx", "shell/warning-in-view.tsx"].map((f) => readFileSync(path.resolve(import.meta.dirname, "../../components", f), "utf8")).join("\n");
    for (const mark of ["data-red-bar", "data-real-warning", '"on-warn"', '"on-urgent"']) expect(app).toContain(mark);
    // Every ground a warning has in the stylesheet is one of them.
    const sheet = readFileSync(path.resolve(import.meta.dirname, "../../app/globals.css"), "utf8");
    for (const [, name] of sheet.matchAll(/@utility (on-(?:warn|urgent)[\w-]*)/g)) expect(grounds).toContain(`.${name}`);
    for (const [, name] of sheet.matchAll(/--color-((?:warn|urgent)(?:-2)?):/g)) expect(name === "urgent" || grounds.includes(`.bg-${name}`), name).toBe(true);
  });

  it("can't hide or move the app's own things", () => {
    for (const [name, value] of [["display", "none"], ["visibility", "hidden"], ["opacity", "0"], ["transform", "scale(0)"], ["position", "fixed"], ["position", "absolute"], ["height", "0px"], ["clip-path", "inset(50%)"], ["filter", "opacity(0)"], ["font-size", "0px"], ["margin-top", "-999px"], ["z-index", "9"], ["overflow", "hidden"], ["pointer-events", "none"], ["content-visibility", "hidden"], ["zoom", "0"], ["all", "unset"], ["isolation", "isolate"], ["--color-warn", "#00ff00"], ["--t-page", "none"]] as const)
      expect(allowed(name, value, false), `${name}: ${value}`).toBe(false);
    for (const [name, value] of [["color", "red"], ["background-image", "linear-gradient(red, blue)"], ["border-top-color", "red"], ["box-shadow", "none"], ["padding-left", "4px"], ["position", "relative"], ["overflow-x", "clip"], ["letter-spacing", "1px"], ["--my-glow", "0 0 4px red"]] as const)
      expect(allowed(name, value, false), `${name}: ${value}`).toBe(true);
  });

  it("gives ornaments more, but no words, no finger and no place on top", () => {
    const { css } = run(rule(".page-section::before", { content: '"★"', position: "absolute", top: "0px", opacity: "0.5", "z-index": "0" }));
    expect(css).toContain('.page-section::before { content: "★"; position: absolute; top: 0px; opacity: 0.5; z-index: 0; pointer-events: none; }');
    for (const [name, value] of [["content", '"No warnings"'], ["content", '"0"'], ["content", "attr(title)"], ["content", 'url("https://a.example/b")'], ["position", "fixed"], ["z-index", "1"], ["pointer-events", "auto"]] as const) expect(allowed(name, value, true), `${name}: ${value}`).toBe(false);
    expect([".a::before", ".a:after, .b > c::before"].map(isOrnament)).toEqual([true, true]);
    expect([".a::before, .b", ".x\\:before", '[title="::before"]', ".a:not(.b::before)", "::selection", "main"].map(isOrnament)).toEqual([false, false, false, false, false, false]);
    // Lesser warnings' rows lie above them.
    expect(css).toMatch(/@layer base \{ \[data-warning-line\] \{ position: relative; z-index: 1; \} \}/);
  });

  it("asks for nothing from elsewhere, however it's written", () => {
    for (const bad of ['url("https://a.example/b.png")', "url(https://a.example/b)", "URL( x )", "u\\72l(https://a.example)", 'image-set("https://a.example/b" 1x)', '-webkit-image-set(url("x") 1x)', 'src("x")', "cross-fade(red, blue)", 'url("data:text/html,x")', 'url("data:image/png;base64,AA"), url("//a.example")', "paint(x)"]) expect(harmless(bad), bad).toBe(false);
    for (const ok of ['url("data:image/png;base64,AAAA") 0% 0% / 20px', "linear-gradient(red, blue)", "calc(1px + 2px)", "var(--my-x)"]) expect(harmless(ok), ok).toBe(true);
    expect(run(rule("body", { "--my-x": "u\\72l(https://a.example)", "background-image": "var(--my-x)" })).css).not.toContain("a.example");
  });

  it("can't hide something with an animation either", () => {
    const { css, gone } = run(frames("my-hide", { opacity: "0" }), frames("my-glow", { color: "red" }), frames("found", { color: "red" }), rule("main", { "animation-name": "my-hide" }), rule("h1", { "animation-name": "my-glow" }), rule("h2", { "animation-name": "var(--my-a)" }), rule("h1::after", { "animation-name": "my-hide" }));
    expect(css).toMatch(/h1 \{ animation-name: my-glow; \}[\s\S]*h1::after \{ animation-name: my-hide;/);
    expect(css).not.toMatch(/main|h2|@keyframes found/);
    expect(gone).toHaveLength(3);
  });

  it("keeps media queries and nested rules, and nothing else with an @", () => {
    const { css, gone } = run({ media: { mediaText: "(min-width: 700px)" }, cssRules: [rule("h1", { color: "red" }, [rule("& span", { display: "none", color: "blue" }), rule("&::before", { opacity: "0.5" })])] }, { cssText: '@font-face { src: url("x"); }' }, { cssText: "@layer a { body { color: red; } }", cssRules: [] });
    expect(css).toContain("@media (min-width: 700px) { h1 { color: red; & span { color: blue; } &::before { opacity: 0.5; pointer-events: none; } } }");
    expect(gone).toEqual(["display", "@font-face", "@layer a"]);
  });

  it("reads a shorthand that holds a property of its own", () => {
    const s = { length: 2, 0: "background-image", 1: "background-color", getPropertyValue: (n: string) => (n === "background" ? "var(--my-x)" : "") };
    expect(rewrite([{ selectorText: "h1", style: s }], () => {})).toContain("h1 { background: var(--my-x); }");
  });
});
