package io.github.kingcreeper531.stormcentral;

import java.util.Arrays;
import java.util.HashMap;
import java.util.HashSet;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * What a Special Weather Statement is about: the weather service's own headline, "PATCHY BLACK ICE THIS MORNING", in
 * normal letters. As src/lib/statement-headline.ts, and statement-headline-checks.json holds both to the same answers:
 * change them together.
 */
final class StatementHeadline {
    private static final String STATES =
            "alabama|alaska|arizona|arkansas|california|colorado|connecticut|delaware|florida|georgia|guam|hawaii|idaho|illinois|indiana|iowa|kansas|kentucky|louisiana|maine|maryland|massachusetts|michigan|minnesota|mississippi|missouri|montana|nebraska|nevada|new hampshire|new jersey|new mexico|new york|north carolina|north dakota|ohio|oklahoma|oregon|pennsylvania|puerto rico|rhode island|south carolina|south dakota|tennessee|texas|utah|vermont|virginia|washington|west virginia|wisconsin|wyoming";
    /** Names wherever they stand. Not "may" and "march", which are mostly no months. */
    private static final Pattern NAMES = Pattern.compile("\\b(?:(?:mon|tues|wednes|thurs|fri|satur|sun)day|january|february|april|june|july|august|september|october|november|december|christmas(?: eve| day)?|thanksgiving|new year(?:'s)?(?: eve| day)?|" + STATES + ")\\b", Pattern.CASE_INSENSITIVE);
    private static final Pattern CAPITALS = Pattern.compile(
            "\\b(?:am|pm|[aecmph][sd]t|ak[sd]t|chst|utc|nws|noaa|us|[ns][ew]|ak|al|ar|az|ca|co|ct|dc|fl|ga|ia|il|ks|ky|la|md|mi|mn|mo|ms|mt|nc|nd|nh|nj|nm|nv|ny|pa|ri|sc|sd|tn|tx|ut|va|vt|wa|wi|wv|wy|i(?=-\\d))\\b");
    /** In the names of areas, and mostly no name in a headline: "Lake" is a county too. */
    private static final Pattern PLAIN = Pattern.compile("(?:north|south)?(?:east|west)?(?:ern)?|north|south|central|inland|coastal|interior|upper|lower|greater|lake|valley|valleys|mountains|hills|foothills|counties|areas?");
    private static final Pattern WORD = Pattern.compile("[A-Za-z']+");
    private static final Pattern WITHIN = Pattern.compile("([a-z0-9,;]) +([A-Za-z']+)");
    private static final Pattern FIRST = Pattern.compile("(^| )[a-z]");
    private static final Pattern START = Pattern.compile("^[^a-zA-Z0-9]*[a-z]");

    private static final int MOST = 120;
    private static final Pattern STORM = Pattern.compile("^(.{4,70}?) will (?:impact|affect) ", Pattern.CASE_INSENSITIVE);

    private StatementHeadline() {}

    static boolean isStatement(String event) {
        return event.equalsIgnoreCase("Special Weather Statement");
    }

    static String of(String nws, String text, String areas) {
        String line = nws.replaceAll("\\s+", " ").replaceAll("^[. ]+|[. ]+$", "");
        if (line.matches(".*[a-z].*")) return shortened(line);
        Map<String, String> names = namesIn(text.replaceAll("\\s+", " "), areas);
        StringBuilder calm = new StringBuilder(small(line));
        for (Matcher m = WORD.matcher(calm.toString()); m.find(); ) {
            String name = names.get(m.group());
            if (name != null) calm.replace(m.start(), m.end(), name);
        }
        return shortened(raise(START, raise(CAPITALS, raise(NAMES, calm.toString(), FIRST), null), null));
    }

    /**
     * Never cut within a sentence: of several those that fit; of a storm's, which goes on with up to a dozen counties, what
     * it is ("A line of strong thunderstorms"). Any other long one stays whole.
     */
    private static String shortened(String line) {
        String out = "";
        for (String part : line.split("\\.{2,} +\\.{2,}")) {
            String s = part.trim();
            if (s.matches("[a-z].*")) s = s.substring(0, 1).toUpperCase(Locale.US) + s.substring(1);
            if (out.isEmpty()) out = s;
            else if (out.length() + 2 + s.length() > MOST) break;
            else out += ". " + s;
        }
        Matcher m = STORM.matcher(out);
        return out.length() > MOST && m.find() ? m.group(1) : out;
    }

    /** What the pattern finds, in capitals: all of it, or only what {@code within} finds there. */
    private static String raise(Pattern what, String s, Pattern within) {
        StringBuilder out = new StringBuilder(s);
        for (Matcher m = what.matcher(s); m.find(); ) {
            out.replace(m.start(), m.end(), within == null ? m.group().toUpperCase(Locale.US) : raise(within, m.group(), null));
        }
        return out.toString();
    }

    /** How the text writes its names: "Taconics". Only within a sentence, where a capital means one, and none it also writes small. */
    private static Map<String, String> namesIn(String text, String areas) {
        Map<String, String> names = new HashMap<>();
        Set<String> small = new HashSet<>(Arrays.asList("today", "tonight"));
        for (Matcher m = WORD.matcher(areas); m.find(); ) {
            if (m.group().matches("[A-Z][a-z].*") && !PLAIN.matcher(small(m.group())).matches()) names.put(small(m.group()), m.group());
        }
        for (Matcher m = WITHIN.matcher(text); m.find(); ) {
            if (m.group(2).matches("[A-Z]['a-z]*[a-z][A-Za-z']*")) names.put(small(m.group(2)), m.group(2));
        }
        for (Matcher m = WORD.matcher(text); m.find(); ) if (m.group().matches("[a-z].*")) small.add(m.group());
        names.keySet().removeAll(small);
        return names;
    }

    private static String small(String s) {
        return s.toLowerCase(Locale.US);
    }
}
