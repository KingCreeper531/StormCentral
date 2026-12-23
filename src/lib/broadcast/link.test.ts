import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NEW_SESSION, type AirSession } from "@/store/air-store";
import { cleanSession, connectAirLink, GONE_MS, HIDDEN_GONE_MS, OPENING_MS, pictureSize, type AirLinkOptions, type Linked, type PictureNews, type PictureState } from "./link";

/** Channels of one browser: what one says, all the others hear. */
function air() {
  const open = new Set<{ onmessage: ((e: MessageEvent) => void) | null }>();
  return () => {
    const me = {
      onmessage: null as ((e: MessageEvent) => void) | null,
      postMessage(data: unknown) {
        for (const c of [...open]) if (c !== me) c.onmessage?.({ data: structuredClone(data) } as MessageEvent);
      },
      close: () => void open.delete(me),
    };
    open.add(me);
    return me;
  };
}

function store<T extends object>(value: T): Linked<T> {
  const heard = new Set<(now: T, before: T) => void>();
  let now = value;
  return {
    get: () => now,
    set: (patch) => {
      const before = now;
      now = { ...now, ...patch };
      heard.forEach((h) => h(now, before));
    },
    subscribe: (h) => {
      heard.add(h);
      return () => heard.delete(h);
    },
  };
}

const NEWS: PictureNews = { width: 1920, height: 1080, full: false, lead: null, newest: null };
const window = (channel: ReturnType<typeof air>, o: Partial<AirLinkOptions> & Pick<AirLinkOptions, "role">, start: Partial<AirSession> = {}) => {
  const session = store<AirSession>({ ...NEW_SESSION, ...start });
  const archive = store<{ at: number | null }>({ at: null });
  const link = connectAirLink({ desk: "a", session, archive, channel, now: () => Date.now(), news: () => NEWS, ...o });
  return { session, archive, link };
};

describe("the controls and the picture's window", () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  it("agree on what's on air, whichever says it", () => {
    const channel = air();
    const desk = window(channel, { role: "desk" }, { since: 5 });
    const picture = window(channel, { role: "picture" });
    expect(picture.session.get().since).toBe(5);
    desk.session.set({ pick: { id: "x" }, held: true });
    expect(picture.session.get()).toMatchObject({ pick: { id: "x" }, held: true });
    // The tour runs in the picture's window.
    picture.session.set({ scene: "s2", sceneTurn: 3 });
    expect(desk.session.get()).toMatchObject({ scene: "s2", sceneTurn: 3, pick: { id: "x" } });
    desk.archive.set({ at: 1000 });
    expect(picture.archive.get().at).toBe(1000);
  });

  it("say the picture is lost when its window closes, also when the browser hides it after its goodbye", () => {
    const doc = new EventTarget(), win = new EventTarget();
    vi.stubGlobal("document", doc);
    vi.stubGlobal("window", win);
    const channel = air();
    const states: PictureState[] = [];
    let away = false;
    window(channel, { role: "picture", hidden: () => away });
    vi.unstubAllGlobals();
    window(channel, { role: "desk", onPicture: (s) => states.push(s) });
    expect(states.at(-1)).toBe("open");
    win.dispatchEvent(new Event("pagehide"));
    away = true;
    doc.dispatchEvent(new Event("visibilitychange"));
    // It may be a reload: a moment first.
    expect(states.at(-1)).toBe("opening");
    vi.advanceTimersByTime(GONE_MS + 3000);
    expect(states.at(-1)).toBe("lost");
  });

  it("keep apart from another broadcast in the same browser", () => {
    const channel = air();
    const desk = window(channel, { role: "desk" });
    const other = window(channel, { role: "picture", desk: "b" });
    desk.session.set({ held: true });
    expect(other.session.get().held).toBe(false);
  });

  it("the controls that were reloaded learn from the picture that it's on air", () => {
    const channel = air();
    const first = window(channel, { role: "desk" }, { since: 77, scene: "s1" });
    window(channel, { role: "picture" });
    first.link.close();
    const again = window(channel, { role: "desk" });
    expect(again.session.get()).toMatchObject({ since: 77, scene: "s1" });
  });

  it("the picture that was reloaded gets the view the controls have", () => {
    const channel = air();
    window(channel, { role: "desk", view: () => ({ lat: 40, lon: -100, zoom: 9 }) });
    const onView = vi.fn();
    window(channel, { role: "picture", onView });
    expect(onView).toHaveBeenCalledWith({ lat: 40, lon: -100, zoom: 9 });
  });

  it("a tilt in 3D goes along with the view, and by itself when nobody moved the map", () => {
    const channel = air();
    const tilt = { pitch: 50, bearing: 20 };
    const onView = vi.fn();
    const onTilt = vi.fn();
    const desk = window(channel, { role: "desk", tilt: () => tilt });
    const first = window(channel, { role: "picture", onView, onTilt });
    expect(onTilt).toHaveBeenLastCalledWith(tilt, undefined);
    desk.link.sendTilt({ pitch: 0, bearing: 0 }, 700);
    expect(onTilt).toHaveBeenLastCalledWith({ pitch: 0, bearing: 0 }, 700);
    desk.link.sendView({ lat: 40, lon: -100, zoom: 9, ...tilt });
    expect(onView).toHaveBeenLastCalledWith({ lat: 40, lon: -100, zoom: 9, ...tilt });
    first.link.close();
  });

  it("the picture says which scan it shows, and gets the settings as the controls have them", () => {
    const channel = air();
    const onScan = vi.fn();
    const onSaved = vi.fn();
    const desk = window(channel, { role: "desk", onScan, settings: () => [{ key: "app", state: { units: "metric" } }] });
    const picture = window(channel, { role: "picture", onSaved });
    // A picture that opens gets them all.
    expect(onSaved).toHaveBeenCalledWith({ key: "app", state: { units: "metric" } });
    picture.link.sendScan(2);
    expect(onScan).toHaveBeenLastCalledWith(2);
    desk.link.saved({ key: "draw", state: { shapes: [] }, was: { shapes: [1] } });
    expect(onSaved).toHaveBeenLastCalledWith({ key: "draw", state: { shapes: [] }, was: { shapes: [1] } });
  });

  it("the controls know whether viewers can see the picture", () => {
    const channel = air();
    const states: PictureState[] = [];
    let away = false;
    const desk = window(channel, { role: "desk", onPicture: (s) => states.push(s) });
    vi.advanceTimersByTime(10_000);
    expect(states).toEqual(["none"]);
    desk.link.expect();
    expect(states.at(-1)).toBe("opening");
    const picture = window(channel, { role: "picture", hidden: () => away });
    expect(states.at(-1)).toBe("open");
    away = true;
    picture.link.tell();
    expect(states.at(-1)).toBe("covered");
    away = false;
    picture.link.tell();
    expect(states.at(-1)).toBe("open");
    // Closed by hand: a reload would say hello again within a moment.
    picture.link.close();
    expect(states.at(-1)).toBe("opening");
    vi.advanceTimersByTime(GONE_MS + 2_000);
    expect(states.at(-1)).toBe("lost");
  });

  it("a window that never opens, or stops answering, is lost", () => {
    const channel = air();
    let state: PictureState = "none";
    const desk = window(channel, { role: "desk", onPicture: (s) => (state = s) });
    desk.link.expect();
    vi.advanceTimersByTime(OPENING_MS + 2_500);
    expect(state).toBe("lost");
  });

  it("a covered window gets longer, because its timers hardly run", () => {
    let clock = 0;
    const channel = air();
    let state: PictureState = "none";
    window(channel, { role: "desk", now: () => clock, onPicture: (s) => (state = s) });
    // One that only speaks up when told to, like a sleeping window.
    const ch = channel();
    ch.postMessage({ t: "here", role: "picture", desk: "a", hidden: true, news: NEWS });
    expect(state).toBe("covered");
    clock = HIDDEN_GONE_MS - 1;
    vi.advanceTimersByTime(2_000);
    expect(state).toBe("covered");
    clock = HIDDEN_GONE_MS + 1;
    vi.advanceTimersByTime(2_000);
    expect(state).toBe("lost");
  });

  it("hidden controls get longer too: the picture doesn't take them for gone each time the browser rests their timers", () => {
    let clock = 0;
    const channel = air();
    const there: boolean[] = [];
    window(channel, { role: "picture", now: () => clock, onDesk: (d) => there.push(d) });
    // The controls behind another tab: they say so, and then hardly speak.
    channel().postMessage({ t: "here", role: "desk", desk: "a", hidden: true });
    expect(there).toEqual([true]);
    clock = 62_000;
    vi.advanceTimersByTime(2_000);
    expect(there).toEqual([true]);
    // Closed or frozen by the browser: in the end they are gone.
    clock = HIDDEN_GONE_MS + 1;
    vi.advanceTimersByTime(2_000);
    expect(there).toEqual([true, false]);
  });

  it("both say at once when they are hidden, and when they can be seen again", () => {
    const channel = air();
    const said: unknown[] = [];
    const ear = channel();
    ear.onmessage = (e) => e.data.t === "here" && said.push([e.data.role, e.data.hidden]);
    let away = false;
    for (const role of ["desk", "picture"] as const) {
      const doc = new EventTarget();
      vi.stubGlobal("document", doc);
      vi.stubGlobal("window", new EventTarget());
      const { link } = window(channel, { role, hidden: () => away });
      vi.unstubAllGlobals();
      said.length = 0;
      away = true;
      doc.dispatchEvent(new Event("visibilitychange"));
      away = false;
      doc.dispatchEvent(new Event("visibilitychange"));
      expect(said).toEqual([[role, true], [role, false]]);
      link.close();
    }
  });

  it("only ending the broadcast closes the picture; closing the controls doesn't", () => {
    const channel = air();
    const onEnd = vi.fn();
    const onDesk = vi.fn();
    const desk = window(channel, { role: "desk" });
    window(channel, { role: "picture", onEnd, onDesk });
    expect(onDesk).toHaveBeenLastCalledWith(true);
    desk.link.close();
    expect(onEnd).not.toHaveBeenCalled();
    expect(onDesk).toHaveBeenLastCalledWith(false);
    let state: PictureState = "none";
    const again = window(channel, { role: "desk", onPicture: (s) => (state = s) });
    expect(state).toBe("open");
    again.link.end();
    expect(onEnd).toHaveBeenCalledOnce();
    expect(state).toBe("none");
  });

  it("a picture that ended isn't called lost when its window goes", () => {
    const channel = air();
    const states: PictureState[] = [];
    const desk = window(channel, { role: "desk", onPicture: (s) => states.push(s) }, { since: 5 });
    const onEnd = vi.fn();
    const picture = window(channel, { role: "picture", onEnd });
    desk.link.end();
    expect(onEnd).toHaveBeenCalledOnce();
    // A moment later, in its own window.
    picture.session.set({ since: null });
    picture.link.close();
    vi.advanceTimersByTime(OPENING_MS + GONE_MS);
    expect(states.at(-1)).toBe("none");
  });

  it("takes every part of a session from the other window", () => {
    const all: AirSession = { pick: { id: "x" }, follow: false, held: true, heldSince: 1, heldReplay: true, scene: "s", sceneTurn: 2, tour: true, playing: false, at: 3, bare: true, since: 4 };
    expect(Object.keys(all).sort()).toEqual(Object.keys(NEW_SESSION).sort());
    expect(cleanSession(all)).toEqual(all);
  });

  it("takes nothing it doesn't know from the other window", () => {
    expect(cleanSession({ pick: { id: 5 }, held: "yes", scene: "s", since: Number.NaN, evil: 1, tour: true, playing: 1, at: 5 })).toEqual({ scene: "s", tour: true, at: 5 });
    expect(cleanSession(null)).toEqual({});
    expect(cleanSession({ pick: "none", since: null, playing: false })).toEqual({ pick: "none", since: null, playing: false });
  });
});

describe("the picture's window", () => {
  it("is as large as the video, or as the screen allows, in the picture's shape", () => {
    expect(pictureSize(false, { width: 3840, height: 2160 })).toEqual({ width: 1920, height: 1080 });
    const small = pictureSize(false, { width: 1366, height: 728 });
    expect(small.width / small.height).toBeCloseTo(16 / 9, 1);
    expect(small.height).toBeLessThan(728);
    const tall = pictureSize(true, { width: 1920, height: 1040 });
    expect(tall.width / tall.height).toBeCloseTo(9 / 16, 1);
    expect(tall.height).toBeLessThan(1040);
  });
});
