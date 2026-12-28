# Version 2's one count: how it starts

Written 2026-12-28, 09:12 UTC, before anything was counted on the 307 days (`counted/version-2-days.txt`: 188 counting days and 119 reserve days) and before a chance of the third voice was seen. The rule is the keeper's `VERSION-2.md`; nothing here changes it. The program is `once.py`.

**It doesn't start without the parent session's written word:** a file `word.json` with their sentence, which list is version 2, and its checksum (the form stands at the top of `once.py`). It refuses another line than the one named, other days than the 307, another table of path 2 than the one handed over, other tables of path 1 or of the voice than those named, and a second count into the same folder. The checksum of `word.json` is printed with the result. (Path 1's and the voice's checksums: added on the keeper's word before the count.)

1. **Path 2's table,** when it is handed over: `python once.py check <days> <folder>`. Its form only: the agreed columns and no other, so no truth; free days, none used; each row in its own day; the checksums. It reads no tornado list.
2. **Only if a voice has won the place:** `freeze` learns the line with the voice on the 232 days, in the usual folds, and gives its checksum. `places` makes the lists the voice is asked about.
   - **There are two lists,** and the voice has to answer both: one with path 1's times as counted, one with the storm lists' real times. The keeper's fourth condition needs the second one, and its rows stand at other moments.
3. **The count:** `python once.py count <work> word.json <empty folder>`. All chances are worked out and written, with checksums, before the tornado list is opened. Then the tables, and each condition with yes or no.

| Version 2 is | The number | Marks a day |
|---|---|---|
| the line | marks with a tornado still to come (`gain.py`) | 5 |
| the line with a voice | tornadoes with a right mark before touchdown | 2.7 |

**If it breaks off** before a number of the 307 days was seen, the folder may be emptied and it may start again, and that is written into the ledger. After the first number it may not.

**Tested on the 232 used days** (`rehearse`, `test_once.py`), whose numbers were known: marks with a tornado still to come at 5 a day, line 281 and idea 6 alone 240, as in the keeper's count. These days are used up; a rehearsal says nothing about version 2. A made-up voice of pure chance gets weights of 0.01 and less, and goes through freeze, places and count.

**A small difference, found while testing.** The 259,455 places for the third voice came from path 1's rounded chances. Version 2 takes the unrounded ones (`as-counted.parquet`). On the 232 days that moves the line by 0.0004 at most and changes 235 places, all of them at the edge of 0.02. The voice's count by `THIRD.md` stays on its 259,455 places.

**Where things stood when this was written:** the third voice's chances aren't there yet. Path 2's chances of the 188 days are on its branch but marked "not checked yet, not for use" by path 2 itself. Their form is fit (188 free days, no truth, SHA-256 2b7e58cd...); they are taken over once path 2 hands them over.

**Taken over, 2026-12-28, 09:25 UTC:** path 2 has checked its 188 days and handed them over (tornado-tables 11743d49, `version-2-days/`): 19,442 rows on 130 days, all 188 days read, no truth in it. SHA-256 of the table 2b7e58cdaae7a33aff8e27fe88fe8f2839a4e18302521d5b03a50c5f24265268, of the list of days 838d536558fcd2b1a9b61cc900f506831d7d894bb3770b36888b64f8559659c1; both checked here, the form too. Nothing is counted on them alone. The 119 reserve days stay unread until the parent session releases them in writing.

**The plan has changed, 2026-12-28, 09:49 UTC** (the parent session with the keeper; `VERSION-2.md`, "How it goes now"; written here 10:52 UTC, before any chance on the 307 days met an outcome). The 307 days alone hold too few tornadoes to show anything. So:
- All 307 days stay shut now, the 188 and the 119. `once.py` isn't started.
- The one count comes in about October 2027, on the 307 days, the days to come and block 1's days together, with the same number and the same conditions. `once.py` will need that longer list of days then, and nothing else.
- Until then version 2 speaks beside version 1 from the raw files: `version-2/`.
