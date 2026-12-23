import { afterEach, expect, it, vi } from "vitest";
import { encodeGif, type GifJob } from "./gif";
import { makeGif } from "./gif-client";

/** A worker that does what the test says once it's there. */
class FakeWorker {
  static all: FakeWorker[] = [];
  static starts = true;
  static answer: (w: FakeWorker, job: GifJob) => void = () => {};
  onmessage: ((e: MessageEvent) => void) | null = null;
  onerror: ((e: unknown) => void) | null = null;
  ended = false;
  constructor() {
    FakeWorker.all.push(this);
    queueMicrotask(() => (FakeWorker.starts ? this.say({ ready: true }) : this.break()));
  }
  say = (data: unknown) => this.onmessage?.({ data } as MessageEvent);
  break = () => this.onerror?.({ preventDefault() {} });
  postMessage(job: GifJob, moved: ArrayBuffer[]) {
    // As a real one: what's moved is empty on this side.
    FakeWorker.answer(this, structuredClone(job, { transfer: moved }));
  }
  terminate() {
    this.ended = true;
  }
}
const job = (): GifJob => ({ width: 8, height: 4, delays: [400, 1500], pictures: [40, 200].map((v) => new Uint8ClampedArray(128).fill(v)) });
/** The file, made right here. */
function made() {
  const making = encodeGif(job());
  let step = making.next();
  while (!step.done) step = making.next();
  return step.value;
}

const setUp = (starts: boolean, answer: (w: FakeWorker, job: GifJob) => void = () => {}) => {
  Object.assign(FakeWorker, { all: [], starts, answer });
  vi.stubGlobal("Worker", FakeWorker);
};
afterEach(() => vi.unstubAllGlobals());

it("makes the file in a worker that ends with it, and says how far it is", async () => {
  setUp(true, (w, j) => {
    const making = encodeGif(j);
    let step = making.next();
    for (; !step.done; step = making.next()) w.say({ done: step.value });
    w.say({ file: step.value });
  });
  const told: number[] = [];
  const mine = job();
  expect(await makeGif(mine, (n) => told.push(n))).toEqual(made());
  expect(told).toEqual([0, 1, 2]);
  // Moved, not copied.
  expect(mine.pictures[0]!.length).toBe(0);
  expect(FakeWorker.all.map((w) => w.ended)).toEqual([true]);
});

it("stops the worker at once when it's cancelled", async () => {
  const ctrl = new AbortController();
  setUp(true, (w) => {
    w.say({ done: 0 });
    setTimeout(() => ctrl.abort(), 5);
  });
  await expect(makeGif(job(), () => {}, ctrl.signal)).rejects.toMatchObject({ name: "AbortError" });
  expect(FakeWorker.all[0]!.ended).toBe(true);
  // Before it's there, and before it's even asked for.
  setUp(true);
  const early = new AbortController();
  const p = makeGif(job(), () => {}, early.signal);
  early.abort();
  await expect(p).rejects.toMatchObject({ name: "AbortError" });
  expect(FakeWorker.all[0]!.ended).toBe(true);
  await expect(makeGif(job(), () => {}, early.signal)).rejects.toMatchObject({ name: "AbortError" });
  expect(FakeWorker.all).toHaveLength(1);
});

it("makes it on the page where no worker starts, and can be cancelled there too", async () => {
  setUp(false);
  const told: number[] = [];
  expect(await makeGif(job(), (n) => told.push(n))).toEqual(made());
  expect(told).toEqual([0, 1, 2]);
  vi.stubGlobal("Worker", undefined);
  expect(await makeGif(job(), () => {})).toEqual(made());
  const ctrl = new AbortController();
  await expect(makeGif(job(), (n) => n === 1 && ctrl.abort(), ctrl.signal)).rejects.toMatchObject({ name: "AbortError" });
});

it("says when the worker fails", async () => {
  setUp(true, (w) => w.say({ error: "Array buffer allocation failed" }));
  await expect(makeGif(job(), () => {})).rejects.toThrow("Array buffer allocation failed");
  setUp(true, (w) => w.break());
  await expect(makeGif(job(), () => {})).rejects.toThrow("The export failed.");
  expect(FakeWorker.all[0]!.ended).toBe(true);
});
