package io.github.kingcreeper531.stormcentral;

import org.json.JSONObject;

import java.util.Locale;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Which river a flood warning is about, how bad it gets and when it's highest, from the bulletin's own lines. The same
 * as src/lib/rivers.ts, which explains it; river-checks.json holds both to the same words. Nothing of Android in here.
 */
final class Rivers {

    private static final long HOUR = 3_600_000L;
    private static final long DAY = 24 * HOUR;

    private static final Pattern LINE_END = Pattern.compile(" \\* | - (?=[A-Z])");
    private static final Pattern WHAT = Pattern.compile("\\* WHAT\\.\\.\\.");
    private static final Pattern WHERE = Pattern.compile("\\* WHERE\\.\\.\\.");
    private static final Pattern FORECAST = Pattern.compile("- Forecast\\.\\.\\.");
    private static final Pattern ALONG = Pattern.compile("(?i)\\bflooding\\b[^.]*\\balong (?:the )?([^.]+)\\.(?: |$)");
    private static final Pattern NAME = Pattern.compile("[A-Z][A-Za-z.'’-]*(?: (?:[A-Z][A-Za-z.'’-]*|of|the|de|la|du|at|and|Dam))*");
    private static final Pattern RIVER = Pattern.compile(
            "(?:the )?([A-Z][\\w.'’ -]*?\\b(?:River|Creek|Brook|Bayou|Kill|Run|Fork|Branch|Stream|Slough|Wash|Canal|Lake|Ditch|Drain|Bay)(?: [A-Z][a-z]+ Fork)?|Beaver Kill) ([Aa]t|[Nn]ear|[Aa]bove|[Bb]elow) (.+)");
    private static final Pattern AGAIN = Pattern.compile("(?i)(at|near|above|below) (.+)");
    private static final Pattern NO_PLACE = Pattern.compile(" (?:Below|Above|Near|At) | (?:at|and) ");
    private static final Pattern STEP = Pattern.compile("(?i)\\b(minor|moderate|major|record)(?=(?: to (?:minor|moderate|major|record))? flooding\\b)|\\bto (minor|moderate|major|record) flooding\\b");
    private static final Pattern THERE = Pattern.compile("(?i)^(.*?\\bflooding (?:is|continues|is already)\\b(?: occurring| ongoing)?)");
    private static final Pattern CREST = Pattern.compile("(?i)\\bcrest(?: of| near| around)? [\\d.,]+ (?:feet|ft|cfs) (?:by )?([^.,]*)");
    private static final Pattern STAGE = Pattern.compile("- At \\d{1,2}(?::\\d\\d)? [AP]M [A-Z]{3,4} [A-Z][a-z]+day,? the stage was (-?\\d+(?:\\.\\d+)?) feet\\b");
    private static final Pattern FEET = Pattern.compile("(?i)([\\d.]+) (?:feet|ft)\\b");
    private static final Pattern RISE = Pattern.compile("(?i)\\bris(?:e|es|ing)\\b");
    private static final Pattern MORE = Pattern.compile("(?i)\\b(?:ris(?:e|es|ing)|crests?)\\b");
    private static final Pattern OVER = Pattern.compile("(?i)\\bhas crested\\b|\\bcurrently near (?:its )?crest\\b");
    private static final Pattern GOES = Pattern.compile("(?i)^[^.]*?\\b(?:river|creek|water|stage)\\b[^.]*?\\b(?:expected to|will) (?:continue )?(?:to )?(rise|ris|fall)");
    private static final Pattern PART = Pattern.compile("(?i)^(?:(early|late) )?(this|tomorrow|sunday|monday|tuesday|wednesday|thursday|friday|saturday) (morning|afternoon|evening)\\b");

    private static final String[] DAYS = {"Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"};
    private static final String[] DIAS = {"domingo", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado"};

    private Rivers() {}

    private static String flat(JSONObject props) {
        return "Flood Warning".equals(WarningRules.str(props, "event")) ? WarningRules.str(props, "description").replaceAll("\\s+", " ") : "";
    }

    private static String line(String text, Pattern start) {
        Matcher m = start.matcher(text);
        if (!m.find()) return "";
        String rest = text.substring(m.end());
        Matcher end = LINE_END.matcher(rest);
        return (end.find() ? rest.substring(0, end.start()) : rest).trim();
    }

    /** The river, how the place lies and the place ("" twice where that isn't one); null where there are several, or it can't be told for sure. */
    static String[] river(JSONObject props) {
        String text = flat(props);
        if (text.isEmpty()) return null;
        Matcher along = ALONG.matcher(line(text, WHAT));
        String where = along.find() ? along.group(1) : line(text, WHERE);
        where = where.split(",? or from ", 2)[0].replaceAll("\\s*\\([^)]*\\)", "").replaceAll("\\s*\\.+$", "").trim();
        Matcher m = RIVER.matcher(where);
        if (!m.matches() || where.contains("...") || where.contains(",") || where.contains(";")) return null;
        String river = m.group(1).trim();
        if (river.length() > 40 || !NAME.matcher(river).matches()) return null;
        Matcher again = AGAIN.matcher(m.group(3));
        boolean twice = again.matches();
        String how = (twice ? again.group(1) : m.group(2)).toLowerCase(Locale.US);
        String place = twice ? again.group(2) : m.group(3);
        boolean isPlace = place.length() <= 32 && NAME.matcher(place).matches() && !NO_PLACE.matcher(place).find();
        return new String[] {river, isPlace ? how : "", isPlace ? place : ""};
    }

    /** "Passaic River at Pine Brook" */
    private static String words(String[] river, boolean es) {
        if (river[1].isEmpty()) return river[0];
        String how = river[1];
        if (es) how = how.equals("at") ? "en" : how.equals("near") ? "cerca de" : how.equals("above") ? "aguas arriba de" : "aguas abajo de";
        return river[0] + " " + how + " " + river[2];
    }

    private static int worst(String s) {
        int level = 0;
        for (Matcher m = STEP.matcher(s); m.find(); ) {
            String step = (m.group(1) == null ? m.group(2) : m.group(1)).toLowerCase(Locale.US);
            level = Math.max(level, step.equals("minor") ? 1 : step.equals("moderate") ? 2 : 3);
        }
        return level;
    }

    /**
     * The start of its notification: "Major flooding forecast: Passaic River at Pine Brook. Highest early tomorrow
     * afternoon. It's flooding already. Many buildings and roads can be under water."; only the river where the bulletin
     * doesn't say how bad it is, "" where neither is known.
     */
    static String lead(JSONObject props, long now, boolean es) {
        String[] river = river(props);
        String where = river == null ? "" : words(river, es);
        String text = flat(props);
        String what = line(text, WHAT).replaceFirst("(?i)\\. This approaches.*$", ".");
        int level = level(what);
        if (level == 0) return where.isEmpty() ? "" : where + ".";
        Matcher m = THERE.matcher(what);
        String there = m.find() ? m.group(1) : "";
        int already = there.toLowerCase(Locale.US).matches(".*\\b(?:occurring|ongoing|continues)") ? worst(there) : 0;
        String says = line(text, FORECAST);
        boolean over = OVER.matcher(says).find();
        Matcher goes = GOES.matcher(says);
        // "expected to rise to fall below flood stage this morning": a slip, and nobody can tell which.
        String first = says.split("\\.(?: |$)", 2)[0].toLowerCase(Locale.US);
        boolean both = first.matches(".*\\bris(?:e|ing)\\b.*") && first.matches(".*\\bfall(?:ing)?\\b.*");
        boolean moves = !both && goes.find();
        boolean falls = over || (moves && goes.group(1).equalsIgnoreCase("fall"));
        // "will fall below flood stage … before seeing a secondary rise": no word of falling.
        boolean down = falls && !RISE.matcher(says).find();
        Matcher crest = CREST.matcher(says);
        String sent = WarningRules.str(props, "sent");
        // "a crest of 15.1 feet just after midnight tonight. It will then rise to 17.5 feet": the first crest isn't when it's highest.
        boolean tops = crest.find();
        boolean lower = tops && lower(crest.group(), text);
        long[] when = tops && !lower && !over && !MORE.matcher(says.substring(crest.start(1))).find() ? when(crest.group(1), sent) : null;
        String highest = when == null ? null : crestWords(when, sent, now, es);

        StringBuilder s = new StringBuilder(title(level, already >= level, es)).append(where.isEmpty() ? "" : ": " + where).append('.');
        if (highest != null) s.append(es ? " Nivel más alto: " : " Highest ").append(highest).append('.');
        else if (down && already > 0) s.append(es ? " Se espera que el agua baje, pero sigue alta." : " The water is expected to fall, but it's still high.");
        else if (moves && !falls && !lower && when == null) s.append(es ? " Se espera que el agua suba." : " The water is expected to rise.");
        if (already > 0 && already < level) s.append(es ? " Ya hay inundación." : " It's flooding already.");
        return s.append(' ').append(means(level, es)).toString();
    }

    /** Whether that crest is lower than the water is now: the river falls first ("the stage was 17.5 feet … a crest of 13.5 feet"). */
    private static boolean lower(String crest, String text) {
        Matcher feet = FEET.matcher(crest);
        Matcher stage = STAGE.matcher(text);
        if (!feet.find() || !stage.find()) return false;
        String now = stage.group(1);
        // Two gauges in one text: nobody can tell whose it is.
        if (stage.find()) return false;
        try {
            return Double.parseDouble(feet.group(1)) < Double.parseDouble(now);
        } catch (NumberFormatException e) {
            return false;
        }
    }

    /** The worst step its WHAT line names, 0 where it doesn't say. */
    private static int level(String what) {
        return what.toLowerCase(Locale.US).matches(".*\\bno flooding\\b.*") ? 0 : worst(what);
    }

    /** Whether the bulletin says how bad it is. */
    static boolean says(JSONObject props) {
        return level(line(flat(props), WHAT)) > 0;
    }

    private static String title(int level, boolean now, boolean es) {
        if (es) {
            String how = level == 1 ? "menor" : level == 2 ? "moderada" : "mayor";
            return now ? "Inundación " + how + " ahora" : "Pronóstico de inundación " + how;
        }
        return (level == 1 ? "Minor" : level == 2 ? "Moderate" : "Major") + (now ? " flooding now" : " flooding forecast");
    }

    private static String means(int level, boolean es) {
        if (es) return level == 1 ? "Puede haber agua en caminos y terrenos bajos cerca del río." : level == 2 ? "Algunos edificios y caminos cerca del río pueden quedar bajo el agua." : "Muchos edificios y caminos pueden quedar bajo el agua.";
        return level == 1 ? "Low roads and low ground near the river can be under water." : level == 2 ? "Some buildings and roads near the river can be under water." : "Many buildings and roads can be under water.";
    }

    /** The bulletin's own clock ("2026-12-25T05:10:00-05:00"), as if it were UTC; {@link IsoTime#NONE} without a zone. */
    private static long localTime(String iso) {
        return iso.matches(".*[+-]\\d\\d:\\d\\d") && iso.length() >= 19 ? IsoTime.parse(iso.substring(0, 19) + "Z") : IsoTime.NONE;
    }

    /** The day of "early tomorrow afternoon" as days since 1970, its last hour, and which words of {@link #crestWords} it takes. */
    private static long[] when(String words, String sent) {
        long at = localTime(sent);
        if (at == IsoTime.NONE) return null;
        long today = Math.floorDiv(at, DAY);
        boolean night = Math.floorMod(at, DAY) < 3 * HOUR;
        String w = words.toLowerCase(Locale.US);
        if (w.matches("just after midnight tonight\\b.*")) return night ? null : new long[] {today + 1, 3, 4};
        if (w.matches("(?:late )?tonight\\b.*")) return night ? null : new long[] {today, 30, 5};
        Matcher m = PART.matcher(words);
        if (!m.find()) return null;
        String name = m.group(2).toLowerCase(Locale.US);
        long day = name.equals("tomorrow") ? today + 1 : today;
        for (int i = 0; i < 7; i++) if (DAYS[i].toLowerCase(Locale.US).equals(name)) day = today + Math.floorMod(i - Math.floorMod(today + 4, 7), 7);
        String part = m.group(3).toLowerCase(Locale.US);
        if (part.equals("morning")) return "early".equalsIgnoreCase(m.group(1)) ? new long[] {day, 6, 0} : new long[] {day, 12, 1};
        if (part.equals("afternoon") && "early".equalsIgnoreCase(m.group(1))) return new long[] {day, 15, 6};
        return part.equals("afternoon") ? new long[] {day, 18, 2} : new long[] {day, 24, 3};
    }

    /** "tomorrow afternoon", by now; null once it's over. */
    private static String crestWords(long[] c, String sent, long now, boolean es) {
        long here = now + (localTime(sent) - IsoTime.parse(sent));
        if (here >= c[0] * DAY + c[1] * HOUR) return null;
        int ahead = (int) Math.min(2, Math.max(0, c[0] - Math.floorDiv(here, DAY)));
        int weekday = (int) Math.floorMod(c[0] + 4, 7);
        String[][] says = es
                ? new String[][] {
                        {"esta madrugada", "mañana de madrugada", "el % de madrugada"},
                        {"esta mañana", "mañana por la mañana", "el % por la mañana"},
                        {"esta tarde", "mañana por la tarde", "el % por la tarde"},
                        {"esta noche", "mañana por la noche", "el % por la noche"},
                        {"poco después de la medianoche", "hacia la medianoche de hoy", "el % de madrugada"},
                        {"esta noche", "mañana por la noche", "el % por la noche"},
                        {"hoy a primera hora de la tarde", "mañana a primera hora de la tarde", "el % a primera hora de la tarde"}}
                : new String[][] {
                        {"early this morning", "early tomorrow morning", "early % morning"},
                        {"this morning", "tomorrow morning", "% morning"},
                        {"this afternoon", "tomorrow afternoon", "% afternoon"},
                        {"this evening", "tomorrow evening", "% evening"},
                        {"just after midnight", "around midnight tonight", "early % morning"},
                        {"tonight", "tomorrow night", "% night"},
                        {"early this afternoon", "early tomorrow afternoon", "early % afternoon"}};
        return says[(int) c[2]][ahead].replace("%", (es ? DIAS : DAYS)[weekday]);
    }

    /** Whether two flood warnings are about the same river, at two gauges. */
    static boolean same(JSONObject a, JSONObject b) {
        String[] one = river(a);
        String[] other = river(b);
        return one != null && other != null && one[0].equals(other[0]);
    }
}
