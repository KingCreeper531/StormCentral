import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { App, clock, type How } from "./app";
const BASE = "https://www.data.jma.go.jp/developer/xml/";
const NOW = Date.parse("2026-12-25T12:00:00Z");
const codes = Object.keys((JSON.parse(gunzipSync(readFileSync("src/lib/server/data/japan-areas.json.gz")).toString()) as { areas: object }).areas);
const offices = [...new Set(codes.map((c) => c.slice(0, 2)))];
const xml = (names: string[], areas: string[]) => `<Report><Control><Status>通常</Status></Control><Head><Title>t</Title><ReportDateTime>2026-12-25T20:00:00+09:00</ReportDateTime><InfoType>発表</InfoType><Headline><Text>x</Text></Headline></Head><Body><Warning type="気象警報・注意報（市町村等）">${areas.map((a) => `<Item>${names.length ? names.map((n) => `<Kind><Name>${n}</Name><Status>発表</Status></Kind>`).join("") : "<Kind><Status>発表警報・注意報はなし</Status></Kind>"}<Area><Name>${a}</Name><Code>${a}</Code></Area></Item>`).join("")}</Warning></Body></Report>`;
const MANY = ["暴風警報", "波浪警報", "大雪警報", "暴風雪警報", "雷注意報"], LOW = ["乾燥注意報", "濃霧注意報"];
let later = false;
const how: How = async (url) => {
  if (url.includes("/feed/")) return { body: Buffer.from(`<feed xmlns="x">${offices.flatMap((o) => [`20261225110000_0_VPWW61_${o}0000`, `20261225110000_0_VPWW55_${o}0000`, ...(later ? [`20261225120500_0_VPWW61_${o}0000`] : [])]).map((n) => `<entry><id>${BASE}data/${n}.xml</id></entry>`).join("")}</feed>`), tag: null };
  const [, stamp, kind, o] = /(\d{14})_0_(VPWW\d\d)_(\d\d)0000/.exec(url)!;
  return { body: Buffer.from(xml(kind === "VPWW55" ? LOW : stamp! > "20261225120000" ? [] : MANY, codes.filter((c) => c.startsWith(o!)))), tag: null };
};
for (const v of ["branch", "live"] as const) {
  clock.now = NOW; clock.timers = []; later = false;
  const a = new App(v, "jp", how, 180_000);
  const say = (w: string) => { const s = a.shown(clock.now); console.log(v.padEnd(6), w, a.tells(clock.now), s.length, "warnings,", s.filter((x) => !x.area).length, "without a shape"); };
  await a.turn(NOW); say("a storm over all of Japan      "); clock.now += 61_000; await a.flush();
  await a.restart(clock.now); await a.turn(clock.now); say("after a restart                "); clock.now += 61_000; await a.flush();
  later = true; clock.now += 180_000; a.due = { at: 0, failures: 0 }; await a.turn(clock.now); say("the storm is over, 2 kinds stay");
}
