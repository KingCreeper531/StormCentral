/**
 * Cloudflare Pages Function: /api/news on the website, from the web app's
 * /api/news (vercel.json's rewrite does the same on Vercel), so news.js stays
 * a same-site request. Cloudflare's cache keeps it to one read of the app per
 * five minutes per data centre.
 */
const APP = "https://app.stormcentralwx.com/api/news";

export async function onRequestGet({ request }) {
  const url = new URL(APP);
  url.search = new URL(request.url).search;
  try {
    const res = await fetch(url, {
      headers: { Accept: "application/json" },
      cf: { cacheTtl: 300, cacheEverything: true },
    });
    return new Response(res.body, {
      status: res.status,
      headers: {
        "Content-Type": res.headers.get("Content-Type") ?? "application/json",
        "Cache-Control": res.ok ? "public, max-age=300" : "no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch {
    return Response.json({ error: "The news feed is unreachable" }, { status: 502, headers: { "Cache-Control": "no-store" } });
  }
}
