/**
 * Not everybody has a basement to go to. What the practice says before it starts to people who live on an upper floor,
 * can't take stairs easily or live in a mobile home: things to settle on a quiet day. What to do in a warning itself comes
 * from the reviewed advice that real warnings use (lib/warning-advice.ts), here as there.
 *
 * From the Storm Prediction Center's tornado safety page, https://www.spc.noaa.gov/faq/tornado/safety.html ("on the lowest
 * floor possible", "stay off the elevators; you could be trapped in them if the power is lost"; mobile homes: "even if your
 * home is tied down, it is not as safe", "staying with someone who is in a sturdy permanent structure, if a tornado threat
 * is forecast"), and https://www.weather.gov/safety/tornado-prepare ("identify a nearby safe building you can get to
 * quickly"). No official page for people who use a wheelchair was found; nothing here pretends to be from one.
 */
import { ADVICE } from "../warning-advice";

export type Home = "house" | "upstairs" | "mobile";

export const HOMES: readonly { id: Home; label: string; title?: string; text?: string }[] = [
  { id: "house", label: "A house, or a ground floor" },
  {
    id: "upstairs",
    label: "An upper floor, or stairs are hard for me",
    title: "How far down can you get?",
    text: "Go to the lowest floor you can reach, into a small inside room without windows. Stay off the elevator: you could be trapped if the power goes out. If you need help on the stairs, agree now on who comes to you.",
  },
  {
    id: "mobile",
    label: "A mobile home",
    title: "Where would you go?",
    text: "A mobile home isn't safe in a tornado, not even one that is tied down. The right answer is to leave early: when tornadoes are forecast or a tornado watch comes, be in a sturdy building already, or with someone who has one. Decide now which one, and how you get there.",
  },
];

const steps = ADVICE.tornado.steps;
const outside = steps.find((s) => s.id === "outside")!;

/** What stands under "Take cover now": nobody in a mobile home is told to go to an inside room of it. */
export const shortFor = (home: Home) => (home === "mobile" ? outside.text : ADVICE.tornado.short);
/** The steps, with the one for this home first. */
export const stepsFor = (home: Home) => (home === "mobile" ? [outside, ...steps.filter((s) => s !== outside)] : steps);
