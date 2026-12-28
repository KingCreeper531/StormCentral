# Readers' findings: light

Verdict: NOT YET

## 1. (must) The class table test fails with the tailwind-merge version this commit installs, so the pull request check and every release stop

The commit moves tailwind-merge from 3.7.0 to 3.7.3 (package.json devDependencies "^3.7.3", package-lock.json 3.7.3). Every worktree on this machine that I looked at still has 3.7.0 in node_modules, so the test is green here and only here. I ran src/lib/class-merge.test.ts twice on 1deb3e5cc. With 3.7.0: 2 of 2 passed. With the real 3.7.3 file from npm (its sha512 is the one in the lock file): "lets the same class win as the full one, for every two of ours" FAILS with 40 or more pairs (the list is cut at 40). Examples: "px-4 sr-only" should give "sr-only"; "overflow-hidden truncate" should give "truncate"; "truncate text-ellipsis" should keep both; "items-center place-items-center" should give "place-items-center". The new version changed its rules for sr-only, truncate and place-*. GitHub's check.yml runs `npm ci` and `npm run check`, and release.yml runs `npm ci` and `npm test`: both get 3.7.3 and go red. batch-twentyfive (22a29b46c) already has this commit and the same lock entry. Users see nothing wrong from it: of the 3,037 class lists the code can produce, one differs between our table and 3.7.3 (wide-view-button.tsx:30 also keeps items-center, which does no harm).

**What to change:** Pin the version the table was made against: "tailwind-merge": "3.7.0" without ^ in devDependencies, with the 3.7.0 entry in package-lock.json. Or teach the table 3.7.3's rules. Then run class-merge.test.ts after a real `npm ci`, not with the old node_modules, and do the same in batch-twentyfive.

## 2. (small) Android: if the status bar file doesn't come at the start, the clock stays white on the pale sky until the theme or page changes

The released Android app loads the website (release.yml sets STORMCENTRAL_URL, ARCHITECTURE.md "Hosted mode"), so this file comes over the network. The comment in src/lib/theme.ts, "Only the Android app has these bars, and the code for them with it", isn't true for it. Tried in the finished build with a stand-in for Android's bridge, a light theme and a quiet sky (#d7e6f5). With the bars file blocked for the first 8 seconds and then reachable, 25 seconds later it still hadn't been asked for again and no setStyle call had been made. The icons keep the start style (light icons), so clock, battery and signal can hardly be read. A theme change brought the file and the right icons. The links file, blocked the same way, came back by itself. Before this commit the first load had this code, but it already needed Capacitor's own file, so the same gap existed with one file fewer.

**What to change:** Load it as the links file is loaded: `untilThere(() => import("@/lib/native/system-bars"))`, and set the bars from the newest colors once it's there. Correct the comment.

## Checked

Joining classes, old code (tailwind-merge 3.7.0 and clsx over the same table) against the new lines:
- All 2,276 classes that Tailwind makes a style for from words in src, with everything that stands before or after them (dark:, hover:, md:, data-[..], group-*, in-data-*, @min-[..], !, [..], (--x), negative, /50, our own utilities). Every two of them in both orders, 5.18 million pairs: 0 differ.
- All 564 cn( calls, read with the TypeScript compiler. Every condition, every value of the look-up tables, and the className values handed in by callers gave 3,037 lists: 0 differ. In 67 calls a class is really taken out, the same one each time. About 15 expressions couldn't be worked out (such as PART[p.kind].box); their classes are in the pairs above.
- 36,000 random lists of 12 classes: 0 differ. Speed is about the same: 900 new lists took 88 ms instead of 53, on a busy machine.
- The type check is clean, so nobody hands cn an array or object any more. The change in section.tsx gives the same list.

Classes added later: yes, the test catches them. I tried about 130 classes that the code doesn't use. Each one our table treats differently from tailwind-merge (69 of them, such as border-s-2, rounded-s-lg, ring-offset-2, bg-linear-to-r, text-(length:--x)) is seen by the test and would turn it red. Seven of today's classes escape its search (such as has-[[hidden]]:invisible), and all seven come out right.

Android parts, in a finished build with a stand-in for Android's bridge:
- Both files come within half a second. The clock's icons go dark on the pale sky, the link listener starts, and a link to /news opens /news.
- The website never asks for either file.
- After a first visit both are kept. Restarted without a connection, the app sets the bars and listens for links again.
- When the links file is blocked at first, it is asked for again until it comes. No page errors.
- Back button, sharing and notifications: nothing in this commit touches them, and nothing else imports the two moved files. The app has no back button code of its own.

Wave arrows: drawn in the finished build with made-up wave data, pointing the right way (waves from the east, arrows to the west). They were drawn again after a reload without a connection. Their file isn't loaded on its own; it's part of the radar map's code.

Security policy and service worker: the new files come from our own address under /_next/static, which the policy allows and the service worker keeps. No policy errors.

These tests passed with tailwind-merge 3.7.0: first-load, theme, everything in lib/native, marine-style.

## Not checked

- A real Android phone or emulator. The bridge was a stand-in, so what Android itself does with the calls, and whether it keeps the link that started the app until the page listens, comes from reading only.
- An update between two real versions. I tried a missing file and a start without a connection, both within one version.
- Real wave data without a connection: my made-up answers were still served then. The app doesn't store wave data on the device, and this commit doesn't change that.
- Switching the wave layer off and on by hand: my script didn't find the switch, so it was on from the saved settings.
- The whole test suite, the lint run, and a real `npm ci`. I ran the one test against the 3.7.3 package itself.
- The rest of batch-twentyfive.
