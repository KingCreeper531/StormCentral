import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NEW_SESSION, useAirStore } from "@/store/air-store";
import { guardBack, guardClosing } from "./leave-guard";

/** A window with a history: the page before Broadcast mode, then the page itself. */
function browser(extra: object = {}) {
  const win = Object.assign(new EventTarget(), {
    location: { href: "/broadcast/desk" },
    entries: ["/?mode=severe", "/broadcast/desk"],
    at: 1,
    ...extra,
  });
  const go = (by: number) => {
    win.at += by;
    win.location.href = win.entries[win.at]!;
    win.dispatchEvent(new Event("popstate"));
  };
  return Object.assign(win, {
    history: {
      state: {},
      pushState: (_: unknown, __: string, href: string) => {
        win.entries.splice(++win.at, Infinity, href);
        win.location.href = href;
      },
      back: () => go(-1),
    },
  });
}
let win: ReturnType<typeof browser>;
const use = (extra?: object) => vi.stubGlobal("window", (win = browser(extra)));
/** True: the browser asks before the window goes. */
const closes = () => !win.dispatchEvent(new Event("beforeunload", { cancelable: true }));

beforeEach(() => useAirStore.setState({ ...NEW_SESSION, since: 1000 }));
afterEach(() => vi.unstubAllGlobals());

describe("leaving while on air", () => {
  it("by closing the window asks first, and only then", () => {
    use();
    const off = guardClosing();
    expect(closes()).toBe(true);
    useAirStore.getState().goOffAir();
    expect(closes()).toBe(false);
    useAirStore.getState().goOnAir();
    off();
    expect(closes()).toBe(false);
  });

  it("in the installed apps is never stopped by the page: they show no question, Quit would just do nothing", () => {
    const nothing = () => {};
    use({ stormcentralDesktop: { platform: "win32", setTrayStatus: nothing, showWindow: nothing, getSettings: nothing, setSettings: nothing } });
    guardClosing();
    expect(closes()).toBe(false);
  });

  it("with Back stays on the page and asks, each time", () => {
    use();
    const ask = vi.fn();
    guardBack(ask, () => "/broadcast/desk");
    win.history.back();
    win.history.back();
    expect(ask).toHaveBeenCalledTimes(2);
    expect(win.location.href).toBe("/broadcast/desk");
  });

  it("goes back in one step once the broadcast has ended", () => {
    use();
    const ask = vi.fn();
    guardBack(ask, () => "/broadcast/desk");
    useAirStore.getState().goOffAir();
    win.history.back();
    expect(win.location.href).toBe("/?mode=severe");
    expect(ask).not.toHaveBeenCalled();
  });
});
