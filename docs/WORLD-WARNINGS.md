# Official warnings of every country

Shown: Germany, Norway, Finland, Iceland, Algeria, Botswana, Mexico, Costa Rica, Ecuador, Chile and New Zealand. Read, but not shown until they are compared with the issuer's own page (`compared` in `src/lib/world/sources.ts`): Uruguay, Jamaica, Paraguay, Guyana, Panama, Belize, the Dominican Republic, the Turks and Caicos Islands, Madagascar, Mauritius, Egypt, Libya, Eswatini and Cameroon. Every source that was looked at, with its terms: `research/world-warnings/SOURCES.md`.

## Apart from the US and Canada

A warning from abroad is a `WorldWarning`, never a `WeatherAlert`. Ranks, colors, "take cover now", counts and notifications all go by the National Weather Service's names, and with a type of their own these can't get in there by mistake. They have their own address (`/api/world-warnings`), cache, map layer and switch, so `/api/alerts`, `/api/hazards` and `/api/canada-alerts` don't change. `src/lib/world/apart.test.ts` holds that: neither those feeds nor what checks for notifications, on a page, on our server or in the Android app, has anything of `lib/world`. No page's first load goes over its limit for it.

Germany was on the map before this, by a rank next to the NWS's (`parseDwd` in `feeds/hazards.ts`). Pages don't ask for that list any more; it's still answered for pages that were opened before. One country has one source.

## From the source to the page

1. **An entry for each source** (`sources.ts`): countries, addresses, how often its terms let us ask, from when its list counts as late, limits, its levels, which regions its codes mean, credit line and conditions, and the day it was compared with the issuer's own page. One without that day isn't shown. A new country is an entry, a small real sample and a test.
2. **Asked once for everybody**, on our server only, one source after the other and spread over the interval, and only while somebody looks. Each has a limit on bytes (counted after unpacking, while they come), time and number of messages. A list is remembered ("changed since?") only once it could be read, and after one that couldn't, its server is left alone for as long as it said (`Expires`). What isn't loaded after 50 seconds counts as missing and comes the next time.
3. **Read in a process of its own** (`server/world/helper.ts`) with a limit on memory, less claim to the processor than the app, and an end when it takes too long. (Node's limit on a thread's memory didn't hold when it was tried.) Whatever a file does there, the app and the US and Canadian warnings go on. The CAP reader looks for the tags it knows, as Canada's does, and never expands an entity from a file, so an XML bomb is only text. A file with a DOCTYPE is refused.
4. **Kept or left out:** only status Actual, scope Public. Cancel and Update take away what their references name, also when that comes later; what has expired goes, by the corrected time (`true-time.ts`). One without an end stays only while the issuer's list names it; where that list also keeps what's over, for 48 hours. An end before the beginning is said to be unclear, never corrected. A message marked as a test that withdraws a real one leaves that one standing, with "It may have been withdrawn". AllClear isn't a warning.
5. **Asked by many:** a place's question is answered in the app itself, beside the US's. So the country is looked up by bands of latitude, a warning's corners only where its box is near, and there's a limit on corners (40,000 for one warning, 600,000 for a source; what's over it is listed without a shape). The map's answer is made once every five seconds for everybody. Places are answered one after the other, and whatever else came in goes between two of them (`wait.test.ts` holds that). 200 places at once: the US list beside them took 0.5 s at most (20 ms alone; two cores, Dec 28, 2026).
6. **Areas:** see below. Thinned once for the map, and sent in packs that never change (`hazard-packs.ts`).

## Two kinds of area

- **Drawn by the issuer** (CAP polygon or circle): exactly that shape, with a bold line like a storm-based warning's here. The open warning says "Warned area drawn by {issuer}".
- **Named regions** (EMMA_ID, NUTS, provinces): the official outlines of those regions, as a light wash with a thin edge. The open warning says "For the whole region {name}".

A region is never made into something that looks like a storm's shape. A shape that lies outside its country's surroundings or has no area isn't drawn; one that crosses itself is, as it was sent. A warning without a shape is listed with its region's name, and the country counts as "partial".

## What a place says

One question to our server, with the place. **Who is asked:** the sources of all countries within 10 km (off every coast the nearest land's, up to 200 km), and besides them whoever has a warning that holds there. The issuer's shapes decide, not our outlines, which lack small islands and are some hundred meters off. A place within 3 km of a border can be in either country (`home`). **Who is inside:** by the shape as it was drawn, which only our server has; the map's is thinned by up to 100 m. 200 m outside still count as inside.

| the lists that count | with nothing for the place |
| --- | --- |
| all new and whole | No warning from the weather service of {country} here right now |
| some couldn't be read, or ended without a word | We may be missing a warning here: not all could be read |
| some have no shape | Some warnings of {issuer} can't be placed. There may be one here |
| old, silent, quiet for 30 days | how old, or that we can't get them |
| one country of two is none of ours | We can't tell which country's warnings count here |
| none of ours | We don't get this country's official warnings. There may be some |

`server/world/places.test.ts` has 69 towns on coasts, islands and borders.

**The apps.** Android's has no server and the desktop's doesn't gather these: both ask our website. While an answer can't be had, there or on the website itself, Radar draws Germany's by the old way (`OLD_GERMANY` in `hooks/radar-queries.ts`), as it did before; `/api/hazards` keeps them for versions that are installed already.

## Language

The danger, the level, how sure, how soon and what to do come from codes, in our own phrases (English and Spanish, by hand). A code without a phrase shows the issuer's own word, marked with its language. The issuer's text is one tap away in all its languages, with `lang` set, as plain text. Nothing is translated by a machine.

## Levels

Each country's own color and word. Only where its entry has a rule (`leadsFrom`: Germany's red and violet) does a warning stand first on a place's page, in the issuer's words. New Zealand's keep their own headline as the title (`ownTitle`), for it sends watches too. Within a country its own order sorts; between countries at a border, the time does. No danger from abroad leads a page as "take cover now" by our own judgment.

## Notifications

None. The settings say so for each saved place abroad. A country gets them after weeks of comparing, one by one.

## Not settled

- A place in the US near Mexico: the US pages stay as they are, so Mexico's warnings show on the map there and not on the page.
- Germany's terms: a changed warning must not carry the DWD's name. Its text is shown unchanged; its shapes lose the corners a map can't show (up to 100 m), and the credit says "modified".
- The three services that send practice alarms marked as real (Barbados, Antigua, Anguilla) stay out.

## Compared

**Germany, Dec 28, 2026, 20:32 UTC**, with the file behind the DWD's own warning page and with its map service (`Warnungen_Gemeinden_vereinigt`). The page's 19 groups of event, level, beginning and end were all here, and no other. Of 1,882 points on a grid of 0.05 degrees that lie in a warning by either, 9 lay in only one of the two. Missing here: the shapes of the eight warnings for the coast, which come by a number only; they're listed by name.

**Norway, the same evening**, with MET Norway's own JSON list, not with its page (this wasn't reachable): 39 of 39 by id, level, beginning and end, the 40th was cancelled. On a grid over the whole area 1,490 points in both, 2 only there.

**Ecuador, Costa Rica and Botswana, Dec 28, 2026, 20:56 UTC**, with the WMO's Severe Weather Information Centre, not with the services' own pages: 7 of 7, 1 of 1 and 2 of 2, with the same ends. Areas and levels weren't compared (they send no level). The 12 others had none out in either, which proves nothing yet: they stay hidden until one has.

**Mexico, Chile, Algeria, New Zealand, Iceland and Finland, Dec 28, 2026, 21:05 to 21:10 UTC**, with the same: Mexico 1 of 1, Chile 8 of 8, Algeria 23 of 23, New Zealand 1 of 1, Iceland 1 of 1, Finland 4 of 4, by id. Mexico's second one, with an end in August that is a mistake, and two of Finland's six for the sea aren't in the WMO's list; they are in the service's own.

After a change to `src/lib/world` or `gather.ts` the reader has to be built anew: `node scripts/build-world-worker.mjs` (`npm ci` does it, `next build` doesn't).

`research/world-warnings/look.ts` prints what the app would show of a country, for the next comparison.
