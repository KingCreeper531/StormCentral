import "server-only";

/**
 * For the few routes the website's own pages ask (Reports): www.stormcentralwx.com is another address than the app, so the
 * browser needs our word that it may read the answer. Only that one address gets it, and never with cookies: nobody is signed in
 * there, and a page can't use somebody's sign-in to the app this way.
 */
export const WEBSITE = (process.env.WEBSITE_URL?.trim() || "https://www.stormcentralwx.com").replace(/\/+$/, "");

/** The header with Turnstile's answer: known before anything of a report is read. */
export const PERSON = "X-Person";

/** Always the same words, whoever asks, so that a cache can keep the answer for everybody. */
export const forWebsite = { "Access-Control-Allow-Origin": WEBSITE } as const;

/** A write has to come from a page of the website, or of the app itself. */
export function fromWebsite(req: Request): boolean {
  return req.headers.get("origin") === WEBSITE;
}

export const websiteOptions = () =>
  new Response(null, { status: 204, headers: { ...forWebsite, "Access-Control-Allow-Methods": "GET, POST", "Access-Control-Allow-Headers": `Content-Type, ${PERSON}`, "Access-Control-Max-Age": "600" } });

/** An answer that only this visitor gets. */
export const answer = (data: unknown, status = 200, more: Record<string, string> = {}) => Response.json(data, { status, headers: { ...forWebsite, "Cache-Control": "private, no-store", ...more } });

/** The same answer (a refusal made for the app's own pages), readable for the website. */
export function readable(res: Response): Response {
  for (const [k, v] of Object.entries(forWebsite)) res.headers.set(k, v);
  return res;
}
