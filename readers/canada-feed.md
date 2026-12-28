# Readers' findings: canada-feed

Verdict: NOT YET

## 1. (must) With CANADA_FEED=on: when a file adds regions to a running warning, the app tells people already under it that it's no longer listed for their place (point 5, half cured)

Tried in the branch's own page (development server, a phone-size browser) with today's real Nova Scotia rainfall warning, event 1643142641071270651202612270506. The live list of Dec 28 has 9 counties marked 'continued' and 9 marked 'issued'. I rebuilt the moment in between: the list with the 9 old counties, and a file with all 18. Halifax was open: 'Rainfall Warning. Yellow, until Tue 4:00 PM'. At the next answer the open sheet said 'Rainfall Warning. Environment and Climate Change Canada. This one is no longer listed for this place.' and the end time was gone. The warning was still in force; the page behind the sheet still showed it. Cause: src/lib/feeds/hazards.ts (line 414) makes the map id from the event number and adds a suffix when two entries of one event differ, for example in published time. So eccc-NS-RFW-175xfa3 became eccc-NS-RFW-175xfa3-1uhystk plus ...-1g2arv, and went back to eccc-NS-RFW-175xfa3 once the list caught up. Broadcast's following() also answered 'lost' for a warning picked on air. The same id change came out for two more events of the same day (New Brunswick rainfall 7+7 regions, Quebec statement 4+4), so it's an ordinary case. The 'before' lists were rebuilt from the 'continued' entries, not recorded at that moment.

**What to change:** Give the list's own entry the plain id always and put a suffix only on the early one. Or let warnings of one event count as one across a file and the list. Then test it with the 9+9 regions above: the id of a warning somebody has open must not change when a file comes, nor when the list catches up.

## 2. (must) With CANADA_FEED=on: thunderstorm and tornado files are taken for a whole region, though the project's own notes say the list has them with another number and outline

The topic and fileOf() in src/lib/server/canada-feed.ts let the folders LAND and WATR through, and the files are read like a rainfall warning: the table's outline for the whole region, under the id <event>_fea1-<n>. ARCHITECTURE.md line 529 says storm warnings in the list 'have another kind of number and an outline of their own' (seen once, southern Ontario, Dec 24, 2026). Tried with a made-up red thunderstorm file for North Bay - Powassan - Mattawa (CLC 049820), and a list entry with another id and a 20 km outline at the region's western end. Somebody 75 km from the storm gets 'Severe Thunderstorm Warning, red' from the file, and still has it at 29 minutes although the list's outline doesn't hold them. Somebody in the storm is told twice and has two warnings at once. Unproven: I haven't seen a real storm file next to its list entry, so whether the numbers and outlines really differ like this rests on line 529 and on Canada's documentation, which puts all tornado and severe thunderstorm warnings on land into LAND. The branch's own words 'nobody next door is warned, and nobody is told twice' (canada-early.ts) aren't shown to be true for these.

**What to change:** Leave LAND and WATR out (in the topic and in fileOf) until a real storm file has been compared with the list's entry of the same storm. Correct the comment in canada-early.ts and ARCHITECTURE.md line 530, which says there are no such warnings in winter while line 529 has one from Dec 24.

## 3. (small) In French the early warning has another name than the list gives it minutes later

The real orange rainfall file for Saint John, read in French: 'Avertissement orange - pluie : Saint John'. The live list says 'avertissement de pluie'. In canada-cap.ts alert_name_fr is the file's Alert_Name as it stands; only the English one is turned into the list's form ('Rainfall Warning'). So the name changes when the list takes over. Nothing in it is untrue.

**What to change:** Turn the French name into the list's form too, or take it from a small table by alert code.

## 4. (small) Regions in two provinces: French words of an early warning are refused (from reading the code, not run)

The table writes the province of Lloydminster (fea1-1851, fea1-1852), Watson Lake (fea1-2402), Cassiar Mountains (fea1-2417) and Teslin (fea1-2419) with a comma: 'AB,SK' or 'BC,YT'. The live list writes 'BC/YT'. So the early map id would be eccc-BC,YT-... and later eccc-BC/YT-..., and the id check of /api/canada-french (/^eccc-[\w/-]{1,60}$/) doesn't allow a comma: no French until the list has the warning, and the id changes then.

**What to change:** Write the slash in scripts/canada-regions.mjs or when the table is read, and compare one of these regions with the list in a test.

## 5. (small) A region that a newer file simply leaves out keeps its early warning for up to 30 minutes

Orange rainfall file with 5 regions at 14:51, then a newer file of the same event at 14:54 that names only two others and says nothing about Saint John, while the list has nothing yet: Saint John stays 'Rainfall Warning, orange' at 29 minutes and is gone at 30. When the file says 'ended' or 'transitioned_out' for the region, it's gone at once. Unproven: whether Canada ever drops a region without saying so; the real files I looked at name it as ended.

**What to change:** When a newer file of the same event no longer names a held region, drop the held one, if real files show that this happens. Otherwise leave it: half an hour is the limit.

## Checked

Branch canada-warnings-sooner at 80f42c7d4. The verdict is about switching it on. Merged and left OFF, I found nothing that changes.

THE NINE POINTS (numbers as in the first reader's file)
1 (people next door warned): cured. The table's outline is used, not the file's rough one; water regions bring nothing. Shown by the author's Ottawa/Gatineau and Toronto tests, which I ran.
2 (a raised warning's outline): cured. It keeps the list's outline and never gets an earlier end. The author's test, plus my try with an older yellow in the list.
3 ('over' forgotten): cured. 'Over' first, the older active file read 3, 20, 29, 31.9 and 32.5 minutes after it: nothing comes back.
4 (told twice): cured for region warnings. Told once by the file, not again by the list, not again after a restart. Not shown for storm warnings, see the second finding.
5 (map id changes): HALF cured, see the first finding.
6 (tries and log lines): cured. A connection dropped after 0.1 s gives 293 tries in a simulated day (16,942 before) and one error line; refused all day gives 293 tries and one line.
7 (damaged or huge files): cured. The worst damaged file of up to 2 MB took 109 ms (5.2 s before) in my first tries; one with 2,900 areas in a French block and 190 English ones took 337 ms. Four answers of 50 MB at once were each refused, 50 MB more memory, 0.2 s.
8 ('###' lines): cured, by the code and the author's test.
9 (time ahead): cured. 4.9 minutes ahead is taken, 5.1 and 300 are not.

REGION TABLE (1,966): 415 of Canada's 419 published zones are in it with equal names, provinces and numbers; outlines differ by at most 0.55 %. The 4 missing are lakes. Of the live list's 239 entries (Dec 28, 12:53 UTC) 238 were found, outlines within 0.13 %; only fea1-2271 (Haines Road) is missing and simply brings nothing early. None swapped, none empty. 36 cities and towns lie in the right regions; open lakes, the Gulf, the Strait of Georgia, Detroit and Buffalo lie in none.

COST, only when ON: about 25 ms at start, 16 MB more memory right after, 6 MB kept. All 1,966 regions warned at once: 38 ms to add, 8 ms to join, 87 ms to draw.

ORDER OF FILES (real orange rainfall file with changed times and colors): update to red, down to yellow, shorter end, cancel, ended, twice, 29 and 31 minutes late, newer before older: all right. Two regions of one warning get two ids. List with another color: of the same time, the list wins; older and yellow, the file's orange shows for at most 30 minutes; older and red, the red stays. A file that only makes an end later changes nothing until the list has it, as today.

CONNECTION, with a small stand-in queue of my own: good delivery, queue refused, dropped, silent later, silent from the start (gives up after 20 s), consumer cancelled, garbage, channel closed, connection refused: each ends cleanly without a crash. Silent for hours: noticed after 3 s with a 1 s heartbeat, so about 2 to 3 minutes with the real 60 s.

SWITCHED OFF: the same data through today's and the branch's canada-list.ts (656 places in English and French, the map, French of every warning, five rounds with Canada down, an empty list and back): 4 MB of answers equal to the byte. The code of /api/alerts is untouched and has nothing of Canada in it. hearCanada() returns at once and the queue's code isn't loaded.

The branch's five test files for this pass (163 tests).

## Not checked

Canada's real queue was never contacted. No real thunderstorm or tornado file was seen: two sites that may have some refused our connection, and I left it there. So the storm finding rests on a made-up file, the project's own notes and Canada's documentation. I don't know whether Canada drops regions from a file without a word, or sends a cancel file without any text blocks. The queue tests used my own small stand-in, not RabbitMQ, and the 2 to 3 minutes for a silent connection are worked out from a shorter heartbeat, not waited for. The page try ran on the development server with hearCanada() taken out of my copy (the amqplib package wasn't installed there) and with the prepared answers put in place of /api/hazards; no production build and no full test run. The two-province finding is from reading the code. How many minutes sooner the files really are, and memory on the real server over days, were not measured. My worktree, files and server are removed.
