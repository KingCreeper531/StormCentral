/**
 * What the page asks of Android comes back: with Capacitor's own library, and a phone that answers as Android does. A
 * plugin handed on by itself through a promise is taken for a promise, for it has an answer to every name, `then` too: the
 * question whether the app may notify was never asked on a phone, and what waited for it waited forever.
 */
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { beforeAll, describe, expect, it } from "vitest";

const asked: string[] = [];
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
      nativePromise: (plugin: string, method: string) => {
        asked.push(`${plugin}.${method}`);
        return Promise.resolve(method.endsWith("Permissions") ? { display: "granted", notifications: "granted" } : {});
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
  it("a notification of the open page is shown", async () => {
    const { showNativeNotification } = await import("../alerting/notify-native");
    expect(await inTime(showNativeNotification({ id: 1, title: "A", body: "B", kind: "alert" } as never).then(() => "shown"))).toBe("shown");
    expect(asked).toContain("LocalNotifications.schedule");
  });
  it("changed settings reach the phone, and what comes after them runs", async () => {
    const { syncRunner } = await import("./runner-bridge");
    expect(await inTime(syncRunner({} as never, null).then(() => "done"))).toBe("done");
    expect(asked).toEqual(expect.arrayContaining(["Preferences.set", "CapacitorBackgroundRunner.dispatchEvent"]));
  });
});

it("no function hands a plugin on by itself through a promise", () => {
  const src = path.resolve(import.meta.dirname, "../..");
  const files = readdirSync(src, { recursive: true, encoding: "utf8" }).filter((f) => /\.tsx?$/.test(f) && !/\.test\.tsx?$/.test(f));
  const found = files.filter((f) => /\(await import\("@capacitor\/[^"]+"\)\)\.\w+\s*[;)]|import\("@capacitor\/[^"]+"\)\.then\(\((\w+)\) => \1\.\w+\)/.test(readFileSync(path.join(src, f), "utf8")));
  expect(found).toEqual([]);
});
