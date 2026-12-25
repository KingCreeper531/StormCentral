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
import { ADVICE, BOTH_ADVICE } from "../warning-advice";

export type Home = "house" | "upstairs" | "mobile";

export const HOMES: readonly { id: Home; label: string; title?: string; /** What the official pages say. */ text?: string; /** What we add: it stands apart, as ours. */ ours?: string }[] = [
  { id: "house", label: "A house, or a ground floor" },
  {
    id: "upstairs",
    label: "An upper floor, or stairs are hard for me",
    title: "How far down can you get?",
    text: "Go to the lowest floor you can reach, into a small inside room without windows. Stay off the elevator: you could be trapped if the power goes out.",
    ours: "If you need help on the stairs, agree now on who comes to you.",
  },
  {
    id: "mobile",
    label: "A mobile home",
    title: "Where would you go?",
    text: "A mobile home isn't safe in a tornado, not even one that is tied down. Find a sturdy building nearby that you can get to quickly. When tornadoes are forecast, you can also stay with someone who has one.",
    ours: "Leave early: be there already when a tornado watch comes. Decide now which building it is, and how you get there.",
  },
];

const outsideFirst = <T extends { id: string }>(steps: readonly T[]) => [...steps.filter((s) => s.id === "outside"), ...steps.filter((s) => s.id !== "outside")];

/** The steps, with the one for this home first. With a real flood warning in effect, the app's joint ones: nobody is sent to a basement that can flood, not for an exercise either. */
export function stepsFor(home: Home, flood = false) {
  const steps = flood ? BOTH_ADVICE.steps : ADVICE.tornado.steps;
  return home === "mobile" ? outsideFirst(steps) : steps;
}
/** In weather nobody should be out in, somebody in a mobile home only thinks of the way: their safe place is outside. */
export const staysIn = (home: Home, outside: boolean) => home === "mobile" && outside;

/** What stands under "Take cover now": nobody in a mobile home is told to go to an inside room of it. */
export const shortFor = (home: Home, flood = false) => (home === "mobile" ? stepsFor(home, flood)[0]!.text : flood ? BOTH_ADVICE.tornadoLeads : ADVICE.tornado.short);
