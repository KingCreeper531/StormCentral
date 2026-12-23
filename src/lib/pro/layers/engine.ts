/** What the layer worker does with each message, apart from the worker itself so that tests can run it. */
import { TOO_LONG } from "../../stormy/compiler/layer";
import type { CutParts } from "../nexrad/protocol";
import { openLayer } from "./compile";
import { paintLayer } from "./paint";
import type { LayerRequest, LayerResponse } from "./protocol";

/** Compiled layers kept: the one being typed, those of a few panels, and some to go back to. */
const MOST = 12;

/** Whether this browser works out several numbers at once in WebAssembly: a small module that does so is valid. */
export const hasSimd = () => WebAssembly.validate(new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0, 1, 5, 1, 96, 0, 1, 123, 3, 2, 1, 0, 10, 10, 1, 8, 0, 65, 0, 253, 15, 253, 98, 11]));

export class LayerEngine {
  private readonly scans = new Map<string, CutParts>();
  private readonly layers = new Map<string, ReturnType<typeof openLayer>>();

  constructor(private readonly simd = hasSimd()) {}

  private open(code: string) {
    const found = this.layers.get(code) ?? openLayer(code, this.simd);
    this.layers.delete(code);
    this.layers.set(code, found);
    while (this.layers.size > MOST) this.layers.delete(this.layers.keys().next().value!);
    return found;
  }

  handle(req: LayerRequest): LayerResponse {
    const { id } = req;
    const no = (why: Extract<LayerResponse, { kind: "no" }>["why"], error?: unknown): LayerResponse => ({ id, kind: "no", why, ...(error !== undefined && { error: String((error as Error)?.message ?? error) }) });
    try {
      switch (req.kind) {
        case "keep":
          this.scans.set(req.scan, { ...this.scans.get(req.scan), ...req.cut });
          return { id, kind: "done" };
        case "drop":
          for (const s of req.scans) this.scans.delete(s);
          return { id, kind: "done" };
        case "read": {
          const l = this.open(req.code);
          return { id, kind: "read", ...("ready" in l ? { info: l.ready.info, mistakes: [] } : { info: null, mistakes: l.mistakes }) };
        }
        case "paint": {
          const l = this.open(req.code);
          if (!("ready" in l)) return no("mistakes");
          const cut = this.scans.get(req.scan);
          if (!cut) return no("gone");
          const before = req.before === null ? null : (this.scans.get(req.before) ?? null);
          return { id, kind: "paint", picture: paintLayer(l.ready, cut, { before, place: req.place, motion: req.motion }) };
        }
      }
    } catch (e) {
      const text = String((e as Error)?.message ?? e);
      return no(text === TOO_LONG ? "slow" : e instanceof RangeError || /memory|allocation/i.test(text) ? "memory" : "failed", e);
    }
  }
}
