import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Video } from "./video";

// One whole run after another, with stand-ins for the data, the drawing, the voice and YouTube.
const world = vi.hoisted(() => ({
  made: [] as string[],
  /** What goes wrong for a video, by its key: "draw", "voice" or "upload". */
  wrong: {} as Record<string, string>,
  up: [] as string[],
  uploading: () => {},
  /** The source of the data doesn't answer. */
  noData: false,
  /** What Google says to the login, when it isn't yes: its status, or 0 for no answer. */
  login: null as number | null,
}));
const keyOf = (file: string) => path.basename(file, ".mp4");
const fail = (at: string, file: string) => {
  if (world.wrong[keyOf(file)] === at) throw new Error(`${at} failed`);
};
vi.mock("./render", () => ({ renderShort: async (_page: string, _data: unknown, out: string) => fail("draw", out), renderStill: async () => {} }));
vi.mock("./voice", () => ({
  BREAKING: {},
  USUAL: {},
  DEFAULT_VOICE: "andrew",
  readyOffline: () => {},
  seconds: async () => 20,
  addVoice: async (file: string) => (fail("voice", file), []),
}));
vi.mock("./youtube", async (original) => {
  const real = await original<typeof import("./youtube")>();
  return {
    ...real,
    credentialsFromEnv: () => ({ clientId: "", clientSecret: "", refreshToken: "" }),
    accessToken: async () => {
      if (world.login === 0) throw new TypeError("fetch failed");
      if (world.login) throw new real.YouTubeError("Getting an access token failed", world.login);
      return "token";
    },
    addToPlaylist: async () => {},
    uploadVideo: async (file: string) => {
      fail("upload", file);
      world.uploading();
      world.up.push(keyOf(file));
      return "FAKEFAKE001";
    },
  };
});
const kind = async (): Promise<Video[]> => {
  if (world.noData) throw new Error("the source doesn't answer");
  return world.made.map((key) => ({ key, template: "tropical.html", title: key, description: "", tags: [], playlist: "", es: { title: key, description: "" }, data: { storm: { title: key, stage: "Hurricane", forecast: [] } } }));
};
vi.mock("./kinds/tropical", () => ({ tropicalKind: kind }));
vi.mock("./kinds/outlook", () => ({ outlookKind: kind }));
vi.mock("./kinds/recap", () => ({ recapKind: kind }));
vi.mock("./kinds/breaking", () => ({ breakingKind: kind }));

describe("a scheduled run", () => {
  let dir: string;
  beforeEach(() => {
    dir = mkdtempSync(path.join(tmpdir(), "short-run-"));
    Object.assign(world, { made: [], wrong: {}, up: [], uploading: () => {}, noData: false, login: null });
    for (const f of ["log", "warn", "error"] as const) vi.spyOn(console, f).mockImplementation(() => {});
    vi.useFakeTimers({ toFake: ["Date"] });
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
    rmSync(dir, { recursive: true });
  });

  /** Runs `shorts` the way the workflow does; returns its last outputs and whether the run failed. */
  const go = async (name: string, now: string, day: string) => {
    vi.setSystemTime(now);
    const out = path.join(dir, "outputs");
    writeFileSync(out, "");
    const env = { SHORTS_KIND: name, SHORTS_DAY: day, SHORTS_UPLOAD: "1", SHORTS_LATEST: "0", SHORTS_AI: "", SHORTS_REPLACE: "", SHORTS_VOICE: "true", SHORTS_OUT_DIR: dir, SHORTS_STATE_DIR: dir, GITHUB_OUTPUT: out };
    for (const [k, v] of Object.entries(env)) vi.stubEnv(k, v);
    const exit = vi.spyOn(process, "exit").mockClear().mockImplementation((() => {}) as never);
    vi.resetModules();
    await (await import("./main")).done;
    const outputs = Object.fromEntries(readFileSync(out, "utf8").trim().split("\n").map((l) => l.split("=")));
    return { ...outputs, failed: exit.mock.calls.length > 0 };
  };

  it("isn't stopped by last night's recap, which was up after the next storm day had begun", async () => {
    world.made = ["recap"];
    world.uploading = () => vi.setSystemTime("2026-12-23T12:01:00Z");
    expect(await go("recap", "2026-12-23T11:50:00Z", "2026-12-22")).toMatchObject({ posted: "true", failed: false });
    world.uploading = () => {};
    expect(await go("recap", "2026-12-24T03:15:00Z", "2026-12-23")).toMatchObject({ posted: "true", failed: false });
    expect(world.up).toEqual(["recap", "recap"]);
    // The same day's still goes up once.
    await go("recap", "2026-12-24T04:15:00Z", "2026-12-23");
    expect(world.up).toHaveLength(2);
  });

  it.each(["upload", "draw", "voice"])("is made again within the hour for the storm whose %s failed, and only for that one", async (what) => {
    world.made = ["tropical-kirk", "tropical-sara"];
    world.wrong = { "tropical-kirk": what };
    expect(await go("tropical", "2026-10-02T15:40:00Z", "2026-10-02")).toMatchObject({ uploaded: "true", posted: "false", retry: "true", failed: false });
    world.wrong = {};
    expect(await go("tropical", "2026-10-02T16:25:00Z", "2026-10-02")).toMatchObject({ posted: "true", retry: "false", failed: false });
    expect(world.up).toEqual(["tropical-sara", "tropical-kirk"]);
  });

  it("keeps the memory as it was when YouTube didn't take its only video", async () => {
    world.made = ["tropical-kirk"];
    world.wrong = { "tropical-kirk": "upload" };
    expect(await go("tropical", "2026-10-02T15:40:00Z", "2026-10-02")).toMatchObject({ posted: "false", retry: "true", remember: "false", failed: false });
  });

  it("is made again within the hour when its data can't be loaded, and a quiet day is left alone", async () => {
    world.made = ["tropical-kirk"];
    world.noData = true;
    expect(await go("tropical", "2026-10-02T15:40:00Z", "2026-10-02")).toMatchObject({ posted: "false", retry: "true", remember: "false", failed: false });
    world.noData = false;
    expect(await go("tropical", "2026-10-02T16:25:00Z", "2026-10-02")).toMatchObject({ posted: "true", retry: "false", failed: false });
    expect(world.up).toEqual(["tropical-kirk"]);
    world.made = [];
    expect((await go("tropical", "2026-10-03T15:40:00Z", "2026-10-03")).retry).toBeUndefined();
    // No data, and then no news: that's the answer, so nothing is made again and nothing is missing (retry.ts).
    world.noData = true;
    expect(await go("tropical", "2026-10-04T15:40:00Z", "2026-10-04")).toMatchObject({ retry: "true" });
    world.noData = false;
    expect(await go("tropical", "2026-10-04T16:25:00Z", "2026-10-04")).toMatchObject({ quiet: "true", failed: false });
    // Breaking news has its own check every 10 minutes: a run without data says so.
    world.noData = true;
    expect(await go("breaking", "2026-05-20T19:00:00Z", "2026-05-20")).toMatchObject({ failed: true });
  });

  it("is made again when Google doesn't answer the login, and fails when it refuses it", async () => {
    world.made = ["tropical-kirk"];
    world.login = 0;
    expect(await go("tropical", "2026-10-02T15:40:00Z", "2026-10-02")).toMatchObject({ posted: "false", retry: "true", failed: false });
    world.login = 400;
    expect(await go("tropical", "2026-10-02T16:25:00Z", "2026-10-02")).toMatchObject({ failed: true });
  });

  it("doesn't look for today's outlook at night, when GitHub starts the run ten hours late", async () => {
    // December 9, 2026, 00:01 UTC: it waited 50 minutes for the next morning's and failed.
    world.noData = true;
    const late = await go("outlook", "2026-12-09T00:01:21Z", "2026-12-08");
    expect([late.retry, late.failed]).toEqual([undefined, false]);
    expect(await go("outlook", "2026-12-08T14:12:00Z", "2026-12-08")).toMatchObject({ retry: "true" });
    // Others may be late: a hurricane is still there in the evening.
    expect(await go("tropical", "2026-12-09T00:01:21Z", "2026-12-08")).toMatchObject({ retry: "true" });
  });

  it("leaves breaking news without a voice to the next check, but says when it can't be uploaded", async () => {
    world.made = ["breaking-tornado"];
    world.wrong = { "breaking-tornado": "voice" };
    expect(await go("breaking", "2026-05-20T19:00:00Z", "2026-05-20")).toMatchObject({ posted: "false", failed: false });
    world.wrong = { "breaking-tornado": "upload" };
    expect(await go("breaking", "2026-05-20T19:05:00Z", "2026-05-20")).toMatchObject({ posted: "false", failed: true });
    expect(world.up).toEqual([]);
  });
});
