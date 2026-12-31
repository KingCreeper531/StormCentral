import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { breakingNews, failuresCheck, mailCheck, pushCheck, report, runChecks, serverChecks, settled, uploadCheck, type Check } from "./health";

const NOW = Date.parse("2026-10-23T12:40:00Z");

describe("health check", () => {
  it("wants a YouTube upload in the last 30 hours", () => {
    expect(uploadCheck("2026-10-22T13:20:00Z", NOW).level).toBe("ok");
    expect(uploadCheck("2026-10-21T13:20:00Z", NOW)).toMatchObject({ level: "problem", detail: expect.stringContaining("47 hours ago") });
    expect(uploadCheck(null, NOW).level).toBe("problem");
  });

  /** YouTube with its newest upload 40 hours ago, and GitHub with these markers of the morning outlook. */
  const quiet = async (markers: { key: string; created_at: string }[], youtube: Partial<Record<"token" | "uploads", number>> = {}) => {
    const f = async (url: string | URL | Request) => {
      const u = String(url);
      if (u.includes("/channels?")) return Response.json({ items: [{ contentDetails: { relatedPlaylists: { uploads: "UU1" } } }] });
      if (u.includes("/playlistItems?")) return Response.json(youtube.uploads ? {} : { items: [{ contentDetails: { videoPublishedAt: "2026-10-21T20:40:00Z" } }] }, { status: youtube.uploads ?? 200 });
      if (u.includes("/caches?")) return Response.json({ actions_caches: markers });
      return Response.json({ ok: true });
    };
    vi.stubGlobal("fetch", async () => Response.json(youtube.token ? { error: "invalid_grant" } : { access_token: "t" }, { status: youtube.token ?? 200 }));
    vi.useFakeTimers({ toFake: ["setTimeout"] });
    try {
      const run = runChecks({ YT_CLIENT_ID: "a", YT_CLIENT_SECRET: "b", YT_REFRESH_TOKEN: "c", GITHUB_TOKEN: "t", GITHUB_REPOSITORY: "o/r" }, f as typeof fetch, NOW);
      await vi.advanceTimersByTimeAsync(60_000);
      return (await run).find((c) => c.name.includes("YouTube"))!.level === "ok" ? (await run).find((c) => c.name === "Latest YouTube upload")! : (await run).find((c) => c.name.includes("YouTube"))!;
    } finally {
      vi.useRealTimers();
      vi.unstubAllGlobals();
    }
  };

  it("doesn't miss a video on days without severe weather, when none was due", async () => {
    // As on December 11 and 12, 2026: the outlook's run had looked, found no risk and ended well.
    const marker = { key: "shorts-posted-et-outlook-2026-10-22-quiet-123", created_at: "2026-10-22T14:20:00Z" };
    expect(await quiet([marker])).toMatchObject({ level: "ok", detail: "40 hours ago; the last look at the outlook found nothing to post." });
    // No look for as long, a video that is said to be up, or no marker: nobody knows why nothing came.
    expect(await quiet([{ ...marker, created_at: "2026-10-21T14:20:00Z" }])).toMatchObject({ level: "problem" });
    expect(await quiet([{ ...marker, key: "shorts-posted-et-outlook-2026-10-22" }])).toMatchObject({ level: "problem" });
    expect(await quiet([])).toMatchObject({ level: "problem", detail: expect.stringContaining("40 hours ago") });
  });

  it("tells YouTube being down from a login it refuses", async () => {
    expect(await quiet([], { token: 400 })).toMatchObject({ level: "problem", detail: expect.stringContaining("needs a new refresh token") });
    expect(await quiet([], { token: 503 })).toMatchObject({ level: "warn", detail: expect.stringContaining("Couldn't check") });
    expect(await quiet([], { uploads: 503 })).toMatchObject({ level: "warn", detail: "YouTube answered 503." });
  });

  it("looks again before it calls something a problem, and still tells of it", async () => {
    vi.spyOn(console, "log").mockImplementation(() => {});
    const app = (level: Check["level"], detail: string): Check[] => [{ name: "app", level, detail }];
    const run = vi.fn().mockResolvedValueOnce(app("problem", "Answered 502.")).mockResolvedValue(app("ok", "Up."));
    expect(await settled(run, [0, 0])).toEqual(app("warn", "Up. Minutes before: Answered 502."));
    expect(run).toHaveBeenCalledTimes(2);
    const down = vi.fn(async () => app("problem", "Answered 502."));
    expect(await settled(down, [0, 0])).toEqual(app("problem", "Answered 502."));
    expect(down).toHaveBeenCalledTimes(3);
    const fine = vi.fn(async () => app("ok", "Up."));
    expect(await settled(fine, [0, 0])).toEqual(app("ok", "Up."));
    expect(fine).toHaveBeenCalledTimes(1);
  });

  it("doesn't take GitHub's silence for a day without failed runs", async () => {
    const f = async (url: string | URL | Request) => (String(url).includes("api.github.com") ? new Response("", { status: 502 }) : Response.json({ ok: true }));
    const checks = await runChecks({ GITHUB_TOKEN: "t", GITHUB_REPOSITORY: "o/r" }, f as typeof fetch, NOW);
    expect(checks.find((c) => c.name.startsWith("Posting"))).toMatchObject({ level: "warn", detail: expect.stringContaining("didn't say") });
  });

  it("warns on a failed run or two and calls a run of them a problem", () => {
    expect(failuresCheck({ "youtube-breaking.yml": { n: 0 } }).level).toBe("ok");
    expect(failuresCheck({ "youtube-breaking.yml": { n: 1 } }).level).toBe("warn");
    expect(failuresCheck({ "youtube-breaking.yml": { n: 30 }, "youtube-shorts.yml": { n: 0 } })).toMatchObject({ level: "problem", detail: "youtube-breaking.yml: 30 failed" });
  });

  it("only tells of a workflow that has worked again for hours", async () => {
    // Seventeen hours ago the last one failed; every run since went well.
    const last = "2026-10-22T19:40:00Z";
    expect(failuresCheck({ "youtube-breaking.yml": { n: 13, last, works: true } }, NOW)).toMatchObject({ level: "warn", detail: `youtube-breaking.yml: 13 failed, the last at ${last}; it works again` });
    // Mended an hour ago, or still failing: somebody has to look.
    expect(failuresCheck({ "youtube-breaking.yml": { n: 13, last: "2026-10-23T11:40:00Z", works: true } }, NOW).level).toBe("problem");
    expect(failuresCheck({ "youtube-breaking.yml": { n: 13, last, works: false } }, NOW).level).toBe("problem");
    // One that's over doesn't add up with another's.
    expect(failuresCheck({ "youtube-breaking.yml": { n: 13, last, works: true }, "youtube-shorts.yml": { n: 2, last, works: false } }, NOW).level).toBe("warn");

    const f = vi.fn(async (url: string | URL | Request) => {
      const u = String(url);
      if (!u.includes("api.github.com")) return Response.json({ ok: true });
      if (u.includes("status=completed")) return Response.json({ total_count: 900, workflow_runs: [{ created_at: "2026-10-23T12:30:00Z", conclusion: "success" }] });
      return Response.json(u.includes("youtube-breaking") ? { total_count: 13, workflow_runs: [{ created_at: last, conclusion: "failure" }] } : { total_count: 0, workflow_runs: [] });
    });
    const checks = await runChecks({ GITHUB_TOKEN: "t", GITHUB_REPOSITORY: "o/r" }, f as typeof fetch, NOW);
    expect(checks.find((c) => c.name.startsWith("Posting"))).toMatchObject({ level: "warn", detail: expect.stringContaining("it works again") });
    // Only what failed is asked about again.
    expect(f.mock.calls.filter(([u]) => String(u).includes("status=completed"))).toHaveLength(1);
  });

  it("skips what isn't set up, and one broken check doesn't stop the others", async () => {
    const f = vi.fn(async (url: string | URL | Request) => {
      if (String(url).endsWith("/api/health")) return Response.json({ ok: true });
      if (String(url).endsWith("/code/website.txt")) return new Response(`${"0a1b".repeat(10)}\n`);
      if (String(url).includes("stormcentralwx.com")) return new Response("ok");
      throw new Error("network down");
    });
    const checks = await runChecks({ ANTHROPIC_API_KEY: "k" }, f as unknown as typeof fetch, NOW);
    expect(checks.find((c) => c.name === "YouTube")?.level).toBe("skip");
    expect(checks.find((c) => c.name.startsWith("Anthropic"))?.level).toBe("warn");
    expect(checks.filter((c) => c.name.includes("stormcentralwx.com")).map((c) => c.level)).toEqual(["ok", "ok"]);
    expect(report(checks)).toMatch(/^## All good/);
  });

  it("says when a plain page stands in for the website's code pages", async () => {
    const level = async (text: string, status = 200) => {
      const f = vi.fn(async (url: string | URL | Request) => (String(url).endsWith("/code/website.txt") ? new Response(text, { status }) : new Response("ok")));
      return (await runChecks({}, f as unknown as typeof fetch, NOW)).find((c) => c.name.startsWith("Code pages"))?.level;
    };
    expect(await level(`${"0a1b".repeat(10)}\n`)).toBe("ok");
    expect(await level("none\n")).toBe("problem");
    expect(await level("<!doctype html>")).toBe("problem");
    expect(await level("0a1b".repeat(10), 404)).toBe("problem");
  });

  it("fails on a rejected Anthropic key: the weather stories need it", async () => {
    const f = vi.fn(async (url: string | URL | Request) => (String(url).includes("anthropic.com") ? new Response("{}", { status: 401 }) : new Response("ok")));
    const checks = await runChecks({ ANTHROPIC_API_KEY: "k" }, f as unknown as typeof fetch, NOW);
    expect(checks.find((c) => c.name.startsWith("Anthropic"))?.level).toBe("problem");
  });

  it("isn't fooled by a copy of the app's page while its server is down", async () => {
    const app = async (health: () => Response) => {
      const f = vi.fn(async (url: string | URL | Request) => (String(url).endsWith("/api/health") ? health() : new Response("<!doctype html>")));
      return (await runChecks({}, f as unknown as typeof fetch, NOW)).find((c) => c.name === "app.stormcentralwx.com");
    };
    expect(await app(() => Response.json({ ok: true, host: "server" }))).toMatchObject({ level: "ok" });
    expect(await app(() => new Response("error code: 522", { status: 522 }))).toMatchObject({ level: "problem", detail: expect.stringContaining("522") });
    expect(await app(() => new Response("<!doctype html>"))).toMatchObject({ level: "problem" });
  });

  it("fails on a dead database, though the app is up without it", async () => {
    vi.useFakeTimers();
    try {
      const database = async (...answers: unknown[]) => {
        const f = vi.fn(async (url: string | URL | Request) =>
          String(url).endsWith("/api/health") ? Response.json({ ok: true, database: answers.length > 1 ? answers.shift() : answers[0] }) : new Response("ok"),
        );
        const run = runChecks({}, f as unknown as typeof fetch, NOW);
        await vi.advanceTimersByTimeAsync(120_000);
        const checks = await run;
        expect(checks.find((c) => c.name === "app.stormcentralwx.com")?.level).toBe("ok");
        return checks.find((c) => c.name.startsWith("Database"));
      };
      expect(await database("up")).toMatchObject({ level: "ok" });
      const down = await database("down");
      expect(down).toMatchObject({ level: "problem", detail: expect.stringContaining("Sign-in, spotter posts and profiles") });
      expect(report([down!])).toMatch(/^## 1 problem needs attention/);
      // The server asks its database after it has answered, so the first answer can come before the result.
      expect(await database("checking", "checking", "down")).toMatchObject({ level: "problem" });
      expect(await database("checking", "up")).toMatchObject({ level: "ok" });
      expect(await database("checking")).toMatchObject({ level: "warn" });
      // None configured, or a version that doesn't say.
      expect(await database(null)).toMatchObject({ level: "skip" });
      expect(await database(undefined)).toMatchObject({ level: "skip" });
    } finally {
      vi.useRealTimers();
    }
  });

  it("tells of a database that isn't backed up, and fails once backups that were set up stop coming", async () => {
    const at = async (env: Record<string, string>, artifacts: unknown, status = 200) => {
      const f = async (url: string | URL | Request) => (String(url).includes("/artifacts?") ? Response.json(artifacts, { status }) : Response.json({ ok: true }));
      return (await runChecks({ GITHUB_TOKEN: "t", GITHUB_REPOSITORY: "o/r", ...env }, f as typeof fetch, NOW)).find((c) => c.name === "Database backup")!;
    };
    const days = (n: number, expired = false) => ({ created_at: new Date(NOW - n * 86_400_000).toISOString(), expired });
    const set = { BACKUP_SET: "true" };
    expect(await at({ BACKUP_SET: "false" }, {})).toMatchObject({ level: "warn", detail: expect.stringMatching(/^NOT BACKED UP/) });
    expect(await at(set, { artifacts: [days(4), days(0.25)] })).toEqual({ name: "Database backup", level: "ok", detail: "The newest is 6 hours old." });
    expect(await at(set, { artifacts: [days(2.9)] })).toMatchObject({ level: "ok" });
    expect(await at(set, { artifacts: [days(4.5), days(1, true)] })).toMatchObject({ level: "problem", detail: expect.stringContaining("No backup for 4 days") });
    expect(await at(set, { artifacts: [] })).toMatchObject({ level: "problem", detail: expect.stringContaining("There is no backup") });
    expect(await at(set, {}, 502)).toMatchObject({ level: "warn" });
  });

  it("fails while the app's mailbox refuses its mails, and says what to do", async () => {
    const app = async (mail?: string) => {
      const f = async (url: string | URL | Request) => (String(url).endsWith("/api/health") ? Response.json({ ok: true, mail }) : new Response("0a1b".repeat(10)));
      return runChecks({}, f as typeof fetch, NOW);
    };
    const checks = await app("refused");
    const told = checks.find((c) => c.name === "The app's mails")!;
    expect(told).toMatchObject({ level: "problem", detail: expect.stringMatching(/refuses its mails.*passwords still work.*journalctl.*SMTP_URL/) });
    // A table's cell, where a "|" would become something else.
    expect(told.detail).not.toContain("|");
    expect(checks.find((c) => c.name === "app.stormcentralwx.com")?.level).toBe("ok");
    expect(report(checks)).toMatch(/^## 1 problem needs attention/);
    expect((await app("sending")).find((c) => c.name === "The app's mails")).toMatchObject({ level: "ok" });
    // Just started, or without a mailbox.
    expect(mailCheck(undefined).level).toBe("skip");
  });

  it("fails when the server's clock is wrong, it needs a look, or the second server doesn't answer", async () => {
    const levels = (says: Parameters<typeof serverChecks>[0]) => serverChecks(says).map((c) => c.level);
    const second = (answers: boolean | null) => ({ forecast: { on: "second" as const, answers }, nextHour: { on: "here" as const, answers: true } });
    expect(levels({ clock: "right", server: "well", workers: second(true) })).toEqual(["ok", "ok", "ok"]);
    // A version before there was this, a server without a second one, or one that has just started.
    expect(levels({})).toEqual(["skip", "skip", "skip"]);
    expect(levels({ clock: "checking", workers: { forecast: { on: "here", answers: false } } })).toEqual(["skip", "skip", "skip"]);
    const bad = serverChecks({ clock: { offBySeconds: -90 }, server: "look", workers: second(false) });
    expect(bad.map((c) => c.level)).toEqual(["problem", "problem", "problem"]);
    expect(bad.map((c) => c.detail)).toEqual([expect.stringMatching(/90 seconds slow.*timedatectl/), expect.stringMatching(/memory or disk space.*cat /), expect.stringMatching(/\(forecast\).*stormcentral-line/)]);
    expect(serverChecks({ clock: { offBySeconds: 90 } })[0]!.detail).toContain("90 seconds fast");

    // The app's server looks at the second one only after it has answered.
    vi.useFakeTimers();
    try {
      const answers = [null, false];
      const f = async (url: string | URL | Request) => (String(url).endsWith("/api/health") ? Response.json({ ok: true, workers: second(answers[0]!) }) : new Response("ok"));
      const run = runChecks({}, f as typeof fetch, NOW);
      await vi.advanceTimersByTimeAsync(1000);
      answers.shift();
      await vi.advanceTimersByTimeAsync(60_000);
      expect((await run).find((c) => c.name === "The second server")).toMatchObject({ level: "problem" });
    } finally {
      vi.useRealTimers();
    }
  });

  it("doesn't fail for one look at the second server that got lost", async () => {
    vi.spyOn(console, "log").mockImplementation(() => {});
    vi.useFakeTimers();
    try {
      /** The app looks after it has answered, once a minute at most (src/lib/server/workers.ts). */
      const second = async (looks: boolean[]) => {
        let seen: boolean | null = null;
        let lookedAt = -Infinity;
        const f = async (url: string | URL | Request) => {
          if (!String(url).endsWith("/api/health")) return new Response("ok");
          const answers = seen;
          if (Date.now() - lookedAt >= 60_000) {
            lookedAt = Date.now();
            seen = looks.length > 1 ? looks.shift()! : looks[0]!;
          }
          return Response.json({ ok: true, workers: { forecast: { on: "second", answers } } });
        };
        const run = settled(() => runChecks({}, f as typeof fetch));
        await vi.advanceTimersByTimeAsync(10 * 60_000);
        return (await run).find((c) => c.name === "The second server")!;
      };
      expect(await second([true])).toMatchObject({ level: "ok" });
      expect(await second([false, true])).toMatchObject({ level: "warn", detail: expect.stringMatching(/^It answers\. Minutes before:/) });
      expect(await second([false])).toMatchObject({ level: "problem" });
    } finally {
      vi.useRealTimers();
    }
  });

  it("fails when the warnings for closed phones are late, refused or missed", async () => {
    const push = { state: "on", age: 3, missed: 0, delay: { count: 120, half: 12, most: 41 } } as const;
    expect(pushCheck(push)).toMatchObject({ level: "ok", detail: expect.stringMatching(/120 new warnings.*within 12 seconds, 9 of 10 within 41/) });
    expect(pushCheck({ ...push, state: "recording" })).toMatchObject({ level: "ok", detail: expect.stringContaining("not sent") });
    expect(pushCheck({ ...push, phones: { now: 3, most: 5 } })).toMatchObject({ level: "ok", detail: expect.stringContaining("Works, for 3 of at most 5 phones.") });
    expect(pushCheck({ ...push, phones: { now: 5, most: 5 } })).toMatchObject({ level: "warn", detail: expect.stringContaining("All 5 places") });
    expect(pushCheck({ state: "off" }).level).toBe("skip");
    expect(pushCheck(undefined).level).toBe("skip");
    expect(pushCheck({ state: "late", age: 300 })).toMatchObject({ level: "problem", detail: expect.stringContaining("300 seconds ago") });
    expect(pushCheck({ state: "late", age: null }).level).toBe("problem");
    expect(pushCheck({ ...push, state: "failing" }).level).toBe("problem");
    expect(pushCheck({ ...push, missed: 2 })).toMatchObject({ level: "problem", detail: expect.stringContaining("missed 2") });
    const f = vi.fn(async (url: string | URL | Request) => (String(url).endsWith("/api/health") ? Response.json({ ok: true, push: { state: "late", age: 90 } }) : new Response("ok")));
    const checks = await runChecks({}, f as unknown as typeof fetch, NOW);
    expect(checks.find((c) => c.name === "Warnings for closed phones")?.level).toBe("problem");
    expect(checks.find((c) => c.name === "app.stormcentralwx.com")?.level).toBe("ok");
  });
});

describe("breaking news' look at the warnings", () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });
  const fixture = (file: string) => JSON.parse(readFileSync(`shorts/fixtures/breaking/${file}`, "utf8")) as Record<string, unknown>;
  const alerts = fixture("tornado-emergency/nws-active.json") as { features: { properties: Record<string, unknown> }[] };
  /** The sources as they are, apart from `other`: another answer, or a status, by a piece of the address. */
  const look = async (other: Record<string, unknown> = {}) => {
    vi.spyOn(console, "log").mockImplementation(() => {});
    vi.useFakeTimers({ now: Date.parse("2026-05-21T00:55:00Z") });
    const asked: string[] = [];
    const answers: Record<string, unknown> = { "alerts/active": alerts, spc_watch: fixture("pds-watch/iem-watches.json"), "types/SWO": { "@graph": [{ id: "x1" }] }, "products/x1": fixture("high-risk/swody1.json"), day1otlk: fixture("high-risk/day1_cat.geojson"), ...other };
    vi.stubGlobal("fetch", async (url: string) => {
      asked.push(url);
      const answer = Object.entries(answers).find(([piece]) => url.includes(piece))![1];
      return typeof answer === "number" ? new Response("", { status: answer }) : Response.json(answer);
    });
    const check = breakingNews();
    await vi.advanceTimersByTimeAsync(120_000);
    return { ...(await check), asked };
  };

  it("is fine when all of it can be read, and takes every alert, not only the few that are rare", async () => {
    const { level, detail, asked } = await look();
    expect([level, detail]).toEqual(["ok", expect.stringMatching(/^Works; right now: tornado-emergency.*high-risk/)]);
    expect(asked[0]).not.toContain("event=");
    expect(await look({ "alerts/active": { features: [] } })).toMatchObject({ level: "ok" });
  });

  it.each([
    ["no list", { alerts: [] }],
    ["no VTEC", { features: alerts.features.map((f) => ({ ...f, properties: { ...f.properties, parameters: {} } })) }],
    ["other times", { features: alerts.features.map((f) => ({ ...f, properties: { ...f.properties, sent: "yesterday" } })) }],
  ])("is a problem when the warnings come in another form: %s", async (_, answer) => {
    expect(await look({ "alerts/active": answer })).toMatchObject({ level: "problem", detail: expect.stringMatching(/can't see the warnings.*format may have changed/) });
  });

  it("is a problem when the outlook, its map or the watches come in another form", async () => {
    expect(await look({ "products/x1": { productText: "Something else" } })).toMatchObject({ level: "problem" });
    expect(await look({ day1otlk: { features: [{ geometry: {}, properties: { name: "HIGH" } }] } })).toMatchObject({ level: "problem" });
    expect(await look({ spc_watch: { data: [] } })).toMatchObject({ level: "problem" });
  });

  it("is a problem when the warnings don't come in three tries, and a remark when only the watches' outlines don't", async () => {
    const { level, detail, asked } = await look({ "alerts/active": 503 });
    expect([level, detail]).toEqual(["problem", expect.stringContaining("503")]);
    expect(asked.filter((u) => u.includes("alerts/active"))).toHaveLength(3);
    expect(await look({ spc_watch: 503 })).toMatchObject({ level: "warn" });
  });
});
