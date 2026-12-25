/* eslint-disable @typescript-eslint/no-explicit-any, @typescript-eslint/no-require-imports -- a tool that reads old bulletins, not part of the app */
/** In a browser: what one new list of warnings costs a page, with the day's busiest minute put together until there are over 300. Built and run by speed.js. */
import { normalizeAlerts } from "../../src/lib/alerts";
import { broadcastWarnings } from "../../src/lib/broadcast/warnings";
import { translator } from "../../src/lib/i18n/core";
import { openingState } from "../../src/lib/opening";
import { byDanger } from "../../src/lib/warning-advice";
import { UNIT_PRESETS } from "../../src/lib/weather/units";
const { now, features } = await (await fetch("/speed.json")).json(), place = { lat: 33.2, lon: -87.55, name: "Tuscaloosa, AL" }, t = translator("en");
const inside = normalizeAlerts(features, now).slice(0, 3);
const step = () => { const a = performance.now(), all = normalizeAlerts(features, now), b = performance.now(); openingState({ place, local: inside, national: all, country: { at: now, whole: true }, unknown: false, checkedAt: now } as any, { t, units: UNIT_PRESETS.imperial, now, timeZone: "America/Chicago" } as any); const c = performance.now(); broadcastWarnings(all, now); [...all].sort(byDanger); return [b - a, c - b, performance.now() - c, all.length]; };
const runs = Array.from({ length: 15 }, step), mid = (i: number) => +runs.map((r) => r[i]!).sort((x, y) => x - y)[7]!.toFixed(1), most = (i: number) => +Math.max(...runs.map((r) => r[i]!)).toFixed(1);
const heap = () => Math.round((performance as any).memory.usedJSHeapSize / 1e6), before = heap(); for (let k = 0; k < 100; k++) step();
(window as any).said = { warnings: runs[0]![3], "read, page's words, lists (ms, middle)": [0, 1, 2].map(mid), "first or slowest": [0, 1, 2].map(most), "heap MB before and after 100 more": [before, heap()] }; document.title = "done";
