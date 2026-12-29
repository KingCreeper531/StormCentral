/**
 * What the page asks of Android comes back: with Capacitor's own library, and a phone that answers as Android does. A
 * plugin handed on by itself through a promise is taken for a promise, for it has an answer to every name, `then` too: the
 * question whether the app may notify was never asked on a phone, and what waited for it waited forever.
 */
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { beforeAll, describe, expect, it, vi } from "vitest";

const asked: string[] = [];
/** What came with the last of each. */
const given: Record<string, unknown> = {};
let display = "granted";
beforeAll(() => {
  const methods = (...names: string[]) => names.map((name) => ({ name, rtype: "promise" }));
  Object.assign(globalThis, {
    androidBridge: {},
    Capacitor: {
      PluginHeaders: [
        { name: "LocalNotifications", methods: methods("checkPermissions", "requestPermissions", "createChannel", "schedule") },
        { name: "CapacitorBackgroundRunner", methods: methods("checkPermissions", "requestPermissions", "dispatchEvent") },
        { name: "Preferences", methods: methods("configure", "set", "get") },
      ],
      nativePromise: (plugin: string, method: string, options: unknown) => {
        asked.push(`${plugin}.${method}`);
        given[method] = options;
        return Promise.resolve(method.endsWith("Permissions") ? { display, notifications: display } : {});
      },
    },
  });
});
const inTime = <T>(p: Promise<T>) => Promise.race([p, new Promise<"never">((r) => setTimeout(() => r("never"), 1_500))]);

describe("on Android", () => {
  it("the app asks whether it may notify, and hears the answer", async () => {
    const { nativePermission } = await import("../alerting/notify-native");
    expect(await inTime(nativePermission(true))).toBe("granted");
    expect(asked).toContain("LocalNotifications.requestPermissions");
    const { runnerPermission } = await import("./runner-bridge");
    expect(await inTime(runnerPermission(false))).toBe("granted");
  });
  it("whoever switched it on and was never asked is asked once, and nobody after a no", async () => {
    const { askIfNeverAsked } = await import("../alerting/notify-native");
    const kept = new Map<string, string>();
    Object.assign(globalThis, { localStorage: { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v) } });
    const asks = () => asked.filter((a) => a === "LocalNotifications.requestPermissions").length;
    const before = asks();
    for (display of ["granted", "denied", "prompt-with-rationale"]) expect(await inTime(askIfNeverAsked()), display).toBe(false);
    expect(asks()).toBe(before);
    display = "prompt";
    expect([await inTime(askIfNeverAsked()), await inTime(askIfNeverAsked())]).toEqual([true, false]);
    expect(asks()).toBe(before + 1);
    display = "granted";
  });
  it("a notification of the open page is shown", async () => {
    const { showNativeNotification } = await import("../alerting/notify-native");
    expect(await inTime(showNativeNotification({ id: 1, title: "A", body: "B", kind: "alert" } as never).then(() => "shown"))).toBe("shown");
    expect(asked).toContain("LocalNotifications.schedule");
  });
  it("changed settings reach the phone, and what comes after them runs", async () => {
    const { syncRunner } = await import("./sync-runner");
    expect(await inTime(syncRunner({} as never, null).then(() => "done"))).toBe("done");
    expect(asked).toEqual(expect.arrayContaining(["Preferences.set", "CapacitorBackgroundRunner.dispatchEvent"]));
  });
  // Said once and left out by the next copy, a phone in French got Canada's warnings in English while the app was closed.
  it.each([
    [["fr-CA", "en-CA"], {}, "fr"],
    [["fr-CA"], { canadaLang: "en" }, "en"],
    [["en-US"], {}, "en"],
  ])("every copy says in which language Canada's warnings come: %j, chosen %j", async (languages, settings, lang) => {
    vi.stubGlobal("navigator", { languages });
    const { syncRunner } = await import("./sync-runner");
    await syncRunner({ settings } as never, null);
    vi.unstubAllGlobals();
    expect(given.dispatchEvent).toMatchObject({ details: { config: { settings: { canadaLang: lang } } } });
    expect(given.set).toMatchObject({ key: "config" });
    expect(JSON.parse((given.set as { value: string }).value).settings.canadaLang).toBe(lang);
  });
});

it("no function hands a plugin on by itself through a promise", () => {
  const src = path.resolve(import.meta.dirname, "../..");
  const files = readdirSync(src, { recursive: true, encoding: "utf8" }).filter((f) => /\.tsx?$/.test(f) && !/\.test\.tsx?$/.test(f));
  const found = files.filter((f) => /\(await import\("@capacitor\/[^"]+"\)\)\.\w+\s*[;)]|import\("@capacitor\/[^"]+"\)\.then\(\((\w+)\) => \1\.\w+\)/.test(readFileSync(path.join(src, f), "utf8")));
  expect(found).toEqual([]);
});
