/** The words we wrote for people who don't program: what the parts of the project are, and what a few of its files do. Everything else speaks for itself (its first comment). */

/** The parts on the front page and above the folders: [folder or file, name, what it is]. */
export const PARTS = [
  ["src/lib/alerting", "Warnings", "Which official warnings are for your exact place, which are news, and how each is told."],
  ["src/lib/radar", "Radar", "The radar pictures, the next hour, and the sentence that says what is around you."],
  ["src/lib/weather", "Forecast", "Several forecasts mixed into one, and the words the app says about the day."],
  ["src/components", "Pages and buttons", "Everything you see and press in the app."],
  ["src/lib/map", "The map", "Our own background map, roads and town names."],
  ["src/lib/pro", "Professional mode", "Reads the radars' own files, for people who know them well."],
  ["src/lib/stormy", "Stormy", "Our own small language for the heavy radar math, and the programs written in it."],
  ["android", "Android app", "Widgets, notifications and checks while the app is closed."],
  ["desktop", "Windows, Mac and Linux", "What makes the app a program on a computer."],
  ["forecast-server", "Our own forecast", "Reads the weather models' files and works out a forecast."],
  ["mosaic", "Our own radar map", "Puts the pictures of all radars together."],
  ["website", "This website", "The pages you are on. They are made from the project itself."],
];

/** Shorter words for folders that aren't on the front page. */
export const FOLDERS = {
  ".github": "What GitHub runs for us.",
  "branding": "The logo and the pictures for other places.",
  "pro-server": "Our own server for the professional radar files.",
  "radar-server": "Hands out our radar map.",
  "store-assets": "Texts and pictures for the app stores.",
  "src/lib/stormy/compiler": "Turns a Stormy program into one a browser can run.",
  "src/lib/stormy/try": "The place to try Stormy on this website.",
  "src/components/alerts": "The pages and lists of warnings.",
  "src/components/community": "Reports from people on the spot.",
  "src/components/daily": "The page of the day.",
  "src/components/map": "What is drawn on the map.",
  "src/components/radar": "The Radar page.",
  "src/components/settings": "The settings.",
  "src/components/ui": "Buttons, switches and panels all pages share.",
  "src/lib/aviation": "What airports report.",
  "src/lib/automod": "Keeps spam and insults out of people's reports.",
  "src/lib/feeds": "Reads what weather services publish.",
  "src/lib/i18n": "The app in Spanish.",
  "src/lib/push": "Warnings while the browser is closed.",
  "src/lib/server": "What only our server does.",
  "src/native": "What the phone runs in the background.",
  "src/store": "What the app remembers on your device.",
  ".github/workflows": "The jobs that test every change, build the apps and keep the data fresh.",
  "docs": "Longer texts: the look of the app, and the Stormy language.",
  "drive-server": "The way you drive, with the weather along it.",
  "examples": "Themes and plugins to start your own from.",
  "outlook": "The automatic storm outlook, made every hour.",
  "public": "Pictures, icons and lists the app loads.",
  "record": "Keeps what the forecast said, to see later how close it was.",
  "release-notes": "What was new in each version.",
  "research": "Questions we tested, with the numbers.",
  "scripts": "Tools for building and testing.",
  "shorts": "Makes the short weather videos.",
  "src": "The app itself.",
  "src/app": "The app's addresses, and what our server answers.",
  "src/hooks": "Small helpers that keep a page up to date.",
  "src/lib": "How the app knows things: warnings, radar, forecasts.",
  "src/lib/stormy/kernels": "The programs written in Stormy.",
  "stories": "Writes the weather stories from official data.",
  "vps": "Sets up and looks after our servers.",
};

/** On the picture of the app: where the number stands (percent), a name, one sentence, and the file. */
export const POINTS = [
  [27.5, 11.3, "The words of a warning", "What to do first, in as few words as possible.", "src/lib/warning-advice.ts"],
  [16.5, 54.2, "When the storm reaches you", "From where the storm is, which way it moves and how fast.", "src/lib/storm-eta.ts"],
  [53.2, 62, "Is this storm rotating?", "The radars' computers look for it. This decides when the app says so.", "src/lib/rotation-rule.ts"],
  [76.6, 85.4, "The next hour", "Moves the rain on the way it has been moving.", "src/lib/stormy/kernels/nowcast.stormy"],
];

/**
 * Files explained step by step. Each part starts at the line that begins with `from`; a test fails when a line isn't in the
 * file any more, so an explanation can't end up beside other code.
 */
export const EXPLAINED = {
  "src/lib/stormy/kernels/debris.stormy": {
    title: "Is the tornado throwing debris?",
    try: "debris",
    parts: [
      { from: "# How much each gate", name: "What this file does", text: "A strong tornado lifts pieces of houses and trees. On radar they look different from rain and hail. This file says how sure we can be, from 0 to 100 percent." },
      { from: "# 0 up to `a`", name: "A slope", text: "Below one value the answer is no, above another it is yes. In between it rises evenly, so nothing jumps." },
      { from: "# 0 outside `a` to `d`", name: "A hill", text: "Yes only in the middle, no on both sides. Rain is too even and noise is too wild: debris lies between." },
      { from: "# The probability of debris", name: "Adding it up", text: "The strength of the echo counts for 30 points, its evenness for 40 and its shape for 20. Rotation adds up to 6 and gusty wind up to 4. Without the first three there is no answer." },
    ],
    note: "The number is an estimate. Official warnings come from the National Weather Service.",
  },
};

export const TITLES = {
  "src/lib/warning-advice.ts": "The words of a warning",
  "src/lib/storm-eta.ts": "When a storm reaches you",
  "src/lib/stormy/kernels/rotation.stormy": "Is this storm rotating?",
  "src/lib/stormy/kernels/nowcast.stormy": "Where the rain goes in the next hour",
  "src/hooks/word-near.ts": "What it is doing outside near you, right now",
};

/** The Stormy programs, in words. */
export const PROGRAMS = {
  bzip2: ["Unpacking", "Unpacks the radars' files."],
  dealias: ["Unfolding the wind", "A radar can only measure wind up to a limit. Beyond it, the number starts over. This puts it right."],
  debris: ["Debris", "How much an echo looks like pieces of houses and trees in the air."],
  frames: ["Pictures of the next hour", "Draws where the rain will be."],
  levels: ["Levels", "Packs a scan into small numbers."],
  nowcast: ["Which way the rain moves", "Finds the motion between two scans."],
  points: ["Storms as points in 3D", "Puts every measurement at its true height."],
  rotation: ["Rotation", "Finds where the wind turns."],
  surfaces: ["Storms as shapes in 3D", "Draws the outline of a storm."],
  trail: ["The strongest so far", "Keeps the highest value each spot had."],
  wind: ["Wind in 3D", "Works out the wind inside a storm from two radars."],
};

/** How it all works, for the page of that name. */
export const HOW = [
  ["The official sources speak first", "Warnings come from the National Weather Service, and in other countries from their weather services. The app shows them as they are, and says when it couldn't check."],
  ["The radars are read by the app itself", "The United States has a network of public weather radars. Their files are open to everybody. The app reads them and works out where storms are, how strong they are and which way they move."],
  ["Several forecasts become one", "Weather models often disagree. The app mixes them, looks at what the nearest airport reports right now, and says it in plain words."],
  ["Your place stays with you", "The app asks for the weather of a place, without your name. Saved places stay on your device, unless you switch on something that needs them elsewhere, such as syncing."],
  ["Every change is tested", "Before a change goes out, thousands of small checks run by themselves. Only when they all pass does it become part of the app."],
];

/** Changes whose title names a person or a tool, told again without. Their longer text isn't shown. */
export const RETOLD = {
  102: "Trusted spotters can be named by username; livelier words for the Shorts",
  154: "Shorts: seasonal outlook, livelier words, warnings on Facebook, sturdier setup",
  160: "Facebook warning pictures and Reels; health check; database backups; Broadcast menu, boot setting, custom graphics; roles given by moderators",
  184: "Radar School's drafts; Shorts install ffmpeg reliably",
  198: "Weather stories twice a day, plus a cleanup",
};

/**
 * Files these pages only name, with their changes: they name people who are trusted, or are the word filter's examples of insults
 * and threats. Everything is open on GitHub, but it needn't be found by our search.
 */
export const HELD_BACK = /^src\/lib\/(?:auth\/session\.ts|server\/(?:roles|warngen-repo)\.test\.ts|automod\/examples[\w-]*\.ts)$/;

/** The longer texts: [address, file, name, what it is]. */
export const TEXTS = [
  ["architecture", "ARCHITECTURE.md", "How the app is built", "The long version, for people who program."],
  ["design", "docs/DESIGN.md", "How the app looks", "Colors, letters, distances and why."],
  ["readme", "README.md", "Read me first", "What the app can do, where its data comes from, and how to run it yourself."],
  ["contributing", "CONTRIBUTING.md", "Helping along", "How to report something and how to send a change."],
  ["security", "SECURITY.md", "Security", "How to tell us about a security problem without making it public."],
  ["license", "LICENSE", "License", "The MIT license: use the code in your own projects, also in ones you sell."],
];
