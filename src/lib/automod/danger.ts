/**
 * Whether someone writing a report or comment may be in danger, or be with someone who is: they are shown the
 * emergency number, whatever else happens to the post. Runs in the app while they type, and on the server.
 */
import { plain } from "./text";

/** Said about people, not air: "cold air trapped in the valley" isn't a call for help. */
const HELP: RegExp[] = [
  /\b(?:we|i|they|he|she|people|kids|family|neighbou?rs?|someone|somebody|person|persons|man|woman|child|children|driver)\b[^.!?]{0,30}\b(?:trapped|pinned|buried)\b/,
  /\btrapped (?:in|under|inside|on|at)(?! (?:the|an?) (?:inversion|valley|cap|low levels|boundary))\b[^.!?]{0,30}\b(?:house|home|car|truck|van|basement|attic|roof|building|rubble|debris|trailer|elevator|store|school|vehicle|water)\b/,
  /\b(?:i'?m|i am|we'?re|we are|he'?s|she'?s|they'?re|people|someone|somebody|neighbou?r|person|driver|man|woman|child|kid|kids|friend|wife|husband|mom|dad|son|daughter|anyone|two|three|four|five|several|many|multiple|\d+)\b[^.!?]{0,24}\b(?:injured|hurt|unconscious|bleeding|not breathing|unresponsive|drowning|badly burned)\b/,
  /\b(?:injuries|people injured|bleeding badly|not breathing|isn'?t breathing|heart attack|can'?t breathe|unresponsive|unconscious)\b/,
  /\b(?:please )?(?:send help|need help|need (?:a )?rescue|need an ambulance|need rescued|help us|help me|sos|mayday)\b/,
  /\b(?:can'?t|cannot|can not|unable to) (?:get out|escape|get off the roof)\b/,
  /\bstuck (?:in|on|inside|under)\b[^.!?]{0,40}\b(?:water|rising|flood|flooding|roof|fire|rubble|debris)\b/,
  /\b(?:i'?m|we'?re|we are|i am|they'?re|people|family) (?:up )?(?:on|in) (?:the|our|my|a|their) (?:roof|attic)\b[^.!?]{0,40}\b(?:water|flood)/,
  // Spanish
  /\b(?:estamos|estoy|esta|estan|hay (?:gente|personas|alguien)|quedamos|quedaron|quede|sigo|seguimos)\b[^.!?]{0,20}\b(?:atrapad[oa]s?|heridos?|heridas?|enterrad[oa]s?|inconscientes?|sangrando)\b/,
  /\bhay (?:\d+ |varios |muchos |dos |tres |un |una )?(?:heridos?|lesionados?|atrapados?|herida)\b/,
  /\b(?:auxilio|socorro|manden ayuda|mandenos ayuda|necesit(?:o|amos) (?:ayuda|rescate|una ambulancia)|ayudenos|ayudenme)\b/,
  /\bno (?:podemos|puedo|pueden) (?:salir|respirar|bajar)\b/,
  /\b(?:no respira|se desmayo|se esta ahogando|nos ahogamos|se esta desangrando)\b/,
  /\b(?:estamos|estoy|estan) (?:arriba )?(?:en|sobre) el (?:techo|tejado|azotea)\b/,
];
/** Nobody is hurt, or it's the cleaning up that needs hands. */
const FINE =
  /\b(?:no|without|zero) (?:known |reported )?injur(?:y|ies)\b|\b(?:nobody|no one|no-one|none of us|noone)(?: was| is| got|'s)? (?:hurt|injured|trapped)\b|\b(?:not|isn'?t|aren'?t|wasn'?t) (?:hurt|injured|trapped)\b|\bneed help (?:cleaning|clean|clearing|identifying|with (?:my|the) (?:radio|app|setup|camera)|finding out|reading)\b|\b(?:sin|no hay|no hubo|ningun|cero) (?:heridos?|lesionados?|atrapados?|herida)\b|\bnadie (?:esta |resulto |salio |quedo )?(?:atrapad|herid|lesionad)[oa]\b|\b(?:necesit(?:o|amos) ayuda) (?:para|con) (?:limpiar|la limpieza|identificar)\b/g;

export function soundsLikeDanger(text: string): boolean {
  const t = plain(text).replace(/\s+/g, " ").replace(FINE, " ");
  return HELP.some((re) => re.test(t));
}

/** The number that reaches help from a phone at a place: 911 in the Americas, 112 nearly everywhere else. Said with "or your local emergency number". */
export const emergencyNumber = (lon: number): "911" | "112" => (lon >= -170 && lon <= -30 ? "911" : "112");
