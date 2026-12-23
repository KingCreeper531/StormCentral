import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { SyncedSettings } from "../sync/settings";

// A throwaway database for the real repository code (getDb reads DATABASE_URL once).
const dir = mkdtempSync(path.join(tmpdir(), "sc-settings-"));
process.env.DATABASE_URL = `file:${path.join(dir, "t.db")}`;

let r: typeof import("./settings-repo");
beforeAll(async () => {
  r = await import("./settings-repo");
  const { getDb } = await import("../db/client");
  const { users } = await import("../db/schema");
  const ids = ["u1", "u2", "u3", "u4", "u5"];
  await (await getDb()).insert(users).values(ids.map((id) => ({ id, username: id, email: `${id}@x.io`, passwordHash: "h", displayName: id, avatarHue: 1, createdAt: 1 })));
});
afterAll(() => rmSync(dir, { recursive: true, force: true }));

const theme = (name: string): SyncedSettings => ({ v: 1, sections: { app: { theme: name } } });

describe("settings kept on an account", () => {
  it("takes a change only over the settings that device saw", async () => {
    expect(await r.putSettings("u1", theme("a"), 100, { seen: 0 })).toEqual({ ok: true, changedAt: 100 });
    // A slow clock still gets a stamp of its own.
    expect(await r.putSettings("u1", theme("b"), 50, { seen: 100 })).toEqual({ ok: true, changedAt: 101 });
    expect(await r.putSettings("u1", theme("c"), 900, { seen: 100 })).toEqual({ ok: false, current: { data: theme("b"), changedAt: 101 } });
    expect(await r.putSettings("u1", theme("c"), 900, { seen: 0 })).toMatchObject({ ok: false });
    expect(await r.getSettings("u1")).toEqual({ data: theme("b"), changedAt: 101 });
  });

  it("goes by the time from a device that doesn't say what it saw", async () => {
    await r.putSettings("u2", theme("a"), 100);
    expect(await r.putSettings("u2", theme("b"), 99)).toEqual({ ok: false, current: { data: theme("a"), changedAt: 100 } });
    expect(await r.putSettings("u2", theme("b"), 200)).toEqual({ ok: true, changedAt: 200 });
  });

  it("lets one of two changes sent at once through", async () => {
    await r.putSettings("u3", theme("a"), 100);
    const both = await Promise.all([r.putSettings("u3", theme("b"), 200, { seen: 100 }), r.putSettings("u3", theme("c"), 201, { seen: 100 })]);
    expect(both.filter((x) => x.ok)).toHaveLength(1);
  });

  it("starts over when they were removed meanwhile, or can't be read", async () => {
    await r.putSettings("u4", theme("a"), 100);
    await r.deleteSettings("u4");
    expect(await r.putSettings("u4", theme("b"), 90, { seen: 100 })).toMatchObject({ ok: true });
    const { getDb } = await import("../db/client");
    const { userSettings } = await import("../db/schema");
    await (await getDb()).insert(userSettings).values({ userId: "u5", data: "{broken", changedAt: 100, updatedAt: 100 });
    expect(await r.putSettings("u5", theme("b"), 90, { seen: 0 })).toEqual({ ok: true, changedAt: 101 });
  });
});
