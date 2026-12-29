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
    private static final String OTHERS = "\\b(?:failure|breach|collapse) of (?:an? |the |several )?(?:[\\w-]+ ){0,2}(?:culverts?|pipes?|pipeline|mains?|pumps?|drains?|sewers?|bridge|road|walls?|hillside|slope|bank|tunnel|canal|power)\\b|\\b(?:water|power) (?:main|line) (?:break|failure)\\b";
    /** Before the dams: people build none of ice. */
    private static final String ICE = "\\bice[ -]?(?:jam|dam)(?:s|med|ming)?\\b";
    /** The first that fits a sentence counts. */
    private static final String[][] CAUSES = {
            {"\\bglaci(?:er|al)\\b.*(?:\\blake|\\boutburst|\\bicejam)|(?:\\blake|\\boutburst|\\bicejam).*\\bglaci(?:er|al)\\b", "por el vaciado repentino de un lago glaciar"},
            // First: where it stood may be a dam. "Once the ice jam breaks" is no break yet.
            {"^(?!.*\\b(?:when|until|if|once|expected|may|might|could|will|possible|potential|likely|imminent)\\b)(?!.*\\b(?:failure|breach|collapse) (?:of|at) (?!(?:an? |the )?icejam).*\\bdams?\\b)(?=.*(?:\\bicejam (?:break(?:up|age)?|release|failure)\\b|\\b(?:break|release|failure) of (?:an? |the )?icejam\\b|\\bicejam\\b(?: [\\w'-]+){0,6} (?:broke|broken|breaking up|released|let go|gave way|given way|moved out|failed)\\b))", "por hielo que se soltó de golpe en el río"},
            {"\\b(?:dam or levee|levee or dam)\\b.*\\b(?:fail|br(?:ea|ee)ch|break|broke|burst|collaps|giv(?:es|ing) way|gave way)|\\b(?:fail|br(?:ea|ee)ch|break|broke|burst|collaps|giv(?:es|ing) way|gave way).*\\b(?:dam or levee|levee or dam)\\b", "por la rotura de una presa o un dique"},
            {"\\b(?:levees?|dikes?)(?: (?:has|have|had|is|are|was|were|may|might|could|will|be|been|being|now|about|to|likely|expected|and|or|in|danger|of|\\w+ly))* (?:fail|br(?:ea|ee)ch|break|broke|burst|collaps|giv(?:es|ing) way|gave way)|\\b(?:failures?|breach|breech|collapse|rupture)\\b.*\\b(?:levees?|dikes?)\\b|\\b(?:broken|breached|failed|failing) (?:levees?|dikes?)\\b", "por la rotura de un dique"},
            {"\\bdams?(?: (?:has|have|had|is|are|was|were|may|might|could|will|be|been|being|now|about|to|likely|expected|and|or|in|danger|of|\\w+ly))* (?:fail|br(?:ea|ee)ch|break|broke|burst|collaps|giv(?:es|ing) way|gave way)|\\b(?:failures?|breach|breech|collapse|rupture)\\b.*\\bdams?\\b|\\b(?:broken|breached|failed|failing) dams?\\b|\\b(?:failure|breach|collapse)\\b.*\\bof\\b.*\\b(?:lake|reservoir|pond)\\b", "por la rotura de una presa"},
            {"\\b(?:levees?|dams?|dikes?)\\b.*\\bover-?topp|\\bover-?topp.*\\b(?:levees?|dams?|dikes?)\\b|\\b(?:spill|flow|pour)\\w* over\\b.*\\b(?:levees?|dams?|dikes?)\\b", "porque se desborda una presa o un dique"},
            {"\\b(?:dam|reservoir|flood ?gates?|spillway)\\b.*\\breleas(?!ed an? )|\\breleas(?!ed an? ).*\\b(?:dam|reservoir)\\b|\\breleas\\w* (?:of )?(?:water )?from\\b.*\\blake\\b|\\bgates? open", "por el agua que suelta una presa"},
            {"\\bicejam", "por hielo acumulado en el río"},
            {"\\bsnow ?-?melt|\\bmelting (?:of )?(?:the )?snow", "por nieve que se derrite"},
    };
    private static final String NOT = "\\b(?:not|no|never|without)\\b|n't\\b";
    private static final String NOT_SOON = "\\b(?:no|not)\\b[^,;]*\\bimminent\\b";
    private static final String MAYBE = "\\b(?:possible|potential|potentially|likely|may|might|could|threat|risk)\\b";
    private static final String SOON = "\\bimminent\\b";
    /** "...in and around the Museum Fire scar" */
    private static final Pattern SCAR = Pattern.compile("\\bthe ((?:[A-Z][\\w.'-]* )+?)(?:[Bb]urn )?[Ss]car\\b");

    private static boolean says(String line, String pattern) {
        return Pattern.compile(pattern, Pattern.CASE_INSENSITIVE).matcher(line).find();
    }

    /** Of a dam or levee that hasn't broken yet also how sure it is; null without a cause. */
    private static String cause(String text, boolean watch) {
        List<String> told = new ArrayList<>();
        for (String s : text.replaceAll("([A-Za-z]{3,}[.!]) (?=[A-Z])", "$1\n").split("\n")) {
            String t = s.replaceAll("(?i)" + NAMES, " ").replaceAll("(?i)" + OTHERS, " ").replaceAll("(?i)" + ICE, "icejam");
            if (!says(t, NOT) || (says(t, SOON) && !says(t, NOT_SOON))) told.add(t);
        }
        for (String[] cause : CAUSES) for (String s : told) {
            if (!says(s, cause[0])) continue;
            if (!cause[1].contains("rotura")) return cause[1];
            return says(s, SOON) && !watch ? cause[1].replace("rotura", "rotura inminente") : says(s, MAYBE) || watch ? cause[1].replace("rotura", "posible rotura") : cause[1];
        }
        return null;
    }

    /** Whether a dam or a levee has failed by these words, or is about to: water that comes faster and further than rain brings it. One that only may isn't one yet. */
    static boolean damFails(String text) {
        String cause = cause(text, false);
        return cause != null && cause.contains("rotura") && !cause.contains("posible");
    }

    /** One sentence, or "" where there's nothing to say beside the warning's name. {@code text}: {@link Said#floodLine}. */
    static String says(String text, String event, boolean considerable) {
        boolean watch = event.endsWith(" Watch");
        List<String> more = new ArrayList<>();
        String cause = cause(text, watch);
        if (cause != null) more.add(cause);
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
