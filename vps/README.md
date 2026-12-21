# Running Storm Central on your own server

`setup.sh` turns fresh Ubuntu 24.04 servers (OVHcloud VPS, for example) into
any of these parts; each server gets the parts you answer for:

| Part | What it does | Where |
|---|---|---|
| **Pro data server** | MESH, rotation tracks, VIL and GOES RGBs for Professional mode | `pro-server/`, Docker, capped at 1 CPU / 2 GB |
| **24/7 live stream** | Storm Central itself on YouTube Live (and any other RTMP platform), run by a director: tornado warnings first, then the rest by severity; a takeover, alert sound and read-out for each new or upgraded warning; live commentary with the storm's position, motion and arrival times for the towns in its path; storm reports, nearby live cameras, the HRRR model before storms; a title that follows what's happening; clips of warnings posted as Shorts | `stream/` (`run.sh`, `director.ts`), systemd `stormcentral-stream` |
| **Vertical live stream** (optional) | the same stream in 9:16 on a second stream key, so it can show in YouTube's Shorts feed ([below](#vertical-live-stream-shorts-feed)) | systemd `stormcentral-stream-vertical` |
| **AI** (optional) | words the commentary, briefings and titles: the Anthropic API's Haiku (Anthropic key; about $1–3 a month at the stream's volume, set ANTHROPIC_MODEL in stream.env for another), Gemini (Google AI Studio key, free tier), then a local model (gemma3:4b with 8 GB, gemma3:1b with less). Every line is checked against the facts first: a number, place, hazard or piece of advice that isn't in them, and it's thrown out for the next AI or the plain facts | `stream/llm.ts`; Ollama at the lowest CPU priority |
| **Web app** | the app itself, behind Cloudflare, building and switching to each new `main` by itself (rolling back if it doesn't come up) | Caddy + systemd `stormcentral-app`, `app-deploy.sh` every 5 minutes |
| **Failover watcher** | on a *different* server: checks the app server every minute and points the app's address at Vercel after 3 failures, back after 5 good checks | `failover.sh`, systemd timer |

A good split for three small servers: **web app** on one, **Pro data server** on another, **live stream +
failover watcher** on the third, ideally in a different data centre from the app so the watcher still works if
that data centre doesn't.

**The web app on the Pro data server's machine** works too: answer both questions on the same server. The web app's
Caddy then answers on ports 80 and 443 for both addresses and passes the Pro data server's through to its own Caddy,
which moves to a local port (8081). Ports 80/443 stay open to everyone (the Pro address isn't behind Cloudflare),
so the app's address turns away anything that isn't Cloudflare, the watcher or the server itself. Both build and run
on one machine, so give it at least 4 CPUs and 8 GB of memory (the app rebuilds at low priority after each update).

## Your server first, Vercel as the backup

Vercel keeps deploying `main` exactly as now and both use the same Turso database, so it's always a ready,
up-to-date copy. Normally your server answers; if it stops, the watcher moves the address to Vercel within about
three minutes, and back once your server has been healthy for five.

One-time setup:

1. **Cloudflare** (free): add your domain and switch its nameservers to Cloudflare's (your registrar's DNS settings).
   Keep the Pro data server's record (`pro.…`) grey-clouded ("DNS only"); the watcher manages the app's record.
2. **A Cloudflare API token**: My Profile → API Tokens → Create Token → Custom, for your zone, with
   *Zone → DNS → Edit*, *Zone → Cache Rules → Edit* and *Zone → Zone Settings → Edit*.
3. **Vercel**: Project → Settings → Domains → add the app's address (e.g. `app.stormcentralwx.com`). Vercel asks for a
   `TXT` record to verify it: add that in Cloudflare. That's what lets Vercel answer on your address during a failover.
   Also add the environment variable `PUBLIC_SITE_URL` = `https://app.stormcentralwx.com` (Production), so password-reset
   emails always link to your address (the installer sets the same on your server).
4. **The app server**: run the installer, answer the *web app* question with the address and the watcher's IP (the
   stream server; leave it empty if you have no watcher), and paste the app's
   environment variables from Vercel (Settings → Environment Variables) when asked — at least `DATABASE_URL` and
   `DATABASE_AUTH_TOKEN`.
5. **The watcher's server**: run the installer, answer the *failover watcher* questions: the app's address, the app
   server's IP, the token, and optionally an [ntfy](https://ntfy.sh) topic to get a push on your phone at every switch.
   It points the address at your server, sets Cloudflare's SSL to *Full* and adds a rule so Cloudflare caches the
   app's feeds (as their own `Cache-Control` headers allow).
   **No second server for a watcher?** Skip this step and do in Cloudflare what it would: DNS → the app's record
   (`app`) as an `A` record to the app server's IP, proxied (orange cloud); SSL/TLS → *Full*; and Caching → Cache
   Rules → Create rule: *Custom filter expression* `(http.host eq "app.stormcentralwx.com" and
   starts_with(http.request.uri.path, "/api/"))`, *Eligible for cache*, Edge TTL → *Use cache-control header if
   present, bypass cache if not*, Browser TTL → *Respect origin TTL*. Without the rule Cloudflare passes every feed
   request on to the server (it doesn't cache JSON by itself). Nothing then moves the address to Vercel if the
   server goes down.
6. **The apps**: GitHub → Settings → Secrets and variables → Actions → Variables: `STORMCENTRAL_URL` =
   `https://app.stormcentralwx.com`, so the next Windows and Android releases use the new address.

## Install

1. Point a subdomain at the server for the Pro data server, such as an A record `pro.stormcentralwx.com` → the server's IP.
2. Get the stream key: YouTube Studio → **Go live** → **Stream** → copy the stream key. Turn on **Auto-start** there, so the broadcast starts by itself when the server connects.
3. On the server:

   ```bash
   curl -fsSL https://raw.githubusercontent.com/KingCreeper531/StormCentral/main/vps/setup.sh | sudo bash
   ```

   It asks which parts this server runs, then only the questions those need: the Pro server's domain; the stream key,
   YouTube API credentials (titles and clips), AI keys and extra RTMP addresses; the web app's domain and the watcher's
   IP; the failover's Cloudflare token. Leave one empty to skip that part.
4. Add the Pro data server to the app (the script prints these again):
   - Vercel → Settings → Environment Variables: `NEXT_PUBLIC_PRO_SERVER` = `https://pro.stormcentralwx.com` (Production), then Redeploy.
   - GitHub → Settings → Secrets and variables → Actions → Variables: `PRO_SERVER_URL`, same value (desktop and Android builds).

Run the same command again to update; it keeps your answers (`/etc/stormcentral/setup.env`).

## Day to day

The web app:

```bash
journalctl -u stormcentral-app -f                # the app
journalctl -u stormcentral-app-deploy -f         # updates from main
sudo stormcentral-app-deploy --force             # rebuild now (even a commit that failed before)
journalctl -t stormcentral-failover -f           # on the watcher's server
```

Before changing anything a live server runs: **Actions → Server test → Run workflow** runs the stream for 4 minutes
with a demo tornado emergency (frames, sound and the clip in the run's artifact) and installs the web app on fresh
machines. It also runs on every pull request that touches `stream/` or `vps/`.

The stream and the Pro data server:

```bash
journalctl -u stormcentral-stream -f            # what the stream is doing
sudo systemctl restart stormcentral-stream      # restart it (it also restarts itself nightly at 09:30 UTC)
cd /opt/stormcentral/StormCentral/pro-server && sudo docker compose logs -f processor
```

The stream's keys and settings live in `/etc/stormcentral/stream.env` (readable by root and the service only).
Running the installer again rewrites only its answers; anything you add or change there by hand stays.
Restart the service after a change.

| Setting | Default | |
|---|---|---|
| `STREAM_APP_URL` | `https://app.stormcentralwx.com` | the Storm Central the stream shows (the self-hosted address, which fails over to Vercel) |
| `STREAM_FPS`, `STREAM_VIDEO_KBPS` | 30, 3500 | YouTube's range for 720p |
| `STREAM_MAP_SCALE` | 0.75 with 2 CPUs or fewer, else 1 | the radar map's resolution (0.5–1): lower draws a smaller map scaled up to the screen, smoother on a small server and a little softer; the graphics over it stay sharp |
| `STREAM_LIGHT` | on with 2 CPUs or fewer | `on`: nothing in constant motion: the ticker shows one warning at a time, flipping every 5 seconds, the LIVE dot stays still and the radar loop steps without fading. A small server then only redraws when something changes, with no scrolling to stutter. `off` for the scrolling ticker |
| `STREAM_CAMERAS` | off | `on`: a public traffic, river or fire camera near a warned storm, beside the radar |
| `STREAM_X264_PRESET` | `superfast` with 2 CPUs or fewer, else `veryfast` | the encoder's speed: each step faster takes less CPU and looks a little softer at the same bitrate (`ultrafast` is the lightest) |
| `STREAM_COMMENTARY_MINUTES`, `STREAM_BRIEFING_MINUTES` | 4, 20 | how often it talks during warnings, and on quiet days |
| `STREAM_TITLE_DAILY_MAX`, `STREAM_CLIPS_DAILY_MAX`, `STREAM_CLIPS_PRIVACY` | 20, 1, `public` | titles and clips a day: they share YouTube's 10,000 daily units with the Shorts (a title ~51, any upload 1,600). For more, ask YouTube for a quota increase (free, in the Google Cloud console) |
| `ANTHROPIC_MODEL` | `claude-haiku-5-5` | the Anthropic model |
| `GEMINI_MODEL` | `gemini-flash-latest` | `gemini-flash-lite-latest` if your free daily limit is small (aistudio.google.com/rate-limit) |
| `OPENAI_API_KEY`, `OPENAI_MODEL`, `OPENAI_BASE_URL` | | any OpenAI-compatible API (OpenAI, Groq, OpenRouter…), tried after Gemini |
| `OLLAMA_MODEL` | set by the installer | the local model, tried last; empty leaves it out |
| `STREAM_VOICE` | `en-US-AndrewNeural` | the voice |
| `STREAM_VOICE_FALLBACK` | `en-US-BrianNeural` | tried once when the voice gets no audio back (the speech service drops busy voices in bursts) |
| `STREAM_EXTRA_OUTPUTS` | | more `rtmp://` addresses, space-separated (Twitch, Kick…) |
| `STREAM_CHAT`, `STREAM_CHAT_REPLIES_DAILY_MAX` | on, 60 | chat commands (`off` turns them off), and how many chat replies a day (20 quota units each) |

## Vertical live stream (Shorts feed)

YouTube shows vertical (9:16) live streams in the Shorts feed on phones. The vertical stream is a second copy of
the live stream on the same server, on its own stream key: the same scenes, warnings, read-outs and commentary,
at 720x1280 with a layout made for phones. Its graphics keep clear of what YouTube draws over a Short (the top bar,
the title and channel at the bottom, the like and share buttons down the right), the storm sits above the lower
third, and Professional mode shows reflectivity over velocity.

1. **A second stream key**: YouTube Studio → **Go live** → **Stream** → open the stream key list → **Create new
   stream key** (a name like "Vertical"). Copy it, and turn on **Auto-start** for the stream that uses it.
2. **On the server**: run the installer again and paste it at the *vertical live stream* question (Enter keeps
   your other answers). Typing `none` there later turns the vertical stream off and removes it.

What it doesn't do, by default: change its title, post clips or answer chat commands. The main stream does those.
YouTube's 10,000 API units a day are already shared with the Shorts uploads, and the vertical stream would spend them
twice. Set a title for it once in YouTube Studio. To let it retitle itself anyway, raise `STREAM_TITLE_DAILY_MAX`
in its settings; each stream only ever changes the broadcast fed by its own key.

It roughly doubles the stream's CPU (a second Chromium drawing the radar, and a second video encode). The main
stream keeps the higher priority. Watch the load (`htop`) on the first stormy day; on a small server, lower
`STREAM_FPS` in the vertical stream's settings.

```bash
journalctl -u stormcentral-stream-vertical -f        # what it's doing
sudo systemctl restart stormcentral-stream-vertical  # restart it (it restarts nightly with the main stream too)
ssh -L 8788:127.0.0.1:8788 root@<stream server>      # its control API, the same as the main stream's but on port 8788
```

Its settings are `/etc/stormcentral/stream-vertical.env`, read on top of `stream.env`: everything not set there
(the AI keys, the voice, the app's address) is the main stream's. The installer rewrites the key and what keeps the
two copies apart, and leaves the rest as you change it.

| Setting | Default | |
|---|---|---|
| `STREAM_WIDTH`, `STREAM_HEIGHT` | 720, 1280 | the vertical frame (set by the installer) |
| `STREAM_VIDEO_KBPS` | 3000 | YouTube's range for 720p |
| `STREAM_TITLE_DAILY_MAX`, `STREAM_CLIPS_DAILY_MAX`, `STREAM_CHAT` | 0, 0, `off` | left to the main stream |
| `STREAM_DISPLAY`, `STREAM_CONTROL_PORT`, `STREAM_STATE`, `STREAM_PROFILE`, `STREAM_SEGMENTS` | 98, 8788, … | its own screen, control port, saved state, Chromium profile and recording (set by the installer) |

## Taking control of the stream

The director listens on the server itself (port 8787, not open to the internet). From your computer:

```bash
ssh -L 8787:127.0.0.1:8787 root@<stream server>      # keep this open, then in another window:
curl localhost:8787/state                                                    # what's on air, the warnings, the title
curl -X POST localhost:8787/show -d '{"lat":35.33,"lon":-97.49,"name":"Moore, OK","mode":"professional","seconds":120}'
curl -X POST localhost:8787/pin -d '{"key":"KOUN.TO.W.45.2026"}'            # keep coming back to one warning (DELETE to stop)
curl -X POST localhost:8787/say -d '{"text":"We are watching the storm near Moore closely."}'
curl -X POST localhost:8787/title -d '{"text":"Tracking the Moore tornado live"}'   # DELETE /title goes back to automatic
```

## Chat commands

With the YouTube API credentials set (the installer's optional YouTube questions), viewers can type in the live chat:

| Command | What happens |
|---|---|
| `!forecast Moore, OK` (or `!weather`, `!wx`) | Now, today and tomorrow for that place: a card on screen and a reply in chat |
| `!alerts Moore, OK` (or `!warnings`) | The watches, warnings and advisories in effect there |
| `!radar Moore, OK` | That place on the stream for 45 seconds: right away when there are no warnings, next otherwise. Viewers get one every 5 minutes between them and none while a major tornado is on; the channel's moderators any time |
| `!help` | The list |

Each viewer can use one command a minute (moderators any time). Places are US towns from the town list, or anywhere
Open-Meteo's geocoder knows (smaller towns, ZIP codes, abroad). What a viewer types is never shown or read on the
stream: only a place that was found is named.

**Moderation** (slurs, abuse, spam) is done by YouTube itself, before anyone sees the message. Set it once in
YouTube Studio:

1. **Settings → Community → Automated filters → Blocked words**: add the words and slurs you never want in chat
   (variants too). Messages with them are held and never appear. Also tick **Block links**.
2. **Settings → Community → Defaults**, under live chat: set **Hold potentially inappropriate messages for review**
   to **Strict**.
3. **Settings → Community → Moderators**: add people you trust. They can remove messages and time out or hide
   users from the chat, and the stream treats them as moderators for `!radar`.
4. During a stream, any message's **⋮** menu has **Remove**, **Put user in timeout** and **Hide user on this channel**.

## What the stream says

Warnings are read in fixed sentences from the NWS's own text, never by the AI: the product, the counties, when it ends,
and the warning's situation sentence. Every tornado warning, extreme wind warning and emergency is read, plus destructive
or considerable severe thunderstorm and flash flood warnings; the rest scroll on the ticker (on a busy day there are dozens).
Warnings already in effect when the stream first starts aren't read; after a restart, ones issued in the last 10 minutes are.
The ticker always says it's not an official warning source. Commentary is the storm's facts (position, motion, the towns in
its path and when it would reach them, nearby storm reports), worked out in code and only worded by the AI. Scanner and
radio feeds aren't used: their terms don't allow rebroadcasting. Town data: [GeoNames](https://www.geonames.org) (CC BY 4.0).
