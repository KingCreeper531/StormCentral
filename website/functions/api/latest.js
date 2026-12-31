/**
 * Cloudflare Pages Function: /api/latest, the newest version and its files, for the download buttons. Visitors' browsers used to
 * ask GitHub themselves, which it allows 60 times an hour for one address. When GitHub's API doesn't answer us either, the
 * version comes from where its "latest release" leads, and each file is looked up by its name (without its size then).
 */
const REPO = "KingCreeper531/StormCentral";
const HOME = `https://github.com/${REPO}/releases`;

/** The files of a version, as release.yml names them. */
export const namesOf = (v) => [
  `StormCentral-Setup-${v}.exe`,
  `StormCentral-${v}.dmg`,
  `StormCentral-${v}.apk`,
  `StormCentral-${v}-linux-amd64.deb`,
  `StormCentral-${v}-linux-x86_64.AppImage`,
  `StormCentral-${v}-linux-arm64.deb`,
  `StormCentral-${v}-linux-arm64.AppImage`,
];

/** { tag_name, published_at, assets: [{ name, size, browser_download_url }] }, or null. Never an address outside our own releases. */
export async function newest(ask = fetch) {
  try {
    const res = await ask(`https://api.github.com/repos/${REPO}/releases/latest`, { headers: { Accept: "application/vnd.github+json", "User-Agent": "StormCentral-website" }, cf: { cacheTtl: 300, cacheEverything: true } });
    if (res.ok) {
      const rel = await res.json();
      const version = /^v(\d+\.\d+\.\d+)$/.exec(rel?.tag_name ?? "")?.[1];
      if (version) {
        const names = new Set(namesOf(version));
        const assets = (Array.isArray(rel.assets) ? rel.assets : [])
          .filter((a) => names.has(a?.name))
          .map((a) => ({ name: a.name, size: Number(a.size) || null, browser_download_url: `${HOME}/download/v${version}/${a.name}` }));
        if (assets.length) return { tag_name: `v${version}`, published_at: typeof rel.published_at === "string" ? rel.published_at : null, assets };
      }
    }
  } catch {
    // The other way, then.
  }
  try {
    const res = await ask(`${HOME}/latest`, { redirect: "manual" });
    const version = /\/releases\/tag\/v(\d+\.\d+\.\d+)$/.exec(res.headers.get("Location") ?? "")?.[1];
    if (!version) return null;
    const there = await Promise.all(
      namesOf(version).map(async (name) => {
        const url = `${HOME}/download/v${version}/${name}`;
        const r = await ask(url, { method: "HEAD", redirect: "manual" }).catch(() => null);
        return r && r.status >= 200 && r.status < 400 ? { name, size: null, browser_download_url: url } : null;
      }),
    );
    const assets = there.filter(Boolean);
    return assets.length ? { tag_name: `v${version}`, published_at: null, assets } : null;
  } catch {
    return null;
  }
}

export async function onRequestGet() {
  const rel = await newest();
  return rel
    ? Response.json(rel, { headers: { "Cache-Control": "public, max-age=300", "X-Content-Type-Options": "nosniff" } })
    : Response.json({ error: "The newest version can't be looked up right now" }, { status: 502, headers: { "Cache-Control": "no-store" } });
}
