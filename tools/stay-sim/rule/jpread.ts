import { readFileSync } from "node:fs";
import { App, clock, type How } from "./app";
const BASE = "https://www.data.jma.go.jp/developer/xml/";
const NOW = Date.parse("2026-12-25T12:00:00Z");
const right = readFileSync("src/lib/world/fixtures/jp-storm-surge-level-4.xml", "utf8");
// As a version of ours that misread it would have kept it: one level lower.
const misread = right.replaceAll("レベル４高潮危険警報", "レベル３高潮警報");
let file: string | null = misread, name = "20261225111543_0_VPWW57_014100", asked: string[] = [];
const how: How = async (url) => { if (url.includes("/feed/")) return { body: Buffer.from(`<feed xmlns="x"><entry><id>${BASE}data/${name}.xml</id></entry><entry><id>${BASE}data/20261225010000_0_VPFJ50_010000.xml</id></entry></feed>`), tag: null }; asked.push(url.split("/").at(-1)!); if (!file) throw new Error("timeout"); return { body: Buffer.from(file), tag: null }; };
for (const v of ["branch", "live"] as const) {
  clock.now = NOW; clock.timers = []; file = misread;
  const a = new App(v, "jp", how, 180_000);
  const say = (w: string) => { console.log(v, w, a.tells(clock.now), a.shown(clock.now).map((x) => `${x.names.en} (sent ${x.sent})`), "asked for", asked); asked = []; };
  await a.turn(NOW); say("before the update"); clock.now += 61_000; await a.flush();
  file = right; await a.restart(clock.now); say("the new version starts"); await a.turn(clock.now); say("first round");
  for (let i = 0; i < 300; i++) { clock.now += 180_000; await a.flush(); a.due = { at: 0, failures: 0 }; await a.turn(clock.now); } say("15 h later, without a newer file of this office");
}
