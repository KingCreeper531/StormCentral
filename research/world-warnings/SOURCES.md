# Official weather warnings of the world: who publishes openly, checked Dec 28, 2026 (two looks each)


## europe

### MeteoAlarm country feeds (EUMETNET) — maybe
Countries: 38 or 39 countries. EUMETNET's own page, opened today, says 38 national services; the finder counted 39 countries and 44 services. Count the feeds in the live index before writing any number in the app.
Feed: https://feeds.meteoalarm.org/feeds/meteoalarm-legacy-atom-<country>. Index: https://feeds.meteoalarm.org/ . Developers report that the feeds send no gzip and no ETag, and that Germany's alone is 3.6 MB. Fetch them on our server, never from phones.
Why: Lowered from yes, for two reasons. The terms are not one of them. (1) The feed is not proven alive today: this network refuses feeds.meteoalarm.org and www.meteoalarm.org. The newest sign of life I found is a developer's comparison run merged Dec 23, 2026 (github.com/JannikHerter/openwebmap/pull/709). (2) Most countries send only area codes. A developer's live check of Oct 28 (github.com/mastermc0/meteoalarmapi/issues/20) found that of 17 feeds with warnings only France, Norway, the UK, Switzerland and Sweden sent outlines. Spain sent only EMMA_ID codes, Romania and North Macedonia only NUTS3 codes, and Croatia used codes missing from the outline file. TERMS: they hold up in two searches of the official page (https://www.meteoalarm.org/en/live/page/terms-and-conditions), but I read excerpts, not the opened page: 'All Information on the MeteoAlarm Website may be used and redistributed under terms equivalent to the Creative Commons Attribution 4.0 International License (CC BY 4.0)'. Conditions: a changed version only together with the unchanged original, the time of issue, the source name, a fixed disclaimer, a link, and a delay under 5 minutes on average and never over 10. A translation is not mentioned in any excerpt; 'translation beside the original is allowed' is our reading. CANCELLED: cancelled warnings are not in the feed, the old one simply disappears (Redistribution Hub excerpt).
In plain words: Still the best single source for Europe, and the text of the warnings may be shown. Two things are missing: one live look at every feed, and permission to use the outlines. Until then many warnings could only be shown as a list with place names, not as areas on the map.
Hosts: feeds.meteoalarm.org, www.meteoalarm.org, meteoalarm.org

### MeteoAlarm geocodes (outlines for EMMA_ID codes) — maybe
Countries: The MeteoAlarm countries, with gaps: a developer counted 2,019 areas in 30 countries (Nov 28, 2026)
Feed: New since the finder's report: a developer names the file MeteoAlarm_Geocodes_2026_11_13.json (about 30 MB), and another says it comes from gitlab.com/meteoalarm-pm-group/documents, with a new dated file name for every version. So an address fixed in the code goes stale. Not opened by me.
Why: Treat as no until EUMETNET says yes in writing. The terms call downloadable data 'Content' that 'is owned by EUMETNET'; the open licence covers only the warnings ('Information'). Three other projects read it the same way and left the outlines out or switched off. At least one has written to EUMETNET; no answer is known. No official sentence that allows copying was found. I could not open the file or the hub page.
In plain words: This file turns area codes into shapes on the map. We may not have the right to use it. Write to meteoalarm@geosphere.at first. Ask three things: may we use the outlines, may we show a translation, and is a check every few minutes enough. Free national outlines could replace it country by country, but only where the codes match exactly.
Hosts: gitlab.com, meteoalarm.org

### MeteoAlarm API (EDR and MQTT, with token) — maybe
Countries: MeteoAlarm countries
Feed: https://api.meteoalarm.org/edr/v1/collections/warnings/locations/<country code>; MQTT topics warnings-XX
Why: Not refuted, but of little use for the map. According to the finder's excerpts the shapes are only bounding boxes, the REST data is 10 minutes late (over the 5-minute average of MeteoAlarm's own terms), REST is limited to 100 requests a day, and a token needs a review. I could not open the portal. EUMETNET's page, opened today, still describes these APIs as 'being developed' (https://www.eumetnet.eu/forecasting-and-climate/multi-hazard-warning/).
In plain words: Never draw these boxes as warning areas: they would put far too many people inside a warning. Only the fast MQTT messages could be useful later, and the owner would have to apply for them.
Hosts: api.meteoalarm.org

### DWD (Germany) — yes
Countries: Germany, with coast and sea areas
Feed: https://opendata.dwd.de/weather/alerts/cap/COMMUNEUNION_DWD_STAT/Z_CAP_C_EDZW_LATEST_PVW_STATUS_PREMIUMDWD_COMMUNEUNION_MUL.zip (all languages in one CAP file; also _DE, _EN, _ES, _FR). A new file up to once a minute, at least about every 10 minutes. GeoJSON also works today: https://maps.dwd.de/geoserver/dwd/ows, layer dwd:Warnungen_Landkreise.
Why: Confirmed on opened official pages and in live files. ALIVE: all folders stamped Dec 28, 2026, 20:05 UTC. TERMS (https://www.dwd.de/DE/service/rechtliche_hinweise/rechtliche_hinweise_node.html): 'Alle frei zugänglichen Geodaten und Geodatendienste ... dürfen unter den Bedingungen der Lizenz Creative Commons BY 4.0 (CC BY 4.0) unter Beigabe eines Quellenvermerks weiterverwendet werden.' CHANGES (https://www.dwd.de/DE/service/rechtliche_hinweise/vorlagen_quellenangabe.html): 'Wenn vom DWD ausgegebene amtliche Wetterwarnungen verändert werden, ist der beigegebene Quellvermerk zu löschen.' CORRECTION: the finder's second quote ('Zweckbestimmung ... jederzeit vollständig und unverzüglich') is on neither page today, so don't rely on it. AREAS: 18 of the 25 warnings I opened carry outlines. The 7 sea and coast warnings carry only a WARNCELLID and also have no end time. CANCELLED: the STATUS file holds only valid warnings and never a cancellation; ends come only in the DIFFERENCE files, as Update with responseType AllClear or as Cancel (DWD processing notes, sections 2.2 and 3.3.5).
In plain words: Ready to use, no key. Better than reported: DWD itself delivers every warning in German, English, French, Spanish, Arabic, Russian, Turkish and Polish. Use those before any machine translation. The other languages are made automatically and say less than the German text ('There is a risk of near gale'), so always offer the German original too. Credit DWD, and the map data line inside the file: '© GeoBasis-DE / BKG 2021 (Daten modifiziert)'.
Hosts: opendata.dwd.de, maps.dwd.de, www.dwd.de

### Met Office NSWWS API (United Kingdom) — maybe
Countries: United Kingdom
Feed: The address comes with a free key at https://datahub.metoffice.gov.uk (20,000 requests a day, confirmed on the pricing page excerpt)
Why: The finder's caution is right. The style guide (excerpts) wants valid warnings visible 'on average within 5 minutes', expired ones removed quickly, and forbids passing the feed on to other organisations; push messages are allowed. The full Open Licence Version 1 exists (https://www.metoffice.gov.uk/api/assets/file/NSWWSOpenLicencepdf), but neither of us read it. The rule 'must be issued without exception or modification' speaks against translating. An open API route on our own server could already count as passing the feed on.
In plain words: Exact outlines, but English only, and no translation without a written yes. Read the licence in full and ask before building.
Hosts: datahub.metoffice.gov.uk, www.metoffice.gov.uk

### Météo-France Vigilance — maybe
Countries: France and overseas departments
Feed: 'Bulletin Vigilance' API on https://portail-api.meteofrance.fr, free account and key; request address not seen
Why: Two official Météo-France pages disagree. The open-data page: free under the Licence Ouverte of Etalab. The Vigilance page (https://vigilance.meteofrance.fr/fr/droits-de-reproduction, excerpt) is stricter: reproduction and also translation only if the information is not altered, its meaning is kept and the date of the last update is shown, and apparently only for purposes other than the public service mission. An excerpt also says that passing it on as it is is not allowed. It is unclear which page governs the API. Neither page was opened in full.
In plain words: The only service here that names translation at all, and it seems to accept it if the meaning stays exact. But whether an app may simply show the warnings is not settled. Take France from MeteoAlarm for now, and ask Météo-France.
Hosts: portail-api.meteofrance.fr, vigilance.meteofrance.fr

### Met Éireann (Ireland) — maybe
Countries: Republic of Ireland; Northern Ireland belongs to the UK feed
Feed: Use only the RSS with links to CAP: https://www.met.ie/warningsxml/rss.xml . Don't build on warning_IRELAND.json.
Why: Lowered from yes. The licence is confirmed as an excerpt on https://data.gov.ie/dataset/weather-warnings: CC BY 4.0 'but with an additional requirement that the material content of the warnings not be altered and the warnings be kept up to date'. Whether a translation counts as altering is open, and the full licence was not read. THE JSON ADDRESS IS PROBABLY DEAD: two separate developers got 404 for the JSON files on Oct 6 and 7, 2026, while the RSS list worked. An upgrade of the warning system was announced with new test files. The host is refused here, so nothing was tested today.
In plain words: Probably usable, but look at it live first and read the upgrade note. Areas are codes: counties EI01 to EI31 with gaps, seas EI805 to EI825, so an outline file is needed. Ask whether a translation shown beside the original is fine.
Hosts: www.met.ie, data.gov.ie

### Icelandic Met Office CAP API — maybe
Countries: Iceland
Feed: https://api.vedur.is/cap/v1/capbroker/active/feed/met
Why: Lowered from yes. WMO's register confirms the address, but I could not confirm the licence: the finder's 'CC BY 4.0' comes from feed metadata in the search index, while another project says CC BY-SA 4.0. The website terms demand that source and modification are 'stated clearly'. Outlines, languages and cancellations are unknown. Host refused, not tested.
In plain words: Looks open and official. One opened feed would settle licence, shapes and languages. Note that this address covers weather only; I don't know if volcano, flood or avalanche warnings are elsewhere.
Hosts: api.vedur.is, en.vedur.is

### MET Norway MetAlerts 2.0 — yes
Countries: Norway: land, coast and fishing banks
Feed: https://api.met.no/weatherapi/metalerts/2.0/current.json?lang=en works, but is called beta and 'not suitable for high volume production'. For lasting use: current.xml plus each CAP file, loaded once only.
Why: Confirmed on opened official pages and in the live feed. ALIVE: 40 entries, last change Dec 28, 2026, 20:08 UTC. TERMS (https://api.met.no/doc/License): 'all data and products are licensed under the Norwegian Licence for Open Government Data (NLOD) 2.0 and Creative Commons 4.0 BY International licences.' Changes must be indicated. AREAS: real outlines in all 40 entries. LANGUAGES: Norwegian and English both present. CANCELLED: recognizable by type 'Cancel', but the current list CONTAINS them: today a cancelled gale warning for Ona - Frøya with level 'green', while a new gale warning for the same area is valid.
In plain words: Ready to use, no key. Rules the finder missed (https://api.met.no/doc/TermsOfService): requests must name the app with a contact address or a link; under 20 requests per second in total; never ask again before the Expires time; for push messages 'don't make more than one poll every 10 mins'; apps should go through our own server. So a Norwegian warning can reach people up to 10 minutes late, and the app should say when it last looked. Floods and avalanches come from NVE, not from here.
Hosts: api.met.no

### Ukraine and Moldova through MeteoAlarm — maybe
Countries: Ukraine, Moldova
Feed: https://feeds.meteoalarm.org/feeds/meteoalarm-legacy-atom-ukraine and .../meteoalarm-legacy-atom-moldova
Why: Lowered from yes: it is the MeteoAlarm source again, with the same open points (not seen alive today, areas only as codes, no permission for the outlines). WMO's list names the feeds, but its copy is about 1,000 days old.
In plain words: Count these with MeteoAlarm, not as an extra source. These are weather warnings only: the app must never look as if it also shows air raid alerts. Say that coverage in the war areas is unknown.
Hosts: feeds.meteoalarm.org

### Roshydromet (Russia) — maybe
Countries: Russia
Feed: https://meteoinfo.ru/hmc-output/cap/cap-feed/en/atom.xml and .../ru/atom.xml
Why: Weak maybe. WMO's register confirms the feed address and the issuer. No terms for the feed were found, only a note to link meteoinfo.ru. WMO's sentence about free re-use describes WMO's own site and names tropical cyclone centres, so it is no licence for this feed. Host refused, not tested. I searched for how Crimea and the occupied areas are handled and found nothing.
In plain words: Don't switch it on yet. Missing: terms, a live look, and the owner's decision on areas that Russia and Ukraine both claim. If both feeds cover one place, the map could show two different warnings for it.
Hosts: meteoinfo.ru

### Belhydromet (Belarus) — maybe
Countries: Belarus
Feed: https://meteoalert.meteoinfo.ru/belarus/cap-feed/en/atom.xml and .../ru/atom.xml (the register may have the two languages swapped, so read the language inside the file)
Why: Weak maybe. WMO's register names the feed on a Russian host. No terms from Belhydromet were found, and the WMO sentence is no licence for it. An old status page (Aug 2025) showed it working; today is untested.
In plain words: Show a gap until the terms and a live look are there.
Hosts: meteoalert.meteoinfo.ru

### MGM (Turkey) — no
Countries: Turkey
Feed: None
Why: Agreed. No feed address in WMO's register, not in MeteoAlarm, and the site's rules forbid use on other websites without permission or naming the source. My searches found no feed either.
In plain words: Say 'We have no official warnings for Turkey' with a link to MGM.
Hosts: www.mgm.gov.tr

### National Environmental Agency (Georgia) — no
Countries: Georgia
Feed: None
Why: Agreed. No public feed address and no terms were found, also not in my searches.
In plain words: Say 'We have no official warnings for Georgia' with a link. Look again in a few months.
Hosts: meteo.gov.ge

### IGEWE (Albania) — no
Countries: Albania
Feed: https://cap-sources.s3.amazonaws.com/al-igewe-en/rss.xml (dead for six years)
Why: REFUTED by looking at it live: the address answers, but the list is empty and was last built on 'Mon, 23 Nov 2020 19:51:52 +0000'. The file says 'public domain', but there is nothing in it.
In plain words: The most dangerous one on the list: it answers without an error and holds zero warnings. An app would show 'no warnings in Albania' for ever. Show Albania as a gap.
Hosts: cap-sources.s3.amazonaws.com

### NEW: KNMI public weather warnings (Netherlands) — maybe
Countries: Netherlands
Feed: Dataset KNMI-public-weather-warnings 1.0, https://dataplatform.knmi.nl/dataset/knmi-public-weather-warnings-1-0 . The older set waarschuwingen_nederland_48h now points to it.
Why: Left out by the finder. Official page opened today: licence 'Creative Commons Attribution 4.0', 'No use limitations', CAP and JSON, all times in UTC, valid since Nov 2, 2026 ('All records before 2026-11-02 contain test data'). Missing for a yes: a live call, how areas are given, and access: the KNMI platform normally needs a free key, which I know from memory and did not see on the page.
In plain words: Clear, open terms and brand new. Good next candidate. It also contains 'potentially dangerous weather' up to a week ahead: that is NOT a warning and must look different. A developer hit a request limit (429) in December.
Hosts: dataplatform.knmi.nl, api.dataplatform.knmi.nl

### NEW: Finnish Meteorological Institute — maybe
Countries: Finland
Feed: Atom with CAP on alerts.fmi.fi. Indexed copies from 2026 exist in English, Finnish and Swedish; I did not see the address of the current list.
Why: Left out by the finder. Official pages opened today: 'The Creative Commons Attribution 4.0 International license (CC BY 4.0) shall be used by the Finnish Meteorological Institute's open data service' (https://en.ilmatieteenlaitos.fi/open-data-licence), and the list of open data sets includes 'Warnings in CAP-format' (https://en.ilmatieteenlaitos.fi/open-data-sets-available). Missing for a yes: a live look at the feed host and the area format.
In plain words: Very likely a yes after one live look: open licence and three official languages. An excerpt says the warnings are normally updated every 3 hours.
Hosts: alerts.fmi.fi, en.ilmatieteenlaitos.fi

### NEW: SMHI (Sweden) — maybe
Countries: Sweden
Feed: https://opendata-download-warnings.smhi.se/ibww/api/version/1.json (JSON, plus CAP as RSS)
Why: Left out by the finder. The API exists, with a CAP list. But SMHI has a special rule for warnings (https://www.smhi.se/data/om-smhis-data/villkor-for-anvandning, excerpt): free for everyone, also commercially, but the information 'får inte ändras och källan till informationen skall alltid anges' (may not be changed, and the source must always be named). A translation may break that. Not tested live.
In plain words: Free to show unchanged. Ask before translating.
Hosts: opendata-download-warnings.smhi.se, opendata.smhi.se, www.smhi.se

### NEW: Environment Agency flood warnings (England) — maybe
Countries: England only
Feed: https://environment.data.gov.uk/flood-monitoring/id/floods (this path is from memory); documentation: https://environment.data.gov.uk/flood-monitoring/doc/reference
Why: Left out by the finder. The agency's flood page (excerpt) says its data comes from the open real-time API and most content is under the Open Government Licence. Not opened, not tested. The API is still called beta.
In plain words: Would add real flood warnings, which the Met Office does not issue. Careful: as far as I remember, the list also keeps entries marked 'no longer in force', which must not be shown as active. Wales and Scotland have their own services.
Hosts: environment.data.gov.uk

ADVICE
START SMALL: Germany and Norway can be built now. Everything else waits for one live look. 'Every country' is not true today, and the app should not claim it.

1. A GAP IS NOT 'NO WARNINGS'. Three states must look different: 'no warnings in force (checked at 20:05)', 'we have no official source here', 'we could not check since 19:40'. Grey out countries without a source and link to their service. Never leave them blank or green.

2. AN EMPTY FEED CAN BE A DEAD FEED. Albania answers without an error and has been empty since 2020. Trust an empty list only if the feed's own build time is fresh. If a country has been silent unusually long, say so.

3. LEVELS DON'T MEAN THE SAME. At DWD 'Moderate' is orange, 'Severe' red and 'Extreme' violet. At MeteoAlarm 'Moderate' is yellow, 'Severe' orange and 'Extreme' red. Coloring by the severity word would show Germany one step too low. Use each service's own color (DWD: AREA_COLOR, MeteoAlarm and Norway: awareness_level) and print the level as a word.

4. CANCELLED AND ENDED:
- Norway's current list contains cancelled warnings with the old outline and level 'green'. Check the type before the color, and remove only the message named in 'references', never everything for the same area: today a new warning is valid there.
- In MeteoAlarm and in DWD's STATUS file a warning just disappears. Take it away only after a complete, successful download, never after an error.
- DWD sends 'all clear' as an Update, not as a Cancel. DWD can also end a warning for only part of its area.
- Skip everything whose status is not 'Actual': tests exist.

5. TIMES. Some DWD coast warnings have no end time: write 'no end time given', don't invent one. Many warnings start later: write 'starts at ...' instead of showing them as active. Times come with different offsets (+01:00, UTC). Show local time of the place with its time zone, and always the original time of issue.

6. TRANSLATION. Order: the service's own text in the person's language, then its English text, then a machine translation. The official original must always be one tap away or right beside it, and the translation marked: 'Automatic translation, not from the weather service.' Never translate place names, numbers, times or the level by machine; take them from the data fields. Put no DWD credit on a changed warning. No machine translation for the UK, Ireland or Sweden until they agree.

7. AREAS. Never draw bounding boxes or a whole country instead of the real area. A warning whose code has no outline must still appear in the list with its name, and the map should say 'some warnings can't be drawn'. DWD outlines can have holes. Some German warnings count only above a height (today 'oberhalb 800 m'), so say it, or people in the valley are misled.

8. DELAY. MeteoAlarm wants under 5 minutes on average and never over 10; Norway allows push checks only every 10 minutes. This is not an alarm system like the US warnings: write 'Can be up to 10 minutes late. In danger, follow your local authorities.'

9. ONE SOURCE PER COUNTRY. Germany and Norway are also in MeteoAlarm. Showing both doubles warnings, possibly in different colors. If the own source fails, switch over and say so.

10. SAY WHAT IS COVERED. Most of these are weather warnings only. Floods, avalanches, earthquakes and civil alarms often come from another service.

MISSING
NOT OPENED (this network refuses them): feeds.meteoalarm.org, www.meteoalarm.org, api.vedur.is, www.met.ie, meteoinfo.ru, metoffice.github.io, www.ilmatieteenlaitos.fi. I tried each once and went no further. The words 'excerpt' and 'a developer' above mean: not seen by me at the source.

SEEN LIVE TODAY (Dec 28, 2026, about 20:05 to 20:14 UTC): Germany and Norway working, Albania dead. Nothing else in Europe has been proven alive by either of us.

LEFT OUT BY THE FINDER: own services of the Netherlands, Finland, Sweden and England's floods (added above). Not checked by me either: Austria, Spain, Czechia, Poland, Slovenia, Croatia, Switzerland, Belgium, Denmark, Italy's civil protection bulletin (a developer names it as CC BY 4.0, floods and thunderstorms only), Norway's flood and avalanche service NVE, Scotland's and Wales's flood services. Many of these may send better outlines than MeteoAlarm.

COUNTRIES WITHOUT ANY KNOWN SOURCE: Turkey, Georgia, Albania, Armenia, Azerbaijan (WMO lists an authority, no feed found), Kosovo (WMO shows 'Kosovo i Metohija' only as an area of Serbia's warnings), Liechtenstein, Monaco, San Marino, Vatican. Unknown: Faroe Islands, Greenland, Gibraltar.

JUDGED TOO HARSHLY: nothing important. Germany and Norway are better than reported: eight official languages in Germany, Norwegian and English in Norway.

JUDGED TOO KINDLY: Albania (dead), Ireland's JSON (404 in October), Iceland's licence (unclear), and the MeteoAlarm map outlines (no permission, and missing for some countries).

NEXT STEPS: (1) allow the refused hosts and open every MeteoAlarm feed once, noting for each country: newest issue time, languages, outlines or codes. (2) Read four texts in full: MeteoAlarm terms and Redistribution Guide, Met Office Open Licence, Met Éireann licence, the Vigilance reproduction page. (3) One mail each to MeteoAlarm, Met Office, Met Éireann, SMHI and Météo-France: may we show a machine translation beside the unchanged original?


## world-hubs

### Alert Hub source list (address book, 233 feeds) — yes
Countries: Checked against the full list of UN states plus the Vatican: 149 of 194 states and 8 territories (AI, AW, CW, HK, MO, NU, TC, TW), plus GDACS. Overlooked: the British Virgin Islands are a ninth territory, filed under 'gb' as uk-bviddm-en (feed empty, last written May 2023). The 45 missing states named in the finding are correct.
Feed: https://alert-hub-sources.s3.amazonaws.com/json
Why: Opened today (200, last changed Nov 17, 2026). It holds only addresses and nothing in it is shown to the public, so it is safe to use on our own server. Three cautions. (1) All 233 are marked 'operating', including folders untouched since 2020, so that word proves nothing. (2) 7 entries are marked as NOT official in the list itself (sourceIsOfficial false): South Australia's fire service, Costa Rica's tsunami service (2), England's Environment Agency, Macao's weather service, Taiwan's NCDR and GDACS. Read that field, but check the body yourself: England's Environment Agency, for one, is a government agency. (3) It contains private names and email addresses that must not be passed on. The 154 national addresses and GDACS have their own terms and were not tested by the finder or by me.
In plain words: A good address book of the world's warning feeds. It is not permission to show them: each country still has to be checked.
Hosts: alert-hub-sources.s3.amazonaws.com

### Alert Hub cloud folders (77 national feeds, without China) — yes
Countries: Alert in the last 7 days: BW, BZ, CR, EC, EG, IR, JO, LY, MG, MU, NG, PA, PK, PY, SB, SZ (confirmed). In the last 30 days also: BH, CM, GY, MN, QA, TC, TZ, VU. Empty today, with no other feed in the list: AF, AL, AW, CF, CI, GA, IQ, OM, SN, SR, ST, TN, TV, YE and the British Virgin Islands.
Feed: https://cap-sources.s3.amazonaws.com/{sourceId}/rss.xml ; each item links to the original CAP 1.2 file
Why: I opened all 77: each answered 200 and carries '<copyright>public domain</copyright>' (for example https://cap-sources.s3.amazonaws.com/bw-met-en/rss.xml). The line is a standard text of the publishing tool, not a considered statement by each service. A second voice supports it and adds one condition: 'the official alerts are published without copyright constraints other than attribution', by the head of the company that runs the hub, https://www.preventionweb.net/drr-community-voices/voluntary-public-alerting-rise (quoted by the search index, page not opened). So credit is a condition, not just good manners. Nothing seen forbids translating. Areas: usable. Every sample outside China had a drawn area, except Niue (a circle only), and all rings were closed. Cancellations are recognizable only in the CAP file: in the list, Botswana's cancellation has the same title as the warning. CORRECTION: 'only 5 of the 36 newest alerts were real and in force' misses Botswana. Behind its newest entry stood two real heat alerts, both valid until Dec 29.
In plain words: This works today and may be shown, with the name of the weather service. Read each alert's own file, because the list does not say what was cancelled.
Hosts: cap-sources.s3.amazonaws.com, alert-hub.s3.amazonaws.com

### China (CMA) through the Hong Kong relay — maybe
Countries: China, by county and town
Feed: https://alert-feed-worldweather-org.s3.amazonaws.com/cn-cma-xx/rss.xml (950 KB; If-Modified-Since works, I got a 304)
Why: Alive: newest alert 18:53 UTC, list written 18:59 UTC, relay delay confirmed (median 7 minutes, worst 544). Two reasons against 'yes'. TERMS: the same automatic 'public domain' line stands against China's own rules. CMA Order 16, Article 10 (https://www.gov.cn/gongbao/content/2008/content_912553.htm) and Order 26, Article 9 (https://www.gov.cn/gongbao/content/2015/content_2901383.htm) say media must use the station's own current text, name the station and the issue time, and not change or cut the content (summary from the search index, pages refused here). Whether that binds a foreign app or forbids translating is open. AREAS: no shapes, and the code can mislead. Hengfeng County's frost warning names ten towns but carries the code of one town (361125100000); Ning'er's fog warning says 'most areas of our county' but its code is one town (530821101000). ENDINGS, from 41 files opened: 2 of 11 new warnings had no end time. All 30 references give the wrong time for the original, and one cancellation refers to itself. Only 4 of the 30 originals were still in the list, because it holds just 1,000 entries, about two and a half days, while some warnings ran four days. Missing: CMA's word on re-use and translation, and a boundary file with a clear licence.
In plain words: China's warnings arrive, in English and Chinese. Before showing them we need clearer permission and a county map, and we must remember old warnings ourselves because the list forgets them.
Hosts: alert-feed-worldweather-org.s3.amazonaws.com, alert-hub-hko.s3.amazonaws.com

### WMO Severe Weather Information Centre (SWIC) — maybe
Countries: More than 130 WMO Members 'as of early 2024' by its own words; not seen live
Feed: https://severeweather.wmo.int/v2/json/wmo_all.json
Why: Terms confirmed a second time, again only through the search index: 'The information is free for re-use by media or other websites. When doing so, it should be indicated that they are issued by the respective Tropical Cyclone RSMCs, TCWCs or NMHSs.' - https://severeweather.wmo.int/note.html . That covers showing with credit and says nothing about translating. The host is refused by this session's network, so I could not see the feed. The index shows wmo_all.json in the directory, and developers described it as live in November. The switch-off of the per-country copies on 2026-10-08 is reported by several open-source projects, but I found no notice from WMO. Without shapes it cannot feed the map. Missing: one test of wmo_all.json. Its own warnings to readers are worth copying: an empty land area 'may be due to other reasons apart from no warning is in effect', and its colours are 'not directly related to the colour of warnings issued by some NMHSs'.
In plain words: Useful as an alarm for our own gaps ('they show a warning, we don't'), not as the map's source.
Hosts: severeweather.wmo.int

### WMO Register of Alerting Authorities — maybe
Countries: All WMO Members
Feed: https://alertingauthority.wmo.int/rss.xml
Why: It is the official answer to 'who may warn in this country', but it holds no warnings. No sentence on re-use found, and the host is refused here. Missing: a look at the live file and at its terms.
In plain words: Good for checking who is official in each country. Not something to show to people.
Hosts: alertingauthority.wmo.int

### IFRC Alert Hub (Red Cross) — maybe
Countries: Not published
Feed: https://alerthub-api.ifrc.org/graphql/
Why: Production address and public queries confirmed in its open guide (https://raw.githubusercontent.com/IFRCGo/alert-hub-web-app/HEAD/APIDOCS.md), and its home page text says 'Use API to rebroadcast CAP alerts'. That is an invitation, not a licence. No terms on translation, commercial use or limits. It is not the issuer: 'Alerts are not issued or published by the IFRC' (About text, same repository). It can have holes too: a user report of Dec 24, 2026 says Kenya's alerts stopped in August 2025 because the feed address moved (issue 251, search index). Missing: written permission and a live test.
In plain words: A good second opinion to compare with, once the Red Cross says yes in writing.
Hosts: alerthub-api.ifrc.org, alerthub.ifrc.org

### WIS2 (WMO's exchange system), warnings topic — maybe
Countries: Unknown; only Congo-Brazzaville and the SWIC collection were seen in the catalogue
Feed: mqtts://globalbroker.meteo.fr:8883, topics .../weather/advisories-warnings
Why: Judged a little too harshly on one point: the public login is documented. WMO's pages and wis2box give user 'everyone', password 'everyone', read-only, port 8883 or 443 (https://community.wmo.int/node/37801, search index). Still unproven: which centres really send warnings there, and the licence of the SWIC collection.
In plain words: Could make us faster later. Not a starting point.
Hosts: globalbroker.meteo.fr, wis2globalbroker.nws.noaa.gov, wis2-gdc.weather.gc.ca

### GDACS (UN and European Commission) — no
Countries: Worldwide events, not countries' warnings
Feed: https://www.gdacs.org/xml/rss.xml
Why: Changed from 'maybe' to 'no' for this map, because it is not an official warning. By its own words it is 'purely indicative and should not be used for any decision making without alternate sources of information' and is not meant to replace official messages (https://www.gdacs.org/About/termofuse.aspx, search index). Earthquake, tsunami and cyclone notices come from algorithms. The Alert Hub list also marks it as not official. Its data seems free with credit, but the March 2025 terms must be read before any other use.
In plain words: A computer's estimate of disasters, not a country's warning. It must never look like one on this map.
Hosts: www.gdacs.org

### US hurricane centres (NHC Miami and CPHC Honolulu) — yes
Countries: Atlantic, Caribbean, eastern and central North Pacific
Feed: https://www.nhc.noaa.gov/CurrentStorms.json
Why: Terms opened today at https://www.weather.gov/disclaimer : public domain, 'may be used without charge for any lawful purpose so long as you do not' claim it as your own, imply endorsement, or 'modify its content and then present it as official government material'. The NWS name and logo may be used only with unaltered content, so not on a translation. The feed answered today: 'activeStorms': [] (off-season). The gap about areas is closed: the official sample file (https://www.nhc.noaa.gov/productexamples/NHC_JSON_Sample.json) has fields for the track, the cone and wind watches/warnings, with shapefile and KMZ links where filled. Spanish storm feeds exist, but NHC calls its Spanish texts 'limited'. Limit: this is official storm information, while the watch or warning in each foreign country belongs to that country. A storm ends by dropping off the list, so a failed download must never count as 'over'.
In plain words: Safe to use for hurricanes. It does not replace the warnings of the Caribbean countries.
Hosts: www.nhc.noaa.gov, www.weather.gov

### RSMC Tokyo (Japan Meteorological Agency) — maybe
Countries: Western North Pacific typhoons
Feed: JMA disaster XML over Atom, probably https://www.data.jma.go.jp/developer/xml/feed/extra.xml (address from memory, not confirmed)
Why: A machine-readable source does exist, contrary to the finding: JMA publishes its disaster XML through Atom feeds without registration, one updated every minute and one hourly, and lists typhoon analysis and forecasts in that XML format (JMA notices, search index). The exact address and today's state are not confirmed, because the host is refused here. Terms: Public Data License 1.0. The Meteorological Service Act, Article 23, says nobody but JMA may give warnings; JMA's licensing guide says passing its warnings on 'as is' needs no forecasting licence (https://www.jma.go.jp/jma/kishou/minkan/tebiki/kishou_tebiki_en.pdf, search index). Translation is not mentioned there. Missing: one look at the feed, and an answer on translated warnings.
In plain words: Promising, and it may bring Japan's own warnings too. Japan must keep its own wording and level, never one we made up.
Hosts: www.data.jma.go.jp, www.jma.go.jp

### RSMC New Delhi (India Meteorological Department) — no
Countries: North Indian Ocean
Feed: none
Why: I found nothing better: re-use needs permission by its own policy page (https://rsmcnewdelhi.imd.gov.in/copyright-policy.php, not opened by either of us), and there is no machine-readable feed. This does not decide India's own warnings.
In plain words: Ask for permission first.
Hosts: rsmcnewdelhi.imd.gov.in

### RSMC La Reunion, RSMC Nadi and the smaller cyclone centres — no
Countries: South-West Indian Ocean, South Pacific
Feed: none
Why: Changed from 'maybe' to 'no' for now: no feed and no terms of their own were found, and one more search found none for La Reunion. SWIC's sentence covers only what SWIC shows. Meteo-France's overseas warnings are a separate source with their own document (descriptif technique vigilance outre-mer) and belong to the France check.
In plain words: Nothing here that a program can read today.
Hosts: severeweather.wmo.int

### Google Public Alerts — no
Countries: none
Feed: none
Why: Its pages describe only how authorities send alerts to Google. No way to read them out was found.
In plain words: Not a source.
Hosts: developers.google.com

ADVICE
GAPS
- Three different states, never mixed: 'warning in force', 'source read at 20:15, no warning in it', and 'no data from this country'. An empty or old folder counts as 'no data' until the service has proved it still publishes. Leave such countries grey, never green.
- A failed download is not an all-clear. Keep the last warnings with 'last checked at ...' until they expire.

ENDED AND CANCELLED
- Read the CAP file, never only the list: Botswana's cancellation has the same title as its warning.
- Do not simply throw away everything marked 'Test'. Today Botswana withdrew a REAL heat alert with a message marked Test + Cancel. A reader that drops tests keeps showing the withdrawn alert until tomorrow, beside its replacement. If a test message points at a real alert, show neither a blind all-clear nor a certain warning: mark it 'may have been withdrawn' and link the service.
- Match cancellations by the alert's identifier. China's references carry the wrong time, so an exact match of all three parts fails.
- Keep our own memory of alerts, because China's list drops them after about two and a half days while some run longer.
- Alerts without an end time exist (China). Do not invent one: say 'no end time given' and show the age.

TIMES
- Faulty times are real. Guyana's alert of Dec 8 ends before it was sent (11:00 UTC against 13:39 UTC), probably local time written as UTC. A strict reader would never have shown it. If the end lies before the issue time, show the alert with 'end time unclear' and report it to us; do not drop it silently.
- Show when it starts. Ecuador's newest alerts, issued Dec 27, start only at 21:00 UTC today, and Iran's newest starts on Dec 30. Say 'starts ...', not 'now'.
- Show times in the place's own time zone, with issue time and end.

TRANSLATION
- Original text first or one tap away, issuing service named, and 'machine translation, not official' on every translated text. No logo of the service on translated text (the US terms forbid it).
- Use the service's own second language where it exists. China's English is itself rough: 'decomposes the blue warning signal' means 'lifts'.
- Never let the translator choose the danger level, place names, numbers or times: take these from the data fields.
- The event field is not always a hazard: Pakistan sends 'Press Release'. Fall back to the headline.

LEVELS
- 'Extreme' does not mean the same everywhere: Ecuador uses it for rain and thunderstorms with water collecting in homes and roads. Show the country's own level or color, and never let a foreign 'Extreme' trigger our tornado-style alarm without a rule for that country.
- One event can arrive as many alerts (Ecuador: seven within seven minutes, by level and region). Group them, but keep the highest level visible.

AREAS
- Some areas are very rough: Costa Rica's area is named simply 'Costa Rica'. Say 'area as drawn by the service'.
- China: color the county (first six digits), not the single town in the code, and only once a boundary file with a clear licence is there.

ORDER OF WORK
Start with the cloud folders except China, showing only countries that have proved they publish. Then add national feeds one by one after reading their terms. Use SWIC or the Red Cross hub only as an alarm for our gaps. Until then do not call it 'every country': say how many countries are really covered today.

MISSING
LEFT OUT BY THE FINDER
- The Pacific and US tsunami centres. Both are in the Alert Hub list (https://tsunami.gov/events/xml/PHEBAtom.xml and PAAQAtom.xml). The Pacific centre also informs other countries, whose own authorities decide on the warning. NOAA's general terms probably apply, but I could not open the host: 'maybe'.
- The British Virgin Islands, hidden under 'gb'.
- The list's own 'not official' mark on 7 entries.
- Credit as a condition: the hub's operator names attribution as the one limit on official alerts.
- China's own rules on passing on warnings, and the faults in its area codes and cancellations.
- JMA's open XML feeds.
- 'Empty' does not always mean dead: Gabon and Senegal were last written on Sept 24, 2026, Afghanistan, Albania and Suriname in 2020 to 2021.

TOO HARSH: WIS2 (its public login is documented) and Japan (a feed exists).
TOO KIND: GDACS (not official), the cyclone centres without a feed, and China inside one joint 'yes'.

STILL OPEN
- The 154 national feeds in the list: neither their terms nor whether they work were checked in this part.
- 45 states are not in the list at all.
- Whether the tool's 'public domain' line was knowingly chosen by each service. For countries that matter most, one short letter to the service would settle it.
- No source except the US pages says anything about changed or translated text.

COULD NOT OPEN (refused by this session's network): severeweather.wmo.int, alertingauthority.wmo.int, community.wmo.int, codes.wmo.int, alert-hub.org, alerthub-api.ifrc.org, www.gdacs.org, tsunami.gov, www.jma.go.jp, www.data.jma.go.jp, rsmcnewdelhi.imd.gov.in, wis2-gdc.weather.gc.ca, developers.google.com, www.gov.cn, www.preventionweb.net, github.com pages. What I say about them comes from the search index and is marked so.
Before building, allow and test at least: severeweather.wmo.int, alertingauthority.wmo.int, tsunami.gov, www.data.jma.go.jp, alerthub-api.ifrc.org.


## asia-pacific

### WMO Severe Weather Information Centre (SWIC 3.0) — maybe
Countries: More than 130 countries; for this part also Bahrain and Afghanistan, which the earlier list left out
Feed: https://severeweather.wmo.int/v2/json/wmo_all.json (address from the finder, format not read); national copies at https://severeweather.wmo.int/v2/cap-alerts/<source>/rss.xml
Why: Changed from yes to maybe. Confirmed: "free for re-use by media or other websites", if you name the issuing service (https://severeweather.wmo.int/note.html, indexed copy about 1,000 days old). Against a yes: the sentence says nothing about changing or translating. WMO's general copyright page allows downloads only for personal, non-commercial use, without redistribution or derivative works (https://wmo.int/copyright). The JSON files are not a documented interface. Several member services have stricter terms. A WIS2 slide lists the Hong Kong CAP topic as core data (free, unrestricted), while the finder's record name says recommended (a licence may apply); I could not open the record. Sign of life today, from my own search: 2386 warnings in effect, updated 2026-12-28 08:25 UTC.
In plain words: Good for checking whether we missed something, but not as the one source for the whole world. Ask WMO or the Hong Kong Observatory in writing first.
Hosts: severeweather.wmo.int, cap-sources.s3.amazonaws.com

### Japan Meteorological Agency (JMA), warning XML — yes
Countries: Japan
Feed: https://www.data.jma.go.jp/developer/xml/feed/extra.xml (short), .../extra_l.xml (long)
Why: Terms confirmed. Re-use has in principle no limits as long as it respects the Meteorological Service Act, and "商用利用も可能です" (commercial use allowed). Edited content must be marked as edited, next to the source (https://www.jma.go.jp/jma/kishou/info/coment.html). Edits that harm the substance of a message are not allowed. Also confirmed: two Atom feeds with different cycles, and a block on IP addresses above 10 GB a day (https://xml.kishou.go.jp/xmlpull.html). Not confirmed: the exact file names, and that the feed runs today. Map shapes: the change history I could see for the shape files ended on 2025-10-29, before the new warning system of 2026-05-29. The flood warning area list was updated on 2026-05-22 as a separate CSV.
In plain words: May be used, also translated if the translation is marked as ours. Before launch, check that the area codes match the shape file and that all five new levels are read correctly.
Hosts: www.data.jma.go.jp, xml.kishou.go.jp

### JMA multilingual dictionary — yes
Countries: Japan
Feed: https://www.data.jma.go.jp/developer/jma_multilingual.xlsx
Why: Confirmed on JMA's page: 14 languages, updated 2026-03-17 (new warning system), 2026-03-26 (tsunami wording) and 2026-11-12 (snow terms). The JMA website terms apply (https://www.data.jma.go.jp/developer/multilingual.html).
In plain words: Use these official words for Japanese warning names instead of machine translation.
Hosts: www.data.jma.go.jp

### Korea Meteorological Administration (KMA) — yes-with-free-key
Countries: South Korea
Feed: https://apis.data.go.kr/1360000/WthrWrnInfoService/getWthrWrnList ; CAP list: https://www.weather.go.kr/w/rss/cap/warning.do ; shapes: https://www.weather.go.kr/wgis-geos/ows?service=WFS&version=2.0.0&request=GetCapabilities
Why: Confirmed: dataset 15000415 is free, real time, KOGL type 1, approved automatically, 10,000 calls for a development account (https://www.data.go.kr/data/15000415/openapi.do). KOGL type 1 allows commercial use and derivative works with the source named (https://www.kogl.or.kr/info/licenseType1.do). Correction: dataset 15139476 is only a link to a text service, and live use needs a manual approval, so use 15000415. The zone shapes are not simply missing: KMA's map server lists sea warning zones (shp_wrn2_poly, versions 2021 to 2025) and forecast areas. A land warning layer was not confirmed, and no terms for those shapes were found. KMA's English CAP list exists and contains items marked "Clear", which means a lifted warning; its terms are not known. Not checked: the Korean Weather Act on passing on warnings, and whether people abroad can get a key.
In plain words: The text may be used with a free key. For the map, KMA still has to say whether we may use its zone shapes.
Hosts: apis.data.go.kr, www.weather.go.kr

### China Meteorological Administration (CMA) — maybe
Countries: China (mainland)
Feed: Only WMO's copy: https://severeweather.wmo.int/v2/cap-alerts/cn-cma-xx/rss.xml
Why: Still maybe, but now with the real rule. Article 9 of the 2015 regulation encourages media and organisations to pass on forecasts, using the latest one from the official station, naming station and time, and says "不得自行更改气象预报的内容和结论" (do not change content or conclusions). Article 8: do not keep spreading a warning after it is lifted. Fines exist (https://www.cma.gov.cn/zfxxgk/zc/gz/202005/t20200528_1694436.html, https://www.gov.cn/gongbao/content/2015/content_2901383.htm). Missing: an open licence, a feed from CMA itself, and a word on translation.
In plain words: Not yet. If it is ever used: show the original with station and time, and take it off at once when it is lifted.
Hosts: severeweather.wmo.int

### Hong Kong Observatory (HKO) — yes
Countries: Hong Kong
Feed: https://data.weather.gov.hk/weatherAPI/opendata/weather.php?dataType=warnsum&lang=en and dataType=warningInfo (lang: en, tc, sc)
Why: Confirmed: DATA.GOV.HK terms, version 1.2 of 26 May 2025, allow distributing and reproducing for commercial and non-commercial purposes; name the source, the rights owner and DATA.GOV.HK; no resale (https://data.gov.hk/en/terms-and-conditions, https://data.gov.hk/en/faq). The sentence does not list adapting or translating. Lifted warnings can be recognised: actionCode covers issue, reissue, cancel, extend and update; times carry +08:00; expireTime can be missing (documentation 1.13, September 2025). Warnings have no map shapes; most cover the whole territory, while some, such as frost or flooding in the northern New Territories, name a part only in the text.
In plain words: May be used in its official English and Chinese. For other languages, show the English next to our translation.
Hosts: data.weather.gov.hk

### Macao Meteorological and Geophysical Bureau (SMG) — maybe
Countries: Macau
Feed: https://rss.smg.gov.mo/ (exact file not confirmed)
Why: The site footer says all rights reserved and links to terms whose text I could not read (https://www.dsmg.gov.mo/en). No open licence and no current CAP address found.
In plain words: Not yet. Someone has to open the terms page once.
Hosts: rss.smg.gov.mo

### Taiwan Central Weather Administration (CWA) — yes-with-free-key
Countries: Taiwan (weather)
Feed: https://opendata.cwa.gov.tw/api/v1/rest/datastore/W-C0033-001?Authorization=<key>&format=JSON
Why: Confirmed: use for any purpose, including adapting and passing on, compatible with CC BY 4.0. Without the source statement the licence counts as not granted (https://opendata.cwa.gov.tw/about). Limit of 1,000 downloads in 24 hours confirmed. W-C0033-001 gives the current state per county. W-C0033-002 describes the area partly in free text. How a lifted warning appears was not found.
In plain words: May be used and translated, with a free key and the required source line.
Hosts: opendata.cwa.gov.tw

### Taiwan NCDR public alert platform — yes-with-free-key
Countries: Taiwan (all hazards)
Feed: Atom or JSON addresses at https://alerts.ncdr.nat.gov.tw/RSS.aspx ; Web API at https://alerts.ncdr.nat.gov.tw/alertMessageAPI.aspx
Why: Confirmed: users may copy, adapt, edit and build products for the public. They may not claim copyright, call the product official, or use the name and logo without permission. The content must match the platform and be updated as fast as possible after a change (https://alerts.ncdr.nat.gov.tw/platformInfo.aspx). The platform itself advises reading the list of alerts now in effect and fetching it regularly, which solves the question of lifted ones. Request limits, shapes and commercial use were not described in what I saw.
In plain words: The better choice for Taiwan if one source should carry floods, landslides and weather together.
Hosts: alerts.ncdr.nat.gov.tw

### PAGASA — maybe
Countries: Philippines
Feed: https://publicalert.pagasa.dost.gov.ph/feeds/
Why: No terms for warnings found. PAGASA's terms for requested climate and river data forbid passing data on or putting it on the internet. It is not clear whether they also apply to public warnings (https://pubfiles.pagasa.dost.gov.ph/hmd/hmdas/tou.pdf).
In plain words: Not yet. Ask PAGASA.
Hosts: publicalert.pagasa.dost.gov.ph

### BMKG early weather warnings — maybe
Countries: Indonesia
Feed: https://www.bmkg.go.id/alerts/nowcast/en and https://www.bmkg.go.id/alerts/nowcast/id
Why: Changed from yes to maybe; the most important correction here. The open data page invites use in apps with BMKG named as source (https://data.bmkg.go.id/tentang/). But BMKG's terms of use say that repackaging, integration into third-party applications, or commercial use of data "wajib melalui izin tertulis resmi dari BMKG" (needs official written permission). They limit the website to personal, non-commercial use and ban scraping; automated access must use the official interface (https://www.bmkg.go.id/ketentuan-penggunaan, https://ppid.bmkg.go.id/ketentuan-penggunaan). They also forbid changing the meaning. The CAP files do contain polygons, with start and end time. How a cancelled warning looks was not found.
In plain words: Technically the best source in the region, but BMKG contradicts itself about apps. One e-mail to BMKG has to come first.
Hosts: www.bmkg.go.id

### MET Malaysia through data.gov.my — yes
Countries: Malaysia
Feed: https://api.data.gov.my/weather/warning
Why: Confirmed, and stronger than reported: the weather page itself says "All weather feeds are licensed under CC BY 4.0" (https://developer.data.gov.my/realtime-api/weather). That covers public display, commercial use and translation with credit and a note about changes. Limit of 4 requests a minute. Weak point: the documented fields are issue time, titles, valid_from, valid_to, text and instruction in English and Malay. There is no area code, no polygon and no cancel field. MET's own API with a free key (https://metapi4.met.gov.my/, 60 requests a minute) may carry more; not checked.
In plain words: May be shown and translated, as a list for Malaysia. Do not colour single states on the map by guessing from the text.
Hosts: api.data.gov.my

### Meteorological Service Singapore (MSS) — no
Countries: Singapore (weather warnings)
Feed: None to use
Why: Confirmed. Clause 4.1: contents "shall not be reproduced, republished, uploaded, posted, transmitted or otherwise distributed in any way, without the prior written permission of MSS"; robots are also banned (https://www.weather.gov.sg/terms-of-use/, indexed copy many years old).
In plain words: Only with written permission from MSS.
Hosts: 

### PUB flood alerts through data.gov.sg — yes
Countries: Singapore (flash floods only)
Feed: Address on the dataset page: https://data.gov.sg/datasets/d_f1404e08587ce555b9ea3f565e2eb9a3/view
Why: Left out by the earlier search. Real-time flood alerts, updated every 2 minutes, under the Singapore Open Data Licence: use, modification and redistribution, also commercial, with a visible source notice and a link to the licence, and no hint of official status (https://data.gov.sg/open-data-licence). The page says flood warning notices are not included. The request address itself was not seen.
In plain words: May be used for flooded places. It does not replace weather warnings, and the app has to say so.
Hosts: data.gov.sg, the interface host named on the dataset page

### Thai Meteorological Department (TMD) — maybe
Countries: Thailand
Feed: https://www.tmd.go.th/en/api/xml/CAP
Why: The contradiction is confirmed. TMD's own page says its data is protected by the 1994 Copyright Act and may not be copied, altered or publicly distributed without permission (https://www.tmd.go.th/service/tmdData). The state portal lists the warning dataset as Creative Commons Attribution, on a half-empty page. TMD's own word weighs more. Terms for the CAP feed were not found.
In plain words: Do not use before TMD agrees in writing.
Hosts: www.tmd.go.th

### Vietnam NCHMF — maybe
Countries: Vietnam
Feed: https://smartalert.nchmf.gov.vn/smartalert/capfeed.php
Why: No terms from the service found. The 2015 Hydrometeorology Law requires forecasts and warnings to be passed on promptly, accurately and in full, and Decree 155/2024 has fines for breaking the rules on passing them on. A shortened or badly translated warning is therefore a legal risk too.
In plain words: Not yet. Ask, and never shorten the original.
Hosts: smartalert.nchmf.gov.vn

### India SACHET (NDMA) — no
Countries: India
Feed: https://sachet.ndma.gov.in/cap_public_website/rss/rss_india.xml
Why: Changed from maybe to no, because its own rule requires permission first: "may be reproduced free of charge after taking proper permission by sending a mail to us" (https://ndma.gov.in/website-policy). Material owned by others is excluded, and the weather warnings come from the IMD. The guide written for agencies requires ETag caching.
In plain words: Not today, but this is the most worthwhile letter to send: more than a billion people, and the policy offers permission by e-mail.
Hosts: sachet.ndma.gov.in

### Sri Lanka Department of Meteorology — maybe
Countries: Sri Lanka
Feed: https://was.meteo.gov.lk/cap/en/rss.xml
Why: The contradiction is confirmed on one page: data under CC BY 4.0 with credit, but automated collection only with written consent and commercial copying only with an agreement (https://meteo.gov.lk/terms). The English address below is confirmed by the WMO register; Sinhala and Tamil versions exist.
In plain words: One question to the department is enough: may an app read the CAP feed automatically?
Hosts: was.meteo.gov.lk

### Pakistan Meteorological Department (PMD) — maybe
Countries: Pakistan
Feed: https://cap-sources.s3.amazonaws.com/pk-pmd-en/rss.xml
Why: Judged too harshly before: PMD has a page called "Latest CAP Alerts" (https://www.pmd.gov.pk/en/latest-weather-alerts.php), and Alert Hub lists its feed as pk-pmd-en. The full address comes from a third-party article that checked it on 14 October 2026. That article also saw an alert from 9 October still in the feed. The website says all rights reserved; no re-use terms found.
In plain words: A feed exists. Permission is missing, and old alerts stay in the list.
Hosts: cap-sources.s3.amazonaws.com

### Bangladesh, Nepal and Bhutan weather services — maybe
Countries: Bangladesh, Nepal, Bhutan
Feed: Probably https://cap-sources.s3.amazonaws.com/<name>/rss.xml; the pattern is a guess and untested
Why: Judged too harshly before: Alert Hub's directory (https://cap.alert-hub.org/) lists bd-bmd-en, np-dhm-en and bt-nchm-en, plus disaster agencies in Bangladesh and Bhutan. That is a directory entry, not proof that the feeds run. No terms found. Nepal's service was reportedly reorganised in 2026.
In plain words: Test whether the feeds are alive, then ask for permission.
Hosts: cap-sources.s3.amazonaws.com, alert-hub.s3.amazonaws.com

### Maldives, Myanmar and Mongolia — maybe
Countries: Maldives, Myanmar, Mongolia
Feed: https://cap.meteorology.gov.mv/rss/alerts/ ; feeds-dmh.zamg.ac.at/feeds/dmh-warnings ; https://cap-sources.s3.amazonaws.com/mn-namem-en/rss.xml
Why: I did not search for these separately and saw nothing new. No terms known and no feed tested. The directory only shows that feeds were set up.
In plain words: Not yet: permission and a live test are missing.
Hosts: cap.meteorology.gov.mv, feeds-dmh.zamg.ac.at, cap-sources.s3.amazonaws.com

### Australia Bureau of Meteorology (BoM) — no
Countries: Australia (weather, floods, cyclones)
Feed: None to use without a licence
Why: Confirmed. Default terms: personal use or inside your organisation, "you may not supply that material to any other person or use it for any commercial purpose", and warnings must be reproduced precisely, with issue time and validity (https://www.bom.gov.au/copyright, https://www.bom.gov.au/catalogue/anon-ftp.shtml). The paid licence also demands the Bureau's precise terms, shown at least as prominently as the original (licence agreement, October 2026).
In plain words: Needs a paid licence, and even then only in the Bureau's exact words, with a translation at most beside them. Until then, link to the Bureau's warnings page.
Hosts: 

### NSW Rural Fire Service — yes
Countries: Australia: New South Wales (bush fires only)
Feed: https://www.rfs.nsw.gov.au/feeds/majorIncidentsCAP.xml
Why: Confirmed: its feeds page licenses the material under CC BY 4.0 and asks for the credit "© State of New South Wales (NSW Rural Fire Service)" and a pointer to www.rfs.nsw.gov.au. Another page of the service gives CC BY 3.0 Australia for the incidents. Both allow public display, commercial use and translation. Updated every 30 minutes. The feed lists incidents, not only warnings.
In plain words: May be used. Show the warning level and the time, because the data can be half an hour old.
Hosts: www.rfs.nsw.gov.au

### Queensland Fire Department — yes
Countries: Australia: Queensland (bush fires only)
Feed: CAP file bushfireAlert_capau.xml, full address on the dataset page
Why: CC BY 4.0 confirmed for the KMZ file of the same dataset. The licence line of the CAP file was seen only by the earlier search, so read it once before use (https://www.data.qld.gov.au/dataset/queensland-fire-and-rescue-current-bushfire-incidents). The file also contains permitted burns, and its points show the general area of a fire, not its position or spread. The department's own page gives up to 5 minutes delay after a warning, the portal says every 30 minutes.
In plain words: May be used if planned burns are kept apart from real warnings.
Hosts: the S3 host named on the dataset page

### ACT Emergency Services Agency — yes
Countries: Australia: Canberra region
Feed: https://data.esa.act.gov.au/feeds/esa-cap-incidents.xml
Why: Left out by the earlier search. The agency's page says its News Alerts and Current Incidents feeds are under CC BY 4.0 with credit to the agency; incidents refresh every 60 seconds (https://esa.act.gov.au/be-emergency-ready/warnings-alerts, indexed copy about three years old). These are incidents from the dispatch system, not mainly warnings.
In plain words: May be used, but most entries are fire brigade call-outs, not warnings.
Hosts: data.esa.act.gov.au

### CFA Victoria — yes
Countries: Australia: Victoria (fire bans and incidents)
Feed: Addresses at https://www.cfa.vic.gov.au/rss-feeds
Why: DataVic lists the CFA feeds under CC BY 4.0. They hold incidents, total fire bans, fire danger ratings and news. Victoria's official warnings run through VicEmergency, whose terms I could not find; the earlier search says they forbid republishing.
In plain words: Fine for fire bans and fire danger, but it does not carry Victoria's warnings.
Hosts: www.cfa.vic.gov.au

### South Australia CFS and Emergency WA — no
Countries: Australia: South Australia, Western Australia
Feed: https://api.emergency.wa.gov.au/v1/capau (Western Australia, permission missing)
Why: South Australia's CAP warnings are listed as CC Attribution-NonCommercial-NoDerivs on the state portal, which rules out translating (https://data.sa.gov.au/data/dataset/south-australian-country-fire-service-current-incidents-rss-feed); the federal portal says "Not Specified". Western Australia's warning points are listed as No-Derivatives with restricted access. Its open CAP address exists, but no terms for it were found.
In plain words: Ask both. As listed, neither allows a translation.
Hosts: api.emergency.wa.gov.au, data.eso.sa.gov.au

### MetService New Zealand — yes
Countries: New Zealand (severe weather on land)
Feed: https://alerts.metservice.com/cap/atom and https://alerts.metservice.com/cap/rss
Why: Confirmed. The feeds are public under a Code of Practice: "Pass such information on without modification", as top priority and within 10 minutes of receipt, have a system that notices updates, and name MetService (https://www.metservice.com/warnings/home, https://www.metservice.com/about/common-alerting-protocol). The yes covers the original English only; nothing says a translation is allowed. The feeds do not contain marine warnings or outlooks. Polygons and the form of cancellations are not confirmed.
In plain words: May be shown in the original English. Ask MetService before putting a translation next to it.
Hosts: alerts.metservice.com

### New Zealand Emergency Mobile Alert feed (NEMA) — maybe
Countries: New Zealand (all emergencies, including tsunami)
Feed: https://alerthub.civildefence.govt.nz/atom/pwp (RSS: /rss/pwp)
Why: Left out by the earlier search. NEMA says it opened the CAP feed so that others can redistribute alerts, for example "by smartphone apps, websites or other alerting hubs" (https://www.civildefence.govt.nz/about/news-and-events/news-and-events/cap-feed-for-emergency-mobile-alert-is-now-live). That is close to a yes; written terms, and a word on translation, are missing.
In plain words: New Zealand's most urgent alerts. Read or ask for the terms, then add it.
Hosts: alerthub.civildefence.govt.nz

### Pacific islands — maybe
Countries: Solomon Islands, Tuvalu, Vanuatu, Samoa; nothing found for Fiji, Tonga, Papua New Guinea, Kiribati
Feed: https://cap-sources.s3.amazonaws.com/sb-met-en/rss.xml , .../tv-tuvmet-en/rss.xml , .../vu-vmgd-en/rss.xml
Why: Samoa was judged too harshly: Alert Hub lists ws-smd-en (weather service) and ws-dmo-en (disaster office). In 2026 WMO trained people from the Solomon Islands and Vanuatu on its warning tool, so more feeds may follow. No national terms found and no feed tested.
In plain words: Not yet: permission and a live test are missing.
Hosts: cap-sources.s3.amazonaws.com

### Israel Meteorological Service (IMS) — yes
Countries: Israel
Feed: https://feeds.meteoalarm.org/feeds/meteoalarm-legacy-atom-israel (area codes); https://ims.gov.il/sites/default/files/ims_data/rss/alert/rssAlert_general_country_en.xml (region names only)
Why: Confirmed: "may be copied, distributed, made available to the public, for transmission and for use of derivative works", with IMS named in a conspicuous place (https://ims.gov.il/sites/default/files/inline-files/terms%20of%20use.pdf). The RSS page tells users to read the terms first. The PDF is partly a form for signed access to other data, so commercial use stays unclear. The MeteoAlarm copy is maintained: Israel's area codes were cleaned up on 2026-07-31. Its rules: like CC BY 4.0, show issue time and a link, no material change, delay under 5 minutes on average and never over 10. Its feed never contains cancellations; cancelled warnings simply disappear.
In plain words: May be used. The MeteoAlarm copy is easier to put on a map, under the same rules as Europe.
Hosts: feeds.meteoalarm.org, ims.gov.il

### Saudi Arabia, Kuwait, Oman — no
Countries: Saudi Arabia, Kuwait, Oman
Feed: None to use
Why: I did not check these again. The earlier findings say all three require prior permission or a licence, and Saudi Arabia names weather apps explicitly.
In plain words: Only with written permission. Do not take them from WMO's collection as a way round.
Hosts: 

### Qatar, Jordan, Bahrain — maybe
Countries: Qatar, Jordan, Bahrain
Feed: https://cap-sources.s3.amazonaws.com/qa-caa-en/rss.xml , .../jo-meteo-en/rss.xml , .../bh-meteo-en/rss.xml
Why: Qatar's terms confirmed: passing on, copying or selling its data needs written consent (https://www.caa.gov.qa/en/weather-information-service). They concern bought data; public warnings are not mentioned, so treat Qatar as no until answered. Jordan: no terms found. Bahrain was left out before: WMO's list names bh-meteo-en and bh-meteo-ar; its terms were not checked.
In plain words: Not yet: permission is missing.
Hosts: cap-sources.s3.amazonaws.com

### UAE National Center of Meteorology — no
Countries: United Arab Emirates
Feed: None found
Why: No feed address found by me either. Copyright and terms pages exist on ncm.gov.ae and ncm.ae, but I could not read them.
In plain words: Link to the official site.
Hosts: 

### Kazhydromet — maybe
Countries: Kazakhstan (same system: Kyrgyzstan)
Feed: https://meteoalert.meteoinfo.ru/kazakhstan/cap-feed/en/atom.xml
Why: No terms found. Kazhydromet calls itself the only body with the right to give organisations official storm warnings. The feed sits on a Russian server (meteoinfo.ru), and I found no word from Kazhydromet about it.
In plain words: Not yet. Ask Kazhydromet whether this feed is really its own.
Hosts: meteoalert.meteoinfo.ru

ADVICE
1. GAPS. Never let an empty map look safe. WMO says itself that no warning on its map can have other reasons than no warning in effect. Give every country one of four states, visible on the map: warnings shown; checked at (time) and none in effect; we do not have this country's warnings, with a link to the official site; source not answering since (time). Say what a source leaves out: New Zealand's feed has no marine warnings or outlooks, Singapore's flood alerts are not weather warnings, the Australian feeds cover fires only. For Australia, say clearly that cyclone, storm and flood warnings are missing.

2. ENDED AND CANCELLED. Every source does this differently, so each needs its own test:
- South Korea's CAP list contains entries that mean "lifted" (Clear). Read carelessly, they would appear as new warnings.
- Japan sends cancellations (取消), and marks drills (訓練) and tests (試験), which must never be shown.
- Hong Kong has a cancel code, and its end time can be missing.
- MeteoAlarm never sends a cancellation; the warning just disappears. Treat it as ended only after a complete, successful fetch, never after an error or an empty answer.
- Pakistan's feed keeps old alerts. Always compare the end time with the clock, and do not rely on the position in the list.
- Malaysia documents only a start and an end time.

3. TIMES. Show issue time and end time in the local time of the place, with the zone written out, and also how long ago we last checked. Hong Kong sends +08:00. If a source sends times without a zone, check it by hand before launch.

4. TRANSLATION. The official original comes first or stands directly beside the translation, never hidden behind a tap for the highest levels. Mark it: "Automatic translation by Storm Central, not official." Translate from the official English where it exists. For Japan use JMA's own dictionary. Keep numbers, places, times and the words for the level exact; if a check finds a number or place missing, show only the original. New Zealand (without modification), Australia (precise terms) and China (no change of content) allow no loose wording, so keep the translation off there until they agree. Never shorten a warning.

5. LEVELS. Do not squeeze all countries into one color scale without saying so. WMO warns that its colors do not directly match those of the national services. Show the country's own level name (Japan's level 4 危険警報, Hong Kong's Black rainstorm) and use our color only as an addition. Japan's levels changed on 2026-05-29, so old examples are wrong. If a level is unknown, show it as unknown, never as the lowest.

6. AREAS. Draw only what the source gives. For Malaysia, do not guess districts from the text. If an area code has no shape, show the warning for the whole country with the area's name and count it as an error for us; do not drop it silently.

7. INCIDENTS ARE NOT WARNINGS. The Australian fire feeds mix call-outs, permitted burns and warnings. Show only entries that carry an official warning level as warnings.

8. SPEED AND LIMITS. One server fetches and keeps a copy; the apps never ask directly. Malaysia allows 4 requests a minute, Taiwan's CWA 1,000 a day, Indonesia 60 a minute, Japan 10 GB a day. New Zealand demands passing on within 10 minutes, MeteoAlarm under 5 minutes on average. If we cannot keep that, the source must be marked as late.

9. PERMISSION. Do not use WMO's collection to get round a country that says no. Keep the permission, its date and its exact words for each source, and name the issuing service on every warning, never "WMO" or "Storm Central" as the issuer.

MISSING
NOT TESTED: no feed was opened. This session's network settings refused severeweather.wmo.int, api.data.gov.my, www.rfs.nsw.gov.au, ims.gov.il and www.metservice.com, and I did not retry or go around that. Everything here comes from search extracts of official pages; some of the copies are years old. A "yes" therefore means the terms were confirmed. It does not mean the feed works today. The only sign of life from today is WMO's front page.

CHANGED: Indonesia from yes to maybe (its terms require written permission for third-party apps). WMO's collection from yes to maybe. India from maybe to no until NDMA agrees.

JUDGED TOO HARSHLY BEFORE: Pakistan, Bangladesh, Nepal, Bhutan and Samoa do have feed entries. South Korea does publish some zone shapes.

LEFT OUT BEFORE: Singapore's flood alerts, New Zealand's Emergency Mobile Alert feed, New Zealand's GeoNet earthquake CAP feed (CC BY 3.0 NZ, api.geonet.org.nz), the ACT in Australia, Bahrain, Afghanistan. South Australia turned out to have no-derivatives terms.

STILL OPEN:
- The areas inside the CAP files, polygon or code, for every country except Indonesia.
- Whether Japan's shape file fits the area codes used since 2026-05-29.
- Whether KMA's zone shapes may be used, and whether people abroad can get a Korean key.
- How cancellations look in Taiwan's CWA data, Indonesia, Malaysia and New Zealand.
- Terms of Macau, the UAE, Jordan, Bahrain, Mongolia, Maldives, Myanmar, Vietnam and Kazakhstan.
- Tasmania, the Northern Territory and VicEmergency.
- Saudi Arabia, Kuwait and Oman were not checked again.

LETTERS WORTH SENDING FIRST: NDMA (India), BMKG (Indonesia), MetService (may a marked translation stand beside the original?), WMO with the Hong Kong Observatory (may an app read the collection?), KMA (zone shapes).

FIRST GROUP TO BUILD, after one live test each: Japan, Hong Kong, Taiwan, South Korea, Malaysia as a list, Israel, New Zealand in English, New South Wales fires.
