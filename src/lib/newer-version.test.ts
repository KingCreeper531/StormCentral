import { QueryClient } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { qk } from "@/hooks/queries";
import { DEFAULT_LOCATION, useAppStore } from "@/store/app-store";
import { deviceStorage } from "@/store/shared-storage";
import type { WeatherAlert } from "./api/types";
import { holdPage, keepView } from "./keep-view";
import { fileGone } from "./file-gone";
import { loadedAgain } from "./loaded-again";
import { watchForNewer } from "./newer-version";
import { withoutVersion } from "./version-param";

const [OLD, NEW, NEWER] = ["a", "b", "c"].map((c) => c.repeat(40)) as [string, string, string];
const MIN = 60_000;

/** What the server runs, the page it gives, and which files it has. */
let server: { version: string; host: string; page: string } | "hangs" | null;
let asked: string[];
let store: Map<string, string>;
let doc: EventTarget & { hidden: boolean; querySelector: (s: string) => unknown; querySelectorAll: () => unknown[]; activeElement: null };
let win: EventTarget;
let place: { pathname: string; search: string; hash: string };
let dialog: boolean;
let written: string;
let warnings: Partial<WeatherAlert>[] | null;
let client: QueryClient;
let loads: string[];
let stop: () => void;

const page = (version: string) => `<html data-dpl-id="${version}"><script src="/_next/static/chunks/app.js?dpl=${version}"></script>`;
const run = (version: string) => ({ version, host: "server", page: page(version) });

beforeEach(() => {
  vi.useFakeTimers({ now: Date.UTC(2026, 11, 24, 18) });
  [server, asked, store, dialog, written, warnings, loads] = [run(NEW), [], new Map(), false, "", [], []];
  doc = Object.assign(new EventTarget(), { hidden: false, activeElement: null, querySelector: () => (dialog ? {} : null), querySelectorAll: () => [{ value: written }] });
  win = new EventTarget();
  place = { pathname: "/", search: "?mode=daily&lat=35.2226&lon=-97.4395", hash: "" };
  vi.stubGlobal("document", doc);
  vi.stubGlobal("window", Object.assign(win, { scrollY: 0 }));
  vi.stubGlobal("location", place);
  vi.stubGlobal("history", { state: null, replaceState: (_: unknown, __: string, to: string) => (place.search = to.slice(to.indexOf("?"))) });
  vi.stubGlobal("sessionStorage", { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) });
  vi.stubGlobal("fetch", async (url: string, { signal }: { signal: AbortSignal }) => {
    asked.push(url);
    if (server === "hangs") return new Promise((_, no) => signal.addEventListener("abort", () => no(signal.reason)));
    if (!server) return new Response("", { status: 502 });
    if (url === "/api/health") return Response.json({ ok: true, host: server.host, version: server.version });
    return new Response(url.startsWith("/?") ? server.page : "code");
  });
  Object.assign(useAppStore.getState(), { mode: "daily", location: DEFAULT_LOCATION });
  client = new QueryClient();
  stop = watchForNewer(client, OLD, () => void loads.push(place.search));
});
afterEach(() => {
  stop();
  client.clear();
  vi.unstubAllGlobals();
});

/** Puts the page away for a while and comes back; how often it has loaded itself again five seconds later. */
async function away(minutes: number, onReturn = () => {}): Promise<number> {
  const turn = (hidden: boolean) => {
    doc.hidden = hidden;
    doc.dispatchEvent(new Event("visibilitychange"));
  };
  const before = loads.length;
  turn(true);
  await vi.advanceTimersByTimeAsync(minutes * MIN);
  turn(false);
  onReturn();
  // As the page does: it asks for the place's warnings anew.
  setTimeout(() => warnings && client.setQueryData(qk.localAlerts(DEFAULT_LOCATION), { alerts: warnings as WeatherAlert[], updated: "" }), 300);
  await vi.advanceTimersByTimeAsync(5000);
  return loads.length - before;
}

describe("a page that was left open", () => {
  it("stays while the place on it couldn't be saved: it would come back about the last one, without a word", async () => {
    let full = true;
    vi.stubGlobal("localStorage", {
      getItem: () => null,
      removeItem: () => {},
      setItem: () => {
        if (full) throw new DOMException("full", "QuotaExceededError");
      },
    });
    const storage = deviceStorage<object>()!;
    void storage.setItem("stormcentral", { state: { location: "Norman" } });
    expect(await away(6)).toBe(0);
    // The next change found room, and the place went with it.
    full = false;
    void storage.setItem("stormcentral", { state: { location: "Norman" } });
    expect(await away(6)).toBe(1);
  });

  it("loads itself again in the newest version when somebody comes back, past Cloudflare's copy of its address", async () => {
    expect(await away(6)).toBe(1);
    expect(loads[0]).toBe(`?mode=daily&lat=35.2226&lon=-97.4395&version=${NEW}`);
    expect(withoutVersion(`https://app.example.com/${loads[0]}#x`)).toBe("/?mode=daily&lat=35.2226&lon=-97.4395#x");
    expect(asked).toEqual(["/api/health", `/?version=${NEW}`, `/_next/static/chunks/app.js?dpl=${NEW}`]);
  });

  it("does so once for each version, also when it got the old page again", async () => {
    expect([await away(6), await away(6), await away(6)]).toEqual([1, 0, 0]);
    server = run(NEWER);
    expect([await away(6), await away(6)]).toEqual([1, 0]);
  });

  it("does it again when an old copy of the page came back later, and still not over and over", async () => {
    expect(await away(6)).toBe(1);
    const opened = (version: string) => {
      stop();
      stop = watchForNewer(client, version, () => void loads.push(place.search));
    };
    // The new one, then by hand the old one from Cloudflare's copy of this address.
    opened(NEW);
    expect(await away(6)).toBe(0);
    opened(OLD);
    expect(await away(6)).toBe(1);
    // The old one again, though it was asked for past that copy.
    opened(OLD);
    expect([await away(6), await away(6)]).toEqual([0, 0]);
  });

  it("knows at once that it has worked, and still that it hasn't when the old page came", () => {
    vi.stubGlobal("location", { href: `https://app.example.com/?mode=daily&version=${NEW}` });
    for (const [own, left] of [[OLD, NEW], [NEW, undefined]] as const) {
      store.set("stormcentral:newer", NEW);
      vi.stubEnv("NEXT_DEPLOYMENT_ID", own);
      loadedAgain();
      expect(store.get("stormcentral:newer")).toBe(left);
    }
    vi.unstubAllEnvs();
  });

  it("asks nothing after a short while away, and only for the version when that is the same", async () => {
    expect([await away(4), asked]).toEqual([0, []]);
    server = run(OLD);
    expect([await away(60), asked]).toEqual([0, ["/api/health"]]);
  });

  it("stays when our server is gone, isn't ours, or gives the old page", async () => {
    for (const s of [null, "hangs", { ...run(NEW), host: "vercel" }, { ...run(NEW), page: page(OLD) }] as const) {
      server = s;
      expect(await away(6)).toBe(0);
    }
    server = run(NEW);
    expect(await away(6)).toBe(1);
  });

  it("stays under a warning and while it isn't known whether there is one, and goes on once that's over", async () => {
    const until = new Date(Date.now() + 90 * MIN).toISOString();
    warnings = [{ id: "w", event: "Tornado Warning", geometry: null, sent: new Date().toISOString(), expires: until, ends: until, rank: 90 }];
    expect(await away(6)).toBe(0);
    warnings = null;
    expect(await away(6)).toBe(0);
    warnings = [{ id: "a", event: "Wind Advisory", geometry: null, sent: new Date().toISOString(), expires: until, ends: until, rank: 14 }];
    expect(await away(6)).toBe(1);
  });

  it("never does it to somebody who has begun to use it, or is in the middle of something", async () => {
    expect(await away(6, () => win.dispatchEvent(new Event("pointerdown")))).toBe(0);
    dialog = true;
    expect(await away(6)).toBe(0);
    [dialog, written] = [false, "Hail the size of"];
    expect(await away(6)).toBe(0);
    written = "";
    // Something is being sent.
    let sent = () => {};
    void client.getMutationCache().build(client, { mutationFn: () => new Promise<void>((r) => (sent = r)) }).execute(undefined);
    await vi.advanceTimersByTimeAsync(0);
    expect(await away(6)).toBe(0);
    sent();
    const done = keepView(() => null);
    expect(await away(6)).toBe(0);
    done();
    // A report that was begun and closed again.
    const letGo = holdPage();
    expect(await away(6)).toBe(0);
    letGo();
    expect(await away(6)).toBe(1);
  });

  it("never does it on air, in Professional Mode, or where it can't note down that it did", async () => {
    for (const path of ["/broadcast", "/broadcast/desk", "/pro-window"]) {
      place.pathname = path;
      expect(await away(6), path).toBe(0);
    }
    place.pathname = "/";
    Object.assign(useAppStore.getState(), { mode: "professional" });
    expect(await away(6)).toBe(0);
    Object.assign(useAppStore.getState(), { mode: "daily" });
    vi.stubGlobal("sessionStorage", { getItem: () => null, setItem: () => {} });
    expect(await away(6)).toBe(0);
  });

  it("is left alone while it's looked at, however long", async () => {
    await vi.advanceTimersByTimeAsync(3 * 24 * 60 * MIN);
    expect([asked, loads]).toEqual([[], []]);
  });

  describe("whose files are gone from our server", () => {
    const missing = new Error("Failed to load chunk /_next/static/chunks/checks.js");
    let status: number;
    const known = (alerts = warnings) => client.setQueryData(qk.localAlerts(DEFAULT_LOCATION), { alerts: alerts as WeatherAlert[], updated: "" });
    const wait = async (s: number) => {
      for (let i = 0; i < s; i += 30) {
        known();
        await vi.advanceTimersByTimeAsync(30_000);
      }
    };
    /** The page begins anew: what's known of its files is the page's, not the test's before. */
    const opened = async () => {
      vi.resetModules();
      const real = fetch;
      vi.stubGlobal("fetch", async (url: string, init: RequestInit) => (init.method === "HEAD" ? new Response(null, { status }) : real(url, init)));
      stop();
      const [version, gone, store] = [await import("./newer-version"), await import("./file-gone"), await import("@/store/app-store")];
      Object.assign(store.useAppStore.getState(), { mode: "daily", location: DEFAULT_LOCATION });
      stop = version.watchForNewer(client, OLD, () => void loads.push(place.search));
      return gone.fileGone;
    };

    it("loads itself again without a return, once nobody has touched it for three minutes", async () => {
      status = 404;
      const gone = await opened();
      expect(await gone(missing)).toBe(true);
      await wait(150);
      win.dispatchEvent(new Event("pointerdown"));
      await wait(150);
      // Reading on without a finger: a screen reader's steps, the page's own scroll bar.
      for (const type of ["focusin", "selectionchange", "scroll"]) {
        doc.dispatchEvent(new Event(type));
        await wait(150);
      }
      expect(loads).toEqual([]);
      await wait(60);
      expect(loads).toEqual([`?mode=daily&lat=35.2226&lon=-97.4395&version=${NEW}`]);
      await wait(1200);
      expect(loads).toHaveLength(1);
    });

    it("does so sooner out of sight", async () => {
      status = 404;
      doc.hidden = true;
      await (await opened())(missing);
      await wait(60);
      expect(loads).toHaveLength(1);
    });

    it("isn't held up for days by a warning that lasts for days, nor by one that it can't show itself", async () => {
      status = 404;
      const out = (event: string) => (warnings = [{ id: "w", event, tags: [], ends: new Date(Date.now() + 5000 * MIN).toISOString() }]);
      out("Extreme Heat Warning");
      await (await opened())(missing);
      await wait(240);
      expect(loads).toHaveLength(1);
      out("Tornado Warning");
      store.clear();
      await (await opened())(missing);
      const { page: known } = await import("./old-page");
      await wait(600);
      expect(loads).toHaveLength(1);
      known.cannotWarn = true;
      const say = vi.fn();
      const off = (await import("./newer-version")).whenStillOld(say, OLD);
      await wait(30);
      expect(say).toHaveBeenCalledTimes(1);
      off();
      await wait(420);
      expect(loads).toHaveLength(2);
    });

    it("stays under a warning, and until the warnings are known", async () => {
      status = 404;
      const gone = await opened();
      await gone(missing);
      await vi.advanceTimersByTimeAsync(300_000);
      expect(loads).toEqual([]);
      warnings = [{ id: "t", event: "Tornado Warning", tags: [], ends: new Date(Date.now() + 60 * MIN).toISOString() }];
      await wait(300);
      expect(loads).toEqual([]);
      warnings = [];
      await wait(420);
      expect(loads).toHaveLength(1);
    });

    it("stays under what only the page's own bar knows of, and while that can't be sure", async () => {
      status = 404;
      await (await opened())(missing);
      const { page: known } = await import("./old-page");
      warnings = [];
      for (const warned of [true, "unsure"] as const) {
        known.warned = warned;
        await wait(600);
        expect(loads, String(warned)).toEqual([]);
      }
      known.warned = false;
      await wait(420);
      expect(loads).toHaveLength(1);
    });

    it("stays while the weather service's own list is down: what the page knows from before would be gone", async () => {
      status = 404;
      await (await opened())(missing);
      const partly = async (s: number) => {
        for (let i = 0; i < s; i += 30) {
          client.setQueryData(qk.localAlerts(DEFAULT_LOCATION), { alerts: [{ id: "b", event: "Blizzard Warning", tags: [], ends: new Date(Date.now() + 600 * MIN).toISOString() } as unknown as WeatherAlert], updated: "", partial: true });
          await vi.advanceTimersByTimeAsync(30_000);
        }
      };
      await partly(900);
      expect(loads).toEqual([]);
      warnings = [];
      await wait(420);
      expect(loads).toHaveLength(1);
    });

    it("stays under an order to leave or to stay inside", async () => {
      status = 404;
      await (await opened())(missing);
      warnings = [{ id: "o", event: "Civil Emergency Message", tags: [], ends: new Date(Date.now() + 600 * MIN).toISOString() }];
      await wait(600);
      expect(loads).toEqual([]);
    });

    it("asks our server less and less often while it can't", async () => {
      status = 404;
      await (await opened())(missing);
      warnings = [{ id: "t", event: "Tornado Warning", tags: [], ends: new Date(Date.now() + 600 * MIN).toISOString() }];
      await wait(3600);
      const first = asked.filter((u) => u === "/api/health").length;
      await wait(3600);
      expect(first).toBeLessThan(20);
      expect(asked.filter((u) => u === "/api/health").length - first).toBeLessThan(12);
      expect(loads).toEqual([]);
    });

    it.each([["stays when somebody types", () => (written = "Hail as big as")], ["stays while a dialog is open", () => (dialog = true)], ["stays on air", () => (place.pathname = "/broadcast")], ["stays in a window of another one", () => (place.pathname = "/pro-window")]])("%s, however long nobody touches it", async (_, busy) => {
      status = 404;
      busy();
      await (await opened())(missing);
      await wait(1800);
      expect(loads).toEqual([]);
    });

    it("stays while the update is only half there: the page still the old one, or one of its files missing", async () => {
      status = 404;
      server = { ...run(NEW), page: page(OLD) };
      await (await opened())(missing);
      await wait(1200);
      expect(loads).toEqual([]);
      server = run(NEW);
      await wait(600);
      expect(loads).toHaveLength(1);
    });

    it("is told of when it's still there minutes later, unless our server has no other version", async () => {
      status = 404;
      for (const [version, times] of [[NEW, 1], [OLD, 0]] as const) {
        const gone = await opened();
        const say = vi.fn();
        const off = (await import("./newer-version")).whenStillOld(say, OLD);
        dialog = true;
        server = null;
        await gone(missing);
        await wait(360);
        expect(say).not.toHaveBeenCalled();
        server = run(version);
        await wait(600);
        expect(say).toHaveBeenCalledTimes(times);
        off();
      }
    });

    it("isn't one because our server is down or a file only failed", async () => {
      for (status of [502, 200]) {
        const gone = await opened();
        expect(await gone(missing)).toBe(false);
        await wait(300);
      }
      expect(loads).toEqual([]);
      expect(await fileGone(new Error("something else"))).toBe(false);
    });
  });

  it("only knows the versions of our own server: the installed apps' own has none", async () => {
    stop();
    stop = watchForNewer(client, undefined, () => void loads.push(""));
    expect([await away(6), asked]).toEqual([0, []]);
  });
});
