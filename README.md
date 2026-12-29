# Storm Central

**Open-data weather for people who actually watch the sky.** Storm Central pairs a quiet, instrument-style interface (with a live, weather-reactive sky behind it) with professional meteorological tooling: live NEXRAD radar with storm-track projections, a drone pilot's go/no-go board, an angler's solunar and river dashboard, air-quality heatmaps, and a community **Spotter Network** where people post and verify ground-truth reports.

Every data source is free and open. No paid weather API keys are required.

> ⚠️ Storm Central is not an official warning system. Always follow the National Weather Service and local emergency management.

For downloads, features and how to use the app, see **[stormcentralwx.com](https://www.stormcentralwx.com)**. This README is for people who want to run, change or extend it.

## Development

Node.js 22.12+.

```bash
npm install
cp .env.example .env.local   # optional: every variable is documented there
npm run dev                  # http://localhost:3000
```

| Command | What it does |
|---|---|
| `npm run check` | Typecheck, lint and tests (CI runs it on every pull request) |
| `npm run check:everyone` | After a build: goes the five most important ways with the keyboard alone and by what a screen reader gets, with and without a tornado warning (no internet needed) |
| `npm run check:sentence` | Holds Radar's sentence against what 24 airports reported within the last hour or so (no key; asks NOAA and Iowa State University once in five minutes) |
| `npm run build` / `npm start` | Production build of the web app |
| `npm run desktop:build`, `desktop:dist` | Windows app (Electron) |
| `npm run desktop:dist:mac` | Mac app (.dmg), on a Mac |
| `npm run desktop:dist:linux` | Linux app (AppImage and .deb), on a Linux computer with the processor it's for |
| `npm run android:build` | Android app (static export + Capacitor) |

Without a database setting, accounts and spotter reports use a local SQLite file in `data/`. A host without a writable disk needs `DATABASE_URL` to point at a libSQL (Turso) database.

- Run it on your own server: [vps/setup.sh](vps/setup.sh) sets it up on Ubuntu (what it does is at the top of the script).
- How it fits together: [ARCHITECTURE.md](ARCHITECTURE.md). Design system: [docs/DESIGN.md](docs/DESIGN.md). The language for radar math: [docs/STORMY.md](docs/STORMY.md).
- Want to help? [CONTRIBUTING.md](CONTRIBUTING.md). Found a security problem? [SECURITY.md](SECURITY.md).

## Repository layout

| Folder | What's in it |
|---|---|
| `src/` | The app (Next.js): `app/` pages and API routes, `components/`, `lib/` (feeds, radar, science, server code), `hooks/`, `store/`, `modes/`, `types/`, `native/` (Android-only code) |
| `public/` | Static files the app serves: icons, the service worker, vendored map data |
| `desktop/` | The Windows, Mac and Linux app (Electron) |
| `android/` | The Android app (Capacitor), including its widgets and Glyph support |
| `outlook/` | The hourly automatic storm outlook ([README](outlook/README.md)) |
| `vps/` | One-command setup for a self-hosted server |
| `scripts/` | Build, vendoring and maintenance scripts |
| `examples/addons/` | Example themes and plugins (see Themes and plugins below) |
| `docs/` | The design system, and Stormy, the language for radar math |
| `website/`, `shorts/`, `stories/`, `record/`, `branding/`, `store-assets/` | The project's own website, videos, weather stories, forecast record and pictures. The app runs without them |

## Themes and plugins

Install add-ons from GitHub under **Settings → Add-ons**: paste `owner/repo` or a
link to a `stormcentral.json`, or browse repositories tagged
`stormcentral-theme` / `stormcentral-plugin`. Themes recolour the app; plugins
add tile or GeoJSON layers to the Radar and Air maps. Add-ons are JSON only and
never run code.

### Make your own

1. Create a public GitHub repository (or a gist) with one file, `stormcentral.json`.
2. For a **theme**, set the colours you want to change; anything left out comes from the dark or light base:

   ```json
   {
     "type": "theme",
     "name": "Nord",
     "author": "you",
     "base": "dark",
     "colors": { "canvas": "#242933", "surface-1": "#2e3440", "ink": "#eceff4", "accent": "#88c0d0" }
   }
   ```

   For a **plugin**, list up to 8 map layers: map tiles (`raster`) or shapes and points (`geojson`):

   ```json
   {
     "type": "plugin",
     "name": "My overlays",
     "layers": [
       { "type": "raster", "name": "Tiles", "tiles": ["https://example.com/tiles/{z}/{x}/{y}.png"], "opacity": 0.7, "attribution": "Source name" },
       { "type": "geojson", "name": "Points or shapes", "url": "https://example.com/data.geojson", "color": "#ff9f0a" }
     ]
   }
   ```

3. Try it: **Settings → Add-ons → Install from GitHub**, paste `your-name/your-repo`.
4. Share it: add the topic **`stormcentral-theme`** or **`stormcentral-plugin`** to the repository, and it shows up under **Browse community add-ons** in the app (forks too). The repository must be public, and GitHub can take a few minutes to list a newly tagged one.

Every colour slot and layer option, plus ready-made examples to copy (Nord, Dracula, Sky, rainfall totals, wildfires, earthquakes and more), are in [`examples/addons`](examples/addons).

## Data sources

| Data | Source |
|---|---|
| Forecast, nowcast, recent rainfall, air quality and smoke, pollen | [Open-Meteo](https://open-meteo.com) (CC BY 4.0) |
| Water temperature on the Angler page | Gauges of the USGS and others, as reported to the National Weather Service, via the [Iowa Environmental Mesonet](https://mesonet.agron.iastate.edu) |
| Forecast in Canada when Open-Meteo doesn't answer | [Environment and Climate Change Canada](https://eccc-msc.github.io/open-data/), city forecasts |
| Best match in the contiguous US: NOAA's National Blend of Models, mixed with Open-Meteo's best match (NOAA's HRRR, then its GFS) and corrected in the app | NOAA (public domain), through [Open-Meteo](https://open-meteo.com) (CC BY 4.0) |
| Best match in southern Canada: its temperatures mixed with NOAA's National Blend and corrected in the app | NOAA (public domain), through [Open-Meteo](https://open-meteo.com) (CC BY 4.0) |
| Radar: MRMS national mosaic, super-resolution NEXRAD reflectivity and velocity | [NOAA/NWS GeoServer](https://opengeo.ncep.noaa.gov) (radar.weather.gov's backend) |
| Other radar products, and radar fallback | [Iowa Environmental Mesonet](https://mesonet.agron.iastate.edu) |
| Watches, warnings, storm motion | [api.weather.gov](https://www.weather.gov/documentation/services-web-api) |
| Watch, warning and advisory polygons (zone- and county-based) | [NWS WWA map service](https://mapservices.weather.noaa.gov/eventdriven/rest/services/WWA/watch_warn_adv/MapServer) |
| Mesoscale discussions, watch boxes, precipitation discussions | SPC and WPC via the [Iowa Environmental Mesonet API](https://mesonet.agron.iastate.edu/api/1/docs) |
| Canadian warnings (map, pages and notifications) and radar | [Environment and Climate Change Canada](https://eccc-msc.github.io/open-data/) (GeoMet) |
| Warnings of other countries (map and pages, no notifications) | Germany: [Deutscher Wetterdienst](https://www.dwd.de/), [Norway](https://api.met.no/), [Finland](https://alerts.fmi.fi/), [Iceland](https://api.vedur.is/), Mexico (SMN), Algeria (ONM) and New Zealand (MetService), all CC BY 4.0; Chile (DMC); Ecuador (INAMHI), Costa Rica (IMN) and Botswana (DMS) through the Alert Hub, public domain. Which country a place is in: Natural Earth (public domain); [Japan Meteorological Agency](https://www.data.jma.go.jp/developer/xmlpull.html) (PDL 1.0; outlines edited) |
| German warnings and radar | [Deutscher Wetterdienst](https://www.dwd.de/opendata) (GeoServer) |
| Dutch and Japanese radar | [KNMI](https://www.knmi.nl/), [JMA](https://www.jma.go.jp/bosai/nowc/) |
| Convective outlook and hazard probabilities | [Storm Prediction Center](https://www.spc.noaa.gov) |
| Local storm reports, NEXRAD storm-cell attributes | [Iowa Environmental Mesonet](https://mesonet.agron.iastate.edu) |
| Tropical cyclones (positions, cone, track) | [National Hurricane Center](https://www.nhc.noaa.gov) + NOAA map services |
| Typhoons near Guam and its islands (positions, no track) | [National Weather Service, Guam](https://www.weather.gov/gum/Cyclones), its advisories via the [Iowa Environmental Mesonet](https://mesonet.agron.iastate.edu) |
| Which triangles of a radar-detected rotation are drawn smaller: ProbSevere 3.0 (read by the app's server). A storm the page itself tells of always has the large one, so page and map never say two things about it | [NOAA MRMS open data on AWS](https://registry.opendata.aws/noaa-mrms-pds/) |
| Lightning: GOES GLM flashes (read by the app's server), strike density as a fallback | [NOAA Open Data on AWS](https://registry.opendata.aws/noaa-goes/), [NOAA nowCOAST](https://nowcoast.noaa.gov) |
| Snow maps: chance of ≥4/8/12" of snow (Day 1–3), snow depth now | [WPC winter precipitation](https://mapservices.weather.noaa.gov/vector/rest/services/precip/wpc_prob_winter_precip/MapServer) and [NOHRSC snow analysis](https://mapservices.weather.noaa.gov/raster/rest/services/snow/NOHRSC_Snow_Analysis/MapServer) map services |
| HRRR forecast reflectivity (future radar) | [Iowa Environmental Mesonet](https://mesonet.agron.iastate.edu/GIS/model.phtml) |
| NEXRAD Level II and III files (Pro mode, and its archive back to 1995) | [NOAA Open Data on AWS](https://registry.opendata.aws/noaa-nexrad/) |
| Radar archive: national mosaic, warnings and storm reports at a past time | [Iowa Environmental Mesonet](https://mesonet.agron.iastate.edu) |
| Professional mode: GOES channels, hail size, rotation tracks and VIL | [NOAA Open Data on AWS](https://registry.opendata.aws/noaa-goes/) |
| GOES water vapor (Pro mode) | [NOAA nowCOAST](https://nowcoast.noaa.gov) |
| Model soundings and cross-sections (Pro mode) | [Open-Meteo](https://open-meteo.com) pressure-level forecasts |
| Multi-model meteograms and ensemble plumes (Pro mode), incl. ECMWF AIFS and NOAA's AI GFS | [Open-Meteo](https://open-meteo.com) forecast and ensemble APIs (CC BY 4.0) |
| GOES-East/West satellite imagery | [NASA GIBS](https://www.earthdata.nasa.gov/engage/open-data-services-software/earthdata-developer-portal/gibs-api) |
| Terrain shading and 3D terrain | [Terrain Tiles on AWS](https://registry.opendata.aws/terrain-tiles/) (Mapzen; SRTM, USGS 3DEP, GMTED, ETOPO1 and others) |
| County lines when zoomed out | [US Census Bureau](https://www.census.gov/geographies/mapping-files/time-series/geo/cartographic-boundary.html) cartographic boundaries via [us-atlas](https://github.com/topojson/us-atlas) |
| Satellite map (cloud-free imagery of the ground) | [Sentinel-2 cloudless 2016](https://s2maps.eu) by EOX IT Services (contains modified Copernicus Sentinel data 2016, CC BY 4.0) |
| Satellite map close in, over the US | [USGS The National Map: Orthoimagery](https://basemap.nationalmap.gov/arcgis/rest/services/USGSImageryOnly/MapServer) (USDA, USGS; pictures from 2012 to 2021). Map services and data available from U.S. Geological Survey, National Geospatial Program |
| Flood zones | [FEMA National Flood Hazard Layer](https://www.fema.gov/flood-maps/national-flood-hazard-layer). FEMA does not endorse Storm Central |
| Storm surge: forecast, and risk maps by hurricane category | [NOAA National Hurricane Center](https://www.nhc.noaa.gov/surge/) through [NOAA's map services](https://mapservices.weather.noaa.gov/tropical/rest/services/tropical) |
| Roads that flood | [National Bridge Inventory](https://geodata.bts.gov/datasets/bd1b6ee967134ea68fac351cef461b5e), Federal Highway Administration and Bureau of Transportation Statistics, by way of [Portolan's mirror](https://source.coop/portolan-mirrors/us-ntad) (August 2025) |
| Dams a flood warning names | [National Inventory of Dams](https://nid.sec.usace.army.mil/), US Army Corps of Engineers, from the [HIFLD archive by SeerAI, Inc.](https://source.coop/seerai/hifld) ([CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), August 2025), shortened to dams whose failure would cost lives, names changed |
| People inside a warning | [2020 Census](https://www2.census.gov/programs-surveys/decennial/2020/data/01-Redistricting_File--PL_94-171/) redistricting data, U.S. Census Bureau |
| Schools inside a warning | [National Center for Education Statistics](https://nces.ed.gov/programs/edge/Geographic/SchoolLocations) (EDGE, Common Core of Data, Private School Universe Survey) |
| Nursing homes, hospitals, and rural emergency hospitals | [Centers for Medicare & Medicaid Services](https://data.cms.gov/provider-data/), some positions from [Overture Maps](https://docs.overturemaps.org/attribution/) (CDLA Permissive 2.0, Apache 2.0, CC0) |
| Assisted living homes and mobile home parks | [HIFLD Archive](https://source.coop/seerai/hifld) by SeerAI, Inc. (2025), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/); cleaned, merged with the lists above and shortened to a name and a position |
| Public airports | [Federal Aviation Administration](https://nfdc.faa.gov/webContent/28DaySub/extra/), 28 Day NASR Subscription |
| Suggested custom layers: spotter positions, storm attributes, warning motion (placefiles) | [Spotter Network](https://www.spotternetwork.org), [Iowa Environmental Mesonet](https://mesonet.agron.iastate.edu/request/grx/) |
| Planetary Kp | [NOAA SWPC](https://www.swpc.noaa.gov) |
| River discharge, stage, water temperature | [USGS Water Data API](https://api.waterdata.usgs.gov) (the older [Water Services](https://waterservices.usgs.gov) helps out until USGS closes it in February 2027) |
| River forecast points, flood stages and forecast crests | [NOAA National Water Prediction Service](https://water.noaa.gov) |
| Forecaster notes (Area Forecast Discussion) | [api.weather.gov](https://www.weather.gov/documentation/services-web-api) |
| Daily normals (1991–2020) and records | [NOAA ACIS](https://www.rcc-acis.org) (threaded NWS climate sites) |
| Active wildfires | [NIFC WFIGS](https://data-nifc.opendata.arcgis.com) |
| Storm history (/history): every storm warning an address has had since 2008, and for a past day hail estimates, storm reports, warnings and the radar picture | [Iowa Environmental Mesonet](https://mesonet.agron.iastate.edu): NEXRAD storm attributes archive, `lsrs_by_point`, `sbw_by_point` and RadMap; street addresses from the [U.S. Census Bureau geocoder](https://geocoding.geo.census.gov) |
| Weather news | [NOAA](https://www.noaa.gov/news), [NASA](https://science.nasa.gov) stories about weather and climate, [Yale Climate Connections](https://yaleclimateconnections.org) and [Google News](https://news.google.com) RSS feeds (headlines and links; NOAA's and NASA's public-domain stories in full), the [Storm Prediction Center](https://www.spc.noaa.gov)'s outlooks and [National Weather Service](https://www.weather.gov/documentation/services-web-api) offices' picture stories in full |
| Automatic storm outlook (experiment) | Our own formula on NOAA's HRRR model and MRMS radar mosaic ([NOAA Open Data on AWS](https://registry.opendata.aws/noaa-hrrr-pds/)); balloons and airport stations from the [Iowa Environmental Mesonet](https://mesonet.agron.iastate.edu) ([outlook/](outlook/README.md)) |
| Storm Central's own weather stories | Written by Claude Haiku from SPC, WPC, NWS, NHC, NIFC and IEM data ([stories/](stories/README.md)); maps from SPC, NHC, NWS and the [Iowa Environmental Mesonet](https://mesonet.agron.iastate.edu), state outlines from the U.S. Census Bureau |
| Live cameras | [Caltrans](https://cwwp2.dot.ca.gov/documentation/cctv/cctv.htm) and [Iowa DOT](https://data.iowadot.gov/) traffic, [ALERTCalifornia](https://cameras.alertcalifornia.org) (UC San Diego) wildfire, [USGS](https://api.waterdata.usgs.gov/docs/nims/) river and [USGS AshCam](https://volcview.wr.usgs.gov) volcano cameras; images load from each owner, credited on the card |
| GNSS orbital elements | [CelesTrak](https://celestrak.org) |
| Place search and the names of positions (our own lists, `src/lib/place-search`) | [GeoNames](https://www.geonames.org) ([CC BY 4.0](https://creativecommons.org/licenses/by/4.0/); selected, shortened and put together with the others), [US Census Bureau](https://www.census.gov/geographies/reference-files/time-series/geo/gazetteer-files.html) gazetteer, population estimates, cartographic boundaries and TIGER/Line water, [USGS GNIS](https://www.usgs.gov/tools/geographic-names-information-system-gnis), [NWS forecast zones](https://www.weather.gov/gis/PublicZones), and for rivers the gauges of NOAA's [National Water Prediction Service](https://water.noaa.gov). When our server doesn't answer: [Open-Meteo](https://open-meteo.com) and BigDataCloud |
| Forecast models you can pick (ECMWF at 9 km, ECMWF AI, GFS, NBM, ICON, GEM, UK Met Office, Météo-France) | [Open-Meteo](https://open-meteo.com) |
| Google forecast (each person's own key) | [Google Maps Platform Weather API](https://developers.google.com/maps/documentation/weather) |

## Privacy

This program will not transfer any information to other networked systems unless specifically requested by the user or the person installing or operating it. To show weather, it sends the coordinates of the places you look at to the public weather data services listed under [Data sources](#data-sources). It checks GitHub Releases for app updates. Google receives requests only if you add your own Google Weather API key, and a spotter network server only if you sign in to one. Storm Central has no analytics, tracking or advertising.

## Credits

- Weather icons: [Makin-Things/weather-icons](https://github.com/Makin-Things/weather-icons), MIT.
- WSR-88D site metadata: [supercell-wx](https://github.com/dpaulat/supercell-wx) (MIT), cross-checked against Py-ART.
- MapLibre GL JS (BSD-3). Basemap © CARTO © OpenStreetMap contributors.
- Our own background map: © OpenStreetMap contributors (ODbL), cut from [Protomaps](https://protomaps.com)' builds; houses and US house numbers © Overture Maps Foundation, house numbers only where their license is public domain. Its lettering is Montserrat (SIL Open Font License).
- Weather data © Open-Meteo (CC BY 4.0), NOAA/NWS/SPC/SWPC, Iowa Environmental Mesonet, USGS, CelesTrak.

MIT © 2026 KingCreeper531
