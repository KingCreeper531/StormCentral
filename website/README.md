# Storm Central website

The landing page at <https://www.stormcentralwx.com>: what the app does, a tour of
each mode, the trailer, and download links. Plain HTML, CSS and JavaScript with
no build step. It's separate from the web app, which stays a Next.js project.

| File | What it is |
|---|---|
| `index.html` | The page |
| `styles.css` | The app's design tokens (docs/DESIGN.md) and the page's layout and motion |
| `main.js` | Smooth scrolling, the hero radar, scroll effects, the trailer, and download links from the latest GitHub release |
| `vendor/` | [Lenis](https://github.com/darkroomengineering/lenis) 1.3.26 (smooth scrolling) and [qrcode-generator](https://github.com/kazuhikoarase/qrcode-generator) 2.0.4, both MIT |
| `assets/` | Icon, screenshots (WebP, from `store-assets/`), the trailer (narrated; it autoplays muted while on screen, and a button turns the sound on) with its captions, social card. They're cached for a week, so a new version of a file needs a new name |
| `vercel.json` | Headers, caching and short links: `/app`, `/windows`, `/github`, `/privacy` |
| `_headers`, `_redirects`, `functions/api/news.js` | The same on Cloudflare Pages, including `/api/news` from the web app |

The download buttons fill themselves in from the latest GitHub release (version,
file sizes, direct links, and a QR code for the APK), so a new release needs no
change here. Without JavaScript they link to the Releases page.

## Try it locally

```sh
cd website && python3 -m http.server 4173
```

Then open <http://localhost:4173>.

## Deploy (Vercel)

1. Vercel → **Add New → Project** → import `KingCreeper531/StormCentral`.
2. **Root Directory:** `website`. **Framework Preset:** Other. Leave the
   build and output settings empty. Deploy.
3. In that project, open **Domains** (in the project's menu, not under
   Settings) and add `stormcentralwx.com`, keeping "Redirect apex domains to
   www" ticked, so the site lives at `https://www.stormcentralwx.com`.
4. Vercel lists the DNS records to create. At GoDaddy: **My Products →
   the domain → DNS → Manage DNS**:
   - the `A` record for `@` → the IP Vercel shows (remove GoDaddy's default
     `A` "Parked" record and any `@` forwarding first);
   - a `CNAME` record for `www` → the value Vercel shows.
5. Wait for Vercel to show the domain as valid (minutes, up to a few hours).
   HTTPS is set up automatically.

Pushes to `main` redeploy it; the `ignoreCommand` in `vercel.json` skips
builds when nothing in `website/` changed.

## Deploy (Cloudflare Pages, instead of Vercel)

The domain's DNS is already on Cloudflare, and a static site there has no usage limits.
`_headers`, `_redirects` and `functions/api/news.js` do what `vercel.json` does.

1. Cloudflare dashboard → **Workers & Pages → Create → Pages → Connect to Git** →
   `KingCreeper531/StormCentral`.
2. **Production branch:** `main`. **Framework preset:** None. **Build command** and **build
   output directory:** empty. **Root directory** (under *Advanced*): `website`, which is also
   where Pages looks for `functions/`. Save and deploy.
3. **Settings → Builds → Branch control:** preview deployments **None**, so the
   `stories-data` branch doesn't build.
4. **Custom domains:** add `www.stormcentralwx.com`, then `stormcentralwx.com`. If Cloudflare
   says a DNS record already exists, delete the old one (the `www` CNAME or the `@` A record
   that points at Vercel) under **DNS → Records**, then add the domain again.
5. Send `stormcentralwx.com` to `www`: **Rules → Redirect Rules → Create rule → Redirect
   from root to WWW** template.
6. In Vercel, remove the two domains from the `stormcentral-website` project.
