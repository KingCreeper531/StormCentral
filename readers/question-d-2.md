# Second look: question-d

Verdict: NOT YET

## The first report's points

- **cured**: 1. The checks must vote on the number itself, not on the difference
  along.py, count(): each of the eight checks is printed with its own share and range. stands() keeps the word only if every check gives the same word or lies within 3 points. The end of the path is shown without a vote. In my made-up runs words stood and fell as this rule says. What is left is which votes make sense and which word counts when two are named (findings 1 and 4).
- **cured**: 2. Wrong hours in the record
  count() moves the tornadoes unwarned at both places, takes off what fits 60 or 120 minutes minus what fits 180 on the same side, and gives the result a vote. RULES.md says under 'What it can't show' that wrong times make the number too high. The author's way of building it is sound as an upper limit: in 12 made-up runs it always took off more than was really wrong. Its wording and a missing upper stop are in finding 5.
- **half cured**: 3. 'Of 100 places' was one point for each tornado
  The title and the sentence now speak of tornadoes and the tenth minute. rest() and count() print the share over all places from the tenth minute to the end, each tornado once. But the sentence still names a larger group than is counted: tornadoes that moved less than 2 km are left out, and the sentence doesn't say so (finding 2).
- **cured**: 4. 'Fewer without warning later on' could be plainly false
  answer() now says 'fewer with less than 5 minutes or none'. 'And fewer without any warning' is added only if the difference in 'none at all' has its own range below zero. That difference is printed with its range. The first reader's example, everyone warned 4 minutes ahead, is now a test and gives the right words.
- **cured**: 5. Only one word named when the range crosses a border
  words(lo, hi) takes the word from both ends of the range. In my runs the script printed 'some to many' at 25.6 and 'no word (under 10) to some' at 10.1. The tests check 8 to 12 and 23 to 27.
- **cured**: 6. 'One warning only' didn't test the doubt about old warnings
  The wrong sentence is gone. A new check with a vote counts only warnings sent from the tornado's first minute on, or lying over its start when it began. A test with an old warning along the way gives 100 of 100 for this check against 0 for the number, and the word goes. One sentence about it is a little too simple (finding 6).
- **cured**: 7. The check with recorded places mostly looks at endings
  The three groups are printed apart: ended within 2 minutes of the tenth, a recorded place in between, place worked out. I rebuilt the list and got the same 1,135, 326 and 1,900. RULES.md says that for the 1,900 only the run with moved places tests the guess.
- **cured**: 8. 'Gone if all starting times were wrong by N minutes'
  It is gone from along.py. Instead the number itself is printed with all times 1, 3 and 5 minutes earlier and later.
- **cured**: 9. No fake control
  points() has two more rows: the start itself ten minutes later, and the place equally far on the other side. Both are printed with their difference to the start. RULES.md forbids giving the fall without saying how much of it the start itself shows ten minutes later.
- **cured**: 10. The border at 10 minutes lies on a heap of rounded times
  RULES.md names the 553 tornadoes of exactly 10 minutes. 12 minutes and longer (2,504) has a vote, 15 and longer (1,810) is shown. I got the same three numbers.
- **cured**: 11. The test against December had no numbers, no limits and no stop
  The eight shares in count.py are the ones in December's tables, and I worked out 53.0 and 37.9 again from them. I ran the real commands on made-up warning files built to match December: PASSED. With every warning one minute late: NOT PASSED (51.3 against 53.0, 36.3 against 37.9). Without the file, along.py refuses. One new gap: the file never goes away again (finding 3).
- **cured**: 12. 'Few' can sound like safety
  Below 10 there is no word. 'Few', 'only' and 'most were warned' are on the list of what the page may not say. The number is printed as '1 in N', and 'nobody knows beforehand how long a tornado will last' has to stand with it.
- **cured**: 13. Two neighbors missing from the list of papers
  Schoor 2018 and Brotzge and Erickson 2010 are in RULES.md, marked as search summary, with a note that they couldn't be opened. The page has to name the 2010 paper beside the number.
- **cured**: 14. Loose ends in the script
  'On already' now uses single warnings, and the case of the same minute is named. Tests cover both. files() reads the year before and after, never past 2022. There is a rehearsal with files in Iowa State's format, and made-up.txt now contains the run with moved places. count.py's own questions refuse without a file go-abc (I tried both commands). get.sh names the file versions, and the tornado files it names gave the same list of 3,361.

## New

### 1. (must) The author's decision: show 'all times 5 minutes earlier' without a vote, and 'all times 5 minutes later' too

It isn't true that the check takes the word away whatever the truth is. It depends on where the number lies. I put made-up warnings on the real 3,361 tornadoes, with sending times that fit December's published shares at the start, and ran the study's own count().

Example: number 20.5. All times 5 minutes earlier gives 27.9, 5 minutes later gives 18.3. The word goes, although no time is wrong. With 15.8 (23.7 earlier) 'some' stands. With 28.2 (34.6 earlier) 'many' stands.

Over three kinds of made-up warnings, 'earlier' cost the word for numbers from about 18 to 25. 'Later' does the same on the other side when warnings hold on for a while after the tornado: 12.6 became 7.6, and 27.9 became 23.8, and each time the word went. Together they left 'some' only a strip 3 to 7 points wide out of its 15.

So the vote mostly tells where the number lies, not whether it's right. All 3,361 times wrong by 5 minutes in the same direction isn't a likely error of the record. It is another question: 'less than 10 minutes'. The reason in RULES.md, 'because the record's times are that uncertain', fits single times, not all of them the same way.

If each tornado's time is off on its own by up to 5 minutes, the number moved by 1.2 points at most (20.5 became 21.5).

'In both made-up runs it alone took the word away' is also wrong: the second number was 7.4, and below 10 there is no word to take. Those two runs exaggerate as well, because every late warning in them was sent 0 to 4 minutes after the start.

**What to change:** Take the vote from both runs, not only from 'earlier'. Otherwise only the check that pulls the number down keeps a vote. Always print both right beside the number, and make the page say it: 'If all times in the record were 5 minutes too late, it would be X; if they were 5 minutes too early, Y.' Show the run with each time off on its own by up to 5 minutes as well, without a vote, since it would hardly ever fail. Correct the two sentences in RULES.md. Write this down before the go. Keeping the vote would also be honest, but then RULES.md should say beforehand at which numbers a word is possible at all.

### 2. (should) The sentence for the page names more tornadoes than are counted

The fixed sentence says 'Of 100 tornadoes that lasted at least ten minutes'. By the record 3,650 did. Counted are 3,361: 255 that had moved less than 2 km by then and 34 with odd speeds are left out, together 8 of 100. RULES.md says so under 'The tornadoes', but the sentence doesn't.

**What to change:** 'Of 100 tornadoes that lasted at least ten minutes and had moved on by at least 2 km, N had given ...'. Beside it: lower 48 states, 2008 to 2022, by the official record.

### 3. (should) The gate against December stays open once it has been passed

count.py writes december-passed when the test passes, but never removes it. I tried it with made-up files: passed first, then every warning one minute late. The test said NOT PASSED, the old file was still there, and along.py laid the warnings and printed the number. The file also doesn't know which code passed.

**What to change:** Delete the file at the start of every 'december' run. Write a fingerprint of count.py, along.py and tornadoes.py into it, and let along.py refuse if it doesn't match. Add to RULES.md that the limits of 2 points and 1 point stay as they are, even if the test fails.

### 4. (should) With two words named, the rules don't say which one the checks are held against

RULES.md says both words are named if the range crosses a border, and that every check must give 'the same word'. If the page would say 'some to many', is a check with 'many' the same word? The code takes the word of the middle value: a number of 24.9 with a check of 28.1 loses its words, though 'many' was one of them. Someone could argue about that after the result. It's also open what the page says when the range runs from 8.9 to 11.3: the script prints 'no word (under 10) to some'.

**What to change:** Write into RULES.md what the code does: the word of the middle value counts for the checks. And: if the lower end of the range is under 10, the page gives no word.

### 5. (should) The wrong-hour check is sound, but 'the most it can be' says too much, and it has no upper stop

Is it sound? Yes. I laid made-up warnings around all 18,350 tornadoes, added empty ones nearby, and gave 0, 3, 5 or 8 of 100 a wrong hour. It always took off more than was really wrong, never less: 146 with none wrong, 216 with 73 wrong, 330 with 207 wrong. It's also the better choice: in the calm runs the way already in count.py, 30 minutes farther out, took off up to twice as much.

Three things to know:
(1) It takes off 2 to 4 points even when no time is wrong. The reason isn't only storms that last. A warning really sent 20 to 60 minutes too late also fits 'an hour off'.
(2) It only sees errors of about one or two hours. Morning and evening mixed up, a wrong day or a wrong place stay in.
(3) A tornado that fits several moves is taken off several times. In an extreme made-up case it took off 960 of 400 tornadoes, the number became 128.6 of 100, and the word 'many' still stood. In the lifelike runs 58 to 186 tornadoes fitted more than one move, but the total stayed below the number of unwarned ones.

The printed range also treats the amount taken off as exactly known.

**What to change:** Call it 'the most that errors of one or two hours can make'. Name late warnings as a second reason why it's too high. Never take off more than the tornadoes unwarned at both places, and stop with an error if it would. Say that its range leaves out the uncertainty of the amount taken off.

### 6. (small) The check for this tornado's own warnings also drops some of its own

RULES.md says a warning for another storm that only lies farther along the way then doesn't count. The check also drops a warning meant for this very storm if its edge lay just ahead of the start. In my made-up case every tornado had its own warning 15 minutes ahead, with the edge half a kilometer in front of the start. The number was 0, this check said 100, and the word went. And a warning sent for another storm after this tornado began does count.

**What to change:** Add one sentence: the check goes by time and place, not by which storm was meant, so it can make the number too high.

### 7. (small) Two gaps in the tests

The tests set C.DRAWS to 300 or 100 to save time, but draws() took its 20,000 when the file was loaded. I tried it: 20,000 rows all the same. Nothing is wrong in the numbers. No test runs the whole count to a word that stands, and none runs the commands 'december', 'overlay' and the count one after the other. I did both by hand on made-up files, and they work.

**What to change:** Let draws() look up DRAWS when it is called. Add a test in which the word stands, and one that runs the three commands on made-up files.

## Checked

**Read:** RULES.md, NOT-COUNTED.md, along.py, count.py, tornadoes.py, both test files, get.sh, places.txt and made-up.txt at 2ba7eb4, and the changes since 1de1673c3. Also the first report, the project's general rules (branch question-first-storm), and December's result and tables.

**Run again:** all 29 tests pass. From NOAA's tornado files for 2008 to 2022 I rebuilt the list and got exactly the author's 21,163 pieces, 18,350 tornadoes and 3,361 counted. places.txt and made-up.txt came out the same, letter for letter.

**My own runs, made-up warnings only:**
- 13 different true numbers for each of three kinds of warnings, for the 5-minute question.
- 12 runs with wrong hours.
- The whole chain of commands with made-up yearly files in Iowa State's format: every refusal, December passed, December not passed with a slip of one minute, laying the warnings, the count.

The cures brought in no fault that makes the main number wrong. What is left is a few lines in the rules and the code. If only those lines change and the tests pass, I see no need for a third reading.

I downloaded no real warning and laid none over a tornado. I opened no tornado or warning file from 2023 on, and used December's day lists only up to 2018. December's result tables, which I read, do hold totals that run to 2025. No commit, no push. My worktree, environment, data and scripts are removed.

## Not checked

- **The real test against December.** It needs real warnings. Whether it passes at the first try is open.
- **What the real number will be,** and so whether a word will stand. My runs only show at which numbers the checks take it away, and they rest on my made-up warnings.
- **How many times in the record are really an hour off.** My 3, 5 and 8 of 100 are assumed.
- **Real warning files.** I relied on the first reader's look at one real sample. The files I tested were made up in the same format.
- **get.sh as a whole.** I fetched only the tornado files and the radar list it names, not the warnings and not SPC's files.
- **The papers.** I opened none and didn't repeat the searches.
- **The match with SPC's yearly files,** and the side findings on strength, light and distance.
