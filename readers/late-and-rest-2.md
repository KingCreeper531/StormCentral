# What the device keeps through a dead zone (7fa6704d5)

# Reader: late-and-rest, the commits after c471674f6 (head 7fa6704d5)

READ: the diff c471674f6..7fa6704d5; every caller of keepWarnings, keptKey, putLocal, keepLocal, lastAnswers and knownAlerts; the browser feed's late path; device-clock and clock-watcher; showKeptWarnings; early-warnings and use-real-warnings; the opening's age lines; and where the Android app keeps things.

THE FIRST READER'S FIVE POINTS on the new head, with their probes:
1. Warning missing from the device: (a) is cured. (b) and (c) are cured only while the quicker questions aren't running yet, about the page's first 8 seconds. After that both are back (first finding). (d) is still there.
2. Second rest: cured. In their window (100 s without the weather service, warning 5.3 to 6.6 min after) the mean is 12.3 s on update-29 and 11.9 s here, the longest 23.8 s and 24.7 s. The gain after short dead spots stays: 19.8 s before, 11.2 s now after 30 s without either service. In the 21 cases of 120 runs each no warning was missed.
3. "Online" events: cured. The weather service is asked 7.9 times a minute with an event every 10 s or every 2 s (12.5 and 46.9 before the cure, 2.4 on update-29). Our server isn't asked more.
4. The country's question lifting the rest: cured (2.34 a minute, update-29 2.33).
5. Home's warning after 90 s away: cured with the quicker questions running, with its true age. Not when their code never loads; that is as on update-29.

FINE, both versions side by side:
- A-B-A and A-B-C-A within a fraction of a second, with and without a signal.
- Cancelled while away, then no signal: page and device keep it with its true age (306 s, later 906 s). It goes with the next answer.
- Ended while away: not shown when opened again.
- An own empty list older or newer than another place's full one, with one outline over both: the device keeps what the page shows.
- Our server's older list after the weather service's newer one.
- A place in Canada and back home.
- Storage full or refused: nothing breaks. If a new list doesn't fit, the last one stays, also with a cancelled warning in it, as on update-29.
- Clock 5 h slow or fast, and one put right from slow.
- Two tabs at two places: the last to write wins, as on update-29.
- Android: the page's kept list is the same code in the app's web view. The background checks keep their own list outside it, and this diff doesn't touch that. My place-switching cases gave the same there.
- Opened offline, the words are "Last checked 4:51 PM CDT, 9 min ago. There may be a newer warning we can't see."

WRITING: keepShown runs on answers for the open place and on a change of place, never on a render. With 300 warnings (760 kB) and a storm's warning on, an hour had 159 writes for 160 answers, the same as update-29. With another place's list beside it and a clock that ticks it was 233; two per answer is the most. One write takes 10 ms in Chromium here, and 14 ms (worst 160) with the processor slowed six times.

The branch's own tests for these files pass (86).

NOT CHECKED: a real phone, browser session or outage; Safari itself; whether the quicker questions' code really loads offline; lint and the full test run; the national list only by reading (it isn't kept on the device). c471674f6 and older was read by the first reader.

My worktrees are removed, nothing was changed in branches or pushed. The cure I tried and my probes are in /tmp/claude-0/s/321482972071/scratchpad/lateread-probes (tried.diff, zz-*.test.ts). With it the type check and all 517 tests in src/hooks, kept-warnings, alerts and warnings-age pass.

## (blocks) (b) and (c) of the first finding are back once the quicker questions run: a tornado warning in force is missing from the device, or a cancelled one is kept, where update-29 had it right

7fa6704d5 brings them back. When a place is opened, keepShown writes that place's old list at once, so keptKey is the open place. putLocal then skips the late answer of the place just left, and nothing looks again, because the cache listener calls keepShown only for the open place's own answers.

The branch's own test for this ('takes a late answer where the open place has only an old one') never starts askSooner. With the one line `stopSoon = askSooner(client)` added, both halves fail at 7fa6704d5. The same test passes at 3617b03b1 and on update-29. The first reader's probes 4 and 5 with askSooner running say the same.

The case: near B was open 10 minutes ago, home A's answer is slow, B is opened again and its new question hangs. A's late answer arrives, and its outline holds B.
- New tornado warning: update-29 shows it at B offline, the branch shows nothing.
- Tornado warning cancelled: update-29 shows nothing, the branch keeps it for B, told as 9 minutes old.
Both lasted the whole 5 minutes I ran, for as long as B's question fails. Case (d), our server's older list for the new spot, was missing from the device for about 55 s.

It takes a narrow chain and then an app closed and opened without a signal. I call it blocking because it breaks the condition set for this branch and the commit says it is cured, not because it is common.

**Proposed:** Two changes, both needed (tried, in tried.diff):
1. In the cache listener, call keepShown for the open place after every place's successful answer (name 'alerts', scope 'local'), not only its own.
2. In keepShown, compare `here` with what was really kept last (the ids of that list, noted in keepWarnings), not with the place's own list. Otherwise (c) stays: the own list and `here` are both empty, while the device still has the cancelled warning.
This cures (b), (c) and also (d) while the quicker questions run. Please start askSooner in the branch's test.

## (misleads a little) After a clock that was fast is put right, a tornado warning is off the page for 29 minutes (already on update-29), and now off the device too

Clock 1 h or 5 h fast, another place looked at, then home with a tornado warning. The clock is put right while the page is open, with a signal and with the app's own clock watcher running. The other place's answer still carries a time in the future, so in lastKnown it is the newest, and home's fresh answers count as more than 30 minutes older and are dropped.

The page's list for home was empty for 29 minutes on both versions, until the other place left the cache. The page then counts as not answered, so it doesn't say 'none', and the country's list may still show the warning where it's loaded.

New on the branch: update-29's device kept home's warning all that time, but here keepShown writes the empty list over each fresh answer, so the device had nothing for the same 29 minutes. With only one place looked at, or a slow clock put right, all is well. It is rare: it needs a clock more than 30 minutes fast that is put right while the page is open.

**Proposed:** In knownAlerts (hooks/queries.ts) no answer may be newer than now: `at: Math.min(knownAt(state), Date.now())`. Tried: page and device keep the warning in every minute, and the tests pass.

## (misleads a little) Opened without a signal at another place, a look around takes home's county-wide warnings off the device

Home's kept list has a Tornado Warning whose outline also holds the near place, and a county-wide Hurricane Warning. The app is opened offline at the near place, so it shows only the part that holds there (`elsewhere`). After a look at any other place and back, keepShown writes that part over home's whole list. Opened again at home offline, update-29 shows both warnings, the branch only the Tornado Warning. The same on Android. It needs the quicker questions' code to load offline.

**Proposed:** In keepShown, leave the note alone when the list shown was itself kept for another place: `if (!own?.data || own.data.elsewhere) return;`. Tried, cures it.

## (small) A warning that came from the neighbouring place's list is lost after reopening, when only our server answers with a list from before it

keepShown puts the neighbour's newer warning into home's list but leaves home's older `listChanged` and age. Case: the app is closed and opened again within a minute or two of a new tornado warning, the weather service can't be reached, and our server's list is newer than home's but from before the warning. `newest` then takes our server's list, and the tornado warning is gone from the page and the device until a newer list comes. Update-29 kept it, because its note was the neighbour's list with that list's own time. Not on Android, which doesn't ask our server.

**Proposed:** When `here` has a warning sent after the own list last changed, note the time that warning was sent as `listChanged`. Tried: the warning stays in that case. Beyond 5 minutes of age `newest` still gives way, so it is a partial cure.

## (small) Warnings that reach the page by another way aren't kept for up to about 20 seconds (as on update-29)

early-warnings.ts and use-real-warnings.ts put answers into the page with setQueryData alone. keepShown does run then, but it compares with the place's own list, which is that same answer, and writes nothing. The page showed the tornado warning and the device kept nothing for 17 to 19 s, on both versions. No step back, but the commit says the device keeps what the page shows.

**Proposed:** The second change of the first finding cures it: compared by ids with what was really kept, it was on the device within a second or two.

## (small) A late answer whose warning also holds the open place isn't drawn there until that place's next answer (as on update-29)

In cases (b) and (d) knownAlerts would give the tornado warning for the open place as soon as the late answer is there. But useKnownAlerts works it out anew only when the place's own data changes. By the test's copy of that rule the page went on showing nothing on both versions, for as long as the open place's own question failed. A cancelled one stays up in the same way.

**Proposed:** Not for this branch. Later: let useKnownAlerts also look again when another place's local answer arrives. Not tried.

# The doubter: each finding tried again

## (b) and (c) of the first finding are back once the quicker questions run: a tornado warning in force is missing from the device, or a cancelled one is kept, where update-29 had it right

real: True; newInBranch: True; blocks: True

I made it happen with my own test, with the app's real retry rules and askSooner started 8 s after opening, as the app does. The near place was open 10 minutes ago. Home's weather service answer takes 9 s. The near place is opened again and its questions hang.

(b) New tornado warning: update-29 has it on the device for all 6 minutes I ran, the branch has nothing. Opened again offline, update-29 shows Tornado Warning and the branch shows nothing.
(c) Cancelled: update-29 has nothing on the device. The branch keeps the cancelled warning all 6 minutes and shows it when opened again offline, with its age of 10 minutes and more.
(d) Our server's older list for the near place: the device lacks the warning for about 45 s. After that the branch is right and update-29 loses it for the rest of the time.

The branch's own test, with only the askSooner line added, fails at 7fa6704d5.

It is rare, and on the whole the branch is much better than update-29. I ran made-up storm days of 25 minutes each through both, with the same moves and the same network trouble:
- 400 ordinary days: the device lacked a warning in force that the page or the app knew of for 14,022 s on update-29 and 655 s on the branch. The branch was the worse one 4 times, 49 s in all.
- 500 days with much jumping between two near places: 19,142 s against 856 s. The branch was the worse one 17 times for a missing warning (533 s, up to 60 s each) and once for a cancelled one (9 s).

While it lasts, the page itself doesn't show the new warning, or still shows the cancelled one, on both versions (last finding). So somebody is misled beyond update-29 only when the app is closed and opened again without a signal.

I say it blocks because it breaks the rule 'never missing where update-29 has it', the commit says it is cured, and the cure is small. It is not a danger that many would meet.

**Smallest fix:** Both changes are needed. With only the first, (c) stays. With only the second, (b), (c) and (d) stay.
1. src/hooks/ask-sooner.ts, cache listener: move the queueMicrotask with keepShown out of the open place's branch, so it runs after every successful answer with name 'alerts' and scope 'local' while a place is open.
2. In src/lib/kept-warnings.ts note the ids of the list written last (keptIds). In keepShown write when keptKey differs or keptIds differs from the ids of `here`.

Add `stopSoon = askSooner(client)` to the branch's 'takes a late answer...' test.

Tried: (b), (c) and (d) are right. In the same 900 storm days the device never kept a warning the app knew was over. It was behind update-29 once, for 5 s, because the retry came at another moment. Together with the changes for the next three findings, the five test files for this part pass (96 tests) and so does tsc. The diff is /tmp/claude-0/s/321482972071/scratchpad/lateread/fix-as-tried.diff (its `resetKept` is only for my tests, leave it out).

## After a clock that was fast is put right, a tornado warning is off the page for 29 minutes (already on update-29), and now off the device too

real: True; newInBranch: False; blocks: False

I made it happen with the app's clock watcher running. The clock was 1 h or 5 h fast, a far place was looked at, then home with a tornado warning, then the clock was put right with a signal.
- Page: empty for 29 minutes on both versions, then right. It counts as not answered all that time, so it doesn't say 'none'.
- Device: update-29 has the warning in all 40 minutes. The branch has nothing for the same 29 to 30 minutes. Only this half is new.

All was well on both versions with a clock 24 minutes fast, 1 h slow, with no other place looked at, with a near place in the same warning, and with a clock that stays wrong.

It needs a clock more than 30 minutes fast that is put right while the page is open, after a look at another place. That is very rare, and the worse half is on update-29 already. The page's half still deserves the one-line cure.

**Smallest fix:** In knownAlerts (src/hooks/queries.ts): `at: Math.min(knownAt(state as OwnAnswer), Date.now())` for the cached answers. Tried: page and device have the warning in every minute of all eight clock cases. The storm days and the existing tests show no step back.

## Opened without a signal at another place, a look around takes home's county-wide warnings off the device

real: True; newInBranch: True; blocks: False

I made it happen, also with our server never answering, as on Android. Kept at home: a Tornado Warning whose outline holds the near place too, and a county-wide Hurricane Warning. The app is opened offline at the near place, then a far place, then back. On the branch the note is now the near place's, with only the Tornado Warning. Opened again at home offline, update-29 shows both warnings, the branch only the Tornado Warning.

Without the look around, or going straight home, both versions are the same.

I don't let it block, because it never leaves an empty page. By the code, the note is only written over when a drawn warning also holds the near place, and home still shows that one. The page also knows then that the list is only a part. It takes two reopenings without a signal and a look around between them. But it is a warning that update-29 keeps, and the cure is one condition in the function that has to be changed anyway, so put it in the same commit.

**Smallest fix:** In keepShown: `if (!own?.data || (own.data.elsewhere && !keptKey)) return;`, so the note is left alone only as long as this page has noted nothing itself.

The reader's version (`|| own.data.elsewhere` alone) cures this case but takes something away. If the far place did answer in between, home's note is gone anyway, and back at the near place the page shows the Tornado Warning while the device has nothing. The branch keeps it there today. With `!keptKey` both cases are right. Tried.

## A warning that came from the neighbouring place's list is lost after reopening, when only our server answers with a list from before it

real: True; newInBranch: True; blocks: False

I made it happen. Home's list is older, the near place's newer list has a tornado warning, and back home the weather service doesn't answer. The app is closed and opened again after 20 s, and our server answers with a list from between the two.
- Branch: the page shows the warning for a moment, then it is gone from page and device, and the page counts as answered, so it can say there are none. That lasted as long as our server had nothing newer.
- Update-29: keeps it about 4.5 minutes, then loses it too.
The same when our server says its list is old. Opened after 6 minutes, both versions lose it at once. With a server list from before home's own, both keep it.

It takes five things together within a few minutes, and in life it ends with our server's next list. So I call it small, though a wrong 'none' is the bad kind of mistake.

I didn't check the remark that Android isn't concerned.

**Smallest fix:** In keepShown, when the list has a `listChanged`, write it as the later of that and the newest `sent` among the warnings in `here`. Tried: the warning stays about 4 minutes, almost as long as on update-29. The price is the same as there: after reopening, a warning that was cancelled in between can also stay up to 5 minutes. One expression in a line that is being changed anyway, so take it along.

## Warnings that reach the page by another way aren't kept for up to about 20 seconds (as on update-29)

real: True; newInBranch: False; blocks: False

I made it happen by putting an answer in with setQueryData alone, as early-warnings.ts and use-real-warnings.ts do. The page has the tornado warning at once, the device has it after 17 s on both versions. The other way round too: a cancelled one stays on the device for 17 s on the branch and 19 s on update-29. Before the quicker questions run it takes up to a minute on both. The page itself is right all the time, so this only counts if the app is closed in those seconds and opened without a signal. No step back.

Still open after the cures, and the same on update-29: at a place that has no answer of its own yet, the page can show a neighbour's warning while the device has nothing for that place (up to 196 s in my storm days).

**Smallest fix:** Nothing of its own: comparing by the ids that were really kept (second change of the first finding) cures it once the quicker questions run. Tried: right within 1 s, for a new warning and for a cancelled one.

## A late answer whose warning also holds the open place isn't drawn there until that place's next answer (as on update-29)

real: True; newInBranch: False; blocks: False

Real by reading: useKnownAlerts works its list out in a useMemo that depends only on the client, the place and the place's own data and time. Another place's answer changes none of them.

With a copy of that rule in my test, the page went on without the tornado warning for all 6 minutes that the open place's own question hung, though the app already had it. The cancelled one stayed up just as long. Both versions were the same. In the 500 days with much jumping it happened 25 times on both versions, up to 60 s each. In the 400 ordinary days it happened 4 times, up to 25 s.

I couldn't see it in a real drawn page, because there is no browser environment for tests in the repository. A part of the page that is opened new in that time would work it out afresh.

It isn't this branch's doing. But it is about the page itself, not only the device, so it should be done soon after.

**Smallest fix:** Not in this branch. Later: let useKnownAlerts also depend on when any local alerts answer last arrived, for example a useSyncExternalStore on the query cache that returns the newest dataUpdatedAt of the ['alerts','local'] entries, added to the useMemo's list. Not tried.
