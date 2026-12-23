# Storm Central website

The landing page at <https://www.stormcentralwx.com>: what the app does, a tour of
each mode, the trailer, and download links. Plain HTML, CSS and JavaScript with
no build step. It's separate from the web app, which stays a Next.js project.

| File | What it is |
|---|---|
| `index.html` | The page |
| `styles.css` | The page's own colors, layout and motion (black, one blue accent; the app's navy and yellow show in its pictures) |
| `main.js` | Smooth scrolling, the hero radar, scroll effects, the trailer, and download links from the latest GitHub release |
| `vendor/` | [Lenis](https://github.com/darkroomengineering/lenis) 1.3.26 (smooth scrolling) and [qrcode-generator](https://github.com/kazuhikoarase/qrcode-generator) 2.0.4, both MIT |
| `assets/` | Icon, pictures of the app (`shots/`, see below), the trailer (narrated; it autoplays muted while on screen, and a button turns the sound on) with its captions, the link preview card (`og-3.png`). They're cached for a week, so a new version of a file needs a new name |
| `vercel.json` | Headers, caching and short links: `/app`, `/windows`, `/github`, `/privacy` |
| `_headers`, `_redirects`, `functions/api/news.js` | The same on Cloudflare Pages, including `/api/news` from the web app |

The download buttons fill themselves in from the latest GitHub release (version,
file sizes, direct links, and a QR code for the APK), so a new release needs no
change here. Without JavaScript they link to the Releases page.

## The pictures

All of them are the real app, photographed in Chromium at three times the window size and
scaled down to WebP (quality 62 to 74, sharp chroma). The windows are small on purpose, so
text stays readable at the size the page shows them, and each one ends between two parts of
the screen instead of cutting through one.

| File | Window | Theme | What it shows |
|---|---|---|---|
| `storm-replay` | 1440x810 | light | Radar in the storm, the big picture under the headline |
| `storm-replay-dark` | 1176x662 | dark | The same storm, in the tour |
| `daily-clear` | 1240x698 | light | Daily, Anaheim, California |
| `uav-pilot` | 1136x639 | light | UAV pilot, Knoxville, Tennessee |
| `air-map` | 1176x662 | dark | Air quality, Sioux Falls, South Dakota |
| `pro-replay`, `pro-storm-small` | 1264x711, 780x780 | dark | Professional mode: reflectivity, velocity, correlation coefficient, storm-relative velocity |
| `phone-replay`, `phone-clear`, `phone-radar`, `phone-uav`, `phone-air-map` | 390x844 (`phone-replay` 412x892) | light, `phone-radar` and `phone-air-map` dark | The phone app. Up to 640 px wide the page shows these, in a phone drawn with CSS |

- The number in a file name is its width: 900 and 1600, 2400 for the two pictures the page
  shows large, 780 for the phone app, 960 for Professional mode on phones.
- **Real weather, and the page says which.** The quiet pictures are December 22, 2026, in the
  town they name. The storm is a replay of the Tornado Warning for Culbertson, Nebraska, on
  May 17, 2019 (nobody was hurt): the app ran with its clock at 5:40 PM that day and got its
  radar, warnings, storm reports and observations from the archives of NOAA, the National
  Weather Service and the Iowa Environmental Mesonet. Professional mode looked the same storm
  up in its own radar archive. The replay's forecast numbers are what was measured later that
  day, so call them that, not a forecast. Every picture has a caption with the place, the date
  and the map credit, and a storm picture also says "Replay" above it, because its red warning
  comes into view first. A new picture needs the same.
- `trailer-new-design-small.mp4` is the same film at 1280x720 for screens up to 640 px wide.
- `og-3.png` (1200x630) is the link preview card. People see it without any context, so it
  shows a quiet day: nothing on it may look like a live warning. `index.html` names it twice
  and `news.html` once.
- **New files need new names.** Browsers keep `assets/` for a week and other sites keep the
  card for longer. Change every reference, delete the replaced file, but keep `og.png`: links
  that were shared before still point to it, and so does the web app (`src/app/layout.tsx`).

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

## After changing a file

Run `npm run website:versions`. It puts a version made from each file's contents into the pages
(`styles.css?v=1a2b3c4d`), so visitors get the new file at once instead of the one their browser kept.
A test fails when it was forgotten.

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
