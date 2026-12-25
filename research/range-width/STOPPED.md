# The test on 2026 stopped halfway

December 25, 2026. `get.py` takes the bulletin's run of 01 UTC, as on all days of 2021 to 2025. In the archive that run ends on May 5, 2026: from May 6 on there are only the runs of 00 and 12 UTC (most likely
with the Blend's new version). So the files hold no forecasts for summer and fall, and 14 of the 18 numbers instead of 18. That wasn't noticed before `width.py test` was run.

**What the program printed** (`test26/verdict-first-part.txt`), 77,793 cases, January to the middle of May:
- "The one width stays", because the 18 numbers aren't there. That's the rule's answer to missing data, not a finding about the ranges.
- Of the 14 numbers 2 missed, both too narrow: the plains, highs 73.3 and lows 74.1 of 100.
- By region was better: -0.74 (-1.09 to -0.44) than the one width made the same way, -0.53 (-0.79 to -0.30) than the old one. With the one width 62 of 100 highs on the plains lay inside.

These numbers have been seen now. Nothing of the days after the middle of May has been compared with anything. For seven single days of May, July and November the times of the runs were looked at, no temperatures.
The measured highs and lows up to November 30 were downloaded and lie unread.

**Proposed:** for days from May 6 on take the run of 00 UTC, the same evening an hour earlier; widths, bars, score and program stay as they are, and the whole of January to November is judged once. Not done
before the keeper of the days has said so.
