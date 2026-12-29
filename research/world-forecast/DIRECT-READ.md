# One place, read straight from the public store

29 December 2026. How a forecast for one place can be had without Open-Meteo's live service, so that the page still has one when that service refuses. Measured, not built into the app.

## The terms, read today

**The store** (`openmeteo` on AWS, paid for by Amazon's open data program):
- "License: CC-BY 4.0" (its entry in Amazon's list), "CC-BY-4.0" (its README).
- Open-Meteo's price page on that license: "While you are permitted to utilise and distribute the data, including for commercial purposes, attribution is a requirement under this licence."
- It is meant to be read in pieces: "OM-Files are cloud-native and can be accessed directly from S3. Thanks to small chunk sizes, users can retrieve only the data they need—without downloading the entire file." And of the layout used here: "Designed for granular access to individual model runs". For more than the free service gives, the README itself points to the store: "If you require an extensive amount of weather data through an API daily".
- No promise: "Open-Meteo does not guarantee the accuracy, completeness, or uninterrupted provision of the data products".
- No limit on requests is named on these pages. Amazon's own page about the program is refused here and wasn't read.

**The live service** is another matter:
- "Less than 10'000 API calls per day, 5'000 per hour and 600 per minute. You may only use the free API services for non-commercial purposes."
- "We reserve the right to block applications and IP addresses that misuse our service without prior notice."
- Non-commercial, in their examples: "Private or non-profit websites or apps that do not have subscriptions or advertising."

So reading the store isn't a way around a refusal: it is the other, separate offer. But when the live service refuses us for too many calls, the calls have to get fewer all the same.

**The reader's license is a catch.** The programs that read this file format (Python, Rust, the C code, the npm packages) are GPL-2.0-only. The newest TypeScript wrapper's repository says MIT, but the npm package used here says GPL-2.0-only and its README points to the GPL code inside. This repository is MIT. So the reader should be **a small program of its own on the server**, under its own license in its own folder, asked over HTTP, and never bundled into the website, the desktop app or the phone apps. That is a cautious reading, not legal advice.

## The way

1. Ask `data_run/<model>/latest.json` for the newest finished run, at most every 10 minutes for everybody together.
2. Turn the place into a grid square. ECMWF's 9 km grid has rows of different length (`code/place200.mjs`, checked against the Python reader). Take a land square: the nearest one if it is land and within 100 m of the place's height, else the one around it nearest in height.
3. Read that square from each file: one file for each field, all hours at once.
4. Move the temperature to the place's height, 0.65 °C per 100 m.

Runs of 06 and 18 UTC end after 144 hours. For days 7 and later the last run of 00 or 12 UTC is read too, which doubles the requests.

## Measured

200 different places on all continents in one minute, one every 0.3 seconds. Nine fields of ECMWF's 9 km model (temperature, dew point, wind in two parts, gusts, rain, clouds, snow, visibility) and UV from GFS. One Node program, on this machine; where that is, isn't known.

| | |
|---|---|
| Answered | 200 of 200, none refused |
| Time | half within 0.19 s, 95 % within 0.35 s, slowest 0.55 s |
| The very first place after a start | 0.8 s |
| A place | 20 requests, 7 KB |
| Processor | 21 ms a place |
| Memory of the program | 190 MB |

20 places by the two readers: 30,200 values, all the same.

## The rules for using it

- **Only when needed:** after the live service has refused or not answered. Not as well as it.
- **Once for a place and run.** A place is rounded to its grid square. A run is new every six hours, so more often brings nothing. Ten thousand places a day at four runs would be about 800,000 requests and 280 MB.
- **At most 200 places a minute**, which is what was measured. Above that the oldest answer is given.
- **Stop at a refusal:** after a 403, 429 or 503 wait 1 minute, then 2, 4, up to 30, for everybody together.
- **The last answer is kept** for each place and given when the store fails too, with its time. After 24 hours it isn't shown as a forecast any more.
- **Credit next to the data:** "Weather data by Open-Meteo.com" with its link and the license, ECMWF and NOAA by name, and that it was changed.
- **In words for people:** made from the weather services' own models, with their names. "Ours" is only what is corrected and mixed here.

## What is different for people when it stands in

It is one model, not best match. In the US, Canada, Japan and much of Europe best match has finer models for the first two days, so there it is coarser. Not in it: the chance of rain in % (it comes from ensembles; amounts are there), the weather symbol (has to be made from rain, snow, clouds; thunder isn't in it), sunrise and sunset (to be calculated). The hours already over are missing from a run that began later than midnight.

## Not tested

From the server in Europe (the store is in the western US, so every request takes longer there, and two in a row are needed for each field); more than 200 places a minute; a day on which the store is slow or down; how often the live service refuses; the reader as a program of its own.
