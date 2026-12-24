import { describe, expect, it, vi } from "vitest";
import { failuresCheck, pushCheck, report, runChecks, uploadCheck } from "./health";

const NOW = Date.parse("2026-10-23T12:40:00Z");

describe("health check", () => {
  it("wants a YouTube upload in the last 30 hours", () => {
    expect(uploadCheck("2026-10-22T13:20:00Z", NOW).level).toBe("ok");
    expect(uploadCheck("2026-10-21T13:20:00Z", NOW)).toMatchObject({ level: "problem", detail: expect.stringContaining("47 hours ago") });
    expect(uploadCheck(null, NOW).level).toBe("problem");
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
      if (String(url).includes("stormcentralwx.com")) return new Response("ok");
      throw new Error("network down");
    });
    const checks = await runChecks({ ANTHROPIC_API_KEY: "k" }, f as unknown as typeof fetch, NOW);
    expect(checks.find((c) => c.name === "YouTube")?.level).toBe("skip");
    expect(checks.find((c) => c.name.startsWith("Anthropic"))?.level).toBe("warn");
    expect(checks.filter((c) => c.name.includes("stormcentralwx.com")).map((c) => c.level)).toEqual(["ok", "ok"]);
    expect(report(checks)).toMatch(/^## All good/);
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
