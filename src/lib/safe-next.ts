/** Where to go after signing in: only a path of this site (control characters and backslashes can turn one into another host). */
export function safeNext(next: unknown): string {
  if (typeof next !== "string" || !next.startsWith("/") || next.length > 1000 || /[\u0000-\u001f\\]/.test(next)) return "/";
  try {
    const here = "https://here.invalid";
    const url = new URL(next, here);
    // "/..//evil.test" is a path of this site, but what's left of it once read, "//evil.test", is another site's address.
    return url.origin === here && !url.pathname.startsWith("//") ? `${url.pathname}${url.search}${url.hash}` : "/";
  } catch {
    return "/";
  }
}
