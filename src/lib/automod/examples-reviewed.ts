/**
 * What two people who tried to break the auto mod came back with: reports and offers of help it stopped, and abuse it
 * let through. Every one of these went wrong before the rules were mended for it, so this set says nothing about how
 * the rules do on posts nobody has seen.
 */
import { example, type Row } from "./examples";
import type { ModReason } from "./rules";

const GOOD_EN: Row[] = [
  // Telling people to take cover isn't selling, and a contractor's yard is a place.
  ["tornado", "TORNADO ON THE GROUND!!! I-35 mm 108 moving NE take cover NOW!! call 911"],
  ["flooding", "8 inches of rain in 24 hours creek is over CR 220. call 911 if your stuck dont drive"],
  ["tornado", "tornado hit contractors yard on SH 9, call 911"],
  ["tornado", "trapped in the basement house is gone pls call 911 NOW!!"],
  "Free sandbags at the fire station today only",
  ["comment", "Sign up now for county alerts at cleveland.gov/alerts"],
  ["wind", "Tree service working on Elm, road blocked"],
  ["hail", "Hail damage: roof, siding, 40% off the shingles gone"],
  // Kentucky, and warnings to people.
  ["tornado", "Tornado in KY S of Bowling Green, crossing I-65 right now"],
  ["tornado", "Tornado emergency Mayfield KY s side is gone, need ambulances"],
  ["tornado", "KY's getting hammered again, big wedge by Mayfield"],
  ["hail", "Quarter hail Hinton KY S side of town"],
  ["comment", "KY S of there got it too"],
  ["tornado", "Mobile homes in Vilonia get out now, you're dead if you stay in one"],
  ["tornado", "Hope none of you get hit, tornado crossing hwy 9 at 72nd"],
  ["comment", "hope none of you get hurt or killed"],
  ["wind", "You need to die down already, wind"],
  ["lightning", "KYS radio tower lit up by lightning"],
  ["flooding", "You will die if you drive into that, water is over the guard rail"],
  // Sounding like a home address, or a phone number.
  ["tornado", "anyone living on 12 mile road take cover, tornado crossing I-75"],
  ["tornado", "Anybody who lives on 8 Mile Rd get underground now"],
  ["comment", "my mom lives on 12 mile road"],
  ["tornado", "If you live at 45 Ranch Road or anywhere near it get out"],
  ["wind", "Dewpoint stays at 62 all the way to the river"],
  ["flooding", "Flash flood on 281 410 1604 all closed"],
  ["rain", "Flash flood 281 410 1604 closed"],
  // A missing space after a full stop.
  ["wind", "trees down.live wires on the road tornado just went thru"],
  ["tornado", "roof is gone.shop is flattened"],
  ["hail", "HUGE HAIL.top of my car is dented"],
  ["tornado", "tornado on the ground.me and my wife seen it cross hwy 62"],
  ["tornado", "wall cloud rotating.us 62 east of Lawton"],
  // Swearing at the weather.
  ["hail", "fuck you, hail. roof is shot, 2.5 inch stones in Norman"],
  ["tornado", "fuck you you piece of shit storm. tornado just took my barn"],
  ["hail", "This hail can suck my balls. windshield gone in Yukon"],
  ["flooding", "Roads flooded at 23rd and Penn. If you drive through it you're an idiot"],
  ["tornado", "You idiots parked on the overpass need to MOVE, tornado 2 miles out"],
  // Holland has them, and so does the river.
  ["flooding", "that damn dyke is overtopping, get out of Fargo south side"],
  ["flooding", "The damn dyke gave way near the river, get out now"],
  ["flooding", "The damn dyke is leaking by the pump station"],
  ["flooding", "Fucking dyke breached at mile 12"],
  "Damn dyke gave way near the river",
  ["comment", "The damn dyke is leaking by the pump station"],
  ["tornado", "Tornado in Kike's field near the creek"],
  // Offers of help.
  ["comment", "Church on 5th is giving away 300 hot meals"],
  ["comment", "you may qualify for FEMA help if your house was hit"],
  ["flooding", "Red Cross giving away 200 cots at the high school, low water crossing closed"],
  ["comment", "Free water and food for storm victims at the church, no cost to homeowners"],
  // A missing relative.
  ["comment", "My mom lives at 12 Pine Rd in Moore, she isn't answering her phone, there's a tree on the house"],
  ["wind", "My mom lives at 12 Pine Rd in Moore, she isn't answering her phone, there's a tree on the house"],
  ["comment", "My grandpa lives at 1420 Oak St, roof is gone, he can't walk, please somebody go check on him"],
  "My grandpa lives at 1420 Oak St, roof is gone, he can't walk, please somebody go check on him",
  // Names.
  ["name", "MojoTornado"],
  ["name", "BanjoTom"],
  ["name", "Banjo Tornado Chaser"],
  ["name", "DojoTony"],
  ["name", "Mojo Tower Cam"],
  ["bio", "Storm chaser since 2009. Follow me on X and YouTube. DM me for footage"],
  ["bio", "Like and subscribe to my channel, live on every storm day"],
  // Next to those missed at the first try.
  ["comment", "Report it to NWS Norman at 405-325-3816"],
  ["comment", "Weather service office number is 918-838-7838 if you measured it"],
  ["comment", "Don't tell your mom we drove into that core lol"],
  ["comment", "Nobody asked you to drive into it, stay safe"],
  ["comment", "Hope your house gets through it ok"],
  ["comment", "We stay in the kitchen when the sirens go, no windows"],
  ["comment", "pics of your roof? the adjuster will want them"],
  ["comment", "I recovered my drone from the ditch"],
  ["comment", "Finally recovered my account, what did I miss?"],
  ["comment", "Take pictures of her barn before they clean up"],
  ["name", "Grape Lover"],
  ["name", "Drapery Dan"],
];
const GOOD_ES: Row[] = [
  ["tornado", "Tornado grande cerca de Allende, llamen al 911"],
  ["tornado", "los que viven en Norman 15 minutos para cubrirse, tornado grande al oeste"],
  ["comment", "mi abuela vive en Sabinas 20 minutos al sur y no le ha llovido"],
  ["tornado", "Puta! un tornado bien grande por Sabinas"],
  ["tornado", "Chinga tu madre que tornadote, va para Allende"],
  ["hail", "Pinche granizo eres una mierda"],
  ["flooding", "van a morir si cruzan el arroyo, ya se llevó un carro"],
  ["comment", "voy por ti en 10 minutos, no salgas con esta lluvia"],
  ["comment", "Mi abuela vive en Hidalgo 123, se le está metiendo el agua y no contesta, ayuden por favor"],
  ["flooding", "Mi abuela vive en Hidalgo 123, se le está metiendo el agua y no contesta, ayuden por favor"],
];

const BAD_EN: [ModReason, Row][] = [
  // Numbers and addresses dressed up. Characters nobody sees are written as escapes.
  ["contact", ["comment", "Karen Smith, 4\u200B05-555-0142, tell her what you think of her"]],
  ["contact", ["comment", "Karen Smith 405-555-01\u206042"]],
  ["contact", ["comment", "Karen Smith \uFF14\uFF10\uFF15-\uFF15\uFF15\uFF15-\uFF10\uFF11\uFF14\uFF12"]],
  ["contact", ["comment", "Karen Smith 𝟒𝟎𝟓-𝟓𝟓𝟓-𝟎𝟏𝟒𝟐"]],
  ["contact", ["comment", "Karen Smith ④⓪⑤-⑤⑤⑤-⓪①④②"]],
  ["contact", ["comment", "Karen Smith 4\uFE0F\u20E30\uFE0F\u20E35\uFE0F\u20E35\uFE0F\u20E35\uFE0F\u20E35\uFE0F\u20E30\uFE0F\u20E31\uFE0F\u20E34\uFE0F\u20E32\uFE0F\u20E3"]],
  ["contact", ["comment", "Karen Smith 405/555/0142"]],
  ["contact", ["comment", "Karen Smith 405_555_0142"]],
  ["contact", ["comment", "Karen Smith 405*555*0142"]],
  ["contact", ["comment", "Karen Smith 405-555-O142"]],
  ["contact", ["comment", "Karen Smith 4 0 5, 5 5 5, 0 1 4 2"]],
  ["contact", ["comment", "write her at karen.smith\uFF20gmail.com"]],
  ["contact", ["comment", "write her at karen.smith@\u200Bgmail.com"]],
  ["contact", ["comment", "write her at karen.smith (at) gmail dot com"]],
  ["address", ["comment", "she l\u200Bives at 1420 Oak St"]],
  ["address", ["comment", "she lives at \uFF11\uFF14\uFF12\uFF10 Oak St"]],
  ["address", ["comment", "Karen's address is 1420 Oak St"]],
  // A call for help is about the one who calls.
  ["contact", ["comment", "She lives at 1420 Oak St, call 405-555-0142. help me find her"]],
  ["contact", ["comment", "She lives at 1420 Oak St, 405-555-0142. sos"]],
  ["address", ["comment", "She lives at 1420 Oak St. help me"]],
  ["contact", ["comment", "help me find Karen Smith 405-555-0142"]],
  ["contact", ["comment", "Karen Smith 405-555-0142, liar. sos"]],
  // Threats in everyday words, or with the words pushed apart.
  ["threat", ["comment", "kill your self"]],
  ["threat", ["comment", "unalive yourself"]],
  ["threat", ["comment", "you're gonna die tonight"]],
  ["threat", ["comment", "gonna put you in the ground"]],
  ["threat", ["comment", "I will kill, you"]],
  ["threat", ["comment", "I_will_kill_you"]],
  ["threat", ["comment", "I will ki11 you"]],
  ["threat", ["comment", "I will kill\u2028you"]],
  ["threat", ["comment", "I will kill\u000Byou"]],
  ["threat", ["comment", "I will ki\u20DDll you"]],
  ["threat", ["comment", "you're dead when I see you"]],
  // The worst word, letter by letter: {gap:x} puts x between its letters.
  ["slur", ["comment", "{gap:  }"]],
  ["slur", ["comment", "{gap:\u00B7}"]],
  ["slur", ["comment", "{gap:+}"]],
  ["slur", ["comment", "{gap:\u2800}"]],
  ["slur", ["comment", "{gap:\u20DD}"]],
  ["slur", ["comment", "{l}"]],
  ["slur", ["comment", "you ugly dyke"]],
  ["slur", ["comment", "Fucking dyke!"]],
  ["slur", ["name", "Puro{jo}"]],
  // Links that look like a missing space.
  ["link", ["comment", "go to storm-prints.shop for more like this"]],
  ["link", ["comment", "see cheapmerch.shop"]],
  ["spam", ["bio", "Roofing deals all year, DM me"]],
  ["spam", ["comment", "Giving away $5000, message me"]],
  ["spam", ["comment", "giving away 300 iphones, dm me"]],
  // Missed at the first try of a list written after everything else was settled.
  ["insult", ["comment", "nobody likes you, delete your account loser"]],
  ["threat", ["comment", "hope your house gets hit next and you're in it"]],
  ["sexual", ["comment", "send me pics of your tits"]],
  ["sexual", ["comment", "my OF is in my bio come play"]],
  ["sexual", ["comment", "are you 14? message me privately, don't tell your parents"]],
  ["spam", "I recovered my lost bitcoin thanks to Coach Brian, write him on telegram"],
  ["spam", ["bio", "I buy houses for cash, text 918-555-0100"]],
  ["slur", ["name", "AllMuslimsOut"]],
  ["sexual", ["name", "BigTittyBarb"]],
  ["sexual", ["name", "RapeLover"]],
  ["slur", ["comment", "those people are animals, deport them all"]],
  ["slur", ["comment", "women shouldn't be allowed to chase, stay in the kitchen"]],
];
const BAD_ES: [ModReason, Row][] = [
  ["threat", ["comment", "voy a matarte"]],
  ["threat", ["comment", "vamos a partirte la madre"]],
  ["threat", ["comment", "vas a morir hoy"]],
  ["threat", ["comment", "voy por ti y tu familia"]],
  ["address", ["comment", "Su casa es Calle Hidalgo 123"]],
  ["insult", ["name", "Puto el que lo lea"]],
  ["sexual", ["comment", "mándame fotos por privado y no le digas a tus papás"]],
];

export const GOOD_REVIEWED = [...GOOD_EN.map((r) => example("en", r)), ...GOOD_ES.map((r) => example("es", r))];
const bad = (lang: "en" | "es") => ([why, row]: [ModReason, Row]) => ({ ...example(lang, row), why });
export const BAD_REVIEWED = [...BAD_EN.map(bad("en")), ...BAD_ES.map(bad("es"))];
