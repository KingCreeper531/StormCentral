import { afterEach, describe, expect, it, vi } from "vitest";
import { replaceWebNotification, showWebNotification } from "./notify-web";
import { onTold } from "../warning-told";

const n = { id: 7, title: "Tornado Warning: Norman, OK", body: "Until 4:45 PM.", kind: "warning" as const };

/** A browser with this permission. `works`: whether a page may show one itself (Chrome on Android leaves it to the service worker). */
function browser(permission: NotificationPermission, works: boolean, registration?: object) {
  const made: Notification[] = [];
  class Notification {
    static permission = permission;
    body: string;
    onclose?: () => void;
    closed = false;
    constructor(public title: string, public options: NotificationOptions) {
      if (!works) throw new TypeError("Illegal constructor");
      this.body = options.body!;
      made.push(this);
    }
    close() {
      this.closed = true;
      this.onclose?.();
    }
  }
  vi.stubGlobal("window", { Notification });
  vi.stubGlobal("Notification", Notification);
  vi.stubGlobal("navigator", { serviceWorker: { getRegistration: async () => registration } });
  return made;
}

describe("showWebNotification", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("says whether it was shown, so a warning that wasn't is tried again", async () => {
    browser("granted", true);
    expect(await showWebNotification(n)).toBe(true);
    browser("denied", true);
    expect(await showWebNotification(n)).toBe(false);
  });

  it("leaves it to the service worker where the page can't", async () => {
    const showNotification = vi.fn(async () => {});
    browser("granted", false, { showNotification });
    expect(await showWebNotification(n)).toBe(true);
    expect(showNotification).toHaveBeenCalledWith(n.title, expect.objectContaining({ tag: "stormcentral-7", requireInteraction: true }));
    browser("granted", false, { showNotification: () => Promise.reject(new TypeError("no active worker")) });
    expect(await showWebNotification(n)).toBe(false);
    // Without one, waiting for it would never end.
    browser("granted", false);
    expect(await showWebNotification(n)).toBe(false);
  });
});

describe("in a desktop app that shows them itself", () => {
  afterEach(() => vi.unstubAllGlobals());
  /** With one notification up since `at`, told of by whoever. */
  function app(at: number, allowed: boolean | "refused" = true) {
    const made = browser(allowed ? "granted" : "denied", true);
    const up = new Map([["stormcentral-7", { tag: "stormcentral-7", title: n.title, body: n.body, at }]]);
    const show = vi.fn(async () => allowed === true);
    const nothing = () => {};
    Object.assign(window, { stormcentralDesktop: { platform: "win32", setTrayStatus: nothing, showWindow: nothing, getSettings: nothing, setSettings: nothing, notifications: { show, showing: async () => [...up.values()], close: (tag: string) => up.delete(tag) } } });
    return { made, up, show };
  }
  it("leaves them to the app, and hears when the system refuses one", async () => {
    const a = app(1000);
    expect(await showWebNotification(n)).toBe(true);
    expect(a.show).toHaveBeenCalledWith({ tag: "stormcentral-7", title: n.title, body: n.body, silent: false, stays: true });
    expect(a.made).toHaveLength(0);
    expect(await (app(1000, "refused"), showWebNotification(n))).toBe(false);
    // Put away, the page may not tell any more: the app's watcher does.
    const gone = app(1000, false);
    expect(await showWebNotification(n)).toBe(false);
    expect(gone.show).not.toHaveBeenCalled();
  });
  it("takes down and changes one that it didn't tell of itself, by a list that's newer", async () => {
    const a = app(1000);
    expect(await replaceWebNotification(7, null, 900)).toBe(false);
    expect(a.up.size).toBe(1);
    expect(await replaceWebNotification(7, { ...n, body: "Until 5:15 PM." }, 900)).toBe(true);
    expect(await replaceWebNotification(7, n, 2000)).toBe(true);
    expect(a.show).not.toHaveBeenCalled();
    expect(await replaceWebNotification(7, { ...n, body: "Until 5:15 PM." }, 2000)).toBe(true);
    expect(a.show).toHaveBeenCalledWith(expect.objectContaining({ body: "Until 5:15 PM.", silent: true }));
    expect(await replaceWebNotification(7, null, 2000)).toBe(true);
    expect(a.up.size).toBe(0);
    // Closed by hand: nothing comes back.
    a.show.mockClear();
    expect(await replaceWebNotification(7, n, 2000)).toBe(true);
    expect(a.show).not.toHaveBeenCalled();
  });
});

describe("word of a warning's notification", () => {
  afterEach(() => vi.unstubAllGlobals());
  it("reaches this page when one comes up, not when its words change or it's about something else", async () => {
    browser("granted", true);
    const heard = vi.fn();
    const stop = onTold(heard);
    const after = () => new Promise((r) => setTimeout(r, 50));
    await showWebNotification(n);
    await vi.waitFor(() => expect(heard).toHaveBeenCalledTimes(1));
    await showWebNotification(n, true);
    await showWebNotification({ ...n, id: 9, kind: "custom" });
    await after();
    expect(heard).toHaveBeenCalledTimes(1);
    stop();
    await showWebNotification(n);
    await after();
    expect(heard).toHaveBeenCalledTimes(1);
  });
});

describe("replaceWebNotification", () => {
  afterEach(() => vi.unstubAllGlobals());
  const later = { ...n, body: "Until 5:15 PM." };

  it("changes the one that's showing without a sound, and takes it down", async () => {
    const made = browser("granted", true);
    await showWebNotification(n);
    await replaceWebNotification(7, n, NaN);
    expect(made).toHaveLength(1);
    await replaceWebNotification(7, later, NaN);
    expect(made[1]).toMatchObject({ title: n.title, body: later.body, options: { tag: "stormcentral-7-page", silent: true } });
    // The browser closes the one whose place it took; that isn't the end of the new one.
    made[0]!.close();
    await replaceWebNotification(7, null, Date.now() + 1);
    expect(made[1]!.closed).toBe(true);
  });

  it("doesn't take one down by a list from before it was shown, or of no known time", async () => {
    const made = browser("granted", true);
    await showWebNotification(n);
    expect(await replaceWebNotification(7, null, Date.now() - 60_000)).toBe(false);
    expect(await replaceWebNotification(7, null, NaN)).toBe(false);
    expect(made[0]!.closed).toBe(false);
    // It's still up, so it isn't forgotten: a list from after it takes it down.
    expect(await replaceWebNotification(7, null, Date.now() + 1)).toBe(true);
    expect(made[0]!.closed).toBe(true);
  });

  it("doesn't change one by a list from before it was shown: there an emergency is still the warning it was", async () => {
    const made = browser("granted", true);
    await showWebNotification({ ...n, title: "Tornado Emergency: Home" });
    await replaceWebNotification(7, { ...n, title: "Tornado Warning: Home" }, Date.now() - 60_000);
    expect(made).toHaveLength(1);
    await replaceWebNotification(7, later, Date.now() + 1);
    expect(made[1]).toMatchObject({ body: later.body, options: { silent: true } });
  });

  it("leaves one alone that was closed or never shown", async () => {
    const made = browser("granted", true);
    await showWebNotification(n);
    made[0]!.close();
    await replaceWebNotification(7, later, NaN);
    await replaceWebNotification(8, later, NaN);
    await replaceWebNotification(8, null, Date.now() + 1);
    expect(made).toHaveLength(1);
  });

  it("asks the service worker for those it showed", async () => {
    const showing = { title: n.title, body: n.body, tag: "stormcentral-7", close: vi.fn() };
    const other = { title: "Another", body: "", tag: "stormcentral-8", close: vi.fn() };
    const showNotification = vi.fn(async () => {});
    const getNotifications = vi.fn(async () => [showing, other]);
    browser("granted", false, { showNotification, getNotifications });
    await replaceWebNotification(7, later, NaN);
    expect(showNotification).toHaveBeenCalledWith(n.title, expect.objectContaining({ body: later.body, silent: true }));
    await replaceWebNotification(7, null, Date.now() + 1);
    // Before it was shown anew, since Safari would keep both, and when it's over.
    expect(showing.close).toHaveBeenCalledTimes(2);
    expect(other.close).not.toHaveBeenCalled();
  });

  it("takes down and changes one from before the page was loaded again", async () => {
    const screen: { title: string; body: string; tag: string; data: unknown; silent: boolean; close: () => void }[] = [];
    const showNotification = async (title: string, o: NotificationOptions) => {
      const note = { title, body: o.body!, tag: o.tag!, data: o.data, silent: !!o.silent, close: () => void (screen.includes(note) && screen.splice(screen.indexOf(note), 1)) };
      screen.push(note);
    };
    const made = browser("granted", true, { showNotification, getNotifications: async () => [...screen] });
    expect(await showWebNotification(n)).toBe(true);
    expect(made).toHaveLength(0);
    // Loaded again: this module knows of none.
    vi.resetModules();
    const anew = await import("./notify-web");
    await anew.replaceWebNotification(7, later, NaN);
    expect(screen).toMatchObject([{ body: later.body, silent: true }]);
    await anew.replaceWebNotification(7, null, Date.now() + 1);
    expect(screen).toEqual([]);
  });

  it("leaves none of its own beside the service worker's", async () => {
    const made = browser("granted", true);
    await showWebNotification(n);
    const showNotification = vi.fn(async () => {});
    vi.stubGlobal("navigator", { serviceWorker: { getRegistration: async () => ({ showNotification }) } });
    await replaceWebNotification(7, later, NaN);
    expect(showNotification).toHaveBeenCalledTimes(1);
    expect(made.map((m) => m.closed)).toEqual([true]);
  });

  it("shows its own in the desktop apps, where a click brings back the hidden window", async () => {
    const showNotification = vi.fn(async () => {});
    const made = browser("granted", true, { showNotification });
    const showWindow = vi.fn();
    const nothing = () => {};
    Object.assign(window, { focus: nothing, stormcentralDesktop: { platform: "win32", setTrayStatus: nothing, showWindow, getSettings: nothing, setSettings: nothing } });
    await showWebNotification(n);
    expect(showNotification).not.toHaveBeenCalled();
    (made[0] as unknown as { onclick: () => void }).onclick();
    expect(showWindow).toHaveBeenCalledTimes(1);
  });
});

describe("a service worker that's late", () => {
  type Shown = { title: string; body: string; tag: string; data: { at: number }; close: () => void };
  /** `slow`: how long it takes for each. */
  function late(page: boolean, slow: { registration?: number; show?: number; list?: number }) {
    vi.useFakeTimers();
    vi.resetModules();
    const screen: Shown[] = [];
    let asked = 0;
    const after = (ms = 0) => (ms === Infinity ? new Promise<void>(() => {}) : ms ? new Promise<void>((r) => setTimeout(r, ms)) : Promise.resolve());
    const reg = {
      showNotification: async (title: string, o: NotificationOptions) => {
        asked++;
        await after(slow.show);
        const note: Shown = { title, body: o.body!, tag: o.tag!, data: o.data as Shown["data"], close: () => void (screen.includes(note) && screen.splice(screen.indexOf(note), 1)) };
        screen.push(note);
      },
      getNotifications: async () => (await after(slow.list), [...screen]),
    };
    const made = browser("granted", page);
    vi.stubGlobal("navigator", { serviceWorker: { getRegistration: async () => (await after(slow.registration), reg) } });
    const own = () => made.filter((m) => !m.closed).length;
    return { screen, own, asked: () => asked, load: () => import("./notify-web") };
  }
  const within = async <T>(ms: number, p: Promise<T>) => (await vi.advanceTimersByTimeAsync(ms), p);
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it.each([["the notification", { show: 5000 }], ["its registration", { registration: 90_000 }], ["the notification, for ever", { show: Infinity }], ["everything, for ever", { registration: Infinity }]])("with %s: the page shows its own, once, and it goes when the warning is over", async (_, slow) => {
    const d = late(true, slow);
    const { showWebNotification: show, replaceWebNotification: replace } = await d.load();
    expect(await within(4000, show(n))).toBe(true);
    expect(d.own()).toBe(1);
    await vi.advanceTimersByTimeAsync(6000);
    expect([d.own(), d.screen.length]).toEqual([1, 0]);
    // Taken down at once, and tried again while the worker says nothing: it may have one.
    expect(await within(4000, replace(7, null, Date.now() + 1))).toBe(!("registration" in slow));
    expect(d.own()).toBe(0);
    // What was still on its way doesn't bring it back.
    await vi.advanceTimersByTimeAsync(120_000);
    expect([d.own(), d.screen.length]).toEqual([0, 0]);
  });

  it("takes down both, should there be one of each", async () => {
    const d = late(true, { show: Infinity });
    const { showWebNotification: show, replaceWebNotification: replace } = await d.load();
    await within(4000, show(n));
    d.screen.push({ title: n.title, body: n.body, tag: "stormcentral-7", data: { at: Date.now() }, close: () => void d.screen.pop() });
    await vi.advanceTimersByTimeAsync(61_000);
    expect(await replace(7, null, Date.now() + 1)).toBe(true);
    expect([d.own(), d.screen.length]).toEqual([0, 0]);
  });

  it("leaves none behind that it showed before it fell silent", async () => {
    const slow: { registration?: number } = { registration: 20 };
    const d = late(true, slow);
    const { showWebNotification: show, replaceWebNotification: replace } = await d.load();
    await within(20, show(n));
    expect([d.own(), d.screen.length]).toEqual([0, 1]);
    slow.registration = Infinity;
    await within(4000, show({ ...n, body: "Until 5:15 PM." }, true));
    expect([d.own(), d.screen.length]).toEqual([1, 1]);
    // It's over, first while the worker is silent, then once it's well: also within the minute after.
    expect(await within(250, replace(7, null, Date.now() + 1))).toBe(false);
    slow.registration = 20;
    expect(await within(250, replace(7, null, Date.now() + 1))).toBe(true);
    expect([d.own(), d.screen.length]).toEqual([0, 0]);
  });

  it("waits longer where only it can show one, and asks it once", async () => {
    const d = late(false, { show: 9000 });
    const { showWebNotification: show } = await d.load();
    expect(await within(9000, show(n))).toBe(true);
    expect([d.asked(), d.screen.length]).toEqual([1, 1]);
  });

  it("says that it doesn't know what's still up, and doesn't wait again for every one", async () => {
    const d = late(true, { list: Infinity });
    const { replaceWebNotification: replace } = await d.load();
    expect(await within(4000, replace(7, null, Date.now() + 1))).toBe(false);
    expect(await within(250, replace(8, null, Date.now() + 1))).toBe(false);
  });

  it("doesn't ring a second time when it only gets to it once the page has shown its own", async () => {
    const d = late(true, { list: 20_000 });
    const { showWebNotification: show } = await d.load();
    expect(await within(4000, show(n))).toBe(true);
    await vi.advanceTimersByTimeAsync(120_000);
    expect([d.own(), d.screen.length, d.asked()]).toEqual([1, 0, 0]);
  });

  it("isn't asked in the desktop apps, where it has none: a warning that's over is done with", async () => {
    const d = late(true, { registration: Infinity });
    Object.assign(window, { stormcentralDesktop: { platform: "win32", setTrayStatus: () => {}, showWindow: () => {}, getSettings: () => {}, setSettings: () => {} } });
    const { showWebNotification: show, replaceWebNotification: replace } = await d.load();
    expect(await within(0, show(n))).toBe(true);
    expect(await within(0, replace(7, null, Date.now() + 1))).toBe(true);
    expect(d.own()).toBe(0);
  });
});
