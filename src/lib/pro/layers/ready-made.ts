/**
 * The layers that are there from the start. They're written like anyone's, so
 * opening one shows how a layer is made, and a copy of it can be changed.
 */
import type { Translator } from "../../i18n/core";

export interface ReadyMade {
  id: "hail" | "rotation" | "debris" | "growing" | "near";
  name: string;
  about: string;
  code: string;
}

export const READY_MADE: readonly ReadyMade[] = [
  {
    id: "hail",
    name: "Hail finder",
    about: "Where hail is likely, and where it can be big.",
    code: `# Hail tumbles as it falls, so it looks round (zdr near 0) while rain drops are flat.
layer "Hail finder"
  color pink "Big hail possible"
    where rain > 60 dBZ and zdr < 1 dB
  color orange "Hail is likely"
    where rain > 55 dBZ and zdr < 1.5 dB
  color gold "Very heavy rain, maybe some hail"
    where rain > 50 dBZ
  color gray "Other rain"
    where rain > 15 dBZ
`,
  },
  {
    id: "rotation",
    name: "Rotation finder",
    about: "Where a storm turns, and how strongly.",
    code: `# 0.4 is some rotation, 1 is strong, 2.5 is extreme. Without rain around it, it's mostly noise.
layer "Rotation finder"
  color pink "Extreme rotation"
    where rotation >= 2.5 and rain > 20 dBZ
  color purple "Strong rotation"
    where rotation >= 1 and rain > 20 dBZ
  color teal "Some rotation"
    where rotation > 0.4 and rain > 30 dBZ
  color blue "Turning the other way"
    where rotation <= -1 and rain > 20 dBZ
  color gray "Other rain"
    where rain > 15 dBZ
`,
  },
  {
    id: "debris",
    name: "Debris finder",
    about: "Finds rotation where the radar sees something other than rain, like debris.",
    code: `# Things that a tornado throws up are all different, so they have a low correlation.
layer "Debris finder"
  color pink "Maybe debris: rotation and no rain shapes"
    where correlation < 0.8 and rotation >= 1 and rain > 30 dBZ
  color purple "Strong rotation"
    where rotation >= 1 and rain > 20 dBZ
  color gray "Other rain"
    where rain > 15 dBZ
`,
  },
  {
    id: "growing",
    name: "What grew stronger",
    about: "Where it rains harder than one scan ago. The storm's own movement is taken out when it is known.",
    code: `layer "What grew stronger"
  color pink "Much stronger than one scan ago"
    where rain > 40 dBZ and rain - rain_before >= 15 dBZ
  color orange "Stronger than one scan ago"
    where rain > 30 dBZ and rain - rain_before >= 8 dBZ
  color gray "Other rain"
    where rain > 15 dBZ
`,
  },
  {
    id: "near",
    name: "Only near my place",
    about: "Rain within 30 miles of your place, and nothing else.",
    code: `layer "Only near my place"
  color none where from_place to mi > 30 mi
  color pink "Very heavy rain, hail possible"
    where rain > 55 dBZ
  color orange "Heavy rain"
    where rain > 40 dBZ
  color blue "Rain"
    where rain > 15 dBZ
`,
  },
];

/** The same in the language of the page: what's in quotes and the comments, not Stormy's own words. */
export const readyMade = (t: Translator): ReadyMade[] =>
  READY_MADE.map((l) => ({ ...l, name: t(l.name), about: t(l.about), code: l.code.replace(/^# (.+)$/gm, (_, x: string) => `# ${t(x)}`).replace(/"([^"\n]+)"/g, (_, x: string) => `"${t(x)}"`) }));
