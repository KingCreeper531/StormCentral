package io.github.kingcreeper531.stormcentral;

import java.util.ArrayList;
import java.util.List;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * What the bulletin says of a flood, in Spanish: whether it threatens lives, and where the water comes from. From a broken
 * dam or an ice jam it comes without rain, and after the rain has stopped. The page's is src/lib/alerting/flood-cause.ts,
 * and flood-cause-checks.json holds both to the same answers: a new cause goes into all three.
 */
final class FloodCause {
    private FloodCause() {}

    /** Places by these names, and what else breaks. */
    private static final String NAMES = "\\b(?:broken |ice[ -]jam )?(?:dam|levee|dike|glacier|jam|break) (?:road|rd|street|st|lane|drive|avenue|ave|creek|canyon|park|national|county|campground|bay|trail|bridge)\\b";
    private static final String OTHERS = "\\b(?:failure|breach|collapse) of (?:an? |the |several )?(?:[\\w-]+ ){0,2}(?:culverts?|pipes?|pipeline|mains?|pumps?|drains?|sewers?|bridge|road|walls?|hillside|slope|bank|tunnel|canal|power|buildings?|roof|house|home|barn)\\b|\\b(?:water|power) (?:main|line) (?:break|failure)\\b|\\b(?:power|pump|equipment|electrical|communications?) (?:failures?|outages?)\\b";
    /** Before the dams: people build none of ice. */
    private static final String ICE = "\\bice[ -]?(?:jam|dam)(?:s|med|ming)?\\b";
    /** The first that fits a sentence counts: the words, what it is in Spanish, and in English. */
    private static final String[][] CAUSES = {
            {"^(?=.*\\bglaci(?:er|al))(?=.*\\b(?:outburst|icejam|releas|drain|dammed))", "por el vaciado repentino de un lago glaciar", "from a glacial lake"},
            // First: where it stood may be a dam. "Once the ice jam breaks" is no break yet.
            {"^(?!.*\\b(?:when|until|if|once|expected|may|might|could|will|possible|potential|likely|imminent)\\b)(?!.*\\b(?:failure|breach|collapse) (?:of|at) (?!(?:an? |the )?icejam).*\\bdams?\\b)(?=.*(?:\\bicejam (?:break(?:up|age)?|release|failure)\\b|\\b(?:break|release|failure) of (?:an? |the )?icejam\\b|\\bicejam\\b(?: [\\w'-]+){0,6} (?:broke|broken|breaking up|released|let go|gave way|given way|moved out|failed)\\b))", "por hielo que se soltó de golpe en el río", "from an ice jam that let go"},
            {"\\b(?:dam or levee|levee or dam)\\b.*\\b(?:fail|br(?:ea|ee)ch|break|broke|burst|collaps|giv(?:es|ing) way|gave way)|\\b(?:fail|br(?:ea|ee)ch|break|broke|burst|collaps|giv(?:es|ing) way|gave way).*\\b(?:dam or levee|levee or dam)\\b", "por la rotura de una presa o un dique", "from a dam or levee failure"},
            {"\\b(?:levees?|dikes?)(?: (?:has|have|had|is|are|was|were|may|might|could|will|be|been|being|now|about|to|expected|and|or|in|danger|of|upstream|downstream|\\w+ly))* (?:fail|br(?:ea|ee)ch|break|broke|burst|collaps|giv(?:es|ing) way|gave way)|\\b(?:levees?|dikes?)(?: [\\w'-]+){0,8} (?:(?:has|have|had|is|are|was|were) (?:[\\w]+ )?(?:failed|failing|breached|breaching|collapsed|collapsing|broken|given way|giving way)|(?:in )?(?:\\w+ )?danger of (?:failing|breaching|collapsing|breaking))\\b|\\b(?:failures?|breach|breech|collapse|rupture)\\b.*\\b(?:levees?|dikes?)\\b|\\b(?:broken|breached|failed|failing) (?:levees?|dikes?)\\b", "por la rotura de un dique", "from a levee failure"},
            {"\\bdams?(?: (?:has|have|had|is|are|was|were|may|might|could|will|be|been|being|now|about|to|expected|and|or|in|danger|of|upstream|downstream|\\w+ly))* (?:fail|br(?:ea|ee)ch|break|broke|burst|collaps|giv(?:es|ing) way|gave way)|\\bdams?(?: [\\w'-]+){0,8} (?:(?:has|have|had|is|are|was|were) (?:[\\w]+ )?(?:failed|failing|breached|breaching|collapsed|collapsing|broken|given way|giving way)|(?:in )?(?:\\w+ )?danger of (?:failing|breaching|collapsing|breaking))\\b|\\b(?:failures?|breach|breech|collapse|rupture)\\b.*\\bdams?\\b|\\b(?:broken|breached|failed|failing) dams?\\b|\\b(?:failure|breach|collapse)\\b.*\\bof\\b.*\\b(?:lake|reservoir|pond)\\b", "por la rotura de una presa", "from a dam failure"},
            {"\\b(?:levees?|dams?|dikes?)\\b.*\\bover-?topp|\\bover-?topp.*\\b(?:levees?|dams?|dikes?)\\b|\\b(?:spill|flow|pour)\\w* over\\b.*\\b(?:levees?|dams?|dikes?)\\b", "porque se desborda una presa o un dique", "from water going over a dam or levee"},
            {"\\b(?:dam|reservoir|flood ?gates?|spillway)\\b.*\\breleas(?!ed an? )|\\breleas(?!ed an? ).*\\b(?:dam|reservoir)\\b|\\breleas\\w* (?:of )?(?:water )?from\\b.*\\blake\\b|\\bgates? open", "por el agua que suelta una presa", "from water let out of a dam"},
            {"\\bicejam", "por hielo acumulado en el río", "from an ice jam"},
            {"\\bsnow ?-?melt|\\bmelting (?:of )?(?:the )?snow", "por nieve que se derrite", "from melting snow"},
    };
    private static final String NOT = "\\b(?:not|no|never|without)\\b|n't\\b";
    /** What only would be, is over, or never was. In doubt it counts: a real failure that is missed is the worse mistake. */
    private static final String UNREAL = "\\b(?:if(?! (?:you (?:live|are)|your|in|near|below|downstream)\\b)|unless|should (?:the|an?|any|this|that|either|there be))\\b[^,]{0,60}\\b(?:failure (?:becomes|is|occurs|happens)|fails?|breaks?|breach(?:es)?|collapses?|bursts?|were to)\\b|(?:^\\W*|\\.\\.\\.|[;:] ?)should (?!(?:move|leave|evacuate|seek|go|get|stay|avoid|take|be|remain|act|not|now|immediately|also)\\b)[^,]{0,60}\\b(?:fails?|breaks?|breach(?:es)?|collapses?|bursts?|were to)\\b|\\b(?:when|until|once)\\b[^,]{0,60}(?:\\b(?:fails|breaks|collapses|bursts|were to)\\b(?! (?:is|are|was|were|has|have|in)\\b)|\\b(?:dams|levees|dikes) (?:fail|break|breach|collapse|burst)\\b|\\b(?:dam|levee|dike) breaches\\b|\\b(?:break|breach|collapse|failure) (?:occurs|happens|begins|starts)\\b)|\\bwould (?:be )?(?:fail|break|breach|collapse|burst)|\\b(?:dam|levee|dike) (?:failure|breach|collapse) would\\b|\\b(?:averted|rumou?rs?|unfounded)\\b|\\bfalse (?:reports?|alarms?|information)\\b|\\b(?:is|are|was|were|proved|proven) false\\b|\\bprevented\\b(?! (?:access|entry|travel)\\b)(?!.* from (?!fail|break|breach|collaps|burst|giv)\\w+ing\\b)|\\b(?:failed|broke|breached|collapsed|burst|failure) in (?:19|20)\\d\\d\\b";
    /** "The failure is imminent, and when the dam breaks": that it's about to is no "if". */
    private static final String IS_SOON = "^(?!.*\\b(?:if|unless|should|when|once|until)\\b.*\\bimminent\\b).*\\bimminent\\b";
    private static final String NOT_SOON = "\\b(?:no|not)\\b[^,;]*\\bimminent\\b";
    private static final String MAYBE = "\\b(?:possible|potential|potentially|likely|may|might|could|threat|risk)\\b";
    private static final String SOON = "\\bimminent\\b";
    /** "...in and around the Museum Fire scar" */
    private static final Pattern SCAR = Pattern.compile("\\bthe ((?:[A-Z][\\w.'-]* )+?)(?:[Bb]urn )?[Ss]car\\b");

    private static boolean says(String line, String pattern) {
        return Pattern.compile(pattern, Pattern.CASE_INSENSITIVE).matcher(line).find();
    }

    /** Of a dam or levee that hasn't broken yet also how sure it is, in Spanish and in English; null without a cause. */
    private static String[] cause(String text, boolean watch) {
        List<String> told = new ArrayList<>();
        for (String s : text.replaceAll("((?:[A-Za-z]{3,}|\\b[AP]M|\\d)[.!]) (?=[A-Z])", "$1\n").split("\n")) {
            String t = s.replaceAll("(?i)" + NAMES, " ").replaceAll("(?i)" + OTHERS, " ").replaceAll("(?i)" + ICE, "icejam");
            if (says(t, UNREAL) && (!says(t, IS_SOON) || says(t, NOT_SOON))) continue;
            if (!says(t, NOT) || (says(t, SOON) && !says(t, NOT_SOON))) told.add(t);
            // "The dam failed and evacuations are not complete": only the part with the "not" doesn't count.
            else for (String part : t.split(" (?:and|but) |; ")) if (!says(part, NOT)) told.add(part);
        }
        for (String[] cause : CAUSES) for (String s : told) {
            if (!says(s, cause[0])) continue;
            if (!cause[1].contains("rotura")) return new String[] {cause[1], cause[2]};
            String how = says(s, SOON) && !watch ? "imminent" : says(s, MAYBE) || watch ? "possible" : "";
            if (how.isEmpty()) return new String[] {cause[1], cause[2]};
            return new String[] {cause[1].replace("rotura", how.equals("imminent") ? "rotura inminente" : "posible rotura"), cause[2].replace("a ", how.equals("imminent") ? "an imminent " : "a possible ")};
        }
        return null;
    }

    /** Whether a dam or a levee has failed by these words, or is about to: water that comes faster and further than rain brings it. One that only may isn't one yet. */
    static boolean damFails(String text) {
        String[] cause = cause(text, false);
        return cause != null && cause[0].contains("rotura") && !cause[0].contains("posible");
    }

    /**
     * For English readers, who have the bulletin's own words: those, no longer than {@code max}, and behind them the cause
     * where they don't name it. When there isn't room for both, the words are cut.
     */
    static String with(String said, String text, String event, int max) {
        String shown = Said.cutTo(said, max);
        String[] cause = cause(text, event.endsWith(" Watch"));
        if (cause == null || cause(shown, false) != null) return shown;
        String from = "F" + cause[1].substring(1) + ".";
        String before = Said.cutTo(said, max - from.length() - 2);
        return (before + (before.isEmpty() || before.matches("(?s).*[.!…]") ? "" : ".") + " " + from).trim();
    }

    /** One sentence, or "" where there's nothing to say beside the warning's name. {@code text}: {@link Said#floodLine}. */
    static String says(String text, String event, boolean considerable) {
        boolean watch = event.endsWith(" Watch");
        List<String> more = new ArrayList<>();
        String[] cause = cause(text, watch);
        if (cause != null) more.add(cause[0]);
        if (says(text, "\\b(?:debris|mud) ?flows?\\b|\\bmud ?slides?\\b")) more.add("con avalanchas de lodo y piedras");
        if (says(text, "\\bscars?\\b|\\bburn area")) {
            Matcher scar = SCAR.matcher(text);
            more.add(scar.find() ? "en la zona quemada por el incendio " + scar.group(1).trim() : "en una zona quemada por un incendio");
        }
        boolean flash = says(event + " " + text, "\\bflash\\b");
        boolean grave = !watch && says(text, "life.threatening");
        if (more.isEmpty() && !grave && !considerable) return "";
        String what = watch ? (flash ? "Posibles inundaciones repentinas" : "Posibles inundaciones")
                : (flash || (considerable && !grave) ? "Inundaciones repentinas" : "Inundaciones") + (grave ? " que ponen en peligro la vida" : considerable ? " considerables" : "");
        StringBuilder s = new StringBuilder(what);
        if (!more.isEmpty() && grave) s.append(',');
        for (String part : more) s.append(' ').append(part);
        return s.append('.').toString();
    }
}
