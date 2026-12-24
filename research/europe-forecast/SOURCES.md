# Free forecast data for Europe: the sources

Checked on 24 December 2026. "Read" means that the page itself or the files themselves were read. "Search" means that a search result quoted the page; the page could not be opened from the machine used. Read those pages before anything ships.

## Models

| Source | Where (used here) | License | May a free app change it and pass it on? | Credit | Archive | 00 UTC run is there at (UTC) | Size |
|---|---|---|---|---|---|---|---|
| ECMWF IFS 0.25° | `storage.googleapis.com/ecmwf-open-data`, also AWS `ecmwf-forecasts` | CC BY 4.0 (search) | yes | "Adapted from 'ECMWF IFS 15-day Forecast Data' by ECMWF, licensed under CC BY 4.0" | from January 2023 (AWS) | 07:35 (day 10) | 0.5–1.4 MB per field and step, whole globe; single fields through `.index` |
| ECMWF AIFS (AI model) 0.25°, 6-hourly | the same | CC BY 4.0 (search) | yes | the same, with AIFS | from April 2024 (dynamical.org) | 05:35 (day 10) | about the same per field; a quarter of the steps |
| ECMWF IFS 9 km | Open-Meteo on AWS, `data_run/ecmwf_ifs` | CC BY 4.0 | yes | ECMWF and Open-Meteo | about 95 days | 08:25 | 350–700 MB per field, whole globe, but a single place can be read with two small requests |
| ICON global, ICON-EU, ICON-D2 (Germany) | Open-Meteo on AWS; ICON-EU also dynamical.org on AWS | CC BY 4.0 (search) | yes | "Source: Deutscher Wetterdienst", and say it was changed | about 95 days; ICON-EU from 10 February 2026 to 3 December 2026 at dynamical.org | ICON-EU 03:20–04:15 | ICON-EU 13–47 MB per field |
| ARPEGE, AROME (France) | Open-Meteo on AWS | Licence Ouverte 2.0 (search) | yes | Météo-France and the date of the data | about 95 days | 02:50–03:30 | 6–100 MB per field |
| MET Norway (Nordic, 1 km) | Open-Meteo on AWS | NLOD and CC BY 4.0 (search) | yes | "Based on data from MET Norway" | about 95 days | 00:50 | 30–105 MB per field |
| HARMONIE: KNMI (Netherlands), DMI (Denmark) | Open-Meteo on AWS | CC BY 4.0 (search; for DMI only through another site) | yes | KNMI, DMI | about 95 days | 02:35–02:45 | KNMI 1–6 MB, DMI 40–100 MB per field |
| UK Met Office global 10 km, UK 2 km | AWS `met-office-atmospheric-model-data`, Open-Meteo | **CC BY-SA** (search) | yes, but what is made from it has to carry the same share-alike license | "British Crown copyright, the Met Office" | 2 years, rolling | 07:10 / 04:20 | 230–270 / 30 MB per field |
| GFS, GEFS (NOAA) | AWS `noaa-gfs-bdp-pds`, `noaa-gefs-pds`, Open-Meteo, dynamical.org | NOAA open data; terms not read for this list | expected yes, not confirmed here | NOAA | GFS from 2021, GEFS from 2017 | 05:25 | single fields through `.idx` |
| GEM global 15 km (Canada) | Open-Meteo on AWS | ECCC Data Servers End-use Licence (search) | yes | "Data Source: Environment and Climate Change Canada" | about 95 days | 04:55 | 80–240 MB per field |
| Open-Meteo's own copies | AWS `openmeteo` | CC BY 4.0 (read) | yes | a link "Weather data by Open-Meteo.com" next to the data | single runs 3 months | up to 2 hours after the model (their README) | see above |
| dynamical.org's copies | AWS `dynamical-*` | CC BY 4.0 where the file says so (read); ECMWF ensemble and GEFS sets carry no license field | yes | "... data processed by dynamical.org" | see above | not measured | a station extract of ICON-EU takes 10 s per run |

The Met Office's share-alike rule is the one real trap. A mix with it in would itself have to be share-alike. So the main mix here is made without it, and a version with it is only measured.

Open-Meteo's own licence page (read) lists the data of ECMWF, DWD, MET Norway, KNMI and DMI as CC BY and that of the UK Met Office as CC BY-SA. Still to be read at the source before anything ships: ECMWF, DWD, Météo-France, MET Norway, KNMI, DMI, Canada, and NOAA's terms for GFS and GEFS.

## Measurements

| Source | License | Used for | Note |
|---|---|---|---|
| Airport reports from the Iowa Environmental Mesonet | public domain, credit appreciated (read) | temperature, highs and lows, wind, gusts, sky | whole degrees; gusts are reported only when they are strong; European reports carry no rain amounts |
| GHCN-Daily (AWS `noaa-ghcn-pds`) | the AWS page says CC0; NOAA's own documentation limits passing on data from outside the US, or products made from it, for commercial services (search) | rain per day, checking only | nothing shipped may be fitted to it until that is cleared; 95 of 270 places have a gauge within 20 km; European gauges arrive about seven weeks late |
| GHCN-Hourly (`www.ncei.noaa.gov`) | not read | looked at, not used | about half of the hours of the European stations are missing |
| Germany's hourly gauges (`opendata.dwd.de`) | CC BY 4.0 (search) | rain at 9 German airports | up to the day before |
| ISD (AWS `noaa-isd-pds`) | not read | not used | ends in 2025 |

## Hosts that were refused

`data.ecmwf.int`, `object.data.gouv.fr`, `thredds.met.no`, `opendata.fmi.fi`.

`opendata.dwd.de`, `historical-forecast-api.open-meteo.com` and `previous-runs-api.open-meteo.com` were opened later. The past best match from the last one was not loaded yet: the day's free limit was used up.
