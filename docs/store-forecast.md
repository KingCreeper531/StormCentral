# A forecast from Open-Meteo's public store

For places outside the US, when Open-Meteo's own service refuses somebody or doesn't answer. **Not in use yet:** the program below isn't installed anywhere, and what it needs hasn't been measured.

## The program

[Open-Meteo](https://github.com/open-meteo/open-meteo), the server its makers run and publish, as they publish it: nothing of it is changed, copied into this repository, or part of the website or the apps. With `REMOTE_DATA_DIRECTORY` set it reads from their public store the small pieces a question needs, and keeps them in one cache file. It answers like their service, "best match" included, so the app reads both in the same way.

- **Its license** is AGPL-3.0. Their guide: "Self-hosting is available for non-commercial and commercial use." Whoever changes the program and lets others use it over a network has to give out the changed source. We don't change it. This is our reading, not legal advice.
- **The data** is CC BY 4.0: a link to Open-Meteo and the license, and what was changed. The page's credit line says so with this forecast too.
- **No promise:** "Open-Meteo does not guarantee the accuracy, completeness, or uninterrupted provision of the data products."

## How it would be set up

Their package for Ubuntu 24.04 (`openmeteo-api`), pinned to one version with its checksum, not a package source that updates itself. Settings:

```ini
REMOTE_DATA_DIRECTORY=https://openmeteo.s3.amazonaws.com/data/
CACHE_SIZE=4GB
API_BIND=127.0.0.1:8095
```

It must not be open to the internet. The app finds it at `STORE_FORECAST_SERVER` and uses it when `NEXT_PUBLIC_STORE_FORECAST=on`.

**Before it is installed anywhere** it has to be measured under a hard limit of 1 GB of memory without swap, with several places at once: their guide asks for at least 8 GB, which is for a public service with many users. If it is killed or gets too slow, it isn't used.

## What ours does

`src/lib/server/store-forecast.ts` asks it, with these limits: each place (rounded to about a kilometer) once in half an hour; 20 places at a time and 200 a minute; 12 seconds for an answer; after a failure nothing for 1, 2, 4, 8, 16, then 30 minutes; no answer that lacks a temperature in the next 24 hours. The last answer is kept in memory for up to 12 hours, and the page says from when it is once that is over an hour ago. Otherwise `GET /api/store-forecast` answers 503, "This can't be had right now", and the page gives Open-Meteo's own reason.
