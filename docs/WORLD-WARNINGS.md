# Official warnings of every country

The plan. What is built so far: the types (`src/lib/world/types.ts`) and what may be said of a country (`src/lib/world/tells.ts`). No source is in yet.

## Apart from the US and Canada

A warning from abroad is a `WorldWarning`, never a `WeatherAlert`. Ranks, colors, "take cover now", counts and notifications all go by the National Weather Service's names, and with a type of their own these can't get in there by mistake. They have their own address (`/api/world-warnings`), cache, map layer and switch, so `/api/alerts`, `/api/hazards` and `/api/canada-alerts` don't change. Tests hold that: the answers of those three for kept samples are compared byte for byte, nothing in `lib/alerting`, `lib/push` or the Android checks may import `lib/world`, and no page's first load grows.

Germany has been on the map since before this, straight from the DWD (`feeds/hazards.ts`), and by a rank next to the NWS's. It moves over as one of these countries once both ways have been compared. Until then no other source may bring Germany's a second time.

## From the source to the page

1. **An entry for each source** (`sources.ts`): countries, addresses, how often its terms let us ask, from when its list counts as late, limits, its levels, which regions its codes mean, credit line and conditions, and the day it was compared with the issuer's own page. One without that day isn't shown. A new country is an entry, a small real sample and a test.
2. **Asked once for everybody**, on our server only, one source after the other and spread over the interval, and only while somebody looks. Each has a limit on bytes (counted after unpacking, while they come), time and number of messages.
3. **Read in a worker thread** with its own memory limit, stopped when it takes too long. Whatever a file does there, the app and the US and Canadian warnings go on. The CAP reader looks for the tags it knows, as Canada's does, and never expands an entity from a file, so an XML bomb is only text. A file with a DOCTYPE is refused.
4. **Kept or left out:** only status Actual, scope Public. Cancel and Update take away what their references name, also when that comes later; what has expired goes, by the corrected time (`true-time.ts`). One without an end stays only while the issuer's list names it. AllClear isn't a warning.
5. **Areas:** see below. Simplified once, kept by what they are, and sent in packs that never change (`hazard-packs.ts`).

## Two kinds of area

- **Drawn by the issuer** (CAP polygon or circle): exactly that shape, with a bold line like a storm-based warning's here. The open warning says "Warned area drawn by {issuer}".
- **Named regions** (EMMA_ID, NUTS, provinces): the official outlines of those regions, as a light wash with a thin edge. The open warning says "For the whole region {name}".

A region is never made into something that looks like a storm's shape. A shape that crosses itself, lies outside its country's surroundings or has no area isn't drawn. A warning without a shape is listed with its region's name, and the country counts as "partial".

## What a place says

One question to our server, with the place: which country it's in, which others are within 10 km, what holds there, and what `tellsOf` says of each. A neighbour's warning counts where its area holds the place. The words follow from that:

| `tellsOf` | with nothing for the place |
| --- | --- |
| whole | No warnings from {issuer} for {place}, as of {time} |
| partial | Some of {country}'s warnings can't be shown here |
| old | {country}'s warnings as of {time}; there may be newer ones |
| silent | We can't get {country}'s warnings right now |
| without | We don't have warnings for this country |

The same goes for the page of all countries: which are in, from whom, how fresh, drawn or by region, and what's missing.

## Language

The danger, the level, how sure, how soon and what to do come from codes, in our own phrases (English and Spanish, by hand). A code without a phrase shows the issuer's own word, marked with its language. The issuer's text is one tap away in all its languages, with `lang` set, as plain text. Nothing is translated by a machine.

## Levels

Each country's own color and word. Within a country its own order sorts; between countries at a border, the time does. No danger from abroad leads a page as "take cover now" by our own judgment.

## Notifications

None. The settings say so for each saved place abroad. A country gets them after weeks of comparing, one by one.

## Not settled

- A place in the US near Mexico: the US pages stay as they are, so Mexico's warnings show on the map there and not on the page.
- Whether the sources' terms allow keeping and simplifying their shapes: to be read for each before it goes in.
