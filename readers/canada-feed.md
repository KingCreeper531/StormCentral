# Readers' findings: read:canada-feed

Verdict: NOT YET

## 1. (must) The files' outlines are far too rough: whole cities are warned for a region next door, or for a lake

canada-early.ts puts a file's own outline into the list, and alertsAt() decides by it who is warned. The files' outlines are simplified, the list's are exact.

I compared today's 60 files (Dec 28, 2026) with the live list from 11:31 UTC, 197 regions. Montréal Island: 630 km2 in the list, 458 km2 more in the file. Gatineau: 383 km2, 373 more. Vaudreuil: 472 km2, 487 more.

Real case run through the branch's code: input is the real Gatineau file, place is downtown Ottawa (45.411, -75.698). Output: 'Special Weather Statement | Gatineau' for Ottawa. Once the list has the same message, Ottawa gets nothing. Fermont in Quebec gets Labrador City's statement, though the list has nothing there.

Of 1,492 towns in a listed region, 180 also lie in a file's outline of another region (Ottawa, Québec, Trois-Rivières, Longueuil, Terrebonne, Vaudreuil-Dorion). Four towns that no listed region holds would be warned: Fermont, Thurso, Papineauville, Montebello. If both regions have a warning, people get two notifications, one of them not theirs.

Water zones are worse. The files also carry squall and high water warnings for lakes and coasts. The outline of 'Western Lake Ontario' covers Toronto, Oakville, Burlington, Oshawa and St. Catharines. Over 14 water zones it's 238 Canadian towns. I played the real Ontario and Atlantic files of Dec 24 and 25 through checkWarnings with an empty list: a phone in Toronto gets 'Squall warning: Toronto' at 10:57 and again at 12:51 UTC, each time gone after about half an hour. Whether the list ever has water zones I couldn't find out (today it has none). If it does, Toronto is told once for nothing, not twice.

**What to change:** Never decide by a file's outline. Take the region's exact outline by its CLC number (it's in every file). The server can keep the outlines from the lists it has loaded, or ship Canada's own: dd.weather.gc.ca/today/meteocode/geodata/version_6.15.0 has land and water packages (I saw them listed, I didn't open them). A region without a known exact outline brings nothing early. Leave out water zones (CLC numbers starting with 00) until a saved list shows that it has them. Tests: downtown Ottawa with a Gatineau file, Toronto with a Western Lake Ontario file, both must stay quiet.

## 2. (must) A higher color from a file can take the existing warning away at the region's edge

When a file raises the color, join() replaces the list's whole entry, its outline too (raised.set(known, { ...feature, ... })). A place inside the list's outline but outside the file's then has nothing at all.

Run with the real Kings County rainfall warning (Nova Scotia): list entry yellow, file set to orange, place 45.1343, -65.0350. Before the file: 'Rainfall Warning | Kings County | Yellow'. After it: nothing, until the list has the orange one.

That part is 4% of Kings County's area, 4% of Montmagny, 3% of Côte-de-Beaupré and 2% of Richmond County. Much of it looks like water or shore: none of the 1,492 towns I checked loses its warning. But it breaks the rule that a file never hides one, and only today's 197 regions were measured.

**What to change:** When raising, keep the list's outline: add geometry: known.geometry to the raised entry. Add a test with a place that only the list's outline holds.

## 3. (should) A cancelled warning comes to life when its older file is read after the cancellation

add() forgets the region when a file says it's over (held.delete) and doesn't note when. If the older 'active' file is read afterwards, nothing says that it's old.

Run with the real Québec wind warning: 'over' (sent at +2 min) read first, 'active' (sent at +0) read second. Shown at +4 min and still at +29 min, gone at +31 min. It goes sooner if the list has the entry as ended.

It can happen because four files load at once and a failed load is tried again 3 s later: right after a reconnect, when up to ten minutes of messages come together, or when the first load fails. On Dec 24 the watch for Western Lake Ontario was taken back 101 s after it was sent, so two such files can wait together. I haven't seen the wrong order happen for real.

**What to change:** On 'over', keep the event, region and time for half an hour instead of deleting, and skip any file older than that. Test: over first, active second, nothing shown.

## 4. (should) After a restart of the server people are told of the same warning a second time

If the region's number isn't known yet, the warning goes out under a made-up id ('..._clc032813'), and only the memory of the running server keeps the list's entry under it ('given' in canada-early.ts). A restart loses that.

Run with the real Québec file and list entry through newsFor: told by the file as '..._clc032813'. When the list has it: not told again, good. After a restart (new earlyOnes): told again as '..._fea1-976'.

The numbers are only known for regions that were on the list since the last start, so it hits regions with a new warning. The server restarts with every update: main got three on Dec 28 alone, and warnings last a day or more.

**What to change:** Give out only the list's real number. Canada publishes it: its zone collection has CLC 031100 = fea1-905 for Gatineau, the same as in the list. Smaller regions (032813, Québec) aren't in that collection; their numbers may be in the package above, not checked. Otherwise save 'numbers' and 'given' beside canada-early.jsonl and read them at the start. Without a known number, bring nothing early.

## 5. (should) On the map such a warning gets a new id with every update

hazards.ts takes the number from ids with '_fea'. For '_clc' ids it falls back to a sum of the words and the time.

Run with the real Québec warning: eccc-QC-WDW-18oq3g8 from the file, -w452pd when the list has it, -1n6fzqx at the next update. Without files it's -1cjwm0o both times.

In Broadcast a picked warning is looked up by its id (following() in lib/broadcast/lead.ts), and Canada's have no list of earlier ids. So the pick is lost without a word and another warning can take its place on air. ARCHITECTURE.md promises the opposite. It lasts until the server restarts, up to seven days.

**What to change:** Solved by giving out only real numbers. Otherwise let hazards.ts take the event's number from both kinds: /^(.+)_(?:fea|clc)/.

## 6. (small) If the feed lets us in and drops us right away, we knock 17,000 times a day

The waiting time goes back to 5 s as soon as the connection is up, not after it has held for a while. Run with a stand-in that takes the connection and closes it 0.1 s later: 16,942 connections in a day and as many lines in the log. Canada could block our address for that, and the list comes from the same address (that they would is a guess).

**What to change:** Go back to 5 s only after the connection has held for some minutes. Until then keep doubling up to five minutes, and don't write the line each time.

## 7. (small) The size limit comes only after the whole file is in memory, and a damaged file can hold the server up

load() reads everything (res.text()), and only readCap looks at the 4 MB limit. Four files of 50 MB at once: memory went from 50 to 651 MB.

The reader also gets slow with many unclosed tags: 480 KB of '<info>' stopped everything for 5.2 s, and 4 MB would by that rate be about six minutes in which nobody gets an answer. The largest real file was 351 KB and took 48 ms.

All this can only come from Canada's own server, so it's unlikely. The load also follows a redirect to any other address, if their server sends one.

**What to change:** Stop reading at about 2 MB (Content-Length first, then count while reading), set redirect: 'error', and refuse a file with more than some hundred <info> or thousand <area> tags before reading it.

## 8. (small) Every early warning has a stray '###' in the middle of its text

348 of the 349 files I loaded have a line '###' in the description. The list's text doesn't, and it orders the last paragraphs differently. For 214 of 238 region entries, file and list text differed. Example: the coastal flooding warning of BC's inner South Coast. People see it until the list takes over.

**What to change:** Drop lines that are only '###'.

## 9. (small) A file with a time in the future can't be taken back

Run: a file whose 'sent' is 5 hours ahead stays for 5.4 hours and more (as long as its end isn't reached), and a file 10 minutes later that says it's over is ignored as older. All 349 real files had a time with its zone, so this is unproven in real life.

**What to change:** Bring nothing from a file whose time is more than a few minutes ahead of ours.

## Checked

I read all of commit 89c07ac58 against its parent. I loaded 349 of Canada's real files (today's 60, Ontario's of Dec 24, the Atlantic office's of Dec 25) and the live list, and ran them through the branch's own code. The branch's own tests pass (154).

**What holds**
- A file can't end, shorten or lower an entry of the list, except for the outline fault above.
- Test and exercise messages bring nothing, and neither do unknown status or msgType values. Cancelled, 'ended' and 'transitioned_out' regions count as over.
- Region names, colors, times and provinces were the same in files and list for every message both had. No file had the same region twice.
- When the list takes over while the server runs, nobody is told twice.

**Addresses**
- Host and path are fixed. A message can't send our server elsewhere (see the note on redirects).
- Entities (billion laughs, external ones) are never opened up. A broken letter code is caught.

**Connection**
- I ran the same steps as listen() against a stand-in server that was silent, sent garbage, refused the queue, closed the channel or connection, took the queue away, or stopped answering. Each time it ended cleanly, with no crash, and the next try comes after 5 s up to 5 min.
- With the feed dead or silent, the list goes on alone.

**Where it runs**
- Not during a build, on Vercel or in the desktop app. The static bundle only takes types from it.
- CANADA_FEED unset or 'on' means on. Only exactly 'off' turns it off.

**amqplib**
- 2.4.5 is the newest version, has no dependencies, and its checksum matches the lock file. The server installs with npm ci, so it gets exactly that one.
- A tiny app with the same Next.js version builds and loads it at the start.

**Log file**
- canada-early.jsonl stops at 20 MB, by reading the code.

**Firewall**
- vps/setup.sh on main only sets rules for incoming traffic and never changes ufw's rule for outgoing, which Ubuntu allows by default. The app's service has no network limits. So port 5671 gets out.

## Not checked

- A real connection to Canada's feed on port 5671, and the real server: its firewall as it is now, or one of the hosting company in front of it.
- Thunderstorm and tornado warnings (folders LAND and WATR) and red ones: none in the files I had.
- Whether the list ever has the squall and high water warnings of water zones. No saved list from Dec 24 was at hand.
- A full build of the app; only a tiny one with the same Next.js version.
- The Android app's own handling, and what a real phone shows.
- The town counts come from GeoNames and only cover regions that had something out today.

My worktree and all files I made are removed.
