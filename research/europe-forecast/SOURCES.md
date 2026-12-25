# Free forecast data for Europe: the sources

Checked on 24 December 2026. "Read" means that the page itself or the files themselves were read. "Search" means that a search result quoted the page; the page could not be opened from the machine used. Read those pages before anything ships.

## Models

| Source | Where (used here) | License | May a free app change it and pass it on? | Credit | Archive | 00 UTC run is there at (UTC) | Size |
|---|---|---|---|---|---|---|---|
| ECMWF IFS 0.25° | `storage.googleapis.com/ecmwf-open-data`, also AWS `ecmwf-forecasts` | CC BY 4.0 (read) | yes | "Adapted from 'ECMWF IFS 15-day Forecast Data' by ECMWF, licensed under CC BY 4.0" | from January 2023 (AWS) | 07:35 (day 10) | 0.5–1.4 MB per field and step, whole globe; single fields through `.index` |
| ECMWF AIFS (AI model) 0.25°, 6-hourly | the same | CC BY 4.0 (read) | yes | the same, with AIFS | from April 2024 (dynamical.org) | 05:35 (day 10) | about the same per field; a quarter of the steps |
| ECMWF IFS 9 km | Open-Meteo on AWS, `data_run/ecmwf_ifs` | CC BY 4.0 | yes | ECMWF and Open-Meteo | about 95 days | 08:25 | 350–700 MB per field, whole globe, but a single place can be read with two small requests |
| ICON global, ICON-EU, ICON-D2 (Germany) | Open-Meteo on AWS; ICON-EU also dynamical.org on AWS | CC BY 4.0 (read) | yes | "Source: Deutscher Wetterdienst", and say it was changed | about 95 days; ICON-EU from 10 February 2026 to 3 December 2026 at dynamical.org | ICON-EU 03:20–04:15 | ICON-EU 13–47 MB per field |
| ARPEGE, AROME (France) | Open-Meteo on AWS | Licence Ouverte 2.0 (text read; that it applies: search) | yes | Météo-France and the date of the data | about 95 days | 02:50–03:30 | 6–100 MB per field |
| MET Norway (Nordic, 1 km) | Open-Meteo on AWS | NLOD and CC BY 4.0 (read) | yes | "Based on data from MET Norway" | about 95 days | 00:50 | 30–105 MB per field |
| HARMONIE: KNMI (Netherlands), DMI (Denmark) | Open-Meteo on AWS | KNMI: CC BY 4.0 (read); DMI: CC BY 4.0 (search) | yes | KNMI, DMI | about 95 days | 02:35–02:45 | KNMI 1–6 MB, DMI 40–100 MB per field |
| UK Met Office global 10 km, UK 2 km | AWS `met-office-atmospheric-model-data`, Open-Meteo | **CC BY-SA** (search) | yes, but what is made from it has to carry the same share-alike license | "British Crown copyright, the Met Office" | 2 years, rolling | 07:10 / 04:20 | 230–270 / 30 MB per field |
| GFS, GEFS (NOAA) | AWS `noaa-gfs-bdp-pds`, `noaa-gefs-pds`, Open-Meteo, dynamical.org | NOAA open data; terms not read for this list | expected yes, not confirmed here | NOAA | GFS from 2021, GEFS from 2017 | 05:25 | single fields through `.idx` |
| GEM global 15 km (Canada) | Open-Meteo on AWS | ECCC Data Servers End-use Licence (search) | yes | "Data Source: Environment and Climate Change Canada" | about 95 days | 04:55 | 80–240 MB per field |
| Open-Meteo's own copies | AWS `openmeteo` | CC BY 4.0 (read) | yes | a link "Weather data by Open-Meteo.com" next to the data | single runs 3 months | up to 2 hours after the model (their README) | see above |
| dynamical.org's copies | AWS `dynamical-*` | CC BY 4.0 where the file says so (read); ECMWF ensemble and GEFS sets carry no license field | yes | "... data processed by dynamical.org" | see above | not measured | a station extract of ICON-EU takes 10 s per run |

The Met Office's share-alike rule is the one real trap. A mix with it in would itself have to be share-alike. So the main mix here is made without it, and a version with it is only measured.

Open-Meteo's own licence page (read) lists the data of ECMWF, DWD, MET Norway, KNMI and DMI as CC BY and that of the UK Met Office as CC BY-SA. 
## The licences, read at the source on 24 December 2026

**ECMWF (IFS and AIFS): may be used, changed and passed on, also commercially, with credit.**
- "Their use is governed by the Creative Commons CC-BY-4.0 licence and the ECMWF Terms of Use. This means that the data may be redistributed and used commercially, subject to appropriate attribution." <https://www.ecmwf.int/en/forecasts/datasets/open-data>
- "The entire ECMWF Real-time Catalogue is available under a Creative Commons CC-BY-4.0 licence" (so the 9 km version too), and "Under the CC-BY-4.0 licence, attribution is a legal requirement. An example attribution could be: 'Adapted from "ECMWF IFS 15-day Forecast Data" by ECMWF, licensed under CC BY 4.0, available at https://data.ecmwf.int/forecasts/'" <https://www.ecmwf.int/en/about/media-centre/news/2025/ecmwf-makes-its-entire-real-time-catalogue-open-all>
- Not read: the "ECMWF Terms of Use" that the first page also names, <https://apps.ecmwf.int/datasets/licences/general/> (host refused).

**Deutscher Wetterdienst (ICON): the same.**
- "All open spatial data and spatial data services of the DWD [...] may be re-used under the Creative Commons licence conditions CC BY 4.0 providing the source is acknowledged. Spatial data here includes any location-related weather and climate information offered for access." <https://www.dwd.de/EN/service/legal_notice/legal_notice_node.html>
- "In the event of more advanced alterations or any processing [...] the DWD at least expects to be mentioned in a central list of references or in the imprint/publishing details. Indication of alteration may read as follows: [...] 'Based on data from Deutscher Wetterdienst, averaged over individual values'". An unaltered figure needs "Source: Deutscher Wetterdienst" next to it. <https://www.dwd.de/EN/service/legal_notice/templates_dwd_as_source.html>

**MET Norway (best match in the north): the same.**
- "Unless specified otherwise, all data and products are licensed under the Norwegian Licence for Open Government Data (NLOD) 2.0 and Creative Commons 4.0 BY International licences. Credit should be given to The Norwegian Meteorological Institute, shortened MET Norway, as the source of data. Some suggestions: 'Data from MET Norway', 'Based on data from MET Norway'." <https://developer.yr.no/doc/License/>
- "You must give appropriate credit, provide a link to the license, and indicate if changes were made. You may do so in any reasonable manner, but not in any way that suggests the licensor endorses you or your use." <https://developer.yr.no/doc/TermsOfService/>

**KNMI (HARMONIE, best match in the Netherlands, Belgium and at Dunkirk): the same.** Read on 25 December 2026.
- "License: Creative Commons Attribution 4.0", "Use limitation: No use limitations". <https://dataplatform.knmi.nl/dataset/harmonie-arome-cy43-p1-1-0>
- To be named: KNMI, the licence, and that it was changed. KNMI's limits on requests are for its own interface, which isn't used here, and weren't read.

**Météo-France (AROME, ARPEGE, best match on French coasts and in northern Spain): use, change and pass on, also commercially.** The text of the Licence Ouverte 2.0 was read in the SPDX list's copy (npm package `spdx-license-list` 6.12.0), as Étalab's own address leads to a refused host. That Météo-France's data has this licence is known from search results only.
- The user is free "de l'adapter, la modifier, l'extraire et la transformer, pour créer des « Informations dérivées », des produits ou des services" and "de la communiquer, la diffuser, la redistribuer", on condition of naming "sa source (au moins le nom du « Concédant ») et la date de dernière mise à jour".
- The credit "ne doit pas suggérer une quelconque reconnaissance ou caution". The licence says it is made to be compatible with CC BY. It has no limits on requests.
- **One thing more than the others ask:** the date of the data's last update. A link to the source is enough for it, says the licence. The page says when the forecast was fetched, not of when the model's run is.

**DMI (HARMONIE, best match from Poland to Serbia and in Iceland): not read at the source.** `opendatadocs.dmi.govcloud.dk` answers "not found" on every page tried. The terms have moved to <https://www.dmi.dk/friedata/dokumentation/terms-of-use> (host not opened). A search result says of them: CC BY 4.0, credit in any reasonable form, no wording prescribed, no suggestion that DMI endorses the use.

**The credit line this asks for** (the page's present one names ECMWF, ICON and what was changed, but not MET Norway, nor that the data is "adapted" and "based on"):

> Weather data by Open-Meteo.com, CC BY 4.0. Temperatures combined and adjusted by Storm Central: adapted from ECMWF IFS and AIFS forecast data by ECMWF, and based on data from Deutscher Wetterdienst (ICON) and, in northern Europe, MET Norway.

with links to Open-Meteo, the licence and each service, and a row for each in the README's list of data.

**In those countries the line has to name the service whose model is in it:** Météo-France, KNMI or DMI in place of MET Norway. The app shows their figures today through Open-Meteo; the mix changes them.

**Not read at the source yet:** DMI's terms, ECMWF's separate Terms of Use, and Météo-France's own statement that its data is under the Licence Ouverte. Nothing read so far forbids what is planned. Canada's GEM and NOAA's GFS and GEFS aren't in the version for the app.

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
