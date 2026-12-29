/**
 * The five most important ways through the app, with the keyboard alone and by what a screen reader gets: is there a
 * warning for me and what do I do; will it rain today; what does the radar show; change my place; switch on
 * notifications. Each on an ordinary day and with a tornado warning on, on a screen of a phone's size.
 *
 *   npm run build && npm run check:everyone
 *
 * About a minute. It starts the built app itself, or takes the address of one that runs: node scripts/for-everyone.mjs
 * http://localhost:3000. CHROME names a browser, else Playwright's own, and PICTURES a folder for the screen as it was at
 * each fault (GitHub keeps it). Weather, warnings and places are made up here
 * and nothing is asked of the internet, so it's the same every time. Ends with 1 when something is wrong. What only a
 * real screen reader can tell (how it sounds, whether a phone's own gestures get through) it doesn't.
 */
import { spawn } from "node:child_process";
import { mkdirSync } from "node:fs";
import path from "node:path";
import { chromium } from "playwright-core";

const PORT = 3217;
const BASE = process.argv[2] ?? `http://localhost:${PORT}`;
const PLACE = { lat: 37.6872, lon: -97.3301, name: "Wichita, Kansas", country: "US", source: "search" };
const MIN = 60_000;
const wrong = [];
const PICTURES = process.env.PICTURES;
if (PICTURES) mkdirSync(PICTURES, { recursive: true });
let pictures = 0;
/** The page of each way under way, for a picture when it stops. */
const pages = new Map();
const picture = async (page) => {
  if (PICTURES && !page.isClosed()) await page.screenshot({ path: path.join(PICTURES, `${++pictures}.png`), timeout: 5000 }).catch(() => {});
};
let checked = 0;

/* ---------- Made-up weather ---------- */

const iso = (min) => new Date(Date.now() + min * MIN).toISOString().replace(/\.\d+Z/, "+00:00");

function tornadoWarning() {
  const { lat, lon } = PLACE;
  const [w, e, s, n] = [lon - 0.2, lon + 0.2, lat - 0.2, lat + 0.2];
  const vtec = (min) => new Date(Date.now() + min * MIN).toISOString().replace(/[-:]/g, "").slice(2, 13) + "Z";
  return {
    id: "https://api.weather.gov/alerts/urn:oid:check",
    type: "Feature",
    geometry: { type: "Polygon", coordinates: [[[w, s], [e, s], [e, n], [w, n], [w, s]]] },
    properties: {
      id: "urn:oid:check", event: "Tornado Warning", headline: "Tornado Warning issued by NWS Wichita KS", areaDesc: "Sedgwick, KS", senderName: "NWS Wichita KS",
      severity: "Extreme", certainty: "Observed", urgency: "Immediate", status: "Actual", messageType: "Alert", category: "Met", response: "Shelter",
      sent: iso(-3), effective: iso(-3), onset: iso(-3), expires: iso(40), ends: iso(40), references: [], affectedZones: [], geocode: { SAME: ["020173"], UGC: ["KSC173"] },
      description: "A severe thunderstorm capable of producing a tornado was located over Goddard, moving northeast at 30 mph.\n\nHAZARD...Tornado.\n\nSOURCE...Radar indicated rotation.",
      instruction: "TAKE COVER NOW! Move to a basement or an interior room on the lowest floor of a sturdy building. Avoid windows.",
      parameters: { VTEC: [`/O.NEW.KICT.TO.W.0012.${vtec(-3)}-${vtec(40)}/`], tornadoDetection: ["RADAR INDICATED"] },
    },
  };
}

/** Open-Meteo's answer to whatever is asked: 10 degrees, and rain from two hours on. */
function forecast(url) {
  const { searchParams: q } = new URL(url);
  const secs = (ms) => Math.floor(ms / 1000);
  const midnight = Math.floor(Date.now() / 864e5) * 864e5;
  const value = (name, ms) => (/weather_code/.test(name) ? (ms > Date.now() + 120 * MIN ? 63 : 3) : /precipitation_probability/.test(name) ? 80 : /precipitation|rain|showers/.test(name) ? (ms > Date.now() + 120 * MIN ? 2 : 0) : /snow|is_day/.test(name) ? 0 : /pressure/.test(name) ? 1015 : /visibility/.test(name) ? 16000 : /sunrise|sunset/.test(name) ? secs(ms + (/rise/.test(name) ? 7 : 18) * 60 * MIN) : 10);
  const list = (key, step, n) => {
    const names = q.get(key)?.split(",");
    const at = Array.from({ length: n }, (_, i) => midnight + i * step);
    return names && { [key]: { time: at.map(secs), ...Object.fromEntries(names.map((name) => [name, at.map((ms) => value(name, ms))])) } };
  };
  const current = q.get("current")?.split(",");
  return { latitude: PLACE.lat, longitude: PLACE.lon, utc_offset_seconds: 0, timezone: "UTC", timezone_abbreviation: "UTC", elevation: 400, ...(current && { current: { time: secs(Date.now()), interval: 900, ...Object.fromEntries(current.map((name) => [name, value(name, Date.now())])) } }), ...list("hourly", 60 * MIN, 384), ...list("daily", 864e5, 16), ...list("minutely_15", 15 * MIN, 192) };
}

const TOWNS = [["a", "Moore", "Oklahoma", 35.34, -97.49], ["b", "Moore", "Texas", 29.06, -99.01]].map(([id, name, region, lat, lon]) => ({ id, name, region, country: "United States", countryCode: "US", lat, lon }));

/* ---------- The page ---------- */

/** `sky.warned`: change it, and the next time that the page asks it has the other list. */
async function open(browser, name, { path = "/", mode = "daily", language = "en", sky, clock = false, refuse = false, noMap = 0 }) {
  const context = await browser.newContext({ viewport: { width: 412, height: 839 }, hasTouch: true, isMobile: true, locale: "en-US", timezoneId: "America/Chicago", serviceWorkers: "block" });
  const page = await context.newPage();
  pages.set(name, page);
  const taken = [];
  page.setDefaultTimeout(15_000);
  if (clock) await page.clock.install();
  await context.addInitScript(([state, refuse, noMap]) => {
    if (!localStorage.getItem("stormcentral:v1")) localStorage.setItem("stormcentral:v1", JSON.stringify({ state, version: 1 }));
    if (noMap) {
      const get = HTMLCanvasElement.prototype.getContext;
      let refused = 0;
      HTMLCanvasElement.prototype.getContext = function (kind, ...more) {
        return /webgl/.test(kind) && refused++ < noMap ? null : get.call(this, kind, ...more);
      };
    }
    if (refuse) {
      let answer = "default";
      Object.defineProperty(Notification, "permission", { get: () => answer });
      Notification.requestPermission = () => new Promise((done) => setTimeout(() => done((answer = "denied")), 400));
    }
    // What is told, in the order it's told: every text that comes into a region which was there before it.
    window.told = [];
    const region = (n) => (n.nodeType === 1 ? n : n.parentElement)?.closest("[role=alert],[role=status],[aria-live=polite],[aria-live=assertive]");
    new MutationObserver((all) => {
      for (const at of new Set(all.map((m) => region(m.target)).filter(Boolean))) if (at.textContent.trim()) window.told.push([at.getAttribute("role") === "alert" ? "alarm" : "calm", at.textContent.trim()]);
    }).observe(document, { subtree: true, childList: true, characterData: true });
  }, [{ location: PLACE, placeAsked: true, mode, language }, refuse, noMap]);
  await context.route((url) => url.origin !== new URL(BASE).origin, (r) => {
    const url = r.request().url();
    const json = (body) => r.fulfill({ status: 200, headers: { "access-control-allow-origin": "*" }, contentType: "application/json", body: JSON.stringify(body) });
    if (/api\.weather\.gov\/alerts/.test(url)) return json({ type: "FeatureCollection", updated: new Date().toISOString(), features: sky.warned ? [tornadoWarning()] : [] });
    if (/open-meteo\.com\/v1\//.test(url)) return json(forecast(url));
    return r.abort();
  });
  await context.route((url) => url.origin === new URL(BASE).origin && url.pathname.startsWith("/api/"), (r) => {
    const { pathname } = new URL(r.request().url());
    if (pathname === "/api/places") return r.fulfill({ json: { places: TOWNS } });
    if (pathname === "/api/auth/me") return r.fulfill({ json: { user: null } });
    if (pathname === "/api/storm-eta") return r.fulfill({ json: { storms: [], passing: [], turning: [], updated: new Date().toISOString() } });
    return r.fulfill({ status: 503, json: {} });
  });
  await page.goto(BASE + path);

  const check = (what, ok, saw = "") => {
    checked++;
    if (ok) return;
    wrong.push(`${name}: ${what}${saw && ` (${typeof saw === "string" ? saw : JSON.stringify(saw)})`}`);
    taken.push(picture(page));
  };
  /** Waits for it, and doesn't stop everything when it never comes. */
  const comes = async (what, locator) => {
    const ok = await locator.first().waitFor({ state: "attached" }).then(() => true, () => false);
    check(what, ok, ok ? "" : "never came");
    return ok;
  };
  const focus = () =>
    page.evaluate(() => {
      const e = document.activeElement;
      return !e || e === document.body ? "nothing" : `${e.getAttribute("role") ?? e.tagName.toLowerCase()}: ${(e.getAttribute("aria-label") ?? e.innerText ?? "").replace(/\s+/g, " ").trim().slice(0, 90)}`;
    });
  const press = async (locator, key = "Enter") => {
    await locator.first().focus();
    await page.keyboard.press(key);
  };
  const told = () => page.evaluate(() => window.told);
  /** Of the whole screen: everything that can be pressed says what it does, there's one page and one alarm, and headings leave no step out. */
  const screen = async (which) => {
    const { nodes } = await (await context.newCDPSession(page)).send("Accessibility.getFullAXTree");
    const shown = nodes.filter((n) => !n.ignored);
    const role = (n) => n.role?.value;
    const mute = shown.filter((n) => /^(button|link|switch|checkbox|radio|tab|slider|combobox|textbox|searchbox|option|menuitem|dialog|img|image)$/.test(role(n)) && !n.name?.value?.trim());
    check(`${which}: everything has a name`, !mute.length, mute.map(role));
    check(`${which}: one main part`, shown.filter((n) => role(n) === "main").length === 1);
    const levels = await page.evaluate(() => [...(document.querySelector("[aria-modal=true],dialog[open]") ?? document.querySelector("main")).querySelectorAll("h1,h2,h3,h4,h5")].filter((h) => h.checkVisibility()).map((h) => +h.tagName[1]));
    check(`${which}: no step left out in the headings`, levels.every((l, i) => !i || l <= levels[i - 1] + 1), levels.join(" "));
  };
  return { page, context, check, comes, focus, press, told, screen, close: async () => {
    await Promise.all(taken);
    pages.delete(name);
    await context.close();
  } };
}

/* ---------- The ways ---------- */

/** Until something holds, or not within five seconds. */
async function until(fn, ms = 5000) {
  for (const end = Date.now() + ms; ; await new Promise((r) => setTimeout(r, 100))) {
    const v = await fn();
    if (v || Date.now() > end) return v;
  }
}

async function warningAndRain(browser, warned) {
  const p = await open(browser, warned ? "Warning, warned" : "Warning, ordinary day", { sky: { warned } });
  const { page, check, comes, focus, press, told, screen } = p;
  const alarms = async () => (await told()).filter(([how]) => how === "alarm");
  if (warned) {
    await comes("the slab is a region with the warning's name", page.getByRole("region", { name: "Official warning: Tornado Warning" }));
    await comes("what to do is the page's heading", page.getByRole("heading", { level: 1, name: "Take cover now" }));
    await until(async () => (await alarms()).length);
  } else await comes("it says there's none, and by whom", page.getByText(/^No warnings for Wichita/));
  await page.waitForTimeout(1500);
  // Past the menu with the first press.
  await page.keyboard.press("Tab");
  check("the first stop leads past the menu", (await focus()) === "a: Skip to the page", await focus());
  await page.keyboard.press("Enter");
  check("and there it is", await page.evaluate(() => document.activeElement?.id === "main"), await focus());
  await screen("Daily");
  if (warned) {
    await page.keyboard.press("Tab");
    check("the next stop is what to do", (await focus()) === "button: What to do now", await focus());
    await page.keyboard.press("Enter");
    const steps = page.getByRole("dialog", { name: "Take cover now" });
    await comes("the steps are a dialog with a name", steps);
    check("with the steps as a list", (await steps.getByRole("listitem").count()) >= 3);
    const inDialog = () => page.evaluate(() => !!document.activeElement?.closest("[role=dialog]"));
    check("the focus is in it", await until(inDialog), await focus());
    await screen("What to do");
    for (let i = 0; i < 6; i++) await page.keyboard.press("Tab");
    check("and stays in it", await page.evaluate(() => !!document.activeElement?.closest("[role=dialog]")), await focus());
    await page.keyboard.press("Escape");
    check("Escape leads back", await until(async () => (await focus()) === "button: What to do now"), await focus());
    await press(page.getByRole("button", { name: "Read the warning" }));
    await comes("the full text", page.getByRole("dialog", { name: "Tornado Warning" }).getByText(/capable of producing a tornado/));
    await screen("Full text");
    // The sheet takes the focus a frame after it's drawn. Until then Escape goes to the button behind it.
    check("the focus is in it, too", await until(inDialog), await focus());
    await page.keyboard.press("Escape");
    check("Escape leads back from it", await until(async () => (await focus()) === "button: Read the warning"), await focus());
  }
  const said = await alarms();
  check(warned ? "the warning is told once" : "no alarm is told", said.length === (warned ? 1 : 0), said);
  if (warned) check("with what to do", /Tornado Warning until .*Take cover now\. Wichita is inside the warning area\./.test(said[0]?.[1] ?? ""), said);

  // Will it rain today?
  if (warned) {
    // Only the block's buttons are left: they don't say of what warning they are.
    const todo = page.getByRole("button", { name: "What to do now" });
    await page.evaluate((y) => scrollTo(0, y - 70), await todo.first().evaluate((e) => e.getBoundingClientRect().top + scrollY));
    await comes("with only the buttons in sight the bar names the warning", page.locator("[data-warning-bar]"));
    await page.evaluate(() => scrollTo(0, document.body.scrollHeight));
    const bar = page.locator("[data-warning-bar]").getByRole("button", { name: /^Take cover now Tornado Warning until / });
    await comes("scrolled away, the warning stays in sight", bar);
    await press(bar);
    check("and leads to the steps", await until(async () => /^dialog: /.test(await focus())), await focus());
    await page.keyboard.press("Escape");
    await page.evaluate(() => scrollTo(0, 0));
    check("back at its block the bar goes", await until(async () => !(await page.locator("[data-warning-bar]").count())));
  } else check("no bar on an ordinary day", !(await page.locator("[data-warning-bar]").count()));
  await comes("the hours are a list", page.getByRole("list", { name: "Hourly forecast" }));
  const hours = page.getByRole("list", { name: "Hourly forecast" }).getByRole("button");
  check("each hour says its weather", /Rain/i.test((await until(async () => (await hours.count()) > 12)) ? await page.getByRole("list", { name: "Hourly forecast" }).ariaSnapshot() : ""));
  check("a region says when it rains", (await page.getByRole("region", { name: /rain/i }).count()) > 0);
  await p.close();
}

async function radar(browser, warned) {
  const p = await open(browser, warned ? "Radar, warned" : "Radar, ordinary day", { sky: { warned }, noMap: warned ? 0 : 2 });
  const { page, check, comes, focus, press, told, screen } = p;
  const open_ = page.getByRole("button", { name: "Open radar" });
  if (await comes("the button that opens it", open_)) await press(open_);
  check("the focus goes along, and the page says its name", await until(async () => /^main: Radar|^tab|^canvas/.test(await focus()) || (await page.evaluate(() => document.activeElement?.id === "main"))), await focus());
  await comes("the page has its name", page.getByRole("main", { name: "Radar" }));
  await comes("the map is a region", page.getByRole("region", { name: "Map" }));
  if (warned) {
    await comes("the warning is there too", page.getByRole("region", { name: "Official warning: Tornado Warning" }));
    await comes("and what to do", page.getByRole("button", { name: "What to do" }));
  } else {
    await comes("it says there's none", page.getByText(/No (storm )?warnings/));
    // The graphics weren't there for a moment, twice: no reason to say that there can't be a map.
    await comes("the map itself comes, after a bad moment", page.locator("canvas[aria-label=Map]"));
    check("and nobody is told that it can't", !(await told()).some(([, text]) => /can't draw/.test(text)), await told());
  }
  await comes("the map can be zoomed without two fingers", page.getByRole("button", { name: "Zoom in" }));
  const handle = page.getByRole("button", { name: "Expand panel" });
  if (await comes("the panel can be opened without a drag", handle)) {
    check("and says that it's closed", (await handle.getAttribute("aria-expanded")) === "false");
    await press(handle);
    check("and that it's open", await until(async () => (await page.getByRole("button", { name: /(Expand|Collapse) panel/ }).getAttribute("aria-expanded")) === "true"));
    check("the focus stays on it", /panel/.test(await focus()), await focus());
  }
  await screen("Radar");
  await p.close();
}

async function changePlace(browser, warned) {
  const p = await open(browser, warned ? "Place, warned" : "Place, ordinary day", { sky: { warned } });
  const { page, check, comes, focus, press, told, screen } = p;
  const button = page.getByRole("button", { name: /^Location: Wichita/ });
  await comes("the button says the place and what it does", button);
  await page.waitForTimeout(1000);
  await press(button);
  await comes("the search is a dialog", page.getByRole("dialog", { name: "Search places" }));
  check("one can type at once", await until(async () => /^combobox/.test(await focus())), await focus());
  await page.keyboard.type("Moore");
  await comes("a row is named by its place alone", page.getByRole("option", { name: "Moore, Oklahoma, United States", exact: true }));
  check("how many there are is told", await until(async () => (await told()).some(([, text]) => /2 places found/.test(text))));
  await screen("Search");
  await page.keyboard.press("ArrowDown");
  check("the arrow keys go through them", (await page.getByRole("listbox", { name: "Results" }).getByRole("option", { selected: true }).getAttribute("aria-label")) === "Moore, Texas, United States");
  await page.keyboard.press("ArrowUp");
  await page.keyboard.press("Enter");
  check("Enter takes it, and the new place is read out", await until(async () => /^button: Location: Moore, OK/.test(await focus())), await focus());
  await press(page.getByRole("button", { name: /^Location: Moore/ }));
  await page.keyboard.press("Escape");
  check("Escape leaves without a change", await until(async () => /^button: Location: Moore, OK/.test(await focus())), await focus());
  await p.close();
}

async function notifications(browser, warned) {
  const p = await open(browser, warned ? "Notifications, warned" : "Notifications, ordinary day", { sky: { warned }, path: "/settings", refuse: true });
  const { page, check, comes, focus, press, told, screen } = p;
  const tab = page.getByRole("tab", { name: "General" });
  await comes("the settings' tabs", tab);
  if (warned) await comes("the warning is on this page too", page.getByRole("button", { name: /Take cover now Tornado Warning/ }));
  await page.waitForTimeout(1000);
  await press(tab, "ArrowRight");
  const notify = page.getByRole("switch", { name: "Notify me" });
  await comes("the switch says what it does", notify);
  await screen("Alerts");
  // Past the menu without leaving this part of the settings.
  const address = page.url();
  await press(page.locator(".skip-link"));
  check("the way past the menu keeps the open tab", (await page.evaluate(() => document.activeElement?.id)) === "main" && page.url() === address && (await notify.count()) === 1, page.url());
  await press(notify, "Space");
  check("a refusal is told", await until(async () => (await told()).some(([, text]) => /^Notifications are blocked/.test(text))), await told());
  check("and the switch is off again: nobody counts on warnings that never come", (await notify.getAttribute("aria-checked")) === "false");
  check("the focus stays on the switch", (await page.evaluate(() => document.activeElement?.getAttribute("role"))) === "switch", await focus());
  check("the switch itself says why nothing comes", /blocked/.test(await notify.evaluate((e) => document.getElementById(e.getAttribute("aria-describedby") ?? "")?.textContent ?? "")));
  await p.close();
}

/** A warning that comes while somebody is in a dialog, an unchanged list, and the end of it. */
async function comesAndGoes(browser) {
  const sky = { warned: false };
  const p = await open(browser, "A warning comes and goes", { sky, clock: true });
  const { page, check, comes, told } = p;
  /** Small steps: what is told goes after 20 seconds. */
  const wait = async (seconds, stop = () => false) => {
    for (let s = 0; s < seconds && !(await stop()); s += 5) {
      await page.clock.fastForward(5000);
      await page.waitForTimeout(100);
    }
  };
  await comes("the page", page.getByText(/^No warnings for Wichita/));
  await wait(15);
  await page.getByRole("button", { name: /^Location:/ }).click();
  await comes("the search", page.getByRole("dialog", { name: "Search places" }));
  sky.warned = true;
  const inDialog = () => page.evaluate(() => /Tornado Warning/.test(document.querySelector("[aria-modal=true] [role=alert]")?.textContent ?? ""));
  await wait(120, inDialog);
  check("the alarm is in the dialog, which hides the rest of the page", await inDialog());
  check("and it's seen over the dialog", await until(() => page.evaluate(() => { const e = document.querySelector("[data-warning-bar]"); const r = e?.getBoundingClientRect(); return !!r && e.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)); })));
  check("the tab's title begins with it", (await page.title()).startsWith("Tornado Warning"), await page.title());
  await page.keyboard.press("Escape");
  await wait(120);
  const alarms = (await told()).filter(([how]) => how === "alarm");
  check("told once, however often the list comes", alarms.length === 1, alarms);
  sky.warned = false;
  const over = async () => (await told()).some(([how, text]) => how === "calm" && text === "No longer in effect for Wichita: Tornado Warning.");
  await wait(150, over);
  check("its end is told", await over(), (await told()).slice(-3));
  await wait(60);
  check("and the title is the page's own again", (await page.title()).startsWith("Storm Central"), await page.title());
  check("and only once", (await told()).filter(([, text]) => /No longer in effect/.test(text)).length === 1);
  await p.close();
}

/** What somebody reads further down on Daily, while the opening above it changes for a warning, and back. */
/** In the page: writes down every frame that differs from the last one. When something moves only once in a while, that says what it was. */
function record() {
  const lines = (window.record = []);
  const name = (e) => (e.getAttribute("data-block") ?? e.getAttribute("aria-label") ?? e.getAttribute("aria-labelledby") ?? e.querySelector("h2, h3, [role=heading]")?.textContent ?? "").slice(0, 12);
  let last = "";
  const frame = () => {
    if (window.record !== lines) return;
    const { minHeight, overflowAnchor } = document.documentElement.style;
    const bar = getComputedStyle(document.documentElement).scrollPaddingTop;
    const parts = [...document.querySelectorAll("main section, main [data-block]")].filter((e) => !e.querySelector("section, [data-block]") && e.getClientRects().length).map((e) => [e, e.getBoundingClientRect()]).filter(([, r]) => r.bottom > 0 && r.top < innerHeight);
    const now = `bar ${bar}, y ${Math.round(scrollY)} of ${document.documentElement.scrollHeight}${overflowAnchor === "none" ? ` held ${minHeight}` : ""}: ${parts.map(([e, r]) => `${name(e)} ${Math.round(r.top)}+${Math.round(r.height)}`).join(", ")}`;
    if (now !== last) lines.push(`${Math.round(performance.now())} ${(last = now)}`);
    requestAnimationFrame(frame);
  };
  frame();
}

async function reading(browser) {
  const sky = { warned: false };
  const p = await open(browser, "Reading while a warning comes", { sky, clock: true });
  const { page, check, comes } = p;
  const slab = page.getByRole("region", { name: "Official warning: Tornado Warning" });
  await comes("the page", page.getByText(/^No warnings for Wichita/));
  await comes("its lower part", page.getByRole("heading", { name: "More detail" }));
  // What this check's server refuses has said so: the first time that moves the page, and after that no new try does.
  const refused = page.getByText(/^Couldn't load the NWS storm reports/);
  for (let i = 0; i < 40 && !(await refused.count()); i++) {
    await page.clock.fastForward(2000);
    await page.waitForTimeout(100);
  }
  check("what couldn't be loaded says so", (await refused.count()) === 1);
  await page.waitForTimeout(1500);
  // A small screen, where the parts lie closest; and the made-up page is short, at whose end nothing can be held.
  await page.setViewportSize({ width: 320, height: 568 });
  for (const part of [0.1, 0.4, 0.8])
    for (const warned of [true, false]) {
      // Between where the opening is out of sight and where the page would end too soon.
      const y = await page.evaluate((part) => {
        const from = document.querySelector("[data-block=lead]").getBoundingClientRect().bottom + scrollY;
        const to = document.documentElement.scrollHeight - innerHeight - 450;
        const y = Math.round(from + part * Math.max(0, to - from));
        scrollTo(0, y);
        return y;
      }, part);
      await page.waitForTimeout(300);
      // Every part in sight, by its name and how much of the screen it fills, as the page weighs them: some are made anew. Two that change places can't both stay, but most of the screen can.
      const at = () =>
        page.evaluate(() => {
          const name = (e) => e.getAttribute("data-block") ?? e.getAttribute("aria-label") ?? e.getAttribute("aria-labelledby") ?? e.querySelector("h2, h3, [role=heading]")?.textContent;
          const parts = [...document.querySelectorAll("main section, main [data-block]")].filter((e) => !e.querySelector("section, [data-block]") && e.getClientRects().length);
          // Between the page's bars, as the page itself measures it (lib/stay-put).
          const { scrollPaddingTop: over, scrollPaddingBottom: under } = getComputedStyle(document.documentElement);
          const [from, to] = [parseFloat(over) || 0, innerHeight - (parseFloat(under) || 0)];
          return { from, parts: Object.fromEntries(parts.map((e) => [name(e), e.getBoundingClientRect()]).map(([n, r]) => [n, { top: r.top, bottom: Math.min(r.bottom, to), wide: r.width / innerWidth }])) };
        });
      let before = await at();
      await page.evaluate(record);
      sky.warned = warned;
      for (let i = 0; i < 30 && (await slab.count()) > 0 !== warned; i++) {
        await page.clock.fastForward(5000);
        await page.waitForTimeout(150);
        // Right before the change: what this check's server refuses is asked for again meanwhile, and says so on the page.
        const now = await at();
        if ((await slab.count()) > 0 !== warned) before = now;
      }
      await page.waitForTimeout(2500);
      const after = await at();
      // The warning's bar goes a moment before the rest or with it: the page weighs what's in sight with it or without. Two parts about as big, and that decides which one stays.
      const keptFrom = (from) => {
        const kept = { from, stays: 0 };
        for (const [name, { top, bottom, wide }] of Object.entries(before.parts)) {
          const sight = Math.max(0, bottom - Math.max(top, from)) * wide;
          if (!sight || !after.parts[name]) continue;
          const by = Math.round((after.parts[name].top - top) / 5) * 5;
          kept[by ? `by ${by}` : "stays"] = (kept[by ? `by ${by}` : "stays"] ?? 0) + Math.round(sight);
        }
        return kept;
      };
      const ways = [before.from, after.from].map(keptFrom);
      const right = ways.some(({ from, ...kept }) => from >= 0 && kept.stays > 0 && kept.stays === Math.max(...Object.values(kept)));
      check(`scrolled to ${y}, as it ${warned ? "comes" : "goes"}, most of the page stays where it is`, right, right ? "" : `${JSON.stringify(ways)}\n    ${(await page.evaluate(() => window.record)).slice(-30).join("\n    ")}`);
    }
  // Whoever scrolls on meanwhile isn't pulled back.
  sky.warned = true;
  for (let i = 0; i < 30 && !(await slab.count()); i++) {
    await page.clock.fastForward(5000);
    await page.waitForTimeout(100);
  }
  await page.evaluate(() => scrollTo(0, 900));
  await page.waitForTimeout(1200);
  check("who scrolls on isn't pulled back", (await page.evaluate(() => scrollY)) === 900, String(await page.evaluate(() => scrollY)));
  await p.close();
}

/** An old storm, chosen with the arrow keys alone, and the way back. */
async function archive(browser) {
  const p = await open(browser, "Archive", { sky: { warned: false }, mode: "severe" });
  const { page, check, comes, focus, press } = p;
  for (const name of ["More", "Tools", "Radar archive"]) await press(page.getByRole("button", { name, exact: true }));
  const storms = page.getByRole("combobox", { name: "Notable storms" });
  await comes("the storms are a list", storms);
  await storms.focus();
  for (let i = 0; i < 3; i++) await page.keyboard.press("ArrowDown");
  check("the arrow keys go through them without leaving", (await storms.count()) === 1 && (await storms.evaluate((e) => e.selectedIndex)) === 3);
  await page.keyboard.press("Enter");
  await comes("Enter shows it", page.getByRole("button", { name: /^April 27, 2011|^Apr 27, 2011/ }));
  // This reader is through the list before the map has begun, as nobody is.
  await comes("the map is there", page.locator("canvas.maplibregl-canvas"));
  await press(page.getByRole("button", { name: "Live", exact: true }));
  check("the way back leaves the focus on the map", await until(async () => /: Map/.test(await focus())), await focus());
  // The device takes the map's graphics away, and soon again: a new map, then the box that says there's none.
  // Without any tiles of our own map the first one is soon built anew: taken from it just then, the loss reaches nobody and doesn't count. So until one has arrived.
  const lose = () =>
    until(() =>
      page.evaluate(async () => {
        const map = (window.first = document.querySelector(".maplibregl-canvas"));
        if (!map) return false;
        const arrives = new Promise((done) => (map.addEventListener("webglcontextlost", () => done(map.isConnected), { once: true }), setTimeout(done, 2000, false)));
        map.getContext("webgl2").getExtension("WEBGL_lose_context")?.loseContext();
        return arrives;
      }),
    );
  check("a map's graphics are taken away", await lose());
  const next = await until(() => page.evaluate(() => { const map = document.querySelector(".maplibregl-canvas"); return !!map && map !== window.first; }));
  check("a new map has the focus of the one before", next && (await until(async () => /: Map/.test(await focus()))), await focus());
  check("and the next one's", await lose());
  await comes("no map comes any more, and it's said", page.locator("[data-no-map]"));
  check("the box in the map's place has its focus", await until(async () => /^region: Map/.test(await focus()) && page.evaluate(() => document.activeElement.matches("[data-no-map]"))), await focus());
  await p.close();
}

/** On a device that can't draw a map: it's said, there's something in its place, and the warning loses nothing. */
async function noMap(browser, warned) {
  const p = await open(browser, warned ? "No map, warned" : "No map, ordinary day", { sky: { warned }, mode: "severe", noMap: 1e9 });
  const { page, check, comes, focus, press, told, screen } = p;
  const SAYS = "This device can't draw the map. Forecasts and warnings still work.";
  await comes("something is there in the map's place", page.getByRole("region", { name: "Map" }).getByText(SAYS));
  const said = async () => (await told()).filter(([, text]) => text === SAYS);
  check("it's told", await until(async () => (await said()).length, 15_000), await told());
  await page.waitForTimeout(1500);
  check("once, and quietly", (await said()).map(([how]) => how).join() === "calm", await said());
  if (warned) {
    check("the alarm comes, and before it", (await told()).findIndex(([how, text]) => how === "alarm" && /Take cover now/.test(text)) === 0, await told());
    await comes("what to do is there", page.getByRole("button", { name: "What to do" }));
  } else await comes("it says there's no warning", page.getByText(/No (storm )?warnings/));
  for (const name of ["Zoom in", /^(Pause|Play) radar loop$/]) check(`${name} is off`, await page.getByRole("button", { name }).first().isDisabled());
  await press(page.getByRole("button", { name: "More", exact: true }));
  await press(page.getByRole("button", { name: "Tools", exact: true }));
  for (const name of ["Measure distance and bearing", "Draw on the map", "Export loop"]) {
    await comes(name, page.getByRole("button", { name }));
    check(`${name} is off`, await page.getByRole("button", { name }).first().isDisabled());
  }
  await screen("No map");
  if (!warned) {
    await press(page.getByRole("button", { name: "Radar archive", exact: true }));
    const storms = page.getByRole("combobox", { name: "Notable storms" });
    await comes("the archive still opens, for its warnings", storms);
    await storms.focus();
    await page.keyboard.press("ArrowDown");
    await page.keyboard.press("Enter");
    await press(page.getByRole("button", { name: "Live", exact: true }));
    check("the way back leaves the focus in the map's place", await until(async () => /^region: Map/.test(await focus())), await focus());
  }
  await p.close();
}

/** The weather service's English words, on a Spanish page: a Spanish voice has to know. */
async function spanish(browser) {
  const p = await open(browser, "Spanish", { sky: { warned: true }, language: "es" });
  const { page, check, comes, told, press } = p;
  await comes("what to do", page.getByRole("heading", { level: 1, name: "Refúgiate ahora" }));
  check("the alarm", await until(async () => (await told()).some(([how, text]) => how === "alarm" && /^Aviso de tornado hasta .* Refúgiate ahora\./.test(text))), await told());
  check("the page's language", await until(() => page.evaluate(() => document.documentElement.lang === "es")));
  await page.waitForTimeout(1000);
  await page.keyboard.press("Tab");
  check("the way past the menu", (await p.focus()) === "a: Ir a la página", await p.focus());
  for (const name of ["Qué hacer ahora", "Leer el aviso"]) {
    await press(page.getByRole("button", { name }));
    await comes(name, page.getByRole("dialog").getByText(/Move to a basement/));
    const wrongly = await page.evaluate(() => [...document.querySelectorAll("[role=dialog] p")].filter((x) => /\b(the|over|issued by)\b/.test(x.textContent) && x.closest("[lang]").lang !== "en").map((x) => x.textContent.slice(0, 60)));
    check(`${name}: English words are marked as English`, !wrongly.length, wrongly);
    check(`${name}: the focus is in it`, await until(() => page.evaluate(() => !!document.activeElement?.closest("[role=dialog]"))), await p.focus());
    await page.keyboard.press("Escape");
  }
  await p.close();
}

/* ---------- */

const server = process.argv[2] ? null : spawn("npx", ["next", "start", "-p", String(PORT)], { stdio: "ignore", detached: true });
let browser;
try {
  if (!(await until(() => fetch(BASE).then((r) => r.ok, () => false), 30_000))) throw new Error(`Nothing answers at ${BASE}. Was it built (npm run build)?`);
  // Without a graphics card (GitHub's machines have none) Chrome draws a map only when it's told to do it in software.
  browser = await chromium.launch({ ...(process.env.CHROME && { executablePath: process.env.CHROME }), args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
  const ways = [...[false, true].flatMap((warned) => [warningAndRain, radar, changePlace, notifications, noMap].map((way) => () => way(browser, warned))), () => comesAndGoes(browser), () => archive(browser), () => reading(browser), () => spanish(browser)];
  // Three at a time: more, and a slow computer isn't in time.
  await Promise.all([0, 1, 2].map(async () => {
    for (let way; (way = ways.shift()); )
      await way().catch((err) => wrong.push(`A way stopped: ${err.message.split("\n")[0]}`));
  }));
  // What is still open has stopped on its way.
  for (const [name, page] of pages) {
    wrong.push(`Stopped: ${name}`);
    await picture(page);
  }
} finally {
  await browser?.close();
  try {
    if (server) process.kill(-server.pid);
  } catch {
    /* it has gone by itself */
  }
}
console.log(wrong.length ? `${wrong.length} of ${checked} checks are wrong:\n${wrong.map((x) => `  ${x}`).join("\n")}` : `All ${checked} checks are right.`);
process.exitCode = wrong.length ? 1 : 0;
