# The biggest warning days, through the app's own code

Written on 2026-12-25, before any of these days was run. Days: April 27, 2011; May 20, 2013; December 10, 2021; August 26 to 29, 2017; September 26 and 27, 2024; one big winter day.

## How
- **Texts only,** from Iowa State's archive, one request for each kind of bulletin and day, kept on disk. No radar file.
- **The app's side:** the bulletins become the messages the weather service's own server would send (`as-api.ts`), and go minute by minute into the real functions: `readAlerts`, `alertsFor`, `openingState`, `checkWarnings`, the phones' watcher (`inForce`, `noteNews`), and the order of the lists.
- **The other side:** a plain reader in Python (`reader.py`) that shares no code with the app. It goes by the bulletins' event lines, corners and words alone.
- Where the two differ, the bulletin is read by hand before it counts.

## What counts as a fault of the app
1. **Lost:** a warning in effect isn't in the app's list, at any minute.
2. **Late:** it's there more than a minute after its bulletin.
3. **Too long:** it's still there a minute after its end or after the bulletin that cancels it.
4. **Wrong place:** the app says inside and the corners say outside, or the other way round. Not counted within 100 m of the line.
5. **Wrong order:** an emergency stands below something milder; or a tornado that was seen below a radar-indicated one of the same kind; or anything milder leads a place's page.
6. **Told twice:** a notification that says nothing new: the same event at the same place, no more dangerous than before.
7. **Not told:** a warning reaches a place, or becomes an emergency there, and no notification says so.
8. **Wrong time:** the end the app writes isn't the one the bulletin writes for that place, also over a time zone line and midnight.
9. **Wrong danger:** the app says emergency, "particularly dangerous" or observed where the bulletin doesn't, or misses it.
10. **Broken shape:** an outline that can't be drawn, or isn't the bulletin's.
11. **Slow:** at 300 or more warnings, one step of the page's work keeps a phone slowed down 4 to 6 times busy for more than 200 ms, or memory grows from hour to hour.

## What doesn't count, but is told
- What the old bulletins didn't have yet (tags for "observed" came in 2012 and later) and the app therefore can't know.
- Mistakes in the bulletins themselves. If a mistake could come again today and the app does something dangerous with it, it counts.
- What my own translation into messages may get wrong. The real server's messages of those days don't exist.

## Hurricane Ian, September 28, 2022 (written before the first run)

What goes by zones (hurricane, tropical storm and storm surge, warnings and watches), river and areal floods, and special
weather statements. Texts only, September 26 to 30. It's a fault when, at any five minutes:

- something the weather service's list holds for a place is missing from the page's list there, or something is in it that isn't on that list;
- a watch, an advisory or a statement stands above a warning;
- an end is said that isn't the bulletin's, or any end for a warning that has none;
- a beginning is said that isn't there, or a warning that is still to begin reads as if it were on;
- a warning is told about twice at a place, or not at all. Due once: every warning. Due again: a river flood that is raised to moderate or major. Not due with the usual settings: watches, advisories and statements;
- a warning that runs out and comes back with the next bulletin is told about again;
- the notification says of a river flood what the bulletin's own code for its severity doesn't.

The weather service's list drops such a message when the bulletin's own time runs out, though the warning goes on. That is
counted, not called a fault. The Hurricane Center's own bulletins (KNHC), which repeat the offices' for the coast, are left out.

## Two winter weeks (written before the first run)

February 11 to 18, 2021 (ice storms, long cold as far as Texas) and January 27 to February 4, 2022 (the blizzard of the
29th, the ice storm after it). What goes by zones: winter storm, blizzard, ice storm, lake effect, winter weather, wind
chill, high wind, wind, hard freeze and freeze. Texts only. Besides what counts for Hurricane Ian (list, order, ends,
beginnings, told once), it's a fault when:

- a notification still shows ten minutes after its warning was cancelled, replaced by another or lowered to an advisory;
- a notification goes while its warning is in effect, also in the hours between a bulletin that has run out and the next one;
- a warning raised from a watch or an advisory, or to a worse one, isn't told;
- a phone that only looks every six hours isn't told of a warning that is in effect then, is told twice, or keeps showing one that's over after it has looked;
- our server's news doesn't name a zone once, within a minute, for each warning it comes under; or names it again for the same.

What the weather service's list does with a message that has run out before its warning isn't known for sure. So each week
is run both ways: it stays listed, and it's dropped until the next bulletin.

## Snow squalls on phones asleep (written before the first run)

Every snow squall warning from November 2018 to December 2022. Each one stands for a place in the middle of its first
outline, and is told in two ways: by our server's message to a browser, and by a phone's own look every so often.

By our server's message. The device sleeps from before the warning for 0, 3, 10, 20, 40, 60 or 120 minutes; its push
service hands it the last message of each warning that hasn't run out. A fault is:
- it wakes while the warning is on at the place, and nothing says so with a sound;
- it wakes after the warning was cancelled or has left the place, and something sounds as if it were on;
- the end it says isn't the bulletin's; or it says nothing at all for a message it got;
- a second sound for the same warning.

By the phone's own look, every 15 minutes, and every 30 and 60 for a phone that dozes: how many warnings it never tells of,
and how long after the beginning it does. That's told, not a fault: it's what a look every so often can do.

## Special Weather Statements on phones asleep (written before the first run)

June 13 and 14, 2022 (summer storms), February 17 and 18, 2022 (a cold front) and December 22 and 23, 2022 (the arctic
outbreak): every statement with an outline or for zones. Only who asked for "everything" is told of them. Each stands for
a place in the middle of it, that also gets every later one that covers it. The device sleeps from before the first for 0,
10, 30, 60 or 120 minutes. The weather service's server sends each as a message of its own, without a number or a link to
the one before. A fault is:
- it wakes while a statement is on, and that one isn't told with a sound, or it's told twice;
- one that has run out sounds as if it were on;
- the end it says isn't the bulletin's;
- one is taken for a warning: told to somebody with the usual settings, or by our server to such a phone;
- one is told as an emergency, or as more dangerous than a statement is.

Counted, not called a fault: how many sounds a place gets for one storm, as each new statement about it is news.

## How often a phone rings on a bad day (written before the first run)

The usual settings, looked at every minute, so that nothing is missed between two looks. Five storm days (April 27, 2011;
May 20, 2013; August 26 to 29, 2017; December 10, 2021; September 26 and 27, 2024) at the middle of every nth warning,
356 places; December 21 to 23, 2022 at 150 zones; and the winter weeks of 2021 and 2022 at 240 zones each. A day is the
place's own. Every notification with a sound counts as a ring.

For somebody who heard the ones before, a ring says something new when, at that moment and that place:
- **first**: nothing of its danger was on. Dangers: tornado, thunderstorm wind and hail, flash flood, river or areal flood, hurricane wind, storm surge, snow and ice, snow squall, cold, wind, sea;
- **worse**: its danger was on, and this one is more dangerous (dangerLevel), or it says more hail or wind than the one on, or it's the first for a tornado.

It says little when its danger was already on there, told, and this one is no worse:
- **longer**: it ends later than the one on. By how many minutes is written down;
- **nothing**: it doesn't even end later.

And one more, that says something but may be heard as the same: **again**: the same danger, begun within an hour after the
last one ended.

## Fewer sounds for floods (written before the first run)

The rule: a Flood Warning is shown without a sound while another one that rang is on at the place and this one is no
worse. It rings when it's worse, when it's the first whose outline covers the place, when none that rang is on, and for
major or record flooding always, but for a second gauge of the same river within the hour. The five storm days again, before and after.

How bad a flood is, is taken from the gauge's line for machines ("/HPTT2.1.ER.…/": 1 minor, 2 moderate, 3 major), which the
app doesn't read. Bulletins before about 2020 don't have today's "* WHAT..." line, by which the app knows it. So each day is run
twice: as sent, and with that line written in from the gauge's code. A fault is:
- **the first word of moderate or major flooding at a place comes without a sound** (no other that bad rang there and is still on);
- the first word of any flooding comes without a sound;
- major flooding of a river that hasn't rung as major within the last hour comes without a sound;
- a flood warning isn't shown at all;
- any other kind rings less than before.
