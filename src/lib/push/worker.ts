/// <reference lib="webworker" />
/**
 * The part of the service worker that our server can wake: public/sw.js loads it as /sw-push.js
 * (scripts/build-push-worker.mjs).
 */
import type { SavedPlace } from "../alerting/types";
import { addWords } from "../i18n/core";
import { EVENTS } from "../i18n/es/events";
import { fillEs } from "../i18n/es/fill";
import { LIB } from "../i18n/es/lib";
import { NOTIFY } from "../i18n/es/notify";
import { PUSH } from "../i18n/es/push";
import { sayTold } from "../warning-told";
import { register, registrationOf } from "./registration";
import { closeOld, showingIn, showNote } from "./show";
import { inTurn, pushStore, type PushState } from "./store";
import { listedIn, notesFor, type Note, type NoteData, type TellIO } from "./tell";

declare const self: ServiceWorkerGlobalScope;

addWords("es", { ...LIB, ...EVENTS, ...NOTIFY, ...PUSH }, fillEs);

/** So long after the last contact our server is told that this browser is still here. */
const RENEW_MS = 5 * 86_400_000;
/** Safari counts a message as unseen after half a minute. Long before that something has to be on the screen. */
const AT_MOST_MS = 12_000;

const io: TellIO = {
  now: Date.now,
  store: pushStore,
  async serverTime() {
    const res = await fetch("/api/push/key?for=browser", { cache: "no-store", signal: AbortSignal.timeout(4000) });
    return Date.parse(res.headers.get("date") ?? "") || null;
  },
  showing: () => showingIn(self.registration),
  async alertsAt(p: SavedPlace, now: number) {
    const res = await fetch(`https://api.weather.gov/alerts/active?status=actual&point=${p.lat.toFixed(4)},${p.lon.toFixed(4)}`, { cache: "no-store", signal: AbortSignal.timeout(5000) });
    return res.ok ? listedIn(await res.json(), now) : null;
  },
};

/** For when even deciding what to show has gone wrong. */
const LAST_RESORT: Note = { title: "New weather alert near one of your places", body: "Open Storm Central to see whether it's for you.", silent: false, data: { tag: "stormcentral-push", at: 0 } };

async function tell(json: string | undefined) {
  let shown = false;
  /** Set once it's too late for what is still being worked out. */
  let late = false;
  let sure: number | undefined;
  const work = inTurn(async () => {
    const { notes, later, ...time } = await notesFor(json, io);
    sure = time.sure;
    if (late) return;
    for (const note of notes) {
      await showNote(self.registration, note);
      shown = true;
    }
    await later().catch(() => {});
  }).catch(() => {});
  await Promise.race([work, new Promise((r) => setTimeout(r, AT_MOST_MS))]);
  if (!shown) {
    late = true;
    await showNote(self.registration, LAST_RESORT);
  }
  if (sure != null) await closeOld(self.registration, (end) => end <= sure!);
}

/** Notes that a message came, and registers again when the last time was days ago, or when `subscription` is a new one. */
async function renew(subscription: PushSubscription | null, always = false) {
  const [state, config] = [await pushStore.get("state"), await pushStore.get("config")];
  if (!state?.on || !config) return;
  const now = Date.now();
  let next: PushState = always ? state : { ...state, heardAt: now };
  if (subscription && (always || now - (state.registeredAt ?? 0) > RENEW_MS)) {
    const body = registrationOf(config, subscription.toJSON());
    if (body) next = await register(next, body, now);
  }
  // The page may have changed it meanwhile: switched off stays off.
  if ((await pushStore.get("state"))?.on) await pushStore.set("state", next);
}

self.addEventListener("push", (event) => {
  // Every one ends in a notification, and an open page may take seconds to ask.
  sayTold();
  let json: string | undefined;
  try {
    json = event.data?.text();
  } catch {
    /* Nothing in it that can be read: there's still something to say. */
  }
  event.waitUntil(tell(json).then(() => self.registration.pushManager.getSubscription()).then((s) => renew(s)).catch(() => {}));
});

/** The push service has given this browser another address. Not in Safari, where opening the app finds out. */
self.addEventListener("pushsubscriptionchange", (event) => {
  const { oldSubscription, newSubscription } = event as unknown as { oldSubscription?: PushSubscription; newSubscription?: PushSubscription };
  (event as ExtendableEvent).waitUntil(
    (async () => {
      const key = oldSubscription?.options.applicationServerKey;
      const now = newSubscription ?? (await self.registration.pushManager.getSubscription()) ?? (key ? await self.registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key }) : null);
      await renew(now, true);
    })().catch(() => {}),
  );
});

/** A tap on a warning: the app opens with its place. Runs before the listener in sw.js, which brings the app up. */
self.addEventListener("notificationclick", (event) => {
  const place = (event.notification.data as Partial<NoteData> | null)?.place;
  if (!place) return;
  event.waitUntil(
    pushStore
      .set("open", { ...place, at: Date.now() })
      .then(() => self.clients.matchAll({ type: "window", includeUncontrolled: true }))
      .then((all) => all.forEach((c) => c.postMessage({ type: "stormcentral:open-place" })))
      .catch(() => {}),
  );
});
