/// <reference lib="webworker" />
/**
 * Runs people's radar layers: reads and compiles their Stormy code, and paints
 * pictures from scans the page hands it. Everything it needs is in this file's
 * imports, so once it has started it takes away its own access to the network,
 * storage and other windows (seal.ts), and does nothing if that didn't work.
 *
 * What a layer's code can do is less than that: it's compiled here to
 * WebAssembly that's given only `Math`, with a limit on its memory and on how
 * much it may work out (compile.ts). The page stops this whole worker if it
 * ever doesn't answer (client.ts).
 */
import { LayerEngine } from "./engine";
import type { LayerRequest, LayerResponse } from "./protocol";
import { seal, waysOut } from "./seal";

declare const self: DedicatedWorkerGlobalScope;

seal(self);
const open = waysOut(self);
const engine = new LayerEngine();

self.onmessage = (e: MessageEvent<LayerRequest>) => {
  const answer: LayerResponse = open.length ? { id: e.data.id, kind: "no", why: "failed", error: `Not shut in: ${open.join(", ")}` } : engine.handle(e.data);
  const s = answer.kind === "paint" ? answer.picture : null;
  self.postMessage(answer, s ? [s.sweep.data.buffer, s.sweep.azStart.buffer, s.sweep.azWidth.buffer, s.sweep.table.buffer, s.colors.buffer] as Transferable[] : []);
};

// It runs.
self.postMessage({ id: 0, kind: "done" } satisfies LayerResponse);
