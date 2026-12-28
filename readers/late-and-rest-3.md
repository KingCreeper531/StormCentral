# Late and rest: the last doubter, with the 900 made-up storm days once more

# Reader: READY

Commit 5e554e773 against its parent c1b498932 and update-29 (e47950896). READY, but I would take the one-line cure in finding 1 along before it goes live: it is a rare step back from update-29, made by this commit.

1. CURES: all are in, and they mean the same as the tried ones.
- Same objects changed inside: no place in src sorts, pushes to or assigns into an alerts list or an alert's id (by grep), so comparing the ids later sees the same thing.
- Empty list: it removes the note. After that, "nothing kept" equals "nothing known", and nothing is written until something changes.
- After a reload: keptKey is empty and never equals a key, so the first answer is written. Reload without a signal, away and back, then an answer without the warning: the same as update-29 at every step.
- Storage that refuses (full, or blocked altogether): after a refused write keepShown doesn't try again by itself; the next answer writes. Back on the device 15 to 16 s after storage works again, update-29 16 to 17 s.
- The reader's other cases (f1, f3, f4, f5) run again on both: as told. In the listChanged case, a warning kept beside an older list now goes after about 4 instead of 4.5 minutes when the app is opened again and the list doesn't have it.

2. SIMULATION: all 900 days (400 ordinary, 500 jumpy), each version with the same random waits. Seconds are added up over all warnings, update-29 -> this commit.
- Page lacks a warning in force: ordinary 91,530 -> 91,072; jumpy 90,595 -> 88,958.
- Device lacks one: ordinary 107,965 -> 91,645; jumpy 108,118 -> 88,512.
- Device lacks one the page or app knew of: 16,487 -> 622; jumpy 17,941 -> 0.
- Device keeps one the app knew was over: 8 -> 0; jumpy 220 -> 0.
- Single warnings do come later on the page than on update-29: ordinary 74 times (1 over 60 s, longest 174 s, day 383) against 90 times sooner; jumpy 153 times (7 over 60 s, longest 160 s, day 349) against 216 sooner. The traces of days 383, 122 and 349 show only that a question fell on another second, before or after the line dropped. Update-29 against itself with other random waits gives the same spread. So: chance, not the commit.
- At the same moment and with the same knowledge, the device was never worse than update-29 in the 900 days. In 1,000 further ordinary days it was, 13 times (finding 2).
- The device now keeps cancelled warnings the app does NOT yet know are over for longer (ordinary 60,313 -> 85,986 s), because it now matches the page (86,663 s).
- A fault in the simulation itself, not in the app: a request still hanging at the end of a day blocked that place for all later days, which spoils the doubter's jumpy numbers. I cured it in my copy; the numbers above are from after that.

3. OUTAGE: all 21 cases, 120 runs each. Weather service away for 100 s, warning after five minutes: mean 12.3 s (longest 23.8) on update-29, 11.9 s (longest 24.7) here, exactly as told. No warning missed in any case. Three other cases are 0.4 to 1.5 s slower on average.

4. CLOCK: if it is wrong and stays evenly wrong, no answer is from after "now", so the cap does nothing; 1 h and 5 h fast gave the right warning in all 40 minutes. When the clock is set BACK while the page is open, yes, the older answer can win: finding 1.

TESTS: src/hooks, kept-warnings, alerts and warnings-age, 471 tests. Two of nine runs on this commit had one failure. The one I could name is use-past-in-view.test.ts ("says none only once..."), on a very busy machine; I didn't catch the name of the other. This commit doesn't touch that file.

NOT CHECKED: a real browser, phone or outage; the Android app itself; type check, lint, build and the full test run; the drawn page. Eight unhandled rejections that my clock probe printed on every version alike; I didn't look into them. Nothing was changed in branches or pushed; my worktrees are removed.

## (misleads a little) After a fast clock is put right by more than 30 minutes, a tornado warning can vanish from the page

New in this commit. In src/hooks/queries.ts, knownAlerts caps only the cached answers at now (line 264). The last answer and the place's own are not capped (line 267). With the clock set back, those two keep a time in the future, the capped newer answer looks more than 30 minutes older, and it is dropped.

Probe: home's own list is old and empty; a place nearby then gets a newer list with a tornado warning that covers home; the user looks at a far place; the clock is put right; the user goes back home.
- Clock 1 h or 5 h fast, no signal: update-29 shows the tornado warning for 29 more minutes. This commit shows no warning at once and for all 32 minutes watched, and counts it as answered, so without the mark for 'not seen'.
- 45 minutes fast: gone from the page as well; the app's best knowledge has it again only after 14 minutes.
- With a signal: missing at the first look 2 s after coming home, back by the next look a minute later.
- 24 minutes fast: no difference.

It breaks the rule 'never missing, never none when unseen', but it needs a clock over 30 minutes fast, put right while the page is open, exactly this path through the places, and no answer for home. The cap also cures a likelier case: after such a correction update-29 showed no warning (marked as not seen) for 29 minutes, and this commit shows it throughout. That is why I don't block.

**Proposed:** Cap all three in knownAlerts: { ...last, at: Math.min(last.at, Date.now()) } for the last answer and at: Math.min(knownAt(own), Date.now()) for the place's own. Capping only one of the two doesn't help (tried). With both, every probe case is like update-29, all eight earlier clock cases stay right, 471 tests pass, and the 900 simulated days come out identical to this commit. A test for the path above should go with it.

## (small) At a place without an answer of its own, the device can still differ from the page, and sometimes be worse than update-29

Not from this commit: the parent c1b498932 has it too. keepShown returns when the open place has no answer of its own (src/hooks/ask-sooner.ts line 67), so the device keeps the list of the place opened before. Example: near, with a tornado warning; then home with an old empty list, which empties the device; then a third place that can't be reached. The page shows the tornado warning, the device has nothing.

Never worse than update-29 at the same moment in the 900 days. In 1,000 further ordinary days (seeds 1001 to 2000):
- 9 times, 329 s together, the device lacked a warning in force that the page showed and update-29 had kept (longest 132 s, day 1684).
- 4 times, 195 s together, it kept one the app knew was over there (longest 121 s, day 1830).
- The other way round, update-29 lacked one 1,100 times, 35,378 s together.

The doubter had named this gap as open and 'the same on update-29'; it isn't always. It matters only if the app is closed and opened again without a signal in those seconds.

**Proposed:** Nothing needed for this update. Later: when the open place has no answer of its own, compare what the device would show there with what the page shows, and keep the page's list if they differ. I tried simply writing the last answer again: it removed all 13 cases against update-29 but made 8 others worse than this commit (607 s together), so that is not the cure.
