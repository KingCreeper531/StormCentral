/**
 * The controls (/broadcast/desk) and the picture in a window of its own
 * (/broadcast?desk=…) as one broadcast, over a BroadcastChannel: same origin
 * only, and every message carries the id of the controls that opened the
 * picture, so two broadcasts at once keep apart.
 *
 * What crosses:
 * - the session both ways (store/air-store.ts): what leads, the scene, the
 *   tour, "hold the picture", since when it's on air;
 * - where the map was moved by hand, and how it's tilted in 3D, both ways;
 * - the scan on screen from the picture, so the preview shows the same one;
 * - the saved settings that were changed, both ways, as they are in that
 *   window: in storage they may be another tab's by now; and the archive's
 *   moment, which isn't saved;
 * - "still here" every two seconds from both, with whether their window can
 *   be seen: a covered picture stands still in most browsers, and the timers of
 *   a page behind others hardly run, so it speaks up about once a minute.
 *
 * The picture goes on by itself when the controls are closed or reload, and
 * tells them everything when they're back, the settings too: what viewers see
 * stays as it is.
 */
import { NEW_SESSION, type AirSession } from "@/store/air-store";

export const AIR_CHANNEL = "stormcentral-air";
/** A window that hasn't said it's there for this long is gone. */
export const GONE_MS = 6_000;
/** A hidden window's timers run about once a minute (Chrome throttles them). */
export const HIDDEN_GONE_MS = 90_000;
/** A picture's window that was just opened, or that reloads, gets this long. */
export const OPENING_MS = 25_000;
const HEARTBEAT_MS = 2_000;

/** How the map is tilted and turned while 3D terrain is on, in degrees. */
export interface AirTilt {
  pitch: number;
  bearing: number;
}

/** Where the map looks, with the zoom it has in the picture's own window. */
export interface AirView extends Partial<AirTilt> {
  lat: number;
  lon: number;
  zoom: number;
}

/** One of the saved settings' stores, as it would be saved. */
export interface SavedState {
  key: string;
  state: unknown;
  /** The settings that were changed, as they were before. Without it all of them are to be taken over. */
  was?: Record<string, unknown>;
}

/** What the picture's window says about itself. */
export interface PictureNews {
  width: number;
  height: number;
  full: boolean;
  /** The warning that leads there. */
  lead: string | null;
  /** The Pro view's newest scan, for the sign. */
  newest: number | null;
  /** A radar on screen there shows the ground instead of the weather. */
  sick?: boolean;
  /** Only older pictures of the loop do. */
  sickBefore?: boolean;
}

/** none: never opened. opening: not heard from yet. lost: was there, and is gone without "End broadcast". */
export type PictureState = "none" | "opening" | "open" | "covered" | "lost";

type Body =
  | { t: "session"; s: Partial<AirSession> }
  | { t: "view"; v: AirView }
  /** Only that, with a button (it takes `ms`) or for a window that just opened. */
  | ({ t: "tilt"; ms?: number } & AirTilt)
  | { t: "scan"; at: number }
  | { t: "archive"; at: number | null }
  | ({ t: "saved" } & SavedState)
  /** Just opened (or reloaded): the other one answers with all it knows. */
  | { t: "hello" }
  | { t: "here"; hidden: boolean; news?: PictureNews }
  | { t: "bye" }
  | { t: "end" };
type Role = "desk" | "picture";
export type AirMessage = Body & { role: Role; desk: string };

/** A store that is the same in both windows. */
export interface Linked<T> {
  get: () => T;
  set: (patch: Partial<T>) => void;
  subscribe: (heard: (now: T, before: T) => void) => () => void;
}

export interface AirLinkOptions {
  role: Role;
  /** The controls' id; the picture has it in its address. */
  desk: string;
  session: Linked<AirSession>;
  archive: Linked<{ at: number | null }>;
  /** Where the map was moved to by hand, for a window that just opened. */
  view?: () => AirView | null;
  /** How it's tilted, where it wasn't moved by hand; null without 3D terrain. */
  tilt?: () => AirTilt | null;
  /** The picture: what it says about itself. */
  news?: () => PictureNews;
  onView?: (v: AirView) => void;
  onTilt?: (tilt: AirTilt, ms?: number) => void;
  /** The controls: the scan on screen in the picture. */
  onScan?: (at: number) => void;
  /** These settings were changed in the other window. */
  onSaved?: (change: SavedState) => void;
  /** For a window that just opened or reloaded: all the settings as they are here. */
  settings?: () => readonly SavedState[];
  /** The controls: how the picture's window is doing. */
  onPicture?: (state: PictureState, news: PictureNews | null) => void;
  /** The picture: whether its controls are there. */
  onDesk?: (there: boolean) => void;
  /** The picture: the broadcast was ended. */
  onEnd?: () => void;
  /** Whether this window can't be seen. */
  hidden?: () => boolean;
  /** For tests. */
  channel?: (name: string) => Pick<BroadcastChannel, "postMessage" | "close"> & { onmessage: ((e: MessageEvent) => void) | null };
  now?: () => number;
}

export interface AirLink {
  sendView(v: AirView): void;
  sendTilt(tilt: AirTilt, ms?: number): void;
  /** The picture: this scan is on screen. */
  sendScan(at: number): void;
  /** These settings were changed here. */
  saved(change: SavedState): void;
  /** The picture: something about it changed. */
  tell(): void;
  /** The controls: a picture's window is opening. */
  expect(): void;
  /** The controls: the picture's window closes itself. */
  end(): void;
  close(): void;
}

/** Only what a session has, each part checked: another version of the page may be open in the other window. */
export function cleanSession(raw: unknown): Partial<AirSession> {
  const s = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const out: Partial<AirSession> = {};
  const time = (v: unknown) => v === null || (typeof v === "number" && Number.isFinite(v));
  const { pick } = s;
  if (pick === "auto" || pick === "none") out.pick = pick;
  else if (pick && typeof pick === "object" && typeof (pick as { id?: unknown }).id === "string") out.pick = { id: (pick as { id: string }).id };
  for (const k of ["follow", "held", "heldReplay", "tour", "playing", "bare"] as const) if (typeof s[k] === "boolean") out[k] = s[k] as boolean;
  for (const k of ["heldSince", "since", "at"] as const) if (k in s && time(s[k])) out[k] = s[k] as number | null;
  if (s.scene === null || typeof s.scene === "string") out.scene = s.scene as string | null;
  if (typeof s.sceneTurn === "number" && Number.isFinite(s.sceneTurn)) out.sceneTurn = s.sceneTurn;
  return out;
}

const FIELDS = Object.keys(NEW_SESSION) as (keyof AirSession)[];
const onlySession = (s: AirSession): AirSession => Object.fromEntries(FIELDS.map((k) => [k, s[k]])) as unknown as AirSession;

export function connectAirLink(o: AirLinkOptions): AirLink {
  const now = o.now ?? (() => Date.now());
  const ch = (o.channel ?? ((name) => new BroadcastChannel(name)))(AIR_CHANNEL);
  /** Applying what the other window sent: don't send it back. */
  let applying = false;
  const apply = (fn: () => void) => {
    applying = true;
    try {
      fn();
    } finally {
      applying = false;
    }
  };
  let leaving = false;
  const post = (m: Body) => {
    if (leaving) return;
    try {
      ch.postMessage({ ...m, role: o.role, desk: o.desk });
    } catch {
      // A closed channel (window going away): nothing to tell.
    }
  };

  let heard: { at: number; hidden: boolean } | null = null;
  let expected: number | null = null;
  let told = "";
  let news: PictureNews | null = null;
  const judge = () => {
    const t = now();
    const there = !!heard && t - heard.at <= (heard.hidden ? HIDDEN_GONE_MS : GONE_MS);
    if (o.role === "picture") {
      const say = String(there);
      if (say !== told) {
        told = say;
        o.onDesk?.(there);
      }
      return;
    }
    const waiting = expected != null && t - expected <= OPENING_MS;
    const state: PictureState = there ? (heard!.hidden ? "covered" : "open") : waiting ? "opening" : heard || expected != null ? "lost" : "none";
    if (there) expected = null;
    const say = JSON.stringify([state, news]);
    if (say === told) return;
    told = say;
    o.onPicture?.(state, state === "open" || state === "covered" ? news : null);
  };

  const hidden = o.hidden ?? (() => typeof document !== "undefined" && document.hidden);
  const beat = () => post({ t: "here", hidden: hidden(), ...(o.role === "picture" && { news: o.news?.() }) });
  const all = () => {
    for (const s of o.settings?.() ?? []) post({ t: "saved", ...s });
    post({ t: "session", s: onlySession(o.session.get()) });
    post({ t: "archive", at: o.archive.get().at });
    const v = o.view?.();
    const tilt = o.tilt?.();
    if (v) post({ t: "view", v });
    else if (tilt) post({ t: "tilt", ...tilt });
    beat();
  };

  const stopSession = o.session.subscribe((s, before) => {
    if (applying) return;
    const part = Object.fromEntries(FIELDS.filter((k) => s[k] !== before[k]).map((k) => [k, s[k]]));
    if (Object.keys(part).length) post({ t: "session", s: part });
  });
  const stopArchive = o.archive.subscribe((s, before) => {
    if (!applying && s.at !== before.at) post({ t: "archive", at: s.at });
  });

  ch.onmessage = (e: MessageEvent) => {
    const m = e.data as AirMessage;
    if (!m || typeof m !== "object" || m.desk !== o.desk || m.role === o.role) return;
    if (m.t !== "bye") heard = { at: now(), hidden: m.t === "here" ? !!m.hidden : (heard?.hidden ?? false) };
    switch (m.t) {
      case "session":
        apply(() => o.session.set(cleanSession(m.s)));
        break;
      case "archive":
        apply(() => o.archive.set({ at: typeof m.at === "number" ? m.at : null }));
        break;
      case "view":
        o.onView?.(m.v);
        break;
      case "tilt":
        o.onTilt?.({ pitch: m.pitch, bearing: m.bearing }, m.ms);
        break;
      case "scan":
        o.onScan?.(m.at);
        break;
      case "saved":
        o.onSaved?.({ key: m.key, state: m.state, was: m.was });
        break;
      case "hello":
        all();
        break;
      case "here":
        if (m.news) news = m.news;
        break;
      case "bye":
        // A window that reloads says goodbye and hello again: it gets a moment.
        if (o.role === "desk" && heard) expected = now() - OPENING_MS + GONE_MS;
        heard = o.role === "desk" ? { at: 0, hidden: false } : null;
        break;
      case "end":
        // Its last word was said for it: closing now isn't getting lost.
        leaving = true;
        o.onEnd?.();
        break;
    }
    judge();
  };

  post({ t: "hello" });
  beat();
  const timer = setInterval(() => {
    beat();
    judge();
  }, HEARTBEAT_MS);
  // Going hidden or coming back is said at once.
  const seen = () => beat();
  const gone = () => {
    post({ t: "bye" });
    // The goodbye is the last word: a window that closes turns hidden after it, and must not count as covered.
    leaving = true;
  };
  // Kept by the browser and shown again: it's still the same window.
  const again = (e: PageTransitionEvent) => {
    leaving = false;
    if (!e.persisted) return;
    post({ t: "hello" });
    beat();
  };
  if (typeof document !== "undefined") {
    document.addEventListener("visibilitychange", seen);
    window.addEventListener("pagehide", gone);
    window.addEventListener("pageshow", again);
  }

  return {
    sendView: (v) => post({ t: "view", v }),
    sendTilt: ({ pitch, bearing }, ms) => post({ t: "tilt", pitch, bearing, ms }),
    sendScan: (at) => post({ t: "scan", at }),
    saved: (change) => post({ t: "saved", ...change }),
    tell: beat,
    expect() {
      expected = now();
      judge();
    },
    end() {
      post({ t: "end" });
      heard = null;
      expected = null;
      news = null;
      judge();
    },
    close() {
      clearInterval(timer);
      if (typeof document !== "undefined") {
        document.removeEventListener("visibilitychange", seen);
        window.removeEventListener("pagehide", gone);
        window.removeEventListener("pageshow", again);
      }
      stopSession();
      stopArchive();
      post({ t: "bye" });
      ch.onmessage = null;
      ch.close();
    },
  };
}

const ID_KEY = "stormcentral:air-desk";

const isId = (v: string | null): v is string => !!v && /^[a-z0-9]{4,16}$/.test(v);
/** The controls a picture belongs to, from its address; null for a picture of its own. */
export const deskIn = (search: string): string | null => {
  const id = new URLSearchParams(search).get("desk");
  return isId(id) ? id : null;
};

/** This tab's id as the controls: the one in its address (opened from a picture), else the same after a reload, so an open picture stays its own. */
export function deskId(): string {
  const fresh = () => Math.random().toString(36).slice(2, 10).padEnd(6, "0");
  try {
    const given = deskIn(window.location.search);
    if (given) sessionStorage.setItem(ID_KEY, given);
    const saved = sessionStorage.getItem(ID_KEY);
    if (isId(saved)) return saved;
    const id = fresh();
    sessionStorage.setItem(ID_KEY, id);
    return id;
  } catch {
    return fresh();
  }
}

/** The address of the picture that belongs to these controls. */
export const pictureUrl = (desk: string) => `/broadcast?desk=${encodeURIComponent(desk)}`;
export const pictureName = (desk: string) => `stormcentral-picture-${desk}`;

/** The size of a new picture's window: as large as a video wants it, as far as the screen has room. */
export function pictureSize(tall: boolean, screen: { width: number; height: number }): { width: number; height: number } {
  const [w, h] = tall ? [1080, 1920] : [1920, 1080];
  const k = Math.min(1, (screen.width * 0.9) / w, (screen.height * 0.86) / h);
  return { width: Math.round(w * k), height: Math.round(h * k) };
}

/** Opens the picture's window, or brings it back. Null where the browser or app doesn't open one. Only from a click or a key. */
export function openPicture(desk: string, tall: boolean): Window | null {
  const { width, height } = pictureSize(tall, { width: window.screen.availWidth, height: window.screen.availHeight });
  try {
    return window.open(pictureUrl(desk), pictureName(desk), `popup,width=${width},height=${height}`);
  } catch {
    return null;
  }
}
