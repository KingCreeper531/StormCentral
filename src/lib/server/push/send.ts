/** Hands messages to push services over HTTP/2, the most dangerous warnings first, and tries again what may pass. */
import { connect, type ClientHttp2Session, type IncomingHttpHeaders } from "node:http2";
import { encrypt, vapid } from "./crypto";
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

const MAX_OPEN = 300;
const MAX_CONNECTIONS = 4;
const PER_CONNECTION = 75;
const TIMEOUT_MS = 10_000;
/** A push service keeps a warning this long for a phone that is off. After that the phone's own check is as quick. */
const KEEP_SEC = 3600;
/** Before each further try, unless the push service says when. By then the phone's own check is about to come. */
const RETRY_MS = [2_000, 8_000, 30_000, 120_000, 300_000];
const IDLE_MS = 5 * 60_000;
/** Encrypting takes the thread that also answers the website: after so many that has its turn. */
const AT_ONCE = 6;

interface Job {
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
  private readonly waiting: { rank: number; jobs: Job[] }[] = [];
  private readonly sessions = new Map<string, ClientHttp2Session[]>();
  private readonly signature: (origin: string, now: number) => string;
  private open = 0;
  private turn = 0;
  private planned = false;

  constructor(
    keys: PushKeys,
    private readonly now = Date.now,
    private readonly retryMs = RETRY_MS,
  ) {
    this.signature = vapid(keys);
  }

  /** `until`: when the warning ends. `still`: asked before every try, whether it has to go out at all. */
  send(phone: Phone, text: string, rank: number, until: number, still = () => true): Promise<Outcome> {
    return new Promise((done) => this.add({ phone, text, rank, until, still, tries: 0, done }));
  }

  private add(job: Job) {
    let group = this.waiting.find((g) => g.rank === job.rank);
    if (!group) {
      this.waiting.push((group = { rank: job.rank, jobs: [] }));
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
    for (let n = 0; this.open < MAX_OPEN; n++) {
      if (n === AT_ONCE) return this.next();
      const group = this.waiting[0];
      const job = group?.jobs.pop();
      if (!job) return;
      if (!group!.jobs.length) this.waiting.shift();
      this.open++;
      void this.attempt(job).finally(() => {
        this.open--;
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
      ({ status, headers } = await this.post(job, Math.min(left, KEEP_SEC)));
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

  private post({ phone, text }: Job, ttl: number): Promise<{ status: number; headers: IncomingHttpHeaders }> {
    const { origin, pathname } = new URL(phone.endpoint);
    const body = encrypt(text, Buffer.from(phone.p256dh, "base64url"), Buffer.from(phone.auth, "base64url"));
    return new Promise((resolve, reject) => {
      const session = this.session(origin);
      const stream = session.request({
        ":method": "POST",
        ":path": pathname,
        ttl: String(ttl),
        // Without it the phone sleeps on.
        urgency: "high",
        "content-encoding": "aes128gcm",
        "content-type": "application/octet-stream",
        "content-length": String(body.length),
        authorization: this.signature(origin, this.now()),
      });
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

  /** A connection to the push service, in turn from as many as there is work for. */
  private session(origin: string): ClientHttp2Session {
    const sessions = (this.sessions.get(origin) ?? []).filter((s) => !s.closed && !s.destroyed);
    if (sessions.length < Math.min(MAX_CONNECTIONS, Math.ceil(this.open / PER_CONNECTION))) {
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
