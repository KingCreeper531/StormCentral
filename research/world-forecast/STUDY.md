# A forecast of our own for the world: what is free, what it costs, what it has to beat

29 December 2026. Step 1, no app code. The rule for judging is in `RULE.md` and was pushed first.

**In short**

1. The data for the whole globe is free and may be used. The best two (ECMWF's IFS and its AI model AIFS) are CC BY 4.0.
2. **The globe doesn't have to be built.** The forecast of one place can be read from the public store when somebody asks: 28 small requests, about 10 KB, 0.2 s here once the files are open. No run to compute, no disk.
3. What has to be ours is the correction. In all 13 regions looked at (Europe and the US aren't among them) the stand-in for today's highs is too cool at the stations, by 0.2 to 1.5 °C on average, and much of a station's error is the same day after day. That is what a correction can take out. Whether it carries over to a place without a thermometer is not known yet. That is what the trial is for.
4. In many countries there are too few good stations to correct with, or to show that we are better: most of Africa, Pakistan, Iran, Iraq, Central America.
5. Rain can be checked against measured amounts in few regions only (Canada, southern South America, Australia).

## a. What is free for the whole globe

Measured on the stored runs of 27 December 2026 in Open-Meteo's public store on AWS (its last ICON copy on a regular grid is of 29 November). "Needed" is only: temperature, humidity or dew point, wind, gusts, rain, snow, clouds, visibility, UV and pressure, and for some models wind at 100 m and storm energy, where the model has them. Delay: when the 00 UTC run was complete in that store.

| Model | Grid | Hours ahead (00/12; 06/18 UTC) | Runs a day | Lacks | 00 UTC run complete | Needed fields, MB a run | License |
|---|---|---|---|---|---|---|---|
| ECMWF IFS 9 km | 9 km | 360; 144 | 4 | UV | 07:39 | 8,943 | CC BY 4.0 |
| ECMWF IFS 0.25° | 25 km | 360; 144 | 4 | UV, visibility | 08:23 | 689 | CC BY 4.0 |
| ECMWF AIFS (AI) | 25 km, 6-hourly | 360 | 4 | gusts, UV, visibility | 05:41 | 267 | CC BY 4.0 |
| GFS 0.13° and 0.25° | 13 and 25 km | 384 | 4 | nothing | 05:27, 06:07 | 3,521 and 691 | US public domain |
| AIGFS (AI) | 25 km, 6-hourly | 378 | 4 | gusts, humidity, snow, UV, visibility | 04:21 | 191 | US public domain |
| ICON global | 13 km | 180; 120 | 4 | UV, visibility | 07:42 | 1,737 | CC BY 4.0 |
| AICON (AI) | 13 km, 3-hourly | 177; 117 | 4 | gusts, clouds, snow, UV, visibility | 03:41 | 469 | CC BY 4.0 (DWD) |
| GEM global | 15 km | 240 | 2 | UV, visibility | 05:50 | 1,519 | ECCC End-use Licence 2.1.1 |
| ARPEGE | 25 km | 102 | 4 | UV, visibility | 04:16 | 360 | Licence Ouverte 2.0 |
| UK global | 10 km | 168; 60 | 4 | UV, snow | 08:15 | 2,390 | **CC BY-SA 4.0** |
| JMA GSM | not measured, 6-hourly | 264; 132 | 4 | gusts, snow, UV, visibility | 09:34 | 48 | not clear |
| CMA | not measured, 3-hourly | 120 | 4 | UV | 08:25 | 999 | CC BY, by Open-Meteo's page |

GEFS (NOAA's ensemble) is in NOAA's own store. Its sizes were not measured. JMA's and CMA's grids were not measured.

**The words each wants**

- **ECMWF:** "Adapted from 'ECMWF IFS 15-day Forecast Data' by ECMWF, licensed under CC BY 4.0". Read at the source on 24 December.
- **Germany (ICON, AICON):** "Based on data from Deutscher Wetterdienst", and that it was changed. Read on 24 December.
- **NOAA:** no words prescribed. weather.gov/disclaimer, read today: public domain, "may be used without charge for any lawful purpose", as long as nobody claims it as their own, suggests an endorsement, or changes it and presents it as official.
- **Canada:** "Data Source: Environment and Climate Change Canada", or, among many sources, "Contains information licenced under the Data Server End-use Licence of Environment and Climate Change Canada", with a link where possible. "Including for commercial purposes". Read today, version 2.1.1 of August 2026. Weather *alerts* may not be altered.
- **France:** Météo-France and the date of the data.
- **UK:** "British Crown copyright 2023-2025, the Met Office, is licensed under CC BY-SA", read today in the store's own description. What is mixed from it would have to be share-alike. **Left out.**
- **Japan:** a search says that the usual sources of this model limit use and passing on; its own page is refused here. **Left out** until read.
- **China:** only Open-Meteo's page was read. **Left out** for now.
- **Open-Meteo's store:** CC BY 4.0, a link next to the data. About 95 days are kept.

## b. The correction

**Measurements**

| Archive | What | How many | Fresh | Terms |
|---|---|---|---|---|
| NOAA GHCNh | airport and synoptic reports in one format, a file for each station and year | 12,610 stations with data in 2026, 223 countries or areas; 0.43 MB a file, 5.5 GB for the year | about two days late | made by NOAA; a limit for other countries' reports was looked for on its page and not found, which isn't the same as there being none |
| Iowa (IEM) | airport reports | 199 airport networks | same day | public domain, as read for Europe |
| NOAA aviation weather | the newest airport report of each | 5,072 stations at 01:16 UTC, 0.25 MB for all | minutes | public domain |
| DWD | the world's synoptic reports | 248 files, 17 MB for about a day | about an hour | CC BY 4.0 |

ISD, the older archive, has no 2026 files any more in NOAA's store. meteostat's files are refused here.

The two airport archives fill each other's gaps. Of 240 hours in November Iowa had 192 for Lagos, 205 for Lusaka, 240 for Karachi. In NOAA's archive no station of Nigeria, Zambia or Pakistan passed the mark below. So both are needed, and the numbers below are a lower limit.

**How many are good?** Good: at least 8 reports a day, none more than 3 hours apart, on at least 80 % of the days from 1 October to 27 November. All listed stations of five regions were looked at:

| Region | Listed | Good | Median distance from a good one to the next | Good ones by country |
|---|---|---|---|---|
| Turkey, Caucasus, Iran, Iraq, Levant | 364 | 138 | 41 km | Turkey 97, Armenia 18, Azerbaijan 9, Cyprus 6; Iran and Iraq 0 |
| South America without Brazil | 309 | 92 | 130 km | Argentina 43, Colombia 16, Chile 15, Peru 10 |
| India and neighbours | 498 | 87 | 113 km | India 78, Bangladesh 3, Maldives 3; Pakistan 0 |
| East and southern Africa | 378 | 61 | 112 km | South Africa 37, Mozambique 8, Madagascar 4, Tanzania 3, Kenya 2 |
| Brazil | 510 | 41 | 208 km | many send only by day |

A listed station is not a useful station: in Brazil 1 of 12 is. For the other regions only the 40 drawn and those tried on the way were looked at (`tried.csv`): in West and Central Africa 36 of 267 are good, in Mexico, Central America and the Caribbean 34 of 212. In Canada 40 of the first 42 were good, but 460 of its 800 have no height in the list.

**What can be learned where**

- *For each station, model and day ahead:* the fading mean of past errors (20 days, as in Europe). For 6,000 stations, 2 models, 8 days, high and low in one byte each that is about 0.2 MB (calculated).
- *For each place:* from stations within 300 km and 200 m of height, as in Europe. Height against the model's ground is a fixed 0.65 °C per 100 m. A coast term was not tried.
- *Every day, on the server:* the errors come from the aviation file and DWD's synoptic files: about 6 MB (24 aviation files) and 17 MB a day, and small reads of the forecasts at the stations. The yearly archive is for the first learning, not for every day: 6,000 files would be 2.6 GB.
- *On GitHub's machines:* the weights by region and day ahead, now and then, from past runs. The result is a small file that belongs to the program.

## c. The server

Free of its 7.8 GB when everything else is at its peak at once: about 2.8 GB (0.8, 0.4, 1.3 and 2.5 GB are taken). Traffic limit: 200 Mbit/s on average is 2,160 GB a day.

| Way | In, MB a run | Memory at the peak | Time a run | Disk a run | |
|---|---|---|---|---|---|
| **One place when asked, whole globe** (more in `DIRECT-READ.md`) | 0; about 0.01 a question | 0.19 GB | none; 0.7 s for the first question, then 0.2 s | 0 | measured on this machine, not in Europe |
| Europe | 520 | 0.75 GB | 50 s, 2 cores | 0.4 GB | measured on 24 December |
| Europe and Canada | about 700 | about 0.8 GB | about 70 s, 2 cores | about 0.6 GB | estimate |
| The globe at 25 km (IFS and AIFS) | 785 | 0.94 GB | 71 s, 1 core, and 32 s of loading | 0.43 GB | measured with 15 fields of the two and 2 of GFS that were loaded only; the correction in it was a made-up field of the right size |
| The globe with IFS at 9 km | 9,200 | about 1 GB in strips | about 8 min, 1 core, and 6 min of loading | about 3 GB | calculated from the row above, by the number of squares |

At four runs a day the globe at 25 km loads about 3.1 GB, the one at 9 km about 32 GB: 0.1 and 1.5 % of the limit. **Traffic isn't the problem, and neither is 25 km. But 25 km is too coarse for coasts and hills, and 9 km costs 3 GB a run for places nobody asks for.** Reading one place gives the 9 km without either.

What speaks against reading by place: it needs Open-Meteo's store at the moment of the question (the store is free and has no promise of being there); answers from a server in Europe are farther from it; and a map of our own forecast needs the whole field. Against the first: keep each place's last answer, and fall back to today's way.

**On GitHub's machines?** It would fit: 4 cores, 16 GB memory, 14 GB disk, 6 hours a job, free for public repositories. But read today:
- GitHub's terms say that Actions should not be used "as part of a serverless application", nor for anything "unrelated to the production, testing, deployment, or publication of the software project". A forecast made there several times a day for people to read comes close to that. Learning a small file for the program now and then doesn't, as I read it.
- Timed jobs "can be delayed", "some queued jobs may be dropped", and they stop after 60 days without activity.

**Cloudflare's store (R2):** free up to 10 GB, 1 million writes and 10 million reads a month, traffic out free. Three runs of the 25 km globe (1.3 GB) would cost nothing; the 9 km one with three runs kept (about 9 GB) would be at the edge. Above it: 1.5 cents a GB and month. **Nothing here costs money, and by place none of it is needed.** The account wasn't looked at.

## d. What it has to beat

**What best match is** was read later the same day in Open-Meteo's own program (`ForecastapiController.swift`, newest version; the running service may differ, one live answer for Delhi agreed in all hours):

- **ECMWF's 9 km model** in "remaining parts of the world": India, South-east Asia, China, Africa south of the Mediterranean's reach, South America, Australia, Mexico, and Canada outside the area of the US model HRRR.
- **ICON-EU, then ICON global** where ICON-EU reaches: Turkey, Caucasus, the Levant, North Africa's coast, western Russia.
- **Japan's MSM, then ECMWF** from 27.4 to 42.65 °N and 125 to 145 °E: Japan and Korea.
- **HRRR, then GFS** where HRRR reaches, southern Canada among it.

The table below has ECMWF's 9 km model everywhere, with the height corrected and land squares chosen the way the live service does. So it is today's answer in the first group and only a **stand-in** in the regions of Turkey, North Africa, Russia, Canada and East Asia, in part or whole.

Seventeen 00 UTC runs, every third day from 1 October to 18 November, up to 40 stations a region (`stations.csv`; 6 left out for height). In brackets the 95 % range by days in blocks of three, which are few days for such a range. "Lasting error": the average of each station's own mean error over days 1 to 5, without its sign. The last two columns are a first hint without any correction, on open days.

**Highs, °C**

|region|stations|day 1|day 3|day 5|day 7|mean error|typical lasting error of a station|AIFS alone smaller by|plain mean of the two smaller by|
|---|---|---|---|---|---|---|---|---|---|
|Arabian peninsula, North Africa|40|1.36 (1.29–1.42)|1.45 (1.40–1.50)|1.60 (1.48–1.76)|2.07 (1.94–2.22)|-0.81|1.07|21 %|21 %|
|Australia, New Zealand, Pacific|39|1.80 (1.72–1.89)|1.81 (1.68–1.96)|2.00 (1.94–2.06)|2.39 (2.23–2.56)|-1.44|1.51|-20 %|-5 %|
|Brazil|40|1.71 (1.56–1.90)|1.69 (1.59–1.80)|1.98 (1.80–2.16)|2.54 (2.14–3.02)|-0.43|0.65|10 %|13 %|
|Canada|39|1.46 (1.29–1.61)|1.75 (1.56–1.95)|2.21 (2.01–2.44)|3.24 (2.98–3.58)|-0.44|0.71|10 %|15 %|
|China, Mongolia, Korea, Japan, Taiwan|40|1.46 (1.37–1.58)|1.69 (1.57–1.81)|1.87 (1.78–1.98)|2.48 (2.25–2.73)|-0.46|0.76|3 %|9 %|
|East and southern Africa|40|1.34 (1.27–1.40)|1.54 (1.44–1.65)|1.97 (1.83–2.12)|2.69 (2.49–2.89)|-0.51|0.96|-4 %|7 %|
|India and neighbours|40|1.62 (1.51–1.75)|1.66 (1.56–1.78)|1.74 (1.62–1.88)|2.04 (1.89–2.20)|-1.16|1.31|2 %|4 %|
|Mexico, Central America, Caribbean|34|1.70 (1.54–1.86)|1.76 (1.53–1.99)|1.88 (1.74–2.04)|2.29 (2.03–2.54)|-1.32|1.39|-14 %|-2 %|
|Rest of South America|37|1.87 (1.72–2.02)|2.02 (1.92–2.14)|2.23 (2.14–2.33)|3.05 (2.77–3.37)|-0.89|1.15|14 %|14 %|
|Russia, Kazakhstan, Central Asia|40|1.20 (1.12–1.30)|1.40 (1.27–1.51)|1.87 (1.70–2.00)|2.58 (2.43–2.71)|-0.3|0.53|-5 %|6 %|
|South-east Asia|39|1.67 (1.53–1.80)|1.73 (1.63–1.84)|1.95 (1.78–2.12)|2.38 (2.23–2.55)|-1.52|1.54|-14 %|-2 %|
|Turkey, Caucasus, Iran, Iraq, Levant|40|1.33 (1.23–1.42)|1.37 (1.28–1.45)|1.67 (1.45–1.91)|2.21 (1.98–2.45)|-0.25|0.61|11 %|16 %|
|West and Central Africa|36|1.73 (1.64–1.82)|1.80 (1.73–1.86)|1.68 (1.53–1.86)|2.07 (1.93–2.23)|-1.34|1.36|-23 %|-6 %|

**Lows, °C**

|region|stations|day 1|day 3|day 5|day 7|mean error|typical lasting error of a station|AIFS alone smaller by|plain mean of the two smaller by|
|---|---|---|---|---|---|---|---|---|---|
|Arabian peninsula, North Africa|40|1.28 (1.20–1.40)|1.45 (1.36–1.56)|1.61 (1.57–1.67)|1.76 (1.69–1.82)|-0.6|0.86|-5 %|12 %|
|Australia, New Zealand, Pacific|39|1.24 (1.15–1.33)|1.26 (1.20–1.31)|1.45 (1.36–1.54)|1.56 (1.42–1.69)|0.35|0.92|-13 %|0 %|
|Brazil|40|0.98 (0.93–1.04)|1.01 (0.94–1.08)|1.19 (1.11–1.26)|1.10 (0.99–1.24)|-0.08|0.47|9 %|14 %|
|Canada|39|2.17 (2.08–2.27)|2.53 (2.27–2.74)|2.97 (2.84–3.12)|3.57 (3.25–3.91)|1.07|1.86|15 %|14 %|
|China, Mongolia, Korea, Japan, Taiwan|40|1.64 (1.52–1.78)|1.94 (1.80–2.09)|1.98 (1.78–2.19)|2.22 (2.10–2.32)|0.53|1.23|-8 %|3 %|
|East and southern Africa|40|1.24 (1.17–1.33)|1.35 (1.21–1.46)|1.65 (1.52–1.79)|2.00 (1.80–2.23)|0.12|0.77|-5 %|9 %|
|India and neighbours|40|1.28 (1.17–1.42)|1.39 (1.34–1.45)|1.53 (1.41–1.67)|1.66 (1.56–1.75)|-0.24|0.9|1 %|17 %|
|Mexico, Central America, Caribbean|34|1.28 (1.16–1.43)|1.38 (1.22–1.57)|1.53 (1.43–1.61)|1.57 (1.48–1.66)|0.34|0.98|-11 %|4 %|
|Rest of South America|37|1.51 (1.37–1.69)|1.61 (1.53–1.68)|1.65 (1.51–1.83)|2.00 (1.85–2.17)|0.39|1.0|-2 %|6 %|
|Russia, Kazakhstan, Central Asia|40|1.86 (1.71–2.03)|2.07 (1.94–2.19)|2.35 (2.09–2.57)|2.82 (2.71–2.92)|1.06|1.19|5 %|8 %|
|South-east Asia|39|0.92 (0.88–0.96)|0.98 (0.95–1.01)|1.08 (1.03–1.12)|1.05 (0.99–1.12)|-0.47|0.69|-23 %|14 %|
|Turkey, Caucasus, Iran, Iraq, Levant|40|1.65 (1.54–1.77)|1.70 (1.53–1.86)|1.93 (1.75–2.10)|2.23 (2.05–2.39)|0.07|1.01|-17 %|6 %|
|West and Central Africa|36|1.12 (1.02–1.23)|1.22 (1.13–1.32)|1.35 (1.24–1.48)|1.48 (1.39–1.57)|-0.24|0.65|11 %|14 %|

**Strongest wind of the day, m/s**

|region|stations|day 1|day 3|day 5|day 7|mean error|typical lasting error of a station|
|---|---|---|---|---|---|---|---|
|Arabian peninsula, North Africa|40|1.64 (1.50–1.78)|1.86 (1.61–2.17)|1.96 (1.81–2.12)|2.13 (1.92–2.39)|-1.08|1.6|
|Australia, New Zealand, Pacific|39|2.12 (1.98–2.26)|2.29 (2.10–2.51)|2.35 (2.24–2.46)|2.48 (2.30–2.65)|-0.11|1.83|
|Brazil|40|2.02 (1.77–2.32)|2.33 (2.16–2.51)|2.40 (2.14–2.64)|2.47 (2.17–2.83)|-2.05|2.1|
|Canada|39|1.92 (1.83–2.02)|2.09 (1.89–2.25)|2.62 (2.44–2.81)|2.68 (2.53–2.82)|-1.37|1.79|
|China, Mongolia, Korea, Japan, Taiwan|40|1.93 (1.82–2.07)|1.97 (1.75–2.15)|2.14 (1.92–2.38)|2.55 (2.26–2.86)|-1.41|1.63|
|East and southern Africa|40|2.19 (1.99–2.52)|2.31 (2.13–2.54)|2.99 (2.43–3.70)|2.79 (2.57–3.07)|-2.23|2.34|
|India and neighbours|40|1.62 (1.40–1.91)|1.68 (1.52–1.85)|1.90 (1.74–2.09)|2.28 (1.98–2.65)|-1.46|1.54|
|Mexico, Central America, Caribbean|34|1.93 (1.79–2.10)|2.01 (1.85–2.21)|2.27 (2.15–2.40)|2.62 (2.43–2.88)|-1.54|1.79|
|Rest of South America|37|2.27 (2.09–2.49)|2.40 (2.08–2.73)|2.63 (2.36–2.93)|2.84 (2.64–3.07)|-2.16|2.39|
|Russia, Kazakhstan, Central Asia|40|2.23 (2.04–2.42)|2.34 (2.10–2.55)|2.92 (2.54–3.31)|2.84 (2.47–3.17)|-2.37|2.36|
|South-east Asia|39|1.89 (1.83–1.96)|1.95 (1.87–2.03)|2.13 (2.00–2.28)|2.25 (2.17–2.36)|-1.64|1.76|
|Turkey, Caucasus, Iran, Iraq, Levant|40|1.95 (1.77–2.14)|2.12 (1.83–2.49)|2.28 (2.01–2.55)|2.54 (2.19–2.94)|-1.64|1.73|
|West and Central Africa|36|1.67 (1.47–1.89)|1.68 (1.48–1.89)|1.67 (1.60–1.73)|1.99 (1.80–2.16)|-1.39|1.43|

**What it says**

- Highs are too cool in every region. In India (-1.2 °C), South-east Asia (-1.5) and West Africa (-1.3) most of the error is of the kind that lasts.
- The AI model alone is no cure: 21 % better for highs in Arabia, 14 % better in southern South America, but 23 % worse in West Africa. So in the tropics a mix won't do it, and the correction has to.
- The strongest wind is too low by 1 to 2.4 m/s nearly everywhere. Part of that is that the largest of many airport reports is held against smooth hourly values. It must not be sold as a win.
- Rain: of the 40 stations a region, amounts on at least 60 % of the days come from 38 in Canada, 32 in southern South America, 23 in Australia and the Pacific, 5 to 11 in seven others, 3 in India's, 1 in Brazil and none in Russia's. So point 4 of the rule can't be judged in most regions with this archive, and there rain stays as it is today.

## The trial I propose: India and its neighbours

(Done the same day: `india/RESULT.md`.)

- Weak today (highs off by 1.6 °C for tomorrow, in dry weather), and 87 good stations.
- **It can prove the idea wrong.** The second model brings nearly nothing there (highs: 4 % with a plain mean), so a win can only come from the correction, and only if that carries over to kept-away stations, which are over 100 km from the next. In Turkey, with a station every 41 km and a mix that helps by itself, we would learn less.
- Recipe learned on 1 October to 27 November, committed, then the 20 days 1 to 20 December opened once.
- Turkey next, if India is won.

India's monsoon is outside these days: a win says nothing about June to September.

## Not tested

Best match itself where another model than ECMWF's is first (see d); GEFS; rain, clouds, visibility and UV; a coast term; the other half of the year; reading by place from the server in Europe, with many people at once, or when the store is slow; the live synoptic files' contents (only listed, not read); mountains above 2,500 m; Antarctica and small island states not named in `code/draw.py`.
