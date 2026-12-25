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
    expect(made[1]).toMatchObject({ title: n.title, body: later.body, options: { tag: "stormcentral-7", silent: true } });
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

  it("doesn't wait for a service worker that never answers", async () => {
    vi.useFakeTimers();
    const never = () => new Promise<never>(() => {});
    const after = async <T>(p: Promise<T>) => (await vi.advanceTimersByTimeAsync(4000), p);
    try {
      let made = browser("granted", true, { showNotification: never });
      expect(await after(showWebNotification(n))).toBe(true);
      expect(made).toHaveLength(1);
      made[0]!.close();
      made = browser("granted", true);
      vi.stubGlobal("navigator", { serviceWorker: { getRegistration: never } });
      expect(await after(showWebNotification(n))).toBe(true);
      expect(made).toHaveLength(1);
      made[0]!.close();
      // Whether it's still up nobody can say: it's tried again.
      expect(await after(replaceWebNotification(7, null, Date.now() + 1))).toBe(false);
    } finally {
      vi.useRealTimers();
    }
  });
});
