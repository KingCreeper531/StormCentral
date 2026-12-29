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

    private static final Pattern TEST = Pattern.compile("(?i)\\b(?:this is (?:only )?an? (?:test|drill|exercise)|test (?:only|message)|sent in error)\\b");
    private static final Pattern LIFTED = Pattern.compile("(?i)\\b(?:lifted|rescinded|revoked|cancel+ed|withdrawn|terminated|ceased|discontinued|downgraded|expired|allowed to expire|(?:evacuation|shelter.in.place|order) (?:has ended|is (?:now )?over)|no longer (?:in effect|necessary|needed|need|recommended|required|requested|asked|under|have to)|(?:may|can|(?:are|being) (?:now )?allowed(?: now allowed)? to) (?:now |safely )*return|safe to (?:return|re-?enter)|(?:issued|an) all.clear|all.clear (?:has|in|for))\\b");
    private static final Pattern UNTIL = Pattern.compile("(?i)\\b(?:until|till|when|once|before|unless)\\b[^,]*$");
    private static final Pattern NOT_LIFTED = Pattern.compile("(?i)(?:\\bnot|n['’]t|\\bnever)\\b[^,]{0,20}\\b(?:lifted|rescinded|revoked|cancel+ed|withdrawn|terminated|safe to|expired|ended|allowed|return)\\b");
    private static final Pattern STILL_TOLD = Pattern.compile("(?i)\\b(?:must|should|need to|have to|(?:is|are) (?:now |being )?(?:asked|told|urged|advised|ordered|requested|required) to)\\b[^,]{0,40}\\b(?:ev[ae]cuate|leave|shelter)|\\b(?:mandatory )?ev[ae]cuation(?: order)? (?:is|remains) (?:now )?in effect\\b");
    private static final Pattern OF_AN_ORDER = Pattern.compile("(?i)ev[ae]c|shelter|all.clear");
    private static final Pattern NOT = Pattern.compile("(?i)\\b(?:no|not|never)\\b[^,]{0,30}\\b(?:ev[ae]c(?!uee)\\w*\\b(?! you)|mandatory|shelter)|\\b(?:no one|nobody|neither)\\b|\\bnot yet\\b|\\bev[ae]c\\w*(?: orders?| notices?)?\\b[^,]{0,20}\\b(?:has|have|had|is|are|was|were) ?(?:not|n['’]t)\\b (?:\\w+ )?(?:ordered|issued|required|mandatory|necessary|needed|in (?:effect|place|force))\\b|\\b(?:do|does|are|is|need)n['’]t\\b[^,]{0,30}\\bev[ae]c(?!uee)\\w*\\b(?! you)");
    private static final Pattern LATER = Pattern.compile("(?i)\\bpre.?ev[ae]c|\\b(?:heed|any) (?:any )?ev[ae]c|\\bwill (?:receive|be able|be sent|be issued)\\b|\\breduc(?:ing|ed)\\b|\\bif (?:(?:an?|the|any) (?:\\w+ )?ev[ae]cuation(?: orders?| notice)? (?:is|was|were|has|becomes|occurs)|you (?:need|must|require|choose|decide|have (?!not ev)|are (?:told|asked|ordered))|asked|told|ordered|necessary|needed|requested|conditions|threatened|flooding|flash flooding|ev[ae]cuation|water levels)|\\bwarnings? (?:is|are) issued|\\b(?:prepared?|ready|set|preparing) (?:to|for)\\b|\\bbe (?:prepared|ready|set)\\b|\\bget ready\\b|\\bpossib(?:le|ility)|\\bpotential|\\bmay (?:be|become|include|need)|\\bin case\\b|\\bbecomes (?:nec|mandatory)|\\b(?:if|should|may|could|might|will|when)\\b[^,]*\\bbecome (?:nec|mandatory)|\\b(?:when|once|in the event)\\b (?:\\w+ ){0,2}ev[ae]cuation orders? (?:is|are|has)\\b|\\b(?:may|could|might) (?:be )?(?:order|issue|follow)|\\bconsidering an? (?:\\w+ )?ev[ae]c|\\bstage 1|\\blevel (?:1|2|one|two)\\b|\\bwarning only|\\bfuture|\\bplan to|\\bunless you are fleeing");
    private static final Pattern MILD = Pattern.compile("(?i)\\bvoluntar|\\bev[ae]cuation (?:advisory|warning|watch)\\b|\\brecommend|\\bsuggest|\\bencourage");
    private static final Pattern RECOMMENDED = Pattern.compile("(?i)\\brecommend(?:s|ed|ing)? (?:that |the |an |a |immediate |all |residents |to |people |you )*ev[ae]c|\\bev[ae]cuations? (?:is |are |has been |have been |was )?(?:being )?(?:strongly |highly )?recommended\\b");
    private static final Pattern STANDS = Pattern.compile("(?i)\\b(?:remain(?:s|ing)?|still|continues?|stays?)\\b[^,]{0,30}\\b(?:in effect|in place|in force|ev[ae]cuated)\\b"), AN_ORDER = Pattern.compile("(?i)ev[ae]c|shelter.in.place");
    private static final Pattern AWAY = Pattern.compile("(?i)\\bavoid\\b[^,]*\\bbeing ev[ae]c|\\bhide or\\b|\\bcall 9");
    private static final Pattern REASON = Pattern.compile("(?i)(ev[ae]c.*?)\\b(?:due to|because of)\\b.*$");
    private static final Pattern MANDATORY = Pattern.compile("(?i)\\bmandatory ev[ae]c");
    private static final Pattern ORDERED = Pattern.compile("(?i)\\bmandatory ev[ae]c(?!uee)|ev[ae]cuation (?:order )?is mandatory|\\bmandat(?:es|ed|ing) (?:an? |the )?ev[ae]c|\\bev[ae]c\\w* orders?\\b|\\border(?:s|ed|ing)?\\b[^,]{0,60}\\bev[ae]c(?!uee)|\\bev[ae]c(?!uee)\\w*\\b[^,]{0,60}\\b(?:is|are|was|were|been) (?:hereby |being )?ordered|\\blevel (?:3|three) ev[ae]c|\\bgo (?:stage|now)\\b|\\bmust (?:now |immediately )?(?:ev[ae]cuate|leave (?!the roads|the area clear))|\\b(?:issu(?:ed|es|ing)|under) an? (?:immediate )?ev[ae]cuation(?! (?:adv|warn|wat))|\\bev[ae]cuation\\b.{0,120}\\bis being issued");
    private static final Pattern LEAVE = Pattern.compile("(?i)\\bnot (?:already )?ev[ae]cuated,? (?:please )?do so (?:now|immediately)|\\bev[ae]cuation notice\\b|\\bev[ae]c(?!uee)\\w* (?:\\w+ ){0,6}(?:immediately|now)\\b|\\b(?:immediate|emergency) ev[ae]c(?!uee)|\\bimmediately (?:ev[ae]cuate|leave)|\\bleave (?:\\w+ ){0,8}(?:immediately|now)\\b|\\byou need to leave\\b|\\b(?:asks?|asked|asking|advised|advising|urged?|urging|requested|requesting|request|told|instructed|should|need(?:s|ed)?|necessary|are|please|area|now)\\b.*\\bev[ae]cuate\\b|^\\W*(?:please )?ev[ae]cuate\\b|\\burg(?:e|es|ing) the ev[ae]c|\\brequested (?:the|an) (?:immediate )?ev[ae]c|\\bev[ae]cuation requested by|\\b(?:continue|implementing|implemented|begin) (?:the |an? )?(?:precautionary |immediate )?ev[ae]c|\\b(?:need|requested|asked|told|advised|urged) to leave\\b|\\bto leave their homes\\b|, ev[ae]cuate (?:the |areas|all|to )|\\b(?:residents?|citizens|people|neighborhood|community|area)\\b[^,]{0,120}\\b(?:is|are) (?:also |now )?being ev[ae]cuated|\\bev[ae]cuation of [^,]{0,80}\\bis underway|\\bev[ae]cuation zone is\\b|\\bremain ev[ae]cuated|\\bev[ae]cuations?\\b[^,]{0,80}\\b(?:remains?|still|is|are) in (?:effect|place|force)\\b");
    private static final Pattern HIGHER = Pattern.compile("(?i)\\b(?:move|moving|get|go|seek|to)\\b (?:\\w+ ){0,3}higher ground\\b(?! if)");
    private static final Pattern PRESSING = Pattern.compile("(?i)\\b(?:immediate(?:ly)?|now|should|must|advis\\w+|asked|urge\\w*|move|moving)\\b");
    private static final Pattern SHELTER = Pattern.compile("(?i)\\bshelter.in.place\\b|\\b(?:take|seek) (?:immediate )?(?:shelter|cover)\\b|\\b(?:stay|remain|go|get) (?:indoors|inside)\\b");
    private static final Pattern NO_SHELTER = Pattern.compile("(?i)\\bstay.(?:at.)?home\\b|\\bstay off the road|\\bshelter (?:information|locations?|is open|has been|for)|\\blast seen");
    private static final Pattern DO_SO = Pattern.compile("(?i)\\bnot (?:already )?ev[ae]cuated,? (?:please )?do so");
    private static final Pattern VOLUNTARY = Pattern.compile("(?i)\\bvoluntar"), SAYS_MANDATORY = Pattern.compile("(?i)\\bmandatory\\b"), PREVIOUSLY = Pattern.compile("(?i)\\bpreviously\\b"), ORDER = Pattern.compile("(?i)order");
    private static final Pattern SENTENCES = Pattern.compile("[.!?:](?=\\s|$|[A-Z])| \\* ");

    /** What it orders, or that it takes an order back; null for neither, and for any other alert. */
    static CivilOrders in(JSONObject props) {
        String event = WarningRules.str(props, "event");
        if (!event.equals("Civil Emergency Message") && !event.equals("Local Area Emergency")) return null;
        String headline = WarningRules.param(props, "NWSheadline");
        // A push message has only one headline, and it's this one.
        String text = headline + ". " + WarningRules.str(props, "description");
        if (has(TEST, text)) return null;
        String[] said = new String[Is.values().length];
        boolean voluntary = false, stands = false;
        text = text.replaceAll("\\s+", " ").replaceAll("(?i)mandat0ry", "mandatory").replaceAll(" ?(?:\\.{2,}|\u2026) ?", " , ").replaceAll("(?i) , (?=the following (?:\\w+ )?message)", ". ").replaceAll("\\b([A-Z])\\.(?=[A-Z]\\b)", "$1");
        for (String part : SENTENCES.split(text)) {
            String s = part.replace(" ,", ",").replaceAll("^[\\s,]+|[\\s,]+$", "");
            if (s.isEmpty()) continue;
            boolean not = has(NOT, s) && !has(DO_SO, s), mandatory = has(MANDATORY, s);
            if (has(VOLUNTARY, s) && (not || !has(SAYS_MANDATORY, s))) voluntary = true;
            Is is = null;
            boolean still = has(STANDS, s) && has(AN_ORDER, s);
            if (still) stands = true;
            if (has(LIFTED, UNTIL.matcher(s).replaceAll("")) && !has(NOT_LIFTED, s) && !has(STILL_TOLD, s.replaceAll("(?i)\\bno longer\\b[^,]*", "")) && !still) {
                if (has(OF_AN_ORDER, s)) is = Is.LIFTED;
            } else if (((not || has(LATER, REASON.matcher(s).replaceFirst("$1"))) && !(mandatory && has(PREVIOUSLY, s))) || has(AWAY, s)) {
                continue;
            } else if (has(ORDERED, s) && (!has(MILD, s) || mandatory || has(ORDER, s))) {
                is = Is.ORDERED;
            } else if (has(MILD, s) && (has(VOLUNTARY, s) || !has(RECOMMENDED, s))) {
                continue;
            } else if (has(LEAVE, s) || has(RECOMMENDED, s) || (has(HIGHER, s) && has(PRESSING, s))) {
                is = Is.LEAVE;
            } else if (has(SHELTER, s) && !has(NO_SHELTER, s)) {
                is = Is.SHELTER;
            }
            // The first, but a few words of a headline only where no sentence says it.
            int had = is == null || said[is.ordinal()] == null ? 0 : said[is.ordinal()].length();
            if (is != null && had < 40 && s.length() > had) said[is.ordinal()] = s;
        }
        if (voluntary) said[Is.LEAVE.ordinal()] = null;
        if (stands) said[Is.LIFTED.ordinal()] = null;
        for (Is is : Is.values()) if (said[is.ordinal()] != null) return new CivilOrders(is, said[is.ordinal()]);
        return null;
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
