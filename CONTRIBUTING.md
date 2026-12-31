# Contributing to Storm Central

Thanks for helping with Storm Central, a free weather app with live radar, warnings and forecasts for the web, Windows, Mac, Linux and Android. Its code is under the [MIT license](LICENSE).

## Set it up

You need Node.js 22.12 or newer. No API keys are needed.

```bash
npm install
npm run dev   # http://localhost:3000
```

## What to read

- [README.md](README.md): commands, repository layout, themes and plugins
- [ARCHITECTURE.md](ARCHITECTURE.md): how each part works and why. Update it when a change makes it untrue.
- [docs/DESIGN.md](docs/DESIGN.md): how the screens should look
- [docs/STORMY.md](docs/STORMY.md): Stormy, the project's own small language for heavy radar math. After changing a `.stormy` file, run `npm run stormy` and commit the file it makes too.

Themes and plugins don't need a change to the app: see [examples/addons](examples/addons/README.md).

## Pull requests

- Branch from `main`, with one topic per pull request. Say what changed and why, with screenshots when something looks different.
- Run `npm run check` first (types, lint and tests; the same runs on every pull request), and `npm run build` after changing pages.
- A bug fix comes with a test that failed before.
- Text that people read is in English and Spanish (`src/lib/i18n`). If you can't write Spanish, say so in the pull request.
- Weather data comes from free, public sources: no paid services, no keys in the code, no tracking.
- Anything about warnings has to be right. Say where a fact comes from, never sound like an official warning, and add a test.

## Bugs and ideas

Write a [report](https://www.stormcentralwx.com/code/reports/new/) with the place, the time, your device and a screenshot. It needs no account. Report security problems privately instead: see [SECURITY.md](SECURITY.md).
