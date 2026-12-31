import "server-only";
import { WEBSITE } from "./website-door";

/**
 * Cloudflare Turnstile: whether a report comes from a person's browser on our page. Set up with TURNSTILE_SITE_KEY (public) and
 * TURNSTILE_SECRET_KEY. Without both, nobody can send a report. The visitor's address isn't passed on.
 */
export function turnstile(): { siteKey: string; secret: string } | null {
  const siteKey = process.env.TURNSTILE_SITE_KEY?.trim();
  const secret = process.env.TURNSTILE_SECRET_KEY?.trim();
  return siteKey && secret ? { siteKey, secret } : null;
}

/**
 * Whether a report can be sent now, or in a word why not ("reports" at /api/health): "no-keys", or "nobody" when MODERATORS names
 * nobody. A report that nobody can read is worse than no form.
 */
export function reportsState(): "open" | "no-keys" | "nobody" {
  if (!turnstile()) return "no-keys";
  return (process.env.MODERATORS ?? "").split(",").some((n) => n.trim()) ? "open" : "nobody";
}

/** "no": not a person, or an old answer. "away": Cloudflare couldn't be asked, so it isn't known. */
export async function isPerson(token: string, ask: typeof fetch = fetch): Promise<"yes" | "no" | "away"> {
  const keys = turnstile();
  if (!keys) return "away";
  // Theirs has at most 2048 signs: nothing else is worth a question.
  if (!/^[\x21-\x7e]{1,2048}$/.test(token)) return "no";
  try {
    const res = await ask("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ secret: keys.secret, response: token }),
      signal: AbortSignal.timeout(8_000),
      cache: "no-store",
    });
    const said = (await res.json().catch(() => null)) as { success?: unknown; hostname?: unknown; action?: unknown; "error-codes"?: unknown } | null;
    if (!said || typeof said.success !== "boolean") return "away";
    if (!said.success) {
      const codes = Array.isArray(said["error-codes"]) ? said["error-codes"] : [];
      if (codes.some((c) => c === "missing-input-secret" || c === "invalid-input-secret" || c === "internal-error")) {
        console.error("[issues] Turnstile:", codes.filter((c) => typeof c === "string").join(", ").slice(0, 200));
        return "away";
      }
      return "no";
    }
    // Solved on another site with our public key, or for something else, isn't ours.
    return said.hostname === new URL(WEBSITE).hostname && said.action === "report" ? "yes" : "no";
  } catch {
    return "away";
  }
}
