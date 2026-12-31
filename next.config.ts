import type { NextConfig } from "next";
import { OWN_MAP_URL } from "./src/lib/own-map/address";

const isDev = process.env.NODE_ENV !== "production";

/**
 * One codebase, three packages (see scripts/build-native.mjs):
 *  - web:     `next build` for a Node host or Vercel.
 *  - desktop: a self-contained `standalone` server that the Windows app runs locally.
 *  - mobile:  a static export bundled into the Android app. Route handlers and
 *             pages that need the server (`*.server.tsx`) are left out, and the
 *             weather feeds run on the device instead (lib/native/local-api).
 */
type BuildTarget = "web" | "desktop" | "mobile";
const target = (process.env.BUILD_TARGET ?? "web") as BuildTarget;
if (!["web", "desktop", "mobile"].includes(target)) throw new Error(`Unknown BUILD_TARGET "${target}"`);
const isStaticExport = target === "mobile";

/**
 * Every upstream the browser talks to directly. Anything not listed here is
 * proxied (and cached) through our own /api routes.
 */
const CONNECT = [
  "'self'",
  // Decoded radar (Pro mode) hands MapLibre its images as blob: URLs.
  "blob:",
  // A Pro data server on this computer (plain http is only allowed on loopback).
  "http://127.0.0.1:*",
  "http://localhost:*",
  "https://api.open-meteo.com",
  "https://ensemble-api.open-meteo.com",
  "https://air-quality-api.open-meteo.com",
  "https://geocoding-api.open-meteo.com",
  // The radar map's wave forecast.
  "https://marine-api.open-meteo.com",
  "https://mesonet.agron.iastate.edu",
  // GOES satellite imagery (NASA GIBS).
  "https://gibs.earthdata.nasa.gov",
  // The cloud-free satellite map (EOX Sentinel-2 cloudless).
  "https://tiles.maps.eox.at",
  // The satellite map close in, over the US (USGS The National Map).
  "https://basemap.nationalmap.gov",
  // Terrain shading and 3D terrain (Terrain Tiles on AWS Open Data).
  "https://s3.amazonaws.com",
  "https://*.cartocdn.com",
  // Our own background map (lib/own-map), where it's built to.
  new URL(OWN_MAP_URL).origin,
  "https://api.maptiler.com",
  "https://api.bigdatacloud.net",
  // Android app: in-app update check against GitHub Releases; add-on search.
  "https://api.github.com",
  // Add-on manifests (themes and plugins) from GitHub.
  "https://raw.githubusercontent.com",
  "https://gist.githubusercontent.com",
];

/**
 * Map plugins (lib/addons) bring their own tile and GeoJSON hosts, which can't
 * be listed ahead of time. MapLibre fetches tiles, so both directives need
 * them; plain http stays blocked.
 */
const PLUGIN_HOSTS = "https:";

const csp = [
  "default-src 'self'",
  // Next.js injects inline bootstrap scripts; dev mode additionally needs eval for HMR.
  // 'wasm-unsafe-eval' lets WebAssembly start (the radar math, lib/stormy), and nothing else.
  `script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval'${isDev ? " 'unsafe-eval'" : ""}`,
  "style-src 'self' 'unsafe-inline'",
  `img-src 'self' data: blob: ${PLUGIN_HOSTS}`,
  // Radar loop exports preview as blob: video.
  "media-src 'self' blob:",
  "font-src 'self' data:",
  `connect-src ${CONNECT.join(" ")} ${PLUGIN_HOSTS}${isDev ? " ws:" : ""}`,
  "worker-src 'self' blob:",
  // Storm chasers' YouTube live streams play in their map card.
  "frame-src https://www.youtube-nocookie.com https://www.youtube.com",
  "frame-ancestors 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "object-src 'none'",
].join("; ");

/**
 * The app's page is the same file for everyone until the next update. Cloudflare keeps it for a minute (with the
 * page's cache rule, vps/setup.sh) and may show the old one for an hour more while it fetches the new one: the first to
 * come after a quiet while gets the old one, the next the new one. The old one's files stay available for longer than
 * that (vps/app-deploy.sh). Browsers always ask.
 *
 * The hour is for when our server is gone: whoever opens the app for the first time then still gets it, and it asks the
 * weather service itself for the place's warnings. It used to be five minutes, because a copy looks like a server that is
 * up: while it's shown, neither the page that says the server isn't answering (public/sw.js) nor the Android app's switch
 * to the backup (its offline.html) can come up. But that page has no warnings, and the app without its server has them.
 * That Cloudflare keeps the old copy while asking for the new one fails is assumed, its documentation doesn't say.
 *
 * Not `stale-if-error`: with a server that says nothing people would wait until Cloudflare gives up, 100 seconds or more,
 * and it's only documented for errors our own server sends.
 *
 * A request with one of these headers isn't for the page but for its data, or a piece of it. Kept as the page, that
 * answer would break it for everyone: Next.js gives out a piece for the two prefetch headers alone, without `rsc`. So
 * with any of them the answer is private, whatever Cloudflare's rule lets through.
 * Errors, and pieces nobody asked for, lose the header that lets Cloudflare keep them (src/lib/server/edge-errors.ts).
 */
const ASKS_FOR_DATA = [
  "rsc", "next-router-prefetch", "next-router-segment-prefetch", "next-router-state-tree", "next-url", "next-action", "next-hmr-refresh",
  "x-nextjs-data",
].map((key) => ({ type: "header" as const, key }));
const MAIN_SCREENS = "/:screen(news|settings|community|alerts|history)?";
const PAGE = [
  {
    source: "/",
    missing: ASKS_FOR_DATA,
    headers: [
      { key: "Cache-Control", value: "public, max-age=0, must-revalidate" },
      { key: "Cloudflare-CDN-Cache-Control", value: "public, max-age=60, stale-while-revalidate=3600, stale-if-error=0" },
    ],
  },
  ...ASKS_FOR_DATA.map((header) => ({
    source: "/",
    has: [header],
    headers: [{ key: "Cache-Control", value: "private, max-age=0, must-revalidate" }],
  })),
  /**
   * What the app asks for ahead so that switching to a main screen is instant (components/ui/link.tsx): kept like the
   * page. The `_rsc` in its address stands for the headers the answer depends on, which Next.js checks when `rsc` is 1,
   * and only then may it be kept (src/lib/server/pages.ts). For everything else, and for browsers, it's private: Next.js
   * itself would say a year.
   */
  {
    source: MAIN_SCREENS,
    has: [{ type: "header" as const, key: "next-router-prefetch" }],
    headers: [{ key: "Cache-Control", value: "private, max-age=0, must-revalidate" }],
  },
  {
    source: MAIN_SCREENS,
    has: [{ type: "header" as const, key: "next-router-prefetch" }, { type: "header" as const, key: "rsc", value: "1" }],
    headers: [{ key: "Cloudflare-CDN-Cache-Control", value: "public, max-age=60, stale-while-revalidate=300, stale-if-error=0" }],
  },
];

async function headers() {
  return [
    {
      source: "/:path*",
      headers: [
        { key: "Content-Security-Policy", value: csp },
        { key: "X-Content-Type-Options", value: "nosniff" },
        { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
        { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(self)" },
        // Vercel adds this by itself; a server of our own has to. Browsers ignore it on plain http (the desktop app).
        { key: "Strict-Transport-Security", value: "max-age=63072000" },
      ],
    },
    {
      source: "/icons/weather/:path*",
      headers: [{ key: "Cache-Control", value: "public, max-age=604800, stale-while-revalidate=86400" }],
    },
    {
      // Our own map's letters and marks.
      source: "/fonts/map/:path*",
      headers: [{ key: "Cache-Control", value: "public, max-age=604800, stale-while-revalidate=86400" }],
    },
    {
      // The living map's hills and city lights (scripts/living): made once.
      source: "/living/:path*",
      headers: [{ key: "Cache-Control", value: "public, max-age=2592000" }, { key: "Access-Control-Allow-Origin", value: "*" }],
    },
    {
      source: "/vendor/:path*",
      headers: [{ key: "Cache-Control", value: "public, max-age=86400" }],
    },
    {
      // Names for the map (lib/map/names). A new list gets a new folder.
      source: "/names/:path*",
      headers: [{ key: "Cache-Control", value: "public, max-age=31536000, immutable" }],
    },
    {
      // Who lives and what is mapped where (lib/places). A file has the checksum of its contents in its name, so it never changes.
      source: "/places/:path*",
      headers: [{ key: "Cache-Control", value: "public, max-age=31536000, immutable" }],
    },
    {
      // The finer shapes of the weather service's zones (scripts/zones), named after what's in them.
      source: "/zones/:path*",
      headers: [{ key: "Cache-Control", value: "public, max-age=31536000, immutable" }],
    },
    {
      // The height of the land around a place (lib/valley): mountains stay as they are.
      source: "/valleys/:path*",
      headers: [{ key: "Cache-Control", value: "public, max-age=2592000" }],
    },
    {
      // Roads that go under water (lib/water-marks). As with /places, the name has the checksum of the contents.
      source: "/water/:path*",
      headers: [{ key: "Cache-Control", value: "public, max-age=31536000, immutable" }],
      },
      {
      // Past tornadoes (lib/past-tornadoes), made anew a few times a year. The installed apps read them from here.
      source: "/tornadoes/:path*",
      headers: [
        { key: "Cache-Control", value: "public, max-age=86400" },
        { key: "Access-Control-Allow-Origin", value: "*" },
      ],
    },
    {
      source: "/sw.js",
      headers: [
        { key: "Cache-Control", value: "no-cache" },
        { key: "Service-Worker-Allowed", value: "/" },
      ],
    },
    {
      source: "/sw-push.js",
      headers: [{ key: "Cache-Control", value: "no-cache" }],
    },
    ...PAGE,
  ];
}

const nextConfig: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  // Only our server's updates set this, right after they checked the types themselves: together with the compiler that
  // takes more memory than the server has (vps/app-deploy.sh).
  ...(process.env.TYPES_CHECKED === "1" && { typescript: { ignoreBuildErrors: true } }),
  env: {
    // Always defined, so client code can branch on it and dead branches are dropped.
    NEXT_PUBLIC_BUILD_TARGET: isStaticExport ? "mobile" : "web",
    // The living map's pictures (lib/living/now): the apps leave them out (scripts/build-native) and ask the website.
    NEXT_PUBLIC_LIVING_FROM: target === "web" ? "" : (process.env.NEXT_PUBLIC_APP_URL || "https://app.stormcentralwx.com").replace(/\/+$/, ""),
    // Whether the website offers warnings while it's closed (lib/server/push/keys.ts). Built in, so that where it's off no page
    // loads or asks anything for it: once it's switched on, the next version of the app has it. Off again is off at once.
    NEXT_PUBLIC_PUSH_WEB: !isStaticExport && process.env.PUSH_WEB === "on" && process.env.PUSH_WATCH === "send" ? "on" : "",
    // What this build was made with. (A NEXT_PUBLIC_ setting that isn't there while building is read anew when the server starts.)
    OWN_FORECAST_BUILT_FOR: process.env.NEXT_PUBLIC_OWN_FORECAST_FOR ?? "",
    NEXT_PUBLIC_GITHUB_REPO: process.env.GITHUB_REPOSITORY ?? "",
  },
  // Our own place search reads its three files from the disk (lib/server/place-search), and the hazard map its zones (server/zone-shapes).
  outputFileTracingIncludes: {
    ...Object.fromEntries(["/api/places", "/api/places/names", "/api/places/named", "/api/posts"].map((r) => [r, ["src/lib/place-search/data/*"]])),
    ...(target === "desktop" && { "/api/hazards": ["src/lib/zones/data/*"] }),
  },
  // Vercel always talks to a remote (Turso) database through the web client
  // (lib/db/client), so the native SQLite driver, two Linux builds of ~10 MB
  // each, stays out of every function. Function size counts toward Vercel's
  // Functions Storage once per deployment kept.
  ...(process.env.VERCEL && {
    outputFileTracingExcludes: { "*": ["node_modules/libsql/**", "node_modules/@libsql/{linux,darwin,win32}-*/**"] },
  }),
  ...(target === "desktop" && {
    output: "standalone",
    // Only the website's reports draw pictures (lib/server/issue-picture), on our server: the desktop bundle needs none of sharp's ~45 MB of
    // libvips. The third is the link the build itself makes to it, which would lead nowhere.
    outputFileTracingExcludes: { "*": ["node_modules/sharp/**", "node_modules/@img/**", ".next/node_modules/sharp-*"] },
  }),
  ...(isStaticExport
    ? {
        output: "export",
        // Directory-style output (`community/index.html`), which plain file servers resolve without rewrites.
        trailingSlash: true,
        // Only .tsx: drops every route.ts handler, manifest.ts and *.server.tsx page.
        pageExtensions: ["tsx"],
        images: { unoptimized: true },
      }
    : { pageExtensions: ["server.tsx", "tsx", "ts"] }),
  // Static exports can't set response headers, nor send anybody on.
  // "/radar" is written by hand and guessed: the place in the address goes along.
  ...(!isStaticExport && { headers, redirects: async () => [{ source: "/radar", destination: "/?mode=severe", permanent: false }] }),
};

export default nextConfig;
