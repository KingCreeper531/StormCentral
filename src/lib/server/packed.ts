import { ServerResponse } from "node:http";

/**
 * Next.js takes `Content-Encoding` off a route's answer (it can't tell whether the body is still compressed) and may then
 * compress it once more. So an answer this server compressed itself (respond.ts) says so in a header of our own, and that
 * becomes the real one here, before Next.js looks whether there is anything left to compress. Set up once, when the
 * server starts (instrumentation.ts). Without it nothing is compressed here and Next.js does it as always: on Vercel,
 * where the network does the compressing, and in tests.
 */
export const PACKED_HEADER = "X-Packed";

const g = globalThis as typeof globalThis & { __stormcentralPacks?: boolean };

export const mayPack = () => g.__stormcentralPacks === true;

export function sendPacked() {
  if (g.__stormcentralPacks || process.env.VERCEL) return;
  const setHeader = ServerResponse.prototype.setHeader;
  ServerResponse.prototype.setHeader = function (this: ServerResponse, name: string, value: number | string | readonly string[]) {
    if (name.toLowerCase() !== PACKED_HEADER.toLowerCase()) return setHeader.call(this, name, value);
    return setHeader.call(this, "Content-Encoding", String(value));
  } as typeof setHeader;
  g.__stormcentralPacks = true;
}
