# Storm Central website

The landing page at <https://www.stormcentralwx.com>: what the app does, a tour of
each mode, the trailer, and download links. Plain HTML, CSS and JavaScript with
no build step. It's separate from the web app, which stays a Next.js project.

| File | What it is |
|---|---|
| `index.html` | The page |
| `discoveries.html` | What our tests found about weather |
| `roadmap.html` | What's being built and tried out. Take a plan off once it's in, and change the date at the top |
| `one-photo.html`, `turn.js` | Three tornadoes to turn by hand, each made from one photo or one moment of a video. The 72 pictures of each are one file (`assets/one-photo/*.bin`), loaded only after a tap |
| `lifeboat.html` | The page for when the app's server is down: official warnings for a place, asked for by the browser itself. Made from `src/lifeboat` with the app's own code (`npm run lifeboat`), with headers of its own in `_headers` |
| `styles.css` | The page's own colors, layout and motion (black, one blue accent; the app's navy and yellow show in its pictures) |
| `main.js` | Smooth scrolling, the hero radar, scroll effects, the trailer, and the download links |
| `/code/` | The code pages: every file with colors, the changes, the versions, how it works, Stormy. Not in this folder: `scripts/code-site` makes them from git while Cloudflare builds the site (`cloudflare.sh` there). When that fails, the website goes out without them |
| `code-try.js` | The Stormy compiler for "Try it", made from `src/lib/stormy` (`npm run code:try`) |
| `functions/api/latest.js` | The newest version and its files, for the download buttons |
| `menu.js` | Closes the menu on narrow screens; every page loads it |
| `vendor/` | [Lenis](https://github.com/darkroomengineering/lenis) 1.3.26 (smooth scrolling) and [qrcode-generator](https://github.com/kazuhikoarase/qrcode-generator) 2.0.4, both MIT |
| `assets/` | Icon, pictures of the app (`shots/`), the trailer (narrated; it autoplays muted while on screen, and a button turns the sound on) with its captions, the link preview card (`og-4.jpg`). |
| `vercel.json` | Headers, caching and short links: `/app`, `/windows`, `/github`, `/privacy` |
| `_headers`, `_redirects`, `functions/api/news.js` | The same on Cloudflare Pages, including `/api/news` from the web app |

The download buttons fill themselves in from `/api/latest`. Without JavaScript, or when that doesn't answer, they lead to
`/code/versions/`, which has the files too.

## The Stormy times

The table in the Stormy section compares the app's own radar steps before and after they were
written in [Stormy](../docs/STORMY.md): the last version in TypeScript only (a299d43) and the one
with Stormy (6ab042b), each in a worker in Chromium, on nine Level II scans from Goodland, Kansas
(May 17, 2019, 21:37 to 22:32 UTC). Downloads aren't counted. Both versions gave the same answers.
The bars share one scale.

## Discoveries

`discoveries.html` lists what our own tests found about weather, each with its number, over how many days or cases, the
month, and what it doesn't tell. The marks: "Held up on new days" (checked on days nobody had used while building),
"Measured once", "Didn't work", "Testing now". Most of it rests on NOAA's free data.

## The pictures

All of them are the real app, photographed in Chromium, with real weather, and the page says which. The quiet ones are
December 22, 2026, in the town they name. The storm is a replay of the Tornado Warning for Culbertson, Nebraska, on
May 17, 2019 (nobody was hurt), from the archives of NOAA, the National Weather Service and the Iowa Environmental
Mesonet; those pictures say "Replay".

## Try it locally

```sh
cd website && python3 -m http.server 4173
```

Then open <http://localhost:4173>. For the code pages, run `npm run code:pages` first (it needs the whole history: `git fetch
--unshallow`). They have words of ours in `scripts/code-site/words.mjs`.

## After changing a file

`npm run website:versions` puts a version made from each file's contents into the pages, so visitors get the new file
at once. A test fails when it was forgotten.
