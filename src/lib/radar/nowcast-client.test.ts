import { beforeEach, expect, it, vi } from "vitest";

const began: unknown[] = [];
const stopped = vi.fn();
const RUN = {
  runNowcast: (job: unknown) => (began.push(job), { promise: Promise.resolve({ id: 7, ok: true, frames: [], without: [] }), cancel: stopped }),
  runReading: async (job: unknown) => ({ of: job }),
};

beforeEach(() => {
  vi.resetModules();
  began.length = 0;
  stopped.mockClear();
});
async function load(run: () => object = () => RUN) {
  vi.doMock("./nowcast-run", run);
  return import("./nowcast-client");
}
const JOB = { layers: [] } as never;

it("passes a job on, and stops it", async () => {
  const { runNowcast, runReading } = await load();
  const job = runNowcast(JOB);
  expect(await job.promise).toMatchObject({ id: 7, ok: true });
  expect(began).toEqual([JOB]);
  job.cancel();
  expect(stopped).toHaveBeenCalledTimes(1);
  expect(await runReading(JOB)).toEqual({ of: JOB });
});

it("doesn't begin a job that was given up before its code came", async () => {
  const { runNowcast } = await load();
  const old = runNowcast(JOB);
  old.cancel();
  expect(await old.promise).toEqual({ id: 0, ok: false });
  expect(began).toHaveLength(0);
  expect(await runNowcast(JOB).promise).toMatchObject({ ok: true });
  expect(began).toHaveLength(1);
});

it("without its code there's no estimate for now, never a dry one", async () => {
  const { runNowcast, runReading } = await load(() => {
    throw new Error("no line");
  });
  expect(await runNowcast(JOB).promise).toEqual({ id: 0, ok: false, gap: "failed" });
  expect(await runReading(JOB)).toBeNull();
});
