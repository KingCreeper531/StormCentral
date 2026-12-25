/** Where the map is written: a folder for trying things out, or Cloudflare's storage (R2, by its S3 interface). */
import { createHash, createHmac } from "node:crypto";
import { existsSync } from "node:fs";
import { mkdir, readdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { again, ask, Refused } from "./net";

export interface Put {
  path: string;
  data: Uint8Array;
  type: "tile" | "file" | "json" | "text";
}

export interface Store {
  put(file: Put): Promise<void>;
  /** Null when there's no such file. */
  get(path: string): Promise<Uint8Array | null>;
  list(prefix: string): Promise<{ path: string; size: number }[]>;
  remove(paths: readonly string[]): Promise<void>;
}

const FOREVER = "public, max-age=31536000, immutable";
/**
 * What browsers and Cloudflare are told about a file. Only current.json ever changes. That a tile is gzipped isn't said:
 * Cloudflare unpacks one of this type then and sends it so, half as big again. The app sees it by the first bytes.
 */
export const headersFor = (type: Put["type"]): Record<string, string> =>
  type === "tile"
    ? { "content-type": "application/vnd.mapbox-vector-tile", "cache-control": FOREVER }
    : type === "file"
      ? { "content-type": "application/octet-stream", "cache-control": FOREVER }
      : { "content-type": type === "json" ? "application/json" : "text/plain; charset=utf-8", "cache-control": "public, max-age=300" };

export function folderStore(root: string): Store {
  const at = (p: string) => {
    const full = path.resolve(root, p);
    if (!full.startsWith(path.resolve(root) + path.sep)) throw new Error(`Outside the folder: ${p}`);
    return full;
  };
  const made = new Set<string>();
  return {
    async put({ path: p, data }) {
      const dir = path.dirname(at(p));
      if (!made.has(dir)) {
        await mkdir(dir, { recursive: true });
        made.add(dir);
      }
      await writeFile(at(p), data);
    },
    get: (p) => readFile(at(p)).catch((err: NodeJS.ErrnoException) => (err.code === "ENOENT" ? null : Promise.reject(err))),
    async list(prefix) {
      const dir = prefix ? at(prefix) : path.resolve(root);
      if (!existsSync(dir)) return [];
      const files = (await readdir(dir, { recursive: true, withFileTypes: true })).filter((f) => f.isFile());
      return Promise.all(files.map(async (f) => ({ path: path.relative(root, path.join(f.parentPath, f.name)), size: (await stat(path.join(f.parentPath, f.name))).size })));
    },
    async remove(paths) {
      for (const p of paths) {
        await rm(at(p), { force: true });
        made.delete(path.dirname(at(p)));
      }
    },
  };
}

// ── R2 ──────────────────────────────────────────────────────────────────────

const sha = (b: Uint8Array | string) => createHash("sha256").update(b).digest("hex");
const hmac = (key: Uint8Array | string, text: string) => createHmac("sha256", key).update(text).digest();
const escape = (s: string) => encodeURIComponent(s).replace(/[!'()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);

export interface Keys {
  id: string;
  secret: string;
}

/** Amazon's request signature, version 4, which R2 asks for too. `headers` in small letters; host, date and checksum are added. */
export function signed(method: string, url: URL, headers: Record<string, string>, body: Uint8Array | string, keys: Keys, now: Date, region = "auto"): Record<string, string> {
  const time = now.toISOString().replace(/[-:]|\.\d+/g, "");
  const day = time.slice(0, 8);
  const all: Record<string, string> = { ...headers, host: url.host, "x-amz-content-sha256": sha(body), "x-amz-date": time };
  const names = Object.keys(all).sort();
  const query = [...url.searchParams].map(([k, v]) => `${escape(k)}=${escape(v)}`).sort().join("&");
  const where = url.pathname.split("/").map((s) => escape(decodeURIComponent(s))).join("/");
  const text = [method, where, query, ...names.map((n) => `${n}:${all[n]!.trim()}`), "", names.join(";"), all["x-amz-content-sha256"]].join("\n");
  const scope = `${day}/${region}/s3/aws4_request`;
  const key = ["s3", "aws4_request"].reduce((k: Uint8Array, part) => hmac(k, part), hmac(hmac(`AWS4${keys.secret}`, day), region));
  const signature = hmac(key, ["AWS4-HMAC-SHA256", time, scope, sha(text)].join("\n")).toString("hex");
  // fetch sends the host by itself.
  delete all.host;
  return { ...all, authorization: `AWS4-HMAC-SHA256 Credential=${keys.id}/${scope}, SignedHeaders=${names.join(";")}, Signature=${signature}` };
}

const plain = (xml: string) => xml.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, "&");

export function r2Store(account: string, bucket: string, keys: Keys, endpoint = `https://${account}.r2.cloudflarestorage.com`): Store {
  const base = `${endpoint}/${bucket}`;
  const send = (method: string, url: string, headers: Record<string, string> = {}, body: Uint8Array | string = "") =>
    // Signed anew for every try: a signature is only good for a few minutes.
    again(async () => {
      const res = await ask(url, { method, headers: signed(method, new URL(url), headers, body, keys, new Date()), ...(body.length && { body: body as BodyInit }) });
      return new Uint8Array(await res.arrayBuffer());
    });
  return {
    async put({ path: p, data, type }) {
      await send("PUT", `${base}/${p}`, headersFor(type), data);
    },
    get: (p) => send("GET", `${base}/${p}`).catch((err: unknown) => (err instanceof Refused && err.status === 404 ? null : Promise.reject(err))),
    async list(prefix) {
      const out: { path: string; size: number }[] = [];
      for (let token: string | undefined; ; ) {
        const q = new URLSearchParams({ "list-type": "2", prefix, ...(token && { "continuation-token": token }) });
        const xml = new TextDecoder().decode(await send("GET", `${base}?${q}`));
        for (const [, item] of xml.matchAll(/<Contents>([\s\S]*?)<\/Contents>/g)) out.push({ path: plain(/<Key>([\s\S]*?)<\/Key>/.exec(item!)![1]!), size: Number(/<Size>(\d+)<\/Size>/.exec(item!)![1]) });
        token = /<IsTruncated>true/.test(xml) ? plain(/<NextContinuationToken>([\s\S]*?)<\/NextContinuationToken>/.exec(xml)![1]!) : undefined;
        if (!token) return out;
      }
    },
    async remove(paths) {
      for (let i = 0; i < paths.length; i += 1000) {
        const body = `<Delete><Quiet>true</Quiet>${paths.slice(i, i + 1000).map((p) => `<Object><Key>${p}</Key></Object>`).join("")}</Delete>`;
        const answer = new TextDecoder().decode(await send("POST", `${base}?delete=`, { "content-md5": createHash("md5").update(body).digest("base64"), "content-type": "application/xml" }, body));
        if (answer.includes("<Error>")) throw new Error(`Not everything was deleted: ${answer.slice(0, 300)}`);
      }
    },
  };
}

/** Cloudflare's normal interface, for keys that aren't S3 ones. It takes 1,200 requests in five minutes, so it's only good for a state or so. */
export function apiStore(account: string, bucket: string, token: string): Store {
  const base = `https://api.cloudflare.com/client/v4/accounts/${account}/r2/buckets/${bucket}/objects`;
  let turn = Promise.resolve();
  const send = async (method: string, url: string, headers: Record<string, string> = {}, body?: Uint8Array) => {
    turn = turn.then(() => new Promise((r) => setTimeout(r, 280)));
    await turn;
    return again(() => ask(url, { method, headers: { ...headers, authorization: `Bearer ${token}` }, ...(body && { body: body as BodyInit }) }));
  };
  const at = (p: string) => `${base}/${p.split("/").map(encodeURIComponent).join("/")}`;
  return {
    async put({ path: p, data, type }) {
      void (await send("PUT", at(p), headersFor(type), data)).body?.cancel();
    },
    get: (p) =>
      send("GET", at(p)).then(
        async (r) => new Uint8Array(await r.arrayBuffer()),
        (err: unknown) => (err instanceof Refused && err.status === 404 ? null : Promise.reject(err)),
      ),
    async list(prefix) {
      const out: { path: string; size: number }[] = [];
      for (let cursor = ""; ; ) {
        const page = (await (await send("GET", `${base}?${new URLSearchParams({ prefix, per_page: "1000", ...(cursor && { cursor }) })}`)).json()) as { result: { key: string; size: number }[]; result_info?: { cursor?: string; is_truncated?: boolean } };
        out.push(...page.result.map((o) => ({ path: o.key, size: o.size })));
        cursor = page.result_info?.is_truncated ? (page.result_info.cursor ?? "") : "";
        if (!cursor) return out;
      }
    },
    async remove(paths) {
      for (const p of paths) void (await send("DELETE", at(p))).body?.cancel();
    },
  };
}

/** The same storage seen from one of its folders: nothing outside of it is read, written or deleted. */
export function inFolder(store: Store, folder: string): Store {
  if (!/^[\w-]+$/.test(folder)) throw new Error(`Not a folder's name: "${folder}"`);
  const into = (p: string) => `${folder}/${p}`;
  return {
    put: (file) => store.put({ ...file, path: into(file.path) }),
    get: (p) => store.get(into(p)),
    list: async (prefix) => (await store.list(into(prefix))).map((f) => ({ ...f, path: f.path.slice(folder.length + 1) })),
    remove: (paths) => store.remove(paths.map(into)),
  };
}
