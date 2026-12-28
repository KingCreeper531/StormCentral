/** The lifeboat page (page.html beside this; `npm run lifeboat` makes website/lifeboat.html of both). No framework: it has to open on an old phone over a bad line. */
import "./old-phones";
import { alertCategory } from "../lib/alerts";
import type { WeatherAlert } from "../lib/api/types";
import { trueNow } from "../lib/feeds/true-time";
import { addWords, translator } from "../lib/i18n/core";
import { headlineOf } from "../lib/statement-headline";
import { zoneInUS } from "../lib/us-clocks";
import { US_STATES } from "../lib/us-states";
import { actionFor, BOTH_ADVICE, bothDangers, creditLine, inEnglish, isFlooding, shortInstruction, slabLevel, stepsFor, warningKind } from "../lib/warning-advice";
import { untilIn } from "../lib/weather/view";
import { AGAIN_MS, ask, countiesUrl, COUNTY, EVERY_MS, floodMeans, groups, isDue, isSpot, nameOf, NotCovered, radarPicture, ROUGH_M, untilOf, wordOf, type Answer, type Where } from "./ask";

declare const __SPANISH__: Record<string, string>;
addWords("es", __SPANISH__);

const APP = "https://app.stormcentralwx.com";
const KEPT = "stormcentral:lifeboat";

const lang = /^es\b/i.test(navigator.language || "") ? "es" : "en";
const t = translator(lang);
document.documentElement.lang = lang;

type Child = Node | string | null | false | undefined;
function el(tag: string, props: Record<string, string> = {}, ...children: Child[]): HTMLElement {
  const e = document.createElement(tag);
  for (const k of Object.keys(props)) e.setAttribute(k, props[k]!);
  for (const c of children) if (c) e.appendChild(typeof c === "string" ? document.createTextNode(c) : c);
  return e;
}
const $ = (id: string) => document.getElementById(id)!;
/** Leaves alone what's the same: all is looked at again every few seconds, and nobody should lose their place on a link by it. */
function put(id: string, ...children: Child[]) {
  const box = $(id);
  const made = el("div", {}, ...children);
  if (made.innerHTML === box.innerHTML) return;
  while (box.firstChild) box.removeChild(box.firstChild);
  while (made.firstChild) box.appendChild(made.firstChild);
}

const read = (): string => {
  try {
    return localStorage.getItem(KEPT) || "";
  } catch {
    return "";
  }
};
const keep = (what: string) => {
  try {
    localStorage.setItem(KEPT, what);
  } catch {
    /* A browser that keeps nothing: the place is asked for the next time. */
  }
};

let where: Where | null = null;
/** Whether it's where this phone is. A place the app handed over may be a saved town. */
let own = false;
let near = "";
let answer: Answer | null = null;
let failed = 0;
let abroad = false;
let turn = 0;
let next = 0;
let middle: { lat: number; lon: number } | null = null;
let watching = 0;
/** The alerts on the page. */
let drawn = "";

const placeName = () => (!where ? "" : isSpot(where) ? near : `${where.name}, ${where.county.slice(0, 2)}`);
const zone = undefined as unknown as Parameters<typeof untilIn>[0];
const clock = (at: number) => untilIn(zone, at, trueNow(), t);
const at = (time: number) => (lang === "es" ? `a ${clock(time)}` : clock(time)).replace(/^a el /, "el ");
const outside = (href: string, label: string, kind = "") => el("a", { href, rel: "noopener", ...(kind && { class: kind }) }, label);
const weatherGov = () => {
  const spot = where && isSpot(where) ? where : middle;
  return spot ? `https://forecast.weather.gov/MapClick.php?lat=${spot.lat.toFixed(3)}&lon=${spot.lon.toFixed(3)}` : "https://www.weather.gov/alerts";
};

const means = (a: WeatherAlert) => floodMeans(a, trueNow(), t);
/** By the place's own clock where it's known, and named where this phone's shows another. Its own office may be an hour away. */
const until = (a: WeatherAlert) => {
  const spot = where && isSpot(where) ? where : middle;
  return untilOf(a, spot ? zoneInUS(spot) : zone, trueNow(), t);
};
const english = (a: WeatherAlert): Record<string, string> => (inEnglish(a, t) ? { lang: "en" } : {});
const official = (a: WeatherAlert) =>
  el("details", {}, el("summary", {}, t("The official text")), el("div", { class: "text", ...english(a) }, [a.headline, a.areaDesc, a.description, a.instruction].filter(Boolean).join("\n\n")));

/** `both`: a tornado and a flash flood warning are out together. Then the advice for one can be deadly for the other, so all of it is the app's own for the two. */
function slab(a: WeatherAlert, level: string, flooding: boolean, both: boolean, alerts: WeatherAlert[]): HTMLElement {
  const kind = warningKind(a);
  const two = both && (kind === "tornado" || kind === "flashFlood");
  const short = two ? { text: t(kind === "tornado" ? BOTH_ADVICE.tornadoLeads : BOTH_ADVICE.floodLeads), credit: null } : shortInstruction(a, t, alerts);
  const steps = two ? (kind === "tornado" ? BOTH_ADVICE.steps.map((s) => ({ title: t(s.title), text: t(s.text), credit: null })) : []) : stepsFor(a, t, flooding, alerts);
  // The first step often has the same sentence.
  const said = steps.some((s) => s.text === short.text);
  const list = el("dl");
  for (const s of steps) {
    list.appendChild(el("dt", {}, s.title));
    list.appendChild(el("dd", {}, creditLine(s, t)));
  }
  return el("article", { class: `slab ${level}` }, el("h2", {}, nameOf(a, t)), el("p", { class: "until" }, until(a)), el("p", { class: "action" }, actionFor(a, t, alerts)), !said && el("p", {}, creditLine(short, t)), list, official(a));
}
const row = (a: WeatherAlert) => el("article", { class: "row" }, el("h3", {}, nameOf(a, t)), el("p", {}, until(a)), means(a) ? el("p", {}, means(a)) : a.headline && el("p", english(a), headlineOf(a)), official(a));

const checked = (from: number) => t("{agency}, checked at {time}", { agency: t("National Weather Service"), time: at(from) });
const note = (kind: string, title: string, ...lines: string[]) => el("div", { class: `note ${kind}` }, el("h2", {}, title), ...lines.map((l) => el("p", {}, l)));

function show() {
  const word = wordOf(answer, failed, Date.now(), abroad);
  const alerts = answer ? answer.alerts : [];
  const flooding = isFlooding(alerts);
  // (Those that ended since stay until the next list, as in the app: hidden too soon is worse.)
  const { slabs, warnings, others } = groups(alerts);
  const name = placeName();
  const cannot = t("The warnings can't be checked right now");
  const top: Child[] = [];
  if (word === "asking") top.push(note("", t("Asking the National Weather Service…")));
  if (word === "unknown") top.push(note("bad", cannot, t("There may be one for you. Use weather.gov, a weather radio or local TV. This page keeps trying.")));
  if (word === "old") top.push(note("bad", cannot, t("This is the list from {time}. It can't be checked right now, and there may be newer warnings.", { time: at(answer!.at) }), t("There may be one for you. Use weather.gov, a weather radio or local TV. This page keeps trying.")));
  if (word === "abroad") top.push(note("bad", t("The National Weather Service doesn't warn for this place"), t("Ask your own country's weather service.")));
  if (answer && answer.unread) top.push(note("bad", t("Something is out that this page can't read"), t("Look at weather.gov for it.")));
  if (word === "none") top.push(note("", name ? t("No warnings for {place}", { place: name }) : t("No warnings for your area"), checked(answer!.at), t("A new one can come any minute. While this page is open, it asks every minute, but it makes no sound.")));
  put("state", ...top);
  // Only when something has changed: a text that's open stays open, and nobody hears it all again every minute.
  const now = JSON.stringify(alerts.map((a) => [a.id, until(a), means(a), a.tags]));
  if (now !== drawn) {
    drawn = now;
    const both = !!bothDangers(alerts);
    put("alerts", ...slabs.map((a) => slab(a, slabLevel(a)!, flooding, both, alerts)), warnings.length > 0 && el("h2", { class: slabs[0] ? "also" : "" }, t(slabs[0] ? "More warnings in effect: {n}" : "Warnings in effect: {n}", { n: warnings.length })), ...warnings.map(row), others.length > 0 && el("h2", { class: "also" }, t("Also out")), ...others.map(row));
  }
  put(
    "more",
    word === "warned" && el("p", {}, checked(answer!.at)),
    where && !isSpot(where) && alerts.some((a) => alertCategory(a.event) === "warning") && el("p", {}, t("A warning may be for a part of the county only. Its text says which.")),
    where && el("p", {}, outside(weatherGov(), t("Warnings on weather.gov"), "button")),
  );
  document.title = `${slabs[0] ? `${nameOf(slabs[0], t)} · ` : ""}${t("Official weather warnings")}`;
}

let shown = "";
/** Asked for anew every five minutes, as often as it's worth it, and only when somebody can see it. */
function radar() {
  const spot = where && isSpot(where) ? where : middle;
  const box = $("radar");
  if (!spot) return void put("radar");
  const width = Math.min(640, Math.max(280, box.clientWidth || 340));
  const height = Math.round(width * 0.75);
  const url = radarPicture(spot.lat, spot.lon, width, height);
  const link = outside("https://radar.weather.gov/", t("Radar on weather.gov"), "button");
  if (!url) return void put("radar", link);
  const key = `${url}&t=${Math.floor(Date.now() / 300_000)}`;
  if (key === shown) return;
  const img = el("img", { src: key, width: String(width), height: String(height), alt: t("Radar from NOAA") }) as HTMLImageElement;
  img.onload = () => {
    shown = key;
    const words = own ? "The cross is your position. Loaded at {time}; the picture can be some minutes older." : where && isSpot(where) ? "The cross is this place. Loaded at {time}; the picture can be some minutes older." : "The cross is the middle of your county. Loaded at {time}; the picture can be some minutes older.";
    put("radar", el("h2", {}, t("Radar from NOAA")), el("div", { class: "picture" }, img, el("i")), el("p", {}, t(words, { time: at(Date.now()) })), el("p", {}, t("Colors are rain or snow. Where it's white, the radar sees none, or can't see.")), link);
  };
  // An old picture under a new time would be a lie: it goes.
  img.onerror = () => ((shown = ""), put("radar", link));
}

async function look() {
  if (!where) return;
  const mine = ++turn;
  const place = where;
  next = Date.now() + EVERY_MS;
  try {
    const got = await ask(place);
    if (mine !== turn) return;
    answer = got;
    failed = 0;
    abroad = false;
    server(true);
  } catch (err) {
    if (mine !== turn) return;
    failed++;
    if (err instanceof NotCovered) abroad = true;
    else next = Date.now() + AGAIN_MS;
  }
  show();
  radar();
}

/** Says whether our server is up. Only its own word counts, and "down" only while the weather service can be reached: else it's this phone's line. */
async function server(online: boolean) {
  const up = await fetch(`${APP}/api/health?t=${Date.now()}`, { cache: "no-store" })
    .then((r) => (r.ok ? r.json() : null))
    .then((h: { ok?: boolean } | null) => !!h && h.ok === true)
    .catch(() => false);
  put("server", up ? outside(`${APP}/`, t("Storm Central is working. Open the app"), "button up") : online ? t("Storm Central's server is down. Official warnings still work here.") : t("Straight from the National Weather Service, without Storm Central's server."));
}

function go(to: Where, how: string) {
  where = to;
  own = how === "here";
  answer = null;
  failed = 0;
  abroad = false;
  near = "";
  middle = null;
  shown = "";
  turn++;
  if (how) keep(how);
  $("pick").hidden = true;
  $("change").hidden = false;
  put("place", isSpot(to) ? t(own ? "Your position" : "The place from the app") : `${to.name}, ${to.county.slice(0, 2)}`);
  put("radar");
  show();
  void look();
  // What isn't needed for a warning: the town's name, or the county's middle for the radar.
  const mine = to;
  const json = (url: string) => fetch(url).then((r) => (r.ok ? r.json() : Promise.reject(new Error())));
  if (isSpot(to))
    json(`https://api.weather.gov/points/${to.lat.toFixed(3)},${to.lon.toFixed(3)}`)
      .then((p) => {
        const town = p.properties.relativeLocation.properties;
        if (where !== mine || !town.city) return;
        near = `${town.city}, ${town.state}`;
        put("place", t(own ? "Your position, near {place}" : "The place from the app, near {place}", { place: near }));
        show();
      })
      .catch(() => {});
  else
    json(`https://api.weather.gov/zones/county/${to.county}`)
      .then((z) => {
        const flat: number[] = JSON.stringify(z.geometry.coordinates).match(/-?[\d.]+/g)!.map(Number);
        const [lons, lats] = [flat.filter((_, i) => !(i % 2)), flat.filter((_, i) => i % 2)];
        const half = (v: number[]) => (Math.min(...v) + Math.max(...v)) / 2;
        if (where !== mine) return;
        middle = { lat: half(lats), lon: half(lons) };
        show();
        radar();
      })
      .catch(() => {});
}

const say = (words: string) => put("said", words);
function position() {
  if (!navigator.geolocation) return say(t("Your position can't be had. Pick your county."));
  say(t("Asking for your position…"));
  if (watching) navigator.geolocation.clearWatch(watching);
  watching = navigator.geolocation.watchPosition(
    ({ coords }) => {
      if (!(coords.accuracy <= ROUGH_M)) return void (where || say(t("Your position is only known roughly, and the warnings could be another place's. Pick your county.")));
      const spot = { lat: coords.latitude, lon: coords.longitude };
      // On the road: a mile on, it's another place.
      if (where && isSpot(where) && Math.abs(where.lat - spot.lat) < 0.015 && Math.abs(where.lon - spot.lon) < 0.015) return;
      say("");
      go(spot, "here");
    },
    () => where || say(t("Your position can't be had. Pick your county.")),
    { enableHighAccuracy: true, maximumAge: 60_000, timeout: 20_000 },
  );
}
function still() {
  if (watching) navigator.geolocation.clearWatch(watching);
  watching = 0;
}

function picker() {
  const [states, counties] = [$("state-list") as HTMLSelectElement, $("county-list") as HTMLSelectElement];
  const option = (value: string, label: string) => el("option", { value }, label);
  const fill = (box: HTMLElement, first: string, all: [string, string][]) => {
    while (box.firstChild) box.removeChild(box.firstChild);
    box.appendChild(option("", first));
    for (const [v, l] of all) box.appendChild(option(v, l));
  };
  fill(states, t("State"), Object.keys(US_STATES).map((k): [string, string] => [k, US_STATES[k]!]).sort((a, b) => (a[1] < b[1] ? -1 : 1)));
  fill(counties, t("County"), []);
  counties.disabled = true;
  states.onchange = () => {
    const state = states.value;
    counties.disabled = true;
    if (!state) return;
    fill(counties, t("Loading counties…"), []);
    fetch(countiesUrl(state))
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error())))
      .then((list: { features: { properties: { id: string; name: string } }[] }) => {
        if (states.value !== state) return;
        const all = list.features.map(({ properties: p }): [string, string] => [p.id, p.name]).filter(([id, name]) => COUNTY.test(id) && !!name);
        if (!all.length) throw new Error();
        fill(counties, t("County"), all.sort((a, b) => (a[1] < b[1] ? -1 : 1)));
        counties.disabled = false;
        say("");
      })
      .catch(() => {
        if (states.value !== state) return;
        fill(counties, t("County"), []);
        states.value = "";
        say(t("The counties can't be loaded right now."));
      });
  };
  counties.onchange = () => {
    if (!counties.value) return;
    still();
    const name = counties.options[counties.selectedIndex]!.text;
    go({ county: counties.value, name }, `${counties.value} ${name}`);
  };
}

function start() {
  const labels = document.querySelectorAll("[data-t]");
  for (let i = 0; i < labels.length; i++) labels[i]!.textContent = t(labels[i]!.getAttribute("data-t")!);
  picker();
  $("here").onclick = position;
  $("change").onclick = () => {
    $("pick").hidden = !$("pick").hidden;
  };
  $("app").hidden = false;
  void server(false);
  // "#35.22,-97.44": how the app hands over a place. After the #, so no server gets to know it.
  const [, lat, lon] = /^#(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)$/.exec(location.hash) || [];
  const [, county, name] = /^([A-Z]{2}C\d{3}) (.+)$/.exec(read()) || [];
  window.addEventListener("hashchange", () => location.reload());
  if (lat && Math.abs(+lat) <= 90 && Math.abs(+lon!) <= 180) go({ lat: +lat, lon: +lon! }, "");
  else if (county) go({ county, name: name! }, "");
  // Nobody is asked for their position before they press for it.
  else if (read() === "here" && navigator.permissions) navigator.permissions.query({ name: "geolocation" }).then((p) => p.state === "granted" && position(), () => {});
  setInterval(() => {
    if (!where || document.hidden) return;
    // Every time: a list grows old also in a phone that slept, or whose clock was put back.
    show();
    if (isDue(next, Date.now())) void look();
  }, 5_000);
  // Looked at again after hours in a pocket: the old list first says that it's old.
  document.addEventListener("visibilitychange", () => {
    if (document.hidden || !where) return;
    show();
    void look();
  });
}
start();
