/**
 * Looks at the app as a phone shows it, and takes pictures (.github/workflows/android-seen.yml): its first page, warnings on
 * the lock screen, the widgets, Broadcast. On an emulator with this version's debug build, its own server and the stand-in.
 * A step that goes wrong is written down and the next one goes on: a run without one picture is better than none.
 */
import { execFileSync } from "node:child_process";
import { appendFileSync, mkdirSync, writeFileSync } from "node:fs";

const OUT = process.env.OUT ?? "seen";
const SITE = `https://${process.env.SITE_HOST}`;
const PKG = "io.github.kingcreeper531.stormcentral";
mkdirSync(`${OUT}/notes`, { recursive: true });
const wait = (s) => new Promise((r) => setTimeout(r, s * 1000));
const say = (line) => {
  console.log(line);
  appendFileSync(`${OUT}/README.md`, `${line}\n\n`);
};
const adb = (args, opts = {}) => execFileSync("adb", args, { maxBuffer: 64e6, timeout: 60_000, ...opts });
const sh = (cmd) => adb(["shell", cmd]).toString().trim();
const set = async (on) => console.log("stand-in:", await (await fetch(`http://127.0.0.1:8899/set?on=${on}`)).text());

let n = 0;
async function shot(name, words) {
  const file = `${String(++n).padStart(2, "0")}-${name}.png`;
  writeFileSync(`${OUT}/${file}`, adb(["exec-out", "screencap", "-p"]));
  say(`**${file}** ${words}`);
}
/** What's on the screen, as Android tells it to screen readers. */
function nodes(note) {
  let xml = "";
  for (let i = 0; i < 4 && !xml.includes("<hierarchy"); i++) {
    try {
      sh("uiautomator dump /sdcard/ui.xml");
      xml = adb(["exec-out", "cat", "/sdcard/ui.xml"]).toString();
    } catch {
      /* the screen is still moving */
    }
  }
  if (note) writeFileSync(`${OUT}/notes/${note}.xml`, xml);
  const plain = (s) => s.replace(/&#10;/g, " ").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, "&");
  return [...xml.matchAll(/<node [^>]*>/g)].map(([tag]) => {
    const of = (k) => plain(new RegExp(` ${k}="([^"]*)"`).exec(tag)?.[1] ?? "");
    const [l, t, r, b] = (of("bounds").match(/-?\d+/g) ?? [0, 0, 0, 0]).map(Number);
    return { text: of("text"), desc: of("content-desc"), id: of("resource-id"), cls: of("class"), pkg: of("package"), l, t, r, b, x: Math.round((l + r) / 2), y: Math.round((t + b) / 2) };
  });
}
const tap = (p) => sh(`input tap ${p.x} ${p.y}`);
async function find(test, note, tries = 5) {
  for (let i = 0; i < tries; i++) {
    const hit = nodes(note).find(test);
    if (hit) return hit;
    await wait(2);
  }
  return null;
}
const named = (re) => (x) => re.test(x.text) || re.test(x.desc);

/** The app's page, through the debugging door every debug build has. */
async function page(js) {
  const pid = sh(`pidof ${PKG}`).split(" ")[0];
  adb(["forward", "tcp:9333", `localabstract:webview_devtools_remote_${pid}`]);
  const tabs = await (await fetch("http://127.0.0.1:9333/json")).json();
  const ws = new WebSocket(tabs.find((t) => t.type === "page").webSocketDebuggerUrl);
  await new Promise((ok, no) => ((ws.onopen = ok), (ws.onerror = no)));
  const answer = new Promise((ok) => (ws.onmessage = (m) => ok(JSON.parse(m.data))));
  ws.send(JSON.stringify({ id: 1, method: "Runtime.evaluate", params: { expression: js, awaitPromise: true, returnByValue: true } }));
  const { result } = await answer;
  ws.close();
  return result?.result?.value;
}
const open = (url = `${SITE}/`) => sh(`am start -W -n ${PKG}/.MainActivity -a android.intent.action.VIEW -d '${url}'`);
const home = () => sh("input keyevent KEYCODE_HOME");
const NORMAN = "mode=daily&lat=35.22&lon=-97.44&name=Norman%2C%20OK";

/** The settings somebody makes in the app: a place, notifications on, a language. */
const settle = (language) =>
  page(`(() => {
    const app = JSON.parse(localStorage.getItem("stormcentral:v1") ?? localStorage.getItem(Object.keys(localStorage).find((k) => /"location"/.test(localStorage.getItem(k)) && /"units"/.test(localStorage.getItem(k)))) ?? "{}");
    const key = Object.keys(localStorage).find((k) => /"location"/.test(localStorage.getItem(k)) && /"units"/.test(localStorage.getItem(k)));
    if (key) { app.state.language = "${language}"; app.state.placeAsked = true; localStorage.setItem(key, JSON.stringify(app)); }
    localStorage.setItem("stormcentral:alerts:v1", JSON.stringify({ state: { places: [], rules: [], settings: { enabled: true, level: "warnings", watchCurrent: true } }, version: 1 }));
    return key + " " + Object.keys(localStorage).join();
  })()`);

const shown = () => sh("dumpsys notification --noredact").split("\n").filter((l) => /android\.title=|android\.bigText=|android\.text=/.test(l)).map((l) => l.trim());
const lock = async () => {
  if (/mWakefulness=Awake/.test(sh("dumpsys power"))) sh("input keyevent KEYCODE_POWER");
  await wait(3);
};
const wake = async () => {
  sh("input keyevent KEYCODE_WAKEUP");
  await wait(3);
};
const unlock = async () => {
  await wake();
  sh("wm dismiss-keyguard");
  await wait(2);
};
/** Has Android run the app's own check, as it does every 15 minutes. */
async function check() {
  const jobs = [...sh("dumpsys jobscheduler").matchAll(/JOB (?:\S+:)?#?u0a\d+\/(\d+)[^\n]*/g)].filter((m) => m[0].includes(PKG)).map((m) => m[1]);
  console.log("jobs", jobs.join());
  for (const id of new Set(jobs)) {
    try {
      console.log(sh(`cmd jobscheduler run -f -n androidx.work.systemjobscheduler ${PKG} ${id}`));
    } catch (e) {
      console.log(String(e).slice(0, 200));
    }
  }
}

const steps = {
  async "the app's first page"() {
    await set("");
    open();
    await wait(40);
    await shot("first-page", "The app as somebody sees it who has just installed it.");
  },
  async "turning notifications on"() {
    await page(`location.href = "${SITE}/settings#alerts"`);
    await wait(15);
    // The switch itself, as a finger presses it: Android only asks what somebody has asked for.
    const there = await page(`(async () => {
      const s = [...document.querySelectorAll("[role=switch]")].find((x) => x.closest("label")?.textContent.trim() === "Notify me");
      s?.scrollIntoView({ block: "center" });
      await new Promise((r) => setTimeout(r, 800));
      s?.click();
      return location.href + " " + (s ? s.outerHTML.slice(0, 200) : "no switch: " + document.body.innerText.slice(0, 600));
    })()`);
    console.log("switch", there);
    await wait(6);
    await shot("asks", "Notifications switched on in the settings: Android has to ask whether the app may.");
    const allow = await find((x) => /permission_allow_button/.test(x.id) || x.text === "Allow", "asks", 3);
    say(allow ? "Android asked." : "**Android did not ask.**");
    if (allow) tap(allow);
    else sh(`pm grant ${PKG} android.permission.POST_NOTIFICATIONS`);
    await wait(4);
    await shot("asked", "The settings after the answer.");
  },
  async "Daily"() {
    console.log("page", await page("location.href + ' ' + document.title + ' ' + navigator.userAgent"));
    open(`${SITE}/?${NORMAN}`);
    await wait(20);
    console.log("settings", await settle("en"));
    await page("location.reload()");
    await wait(25);
    await shot("daily", "Daily for Norman, Oklahoma, without a warning.");
  },
  async "Broadcast"() {
    await page(`location.href = "${SITE}/broadcast"`);
    await wait(30);
    await shot("broadcast-upright", "Broadcast with the phone upright: the clock and the gesture bar.");
    sh("settings put system accelerometer_rotation 0; settings put system user_rotation 1");
    await wait(8);
    await shot("broadcast-wide", "Broadcast with the phone on its side.");
    sh("settings put system user_rotation 0");
    await wait(4);
    await page(`location.href = "${SITE}/?${NORMAN}"`);
    await wait(15);
  },
  async "notifications in English"() {
    await warn("tornado", "en");
    await warn("flood", "en");
  },
  async "widgets in English"() {
    await set("tornado");
    open(`${SITE}/?${NORMAN}`);
    await wait(10);
    await page("location.reload()");
    await wait(30);
    await shot("daily-tornado", "Daily under the tornado warning.");
    home();
    await wait(3);
    await shot("home-before", "The home screen before.");
    await addWidgets();
    await wait(5);
    await shot("widgets-english", "The app in English on an English phone.");
  },
  async "everything in Spanish on an English phone"() {
    open(`${SITE}/?${NORMAN}`);
    await wait(12);
    console.log("settings", await settle("es"));
    await page("location.reload()");
    await wait(30);
    await shot("daily-spanish", "Daily with the app in Spanish.");
    home();
    await wait(5);
    await shot("widgets-spanish", "The app in Spanish on an English phone.");
    await warn("tornado", "es");
    await warn("flood", "es");
  },
};

async function warn(kind, lang) {
  // Told once only: without any on, the app forgets it.
  await set("");
  open(`${SITE}/?${NORMAN}`);
  await wait(15);
  home();
  sh("cmd statusbar expand-notifications");
  await wait(2);
  const clear = nodes().find(named(/^Clear all$/));
  if (clear) tap(clear);
  await wait(2);
  sh("cmd statusbar collapse");
  await lock();
  await set(kind);
  await check();
  await wait(12);
  let seen = shown();
  if (!seen.some((l) => (kind === "tornado" ? /tornado/i : /flood|inundaci/i).test(l))) {
    console.log("not by the schedule, so by opening the app");
    await unlock();
    open(`${SITE}/?${NORMAN}`);
    await wait(25);
    home();
    await lock();
    await wait(2);
    seen = shown();
  }
  say(`Android has, ${kind}, ${lang}:\n\`\`\`\n${seen.join("\n")}\n\`\`\``);
  await wake();
  await shot(`lock-${kind}-${lang}`, `The ${kind} warning on the lock screen, as it comes (${lang}).`);
  const all = nodes(`lock-${kind}-${lang}`);
  const more = all.find((x) => /expand_button/.test(x.id)) ?? all.find((x) => x.desc === "Expand");
  if (more) {
    tap(more);
    await wait(2);
    await shot(`lock-${kind}-${lang}-open`, `The same, opened.`);
  } else say(`No button to open the ${kind} notification was found (notes/lock-${kind}-${lang}.xml).`);
  await unlock();
  sh("cmd statusbar expand-notifications");
  await wait(2);
  await shot(`shade-${kind}-${lang}`, `The same in the list pulled down from the top.`);
  sh("cmd statusbar collapse");
}

/** By hand, as people do: a long press on the home screen, Widgets, the app, and the widget pulled onto the page. */
async function addWidgets() {
  sh("input swipe 540 1150 540 1150 1300");
  await wait(2);
  const menu = await find(named(/^Widgets$/), "home-menu");
  if (!menu) throw new Error("no menu on the home screen");
  tap(menu);
  await wait(4);
  await shot("widget-list", "The phone's list of widgets.");
  let app = await find(named(/Storm Central/), "widget-list", 2);
  for (let i = 0; !app && i < 12; i++) {
    sh("input swipe 540 1900 540 900 500");
    await wait(1.5);
    app = nodes("widget-list").find(named(/Storm Central/));
  }
  if (!app) throw new Error("the app isn't in the list of widgets");
  tap(app);
  await wait(4);
  await shot("widget-choice", "The app's widgets, as the phone offers them.");
  const all = nodes("widget-choice");
  const first = all.find((x) => /widget_preview|WidgetCell|widget_cell/i.test(x.id + x.cls) && x.r - x.l > 150);
  if (!first) throw new Error("no preview to pull");
  sh(`input draganddrop ${first.x} ${first.y} 540 700 3000`);
  await wait(6);
  home();
  await wait(2);
}

for (const [name, step] of Object.entries(steps)) {
  say(`## ${name}`);
  try {
    await step();
  } catch (err) {
    say(`This step stopped: ${String(err?.stack ?? err).split("\n").slice(0, 3).join(" ").slice(0, 400)}`);
    try {
      await shot("stopped", "Where it stopped.");
      nodes(`stopped-${n}`);
    } catch {
      /* no phone any more */
    }
  }
}
writeFileSync(`${OUT}/notes/logcat.txt`, adb(["logcat", "-d", "-t", "6000"]));
writeFileSync(`${OUT}/notes/check.txt`, sh(`run-as ${PKG} cat shared_prefs/${PKG}.alerts.xml`));
