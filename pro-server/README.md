# Storm Central pro data server

A small self-hosted processor that turns free NOAA data on AWS into map overlays
that a browser can't practically make itself. The Storm Central app shows them in
**Professional mode**. Every ~2 minutes it:

1. polls the public NOAA buckets (anonymous HTTPS, no AWS account needed),
2. processes only source files it hasn't seen yet,
3. writes one Web Mercator PNG per product and time, plus `index.json`.

[Caddy](https://caddyserver.com) serves the output directory over HTTPS with the
CORS and cache headers the app needs.

| id | Product | Source | Kind | Notes |
|---|---|---|---|---|
| `goes-dcp` | Day Cloud Phase Distinction | GOES-19 ABI L2 CMIP CONUS, bands C02, C05, C13 | rgb | Daytime only. satpy `day_cloud_type_distinction` (the CIRA DCP recipe: R = C13 7.5 → −53.5 °C, G = C02 0–78 %, B = C05 1–59 %). |
| `goes-nightmicro` | Nighttime Microphysics | C07, C13, C15 | rgb | Night only. satpy `night_microphysics` with its ABI/CIRA stretch (R = C15−C13 −6.7…2.6 K, G = C13−C07 −3.1…5.2 K, B = C13 243.55…292.65 K). |
| `goes-sandwich` | IR Sandwich | C02, C13 | rgb | Daytime only. satpy `SandwichCompositor`: sun-zenith-corrected C02 visible × C13 coloured with satpy's `colorized_ir_clouds` (spectral palette −80 → −20 °C, greys above). |
| `mrms-mesh` | MESH, Maximum Expected Size of Hail | MRMS `CONUS/MESH_00.50` | value | mm in the GRIB, shown in **inches**. |
| `mrms-mesh60` | MESH 60-min maximum | MRMS `CONUS/MESH_Max_60min_00.50` | value | inches. Optional extra product. |
| `mrms-rotation` | Rotation Track, 60 min, 0–2 km AGL | MRMS `CONUS/RotationTrack60min_00.50` | value | GRIB unit is 0.001 s⁻¹. Shown in **s⁻¹** (0.004 … 0.025). `RotationTrackML*` is the 3–6 km mid-level track and is not used. |
| `mrms-vil` | Vertically Integrated Liquid | MRMS `CONUS/VIL_00.50` | value | kg/m². |

It also keeps **`lightning.json`**: every flash the GOES Geostationary Lightning
Mapper saw in the last 15 minutes, from GOES-East and -West (`GLM-L2-LCFA`, a new
file every 20 seconds), polled every 30 seconds on its own thread. The app
itself doesn't need it: its own server reads the same GLM files
(`src/lib/server/glm.ts`), so the radar map has bolts without a Pro data server.

The labels in `index.json` say whether a product is a day or night product. All
three GOES RGBs are made around the clock. A day product at night (or the night
product by day) is technically valid but not meteorologically useful. The app can
pick based on time of day.

## Output contract

```
GET /index.json                      Cache-Control: no-cache
GET /<product-id>/<YYYYMMDDTHHMMSSZ>.png   Cache-Control: public, max-age=86400, immutable
```

Every response carries `Access-Control-Allow-Origin: *`, including 404s.

```json
{
  "generated": "2026-10-19T16:49:36Z",
  "products": {
    "goes-dcp": {
      "label": "Day Cloud Phase Distinction (GOES-19, daytime)",
      "kind": "rgb",
      "bounds": [-140.0, 14.5, -53.0, 56.5],
      "frames": [{ "time": "2026-10-19T16:41:17Z", "url": "goes-dcp/20261019T164117Z.png" }]
    },
    "mrms-mesh": {
      "label": "MESH – Maximum Expected Size of Hail",
      "kind": "value",
      "bounds": [-130.0, 20.0, -60.0, 55.0],
      "frames": [{ "time": "2026-10-19T16:46:40Z", "url": "mrms-mesh/20261019T164640Z.png" }],
      "legend": { "unit": "in", "decimals": 2, "stops": [{ "value": 0.1, "color": "#8fd3ff" }, "…"] }
    }
  }
}
```

* `bounds` = `[west, south, east, north]` in degrees. Each PNG covers exactly those
  bounds. Pixel x is linear in longitude and pixel y is linear in Web Mercator Y
  (EPSG:3857). Place it as a MapLibre `image` source with the four corners
  `[[w,n],[e,n],[e,s],[w,s]]`.
* `frames` are sorted oldest → newest. The newest `KEEP_FRAMES` (12) per product
  are kept. Older PNGs are deleted 5 minutes after they leave the index, so a
  client holding a slightly older index can still load every frame it lists.
* `time` is the GOES scan start time or the MRMS valid time (UTC).
* Products that have no frames yet appear with `"frames": []`.
* `legend` appears only on `value` products. Stops ascend. Every opaque pixel is
  exactly a stop colour or the per-channel linear interpolation between two
  consecutive stops, rounded to the nearest integer. Alpha is 255 for data and 0
  for "nothing" (missing, no coverage, zero, or below the first stop). Values above
  the last stop use the last colour, so read that colour back as "≥ last stop".
  To read a value back, project the pixel RGB onto each stop segment, take the
  nearest one and interpolate. `Legend.invert()` in `pro_server/colormap.py` is the
  reference implementation. The round-trip error is under one displayed unit
  (`decimals`), and `tests/test_colormap.py` checks this.
* Image sizes: GOES 3000 × 1867 px, MRMS 3500 × 2286 px. Both stay below 4096 px,
  the WebGL texture limit on many phones.

```
GET /lightning.json                  Cache-Control: no-cache
```

```json
{ "generated": "2026-10-20T18:48:53Z", "minutes": 15, "source": "GOES GLM (NOAA)",
  "flashes": [[-97.512, 35.334, 412, 26], "…"] }
```

* Each flash is `[lon, lat, seconds before "generated", energy in fJ]`, oldest first,
  good-quality flashes only (`flash_quality_flag` 0).
* GOES-West's flashes are used west of `LIGHTNING_SPLIT_LON` (−106°) and
  GOES-East's east of it, so a flash both satellites see counts once. Only
  flashes inside `LIGHTNING_BOUNDS` (−170, 5, −50, 72) are kept.
* A busy afternoon is a few thousand flashes, about 100 KB (20–30 KB compressed).

### How the images are made

**GOES.** For each 5-minute CONUS scan, the server downloads the needed
`ABI-L2-CMIPC` band files from `noaa-goes19`, about 93 MB per scan, almost all of
it C02. satpy (`abi_l2_nc` reader) does the rest:

* It block-averages every band to the common 2 km grid (`resampler="native"`), so
  the 6000 × 10000 C02 array never goes through the composite or resample steps.
* It builds the composite with satpy's own recipe and modifiers.
* pyresample's gradient search (bilinear) reprojects it to the EPSG:3857 grid.
* satpy's enhancement (stretch) is applied. Pixels with no data, such as outside
  the CONUS sector or at the limb, are transparent.

At 3000 px the output pixel is about 2.1 km at 50° N and 2.8 km at 30° N. That
matches the 2 km IR bands, which are actually 3–4 km over the western US because of
the view angle. If you raise `GOES_WIDTH` so that pixels are smaller than 1.5 km at
40° N (about 4300 px or more), the server aggregates to 1 km instead.

**MRMS.** The server decodes the gzipped GRIB2 with pygrib, which bundles ecCodes.
The 0.01° grids (0.005° for the rotation track) are **max-pooled** onto the
Mercator grid, so small hail cores and rotation maxima don't disappear. Values ≤ 0
(MRMS uses −1 / −3 / −99 / −999 sentinels for missing or no coverage) are
transparent. The server then converts units and applies the fixed colour table in
`pro_server/products.py`.

## Resource needs

Measured on x86-64 with 4 vCPUs, default settings, all 7 products. It also runs on
arm64:

| | per GOES scan (every 5 min) | per MRMS file (≈ every 2 min, ×4 products) |
|---|---|---|
| Download (inbound) | ~93 MB → **~1.1 GB/h** | 30–200 KB → ~15 MB/h |
| CPU time | 10–20 s wall with 2–4 threads | MESH/VIL 1.5–3 s, rotation 6–8 s |
| Peak RAM | ~0.6–0.7 GB (`DASK_WORKERS=2`) | **~1.0 GB** for the 0.005° rotation grid (ecCodes decodes 98 M doubles); ~0.3 GB for the others |
| Output PNG | DCP ~6.5 MB, Night Micro ~5 MB, Sandwich ~4 MB | 30–40 KB on a quiet day, a few hundred KB with widespread storms |

* **RAM:** plan for 1.5 GB or more for the processor container, plus about 50 MB
  for Caddy. The processor idles at about 150 MB.
* **Long runs:** after every frame the processor collects garbage and hands the
  freed heap back to the OS (`malloc_trim`; glibc otherwise keeps it, and the
  resident size ratchets up frame by frame without anything leaking). MRMS grids are
  decoded straight to float32. If resident memory still passes
  `MEMORY_LIMIT_MB` (default: 85 % of the container's limit, if it has one), the
  processor exits after the cycle and Docker restarts it a second later. The
  index, frames and lightning file are on disk, so nothing is lost. The
  lightning window, the frame history (`KEEP_FRAMES`) and the record of files
  already processed are all pruned as they go, so none of them grows with
  uptime.
* **Lightning:** about 6 GLM files a minute at ~300 KB, so ~110 MB/h inbound. It
  takes well under a second of CPU per poll and a few MB of RAM.
* **CPU:** about 10 min of CPU per hour in total. Two cores are plenty.
* **Disk:** the Docker image is about 0.7 GB. Output with 12 frames is about
  200 MB, almost all GOES. Temporary GOES downloads (~100 MB) are deleted after
  each scan.
* **Outbound bandwidth** depends on viewers. One client loading a full 12-frame loop
  of all three GOES products pulls about 190 MB. MRMS loops are about 0.5–5 MB. PNGs
  are `immutable`, so browsers fetch each frame only once.

With 1 GB of RAM, run only the MRMS products
(`PRODUCTS=mrms-mesh,mrms-mesh60,mrms-vil`) and add swap: the GOES products need more
memory and CPU than that.

## Run it locally

```bash
cd pro-server
python3.12 -m venv .venv
.venv/bin/pip install -r requirements-dev.txt
.venv/bin/python -m pro_server --once                  # latest frame of every product → ./output, then exit (~30–40 s)
.venv/bin/python -m pytest -q tests                     # mapping, legend round trip, pooling, index contract
.venv/bin/python -m pro_server --serve 8080             # update loop + built-in server on http://127.0.0.1:8080/index.json
```

`--products goes-dcp,mrms-mesh` limits a run to some products. `--serve PORT`
starts a small built-in server with the same headers as the Caddyfile. It is fine
for the **desktop app**, which can use `http://127.0.0.1:PORT`. Use Caddy for
anything public.

Settings (environment variables):

| Variable | Default | Meaning |
|---|---|---|
| `OUTPUT_DIR` / `WORK_DIR` | `./output` / `./work` | served directory / temp downloads |
| `PRODUCTS` | `all` | comma-separated product ids |
| `POLL_SECONDS` | 120 | poll interval |
| `KEEP_FRAMES` | 12 | frames kept per product |
| `BACKFILL_FRAMES` | 3 | frames to fetch on a cold start (empty output) |
| `GOES_WIDTH` | 3000 | GOES PNG width (height follows) |
| `GOES_BOUNDS` | `-140,14.5,-53,56.5` | GOES image bounds |
| `GOES_BUCKET` | `noaa-goes19` | GOES-East bucket |
| `MRMS_WIDTH` | 3500 | MRMS PNG width (0.02° per px) |
| `MRMS_MIN_SPACING_MINUTES` | 0 | e.g. 4 = skip MRMS files closer than 4 min to the previous one, so a 12-frame loop spans ~48 min |
| `DASK_WORKERS` | min(4, CPUs); compose uses 2 | threads for the GOES step (more = faster, more RAM) |
| `PNG_COMPRESS_LEVEL` | 6 | zlib level |
| `MEMORY_LIMIT_MB` | 0 (85 % of the container limit) | restart cleanly above this resident size |
| `LIGHTNING` | 1 | 0 turns off `lightning.json` |
| `LIGHTNING_MINUTES` | 15 | how long flashes stay |
| `LIGHTNING_POLL_SECONDS` | 30 | GLM poll interval |
| `LIGHTNING_WEST_BUCKET` | `noaa-goes18` | GOES-West bucket (East is `GOES_BUCKET`) |
| `LIGHTNING_SPLIT_LON` / `LIGHTNING_BOUNDS` | −106 / `-170,5,-50,72` | where each satellite's view is used / flashes kept |
| `LOG_LEVEL` | INFO | |

## Run it with Docker

On any Linux server (amd64 or arm64) with Docker and its compose plugin, ports 80 and
443 open, and a DNS name that points at it:

```bash
git clone https://github.com/KingCreeper531/StormCentral.git
cd StormCentral/pro-server
cp .env.example .env           # set DOMAIN to the DNS name
docker compose up -d --build   # the first build takes a few minutes
docker compose logs -f processor
```

Within about 2 minutes `https://<DOMAIN>/index.json` answers. Caddy gets and renews
the certificate by itself. Check the headers with:

```bash
curl -sI https://pro.example.com/index.json | grep -iE 'HTTP/|access-control|cache-control'
```

To update, run `git pull && docker compose up -d --build`. With `DOMAIN` empty, Caddy
serves plain HTTP on port 80: fine for a first test, but the web app can't use it (see
below). `vps/setup.sh` sets this up along with the other server parts.

## HTTPS is required

The Storm Central web app is served over HTTPS, so browsers block requests to an
`http://` server as mixed content. A public server therefore needs a domain with Caddy
(above) or a tunnel that adds HTTPS in front of plain HTTP
(`cloudflared tunnel --url http://localhost:80` gives a temporary address for testing).
A build on the same machine can use `http://127.0.0.1:PORT` (`--serve 8080`): browsers
don't treat loopback as mixed content.

## Using it in the app

The address is built into the app: `NEXT_PUBLIC_PRO_SERVER`, the base URL (for example
`https://pro.example.com`). Unset, the app uses Storm Central's own server; `off` hides
the products that need one. Day Cloud Phase, Night Fog and IR Sandwich are under
Satellite in every Pro panel's product menu, and MRMS hail size, rotation track and VIL
under Radar (national).

## Files

```
pro_server/
  __main__.py      CLI: --once, --serve PORT, --products, update loop
  config.py        environment settings
  products.py      product catalogue, bounds, legends (colour tables)
  goes.py          GOES listing/download + satpy pipeline
  mrms.py          MRMS listing/download + GRIB2 decode
  regrid.py        max-pooling lat/lon grid → Web Mercator
  mercator.py      EPSG:3857 maths, pyresample AreaDefinition
  colormap.py      value → colour (+ reference colour → value)
  glm.py           GOES GLM flashes → lightning.json (its own thread)
  memory.py        heap release after each frame, restart over the memory limit
  output.py        atomic PNG/index writes, frame bookkeeping, pruning
  s3.py            anonymous S3 listing/downloads (plain HTTPS)
  serve.py         optional built-in static server
  satpy_config/composites/abi.yaml   ABI ir_sandwich (satpy ships it only for SEVIRI/FCI)
tests/             pytest
Dockerfile, docker-compose.yml, Caddyfile, .env.example
requirements.in    direct deps; requirements.txt is the full pinned lock (same on amd64/arm64)
```

## Limitations and notes

* GOES-19 is GOES-East as of 2025. If NOAA swaps satellites, set `GOES_BUCKET`.
  The bounds stay valid for any GOES-East CONUS sector.
* `day_cloud_type_distinction` is satpy's current name for the DCP recipe. The old
  `cloud_phase_distinction` is deprecated and needs pyspectral Rayleigh look-up
  tables downloaded at runtime.
* The IR Sandwich uses satpy's generic (SEVIRI/FCI) sandwich recipe mapped to ABI
  bands. It is not a CIRA/NOAA-specific recipe.
* MRMS units (MESH mm, VIL kg/m², rotation 0.001 s⁻¹) follow the MRMS GRIB2 table
  and match the observed value ranges. The table itself could not be fetched while
  testing.
* A frame that fails to process is logged and skipped. It is retried on the next
  poll unless a newer frame of that product has been written since.
* After an outage, the server only looks back 3 hours and processes at most
  `KEEP_FRAMES` frames per product.
