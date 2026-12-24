# Storm Central website

The landing page at <https://www.stormcentralwx.com>: what the app does, a tour of
each mode, the trailer, and download links. Plain HTML, CSS and JavaScript with
no build step. It's separate from the web app, which stays a Next.js project.

| File | What it is |
|---|---|
| `index.html` | The page |
| `discoveries.html` | What our tests found about weather, see below |
| `styles.css` | The page's own colors, layout and motion (black, one blue accent; the app's navy and yellow show in its pictures) |
| `main.js` | Smooth scrolling, the hero radar, scroll effects, the trailer, and download links from the latest GitHub release |
| `menu.js` | Closes the menu on narrow screens; every page loads it |
| `vendor/` | [Lenis](https://github.com/darkroomengineering/lenis) 1.3.26 (smooth scrolling) and [qrcode-generator](https://github.com/kazuhikoarase/qrcode-generator) 2.0.4, both MIT |
| `assets/` | Icon, pictures of the app (`shots/`, see below), the trailer (narrated; it autoplays muted while on screen, and a button turns the sound on) with its captions, the link preview card (`og-4.jpg`). They're cached for a week, so a new version of a file needs a new name |
| `vercel.json` | Headers, caching and short links: `/app`, `/windows`, `/github`, `/privacy` |
| `_headers`, `_redirects`, `functions/api/news.js` | The same on Cloudflare Pages, including `/api/news` from the web app |

The download buttons fill themselves in from the latest GitHub release (version,
file sizes, direct links, and a QR code for the APK), so a new release needs no
change here. Without JavaScript they link to the Releases page.

## The Stormy times

The table in the Stormy section compares the app's own radar steps before and after they were
written in [Stormy](../docs/STORMY.md): the last version in TypeScript only (a299d43) and the one
with Stormy (6ab042b), each in a worker in Chromium, on nine Level II scans from Goodland, Kansas
(May 17, 2019, 21:37 to 22:32 UTC). Downloads aren't counted. Both versions gave the same answers.
The bars share one scale.

## Discoveries

`discoveries.html` lists what our own tests found about weather. It is written by hand and works without JavaScript. For a new finding:

- Only what was measured, with the number, over how many days or cases, and in which month. Limits go under "What it doesn't tell you".
- One of the four marks: "Held up on new days" (checked on days nobody had used while building), "Measured once", "Didn't work", "Testing now".
  When a second check changes the answer, change the mark and the text.
- If others found it before, say so with a link. Most of it rests on NOAA's free data.
- Nothing that could be read as a reason to ignore an official warning or to wait for something else.
- Bars start at zero and share one scale inside a figure. The number stands beside every bar.
- A drawing is an inline SVG with `aria-hidden`; its words stand under it as normal text. The drawing itself says what is measured and what is an example.
- With a range, say which kind (95% or 90%).

The home page shows three of them (the section `discoveries` in `index.html`). Their numbers are the same: change both.

## The pictures

All of them are the real app, photographed in Chromium at three times the window size and
scaled down to WebP (quality 62 to 74, sharp chroma). The windows are small on purpose, so
text stays readable at the size the page shows them, and each one ends between two parts of
the screen instead of cutting through one.

| File | Window | Theme | What it shows |
|---|---|---|---|
| `storm-culbertson` | 1440x810 | light | Radar in the storm, the big picture under the headline |
| `storm-culbertson-dark` | 1176x662 | dark | The same storm, in the tour |
| `daily-anaheim` | 1240x698 | light | Daily, Anaheim, California |
| `uav-knoxville` | 1136x639 | light | UAV pilot, Knoxville, Tennessee |
| `air-sioux-falls` | 1176x662 | dark | Air quality, Sioux Falls, South Dakota |
| `pro-culbertson`, `pro-culbertson-small` | 1264x711, 780x780 | dark | Professional mode: reflectivity, velocity, correlation coefficient, storm-relative velocity |
| `phone-storm-culbertson`, `phone-daily-anaheim`, `phone-radar-culbertson`, `phone-uav-knoxville`, `phone-air-sioux-falls` | 390x844 (`phone-storm-culbertson` 412x892) | light, `phone-radar-culbertson` and `phone-air-sioux-falls` dark | The phone app. Up to 640 px wide the page shows these, in a phone drawn with CSS |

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
- `trailer-new-logo-small.mp4` is the same film at 1280x720 for screens up to 640 px wide.
- `og-4.jpg` (1280x640) is the link preview card: the icon's storm, the name and one line.
  People see it without any context, so nothing on it may look like a live warning.
  `index.html` names it twice, and `news.html` and the web app (`src/app/layout.tsx`) once.
- **New files need new names.** Browsers keep `assets/` for a week and other sites keep the
  card for longer. Change every reference and delete the replaced file, but keep `og.png`, the
  same card: links to the web app that were shared before still point to it.

## Try it locally

```sh
cd website && python3 -m http.server 4173
```

Then open <http://localhost:4173>.

## After changing a file

Run `npm run website:versions`. It puts a version made from each file's contents into the pages
(`styles.css?v=1a2b3c4d`), so visitors get the new file at once instead of the one their browser kept.
A test fails when it was forgotten.
