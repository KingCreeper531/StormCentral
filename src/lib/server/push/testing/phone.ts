/** For tests: a phone's side of web push (RFC 8291), and a push service that keeps what it is handed. */
import { createDecipheriv, createECDH, hkdfSync, randomBytes, type ECDH } from "node:crypto";
import { createServer, type IncomingHttpHeaders } from "node:http2";
import type { AddressInfo } from "node:net";

const hkdf = (secret: Buffer, salt: Buffer, info: string | Buffer, length: number) => Buffer.from(hkdfSync("sha256", secret, salt, info, length));

/** The keys of a phone, new ones or the ones given, and what reads a message for it. Throws when it isn't for it, or was changed. */
export function phoneKeys(privateKey?: string, secret?: string) {
  const own: ECDH = createECDH("prime256v1");
  if (privateKey) own.setPrivateKey(privateKey, "base64url");
  else own.generateKeys();
  const auth = secret ? Buffer.from(secret, "base64url") : randomBytes(16);
  return {
    p256dh: own.getPublicKey("base64url"),
    auth: auth.toString("base64url"),
    read(body: Buffer): string {
      const [salt, sender, sealed] = [body.subarray(0, 16), body.subarray(21, 21 + body[20]!), body.subarray(21 + body[20]!)];
      const shared = hkdf(own.computeSecret(sender), auth, Buffer.concat([Buffer.from("WebPush: info\0"), own.getPublicKey(), sender]), 32);
      const open = createDecipheriv("aes-128-gcm", hkdf(shared, salt, "Content-Encoding: aes128gcm\0", 16), hkdf(shared, salt, "Content-Encoding: nonce\0", 12));
      open.setAuthTag(sealed.subarray(-16));
      const text = Buffer.concat([open.update(sealed.subarray(0, -16)), open.final()]);
      return text.subarray(0, text.lastIndexOf(2)).toString();
    },
  };
}

export interface Handed {
  path: string;
  headers: IncomingHttpHeaders;
  body: Buffer;
}

/** `answer` decides about each message: a status, more headers with it, or nothing, to leave it without an answer. */
export async function pushService(answer: (h: Handed) => number | { status: number; headers: Record<string, string> } | null = () => 201) {
  const all: Handed[] = [];
  const server = createServer();
  let open = 0;
  const service = { origin: "", all, answer, connections: 0, mostOpen: 0, close: () => new Promise<void>((r) => (server.close(() => r()), sessions.forEach((s) => s.destroy()))) };
  const sessions = new Set<{ destroy(): void }>();
  server.on("session", (s) => {
    service.connections++;
    sessions.add(s);
    s.on("close", () => sessions.delete(s));
    s.on("error", () => {});
  });
  server.on("stream", (stream, headers) => {
    service.mostOpen = Math.max(service.mostOpen, ++open);
    const parts: Buffer[] = [];
    stream.on("data", (part: Buffer) => parts.push(part));
    stream.on("error", () => {});
    stream.on("close", () => open--);
    stream.on("end", () => {
      const handed = { path: String(headers[":path"]), headers, body: Buffer.concat(parts) };
      // Only half of it, when the sender was cut off.
      if (handed.body.length !== Number(headers["content-length"])) return;
      const said = service.answer(handed);
      if (said == null) return;
      const { status, headers: more } = typeof said === "number" ? { status: said, headers: {} } : said;
      if (status < 300) all.push(handed);
      if (stream.destroyed) return;
      stream.respond({ ":status": status, ...more });
      stream.end();
    });
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  service.origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  return service;
}
