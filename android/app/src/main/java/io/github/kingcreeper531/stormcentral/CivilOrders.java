package io.github.kingcreeper531.stormcentral;

import org.json.JSONObject;

import java.util.Locale;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Whether a "Civil Emergency Message" or a "Local Area Emergency" orders people to leave or to take shelter, which their names
 * don't say. The page has the same in src/lib/civil-orders.ts, where every pattern is explained; civil-orders-checks.json holds
 * both to the same answers: a change goes into all three.
 */
final class CivilOrders {

    enum Is { ORDERED, LEAVE, SHELTER, LIFTED }

    final Is is;
    /** The sentence that says so. */
    final String says;

    private CivilOrders(Is is, String says) {
        this.is = is;
        this.says = says;
    }

    // The same as there, one for one.
    private static final Pattern TEST = Pattern.compile("(?i)\\b(?:this is (?:only )?an? (?:test|drill|exercise)|test (?:only|message|shelter|ev[ae]c)|sent in error)\\b");
    private static final Pattern LIFTED = Pattern.compile("(?i)\\b(?:lifted|rescinded|revoked|cancel+(?:ed|s)|withdrawn|terminated|ceased|discontinued|downgraded|expired|reduced to (?:a )?voluntary|allowed to expire|(?:evacuations?|shelter.in.place|orders?|request)(?: to [^,]{0,60})? (?:(?:has |have )?ended|(?:is|are) (?:now )?over)|no longer (?:in effect|necessary|needed|need|recommended|required|requested|asked|advised|have to|under (?:an? |the |any )?(?:\\w+ )?(?:ev[ae]c|shelter|order))|(?:may|can|(?:are|being) (?:now )?allowed(?: now allowed)? to) (?:now |safely )*return|safe to (?:return|re-?enter)|(?:issued|an) all.clear|all.clear (?:has|in|for))\\b");
    private static final Pattern UNTIL = Pattern.compile("(?i)^(.*?)\\b(?:until|till|when|once(?! again| more)|before|unless)\\b[^,]*$");
    private static final Pattern TELLS = Pattern.compile("(?i)^\\W*$|^\\W*(?:please |mandatory )?(?:shelter|stay|remain|ev[ae]cuat\\w+)\\b(?! (?:orders?|in place (?:orders?|warning)))|\\b(?:must|should|may|can|cannot|will|do|does|is|are|remains?|stays?|continues?|need)\\b");
    private static final Pattern WHICH = Pattern.compile("(?i)\\b(?:that|which|who)\\b.*$");
    private static final Pattern NOT_LIFTED = Pattern.compile("(?i)(?:\\bnot|n['\u2019]t|\\bnever|\\bcannot)\\b[^,]{0,20}\\b(?:lifted|rescinded|revoked|cancel+ed|withdrawn|terminated|safe to|expired|ended|allowed|return)\\b|\\b(?:may|could|might|will|to) (?:\\w+ )?be (?:lifted|rescinded|cancel+ed)\\b");
    private static final Pattern EXCEPT = Pattern.compile("(?i)\\bexcept(?:ing|ion)?\\b(?! (?:as|that)\\b)|\\bexcluding\\b|\\bbut not (?!all|every)|\\ball but\\b|\\bother than\\b");
    private static final Pattern NO_EXCEPT = Pattern.compile("(?i)\\bwithout exception\\b");
    private static final Pattern RETURN = Pattern.compile("(?i)\\breturn\\b");
    private static final Pattern OF_AN_ORDER = Pattern.compile("(?i)ev[ae]c|shelter|all.clear");
    private static final Pattern NOT = Pattern.compile("(?i)\\b(?:no|not|never)\\b[^,]{0,30}\\b(?:ev[ae]c(?!uee)\\w*\\b(?! you)|mandatory|shelter)|\\bnot yet\\b|\\b(?:ev[ae]c(?!uee)\\w*|shelter.in.place)\\b[^,]{0,70}\\b(?:has|have|had|is|are|was|were|will) ?(?:not|n['\u2019]t)\\b (?:\\w+ ){0,4}?(?:ordered|issued|required|mandatory|necessary|needed|called|declared|announced|initiated|implemented|in (?:effect|place|force))\\b|\\bev[ae]c\\w*(?: orders?)? does(?: not|n['\u2019]t) apply\\b|\\b(?:rumou?rs?|false|untrue|disregard|denied|in error|mistake)\\b|\\b(?:do|does|are|is|need)n['\u2019]t\\b[^,]{0,30}\\bev[ae]c(?!uee)\\w*\\b(?! you)");
    private static final Pattern NOBODY = Pattern.compile("(?i)\\b(?:no one|nobody|neither)\\b");
    private static final Pattern LATER = Pattern.compile("(?i)\\bpre.?ev[ae]c|\\b(?:heed|any) (?:any )?ev[ae]c|\\bwill (?:receive|be able|be sent|be issued)\\b|\\breduc(?:ing|ed)\\b|\\bif (?:(?:an?|the|any) (?:\\w+ )?ev[ae]cuation(?: orders?| notice)? (?:is|was|were|has|becomes|occurs)|you (?:need|must|require|choose|decide|have (?!not ev)|are (?:told|asked|ordered))|asked|told|urged|ordered|necessary|needed|requested|conditions|threatened|flooding|flash flooding|ev[ae]cuation|water levels)|\\bwarnings? (?:is|are) issued|\\b(?:prepared?|ready|set|preparing) (?:to|for)\\b|\\bbe (?:prepared|ready|set)\\b|\\bget ready\\b|\\bpossib(?:le|ility)|\\bpotential|\\b(?:may|might|could) (?:have to|need)\\b|\\bmay (?:be|become|include)|\\bshould (?:an? |the |any |mandatory )+ev[ae]cuations?\\b|\\bif (?:\\w+ ){1,3}must\\b|\\bin case\\b|\\bbecomes (?:nec|mandatory)|\\b(?:if|should|may|could|might|will|when)\\b[^,]*\\bbecome (?:nec|mandatory)|\\b(?:when|once|in the event)\\b (?:\\w+ ){0,2}ev[ae]cuation orders? (?:is|are|has)\\b|\\b(?:may|could|might) (?:be )?(?:order|issue|follow)|\\b(?:consider(?:ing|ed)?|under consideration|discussing|decide|decision)\\b[^,]{0,30}\\bev[ae]c|\\bev[ae]c\\w*(?: orders?)? (?:is|are|could|may|might) (?:\\w+ )?(?:likely|expected|considered|consideration|come)\\b|\\b(?:could|might) be (?:asked|told|ordered|advised|required)\\b|\\b(?:standby|stand by|drill|if they need|when issued)\\b|\\bwhen to ev[ae]c|\\bknow your\\b|\\border information\\b|\\b(?:follow|obey|comply with|ignor(?:e|es|ing)|listen for|watch for|alert for|including)\\b[^,]{0,20}\\bev[ae]cuation orders?\\b|\\bif (?:there is an? (?:strong )?(?:gas|chemical)? ?(?:smell|odor)|you (?:smell|feel|detect))|\\bstage 1|\\blevel (?:1|2|one|two)\\b|\\bwarning only|\\bfuture|\\bplan to|\\bunless you are fleeing");
    private static final Pattern MILD = Pattern.compile("(?i)\\bvoluntar|\\bvolunteer to|\\bev[ae]cuation (?:advisory|warning|watch)\\b|\\brecommend|\\bsuggest|\\bencourage");
    private static final Pattern RECOMMENDED = Pattern.compile("(?i)\\brecommend(?:s|ed|ing)?\\b(?! (?:against|not))[^,]{0,140}\\bev[ae]cuate\\b|\\brecommend(?:s|ed|ing)? (?:that |the |an |a |immediate |all |residents |to |people |you )*ev[ae]c|\\bev[ae]cuations? (?:is |are |has been |have been |was )?(?:being )?(?:strongly |highly )?recommended\\b");
    private static final Pattern STANDS = Pattern.compile("(?i)\\b(?:remain(?:s|ing)?|still|continues?|stays?)\\b[^,]{0,30}\\b(?:in effect|in place|in force|ev[ae]cuated|sheltered)\\b|\\bev[ae]cuation (?:orders? )?(?:continues?|remains?|stands?)\\b");
    private static final Pattern AN_ORDER = Pattern.compile("(?i)ev[ae]c|shelter.in.place|sheltered");
    private static final Pattern ON_ALERT = Pattern.compile("(?i)\\bon (?:the )?alert\\b");
    private static final Pattern AWAY = Pattern.compile("(?i)\\bavoid\\b[^,]*\\bbeing ev[ae]c|\\bhide or\\b|\\bcall 9");
    private static final Pattern ONE_BUILDING = Pattern.compile("(?i)^(?:(?!(?:near|around|of|along|within|on|behind|by|from|south|north|east|west|residents|people|everyone|homes)\\b)[\\w'\u2019-]+ ){0,6}(?:schools?|hospital|buildings?|nursing home|hotel|motel|jail|store|mall|plant|airport|terminal)\\b[^,]{0,40}\\bbeing ev[ae]c");
    private static final Pattern REASON = Pattern.compile("(?i)((?:ev[ae]c|shelter).*?)\\b(?:due to|because of)\\b.*$");
    private static final Pattern MANDATORY = Pattern.compile("(?i)\\bmandatory ev[ae]c");
    private static final Pattern ORDERED = Pattern.compile("(?i)\\bev[ae]cuations? (?:now )?ordered\\b|\\bmandatory ev[ae]c(?!uee)|ev[ae]cuation (?:order )?is mandatory|\\bmandat(?:es|ed|ing) (?:an? |the )?ev[ae]c|\\bev[ae]c\\w* orders?\\b|\\border(?:s|ed|ing)?\\b[^,]{0,60}\\bev[ae]c(?!uee)|\\bev[ae]c(?!uee)\\w*\\b[^,]{0,60}\\b(?:is|are|was|were|been) (?:hereby |being )?ordered|\\blevel (?:3|three) ev[ae]c|\\bgo (?:stage|now)\\b|\\bmust (?:now |immediately )?(?:ev[ae]cuate|leave (?!the roads|the area clear))|\\b(?:(?:issu(?:ed|es|ing)|under) an? (?:immediate )?ev[ae]cuation|issued ev[ae]cuations)(?! (?:adv|warn|wat|alert))|\\bev[ae]cuation\\b.{0,120}\\bis being issued");
    private static final Pattern LEAVE = Pattern.compile("(?i)\\bev[ae]cuations? (?:has |have |is |are |was |were )?(?:been |now |currently )*(?:in progress|begun|put (?:in|into) place|occurring|occuring)\\b|\\brequest(?:s|ed|ing)? (?:the |an )?(?:immediate )?ev[ae]cuation\\b|\\bto ev[ae]cuated\\b|\\bnot (?:already )?ev[ae]cuated,? (?:please )?do so (?:now|immediately)|\\bev[ae]cuation notice\\b|\\bev[ae]c(?!uee)\\w* (?:\\w+ ){0,6}(?:immediately|now)\\b|\\b(?:immediate|emergency) ev[ae]c(?!uee)|\\bimmediately (?:ev[ae]cuate|leave)|\\bleave (?:\\w+ ){0,8}(?:immediately|now)\\b|\\byou need to leave\\b|\\b(?:asks?|asked|asking|advised|advising|urged?|urging|requested|requesting|requests?|told|notified|instructed|should|need(?:s|ed)?|necessary|are|please|area|now)\\b.*\\bev[ae]cuate\\b|^\\W*(?:please )?ev[ae]cuate\\b|\\burg(?:e|es|ing) the ev[ae]c|\\brequested (?:the|an) (?:immediate )?ev[ae]c|\\bev[ae]cuation requested by|\\b(?:continue|implementing|implemented|begin) (?:the |an? )?(?:precautionary |immediate )?ev[ae]c|\\b(?:need|requested|asked|told|advised|urged) to leave\\b|\\bto leave their homes\\b|, ev[ae]cuate (?:the |areas|all|to )|\\b(?:is|are) (?:also |now |currently )?(?:being ev[ae]cuated|ev[ae]cuating (?:the |all |some )?(?:residents|people|homes|houses|area|town))\\b|\\bev[ae]cuation of [^,]{0,80}\\bis underway|\\bev[ae]cuation zone is\\b|\\bremain ev[ae]cuated|\\bev[ae]cuations?\\b[^,]{0,80}\\b(?:remains?|still|is|are) in (?:effect|place|force)\\b");
    private static final Pattern HIGHER = Pattern.compile("(?i)\\b(?:move|moving|get|go|seek|to)\\b (?:\\w+ ){0,3}higher ground\\b(?! if)");
    private static final Pattern PRESSING = Pattern.compile("(?i)\\b(?:immediate(?:ly)?|now|should|must|advis\\w+|asked|urge\\w*|move|moving)\\b");
    private static final Pattern SHELTER = Pattern.compile("(?i)\\bremain sheltered\\b|\\b(?:need|continue|asked|told|advised|should)\\b[^,]{0,20}\\bshelter indoors\\b|\\bshelter.in.place\\b|\\b(?:take|seek) (?:immediate )?(?:shelter|cover)\\b|\\b(?:stay|remain|go|get) (?:indoors|inside)\\b");
    private static final Pattern NO_SHELTER = Pattern.compile("(?i)\\bstay.(?:at.)?home\\b|\\bstay off the road|\\bshelter (?:information|locations?|is open|has been|for)|\\bshelter at (?!home|once)|\\blast seen");
    private static final Pattern UNLESS = Pattern.compile("(?i)\\bunless\\b[^,]*$");
    private static final Pattern NONE_AND = Pattern.compile("(?i)\\bno ev[ae]cuations?\\b[^,]{0,40}?\\b(?:and|but) (?=(?:it is|people|residents|citizens|everyone|persons|those|you)\\b(?![^,]*\\b(?:rumou?rs?|disregard|not)\\b))");
    private static final Pattern NOT_WAIT = Pattern.compile("(?i)\\bnot (?:delay|hesitate|wait to)\\b");
    private static final Pattern DO_SO = Pattern.compile("(?i)\\bnot (?:already )?ev[ae]cuated,? (?:please )?do so");
    private static final Pattern VOLUNTARY = Pattern.compile("(?i)\\bvoluntar");
    private static final Pattern VOLUNTARY_ORDER = Pattern.compile("(?i)\\bvoluntary\\W+(?:repeat\\W+voluntary\\W+)?ev[ae]c\\w* orders?\\b");
    private static final Pattern SAYS_MANDATORY = Pattern.compile("(?i)\\bmandatory\\b");
    private static final Pattern PREVIOUSLY = Pattern.compile("(?i)\\bpreviously\\b");
    private static final Pattern ORDER = Pattern.compile("(?i)order");
    private static final Pattern CLAUSES = Pattern.compile("(?i), | (?:and|but|however|although|while|as) ");
    private static final Pattern IF = Pattern.compile("(?i)^\\W*(?:if|when|once|should|in case|in the event|unless)\\b");
    private static final Pattern MUST = Pattern.compile("(?i)\\b(?:must|(?:is|are) (?:\\w+ )?ordered to) (?:\\w+ ){0,2}(?:ev[ae]cuate|leave (?:now|immediately))\\b|\\bev[ae]cuations?\\b(?: orders?)?(?: [^,]{0,60})? (?:(?:has|have) been|is|are) (?:\\w+ )?(?:ordered|declared)\\b|\\b(?:mandatory ev[ae]cuations?|ev[ae]cuation orders?)\\b(?: [^,]{0,60})? (?:is|are) (?:\\w+ )?in effect\\b|\\b(?:has|have) ordered (?:an? |the )?(?:\\w+ )?ev[ae]cuation\\b");
    private static final Pattern ONLY_IF = Pattern.compile("(?i)\\b(?:if|when|once|whether|should|unless|in case|event|plan|will|may (?:be|have)|might|could|prepared?|ready)\\b");
    private static final Pattern ASKED = Pattern.compile("(?i)\\b(?:should|need to|(?:asked|told|urged|advised) to) (?:\\w+ ){0,2}ev[ae]cuate\\b|^\\W*ev[ae]cuate (?:now|immediately)\\b");
    private static final Pattern INSIDE = Pattern.compile("(?i)\\b(?:must|should|need to|(?:asked|told|urged|advised|ordered) to) (?:\\w+ ){0,2}(?:shelter.in.place|(?:stay|remain) (?:indoors|inside))\\b");
    private static final Pattern GOES_ON = Pattern.compile("(?i)^\\W*(?:it )?(?:still |remains?\\b|continues?\\b)");
    private static final Pattern SAYS = Pattern.compile("(?i)\\b(?:is|are|was|has|have|been|be|must|should|now|for|of|in|ordered|issued|remains?|continues?)\\b");
    private static final Pattern TITLE = Pattern.compile("(?i)^(?:(?:mandatory|immediate|emergency|ev[ae]cuation|shelter.in.place|orders?|warning|notice|update)\\b\\W*)+$");
    private static final Pattern SENTENCES = Pattern.compile("[.!?:](?=\\s|$|[A-Z])| \\* ");

    /** What it orders, or that it takes an order back; null for neither, and for any other alert. */
    static CivilOrders in(JSONObject props) {
        String event = WarningRules.str(props, "event");
        if (!event.equals("Civil Emergency Message") && !event.equals("Local Area Emergency")) return null;
        String headline = WarningRules.param(props, "NWSheadline");
        // A push message has only one headline, and it's this one.
        String text = headline + ". " + WarningRules.str(props, "description");
        if (has(TEST, text)) return null;
        String[] said = new String[Is.values().length], titles = new String[said.length];
        boolean voluntary = false, stands = false;
        text = text.replaceAll("\\s+", " ").replaceAll("(?i)mandat0ry", "mandatory").replaceAll(" ?(?:\\.{2,}|\u2026) ?", " , ").replaceAll("(?i) , (?=the following (?:\\w+ )?message)", ". ").replaceAll("\\b([A-Z])\\.(?=[A-Z]\\b)", "$1")
                .replaceAll("(?i)\\bUS\\. (?=\\d|H(?:igh)?wa?y|Route|Rte)", "US ").replaceAll("(?i)(\\b(?:of|for|from|in|to|and|near|at)|,) St\\. ", "$1 St ");
        for (String part : SENTENCES.split(text)) {
            String whole = part.replace(" ,", ",").replaceAll("^[\\s,]+|[\\s,]+$", "");
            if (whole.isEmpty()) continue;
            String s = without(NONE_AND, whole), told = without(UNLESS, s);
            boolean mandatory = has(SAYS_MANDATORY, s), not = no(s), must = false, asked = false, inside = false;
            if (has(VOLUNTARY, s) && (not || !mandatory)) voluntary = true;
            String[] clauses = CLAUSES.split(s, -1);
            // Of its statements those that hold by themselves: no "not", no "if", nothing lifted.
            for (String c : clauses) {
                if (has(IF, s) || no(c) || has(LIFTED, c) || has(MILD, c)) continue;
                // "Due to a possible dam failure an evacuation has been ordered": what is possible isn't the order.
                must |= has(MUST, c) && !has(ONLY_IF, c);
                asked |= has(ASKED, c) && !has(LATER, c) && !has(ON_ALERT, c);
                inside |= has(INSIDE, c);
            }
            Matcher until = UNTIL.matcher(s);
            String open = until.find() && has(TELLS, without(WHICH, until.group(1))) ? until.group(1) : s;
            if (has(LIFTED, open) && !has(NOT_LIFTED, s)) {
                // An exception to something else that is lifted, or to roads that are open, is none here.
                String but = "";
                boolean goesOn = false;
                for (int i = clauses.length - 1; i >= 0; i--) {
                    Matcher except = EXCEPT.matcher(clauses[i]);
                    if (except.find() && !has(NO_EXCEPT, clauses[i])) but = except.start() >= 3 ? clauses[i].substring(0, except.start()) : i > 0 ? clauses[i - 1] : "";
                    goesOn |= !has(VOLUNTARY, clauses[i]) && ((has(STANDS, clauses[i]) && has(AN_ORDER, clauses[i])) || has(GOES_ON, clauses[i]));
                }
                if (must) {
                    say(Is.ORDERED, s, said, titles);
                } else if (asked || (has(LIFTED, but) && (has(AN_ORDER, but) || (has(RETURN, but) && has(OF_AN_ORDER, text))))) {
                    say(Is.LEAVE, s, said, titles);
                } else if (goesOn) {
                    stands = true;
                    say(s.toLowerCase(Locale.US).contains("shelter") ? Is.SHELTER : mandatory ? Is.ORDERED : Is.LEAVE, s, said, titles);
                } else if (inside) {
                    say(Is.SHELTER, s, said, titles);
                } else if (has(OF_AN_ORDER, s)) {
                    say(Is.LIFTED, s, said, titles);
                }
                continue;
            }
            if (has(STANDS, s) && has(AN_ORDER, s)) stands = true;
            if (must) {
                say(Is.ORDERED, s, said, titles);
            } else if (((not || has(NOBODY, s) || has(ON_ALERT, s) || has(LATER, REASON.matcher(s).replaceFirst("$1"))) && !(has(MANDATORY, s) && has(PREVIOUSLY, s))) || has(AWAY, s) || has(ONE_BUILDING, s)) {
                if (asked) say(Is.LEAVE, s, said, titles);
            } else if (has(ORDERED, told) && (!has(MILD, s) || mandatory || (has(ORDER, s) && !has(VOLUNTARY_ORDER, s)))) {
                say(has(IF, s) ? Is.LEAVE : Is.ORDERED, s, said, titles);
            } else if (has(MILD, s) && (has(VOLUNTARY, s) || !has(RECOMMENDED, s))) {
                continue;
            } else if (has(LEAVE, told) || has(RECOMMENDED, told) || (has(HIGHER, told) && has(PRESSING, told))) {
                say(Is.LEAVE, whole, said, titles);
            } else if (has(SHELTER, told) && !has(NO_SHELTER, s)) {
                say(Is.SHELTER, whole, said, titles);
            }
        }
        if (said[Is.LIFTED.ordinal()] != null && said[Is.ORDERED.ordinal()] != null && !has(SAYS, said[Is.ORDERED.ordinal()])) said[Is.ORDERED.ordinal()] = null;
        if (said[Is.LIFTED.ordinal()] == null) {
            for (Is is : new Is[] {Is.ORDERED, Is.LEAVE, Is.SHELTER}) {
                int i = is.ordinal();
                if (said[i] == null && !(is == Is.LEAVE && said[Is.SHELTER.ordinal()] != null)) said[i] = titles[i];
            }
        }
        if (voluntary) said[Is.LEAVE.ordinal()] = null;
        if (stands) said[Is.LIFTED.ordinal()] = null;
        for (Is is : Is.values()) if (said[is.ordinal()] != null) return new CivilOrders(is, said[is.ordinal()]);
        return null;
    }

    /** The first, but a few words of a headline only where no sentence says it, and nothing but its name only where nothing else does. */
    private static void say(Is is, String s, String[] said, String[] titles) {
        int i = is.ordinal(), had = said[i] == null ? 0 : said[i].length();
        if (is != Is.LIFTED && has(TITLE, s)) {
            if (titles[i] == null) titles[i] = s;
        } else if (had < 40 && s.length() > had) {
            said[i] = s;
        }
    }

    private static boolean no(String c) {
        return has(NOT, without(NOT_WAIT, c)) && !has(DO_SO, c);
    }

    private static String without(Pattern p, String s) {
        return p.matcher(s).replaceAll("");
    }

    /** Whether it's an order now, not one taken back (isOrdered there). */
    static boolean ordered(JSONObject props) {
        CivilOrders order = in(props);
        return order != null && order.is != Is.LIFTED;
    }

    private static boolean has(Pattern p, String s) {
        return p.matcher(s).find();
    }
}
