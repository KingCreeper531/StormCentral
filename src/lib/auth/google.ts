import "server-only";
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { fetchStraight } from "../server/fetch-straight";

/**
 * Signing in with Google: a plain redirect there and back with a code (OpenID Connect), and none of Google's scripts on
 * our pages. Off without GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET and PUBLIC_SITE_URL, which the address to come back to is
 * made from: never from what a request says about itself.
 */
const ISSUERS = ["https://accounts.google.com", "accounts.google.com"];
export const CALLBACK_PATH = "/api/auth/google/callback";
const ANSWER_WITHIN_MS = 10_000;
/** Their clock and ours may differ by this much. */
const CLOCK_SEC = 60;

/** Tests and development only: another address that answers like Google's two. */
const standIn = () => (process.env.NODE_ENV === "production" ? undefined : process.env.GOOGLE_STAND_IN);
const authorizeUrl = () => (standIn() ? `${standIn()}/authorize` : "https://accounts.google.com/o/oauth2/v2/auth");
const tokenUrl = () => (standIn() ? `${standIn()}/token` : "https://oauth2.googleapis.com/token");

export interface GoogleConfig {
  id: string;
  secret: string;
  /** This site's own address. */
  site: string;
}

export function googleConfig(): GoogleConfig | null {
  const id = process.env.GOOGLE_CLIENT_ID?.trim();
  const secret = process.env.GOOGLE_CLIENT_SECRET?.trim();
  if (!id || !secret) return null;
  try {
    const url = new URL(process.env.PUBLIC_SITE_URL?.trim() ?? "");
    if (url.protocol === "https:" || (url.protocol === "http:" && url.hostname === "localhost")) return { id, secret, site: url.origin };
  } catch {
    /* no address: off */
  }
  return null;
}

const random = () => randomBytes(32).toString("base64url");
export const sameText = (a: string, b: string) => {
  const [x, y] = [a, b].map((s) => createHash("sha256").update(s).digest()) as [Buffer, Buffer];
  return timingSafeEqual(x, y);
};

/** What the browser keeps while somebody is at Google (a cookie only our server reads), to know the answer by. */
export const tripSchema = z.object({
  state: z.string().min(20),
  nonce: z.string().min(20),
  verifier: z.string().min(43),
  next: z.string(),
  /** `join`: this signed-in account is to be opened by Google too. `again`: the same person shows once more that it's them. */
  why: z.enum(["in", "join", "again"]),
  /** Whose account, for the last two. */
  user: z.string().optional(),
  /** The language of the page it began on, for the mail about it. */
  lang: z.enum(["en", "es"]).catch("en"),
  /** Begun in one of our apps: Google is in the device's browser, and the app waits for six digits (lib/auth/app-trip.ts). */
  app: z.string().min(20).optional(),
});
export type Trip = z.infer<typeof tripSchema>;

export function startTrip(config: GoogleConfig, to: Pick<Trip, "next" | "why" | "user" | "lang">, made?: Pick<Trip, "state" | "nonce" | "verifier" | "app">): { trip: Trip; url: string } {
  const trip: Trip = { state: random(), nonce: random(), verifier: random(), ...made, ...to };
  const url = new URL(authorizeUrl());
  url.search = new URLSearchParams({
    response_type: "code",
    client_id: config.id,
    redirect_uri: config.site + CALLBACK_PATH,
    scope: "openid email",
    state: trip.state,
    nonce: trip.nonce,
    code_challenge: createHash("sha256").update(trip.verifier).digest("base64url"),
    code_challenge_method: "S256",
    // Which account is asked every time: with a single one Google would otherwise go ahead by itself, on a shared computer too.
    prompt: "select_account",
  }).toString();
  return { trip, url: url.href };
}

export interface GooglePerson {
  /** Google's number for the account: the only thing that says who it is. */
  subject: string;
  /** Null when Google hasn't confirmed that it's theirs. */
  email: string | null;
}

/** `setup`: our keys are wrong, which only the owner can put right. */
export class GoogleFailed extends Error {
  constructor(message: string, readonly setup = false) {
    super(message);
  }
}

const claimsSchema = z.object({
  iss: z.string(),
  aud: z.union([z.string(), z.array(z.string())]),
  azp: z.string().optional(),
  sub: z.string().min(1).max(255),
  exp: z.number(),
  iat: z.number(),
  nonce: z.string(),
  email: z.string().optional(),
  email_verified: z.union([z.boolean(), z.enum(["true", "false"])]).optional(),
});

/**
 * Who Google says it is. The token comes from Google itself over a connection we opened, which stands in for checking its
 * signature (OpenID Connect Core 3.1.3.7, 6); everything else about it is checked here. Never give it one from anywhere else.
 */
export function readIdToken(token: string, { id, nonce, now = Date.now() }: { id: string; nonce: string; now?: number }): GooglePerson {
  let claims: z.infer<typeof claimsSchema>;
  try {
    claims = claimsSchema.parse(JSON.parse(Buffer.from(token.split(".")[1] ?? "", "base64url").toString("utf8")));
  } catch {
    throw new GoogleFailed("not a token we can read");
  }
  const sec = now / 1000;
  if (!ISSUERS.includes(claims.iss)) throw new GoogleFailed("from another issuer");
  const audience = [claims.aud].flat();
  if (audience.length !== 1 || audience[0] !== id || (claims.azp !== undefined && claims.azp !== id)) throw new GoogleFailed("meant for another site");
  if (claims.exp <= sec - CLOCK_SEC) throw new GoogleFailed("expired");
  if (claims.iat > sec + CLOCK_SEC) throw new GoogleFailed("from the future");
  if (!sameText(claims.nonce, nonce)) throw new GoogleFailed("not the answer to this question");
  const verified = claims.email_verified === true || claims.email_verified === "true";
  const email = z.email().max(254).safeParse(claims.email?.trim().toLowerCase());
  return { subject: claims.sub, email: verified && email.success ? email.data : null };
}

/** Turns the code Google sent the browser back with into who it is. */
export async function askGoogle(config: GoogleConfig, code: string, trip: Pick<Trip, "nonce" | "verifier">): Promise<GooglePerson> {
  let res: Response;
  try {
    res = await fetchStraight(tokenUrl(), {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json" },
      body: new URLSearchParams({ grant_type: "authorization_code", code, client_id: config.id, client_secret: config.secret, redirect_uri: config.site + CALLBACK_PATH, code_verifier: trip.verifier }),
      signal: AbortSignal.timeout(ANSWER_WITHIN_MS),
      cache: "no-store",
    });
  } catch {
    throw new GoogleFailed("no answer");
  }
  const data = (await res.json().catch(() => null)) as { id_token?: unknown; error?: unknown } | null;
  // Only its short word for what's wrong: the rest may repeat the code.
  const error = typeof data?.error === "string" ? data.error.slice(0, 40).replace(/[^\w-]/g, "") : "";
  if (!res.ok || typeof data?.id_token !== "string") throw new GoogleFailed(`${res.status} ${error}`.trim(), /^(invalid_client|unauthorized_client|redirect_uri_mismatch)$/.test(error));
  return readIdToken(data.id_token, { id: config.id, nonce: trip.nonce });
}
