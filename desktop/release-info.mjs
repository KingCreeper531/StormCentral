// @ts-check
/**
 * Reads GitHub's latest release for the update notice of the apps that can't
 * update themselves: the Mac app and Linux's .deb (release-check.mjs). No Electron imports, so it's unit-tested on its own
 * (release-info.test.mjs).
 */

/** @typedef {{ version: string, downloadUrl: string, releaseUrl: string }} ReleaseInfo */

/** "0.6.0", "v0.6.0", "1.2.3-beta.1" (the suffix is ignored when comparing). */
const VERSION = /^\d+(\.\d+)*([-+][0-9A-Za-z.-]+)?$/;

/**
 * Compares dotted versions part by part as numbers, so 0.10.0 is newer than
 * 0.9.0. A leading "v" and a prerelease or build suffix are ignored, and
 * missing parts count as 0 (1.2 is 1.2.0).
 * @param {string} a
 * @param {string} b
 * @returns {-1 | 0 | 1} 1 when a is newer than b
 */
export function compareVersions(a, b) {
  /** @param {string} v */
  const parts = (v) =>
    (v.trim().replace(/^v/i, "").split(/[-+]/)[0] ?? "")
      .split(".")
      .map((n) => (/^\d+$/.test(n) ? Number(n) : 0));
  const pa = parts(a);
  const pb = parts(b);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (pa[i] ?? 0) - (pb[i] ?? 0);
    if (d !== 0) return d > 0 ? 1 : -1;
  }
  return 0;
}

/**
 * The value as an https URL, or null: the app only ever opens https links
 * from a release in the browser.
 * @param {unknown} value
 */
export function httpsUrl(value) {
  if (typeof value !== "string" || !value) return null;
  try {
    const u = new URL(value);
    return u.protocol === "https:" && !u.username && !u.password ? u.href : null;
  } catch {
    return null;
  }
}

/**
 * The end of this app's file in a release, after "StormCentral-<version>": Linux's .deb and AppImage are made for one
 * kind of processor each, the Mac's .dmg is for both.
 * @param {string} platform @param {string} arch process.platform and process.arch @param {boolean} [appImage]
 */
export function downloadName(platform, arch, appImage = false) {
  if (platform !== "linux") return ".dmg";
  const arm = arch === "arm64";
  return appImage ? `-linux-${arm ? "arm64" : "x86_64"}.AppImage` : `-linux-${arm ? "arm64" : "amd64"}.deb`;
}

/**
 * The version and download of a release, from the GitHub API's JSON
 * (`/repos/{owner}/{repo}/releases/latest`). The download is
 * StormCentral-<version><ending> (`downloadName`), else any file with that
 * ending, else the release page. Null when the release isn't usable (a draft
 * or prerelease, no version, no https link).
 * @param {unknown} release
 * @param {string} [ending]
 * @returns {ReleaseInfo | null}
 */
export function parseRelease(release, ending = ".dmg") {
  if (!release || typeof release !== "object" || Array.isArray(release)) return null;
  const rel = /** @type {Record<string, unknown>} */ (release);
  if (rel.draft === true || rel.prerelease === true) return null;
  const version = typeof rel.tag_name === "string" ? rel.tag_name.trim().replace(/^v/i, "") : "";
  if (!VERSION.test(version)) return null;
  const releaseUrl = httpsUrl(rel.html_url);
  /** @type {{ name: string, browser_download_url?: unknown }[]} */
  const assets = (Array.isArray(rel.assets) ? rel.assets : []).filter(
    (a) => a !== null && typeof a === "object" && typeof (/** @type {{ name?: unknown }} */ (a).name) === "string",
  );
  const file = assets.find((a) => a.name === `StormCentral-${version}${ending}`) ?? assets.find((a) => a.name.toLowerCase().endsWith(ending.toLowerCase()));
  const downloadUrl = httpsUrl(file?.browser_download_url) ?? releaseUrl;
  if (!downloadUrl) return null;
  return { version, downloadUrl, releaseUrl: releaseUrl ?? downloadUrl };
}
