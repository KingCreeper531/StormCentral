import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { desiredJobs, firstSecret, KEY_NAMES, syncJobs } from "./cron-job-org";
import { FROM_H, TO_H } from "../record/run";

describe("cron-job.org setup", () => {
  const jobs = desiredJobs("KingCreeper531/StormCentral", "ghp_x");

  it("starts each Short through GitHub's workflow-dispatch API, on Eastern time", () => {
    expect(jobs.map((j) => j.title)).toEqual([
      "Storm Central: outlook",
      "Storm Central: tropical",
      "Storm Central: fire",
      "Storm Central: weekly",
      "Storm Central: recap",
      "Storm Central: lesson",
      "Storm Central: seasonal",
      "Storm Central: review",
      "Storm Central: snow",
      "Storm Central: breaking",
      "Storm Central: stories",
      "Storm Central: storm outlook",
      "Storm Central: retry",
      "Storm Central: forecast record",
      "Storm Central: next hour record",
      "Storm Central: severe days",
    ]);
    expect(jobs.find((j) => j.title.endsWith("lesson"))!.schedule).toMatchObject({ hours: [13], minutes: [20], wdays: [3] });
    const recap = jobs.find((j) => j.title.endsWith("recap"))!;
    expect(recap.url).toBe("https://api.github.com/repos/KingCreeper531/StormCentral/actions/workflows/youtube-shorts.yml/dispatches");
    expect(recap.requestMethod).toBe(1);
    expect(JSON.parse(recap.extendedData.body)).toEqual({ ref: "main", inputs: { kind: "recap", scheduled: "true" } });
    expect(recap.extendedData.headers.Authorization).toBe("Bearer ghp_x");
    expect(recap.schedule).toMatchObject({ timezone: "America/New_York", hours: [23], minutes: [15], wdays: [-1] });
    expect(jobs.find((j) => j.title.endsWith("weekly"))!.schedule.wdays).toEqual([0]);
    expect(jobs.find((j) => j.title.endsWith("seasonal"))!.schedule).toMatchObject({ hours: [10], minutes: [45], wdays: [4] });
    const breaking = jobs.find((j) => j.title.endsWith("breaking"))!;
    expect(breaking.url).toContain("/youtube-breaking.yml/dispatches");
    expect(JSON.parse(breaking.extendedData.body)).toEqual({ ref: "main", inputs: { scheduled: "true" } });
    expect(breaking.schedule.minutes).toEqual([5, 15, 25, 35, 45, 55]);
    const stories = jobs.find((j) => j.title.endsWith("stories"))!;
    expect(stories.url).toContain("/weather-stories.yml/dispatches");
    expect(stories.schedule).toMatchObject({ timezone: "America/New_York", hours: [6, 17], minutes: [25], wdays: [-1] });
    const retry = jobs.find((j) => j.title.endsWith("retry"))!;
    expect(retry.url).toContain("/youtube-retry.yml/dispatches");
    expect(retry.schedule).toMatchObject({ hours: [-1], minutes: [25], months: [-1] });
    // It keeps nothing before February 2027.
    expect(jobs.find((j) => j.title.endsWith("severe days"))!.schedule).toMatchObject({ hours: [1, 2, 3], minutes: [15], months: [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12] });
  });

  it("starts only workflows that can be started so: GitHub refuses an input that a workflow doesn't name", () => {
    for (const job of jobs) {
      const file = /workflows\/([\w-]+\.yml)\/dispatches$/.exec(job.url)![1]!;
      const dispatch = /^  workflow_dispatch:\n((?: {4,}.*\n|\n)*)/m.exec(readFileSync(new URL(`../.github/workflows/${file}`, import.meta.url), "utf8"));
      for (const input of Object.keys((JSON.parse(job.extendedData.body) as { inputs: object }).inputs)) expect(dispatch?.[1], `${input} in ${file}`).toMatch(new RegExp(`^ {6}${input}:`, "m"));
    }
  });

  it("starts the forecast record while a day can still be saved, in winter and in summer", () => {
    const { hours, minutes, timezone } = jobs.find((j) => j.title.endsWith("forecast record"))!.schedule;
    expect(timezone).toBe("America/New_York");
    // Eastern is 5 hours behind UTC in winter and 4 in summer; a run takes up to 45 minutes.
    for (const behind of [4, 5]) for (const h of hours) {
      expect(h + behind).toBeGreaterThanOrEqual(FROM_H);
      expect(h + behind + (minutes[0]! + 45) / 60).toBeLessThan(TO_H);
    }
  });

  it("updates the jobs it made before, creates the rest and deletes ones no longer wanted", async () => {
    const calls: string[] = [];
    const fetchImpl = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
      const path = String(url).replace("https://api.cron-job.org", "");
      calls.push(`${init?.method} ${path}`);
      expect((init?.headers as Record<string, string>).Authorization).toBe("Bearer key");
      if (init?.method === "GET") return Response.json({ jobs: [{ jobId: 7, title: "Storm Central: recap" }, { jobId: 8, title: "Storm Central: facebook" }, { jobId: 9, title: "Someone else's job" }] });
      if (init?.method === "PUT") return Response.json({ jobId: 100 });
      return new Response("{}");
    });
    const r = await syncJobs("key", jobs, { fetchImpl: fetchImpl as typeof fetch, pauseMs: 0, log: () => {} });
    expect(r).toEqual({ created: 15, updated: 1, deleted: 1 });
    expect(calls).toContain("DELETE /jobs/8");
    expect(calls[0]).toBe("GET /jobs");
    expect(calls).toContain("PATCH /jobs/7");
    expect(calls.filter((c) => c === "PUT /jobs")).toHaveLength(15);
    expect(calls.some((c) => c.includes("/jobs/9"))).toBe(false);
  });

  it("waits out cron-job.org's rate limit and carries on", async () => {
    let puts = 0;
    const fetchImpl = vi.fn(async (_url: string | URL | Request, init?: RequestInit) => {
      if (init?.method === "GET") return Response.json({ jobs: [] });
      // The sixth new job in a minute is refused once.
      if (init?.method === "PUT" && ++puts === 6) return new Response("", { status: 429 });
      return Response.json({ jobId: puts });
    });
    const waits: string[] = [];
    const r = await syncJobs("key", jobs, { fetchImpl: fetchImpl as typeof fetch, pauseMs: 0, retryMs: 1, log: (m: string) => waits.push(m) });
    expect(r).toEqual({ created: 16, updated: 0, deleted: 0 });
    expect(waits.filter((m) => m.includes("rate limit"))).toHaveLength(1);
  });

  it("stops with cron-job.org's error", async () => {
    const fetchImpl = vi.fn(async () => new Response("Unauthorized", { status: 401 }));
    await expect(syncJobs("bad", jobs, { fetchImpl: fetchImpl as typeof fetch, pauseMs: 0, log: () => {} })).rejects.toThrow(/401 Unauthorized/);
  });

  it("finds the API key under the names it might have been saved as", () => {
    expect(firstSecret({ CRON_JOB_ORG_API_KEY: " abc ", CRONJOB_KEY: "later" }, KEY_NAMES)).toEqual({ name: "CRON_JOB_ORG_API_KEY", value: "abc" });
    expect(firstSecret({ CRONJOB_API_KEY: "" }, KEY_NAMES)).toBeNull();
  });
});
