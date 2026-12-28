# Reader's findings: for-everyone

Verdict: NOT YET

## 1. (must) Canada (also Germany, and US places on the border): "No longer in effect" is spoken when the list just can't be had

Traced and run (throwaway test with the real useOpening, CalmVoice and keepFailedSources). Place Toronto, warning from Environment Canada in effect, then the server answers failed:["eccc"]. After 16 minutes the page drops a Severe Thunderstorm Warning (kept 15 minutes only), and a Tornado Warning at its end time. The page then shows "Check Environment Canada. We can't tell you there are no warnings for Toronto", but the screen reader is told "No longer in effect for Toronto: Severe Thunderstorm Warning." and "No longer in effect for Toronto: Tornado Warning." Cause: src/components/opening/calm-voice.tsx uses isAnswered(o) (src/lib/opening.ts:707), and that counts the notice "uncovered" as an answer. model.known was false in both runs. The mistake is never put right: when the same warning is back in the list, announceNew says nothing, because it was already said (run: null). The same with a warning that came from Radar's list: 11 minutes after leaving Radar, Berlin and Detroit got "No longer in effect for ...: Tornado Warning." only because that list had become old (Berlin's page then says "Check your national weather service").

**What to change:** Say an end only when the list that held the warning was asked again and is whole. For US warnings that is the place's own list. For Canadian and German ones it is a fresh answer of that service without it in `failed`. The smallest step is `answered = !o.example && model.known` in CalmVoice, but that doesn't cure Detroit (its page counts as answered), so also remember each held warning's source and check that source's list. Add tests for Toronto with failed:["eccc"], and for Berlin and Detroit after Radar's list became old.

## 2. (must) On Settings, News, Alerts and the other pages with only the red bar, a warning that is lowered is told as over while it's still in effect

Seen in a real browser on /settings with the built app: a Severe Thunderstorm Warning tagged DESTRUCTIVE (80 mph) is updated to CONSIDERABLE, same warning, same end time. Spoken: first "Severe Thunderstorm Warning until 6:02 AM. Take cover now. Wichita is inside the warning area.", then "No longer in effect for Wichita: Severe Thunderstorm Warning." The warning was in effect the whole time. Same in the throwaway test: Flash Flood Emergency lowered to Flash Flood Warning gives "No longer in effect for Norman: Flash Flood Emergency." with no word that a Flash Flood Warning is still on. If the storm warning goes back up to DESTRUCTIVE, nothing is said at all (run: null), so the last thing heard stays "No longer in effect". Cause: announceOver(..., red = true) in src/lib/calm-words.ts leaves warnings that aren't red out of what's still in effect.

**What to change:** Let `red` decide only which warnings are remembered. Whether one is over, and what is "Still in effect", must be looked up among all warnings to act on, orange ones too. For an emergency that became a plain warning, name the plain one as still in effect. Add both cases as tests with red = true.

## 3. (should) A tornado warning that ran out by the clock is told as over from an old list, if another warning is still on

Run: Norman has a Tornado Warning and a Flash Flood Warning. The newest list is from 12:00 PM and nothing newer comes, the tornado warning's end is 12:08. At 12:09, with a list 9 minutes old, it's told "No longer in effect for Norman: Tornado Warning. Still in effect: Flash Flood Warning." Nobody has asked since, so a new tornado warning issued at 12:05 would be unknown. With the tornado warning alone, the app holds back in the same minute and shows "We couldn't check for a new one since 12:00 PM CST." and nothing is spoken. The difference comes only from the second warning. It lasts until the list is 10 minutes old, or until the next answer.

**What to change:** When a warning leaves because its time ran out, and not because a newer list lacks it, wait with the sentence until a list made after its end has come.

## 4. (should) The next tornado warning right beside the place isn't mentioned, only that the first one is over

Run: Norman's Tornado Warning is gone and the next one's area begins right beside the place (within about 2 km). The page shows "Tornado Warning right beside Norman". The screen reader is told only "No longer in effect for Norman: Tornado Warning." That sounds like the danger has passed. model.known already leaves out this case ("beside"), CalmVoice doesn't.

**What to change:** With the notice "beside", add its line to the sentence ("... Tornado Warning right beside Norman."), or don't say the end while it's on.

## 5. (should) A real warning during a practice is told twice, the second time into the notice "This is real"

Seen in the browser: during the practice a real Tornado Warning comes. The notice (dialog[data-real-warning]) opens and takes the focus to "This is real". 502 ms later the alarm "Tornado Warning until 6:02 AM. Take cover now. Wichita is inside the warning area." is put into the same dialog as role=alert. src/components/opening/opening-host.tsx leaves out only [data-practice]. An alarm interrupts, so it can cut off "This is real" and that the practice has stopped, which is what the person needs just then. That it interrupts in a given screen reader is unproven, none was available. The text put in twice is proven.

**What to change:** Leave out [data-real-warning] too: `!dialog.matches("[data-practice],[data-real-warning]")`. The notice says it all itself.

## 6. (should) The new skip link throws people out of the open part of Settings

Seen in the browser: open /settings#alerts, press Tab (focus on "Skip to the page"), press Enter. The address becomes /settings#main, the open tab changes from Alerts to General, and the "Notify me" switch is gone. Cause: hashSection() in src/components/settings/app-settings.tsx:382 takes the open tab from the address and falls back to "general" for "main". Somebody using the keyboard who wants to switch on notifications in a storm lands in the wrong part without being told.

**What to change:** Let the skip link move the focus to #main without changing the address (preventDefault and focus), or let Settings ignore "#main" and keep its tab. Add it to scripts/for-everyone.mjs.

## 7. (small) Somebody who can't hear still sees nothing of a new warning while a window covers the page

Seen in the browser at phone size: the place search is open and somebody types "Moo" when a Tornado Warning comes. The alarm is now spoken into the search, but the screen shows only the search with its results and not a word of the warning. This was so before the branch too, so it's not a step back. The branch cures it only for people who hear a screen reader.

**What to change:** Later, on its own: a visible red line at the top of an open window, without moving the focus.

## Checked

Read the whole difference (11 commits, 38 files) and the code around it.

Related tests: 31 files, 451 tests, all pass. The branch's own browser script scripts/for-everyone.mjs, run on a fresh build with Chromium: all 120 checks are right. It has no test for the cases above.

Own throwaway tests (12 cases) and an own browser script (4 ways: Settings with the skip link, a real warning during a practice, a lowered warning on /settings, typing while the alarm comes). No weather service was asked. The worktree and the files I made are removed.

Answers to the questions:
- Can a new, worse warning be missed or drowned? Not on the usual way. The alarm comes 300 ms after the change, the calm message 100 ms later and in a region that waits its turn. Thunderstorm to tornado: the alarm for the tornado, then "No longer in effect for Norman: Severe Thunderstorm Warning. Still in effect: Tornado Warning." The exception is a warning that was wrongly told as over before: when it's back or goes back up, nothing is said (first two findings).
- Told twice in a harmful way? Only into the notice during a practice.
- "Has ended" when it hasn't? Silent, as it should be: two warnings of the same name with one gone, another place chosen, only the country's list stands in (all run), and no connection, unknown or old US list (by the code). Wrong: Canada and Germany, lowered warnings on the red-only pages, and a run-out by the clock beside a second warning.
- Does the alarm steal the focus or close anything? No. In the browser the focus stayed in the search field, the letters typed before and after gave "Moore", and the search stayed open. After "Open radar" the focus goes to the page only if nothing else has it.
- Visible changes beyond the skip link: with reduced motion the radar loop stands still on the newest picture until somebody presses play (meant that way). Otherwise only larger touch areas, one heading's level, and an extra empty box around each switch, which by the code takes no room.

## Not checked

No real screen reader (VoiceOver, TalkBack, NVDA, JAWS): what one does with an alarm that is put into a window while the window's own title is read is unproven. Only Chromium, no Safari or Firefox, no real phone, not the installed Windows, Mac or Android apps.

An alarm that comes in the fraction of a second in which a window is closing could be lost with it: only seen in the code, not produced.

The switches' extra box was judged from the code, not compared picture by picture with the version before. The translations of the new sentences were not read by somebody who speaks those languages. Whether the branch fits together with today's newer main (b3c8f86a9) was not tried.
