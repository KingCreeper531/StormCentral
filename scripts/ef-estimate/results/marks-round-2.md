# Round 2: marks, written before any of its pictures was loaded

The judging set is every storm day in `judging-days-2.txt` (`split2.py`: days linked by one tornado stay together, 30 % drawn by a hash).
No unused storm day had an EF3 or stronger photo left. So these days include some from the first round's training side: the first models learned from them, and settings were tried on them.
Models are trained again without any of those days. The settings (which model, how strongly it is held back, the range rule) stay as they were. Tornadoes of the first held-out sets are neither trained on nor judged.

**One photo, small model only (89 MB).** Same marks as in round 1 (`marks-photos.md`, A to H), all needed. Reported beside them: how often an EF3 or stronger gets a range that stops below EF3.

**"Can't tell" gate, small model.** All needed:
- ordinary pictures refused: at least 98 %
- lookalikes (demolition, fire, flood, hail, winter trees and others, 200 or more, each checked by eye) refused: at least 90 %
- real EF3 and stronger survey photos refused: at most 5 %
- all three again after the pictures of both sides were cropped, recompressed, turned and darkened the way phones and messengers do

Each is scored once.
