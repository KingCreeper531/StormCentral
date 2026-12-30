# Official warnings of every country

Shown: Germany, Norway, Finland, Iceland, Algeria, Botswana, Mexico, Costa Rica, Ecuador, Chile, New Zealand and Japan. Read, but not shown until they are compared with the issuer's own page (`compared` in `src/lib/world/sources.ts`): Uruguay, Jamaica, Paraguay, Guyana, Panama, Belize, the Dominican Republic, the Turks and Caicos Islands, Madagascar, Mauritius, Egypt, Libya, Eswatini, Cameroon, Hong Kong and Malaysia.

## Apart from the US and Canada

A warning from abroad is a `WorldWarning`, never a `WeatherAlert`. Ranks, colors, "take cover now", counts and notifications all go by the National Weather Service's names, and with a type of their own these can't get in there by mistake. They have their own address (`/api/world-warnings`), cache, map layer and switch, so `/api/alerts`, `/api/hazards` and `/api/canada-alerts` don't change. `src/lib/world/apart.test.ts` holds that: neither those feeds nor what checks for notifications, on a page, on our server or in the Android app, has anything of `lib/world`. No page's first load goes over its limit for it.

Germany was on the map before this, by a rank next to the NWS's (`parseDwd` in `feeds/hazards.ts`). Pages don't ask for that list any more; it's still answered for pages that were opened before. One country has one source.

## From the source to the page

1. **An entry for each source** (`sources.ts`): countries, addresses, how often its terms let us ask, from when its list counts as late, limits, its levels, which regions its codes mean, credit line and conditions, and the day it was compared with the issuer's own page. One without that day isn't shown. A new country is an entry, a small real sample and a test.
2. **Asked once for everybody**, on our server only, one source after the other and spread over the interval, and only while somebody looks. Each has a limit on bytes (counted after unpacking, while they come), time and number of messages. A list is remembered ("changed since?") only once it could be read, and after one that couldn't, its server is left alone for as long as it said (`Expires`). What isn't loaded after 50 seconds counts as missing and comes the next time.
3. **Read in a process of its own** (`server/world/helper.ts`) with a limit on memory, less claim to the processor than the app, and an end when it takes too long. (Node's limit on a thread's memory didn't hold when it was tried.) Whatever a file does there, the app and the US and Canadian warnings go on. The CAP reader looks for the tags it knows, as Canada's does, and never expands an entity from a file, so an XML bomb is only text. A file with a DOCTYPE is refused.
4. **Kept or left out:** only status Actual, scope Public. Cancel and Update take away what their references name, also when that comes later; what has expired goes, by the corrected time (`true-time.ts`). One without an end stays only while the issuer's list names it; where that list also keeps what's over, for 48 hours. After that the list counts as incomplete, unless the service has since sent another of the same kind (its own name and codes) for part of the same area, with an end that can be used and lies after the old one's beginning: assumed, not said, is that a service which has spoken again about the same weather there doesn't mean the old one any more (Mexico's cold front of Dec 27, whose end lay in August). An end before the beginning is said to be unclear, never corrected. A message marked as a test that withdraws a real one leaves that one standing, with "It may have been withdrawn". AllClear isn't a warning. Iceland marks everything AllClear, also what's new or goes on: there the mark says nothing.
   **What we had stays** (`server/world/stay.ts`) when a new list can only be read in part, or after a restart: until it ends, a message that was read cancels or replaces it, or a list that was read whole doesn't have it any more. Without a usable end at most 48 hours after the last list that named it. The country counts as incomplete meanwhile. Whom a message took back stays taken back for as long as the list names it, also over a restart.
   - In a list of what holds now, one whose address is gone stays only if a file is missing that came into the list since, for that may be its successor; it's told as "may have been withdrawn". In Germany's one archive nobody can tell which file is broken: there all stay, told so.
   - "May have been withdrawn" is also said when a later update or cancellation for the same places and danger names only messages we never had (an update: not in a list of what holds now).
   - A list that suddenly has no entry at all (Iceland's on Dec 29, 2026, with a snowstorm out): what we had stays for three hours after the last one that had any, told as "may have been withdrawn"; the country is "quiet", and the kept list isn't touched.
   - In Japan the last state of an office stays until its next file is read; after a start all are read anew. Hong Kong and Malaysia (not shown) have none of this yet.
   **Files that didn't come** are asked for again after 20 seconds, one minute and two more, those alone and one after the other (the first that keeps us waiting ends the turn), and again from the start when one came; else with each round. That look yields to every country's round. In a round they're all asked for as long as they come, and once one kept us waiting for two turns of three. No pause is longer than a round, but where a server says "too many requests": then as long as it wants, an hour at the most. A round is over after 75 seconds, with what was read by then. A file in whose place something unusable came eight times (Mexico's error pages) is left alone for half an hour; one its server doesn't have is only asked for with the rounds.
   **Known, and left as it is:** an office of Japan's whose newest file doesn't answer isn't told by the next older one; a clock that is hours wrong at the first question loses the kept lists; of one warning replaced by two, of which only one came, the other's part isn't told; an open page doesn't ask sooner while its country is incomplete; 1,500 messages of Germany's at once need more than the reader's 256 MB; that a message only had a doubt put on it isn't remembered over a restart.
5. **Asked by many:** a place's question is answered in the app itself, beside the US's. So the country is looked up by bands of latitude, a warning's corners only where its box is near, and there's a limit on corners (40,000 for one warning, 600,000 for a source; what's over it is listed without a shape). The map's answer is made once every five seconds for everybody. Places are answered one after the other, with as long a rest after each as it took, and whatever else came in goes between two of them (`wait.test.ts` holds that, at 250 ms of the app's own work). 200 places at once: the US list beside them took 0.5 s at most (20 ms alone; two cores, Dec 28, 2026).
6. **Kept over a restart** (`server/world/kept-lists.ts`): each version of the app is one, several a day. The reader's process writes every country's last good list into one file beside the releases (`keepDir`), at once when a list says something new, mere new times once a minute, and what is left when the process ends, and gives them back when the first one looks after a start. Until its source has answered such a list is told as an old one, with its age, however new it is: never "none". After a day it's of no use. A file that is damaged, another format's (`FORMAT`), from the future or too big counts as none. Nothing from abroad rings, kept or new.
7. **Areas:** see below. Thinned once for the map, and sent in packs that never change (`hazard-packs.ts`).

## Japan

Not CAP but its own XML (`lib/world/jma.ts`, `server/world/japan.ts`). Its lists name files, and each file is how things stand for one danger at one of 58 offices, town by town: the newest one of each counts, and what it doesn't name is over. The kinds are VPWW55 to 61, new since May 2026; the older VPWW53 and 54 don't know the fourth level (危険警報) and end around 2028.

- At the start, and after more than some ten hours without a look, the list of the last week is read (3.8 MB, only looked through for addresses), and some 200 files. After that the short list every three minutes, and what's new in it. A warning whose last file is older than a week would be missed right after a start: on Dec 28, 2026 there was none.
- A file that can't be had or read leaves what was known, and the country counts as "partial" until it's there. A drill (訓練) or a test (試験) is passed over. One taken back (取消) leaves the last with "It may have been withdrawn" until the next file. No real one of these three was seen yet: their tests are real files with that one word changed.
- Names in English and Spanish are the agency's own, from its dictionary, and so are the towns' in English. Its sentence is there in Japanese only: it stands as that, marked, in the open warning and under one that leads. No times of an end: it gives none.
- Shapes: the agency's outlines of the towns, thinned to 150 m, and those of one warning put together without the borders between them (`scripts/japan-areas.mjs`, `server/world/japan-areas.ts`). When it splits a town, the script has to run again; until then that part is told as one we can't draw.
- Colors as on its own page for other languages. Its gravest is nearly black: on dark ground (the dark map, the pictures from space, a dark land color) such a color gets a light edge and wash. The levels that lead a page have the strongest wash. Everything from abroad lies under the US's and Canada's warnings; where both are, a tap opens the US's, whose panel says that there's another. Its danger warnings and emergency warnings lead a place's page.
- Not here: warnings of rivers (指定河川洪水予報), tsunamis and volcanoes, which are other files.

## Hong Kong and Malaysia

Lists in JSON, without shapes or codes (`lib/world/plain.ts`, `shapeless` in the entry). Neither is ever drawn.

- **Hong Kong:** its warnings are for the whole territory, unless the text names a part (frost, floods in the northern New Territories), so each stands on the page of every place there. An empty answer is what it gives on a quiet day. Black rainstorms and signals from No. 8 on lead. The announcement before signal No. 8 stands only among the texts, and counts too. Not shown yet: none was out on Dec 28, 2026, and it's tested by the examples in its own documentation.
- **Malaysia:** which districts, only the text says, and we don't guess: they stand under "Somewhere in the country: read in the text where", and a place without a shape is never told "none" while one is out. Its times have no zone; they are Malaysia's (one was issued "06:00" and was there at 22:11 UTC). Not shown yet: its own page wasn't reachable to compare.

## Two kinds of area

- **Drawn by the issuer** (CAP polygon or circle): exactly that shape, with a bold line like a storm-based warning's here. The open warning says "Warned area drawn by {issuer}".
- **Named regions** (EMMA_ID, NUTS, provinces): the official outlines of those regions, as a light wash with a thin edge. The open warning says "For the whole region {name}".

A region is never made into something that looks like a storm's shape. A shape that lies outside its country's surroundings or has no area isn't drawn; one that crosses itself is, as it was sent. A warning without a shape is listed with its region's name, and the country counts as "partial".

## What a place says

**They don't wait for the National Weather Service.** On a day it takes our question and says nothing, that would be 20 seconds. Where it surely doesn't warn (`farFromUS` in `feeds/alerts.ts`, by the place alone, held against its own answers) it isn't asked at all. In Mexico, Central America and Ecuador, off whose coasts it warns ships, it's asked as well, and what the country has out already stands under "Checking warnings"; that nothing is out waits for it. Canada's list is asked for at once by the place's time zone, on the same terms. A place in the US asks nobody abroad.

One question to our server, with the place. **Who is asked:** the sources of all countries within 10 km (off every coast the nearest land's, up to 200 km), and besides them whoever has a warning that holds there. The issuer's shapes decide, not our outlines, which lack small islands and are some hundred meters off. A place within 3 km of a border can be in either country (`home`). **Who is inside:** by the shape as it was drawn, which only our server has; the map's is thinned by up to 100 m. 200 m outside still count as inside.

| the lists that count | with nothing for the place |
| --- | --- |
| all new and whole | No **weather** warning from {issuer} here right now. In the same bold words, what else is warned of there that we don't read (`leavesOut`): Japan's rivers, tsunamis and volcanoes, New Zealand's sea, Germany's and Norway's floods; "other warnings of the same service" wherever we can't tell whether its list holds all it warns of (Iceland's office has a second list, "geo", empty when looked at). A phone's closed bar says the same |
| some couldn't be read, or ended without a word | We may be missing a warning here: not all could be read |
| some have no shape | Some warnings of {issuer} can't be placed. There may be one here |
| still on its way (the server has just started) | Getting the warnings of {issuer}. There may be some. "We can't get them" is only said after a refusal, or when three minutes brought nothing; the page asks again every 8 seconds until then |
| old, silent, quiet for 30 days | how old, or that we can't get them |
| an empty list | that it's empty, and that this doesn't mean there are none. Not "none": Iceland's was empty for a while on Dec 29, 2026, while a snowstorm warning sent the day before was out. Only a list known to be made anew each time may say so (`quietDays: null`) |
| one country of two is none of ours | We can't tell which country's warnings count here |
| none of ours | We don't get this country's official warnings. There may be some |

`server/world/places.test.ts` has 77 towns on coasts, islands and borders.

**The apps.** Android's has no server and the desktop's doesn't gather these: both ask our website. While an answer can't be had, there or on the website itself, Radar draws Germany's by the old way (`OLD_GERMANY` in `hooks/queries.ts`), as it did before; `/api/hazards` keeps them for versions that are installed already. The maps without the layer of other countries' warnings (Daily's, Professional's, on air) always have Germany's by the old way, and none of the others'. An answer of a form the app doesn't know, from a server of later days, counts as none (`sound` in `hooks/use-world-warnings.ts`).

## Language

The danger, the level, how sure, how soon and what to do come from codes, in our own phrases (English and Spanish, by hand). A code without a phrase shows the issuer's own word, marked with its language. The issuer's text is one tap away in all its languages, with `lang` set, as plain text. Nothing is translated by a machine.

## Levels

Each country's own color and word. Only where its entry has a rule (`leadsFrom`: Germany's red and violet, Japan's danger and emergency warnings) does a warning stand first on a place's page, in the issuer's words. New Zealand's and Japan's keep their own names as titles (`ownTitle`), for they send watches and advisories too. Under our title, Norway's show the more exact name of the same message (`exactName`: "Storm" where the event is "Kuling"), each language its own; danger and level go by the event. Within a country its own order sorts (`world/order.ts`), on the map as in every list: by the level, and between two of one level, or where the country gives none (Ecuador, Mexico), by the severity its issuer put in the message, which is never shown as a level. The graver one also comes first when it hasn't begun; but what holds already never vanishes behind one still to come (`foremost`): it has a line right under that one, in the bar over the map and on the phone's closed sheet as well. Where the bar has the graver one, the sheet under it has only a name, that of the one that holds: in large letters it would cover the bar's line. With two that don't lead, the sheet has both, in large letters without their times. One that may have been withdrawn is "Maybe withdrawn", never "already in effect". Where the list is old, that is said with them, after both; not of one that is only minutes old while our server has just started. Between countries at a border, the time does. No danger from abroad leads a page as "take cover now" by our own judgment. Angler and UAV call no hour good that one of orange or worse covers (`hooks/use-abroad-outdoors.ts`; without a level, whatever its issuer doesn't call minor or moderate), unless it is about heat, cold, fog, drought, air, fire or avalanches, and none under a warning of a thunderstorm, tornado, tsunami or cyclone of any level (`lib/abroad-hours.ts`): it goes through the same rule as the US's (`lib/warned-hours.ts`). While the country's list isn't here, can't be had, is old or lacks some, no hour is called good either, but "Checking warnings", "We can't check warnings right now" or "Some warnings may be missing"; a neighbor's list doesn't count for that where the place's country is known. Where nobody's are in our lists, or a list says little (New Zealand's), the hours stay as the forecast has them, under the words that say so. When the forecast fails, the warnings stand above that word all the same. A notification of good hours (custom alerts) asks for no list from abroad: it says that official warnings there weren't checked; and where a page has just had the list anyway, it leaves out the hours a counting warning covers.

## Notifications

None. The settings say so for each saved place abroad. A country gets them after weeks of comparing, one by one.

## Not settled

- A place in the US near Mexico: the US pages stay as they are, so Mexico's warnings show on the map there and not on the page.
- Germany's terms: a changed warning must not carry the DWD's name. Its text is shown unchanged; its shapes lose the corners a map can't show (up to 100 m), and the credit says "modified".
- The three services that send practice alarms marked as real (Barbados, Antigua, Anguilla) stay out.

## Compared

**Germany, Dec 28, 2026, 20:32 UTC**, with the file behind the DWD's own warning page and with its map service (`Warnungen_Gemeinden_vereinigt`). The page's 19 groups of event, level, beginning and end were all here, and no other. Of 1,882 points on a grid of 0.05 degrees that lie in a warning by either, 9 lay in only one of the two. Missing here were the shapes of the eight warnings for the coast, which come by a number only. Since Dec 29 they have them: the service's own outlines of its 8 coast and sea areas and 23 lakes (`scripts/german-areas.mjs`), so that wind at sea is no "there may be one here" in Frankfurt. A number we don't know is still listed by name.

**Norway, the same evening**, with MET Norway's own JSON list, not with its page (this wasn't reachable): 39 of 39 by id, level, beginning and end, the 40th was cancelled. On a grid over the whole area 1,490 points in both, 2 only there.

**Ecuador, Costa Rica and Botswana, Dec 28, 2026, 20:56 UTC**, with the WMO's Severe Weather Information Centre, not with the services' own pages: 7 of 7, 1 of 1 and 2 of 2, with the same ends. Areas and levels weren't compared (they send no level). The 12 others had none out in either, which proves nothing yet: they stay hidden until one has.

**Mexico, Chile, Algeria, New Zealand, Iceland and Finland, Dec 28, 2026, 21:05 to 21:10 UTC**, with the same: Mexico 1 of 1, Chile 8 of 8, Algeria 23 of 23, New Zealand 1 of 1, Iceland 1 of 1, Finland 4 of 4, by id. Mexico's second one, with an end in August that is a mistake, and two of Finland's six for the sea aren't in the WMO's list; they are in the service's own.

**Japan, Dec 28, 2026, 22:01 UTC**, not with the agency's page (www.jma.go.jp wasn't reachable), but with its other, older bulletins (VPWW54), which it still sends beside the new ones and which we don't use: 1,026 of 1,026 pairs of town and advisory, and no other. And by place: of the 1,805 towns' middles, each asked for all 11 kinds, 1,026 lay in our shapes and 18,829 outside, all as those bulletins say. Everything out that evening was an advisory. The higher levels were only read from files of the days before (heavy snow, snowstorm, high waves, and a storm surge at Nemuro through levels 2, 3, 4 and its end); none of the fifth.

After a change to `src/lib/world` or `gather.ts` the reader has to be built anew: `node scripts/build-world-worker.mjs` (`npm ci` does it, `next build` doesn't).

`research/world-warnings/look.ts` prints what the app would show of a country, for the next comparison.
