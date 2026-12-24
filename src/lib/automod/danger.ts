/**
 * Whether someone writing a report or comment may be in danger, or be with someone who is: they are shown the
 * emergency number, whatever else happens to the post. Runs in the app while they type, and on the server.
 */
import { plain } from "./text";

const SOMEONE =
  "(?:i|we|he|she|they|people|kids?|child|children|baby|family|neighbou?rs?|someone|somebody|anyone|person|persons|man|woman|driver|friend|wife|husband|mom|mum|mother|dad|father|son|daughter|brother|sister|grandma|grandpa|grandmother|grandfather|aunt|uncle|cousin|two|three|four|five|several|many|multiple|\\d+)";
const THEIRS = "(?:my|our|his|her|their)";
const BUILDING = "(?:house|home|trailer|car|truck|van|roof|bedroom|apartment|mobile home)";
const PERSON_ES = "(?:mi|nuestr[oa]|su) (?:abuel[oa]|mama|papa|madre|padre|hij[oa]|herman[oa]|espos[oa]|ti[oa]|vecin[oa]|familia|bebe)";

/** What happened to them is said: trapped, hurt, not answering, water coming in. */
const CLEAR: RegExp[] = [
  // Said about people, not air: "cold air trapped in the valley" isn't a call for help.
  new RegExp(`\\b${SOMEONE}\\b[^.!?]{0,30}\\b(?:trapp?ed|pinned|buried)\\b`),
  /\btrapp?ed (?:in|under|inside|on|at)(?! (?:the|an?) (?:inversion|valley|cap|low levels|boundary))\b[^.!?]{0,30}\b(?:house|home|car|truck|van|basement|attic|roof|building|rubble|debris|trailer|elevator|store|school|vehicle|water)\b/,
  /(?:^|[.!?,] ?)were (?:all |still )?(?:trapp?ed|stuck|hurt|injured)\b/,
  new RegExp(`\\b(?:im|were|${SOMEONE}(?:'?(?:m|s|re))?)\\b[^.!?]{0,24}\\b(?:injured|hurt|unconscious|bleeding|not breathing|unresponsive|drowning|badly burned)\\b`),
  /\b(?:injuries|people injured|bleeding badly|not breathing|isn'?t breathing|heart attack|can'?t breathe|unresponsive|unconscious)\b/,
  /\b(?:can'?t|cannot|can not|unable to) (?:get out|escape|get off the roof|walk|move (?:his|her|my) legs?)\b/,
  /\bstuck (?:in|on|inside|under)\b[^.!?]{0,40}\b(?:water|rising|flood|flooding|roof|fire|rubble|debris)\b/,
  /\b(?:i'?m|we'?re|we are|i am|they'?re|people|family) (?:up )?(?:on|in) (?:the|our|my|a|their) (?:roof|attic)\b[^.!?]{0,40}\b(?:water|flood)/,
  new RegExp(`\\b(?:house|home|roof|wall|ceiling|chimney|building|barn|trailer|garage|tree) (?:just |has |is |was )?(?:collapsed|fell|fallen|came down|caved in|landed) on (?:top of )?(?:us|me|him|her|them|my (?:mom|dad|wife|husband|son|daughter|kids?|family|neighbou?r))\\b`),
  new RegExp(`\\btree (?:is |fell |came down |down )?on (?:top of )?(?:${THEIRS} ${BUILDING}\\b|the ${BUILDING}\\b[^.!?]{0,60}\\b(?:inside|in there|in it)\\b)`),
  new RegExp(`\\b${SOMEONE}\\b[^.!?]{0,20}(?:\\bnot |n'?t )(?:been )?(?:answer|respond|pick)(?:ed|ing)?\\b(?! to\\b)`),
  // Spanish
  /\b(?:estamos|estoy|esta|estan|hay (?:gente|personas|alguien)|quedamos|quedaron|quede|sigo|seguimos)\b[^.!?]{0,20}\b(?:atrapad[oa]s?|heridos?|heridas?|enterrad[oa]s?|inconscientes?|sangrando)\b/,
  /\bhay (?:\d+ |varios |muchos |dos |tres |un |una )?(?:heridos?|lesionados?|atrapados?|herida)\b/,
  /\b(?:atorad|atascad|atrapad)[oa]s?\b[^.!?]{0,40}\b(?:agua|carro|coche|troca|camioneta|escombros|corriente)\b/,
  /\bno (?:podemos|puedo|pueden|puede) (?:salir|respirar|bajar|caminar|moverse)\b/,
  /\b(?:no respira|se desmayo|se esta ahogando|nos ahogamos|se esta desangrando)\b/,
  new RegExp(`\\b${PERSON_ES}\\b[^.!?]{0,80}\\bno (?:me |nos )?(?:contesta|responde)n?\\b`),
  /\bse (?:le|les|me|nos) (?:esta |estaba )?(?:metiendo|mete|meti[oa]|entra|entrando|inunda|inundando) (?:el |mucha |toda el )?agua\b|\b(?:el|ya) agua (?:ya )?se (?:me|nos|le|les) (?:esta )?(?:metiendo|mete|metio)\b/,
  /\b(?:estamos|estoy|estan) (?:arriba )?(?:en|sobre) el (?:techo|tejado|azotea)\b/,
  /\b(?:casa|techo|pared|barda|arbol) se (?:me|nos|le|les) (?:cayo|vino) (?:encima|abajo)\b|\bse (?:me|nos|le|les) (?:cayo|vino) (?:encima |abajo )?(?:la casa|el techo|la pared|la barda|el arbol)\b/,
];
/** Help is asked for, but not with what. */
const MAYBE: RegExp[] = [
  /\b(?:send help|needs? help|needs? (?:a )?rescue|needs? an ambulance|need ambulances|needs? rescued|help us|help me|sos|mayday|welfare check)\b/,
  new RegExp(`\\b(?:go|please|pls|can (?:some|any)(?:one|body)|(?:some|any)(?:one|body)(?: please)?) check (?:up )?on (?:him|her|them|my|our)\\b`),
  /\b(?:auxilio|socorro|manden ayuda|mandenos ayuda|necesit(?:o|amos) (?:ayuda|rescate|una ambulancia)|ayudenos|ayudenme|ayuden|ayuda,? por favor|por favor,? ayuda)\b/,
];
/** Nobody is hurt, or it's the cleaning up, the finding or the looking up that needs help. */
const FINE =
  /\b(?:no|without|zero) (?:known |reported )?injur(?:y|ies)\b|\b(?:nobody|no one|no-one|none of us|noone)(?: was| is| got|'s)? (?:hurt|injured|trapped)\b|\b(?:not|isn'?t|aren'?t|wasn'?t) (?:hurt|injured|trapped)\b|\bneeds? help (?:cleaning|clean|clearing|identifying|with (?:my|the) (?:radio|app|setup|camera)|finding out|reading)\b|\bhelp (?:me|us) (?:find|identify|figure|understand|decide|choose|fix|set up|name|report|get (?!out|off|to|away|her|him|them|my|our))|\bhope (?:nobody|no one|noone|none)\b[^.!?]{0,40}|\b(?:sin|no hay|no hubo|ningun|cero) (?:heridos?|lesionados?|atrapados?|herida)\b|\bnadie (?:esta |resulto |salio |quedo )?(?:atrapad|herid|lesionad)[oa]\b|\b(?:necesit(?:o|amos) ayuda|ayuden(?:me|nos)?) (?:para|con|a) (?:limpiar|la limpieza|identificar|encontrar|buscar)\b/g;

/** "clear": what's wrong is said. "maybe": help is asked for, which may mean anything. */
export function dangerIn(text: string): "clear" | "maybe" | null {
  const t = plain(text).replace(/\s+/g, " ").replace(FINE, " ");
  return CLEAR.some((re) => re.test(t)) ? "clear" : MAYBE.some((re) => re.test(t)) ? "maybe" : null;
}

export const soundsLikeDanger = (text: string): boolean => dangerIn(text) !== null;

/** The number that reaches help from a phone at a place: 911 in the Americas, 112 nearly everywhere else. Said with "or your local emergency number". */
export const emergencyNumber = (lon: number): "911" | "112" => (lon >= -170 && lon <= -30 ? "911" : "112");
