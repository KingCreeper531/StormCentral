import { readFileSync } from "node:fs";
import { App, clock, type How } from "./app";
const BASE = "https://www.data.jma.go.jp/developer/xml/";
const l4 = readFileSync("src/lib/world/fixtures/jp-storm-surge-level-4.xml", "utf8");
const how: How = async (url) => { if (url.includes("/feed/")) return { body: Buffer.from(`<feed xmlns="x">${["20261225112500_0_VPWW57_014100", "20261225111543_0_VPWW57_014100", "20261225010000_0_VPFJ50_010000"].map((n) => `<entry><id>${BASE}data/${n}.xml</id></entry>`).join("")}</feed>`), tag: null }; if (url.includes("112500")) throw new Error("timeout"); return { body: Buffer.from(l4), tag: null }; };
for (const v of ["branch", "live"] as const) { clock.now = Date.parse("2026-12-25T12:00:00Z"); clock.timers = []; const a = new App(v, "jp", how, 180_000); for (let i = 0; i < 20; i++) { a.due = { at: 0, failures: 0 }; await a.turn(clock.now); clock.now += 180_000; } console.log(v, "start with 11:15 (Level 4, answers) and 11:25 (doesn't answer), 1 h of rounds:", a.tells(clock.now), a.shown(clock.now).map((x) => x.names.en)); }
