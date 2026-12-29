package io.github.kingcreeper531.stormcentral;

import org.json.JSONObject;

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
    private static final Pattern LIFTED = Pattern.compile("(?i)\\b(?:lifted|rescinded|revoked|cancel+ed|withdrawn|terminated|ceased|discontinued|downgraded|expired|allowed to expire|(?:evacuation|shelter.in.place|order) (?:has ended|is (?:now )?over)|no longer (?:in effect|necessary|needed|need|recommended|required|requested|asked|have to|under (?:an? |the |any )?(?:\\w+ )?(?:ev[ae]c|shelter|order))|(?:may|can|(?:are|being) (?:now )?allowed(?: now allowed)? to) (?:now |safely )*return|safe to (?:return|re-?enter)|(?:issued|an) all.clear|all.clear (?:has|in|for))\\b");
    private static final Pattern UNTIL = Pattern.compile("(?i)\\b(?:until|till|when|once|before|unless)\\b[^,]*$");
    private static final Pattern NOT_LIFTED = Pattern.compile("(?i)(?:\\bnot|n['\u2019]t|\\bnever)\\b[^,]{0,20}\\b(?:lifted|rescinded|revoked|cancel+ed|withdrawn|terminated|safe to|expired|ended|allowed|return)\\b");
    private static final Pattern STILL_TOLD = Pattern.compile("(?i)\\b(?:must|should|need to|have to|(?:is|are) (?:now |being )?(?:asked|told|urged|advised|ordered|requested|required) to)\\b[^,]{0,40}\\b(?:ev[ae]cuate|leave|shelter)|\\b(?:mandatory )?ev[ae]cuation(?: order)? (?:is|remains) (?:now )?in effect\\b");
    private static final Pattern NO_LONGER = Pattern.compile("(?i)\\bno longer (?:need|have to|required|requested|asked)\\b[^,]*");
    private static final Pattern EXCEPT = Pattern.compile("(?i)\\bexcept(?:ing|ion)?\\b|\\bbut not\\b");
    private static final Pattern OF_AN_ORDER = Pattern.compile("(?i)ev[ae]c|shelter|all.clear");
    private static final Pattern NOT = Pattern.compile("(?i)\\b(?:no|not|never)\\b[^,]{0,30}\\b(?:ev[ae]c(?!uee)\\w*\\b(?! you)|mandatory|shelter)|\\b(?:no one|nobody|neither)\\b|\\bnot yet\\b|\\bev[ae]c\\w*(?: orders?| notices?)?\\b[^,]{0,20}\\b(?:has|have|had|is|are|was|were) ?(?:not|n['\u2019]t)\\b (?:\\w+ )?(?:ordered|issued|required|mandatory|necessary|needed|in (?:effect|place|force))\\b|\\b(?:do|does|are|is|need)n['\u2019]t\\b[^,]{0,30}\\bev[ae]c(?!uee)\\w*\\b(?! you)");
    private static final Pattern LATER = Pattern.compile("(?i)\\bpre.?ev[ae]c|\\b(?:heed|any) (?:any )?ev[ae]c|\\bwill (?:receive|be able|be sent|be issued)\\b|\\breduc(?:ing|ed)\\b|\\bif (?:(?:an?|the|any) (?:\\w+ )?ev[ae]cuation(?: orders?| notice)? (?:is|was|were|has|becomes|occurs)|you (?:need|must|require|choose|decide|have (?!not ev)|are (?:told|asked|ordered))|asked|told|urged|ordered|necessary|needed|requested|conditions|threatened|flooding|flash flooding|ev[ae]cuation|water levels)|\\bwarnings? (?:is|are) issued|\\b(?:prepared?|ready|set|preparing) (?:to|for)\\b|\\bbe (?:prepared|ready|set)\\b|\\bget ready\\b|\\bon (?:the )?alert\\b|\\bpossib(?:le|ility)|\\bpotential|\\bmay (?:be|become|include|need)|\\bin case\\b|\\bbecomes (?:nec|mandatory)|\\b(?:if|should|may|could|might|will|when)\\b[^,]*\\bbecome (?:nec|mandatory)|\\b(?:when|once|in the event)\\b (?:\\w+ ){0,2}ev[ae]cuation orders? (?:is|are|has)\\b|\\b(?:may|could|might) (?:be )?(?:order|issue|follow)|\\bconsidering\\b[^,]{0,30}\\bev[ae]c|\\bstage 1|\\blevel (?:1|2|one|two)\\b|\\bwarning only|\\bfuture|\\bplan to|\\bunless you are fleeing");
    private static final Pattern MILD = Pattern.compile("(?i)\\bvoluntar|\\bvolunteer to|\\bev[ae]cuation (?:advisory|warning|watch)\\b|\\brecommend|\\bsuggest|\\bencourage");
    private static final Pattern RECOMMENDED = Pattern.compile("(?i)\\brecommend(?:s|ed|ing)?\\b(?! (?:against|not))[^,]{0,140}\\bev[ae]cuate\\b|\\brecommend(?:s|ed|ing)? (?:that |the |an |a |immediate |all |residents |to |people |you )*ev[ae]c|\\bev[ae]cuations? (?:is |are |has been |have been |was )?(?:being )?(?:strongly |highly )?recommended\\b");
    private static final Pattern STANDS = Pattern.compile("(?i)\\b(?:remain(?:s|ing)?|still|continues?|stays?)\\b[^,]{0,30}\\b(?:in effect|in place|in force|ev[ae]cuated|sheltered)\\b|\\bev[ae]cuation (?:orders? )?(?:continues?|remains?|stands?)\\b");
    private static final Pattern AN_ORDER = Pattern.compile("(?i)ev[ae]c|shelter.in.place|sheltered");
    private static final Pattern ONE_BUILDING = Pattern.compile("(?i)\\b(?:school|hospital|building|nursing home|hotel|motel|jail|store|mall|plant|airport|terminal)\\b[^,]{0,40}\\bbeing ev[ae]c");
    private static final Pattern AWAY = Pattern.compile("(?i)\\bavoid\\b[^,]*\\bbeing ev[ae]c|\\bhide or\\b|\\bcall 9");
    private static final Pattern REASON = Pattern.compile("(?i)((?:ev[ae]c|shelter).*?)\\b(?:due to|because of)\\b.*$");
    private static final Pattern MANDATORY = Pattern.compile("(?i)\\bmandatory ev[ae]c");
    private static final Pattern ORDERED = Pattern.compile("(?i)\\bev[ae]cuations? (?:now )?ordered\\b|\\bmandatory ev[ae]c(?!uee)|ev[ae]cuation (?:order )?is mandatory|\\bmandat(?:es|ed|ing) (?:an? |the )?ev[ae]c|\\bev[ae]c\\w* orders?\\b|\\border(?:s|ed|ing)?\\b[^,]{0,60}\\bev[ae]c(?!uee)|\\bev[ae]c(?!uee)\\w*\\b[^,]{0,60}\\b(?:is|are|was|were|been) (?:hereby |being )?ordered|\\blevel (?:3|three) ev[ae]c|\\bgo (?:stage|now)\\b|\\bmust (?:now |immediately )?(?:ev[ae]cuate|leave (?!the roads|the area clear))|\\b(?:(?:issu(?:ed|es|ing)|under) an? (?:immediate )?ev[ae]cuation|issued ev[ae]cuations)(?! (?:adv|warn|wat|alert))|\\bev[ae]cuation\\b.{0,120}\\bis being issued");
    private static final Pattern LEAVE = Pattern.compile("(?i)\\bev[ae]cuations? (?:has |have |is |are |was |were )?(?:been |now |currently )*(?:in progress|begun|put (?:in|into) place|occurring|occuring)\\b|\\brequest(?:s|ed|ing)? (?:the |an )?(?:immediate )?ev[ae]cuation\\b|\\bto ev[ae]cuated\\b|\\bnot (?:already )?ev[ae]cuated,? (?:please )?do so (?:now|immediately)|\\bev[ae]cuation notice\\b|\\bev[ae]c(?!uee)\\w* (?:\\w+ ){0,6}(?:immediately|now)\\b|\\b(?:immediate|emergency) ev[ae]c(?!uee)|\\bimmediately (?:ev[ae]cuate|leave)|\\bleave (?:\\w+ ){0,8}(?:immediately|now)\\b|\\byou need to leave\\b|\\b(?:asks?|asked|asking|advised|advising|urged?|urging|requested|requesting|requests?|told|notified|instructed|should|need(?:s|ed)?|necessary|are|please|area|now)\\b.*\\bev[ae]cuate\\b|^\\W*(?:please )?ev[ae]cuate\\b|\\burg(?:e|es|ing) the ev[ae]c|\\brequested (?:the|an) (?:immediate )?ev[ae]c|\\bev[ae]cuation requested by|\\b(?:continue|implementing|implemented|begin) (?:the |an? )?(?:precautionary |immediate )?ev[ae]c|\\b(?:need|requested|asked|told|advised|urged) to leave\\b|\\bto leave their homes\\b|, ev[ae]cuate (?:the |areas|all|to )|\\b(?:is|are) (?:also |now |currently )?(?:being ev[ae]cuated|ev[ae]cuating (?:the |all |some )?(?:residents|people|homes|houses|area|town))\\b|\\bev[ae]cuation of [^,]{0,80}\\bis underway|\\bev[ae]cuation zone is\\b|\\bremain ev[ae]cuated|\\bev[ae]cuations?\\b[^,]{0,80}\\b(?:remains?|still|is|are) in (?:effect|place|force)\\b");
    private static final Pattern HIGHER = Pattern.compile("(?i)\\b(?:move|moving|get|go|seek|to)\\b (?:\\w+ ){0,3}higher ground\\b(?! if)");
    private static final Pattern PRESSING = Pattern.compile("(?i)\\b(?:immediate(?:ly)?|now|should|must|advis\\w+|asked|urge\\w*|move|moving)\\b");
    private static final Pattern SHELTER = Pattern.compile("(?i)\\bremain sheltered\\b|\\b(?:need|continue|asked|told|advised|should)\\b[^,]{0,20}\\bshelter indoors\\b|\\bshelter.in.place\\b|\\b(?:take|seek) (?:immediate )?(?:shelter|cover)\\b|\\b(?:stay|remain|go|get) (?:indoors|inside)\\b");
    private static final Pattern NO_SHELTER = Pattern.compile("(?i)\\bstay.(?:at.)?home\\b|\\bstay off the road|\\bshelter (?:information|locations?|is open|has been|for)|\\bshelter at (?!home|once)|\\blast seen");
    private static final Pattern UNLESS = Pattern.compile("(?i)\\bunless\\b[^,]*$");
    private static final Pattern NONE_AND = Pattern.compile("(?i)\\bno ev[ae]cuations?\\b[^,]{0,40}?\\b(?:and|but)\\b");
    private static final Pattern NOT_WAIT = Pattern.compile("(?i)\\bnot (?:delay|hesitate|wait to)\\b");
    private static final Pattern DO_SO = Pattern.compile("(?i)\\bnot (?:already )?ev[ae]cuated,? (?:please )?do so");
    private static final Pattern VOLUNTARY = Pattern.compile("(?i)\\bvoluntar");
    private static final Pattern VOLUNTARY_ORDER = Pattern.compile("(?i)\\bvoluntary\\W+(?:repeat\\W+voluntary\\W+)?ev[ae]c\\w* orders?\\b");
    private static final Pattern SAYS_MANDATORY = Pattern.compile("(?i)\\bmandatory\\b");
    private static final Pattern PREVIOUSLY = Pattern.compile("(?i)\\bpreviously\\b");
    private static final Pattern ORDER = Pattern.compile("(?i)order");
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
            boolean mandatory = has(SAYS_MANDATORY, s), not = has(NOT, without(NOT_WAIT, s)) && !has(DO_SO, s), still = has(STANDS, s) && has(AN_ORDER, s);
            if (has(VOLUNTARY, s) && (not || !mandatory)) voluntary = true;
            if (still) stands = true;
            if (!still && has(LIFTED, without(UNTIL, s)) && !has(NOT_LIFTED, s) && !has(STILL_TOLD, without(NO_LONGER, s))) {
                if (has(OF_AN_ORDER, text) && has(EXCEPT, s)) say(Is.LEAVE, s, said, titles);
                else if (has(OF_AN_ORDER, s)) say(Is.LIFTED, s, said, titles);
            } else if (((not || has(LATER, REASON.matcher(s).replaceFirst("$1"))) && !(has(MANDATORY, s) && has(PREVIOUSLY, s))) || has(AWAY, s) || has(ONE_BUILDING, s)) {
                continue;
            } else if (has(ORDERED, told) && (!has(MILD, s) || mandatory || (has(ORDER, s) && !has(VOLUNTARY_ORDER, s)))) {
                say(Is.ORDERED, s, said, titles);
            } else if (has(MILD, s) && (has(VOLUNTARY, s) || !has(RECOMMENDED, s))) {
                continue;
            } else if (has(LEAVE, told) || has(RECOMMENDED, told) || (has(HIGHER, told) && has(PRESSING, told))) {
                say(Is.LEAVE, whole, said, titles);
            } else if (has(SHELTER, told) && !has(NO_SHELTER, s)) {
                say(Is.SHELTER, whole, said, titles);
            }
        }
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
