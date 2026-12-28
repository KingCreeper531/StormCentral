# Warnings kept through a dead zone (late-and-rest), read

# Reader: late-and-rest

Read: the whole diff and every caller of what changed (queries.ts, ask-sooner.ts, early-warnings, use-real-warnings, new-alerts, providers, follow-phone, kept-warnings, warnings-age, feeds/browser, upstream, cache, the Android path, TanStack Query 5.104.1's cancel and online code).

Ran:
- The branch's own tests for ask-sooner, queries and kept-warnings: 73 pass.
- 13 probes of what the device keeps, on update-29 and on the branch side by side: A-B-A, late answers, other digits, a place with no answer, cancelled in between, clock 5 hours off both ways.
- A simulated page with the app's real query settings, real browser feed and real ask-sooner: 18 kinds of hour-long outage (40 runs each, Daily and Severe), and how soon a new tornado warning reaches the screen in 21 cases (300 to 400 runs each), plus the Android path.

Fine:
- The fault commit 1 is about is cured. The same place written with other digits, a place without an answer, and a wrong clock all behave.
- No warning ever stayed off the open page in any run.
- After short dead spots new warnings show sooner: both services gone for 30 s, mean 19.5 s before, 12.5 s now.
- A readable 429 or 503 is treated as before, also with online events.
- After an hour asleep the warning shows at the same moment on both versions.

Questions per minute in an outage of an hour, 1,000 pages, update-29 then branch (failed ones are tried twice, both counted):
- Weather service unreachable, our server up: weather service 2,370 then 2,400; our server 980 both.
- Weather service hangs: 1,150 then 1,170; our server 1,000 both.
- Weather service fails half the time: 2,230 then 2,870.
- Both unreachable: weather service 12,070 then 12,110; our server 6,010 then 6,020.
- Our server is never asked noticeably more.

Not checked: a real browser, phone or outage; storage full and two tabs only by reading (that code is unchanged); type check, lint and the full test run. The fixes named "tried" passed the branch's ask-sooner and queries tests and my probes in a throwaway copy, and are in /tmp/claude-0/s/321482972071/scratchpad/satread/late-fix.diff. Probes: zz-late.test.ts and zz-outage.test.ts in the same folder. My trees are removed; nothing was changed in branches or pushed.

## (blocks) A tornado warning in force can be missing from what the device keeps, where update-29 kept it

putLocal (hooks/queries.ts) skips the note whenever the open place has any answer, however old, and nothing makes up for it when the person goes back. It takes a narrow chain: the weather service silent for over 4 seconds, a change of place in those seconds, then the app closed and opened again without a signal. I call it blocking because it breaks the condition set for this branch, not because it is common.

Tested on both versions:
(a) Home A, a look at B, back to A. A's late answer brings a Tornado Warning while B is open. Back home the page shows it, but the device keeps nothing of it for 17 s with ask-sooner running, up to 60 s without, and never if the signal goes in that time. Opened again offline: update-29 shows the Tornado Warning, the branch shows nothing. Cause: A's answer is now newer than the last note, so staleTime is 60 s and A isn't asked again at once.
(b) B was open 10 minutes ago and its new question hangs. A's late warning, whose outline also holds B, isn't kept: update-29 shows it offline, the branch nothing.
(c) The same with A's warning cancelled in the late answer: the branch keeps the cancelled Tornado Warning and shows it at B offline; update-29 shows nothing.
(d) On the road: the last spot's late warning that holds the new spot isn't kept when our server's older list for the new spot came first.

**Proposed:** Skip the note only when what is noted now belongs to the open place: compare the key of lastAnswers.get(client)?.asked with the open place's key, instead of asking whether the open place has data. And in localAlertsQuery's staleTime return 0 also when the last note is of another place, so going back asks and notes at once. Tried: cures (a), (b) and (c), keeps the commit's own cure, and the branch's queries and ask-sooner tests pass. (d) stays; it lasts until the new spot's next answer and is small. Please add (a) and (c) as tests.

## (misleads a little) After two unanswered quick questions, new warnings can come up to about half a minute later than on update-29

The second failure starts a full 5 minutes anew, so the rest ends about a minute later than on update-29, although the weather service may have been back for minutes. Weather service unreachable for 100 s, our server fine, warning issued 5.3 to 6.6 minutes after the silence began: time to the screen was 11.8 s on average (24.9 s at most) on update-29, and 23.7 s (58.3 s at most) on the branch. Over the whole 10 minutes it is 23.1 s against 25.0 s on average. With single or shorter failures the branch is clearly faster.

**Proposed:** Count the second rest from the first failure: remember when `unheard` became 1 and set rest to that moment plus REST_MS when it becomes 2; from the third on as now. Tried: 11.7 s on average and 24.7 s at most in that window, and the gain after short dead spots stays.

## (small) Each online event asks the weather service again at once, with no least gap

`online` lifts the rest and plan(true) finds the last answer long ago, so it asks immediately, every time. With only the weather service unreachable, one page asks it 12.5 times a minute with an online event every 10 s and 46.9 times with one every 2 s; update-29 asks 2.4 times in both cases. Our server isn't asked more. It takes a device whose connection really flaps, so 1,000 pages won't do it together. A readable 429 keeps its 5 minutes. But a refusal at the weather service's outer edge can't be read by a browser: two 403 answers I got from api.weather.gov's edge (AkamaiGHost) had no access-control-allow-origin, while its own 200 and 404 had it. Such a refusal arrives as a TypeError, counts as `no answer`, and the next online event ends its rest too.

**Proposed:** In `online`, don't drop the rest to 0 but to no sooner than SOON_MS after the last quick question was sent. Not tried.

## (small) In Severe mode the country's question lifts the rest, also when our server did answer

lineWas() runs for any failed question whose key starts with `alerts`, so also for the national list, asked every 45 s in Severe and Professional. The comment says that is when our server can't be reached either, but when the weather service hangs and our server answers 503 for the country, the error that comes through is the weather service's timeout, not our server's 503. Place questions to the weather service: 1.15 then 1.68 a minute in that case, and 2.33 then 3.31 when the country's question hangs at both while our server answers for the place. No warning is lost by it.

**Proposed:** Lift the rest only for the place's own question (scope === `local`). Not tried.

## (small) Already on update-29: after more than a minute at another place, home's warning isn't kept until home is answered again

Not from this branch. Home has a Tornado Warning, another place is open for 90 s, then home again without a signal: the page shows the warning, the device keeps nothing, and a page opened again offline shows none. The same on update-29 and on the branch. The fix for the first finding does not cure it, because by then the feed's own copy of a minute has run out.

**Proposed:** When a place that already has an answer is opened again, note that answer with its own time (keepLocal with the time it was known) before asking anew. Can be a change of its own.
