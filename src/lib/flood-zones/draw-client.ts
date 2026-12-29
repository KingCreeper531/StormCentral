import { restWorker } from "../worker-rest";
import { addSquare, drawSquare } from "./drawer";
import type { Look } from "./shown";

export type DrawJob = { id: number } & ({ type: "add"; key: string; bytes: Uint8Array } | { type: "draw"; z: number; x: number; y: number; look: Look; ratio: number });
type Answer = { id: number; cells?: Uint8Array; image?: ImageBitmap | null; error?: string };
type Job = DrawJob extends infer J ? (J extends { id: number } ? Omit<J, "id"> : never) : never;

let worker: Worker | null = null;
/** Set when the worker can't start here: the page draws, then. */
let broken = false;
let nextId = 1;
const waiting = new Map<number, { job: Job; done: (a: Answer) => void }>();
/** Every square's bytes, to hand to the next worker after a rest, or to the page if the worker breaks. They are a few KB each. */
const given = new Map<string, Uint8Array>();
/** The worker has every square that was there before it. Drawn sooner, a flood zone would be missing. */
let ready: Promise<unknown> = Promise.resolve();
let rest: ReturnType<typeof restWorker> | undefined;

async function here(job: Job): Promise<Answer> {
  try {
    if (job.type === "add") return { id: 0, cells: await addSquare(job.key, job.bytes) };
    return { id: 0, image: await drawSquare(job.z, job.x, job.y, job.look, job.ratio) };
  } catch (err) {
    return { id: 0, error: err instanceof Error ? err.message : "Flood zones failed" };
  }
}

async function giveUp() {
  broken = true;
  rest?.stop();
  worker?.terminate();
  worker = null;
  const left = [...waiting.values()];
  waiting.clear();
  for (const [key, bytes] of given) await here({ type: "add", key, bytes });
  for (const { job, done } of left) done(await here(job));
}

function getWorker(): Worker | null {
  if (worker || broken) return worker;
  if (typeof Worker === "undefined") {
    broken = true;
    return null;
  }
  try {
    const w = new Worker(new URL("./draw.worker.ts", import.meta.url));
    rest = restWorker(
      () => {
        w.terminate();
        if (worker === w) worker = null;
      },
      () => waiting.size > 0,
    );
    w.onmessage = (e: MessageEvent<Answer>) => {
      rest?.used();
      waiting.get(e.data.id)?.done(e.data);
      waiting.delete(e.data.id);
    };
    w.onerror = (e) => {
      e.preventDefault();
      void giveUp();
    };
    worker = w;
    ready = Promise.all([...given].map(([key, bytes]) => ask(w, { type: "add", key, bytes })));
  } catch {
    broken = true;
  }
  return worker;
}

const ask = (w: Worker, job: Job) =>
  new Promise<Answer>((done) => {
    const id = nextId++;
    waiting.set(id, { job, done });
    w.postMessage({ ...job, id });
  });

async function run(job: Job): Promise<Answer> {
  getWorker();
  if (job.type === "draw") await ready;
  // It may have broken meanwhile.
  const w = getWorker();
  const answer = await (w ? ask(w, job) : here(job));
  if (answer.error) throw new Error(answer.error);
  return answer;
}

export async function add(key: string, bytes: Uint8Array): Promise<Uint8Array> {
  given.delete(key);
  given.set(key, bytes);
  if (given.size > 400) given.delete(given.keys().next().value!);
  return (await run({ type: "add", key, bytes })).cells!;
}

export const draw = async (z: number, x: number, y: number, look: Look, ratio: number): Promise<ImageBitmap | null> => (await run({ type: "draw", z, x, y, look, ratio })).image ?? null;
