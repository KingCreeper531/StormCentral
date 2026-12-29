package io.github.kingcreeper531.stormcentral;

import java.util.ArrayList;
import java.util.List;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * What the bulletin's own line says of a flood, in Spanish: whether it threatens lives, and where the water comes from.
 * From a broken dam or an ice jam it comes without rain, and after the rain has stopped. The page's is
 * src/lib/alerting/flood-cause.ts, and flood-cause-checks.json holds both to the same answers: a new cause goes into all three.
 */
final class FloodCause {
    private FloodCause() {}

    private static final String BREAKS = "fail|br(?:ea|ee)ch|break|broke|burst|collaps|giv(?:es|ing) way";
    private static final String LEVEE = "por la rotura de un dique", DAM = "por la rotura de una presa";
    /** The first that fits counts. */
    private static final String[][] CAUSES = {
            {"\\b(?:dam|reservoir|lake|flood ?gates?|spillway)\\b.*\\breleas|\\breleas.*\\b(?:dam|reservoir|lake)\\b|\\b(?:flood ?)?gates? open", "por el agua que suelta una presa"},
            {"\\b(?:levees?|dams?|dikes?)\\b.*\\bover-?topp|\\bover-?topp.*\\b(?:levees?|dams?|dikes?)\\b", "porque se desborda una presa o un dique"},
            {"\\b(?:levees?|dikes?)\\b.*\\b(?:" + BREAKS + ")|\\b(?:" + BREAKS + ").*\\b(?:levees?|dikes?)\\b", LEVEE},
            {"\\bdams?\\b.*\\b(?:" + BREAKS + ")|\\b(?:" + BREAKS + ").*\\bdams?\\b|\\b(?:failure|breach|collapse) of\\b(?!.*\\b(?:pipe|main|pump|drain|sewer|power|bridge|road))", DAM},
            // Then it comes down the river all at once.
            {"^(?!.*\\b(?:may|might|could|if|possible|potential|likely)\\b)(?:.*\\bice[ -]?jams?\\b.*\\b(?:releas|br(?:eak|oke)|let go|g(?:a|i)v(?:e|ing) way|fail)|.*\\b(?:releas|br(?:eak|oke)|let go|g(?:a|i)v(?:e|ing) way|fail).*\\bice[ -]?jam)", "por hielo que se soltó de golpe en el río"},
            {"\\bice[ -]?jam", "por hielo que bloquea el río"},
            {"\\bglaci(?:er|al)", "por el vaciado repentino de un lago glaciar"},
            {"\\bsnow ?-?melt|\\bmelting (?:of )?(?:the )?snow", "por nieve que se derrite"},
    };
    private static final String MAYBE = "\\b(?:possible|potential|potentially|likely|may|might|could|threat|risk)\\b";
    /** "...in and around the Museum Fire scar" */
    private static final Pattern SCAR = Pattern.compile("\\bthe ((?:[A-Z][\\w.'-]* )+?)(?:[Bb]urn )?[Ss]car\\b");

    private static boolean says(String line, String pattern) {
        return Pattern.compile(pattern, Pattern.CASE_INSENSITIVE).matcher(line).find();
    }

    /** One sentence, or "" where there's nothing to say beside the warning's name. {@code line}: the bulletin's own of what's coming ({@link Said#detail}). */
    static String says(String line, String event, boolean considerable) {
        boolean watch = event.endsWith(" Watch");
        List<String> more = new ArrayList<>();
        if (!says(line, "\\bno longer\\b")) for (String[] cause : CAUSES) {
            if (!says(line, cause[0])) continue;
            boolean breaks = cause[1].equals(LEVEE) || cause[1].equals(DAM);
            if (breaks && !watch && says(line, "\\bimminent\\b")) more.add(cause[1].replace("rotura", "rotura inminente"));
            else if (breaks && (watch || says(line, MAYBE))) more.add(cause[1].replace("rotura", "posible rotura"));
            else more.add(cause[1]);
            break;
        }
        if (says(line, "\\b(?:debris|mud) ?flows?\\b|\\bmud ?slides?\\b")) more.add("con avalanchas de lodo y piedras");
        if (says(line, "\\bscars?\\b")) {
            Matcher scar = SCAR.matcher(line);
            more.add(scar.find() ? "en la zona quemada por el incendio " + scar.group(1).trim() : "en una zona quemada por un incendio");
        }
        boolean flash = says(event + " " + line, "\\bflash\\b");
        boolean grave = !watch && says(line, "life.threatening");
        if (more.isEmpty() && !grave && !considerable) return "";
        String what = watch ? (flash ? "Posibles inundaciones repentinas" : "Posibles inundaciones")
                : (flash || (considerable && !grave) ? "Inundaciones repentinas" : "Inundaciones") + (grave ? " que ponen en peligro la vida" : considerable ? " considerables" : "");
        StringBuilder s = new StringBuilder(what);
        if (!more.isEmpty() && grave) s.append(',');
        for (String part : more) s.append(' ').append(part);
        return s.append('.').toString();
    }
}
