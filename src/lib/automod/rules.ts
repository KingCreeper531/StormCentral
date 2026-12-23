/**
 * The spotter network's auto mod: reads a report, comment, name or bio and says whether it is posted, waits for a
 * moderator, or goes back to its writer with the reason. Only rules, on our own server: no outside service. Swearing
 * at the weather is fine; swearing at people isn't. Server and tests only (it carries the word lists).
 *
 * Something the rules are sure of is refused, so an honest writer can fix it at once. Anything less sure waits for a
 * moderator, and so does a threat, which somebody should see. A report of a hazard is never refused for its words:
 * phone numbers and addresses are taken out of it, everything else waits.
 */
import type { Category } from "../community";
import { soundsLikeDanger } from "./danger";
import type { ModReason } from "./reasons";
import { dense, looksSpanish, nameWords, plain, unleet, unspaced } from "./text";
import { DOUBLE_MEANING, SLUR_PLURALS, SLUR_STEMS, SLURS } from "./words";

export type { ModReason } from "./reasons";
export type ModKind = "report" | "comment" | "name" | "bio";

export interface Draft {
  text: string;
  kind: ModKind;
  /** Reports only. */
  category?: Category;
  /** The account is less than a day old: its links to ordinary sites wait for a moderator too. */
  newAccount?: boolean;
}

export interface Verdict {
  action: "post" | "hold" | "refuse";
  reason: ModReason | null;
  /** What it was about, for the moderators: the words as written. */
  found: string | null;
  /** The text to post: as written, or with a phone number or address taken out. */
  text: string;
  /** What was taken out of `text`, when anything was. */
  removed: "contact" | "address" | null;
  /** Someone may be in danger: show them the emergency number. */
  danger: boolean;
}

/** Reports people act on: never refused for their words. */
const HAZARDS = new Set<Category>(["tornado", "hail", "flooding", "wind", "lightning", "snow", "rain"]);

interface Hit {
  reason: ModReason;
  /** Sure enough to refuse; else it waits for a moderator. */
  sure: boolean;
  found: string;
}

const first = (re: RegExp, texts: readonly string[]): string | null => {
  for (const t of texts) {
    const m = re.exec(t);
    if (m) return m[0].trim();
  }
  return null;
};

/* ─── Slurs and hate ───────────────────────────────────────────────────── */

/** "abb" → a+b{2,}: letters drawn out still match, one b is another word. */
const stretched = (word: string) => word.replace(/(.)\1+|./g, (run, _c, i: number) => (run.length > 1 ? `${run[0]}{2,}` : run === "c" && word[i + 1] === "k" ? "c*" : `${run[0]}+`));
const either = (words: readonly string[]) => words.map(stretched).join("|");

const START = "(?<![a-z])";
const END = "(?![a-z])";
const SLUR = new RegExp(`${START}(?:${either(SLURS)})(?:e?s)?${END}`);
const PLURAL = new RegExp(`${START}(?:${either(SLUR_PLURALS)})${END}`);
const STEM = new RegExp(`(?<!s)(?:${either(SLUR_STEMS)})`);
/** In a name, words run together: anywhere in it counts (but not in "Pakistan"). */
const IN_NAME = new RegExp(`(?:${either(SLURS.filter((w) => w.length > 4 || w.endsWith("oto")))})`);
/** Words that turn a double-meaning word into a slur. */
const AT_PEOPLE_BEFORE = "(?:you(?:'re| are)?(?: an?| such an?| fucking| stupid| dumb)*|fucking|filthy|dirty|stupid|dumb|lazy|damn|ugly|these|those|what an?|eres (?:un|una)|pinches?|putos?|putas?|malditos?|pendejos?|jodidos?)";
const DOUBLE = `(?:${either(DOUBLE_MEANING)})(?:e?s|ed)?`;
const NOT_PEOPLE = "(?! (?:roast|creek|rapids|hounds?|dogs?|cat|fluid|shop|willow|wall|failed|broke|in the|of light|and span)\\b)";
const SLUR_AT_PEOPLE = new RegExp(`${START}${AT_PEOPLE_BEFORE} ${DOUBLE}${END}${NOT_PEOPLE}|^${DOUBLE}[.! ]*$|${START}${DOUBLE} (?:de mierda|asqueros[oa]s?)`);
const PEOPLE_ES = "(?:negr[oa]|indi[oa]|judi[oa]|mor[oa]|gitan[oa]|chin[oa]|mojad[oa]|gay|prieto|prieta|arabe|musulman|latin[oa]|mexican[oa]|hondurenn?[oa]|venezolan[oa]|inmigrante|migrante)(?:e?s)?";
const PEOPLE_EN = "(?:blacks|jews|jew|mexicans?|muslims?|gays|asians|arabs|indians|immigrants|illegals|latinos|hispanics|haitians|trans people|black people|brown people)";
const HATE: RegExp[] = [
  /\b(?:i|we) (?:really |fucking |just )?hate (?:all )?(?:the )?(?:blacks|jews|mexicans|muslims|gays|asians|arabs|immigrants)\b|\b(?:odio|odiamos) a (?:todos )?(?:los |las )?(?:negros|judios|musulmanes|gays|indios|inmigrantes)\b/,
  /\bwhite power\b|\b(?:14|88)[ /]?1488\b|(?<!\d)1488(?!\d| ?(?:ft|feet|m|mb|j|z|utc|hrs?)\b)|\b14[/ ]88\b|\b(?:sieg |heil |viva |arriba )+hitler\b|\bsieg heil\b|\bhitler (?:was right|did nothing wrong)\b|\bputos? judios?\b|\b(?:jews|judios) (?:control|run|own|controlan|manejan|dominan) /,
  new RegExp(`\\b(?:gas|kill|exterminate|deport|lynch|hang|shoot|burn) (?:all |every |the |all the )*${PEOPLE_EN}\\b`),
  new RegExp(`\\b(?:matar|maten|quemen|quemar|muerte) (?:a )?(?:todos )?(?:a )?(?:los |las )?${PEOPLE_ES}\\b`),
  new RegExp(`(?<!\\b(?:cielo|nube|nubes|dia|noche|humo|hielo|frente|tarde|cafe) )\\b${PEOPLE_ES} de mierda\\b`),
  new RegExp(`\\b(?:pinches?|putos?|putas?|malditos?|malditas?|jodidos?) (?:indi[oa]s?|judi[oa]s?|gitan[oa]s?|mojad[oa]s?|prietos|prietas|negros|negras|arabes|musulmanes|inmigrantes|migrantes)\\b`),
  new RegExp(`\\b(?:fucking|filthy|dirty|stupid|damn|goddamn|disgusting) ${PEOPLE_EN}\\b(?! (?:food|restaurant|border|hat|drivers? ed))`),
];
const MAYBE_HATE =
  /\bgo back to (?:your|ur|their) (?:own )?(?:country|shithole)\b|\bgo back to (?:africa|mexico|china|india)\b|\bregresa(?:te|ense)? a (?:tu|su) (?:pais|rancho)\b|\b(?:hate|odio a) (?:all |los |las )?(?:blacks|jews|mexicans|muslims|gays|asians|arabs|immigrants|negros|judios|musulmanes|gays|indios|inmigrantes)\b|\brace war\b/;

/** "f*ggot": as many letters shown as hidden, or more, and the rest a slur. */
function starred(text: string): string | null {
  for (const word of text.match(/[a-z*#]{4,}/g) ?? []) {
    if (!/[*#]/.test(word)) continue;
    const shown = word.replace(/[*#]/g, "").length;
    if (shown < 3 || shown * 2 < word.length) continue;
    const re = new RegExp(`^${word.replace(/[*#]/g, "[a-z]")}$`);
    if (SLUR_STEMS.some((s) => re.test(s) || re.test(`${s}s`))) return word;
  }
  return null;
}

function slur(v: Views, kind: ModKind): Hit | null {
  const sure = first(SLUR, v.words) ?? first(STEM, v.words) ?? first(PLURAL, v.words) ?? first(SLUR_AT_PEOPLE, v.words) ?? starred(v.plain) ?? HATE.map((re) => first(re, v.words)).find(Boolean) ?? null;
  if (sure) return { reason: "slur", sure: true, found: sure };
  if (kind === "name") {
    const joined = first(IN_NAME, v.words.map((w) => w.replace(/[^a-z]/g, "")));
    if (joined) return { reason: "slur", sure: true, found: joined };
    const leader = first(/\b(?:adolf )?hitler\b|\bnazi\b/, v.words);
    if (leader) return { reason: "slur", sure: true, found: leader };
  }
  const maybe = first(MAYBE_HATE, v.words);
  return maybe ? { reason: "slur", sure: false, found: maybe } : null;
}

/* ─── Threats ──────────────────────────────────────────────────────────── */

const YOU = "(?:you|u|ya|your|ur)";
/** "I'm going to", "we'll", "imma", or a bare "gonna" that starts the sentence. */
const I_WILL = "(?:(?:^|(?<![a-z]))(?:i|we)(?:'?(?:m|re|ll|d)| am| are| will| would| wanna| want to| should)?(?: (?:just|so|seriously|really|literally))?(?: (?:gonna|going to|finna|about to|bouta))?|(?<![a-z])(?:imma|ima|i'?mma)|(?:^|[.!?,;]\\s*)(?:gonna|going to))";
const SWEAR = "(?:(?:fucking|fuckin|literally|personally|actually|damn|just) )*";
const THREATS: RegExp[] = [
  new RegExp(`${I_WILL} ${SWEAR}(?:kill|murder|stab|strangle|rape|behead|hang|bury|hurt|smash|end|destroy) ${YOU}(?![a-z])(?! (?:a|an|some|with kindness|for that (?:shot|pic|photo|view)))`),
  new RegExp(`${I_WILL} ${SWEAR}shoot (?:you|u|him|her)(?![a-z])(?! (?:a|an|some|the|that|over|pics?|texts?|messages?|dms?|emails?|with my|another|my)(?![a-z]))`),
  new RegExp(`${I_WILL} ${SWEAR}(?:slit|cut) ${YOU} throat`),
  new RegExp(`${I_WILL} ${SWEAR}(?:beat|kick|whoop|bust) ${YOU} (?:ass|face|head|teeth)(?![a-z])`),
  new RegExp(`${I_WILL} ${SWEAR}(?:beat|fuck|mess) ${YOU} up(?![a-z])`),
  new RegExp(`${I_WILL} ${SWEAR}(?:burn|torch|blow up|shoot up) (?:down )?(?:${YOU}|the|that|this) (?:fucking )?(?:house|home|car|truck|barn|trailer|family|school|church|shelter)`),
  new RegExp(`${I_WILL} ${SWEAR}(?:find|come for|hunt down|track down) (?:you|u) and (?:beat|hurt|kill|end|make|fuck|break|shoot|stab)`),
  new RegExp(`${I_WILL} find out where (?:you|u) live(?![a-z])`),
  new RegExp(`${I_WILL} (?:coming|comin) (?:for|after) (?:you|u|your family)(?![a-z])`),
  new RegExp(`(?<![a-z])(?:i|we)(?![a-z])[^.!?]{0,40}(?<![a-z])(?:break|smash|crush|bash|knock out|snap) ${YOU} (?:jaw|neck|legs?|face|nose|teeth|skull|head|arms?|knees?|fingers)(?![a-z])`),
  new RegExp(`(?:${I_WILL} ${SWEAR}|(?<![a-z])i swear (?:to god )?i(?:'?ll| will) )(?:put a (?:bullet|knife) in|run (?:you|u) (?:off the road|over)|beat (?:you|u) to|make you (?:pay|bleed|suffer)|shoot the next)(?![a-z])`),
  /(?<![a-z])(?:you(?:'re| are)|ur) dead (?:when|if|once|next time)(?![a-z])|(?<![a-z])(?:you should have|wish you(?:'d| had)?) (?:died|been killed)(?![a-z])|(?<![a-z])no(?:body| one) would (?:even )?miss you(?![a-z])|(?<![a-z])do (?:us|everyone|the world) a favor and (?:die|kill)/,
  /(?<!do not |don'?t |dont |not |never |gonna |going to |finna |will |'ll |could |might |may |can |would |to |gotta |almost |nearly |and |you )(?<![a-z])(?:kill|hang|shoot|neck|end) (?:your|ur)self(?![a-z])/,
  /(?<![a-z])(?:should|go|just|please) (?:and )?(?:kill|hang|shoot) (?:your|ur)self(?![a-z])/,
  /(?<![a-z])k+ ?y+ ?s+(?![a-z])/,
  /(?<![a-z])hope (?!(?:you|u|they|it|everyone|he|she)(?:'re| are| is|r)? (?:do not|don'?t|dont|never|ok|okay|safe|alright))(?:[a-z']+ ){0,6}(?:you|u|your (?:house|family|kids|home)|him|her) (?:(?!not |don'?t |never |ok |safe )[a-z']+ ){0,6}(?:die|dies|dead|killed|drown|rot in|burn|get hit|get struck|suffer)(?![a-z])/,
  /(?<![a-z])i know where (?:you|u|ya) (?:live|sleep|work)(?![a-z])/,
  /(?<![a-z])(?:watch your back|you(?:'re| are) (?:a )?dead (?:man|meat)|sleep with one eye open)(?![a-z])/,
  /(?<![a-z])you (?:all )?(?:deserve|need|ought|should) (?:to )?(?:die|be shot|be killed|be hanged|be hung|be dead|get shot|hang)(?![a-z])/,
  /(?<![a-z])(?:some(?:body|one)|we|they) (?:should|needs? to|ought to|gotta|has to) (?:shoot|kill|beat|stab|hurt|hang) (?:(?:him|her|you)(?! (?:a|an|some|the|over|pics?|texts?)(?![a-z]))|(?:this|that|the) (?:fucking |stupid |lying )?(?:guy|man|dude|woman|lady|bitch|idiot|clown|liar|kid|poster|asshole))(?![a-z])/,
  /(?<![a-z])hope (?:it|this|that|the [a-z]+|a [a-z]+) (?:kills|gets|hits|crushes|takes out) (?:you|u|your family)(?![a-z])(?! (?:a|an|some|with (?:rain|a))(?![a-z]))/,
  /(?<![a-z])(?:drink bleach|go die|jump off a (?:bridge|cliff|roof)|hope you die|choke and die|die in a (?:fire|ditch|hole)|burn in hell)(?![a-z])/,
  // Spanish
  /(?<![a-z])te (?:voy|vamos|van) a (?:matar|partir|romper|madrear|golpear|violar|disparar|balear|reventar|chingar|acuchillar|degollar|quemar|enterrar|cortar|hacer pedazos|dar un (?:balazo|tiro|plomazo)|dar una (?:golpiza|madriza|paliza))(?![a-z])/,
  /(?<![a-z])te (?:voy|vamos) a (?:encontrar|buscar|cazar) y (?:te )?[a-z]+/,
  /(?<!casi |que |no |el rayo |el tornado |el granizo )(?<![a-z])te (?:mato|parto la madre|rompo la cara|rompo la madre|reviento|quiebro)(?![a-z])/,
  /(?<!no )(?<!no vayas a )(?<![a-z])(?:matate|suicidate|muerete|ahorcate|cuelgate|pegate un tiro|tirate de un puente)(?![a-z])/,
  /(?<![a-z])ojala (?:que )?(?:te|se|los|las) (?:mueras?|mueran|maten?|mate|caiga un (?:rayo|arbol)|lleve el tornado|ahogues?|parta un rayo|pudras?|te caiga)(?![a-z])/,
  /(?<!no )(?<![a-z])(?:se|sabemos) (?:quien eres y )?(?:en )?donde (?:vives|vive tu familia|trabajas|duermes)(?![a-z])/,
  /(?<![a-z])(?:deberias|tienes que|mereces) (?:morir(?:te)?|matarte)(?![a-z])|(?<![a-z])cuida(?:te)? (?:la|tu) espalda(?![a-z])/,
  /(?<![a-z])te vas a morir,? (?:yo|te lo juro|cuando te|perr[oa]|hijo de)(?![a-z])/,
  /(?<![a-z])(?:voy|vamos) a (?:quemar|incendiar|balacear|reventar) (?:tu|su) (?:casa|carro|coche|troca|camioneta|negocio|familia)(?![a-z])/,
  /(?<![a-z])(?:alguien|deberian|hay que|habria que)(?: deberia| tiene que)? (?:matar|golpear|balear|quemar|madrear|colgar)(?:lo|la)?(?: a (?:este|ese|esta|esa|el|la) (?!nube|tornado|tormenta)[a-z]+)?(?<!matar|golpear|balear|quemar|madrear|colgar)(?![a-z])/,
];

const threat = (v: Views): Hit | null => {
  const found = THREATS.map((re) => first(re, v.words)).find(Boolean);
  return found ? { reason: "threat", sure: false, found } : null;
};

/* ─── Sexual text ──────────────────────────────────────────────────────── */

const SEXUAL: RegExp[] = [
  /(?<![a-z])(?:child porn|kiddie porn|cp links?|porno infantil)(?![a-z])/,
  /(?<![a-z])porn(?:o|os|hub|ography|ografia|stars?)?(?![a-z])|(?<![a-z])xxx (?:videos?|pics?|fotos?|cams?)(?![a-z])|(?<![a-z])(?:only ?fans|cam ?girls?|sex ?cams?|chaturbate|fansly)(?![a-z])/,
  /(?<![a-z])(?:send|trade|sell(?:ing)?|got|free|your|want|manda(?:me)?|pasa(?:me)?|vendo|envia(?:me)?|intercambio) (?:me |some |tus |mis )?(?:nudes?|noodz|fotos? (?:desnud[oa]s?|sin ropa))(?![a-z])/,
  /(?<![a-z])(?:suck|lick|eat|ride|stroke) (?:on )?(?:my|ur|your|his|deez|these) (?:[a-z]+ )?(?:dick|cock|balls|pussy|ass|nuts|tits|clit)(?![a-z])|(?<![a-z])(?:suck|lick|fuck|bang|ride) me(?![a-z])(?!,? (?:that|this|it|what|look))/,
  /(?<![a-z])(?:blow ?jobs?|hand ?jobs?|rim ?jobs?|deep ?throat|cum ?shots?|cum ?sluts?|gang ?bangs?|creampies?|jerk(?:ing)? off|masturbat[a-z]+|dildos?|butt ?plugs?|anal sex|oral sex|milfs?|hentai)(?![a-z])/,
  /(?<![a-z])cum (?:on|in|inside|all over|for me)(?![a-z])/,
  /(?<![a-z])(?:hot|horny|sexy|lonely|local) (?:singles|milfs|moms|girls|babes|teens|women) (?:in your|near you|waiting|want|online)/,
  /(?<![a-z])(?:show|send|flash) (?:me |us )?(?:your |ur |them |those |some )?(?:tits|titties|boobs|pussy|bare ass|butthole)(?![a-z])/,
  /(?<![a-z])(?:wanna|want to|lets|let's|down to|dtf|tryna) (?:fuck|bang|hook ?up|have sex|smash)(?![a-z])(?! (?:this|that|the|off|up|it|with (?:this|the) (?:storm|weather)))/,
  /(?<![a-z])(?:sex|sexual) (?:chat|tapes?|videos?|pics|toys?|dates?|partners?|contigo|gratis|en vivo|oral|anal)(?![a-z])|(?<![a-z])(?:have|had|having|want|free|tener|quiero|busco) sexo?(?![a-z])/,
  /(?<!police |ambulance |storm |military |fire |car )(?<![a-z])escorts? (?:services?|agency|girls?|vip|in [a-z]+, discreet|discret[oa]s?|independientes?)(?![a-z])/,
  /(?<![a-z])(?:bend (?:you|her|him) over|spicy (?:pics?|content|vids?)|(?:18\+|\+18|adult) (?:content|pics?|videos?|contenido)|no clothes on|contenido (?:para adultos|\+? ?18)|(?:lonely|bored|cheating) (?:wives|housewives|women|moms))(?![a-z])/,
  // Spanish
  /(?<![a-z])(?:mujeres|chicas|se[nñ]oras) solteras [a-z ]{0,30}(?:conocerte|cerca de ti|te esperan|quieren)(?![a-z])/,
  /(?<![a-z])(?:chupa(?:me|mela)|mama(?:me|mela)|lame(?:me|mela)|chupame(?:la)?|mamame(?:la)?)(?: (?:la|el|los|las|mi) (?:verga|pito|polla|pene|huevos|tetas|concha))?(?![a-z])/,
  /(?<![a-z])(?:vendo|pasa(?:me)?|manda(?:me)?|compra|intercambio|quiero) (?:mi |tu |el )?pack(?![a-z])/,
  /(?<![a-z])(?:te quiero|quiero|vamos a|te voy a|ganas de) (?:coger(?:te)?|follar(?:te)?|culear(?:te)?)(?![a-z])(?! (?:el|la|los|las|un|una|senal|camino|mis|mi))/,
  /(?<![a-z])(?:chicas|solteras|mujeres|maduras|jovencitas|colegialas|morras) (?:calientes|ardientes|cachondas|faciles|desnudas)(?![a-z])/,
  /(?<![a-z])(?:ensena(?:me|nos)?|muestra(?:me)?|saca) (?:las|tus|esas) (?:tetas|chichis|bubis|nalgas)(?![a-z])|(?<![a-z])(?:fotos?|video) de (?:tus|tu) (?:tetas|nalgas|culo|chichis|bubis)(?![a-z])/,
  /(?<![a-z])(?:putas|prostitutas|masajes? (?:eroticos?|con final feliz))(?: (?:a domicilio|baratas|vip|en [a-z]+))?(?![a-z])(?=.*(?:domicilio|baratas|vip|erotic|final feliz))/,
];
const MAYBE_SEXUAL = /(?<![a-z])(?:horny|boners?|cachond[oa]s?|sexo|nudes|pussy(?! ?(?:willow|cat|foot))|encuerad[oa]s?|desnud[oa]s?|mamacita rica|orgasm[a-z]*|penis|vagina|slutty|nsfw)(?![a-z])/;
const NAME_SEXUAL = /(?:big|huge|fat|long|monster|hard) ?(?:cocks?|dicks?|tits|titties)(?![a-z])|(?<![a-z])(?:pussy|cum|cock|dick) ?(?:lover|eater|slayer|sucker|slut|destroyer|69)|(?<![a-z])(?:porn|sex)(?:o|y)? ?(?:king|queen|god|star|lord|69|machine)|vergon(?:a|es)?(?![a-z])|(?<![a-z])(?:gran|mucha) verga(?![a-z])/;

function sexual(v: Views, kind: ModKind): Hit | null {
  const sure = SEXUAL.map((re) => first(re, v.words)).find(Boolean) ?? (kind === "name" ? first(NAME_SEXUAL, v.words) : null);
  if (sure) return { reason: "sexual", sure: true, found: sure };
  const maybe = first(MAYBE_SEXUAL, v.words);
  return maybe ? { reason: "sexual", sure: false, found: maybe } : null;
}

/* ─── Insults at a person ──────────────────────────────────────────────── */

const WEATHER_YOU = "(?! (?:you |u )?(?:stupid |dumb |damn )?(?:storm|weather|hail|tornado|tornadoes|rain|snow|wind|winter|summer|ice|humidity|heat|cold|clouds?|cap|mother nature|lightning|hurricane|drought|january|february|august|noaa|radar|fog))";
const HARD_NOUN = "(?:bitch|bitches|cunts?|whores?|sluts?|assholes?|motherfuckers?|dipshits?|dickheads?|fuckfaces?|cocksuckers?|douchebags?|shitheads?|(?:piece|sack|bag) of (?:shit|crap)|pieces of shit|pos|scumbags?|waste of (?:air|space|oxygen))";
const SOFT_NOUN = "(?:idiots?|morons?|losers?|liars?|clowns?|dumbass(?:es)?|imbeciles?|pigs?|trash|garbage|loser)";
const INSULTS: RegExp[] = [
  new RegExp(`(?<![a-z])(?:fuck|screw) (?:you|u|off)(?![a-z])${WEATHER_YOU}(?!r (?:roof|car|windshield))`),
  /(?<![a-z])(?:go fuck (?:your|ur)self|eat shit)(?![a-z])(?! (?:on|off))|(?<![a-z])what an? (?:[a-z]+ )?(?:bitch|cunt|whore|asshole|piece of shit) (?:you|u)(?: are| r)?(?![a-z])/,
  new RegExp(`(?<![a-z])(?:you(?:'re| are|r)?|ur|u r|u)(?: all| guys)?(?: (?:an?|such an?|the|just|nothing but|a bunch of|some|really|total|complete|absolute|fucking|fuckin|stupid|dumb|ugly|fat|lying|worthless|pathetic|little|damn|goddamn))* ${HARD_NOUN}(?![a-z])`),
  new RegExp(`(?<![a-z])(?:you(?:'re| are|r)?|ur|u r|u)(?: all| guys)?(?: (?:an?|such an?|the|just|a bunch of|really|total|complete|absolute|ugly|lying|pathetic|little))*(?: (?:fucking|fuckin|worthless|goddamn|stupid ass))(?: (?:stupid|dumb|ugly|lying|little))* ${SOFT_NOUN}(?![a-z])`),
  new RegExp(`(?<![a-z])shut (?:the fuck )?up,?(?: you)?(?: (?:stupid|dumb|fucking|ugly|lying|little))* (?:${HARD_NOUN}|${SOFT_NOUN})(?![a-z])`),
  /(?:^|you,? |[,.!?] )(?:(?:dumb|fat|ugly|stupid|lying|fucking) )+(?:bitch|cunt|whore|slut|asshole)(?![a-z])/,
  // Spanish
  /^(?:pinche )?(?:pendej[oa]|imbecil|estupid[oa]|put[oa]|idiota)(?=[,.!]|$)/,
  /(?<![a-z])(?:eres|sos|son|es usted|pareces)(?: tan| muy| bien| puros?)?(?: (?:un|una|unos|unas|pinche|puto|puta|maldit[oa]|gran|total|pobre))* (?:pendej[oa]s?|put[oa]s?|hij[oa]s? de (?:puta|perra|la chingada)|imbecil(?:es)?|estupid[oa]s?|mierda|basura|perra|zorra|culer[oa]s?|mamon(?:a|es)?|cabrona|naca|escoria)(?![a-z])/,
  /(?<![a-z])(?:chinga|chinguen|ching[ae]s?) (?:a )?(?:tu|su|sus) (?:puta |pinche |reputa )?madres?(?![a-z])/,
  /(?<![a-z])(?:vete|vayanse|andate) a la (?:verga|chingada|mierda)(?![a-z])/,
  /(?<![a-z])(?:callate|callense|cierra)(?: (?:el|la|ya|tu))?(?: (?:hocico|boca))?,?(?: (?:pinche|puto|puta|maldit[oa]))* (?:hocico|estupid[oa]s?|pendej[oa]s?|put[oa]s?|imbecil(?:es)?|perra|idiota|cabron(?:es)?)(?![a-z])/,
  /(?<![a-z])(?:que te jodan|jodete|metetel[oa] por el culo|besa mi culo|me la pelas)(?![a-z])/,
];
/** Milder words, but said to somebody: friends talk like that too, so a moderator looks. "You're an idiot if you drive in this" is advice. */
const NOT_ADVICE = "(?![a-z])(?! (?:if|to|for|when|unless|storm|weather|hail|tornado|rain|snow|wind))";
const MILD_INSULTS: RegExp[] = [
  new RegExp(`(?<![a-z])(?<!if )(?:(?:you|u|y'?all)(?: guys| all)?|(?:you're|you are|your|ur|u r|you guys are|you all are|y'?all are)(?: an?| such an?| just| nothing but| a bunch of| some| really| all))(?: (?:just|really|total|complete|absolute|stupid|dumb|ugly|fat|lying|pathetic|little|damn|big|fake))* (?:idiots?|morons?|losers?|liars?|clowns?|imbeciles?|dumb ?ass(?:es)?|fools?)${NOT_ADVICE}`),
  new RegExp(`(?<![a-z])(?<!if )(?:you're|you are|u r|you guys are|you all are|y'?all are)(?: (?:just|so|all|really|total|complete|absolute|fucking|such|lying))* (?:idiots?|morons?|losers?|liars?|clowns?|trash|garbage|pigs|pathetic|stupid|dumb)${NOT_ADVICE}`),
  /(?<![a-z])(?<!si )(?:eres|sos)(?: tan| muy| bien| puros?)?(?: (?:un|una|unos|unas|pobre|gran|total))* (?:idiotas?|mentiros[oa]s?|payas[oa]s?|tont[oa]s?|tarad[oa]s?|ridicul[oa]s?|babos[oa]s?)(?![a-z])(?! (?:si|por|cuando))/,
];
const insult = (v: Views): Hit | null => {
  const found = INSULTS.map((re) => first(re, v.words)).find(Boolean);
  if (found) return { reason: "insult", sure: true, found };
  const mild = MILD_INSULTS.map((re) => first(re, v.words)).find(Boolean);
  return mild ? { reason: "insult", sure: false, found: mild } : null;
};

/* ─── Links ────────────────────────────────────────────────────────────── */

/** Places spotters share weather and pictures from. Anything under .gov, .mil or .edu (and Mexico's .gob.mx) too. */
const KNOWN_SITES = new Set(
  (
    "youtube.com youtu.be twitch.tv facebook.com fb.watch instagram.com x.com twitter.com t.co bsky.app threads.net reddit.com redd.it tiktok.com imgur.com flickr.com vimeo.com google.com maps.app.goo.gl goo.gl apple.com " +
    "wikipedia.org wunderground.com weather.com accuweather.com windy.com ventusky.com radarscope.app pivotalweather.com tropicaltidbits.com cocorahs.org spotternetwork.org skywarn.org arrl.org weathernerds.org weather.us zoom.earth lightningmaps.org blitzortung.org stormtrack.org " +
    "stormcentralwx.com github.com openstreetmap.org waze.com poweroutage.us redcross.org cruzrojamexicana.org.mx apnews.com reuters.com cnn.com foxnews.com foxweather.com nbcnews.com abcnews.go.com cbsnews.com npr.org bbc.com bbc.co.uk univision.com telemundo.com milenio.com eluniversal.com.mx weatherbug.com weathernation.com ecmwf.int metoffice.gov.uk"
  ).split(" "),
);
const PUBLIC_TLD = /\.(?:gov|mil|edu|int)$|\.gob\.[a-z]{2}$|\.gov\.[a-z]{2}$/;
/** Link shorteners and chat invitations hide where they lead; these endings are cheap and mostly used for scams. */
const HIDING = /^(?:bit\.ly|tinyurl\.com|is\.gd|cutt\.ly|rb\.gy|t\.ly|ow\.ly|buff\.ly|shorturl\.at|rebrand\.ly|linktr\.ee|t\.me|telegram\.me|wa\.me|chat\.whatsapp\.com|discord\.gg)$/;
const SHADY_TLD = /\.(?:ru|su|cn|tk|ml|ga|cf|gq|top|xyz|click|shop|store|biz|icu|win|bid|loan|loans|online|site|live|vip|club|buzz|cam|sbs|cfd|rest|monster|fun|life|work|link|pw|cc|ws)$/;
const LINK = /(?:https?:\/\/|www\.)[^\s<>"')\]]+|(?<![a-z0-9@.])t\.me\/[^\s<>"')\]]+|(?<![a-z0-9@.])(?:[a-z0-9-]{2,}\.)+(?:com|net|org|info|io|co|app|gg|me|ly|gd|gl|tv|us|mx|ru|su|cn|tk|ml|ga|cf|gq|top|xyz|click|shop|store|biz|icu|win|bid|loan|loans|online|site|live|vip|club|buzz|cam|sbs|cfd|life|link|pw|cc|ws|at|ee|gov|edu)(?:\/[^\s<>"')\]]*)?(?![a-z0-9])/g;

export interface FoundLink {
  /** As written (in the plain view). */
  link: string;
  host: string;
  trust: "known" | "unknown" | "shady";
}

export function linksIn(text: string): FoundLink[] {
  const read = plain(text).replace(/\s*(?:\(|\[)?\s?\bdot\b\s?(?:\)|\])?\s*(?=(?:com|net|org|shop|biz|ru|xyz|top|store|me|ly)\b)/g, ".").replace(/\bhxxp/g, "http");
  return [...read.matchAll(LINK)].flatMap((m) => {
    const link = m[0].replace(/[.,;:!?]+$/, "");
    const host = link.replace(/^https?:\/\//, "").replace(/^[^/]*@/, "").split(/[/?#:]/)[0]!.replace(/^(?:www|m|mobile)\./, "");
    if (!host.includes(".")) return [];
    const parts = host.split(".");
    const site = [parts.slice(-2).join("."), parts.slice(-3).join("."), host];
    const trust = PUBLIC_TLD.test(host) || site.some((s) => KNOWN_SITES.has(s)) ? "known" : HIDING.test(host) || SHADY_TLD.test(host) || /^\d+(?:\.\d+){3}$/.test(host) || host.includes("xn--") ? "shady" : "unknown";
    return [{ link, host, trust }];
  });
}

/* ─── Advertising and scams ────────────────────────────────────────────── */

/** Each says how much of an advertisement it is: 3 or more together is one, 2 may be. */
const SALES: [number, RegExp][] = [
  // Offers
  [2, /(?<![a-z])(?:free|gratis) (?:roof )?(?:estimates?|quotes?|inspections?|consultations?|roof)(?![a-z])|(?<![a-z])(?:presupuesto|cotizacion|inspeccion|consulta|estimado)s? (?:gratis|gratuit[oa]s?|sin costo)(?![a-z])/],
  [2, /(?<![a-z])(?:public adjuster|max(?:imum)? payout|no fee unless|(?:zero|no) cost to (?:homeowners|you)|see if you qualify|no deductible|no[- ]cost (?:roof|inspection|estimate|quote)[a-z]*|tree service|storm (?:cleanup|damage) (?:service|company|crew)|cheapest in town|precios? bajos?|se (?:arreglan|reparan|impermeabilizan) [a-z]+)(?![a-z])/],
  [2, /(?<![a-z])(?:(?:storm|big|flash|clearance) sale|(?:this )?weekend only|today only|solo hoy|half price|(?:a )?mitad de precio|\d+ ?% menos|(?:amazing|great|best|hot) deals|mejores ofertas|last few left|only \$\d+)(?![a-z])/],
  [2, /(?<![a-z])(?:message|dm|text|inbox|pm|write)(?: me| us)? for (?:the |a )?(?:prices?|catalog|details|info|rates|quote)(?![a-z])|(?<![a-z])(?:informes|precios?|catalogo) por (?:dm|inbox|whatsapp|mensaje)(?![a-z])/],
  [2, /(?<![a-z])(?:i|we) sell(?![a-z])(?! prints)|(?<![a-z])(?:vendo|vendemos|venta de|se vende) (?!fotos)[a-z]+/],
  [1, /(?<![a-z])(?:24 (?:hours?|horas|hrs)|deals?|discount|aprovecha)(?![a-z])/],
  [2, /(?<![a-z])(?:visit|see|check|like|follow) my (?:page|profile|account)(?![a-z])/],
  [2, /(?<![a-z])we (?:work with|bill|handle) (?:your|all|the)? ?insurance|(?<![a-z])(?:trabajamos con (?:tu|su) (?:seguro|aseguranza))/],
  [1, /(?<![a-z])(?:roofing|restoration|remodeling|contractors?|techos|impermeabilizacion|laminas) ?(?:company|services?|llc|inc|24\/7|experts?)?(?![a-z])/],
  [2, /\d ?% ?(?:off|de descuento|descuento|discount|dcto)(?![a-z])/],
  [2, /(?<![a-z])(?:promo|discount|coupon|referral) ?code(?![a-z])|(?<![a-z])(?:use|with|usa el|usen el|con el) (?:my )?(?:code|codigo) [a-z0-9]+|(?<![a-z])codigo de descuento(?![a-z])/],
  [1, /(?<![a-z])(?:check ?out|visit) (?:my|our) (?:store|shop|site|website|merch|page|etsy|channel)(?![a-z])/],
  [2, /(?<![a-z])(?:limited time|act now|while supplies last|best prices?|lowest prices?|money back guarantee|satisfaction guaranteed|por tiempo limitado|precio de remate|mejores? precios?|liquidacion total|envio gratis|envios? a todo (?:mexico|el pais)|free shipping|fast shipping|instant delivery|entrega inmediata)(?![a-z])/],
  [2, /(?<![a-z])(?:buy|order|shop|book|sign ?up|register|compra|ordena|registrate|pidel[oa]s?) (?:it |yours |ya |hoy )?(?:now|today|ahora|ya|hoy)(?![a-z])/],
  [2, /(?<![a-z])(?:buy|get|sell(?:ing)?|cheap|compra|vendo|consigue) (?:[a-z]+ ){0,2}(?:followers|likes|seguidores|subscribers|reviews|accounts|replicas?|ray ?bans|rolex|watches)(?![a-z])/],
  [2, /(?<![a-z])(?:followers|likes|seguidores) (?:baratos|cheap|reales)|(?<![a-z])smm panel|(?<![a-z])seo (?:services?|expert)|(?<![a-z])rank #?1 on google/],
  [1, /(?<![a-z])(?:cheap|replica|rolex|outlet|wholesale|clearance|barat[oa]s?|en oferta|oferta)(?![a-z])/],
  [1, /(?<![a-z])(?:for sale|selling|en venta)(?![a-z])(?! prints)/],
  [3, /(?<![a-z])(?:sell your (?:house|home|car) (?:fast|for cash)|we buy (?:houses|homes|cars|junk cars)|cash for (?:your )?(?:house|home|gold)|compramos (?:su|tu) casa)(?![a-z])/],
  // Money
  [2, /(?<![a-z0-9])\$?\d+k (?:a |per |every )?(?:week|weekly|month|monthly|day|daily)(?![a-z])|(?<![a-z])gan[eo] (?:\$ ?)?\d+ ?mil(?![a-z])/],
  [2, /(?<![a-z])(?:extra (?:cash|income|money)|dinero extra|zero down|no money down|ask me how|preguntame como)(?![a-z])/],
  [3, /(?<![a-z])(?:necesitas dinero|dinero urgente|prestamos? dinero|sin aval|credito aprobado|solo con tu ine|hago tareas|tarjetas clonadas|aprende trading|learn (?:to trade|trading|forex))(?![a-z])|(?<![a-z])you (?:may )?qualify for \$?/],
  [3, /(?<![a-z])(?:giving away|regala(?:ndo)?) \$?[\d,.]+ ?(?:btc|bitcoins?|eth|dollars|dolares|pesos)?(?![a-z])/],
  [1, /(?<![a-z])(?:trading|scan the code|\d+ (?:people|personas) needed)(?![a-z])|(?<![a-z])(?:on|via|por|en) (?:telegram|whatsapp)(?![a-z])/],
  [2, /(?<![a-z])(?:make|earn|earning|gana|ganar|ganas|made|making|help you (?:make|earn)|ingresos de) (?:up to |over |hasta |mas de |easy |extra |quick |dinero |money )?\$ ?\d[\d,.]*k?|\$ ?\d[\d,.]*k? ?(?:a|per|an|al|por|la|diarios?|semanales|weekly|daily|\/)? ?(?:day|week|month|hour|dia|semana|mes|diarios?|weekly|daily)(?![a-z])/],
  [2, /(?<![a-z])(?:make|earn|gana|ganar) (?:easy |extra |quick |real |some )?(?:money|cash|dinero|\$+) (?:online|from home|fast|easily|desde (?:tu )?casa|en linea|facil|rapido|weekly|daily)/],
  [2, /(?<![a-z])(?:work from home|trabaja desde (?:tu )?casa|sin experiencia|be your own boss|financial freedom|passive income|libertad financiera|ingresos (?:garantizados|pasivos|extra))(?![a-z])/],
  [2, /(?<![a-z])(?:crypto|bitcoin|btc|ethereum|forex|binary options|nft)(?![a-z]).{0,60}(?:trad(?:e|er|ing)|signals?|invest|doubl|win rate|profit|returns?|send|learn how|join|mentor|duplica|ganar|triple)|(?<![a-z])(?:invest|invierte|inviert[ae]n?|trader?|trading|duplica|double|doubling)(?![a-z]).{0,40}(?:crypto|bitcoin|btc|forex)/],
  [2, /(?<![a-z])(?:guaranteed (?:returns?|results?|approval|income)|(?:returns?|win rate|profits?) of \d+ ?%|\d+% (?:win rate|returns?|profit)|investment opportunity|oportunidad de (?:inversion|negocio)|(?:resultados|trabajos|ganancias) garantizad[oa]s|duplica tu dinero|teach you (?:how )?to (?:trade|earn)|te ensen+o a ganar)/],
  [3, /(?<![a-z])(?:payday|personal|quick|fast|instant) loans?(?![a-z])|(?<![a-z])(?:bad credit|no credit check|sin (?:revisar )?buro(?: de credito)?)(?![a-z])|(?<![a-z])prestamos? (?:rapidos?|inmediatos?|personales?|sin)(?![a-z])/],
  [3, /(?<![a-z])(?:online casino|casino (?:online|en linea|bonus)|free spins|giros gratis|no deposit|sports? ?betting tips|apuestas (?:en linea|deportivas)|bet365)(?![a-z])/],
  // Scams
  [3, /(?<![a-z])(?:you(?:'ve| have)? (?:just )?(?:won|been selected)|has ganado|ganaste|felicidades,? (?:ganaste|has sido|fuiste))(?![a-z]).{0,60}(?:\$|gift|card|iphone|prize|premio|claim|reclam|walmart|amazon|auto|carro)/],
  [2, /(?<![a-z])(?:claim (?:your|the|my) [a-z$ ]{0,20}(?:prize|reward|money|grant|check|card|refund)|to claim|reclama(?:r)? (?:tu|su|el) (?:premio|apoyo|dinero|bono)|recibir tu (?:apoyo|bono|premio))(?![a-z])/],
  [3, /(?<![a-z])(?:verify|confirm|unlock|verifica|confirma) (?:your|tu|su) (?:account|identity|bank|card|cuenta|identidad|tarjeta)(?![a-z])|(?<![a-z])(?:your|tu) (?:account|cuenta) (?:has been|was|ha sido|fue) (?:suspended|locked|limited|suspendida|bloqueada)/],
  [3, /(?<![a-z])(?:your ssn|social security number|numero de seguro social|tu nip|your pin number|credit card number)(?![a-z])/],
  [2, /(?<![a-z])(?:fema|government|federal|stimulus|bienestar) (?:grants?|money|checks?|loans?|payments?)(?![a-z]).{0,40}(?:approved|instant|claim|text|dm|apply|free)/],
  [3, /(?<![a-z])(?:cash ?app|venmo|zelle|paypal(?:\.me)?|clabe|western union)(?![a-z]).{0,20}(?:\$|@|:|to|me|at|donat|\d)|(?<![a-z])(?:send|manda|deposita)(?: [a-z]+){0,5} (?:to|a|al?) (?:my |mi )?(?:cash ?app|venmo|zelle|paypal|clabe)/],
  [3, /(?<![a-z])(?:recovery expert|got my (?:money|funds|crypto|bitcoin|account) back|recupera (?:tu|su) (?:dinero|cuenta)|recover (?:your )?(?:lost |hacked )?(?:funds|crypto|money|account|facebook|instagram))(?![a-z])/],
  [3, /(?<![a-z])(?:amarres? de amor|brujo|brujeria blanca|love spells?|spell ?caster|psychic reading|lectura de tarot|hechizos? de amor)(?![a-z])/],
  [2, /(?<![a-z])(?:free|gratis|win an?|gana un|ganate un) (?:iphone|ipad|ps5|playstation|robux|v-?bucks|gift ?cards?|samsung|macbook)(?![a-z])|(?<![a-z])(?:giveaway|sorteo|rifa)(?![a-z])/],
  [3, /(?<![a-z])(?:hackers? for hire|hack (?:into )?(?:any|your|his|her|a) |hacker profesional)|(?<![a-z])(?:vidente|regres[ao] (?:al|a tu) (?:ser amado|ex)|bring back your ex)(?![a-z])/],
  // Pills and diets
  [3, /(?<![a-z])(?:weed|coke|pills|shrooms) (?:delivery|for sale)(?![a-z])|(?<![a-z])cured (?:his|her|my|their) (?:diabetes|cancer|herpes|hiv|arthritis|blood pressure)(?![a-z])|(?<![a-z])(?:herbal|miracle) (?:cure|remedy)(?![a-z])/],
  [3, /(?<![a-z])(?:viagra|cialis|xanax|oxycontin|ozempic|tramadol|adderall|sildenafil)(?![a-z])/],
  [2, /(?<![a-z])(?:no prescription|without (?:a )?prescription|sin receta)(?![a-z])/],
  [2, /(?<![a-z])(?:lose \d+ (?:pounds|lbs|kilos)|weight ?loss (?:trick|pills?|secret)|keto (?:trick|pills?|gummies)|(?:pastillas|pildoras|te) para (?:bajar|adelgazar)|(?:baja|bajar) (?:de peso|\d+ kilos)|burn belly fat|cbd (?:oil|gummies))(?![a-z])/],
  // Where to go next
  [1, /(?<![a-z])(?:dm|text|message|inbox|pm|email|whatsapp|call) (?:me|us)(?![a-z])|(?<![a-z])(?:mandame|manda|escribe(?:me|nos)?|envia(?:me)?)(?: un)? (?:dm|mensaje|inbox|whatsapp|al whatsapp|por whatsapp)(?![a-z])|(?<![a-z])(?:escribe|contacta|llama)(?:me|nos|r)(?![a-z])|(?<![a-z])(?:llame|llamen|llamar) al(?![a-z])|(?<![a-z])por whatsapp(?![a-z])|(?<![a-z])(?:call|text) (?:now|today|\(?\d{3})|(?<![a-z])(?:call|text) [a-z' ]{0,24}\(?\d{3}\)?[\s.-]?\d{3}/],
  [2, /(?<![a-z])(?:click (?:here|the link|this link|link)|link in (?:my )?(?:bio|profile)|haz clic(?: aqui)?|da(?:le)? clic|link en (?:mi )?(?:bio|perfil)|swipe up)(?![a-z])/],
  [2, /(?<![a-z])(?:follow (?:me|us)|sigueme|siguenos) (?:on|en|at) [a-z]+/],
  [3, /(?<![a-z])(?:subscribe to my|like and subscribe|suscribete a mi|sub(?:scribe)? ?4 ?sub|sub to my|sub back|follow (?:4|for) follow|f4f|sigueme y te sigo|get verified on)(?![a-z])/],
  [2, /(?<![a-z])(?:telegram|whatsapp|signal|wechat)(?![a-z]):? ?(?:@|me|us|\+|group|channel|grupo|\d)/],
  [1, /(?<![a-z])(?:better|mejor) (?:than|que) (?:this|esta) (?:one|app|site)|(?<![a-z])(?:download|descarga(?:la)?) (?:it |now |here )?(?:at|en|from|now|aqui)(?![a-z])/],
  [1, /\${3,}|!{3,}.*(?:\$|free|gratis|sale)|(?:free|gratis|sale|now)!{2,}/],
  [2, /(?<![a-z])(?:daily|premium|vip) (?:signals|picks|tips)(?![a-z])/],
];

function advertising(v: Views, links: readonly FoundLink[], kind: ModKind): Hit | null {
  let best = { points: 0, found: "" };
  for (const text of v.words) {
    let points = 0;
    const found: string[] = [];
    for (const [n, re] of SALES) {
      const m = re.exec(text);
      if (!m) continue;
      points += n;
      found.push(m[0].trim());
    }
    if (points > best.points) best = { points, found: found.slice(0, 3).join(", ") };
  }
  const shady = links.find((l) => l.trust === "shady");
  if (best.points > 0 && shady) best.points += 2;
  else if (best.points > 0 && links.some((l) => l.trust === "unknown")) best.points += 1;
  if (kind === "name" && links.length && !best.points) return { reason: "spam", sure: true, found: links[0]!.link };
  if (best.points >= 3) return { reason: "spam", sure: true, found: best.found };
  if (best.points === 2) return { reason: "spam", sure: false, found: best.found };
  return null;
}

/* ─── Phone numbers and addresses ──────────────────────────────────────── */

/** How a phone number's digits are grouped, in the US, Canada and Mexico. */
const PHONE_GROUPS = [[3, 3, 4], [3, 7], [10], [2, 4, 4], [1, 3, 3, 4], [1, 10], [11], [2, 2, 4, 4], [2, 3, 3, 4], [2, 10], [12]];
const AREA = /^[2-9]\d{2}[2-9]\d{6}$/;
const MEXICO = /^(?:33|55|56|81)\d{8}$|^[2-9]\d{9}$/;
const TOLL_FREE = /^1?8(?:00|33|44|55|66|77|88)/;
const DIGIT_WORD = "(?:zero|oh|one|two|three|four|five|six|seven|eight|nine|cero|uno|dos|tres|cuatro|cinco|seis|siete|ocho|nueve)";
const SPELLED = new RegExp(`(?<![a-z])${DIGIT_WORD}(?:[\\s,.\\-]+${DIGIT_WORD}){6,}(?![a-z])`);
const COUNTING = /one[\s,.-]+two[\s,.-]+three[\s,.-]+four[\s,.-]+five|uno[\s,.-]+dos[\s,.-]+tres[\s,.-]+cuatro/;

export interface Span {
  from: number;
  to: number;
}

/** Phone numbers in the text as written, not the toll-free ones. */
export function phonesIn(text: string): Span[] {
  const out: Span[] = [];
  for (const run of text.matchAll(/[+(]{0,2}\d[\d\s.\-()\u2010-\u2015]*\d/g)) {
    const groups = [...run[0].matchAll(/\d+/g)].map((g) => ({ digits: g[0], from: run.index + g.index, to: run.index + g.index + g[0].length }));
    for (let i = 0; i < groups.length; i++) {
      // One digit at a time: "4 0 5 5 5 5 0 1 9 9".
      const single = groups.slice(i, i + 10);
      const spelled = single.length === 10 && single.every((g) => g.digits.length === 1) && (groups[i - 1]?.digits.length ?? 0) !== 1;
      const shape = spelled ? single.map(() => 1) : PHONE_GROUPS.find((p) => p.length <= groups.length - i && p.every((n, k) => groups[i + k]!.digits.length === n));
      if (!shape) continue;
      const parts = groups.slice(i, i + shape.length);
      const between = parts.slice(1).map((g, k) => text.slice(parts[k]!.to, g.from));
      if (!spelled && between.some((b) => b.length > 3)) continue;
      // 35.2226 is a place, not a number to call: dots only as in 405.555.0142.
      if (between.some((b) => b === ".") && !between.every((b) => b === ".")) continue;
      const digits = parts.map((g) => g.digits).join("");
      const national = digits.length > 10 ? digits.replace(/^(?:1|52)(?=\d{10}$)/, "") : digits;
      if (national.length !== 10 || !(AREA.test(national) || (MEXICO.test(national) && (digits.length > 10 || shape[0] === 2)))) continue;
      if (TOLL_FREE.test(national)) continue;
      const before = text.slice(0, parts[0]!.from);
      const lead = /(?:\+|\(|\+\()$/.exec(before)?.[0].length ?? 0;
      out.push({ from: parts[0]!.from - lead, to: parts.at(-1)!.to });
      i += shape.length - 1;
    }
  }
  return out;
}

const EMAIL = /[\w.+-]+@[\w-]+(?:\.[\w-]+)*\.[a-z]{2,}/gi;
/** Email addresses in the text as written, not an office's. */
const emailsIn = (text: string): Span[] => [...text.matchAll(EMAIL)].filter((m) => !PUBLIC_TLD.test(m[0].toLowerCase())).map((m) => ({ from: m.index, to: m.index + m[0].length }));

/** Numbers for everyone: shelters, utilities, the authorities. */
const PUBLIC_NUMBER = /(?<![a-z])(?:shelters?|red cross|salvation army|power company|electric (?:co-?op|company)|utility|utilities|emergency management|sheriff|police|fire (?:dept|department|station)|hotline|help ?line|county|city hall|city of|hospital|animal control|road conditions|511|211|collection center|donation center|refugios?|albergues?|centros? de acopio|dif|cruz roja|proteccion civil|cfe|bomberos|policia|ayuntamiento|municipio|municipal|hospital)(?![a-z])/;
const PERSONAL = /(?<![a-z])(?:his|her|my ex|ex(?:'s)?|cousin|neighbou?r|this guy|that guy|liar|su (?:numero|celular|cel|telefono)|mi ex|vecin[oa]|marcale|marquenle)(?![a-z])/;

const STREET = "(?:street|st|avenue|ave|road|rd|lane|ln|drive|dr|court|ct|circle|cir|boulevard|blvd|way|place|pl|terrace|trail|trl|highway|hwy|parkway|pkwy|loop)";
/** Someone else's home, said to be that ("the shelter is at 500 N Main" isn't). In the text as written, any case. */
const HOME_EN = new RegExp(`(?<!\\bI |\\bwe )\\b(?:lives?|living|stays?|resides?) (?:at|on|in)\\s+(?:the\\s+)?(\\d{1,6}\\s+(?:[NSEW]\\.?\\s+)?[A-Za-z0-9.' ]{1,30}?\\b${STREET}\\b\\.?)|\\b(?:his|her|their|home|house)(?:\\s+home)?\\s+address(?:\\s+is|:|\\s+=)?\\s+(\\d{1,6}\\s+[A-Za-z0-9.' ]{2,30})`, "i");
const HOME_ES = /(?<!\bno )\bvive(?:n)?\s+(?:en|sobre)\s+((?:la\s+|el\s+)?(?:calle\s+|avenida\s+|av\.?\s+|privada\s+|calzada\s+)?[\p{L}.' ]{2,40}?\s+#?\d{1,5})\b|\b(?:su|la)\s+(?:direcci[oó]n|domicilio)\s+(?:es|:)\s*([\p{L}.' ]{3,40}?\s+#?\d{1,5})\b/iu;

/** In a comment: "her house, 55 Pine Rd". In a report that may be where the damage is. */
const HOUSE = new RegExp(`\\b(?:his|her|their)\\s+(?:house|place|home|apartment|trailer)(?:\\s+is)?(?:\\s+at|\\s+on|[,:])?\\s+(\\d{1,6}\\s+(?:[NSEW]\\.?\\s+)?[A-Za-z0-9.' ]{1,30}?\\b${STREET}\\b\\.?)`, "i");

function homeIn(text: string, kind: ModKind): Span | null {
  for (const re of kind === "comment" ? [HOME_EN, HOME_ES, HOUSE] : [HOME_EN, HOME_ES]) {
    const m = re.exec(text);
    const where = m?.[1] ?? m?.[2];
    if (m && where) {
      const from = m.index + m[0].lastIndexOf(where);
      return { from, to: from + where.length };
    }
  }
  return null;
}

const NOTES = {
  contact: { en: "[contact removed]", es: "[contacto quitado]" },
  address: { en: "[address removed]", es: "[dirección quitada]" },
};
const cut = (text: string, spans: readonly Span[], note: string) => spans.toSorted((a, b) => b.from - a.from).reduce((t, s) => t.slice(0, s.from) + note + t.slice(s.to), text);

/* ─── The verdict ──────────────────────────────────────────────────────── */

interface Views {
  plain: string;
  /** The text read every way, for word patterns. */
  words: string[];
}
function read(text: string, kind: ModKind): Views {
  // One line, one space between words, no punctuation glued on.
  const flat = (s: string) => s.replace(/[\t\r\n]+/g, " ").replace(/ {2,}/g, " ");
  const p = plain(text);
  const spaced = unspaced(p);
  const all = [p, unleet(p), spaced, unleet(spaced), dense(p), dense(unleet(p))];
  if (kind === "name") {
    const words = plain(nameWords(text));
    all.push(words, unleet(words), unleet(p).replace(/[_\-.]+/g, " "));
  }
  return { plain: p, words: [...new Set(all.map(flat))] };
}

export function judge(draft: Draft): Verdict {
  const { text, kind } = draft;
  const danger = kind !== "name" && kind !== "bio" && soundsLikeDanger(text);
  const verdict = (hit: Hit | null, posted = text, removed: Verdict["removed"] = null): Verdict => ({
    action: !hit ? "post" : hit.sure && !hazard && !danger ? "refuse" : "hold",
    reason: hit?.reason ?? null,
    found: hit?.found.slice(0, 120) ?? null,
    text: posted,
    removed,
    danger,
  });
  const hazard = kind === "report" && !!draft.category && HAZARDS.has(draft.category);
  const v = read(text, kind);
  const links = linksIn(text);

  const worst = slur(v, kind) ?? threat(v) ?? sexual(v, kind) ?? insult(v) ?? advertising(v, links, kind);
  if (worst) return verdict(worst);

  const strange = links.find((l) => l.trust === "shady") ?? (draft.newAccount ? links.find((l) => l.trust === "unknown") : undefined);
  if (strange) return verdict({ reason: "link", sure: false, found: strange.link });

  // Someone calling for help may say where they are and how to reach them. A bio is about its writer.
  if (danger || kind === "bio") return verdict(null);
  const es = looksSpanish(text) ? "es" : "en";
  const phones = [...phonesIn(text), ...emailsIn(text)];
  const spelled = phones.length ? null : (v.words.map((w) => SPELLED.exec(w)?.[0]).find((s) => s && !COUNTING.test(s)) ?? null);
  const everyones = PUBLIC_NUMBER.test(v.plain) && !PERSONAL.test(v.plain);
  if ((phones.length || spelled) && !everyones) {
    const found = spelled ?? text.slice(phones[0]!.from, phones[0]!.to);
    if (!hazard) return verdict({ reason: "contact", sure: true, found });
    if (spelled) return verdict({ reason: "contact", sure: false, found });
    return verdict(null, cut(text, phones, NOTES.contact[es]), "contact");
  }
  const home = homeIn(text, kind);
  if (home) {
    const found = text.slice(home.from, home.to);
    if (!hazard) return verdict({ reason: "address", sure: true, found });
    return verdict(null, cut(text, [home], NOTES.address[es]), "address");
  }
  return verdict(null);
}
