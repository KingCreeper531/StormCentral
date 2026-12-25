import { prisms } from "./prisms";

self.onmessage = ({ data }: MessageEvent<{ id: number; tile: ArrayBuffer; metersPerUnit: number }>) => {
  try {
    const made = prisms(data.tile, data.metersPerUnit);
    (self as unknown as Worker).postMessage({ id: data.id, made }, [made.walls, made.roofs, made.corners.buffer as ArrayBuffer]);
  } catch {
    self.postMessage({ id: data.id });
  }
};
