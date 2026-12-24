/**
 * Hands messages to push services over HTTP/2, the most dangerous warnings first, and tries again what may pass. Each
 * service has its own room, so that one that is slow or down doesn't hold up the phones of the others.
 */
import { createHash } from "node:crypto";
import { connect, type ClientHttp2Session, type IncomingHttpHeaders } from "node:http2";
import { encrypt, vapid } from "./crypto";
import { Agent, request as httpsRequest } from "node:https";
import type { PushKeys } from "./keys";

export interface Phone {
  id: string;
  /** Its address at the push service. */
  endpoint: string;
  p256dh: string;
  auth: string;
}

/**
 * taken: the push service has it. gone: the address doesn't exist anymore. refused: our keys or the address are wrong.
 * gaveUp: it can't now. dropped: it no longer had to go out.
 */
export type Outcome = "taken" | "gone" | "refused" | "gaveUp" | "dropped";

/** At once, at one push service. */
const MAX_OPEN = 300;
const MAX_CONNECTIONS = 4;
const PER_CONNECTION = 75;
const TIMEOUT_MS = 10_000;
/** A push service keeps a warning this long for a phone that is off. After that the phone's own check is as quick. */
const KEEP_SEC = 3600;
/** A browser has no check of its own: as long as the warning lasts, up to a day. */
const KEEP_FOR_BROWSER_SEC = 86_400;
/** Before each further try, unless the push service says when. By then the phone's own check is about to come. */
const RETRY_MS = [2_000, 8_000, 30_000, 120_000, 300_000];
const IDLE_MS = 5 * 60_000;
/** Encrypting takes the thread that also answers the website: after so many that has its turn. */
const AT_ONCE = 6;

/** Microsoft's push service (Edge) isn't known to speak HTTP/2. */
const ONLY_HTTP1 = /\.notify\.windows\.com$/;

/**
 * What a push service knows a warning by: a later message about it takes the place of one that still waits there for a
 * phone that is off. Another name for every phone, so that it says nothing about which warning or where.
 */
const topicOf = (phone: Phone, about: string) => createHash("sha256").update(`${phone.auth}\n${about}`).digest("base64url").slice(0, 32);

interface Answer {
  status: number;
  headers: IncomingHttpHeaders;
}

interface Job {
  origin: string;
  topic?: string;
  phone: Phone;
  text: string;
  rank: number;
  /** Not after this. */
  until: number;
  still: () => boolean;
  tries: number;
  done: (outcome: Outcome) => void;
}

export class PushSender {
  private readonly waiting: { rank: number; origin: string; jobs: Job[] }[] = [];
  private readonly sessions = new Map<string, ClientHttp2Session[]>();
  private readonly signature: (origin: string, now: number) => string;
  private readonly open = new Map<string, number>();
  private readonly agent = new Agent({ keepAlive: true, maxSockets: 50, timeout: IDLE_MS });
  private turn = 0;
  private planned = false;

  constructor(
    keys: PushKeys,
    private readonly now = Date.now,
    private readonly retryMs = RETRY_MS,
  ) {
    this.signature = vapid(keys);
  }

  /**
   * `until`: when the warning ends. `still`: asked before every try, whether it has to go out at all. `about`: a later
   * message about the same takes the place of this one while it hasn't been delivered. Only browsers have that, and they
   * can't look for themselves: theirs are kept until the warning ends.
   */
  send(phone: Phone, text: string, rank: number, until: number, still = () => true, about?: string): Promise<Outcome> {
    return new Promise((done) => this.add({ origin: new URL(phone.endpoint).origin, topic: about && topicOf(phone, about), phone, text, rank, until, still, tries: 0, done }));
  }

  private add(job: Job) {
    let group = this.waiting.find((g) => g.rank === job.rank && g.origin === job.origin);
    if (!group) {
      this.waiting.push((group = { rank: job.rank, origin: job.origin, jobs: [] }));
      this.waiting.sort((a, b) => b.rank - a.rank);
    }
    group.jobs.push(job);
    this.next();
  }

  private next() {
    if (this.planned) return;
    this.planned = true;
    setImmediate(() => {
      this.planned = false;
      this.some();
    });
  }

  private some() {
    const openAt = (origin: string) => this.open.get(origin) ?? 0;
    for (let n = 0; ; n++) {
      const group = this.waiting.find((g) => openAt(g.origin) < MAX_OPEN);
      if (!group) return;
      if (n === AT_ONCE) return this.next();
      const job = group.jobs.pop()!;
      if (!group.jobs.length) this.waiting.splice(this.waiting.indexOf(group), 1);
      this.open.set(job.origin, openAt(job.origin) + 1);
      void this.attempt(job).finally(() => {
        this.open.set(job.origin, openAt(job.origin) - 1);
        this.next();
      });
    }
  }

  private async attempt(job: Job) {
    if (!job.still()) return job.done("dropped");
    const left = Math.floor((job.until - this.now()) / 1000);
    if (left <= 0) return job.done("gaveUp");
    let status = 0;
    let headers: IncomingHttpHeaders = {};
    try {
      ({ status, headers } = await this.post(job, Math.min(left, job.topic ? KEEP_FOR_BROWSER_SEC : KEEP_SEC)));
    } catch {
      /* Not reached, or no answer: tried again below. */
    }
    if (status >= 200 && status < 300) return job.done("taken");
    if (status === 404 || status === 410) return job.done("gone");
    if (status && status !== 408 && status !== 429 && status < 500) return job.done("refused");
    const pause = this.retryMs[job.tries++];
    if (pause == null) return job.done("gaveUp");
    const asked = Number(headers["retry-after"]) * 1000;
    // A little apart, so a crowd that was sent away together doesn't come back together.
    const wait = Math.max(pause, Math.min(asked || 0, 300_000)) * (1 + Math.random() / 4);
    if (this.now() + wait >= job.until) return job.done("gaveUp");
    setTimeout(() => this.add(job), wait);
  }

  private post({ phone, text, topic, rank }: Job, ttl: number): Promise<Answer> {
    const { origin, hostname, pathname, search } = new URL(phone.endpoint);
    const body = encrypt(text, Buffer.from(phone.p256dh, "base64url"), Buffer.from(phone.auth, "base64url"));
    const headers = {
      ttl: String(ttl),
      // Without it the phone sleeps on. What isn't about the weather can wait until it wakes: Google counts the urgent ones.
      urgency: rank < 0 && !topic ? "low" : "high",
      ...(topic && { topic }),
      "content-encoding": "aes128gcm",
      "content-type": "application/octet-stream",
      "content-length": String(body.length),
      authorization: this.signature(origin, this.now()),
    };
    if (ONLY_HTTP1.test(hostname)) return this.postHttp1(phone.endpoint, headers, body);
    return new Promise((resolve, reject) => {
      const session = this.session(origin);
      const stream = session.request({ ":method": "POST", ":path": pathname + search, ...headers });
      stream.setTimeout(TIMEOUT_MS, () => {
        // The connection may be dead without a word: the next try gets a new one.
        session.close();
        stream.destroy(new Error("no answer"));
      });
      stream.on("response", (headers) => resolve({ status: Number(headers[":status"]), headers }));
      stream.on("error", reject);
      stream.on("close", () => reject(new Error("closed")));
      stream.resume();
      stream.end(body);
    });
  }

  private postHttp1(url: string, headers: Record<string, string>, body: Buffer): Promise<Answer> {
    return new Promise((resolve, reject) => {
      const req = httpsRequest(url, { method: "POST", headers, agent: this.agent, timeout: TIMEOUT_MS }, (res) => {
        res.resume();
        resolve({ status: res.statusCode ?? 0, headers: res.headers });
      });
      req.on("timeout", () => req.destroy(new Error("no answer")));
      req.on("error", reject);
      req.end(body);
    });
  }

  /** A connection to the push service, in turn from as many as there is work for. */
  private session(origin: string): ClientHttp2Session {
    const sessions = (this.sessions.get(origin) ?? []).filter((s) => !s.closed && !s.destroyed);
    if (sessions.length < Math.min(MAX_CONNECTIONS, Math.ceil((this.open.get(origin) ?? 0) / PER_CONNECTION))) {
      const session = connect(origin);
      session.on("error", () => session.destroy());
      session.on("goaway", () => session.close());
      session.setTimeout(IDLE_MS, () => session.close());
      // Never the reason the server can't stop.
      session.unref();
      sessions.push(session);
    }
    this.sessions.set(origin, sessions);
    return sessions[this.turn++ % sessions.length]!;
  }
}
