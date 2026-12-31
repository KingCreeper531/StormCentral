import "server-only";

/** Sign-in and account forms are a few hundred bytes of JSON. */
export const MAX_JSON_BYTES = 16 * 1024;

const tooLarge = (message: string) => Response.json({ error: message }, { status: 413, headers: { "Cache-Control": "no-store" } });

/**
 * The request body, or a 413 response when it's over `max` bytes: refused by
 * its Content-Length before anything is read, and counted as it arrives when
 * there's none (a chunked upload), so nobody can make the server hold a huge
 * body in memory. `within`: how many milliseconds it may take to arrive (a 408 after that).
 */
export async function readBody(req: Request, max: number, message = "That request is too big", within?: number): Promise<Uint8Array | Response> {
  if (Number(req.headers.get("content-length")) > max) return tooLarge(message);
  const reader = req.body?.getReader();
  if (!reader) return new Uint8Array();
  const parts: Uint8Array[] = [];
  let size = 0;
  let late = false;
  const clock = within === undefined ? undefined : setTimeout(() => {
    late = true;
    void reader.cancel().catch(() => {});
  }, within);
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (late) return Response.json({ error: "It took too long to arrive. Try again." }, { status: 408, headers: { "Cache-Control": "no-store" } });
      if (done) break;
      size += value.byteLength;
      if (size > max) {
        await reader.cancel().catch(() => {});
        return tooLarge(message);
      }
      parts.push(value);
    }
  } finally {
    clearTimeout(clock);
  }
  const out = new Uint8Array(size);
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.byteLength;
  }
  return out;
}

/** The JSON body (null when it isn't JSON), or a 413 response when it's over MAX_JSON_BYTES. */
export async function readJson(req: Request): Promise<unknown> {
  try {
    const body = await readBody(req, MAX_JSON_BYTES);
    return body instanceof Response ? body : JSON.parse(new TextDecoder().decode(body));
  } catch {
    return null;
  }
}

/** More fields and files than any form of ours has. */
const MAX_PARTS = 20;

/** The mark between the parts of a multipart/form-data body, from its Content-Type (null for any other kind). */
function markOf(type: string): string | null {
  if (!/^multipart\/form-data\s*;/i.test(type)) return null;
  const m = /;\s*boundary=(?:"([\w'()+,./:=? -]{1,70})"|([\w'()+,./:=?-]{1,70})(?=\s*(?:;|$)))/i.exec(type);
  return m?.[1] ?? m?.[2] ?? null;
}

/** Whether the body has at least one part and at most MAX_PARTS, counted in its bytes before anything is taken apart. */
function fewParts(body: Uint8Array, mark: string): boolean {
  const bytes = Buffer.from(body.buffer, body.byteOffset, body.byteLength);
  const line = Buffer.from(`--${mark}`, "latin1");
  // One in front of each part, and one at the end.
  let marks = 0;
  for (let at = bytes.indexOf(line); at >= 0; at = bytes.indexOf(line, at + line.length)) if (++marks > MAX_PARTS + 1) return false;
  return marks > 0;
}

/** The multipart/form-data body (null when it can't be read, or isn't one), or a 413 response when it's over `max` bytes. */
export async function readForm(req: Request, max: number, message?: string, within?: number): Promise<FormData | Response | null> {
  try {
    const body = await readBody(req, max, message, within);
    if (body instanceof Response) return body;
    const mark = markOf(req.headers.get("content-type") ?? "");
    if (mark === null || !fewParts(body, mark)) return null;
    // With the mark that was counted, so the reader divides it at the same places.
    return await new Response(body as BodyInit, { headers: { "Content-Type": `multipart/form-data; boundary="${mark}"` } }).formData();
  } catch {
    return null;
  }
}
