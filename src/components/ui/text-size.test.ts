import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { expect, it } from "vitest";

const root = path.resolve(import.meta.dirname, "..");
/** Drawn to the size of a map, a chart or a TV picture, or a dense workstation: not reading text. */
const OWN_SIZES = ["broadcast", "charts", "map", "pro"];

it("sizes text and its lines in rem, so they follow the browser's text size", () => {
  const fixed = (readdirSync(root, { recursive: true }) as string[])
    .filter((f) => f.endsWith(".tsx") && !OWN_SIZES.includes(f.split(path.sep)[0]!))
    .flatMap((f) => (readFileSync(path.join(root, f), "utf8").match(/(?:text|leading)-\[[\d.]+px\]/g) ?? []).map((c) => `${f}: ${c}`));
  expect(fixed).toEqual([]);
});

it("lets the lines of the storm list grow with its text", () => {
  // leading-5 is a fixed 20 pixels here (--spacing is in pixels): at twice the text size the lines ran into each other.
  expect(readFileSync(path.join(root, "opening/storm-tracking.tsx"), "utf8").match(/leading-\d+\b/g) ?? []).toEqual([]);
});

it("lets long links and buttons wrap when the text is very large, so the page never gets wider than a phone", () => {
  const kept = ["daily/chapter.tsx", "daily/forecast-source.tsx", "ui/open-meteo-links.tsx", "ui/button.tsx"].flatMap((f) =>
    (readFileSync(path.join(root, f), "utf8").match(/"[^"]*\bwhitespace-nowrap\b[^"]*"/g) ?? []).filter((c) => !c.includes("max-[17rem]:whitespace-normal")).map((c) => `${f}: ${c}`),
  );
  expect(kept).toEqual([]);
});

it("wraps them under a finger whatever the window's width says: its rem hears neither of Android's text size nor of ours", () => {
  // "Enviar una notificación de prueba" made the alerts page 419 px wide on a phone of 360, with the tab bar half off the screen.
  const base = readFileSync(path.join(root, "ui/button.tsx"), "utf8").match(/"inline-flex [^"]*"/)![0].split(/[" ]/);
  expect(base).toEqual(expect.arrayContaining(["max-w-full", "pointer-coarse:h-auto", "pointer-coarse:whitespace-normal"]));
  // As tall as its words, and never less than a finger needs.
  expect(base).toContain("pointer-coarse:min-h-11");
  // A page's title too: "Configuración" at twice the size.
  expect(readFileSync(path.join(root, "ui/section.tsx"), "utf8")).toMatch(/PAGE_TITLE = "min-w-0 break-words /);
});

it("makes a phone's sheet shorter for a warning's bar only where it reaches that: at rest it went down behind the tab bar", () => {
  const sheet = readFileSync(path.join(root, "ui/sheet.tsx"), "utf8");
  expect(sheet).toContain("var(--over-h, 0px) - ${room - full}px - var(--sheet-y, ${rest}px))");
  expect(sheet.match(/--over-h/g)).toHaveLength(1);
});

it("breaks a long word in a switch's name before it pushes the switch off a small phone", () => {
  expect(readFileSync(path.join(root, "ui/toggle.tsx"), "utf8")).toContain('hideLabel ? "sr-only" : "min-w-0 break-words max-[17rem]:hyphens-auto"');
});

it("keeps the button beside a section's heading on the page: its box can't be wider than the section", () => {
  // The button wraps, but only in a box that ends: "Guardar el actual" made the alerts page wider than a small phone.
  expect(readFileSync(path.join(root, "ui/section.tsx"), "utf8")).toContain('{action && <div className="max-w-full shrink-0">');
});

it("keeps a credit's link off the one in the line above it: a finger's tap there opened the wrong site", () => {
  // 12 px letters in 16 px lines, or 13 in 20: more than half a line of padding covers the middle of the next line.
  const padding = readFileSync(path.join(root, "ui/open-meteo-links.tsx"), "utf8").match(/pointer-coarse:py-([\d.]+)/)![1];
  expect(Number(padding) * 4).toBeLessThan(8);
});

it("keeps titles, verdicts and rows on a small phone at twice the text size", () => {
  // "Configuración" and "Vuela con precaución" ran off a 320 px page and made it wider; "Hide these buttons" ran out of
  // its button, "Open radar" out of the map, and a detail's first line was cut in the middle of a word.
  const has = (f: string, c: string) => expect(readFileSync(path.join(root, f), "utf8"), f).toContain(c);
  has("ui/section.tsx", "max-[12rem]:text-[min(1.4375rem,12vw)]");
  has("ui/status.tsx", "whitespace-nowrap max-[17rem]:whitespace-normal");
  // Under a finger wherever the line is full: Android's larger letters, and ours, aren't heard by that rem.
  has("ui/status.tsx", "inline-flex max-w-full ");
  has("ui/status.tsx", "pointer-coarse:whitespace-normal");
  has("settings/addons-panel.tsx", "py-2.5 max-[17rem]:flex-wrap");
  has("daily/radar-bar.tsx", "size-[0.9375rem] max-[12rem]:hidden");
  has("daily/chapter.tsx", "break-words hyphens-auto");
  has("broadcast/one-window.tsx", "@max-[16rem]:text-[17px] @max-[16rem]:leading-[21px]");
  // By the panel's width: on a phone held sideways, or a tablet, the window is wide and the panel isn't.
  has("broadcast/one-window.tsx", "@container absolute z-40");
  // "More" on Radar's time bar brings rows that lie under the sheet: the page moves up to show them.
  has("modes/severe-mode.tsx", 'pressed.current.button.scrollIntoView({ block: "nearest" })');
  has("modes/severe-mode.tsx", "if (barMore && barCovered && !openedNow.current) setRadar({ barMore: false })");
  // The menu of the tools slides down over the sheet: standing on the bar, its first ones were above the screen.
  has("radar/tools-menu-box.tsx", "fixed top-[calc(var(--topbar-h)+var(--over-h,0px)+8px)] right-[max(12px,env(safe-area-inset-right))] bottom-[calc(var(--tabbar-h)+8px)]");
  // A warning's row gives the icon's room to its name: "Advertencia" broke in the middle of the word.
  has("opening/alert-rows.tsx", '<AlertIcon event={row.alert.event} className="size-5 shrink-0 max-[15rem]:hidden" />');
  // The title has its own line, or "Cancel" and "Post" lie over it.
  for (const form of ["community/report-form.tsx", "radar/export-loop-dialog.tsx"]) {
    has(form, "max-[17rem]:h-auto max-[17rem]:grid-cols-2");
    has(form, "max-[17rem]:order-first max-[17rem]:col-span-2");
  }
  has("daily/severe-risk-panel.tsx", "max-[12rem]:text-[min(1.4375rem,11vw)]");
  has("modes/drone-mode.tsx", "bg-surface-3 max-[14rem]:order-last max-[14rem]:col-span-3");
});

it("asks for the window's width in rem everywhere, as the classes do", () => {
  // `md:` is 48rem. Where the scripts and the frame's sizes said 768 px, a tablet or a laptop with twice the text size got
  // neither the rail (hidden below 48rem) nor the tab bar (0 px high from 768 px): no menu at all.
  const src = path.resolve(root, "..");
  const inPixels = (readdirSync(src, { recursive: true }) as string[])
    .filter((f) => /\.(tsx?|css)$/.test(f) && !/\.test\./.test(f))
    .flatMap((f) => (readFileSync(path.join(src, f), "utf8").match(/\((?:min|max)-width: ?(?:640|76[78]|102[34]|1279|1280)(?:\.\d+)?px\)(?! 640px)/g) ?? []).map((c) => `${f}: ${c}`));
  expect(inPixels).toEqual([]);
});

it("keeps a number and its unit on one line: facts stand under each other, and no plain space joins the two", () => {
  for (const f of ["alert-detail", "storm-detail", "tropical-detail", "buoy-detail", "aviation-detail"]) {
    const grids = readFileSync(path.join(root, `radar/${f}.tsx`), "utf8").match(/<dl className="[^"]*"/g) ?? [];
    expect(grids.length, f).toBeGreaterThan(0);
    expect(grids.filter((g) => !g.includes("max-[17rem]:grid-cols-1")), f).toEqual([]);
  }
  const files = (readdirSync(root, { recursive: true }) as string[]).filter((f) => f.endsWith(".tsx"));
  const plain = files.flatMap((f) => (readFileSync(path.join(root, f), "utf8").match(/\} (?:mph|km\/h|m\/s|kt|kn|mi|km|mm|inHg|hPa|dBZ|µg\/m³)[²`<]/g) ?? []).map((m) => `${f}: ${m}`));
  expect(plain).toEqual([]);
});

it("has the question where somebody lives wait for an open warning and for the open list of them", () => {
  expect(readFileSync(path.join(root, "radar/alert-detail.tsx"), "utf8")).toContain("<div {...WARNING_LINE}");
  expect(readFileSync(path.join(root, "radar/radar-phone.tsx"), "utf8")).toContain('tab === "alerts" && detent !== "peek" && d.alerts.ranked.length > 0 && WARNING_LINE');
});

it("says whose words a story is in full, on a second line where it has to", () => {
  // Beside a picture on a small phone "NWS Newport/Morehead City, NC" ended in dots, with very large text everywhere.
  for (const f of ["news/news-list.tsx", "news/news-reader.tsx"]) expect(readFileSync(path.join(root, f), "utf8"), f).not.toContain("truncate");
});

it("lets the word beside a heading take a second line when it's wider than the page", () => {
  // "Red de observadores" in one line made all of Daily wider than a small phone, and cut a warning off at its edge.
  const link = /HEAD_LINK = "([^"]*)"/.exec(readFileSync(path.join(root, "daily/chapter.tsx"), "utf8"))![1]!.split(" ");
  expect(link).toEqual(expect.arrayContaining(["max-w-full", "shrink-0"]));
  expect(link).not.toContain("whitespace-nowrap");
  // "Notas del pronosticador", a folded part's heading, did the same.
  expect(readFileSync(path.join(root, "daily/chapter.tsx"), "utf8")).toMatch(/<PlainHeading className="[^"]*\bbreak-words\b[^"]*">\{title\}/);
});

it("ends a card on Radar's map above the open panel", () => {
  expect(readFileSync(path.join(root, "map/layers/water-card.tsx"), "utf8")).toContain("max-h-[calc(100%-var(--slab-h,0px)-var(--sheet-over,0px)-20px)]");
  expect(readFileSync(path.join(root, "modes/severe-mode.tsx"), "utf8")).toContain('"--sheet-over": `${sheetOver}px`');
});

it("lets the small captions grow with the text around them", () => {
  // Fixed at 12 px, they were half as tall as the lines under them at twice the text size.
  expect(readFileSync(path.join(root, "../app/globals.css"), "utf8")).toMatch(/@utility label \{\s*font-size: 0\.75rem;\s*line-height: 1rem;/);
});

it("keeps an opened warning's X in reach, and gives the lines under it the whole width when the text is very large", () => {
  const sheet = readFileSync(path.join(root, "opening/warning-sheets.tsx"), "utf8");
  // With no height for a title that stays, the whole sheet scrolls, and took the X with it: up to twelve screens back to it.
  expect(sheet).toMatch(/className="sticky top-0 z-10 [^"]*\bh-0\b[^"]*">\s*<IconButton label=\{t\("Close"\)\}/);
  expect(sheet).toContain('className="min-w-0 flex-1 min-[17rem]:pr-9 pointer-coarse:min-[17rem]:pr-11"');
  // An X of 88 px was a quarter of a small phone.
  expect(sheet).toMatch(/sticky top-0 [^"]*\[--spacing:min\(0\.25rem,6px\)\]/);
});

it("keeps a storm report's facts whole, and the tabs their room beside the play button, when the text is very large", () => {
  // Two columns wide in a grid of one makes a second one: "43 mp / h" and "Red de est / aciones" stood in half the width.
  for (const f of ["radar/storm-detail.tsx", "radar/buoy-detail.tsx"]) expect(readFileSync(path.join(root, f), "utf8"), f).not.toContain("col-span-2");
  // At 88 px it covered half of the tabs.
  expect(readFileSync(path.join(root, "radar/radar-phone.tsx"), "utf8")).toContain('"ml-auto flex shrink-0 items-center gap-2 pr-1.5 [--spacing:4px]"');
});
