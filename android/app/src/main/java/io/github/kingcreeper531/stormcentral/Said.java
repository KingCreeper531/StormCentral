package io.github.kingcreeper531.stormcentral;

import org.json.JSONObject;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.HashMap;
import java.util.Iterator;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.TimeZone;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * What a notification takes from the bulletin itself: what's coming, in the weather service's own words, and when a
 * tornado is at somebody's town. The page's is src/lib/alerting/said.ts, and told-what-to-do-checks.json holds both to
 * the same answers: change them together.
 */
final class Said {

    private Said() {}

    private static String oneLine(String s) {
        return s.replaceAll("\\s+", " ").trim();
    }

    private static final Pattern TIMES = Pattern.compile("^(?:[^a-z]|(?:in|effect|remains?|is|now|issued|until|from|to|through|at|on|and|has|been|extended|this|today|tonight|tomorrow|early|late|evening|morning|afternoon|night|midnight|noon|am|pm|[aecmph][sd]t|ak[sd]t|chst|(?:mon|tues|wednes|thurs|fri|satur|sun)day|january|february|march|april|may|june|july|august|september|october|november|december)\\b)*+$");

    /** Whether a headline only repeats the name and the times ("all"), or says where too ("place"); "" when it says more. */
    static String repeats(String headline, JSONObject props) {
        String h = oneLine(headline).toLowerCase(Locale.US).replaceAll("^[. ]+|[. ]+$", "").replaceFirst("^(?:this is )?(?:the|an?) ", "").replaceFirst(" by nws .*$", "");
        String event = WarningRules.str(props, "event").toLowerCase(Locale.US);
        for (String name : new LinkedHashSet<>(Arrays.asList(WarningText.event(props).toLowerCase(Locale.US), event))) {
            if (!h.startsWith(name)) continue;
            String rest = h.substring(name.length());
            if (TIMES.matcher(rest).find()) return "all";
            // Which valley has the emergency is news. Which part of the county has the warning isn't: this place is in it.
            int at = rest.indexOf(" for ");
            if (name.equals(event) && at >= 0 && TIMES.matcher(rest.substring(0, at)).find()) return "place";
        }
        return "";
    }

    private static final Pattern[] WHAT = {
        Pattern.compile("\\* WHAT\\.{3} ?(.*?)(?= \\* |$)"),
        Pattern.compile("HAZARD\\.{3} ?(.*?)(?= (?:SOURCE|IMPACT)\\.{3}| \\* |$)"),
    };
    /** Tropical storms and hurricanes have it in a list. */
    private static final Pattern WIND = Pattern.compile("Peak Wind Forecast: (\\d+)-(\\d+ mph.*?)(?= - | \\* |$)");

    /** The bulletin's own line of what's coming; "" when it has none. One for several products has a sentence for each. */
    static String whatIn(String description, String event) {
        String text = oneLine(description);
        for (Pattern p : WHAT) {
            Matcher m = p.matcher(text);
            if (!m.find() || m.group(1).trim().isEmpty()) continue;
            for (String part : m.group(1).trim().split("(?=For the [A-Z])")) if (part.startsWith("For the " + event)) return part.trim();
            return m.group(1).trim();
        }
        Matcher wind = WIND.matcher(text);
        return wind.find() ? "Winds " + wind.group(1) + " to " + wind.group(2) + "." : "";
    }

    /** The storms that last for days. An update can say that it's worse than the first bulletin did. */
    private static final Pattern SNOW = Pattern.compile("^(?:Blizzard|Winter Storm|Ice Storm|Lake Effect Snow) Warning$");
    private static final Pattern GRAVE = Pattern.compile("(?i)life[- ]threatening");
    private static final Pattern IMPOSSIBLE = Pattern.compile("(?i)\\btravel will be impossible\\b");

    /** What stays when there isn't room for all of it: that the roads are closed to everybody, and what threatens lives. */
    private static String gravest(String what, JSONObject props) {
        if (!SNOW.matcher(WarningRules.str(props, "event")).find()) return what;
        List<String> grave = new ArrayList<>(), rest = new ArrayList<>();
        for (String part : what.replaceAll("([a-z)]\\.) (?=[A-Z])", "$1\n").split("\n")) if (!part.isEmpty()) (GRAVE.matcher(part).find() ? grave : rest).add(part);
        grave.addAll(rest);
        if (IMPOSSIBLE.matcher(oneLine(WarningRules.str(props, "description"))).find() && !what.toLowerCase(Locale.US).contains("impossible")) grave.add(0, "Travel will be impossible.");
        return String.join(" ", grave);
    }

    private static final Pattern MILDER = Pattern.compile("(?i)\\bBLIZZARD WARNING (?:IS|HAS BEEN|WAS) REPLACED BY AN? (?:WINTER STORM|LAKE EFFECT SNOW) WARNING\\b");

    /** The weather service's own headline, or else the one that is put together from the name and the times. */
    private static String headline(JSONObject props) {
        String own = StatementHeadline.isStatement(WarningRules.str(props, "event")) ? "" : WarningRules.param(props, "NWSheadline");
        return oneLine(own.isEmpty() ? WarningRules.str(props, "headline") : own);
    }

    /** Whether it takes the place of a worse one that was told of here, and the bulletin says so: then nobody has to be woken, it got better. In doubt it rings. */
    static boolean isMilder(JSONObject props, JSONObject told, String place) {
        String event = WarningRules.str(props, "event");
        String text = oneLine(headline(props) + " " + WarningRules.str(props, "description"));
        if (!SNOW.matcher(event).find() || event.equals("Blizzard Warning") || GRAVE.matcher(text).find() || !MILDER.matcher(text).find()) return false;
        for (Iterator<String> i = told.keys(); i.hasNext(); ) {
            String key = i.next();
            if (key.contains(".BZ.W.") && key.endsWith("@" + place)) return true;
        }
        return false;
    }

    /** What a warning's notification says after the times. */
    static String detail(JSONObject props) {
        String headline = headline(props);
        String same = headline.isEmpty() ? "all" : repeats(headline, props);
        String what = same.isEmpty() ? "" : gravest(whatIn(WarningRules.str(props, "description"), WarningRules.str(props, "event")), props);
        return !what.isEmpty() ? what : !same.equals("all") ? headline : oneLine(WarningRules.str(props, "areaDesc"));
    }

    private static final Pattern WHOLE = Pattern.compile("^.*[a-z)][.!](?= [A-Z])");

    /** No longer than {@code max}: whole sentences where they fit. */
    static String cutTo(String text, int max) {
        if (text.length() <= max) return text;
        Matcher whole = WHOLE.matcher(text.substring(0, Math.min(text.length(), max + 2)));
        return whole.find() && whole.group().length() >= 25 && whole.group().length() <= max ? whole.group() : text.substring(0, max - 3) + "…";
    }

    private static final Pattern NEAR = Pattern.compile("(?i)\\b(TORNADO|STORM) WILL BE NEAR\\.{3}\\s*([\\s\\S]*?)(?:\\n\\s*\\n|$)");
    private static final Pattern STOP = Pattern.compile("(?i)(.+?) (?:around|by|at) (\\d{1,2}?)(\\d\\d)? ([AP]M) ([A-Z]{2,4})\\b\\.?");
    private static final Map<String, Integer> OFFSETS = new HashMap<>();
    static {
        String[] names = {"AST", "EST", "EDT", "CST", "CDT", "MST", "MDT", "PST", "PDT", "AKST", "AKDT", "HST", "CHST", "SST"};
        int[] hours = {-4, -5, -4, -6, -5, -7, -6, -8, -7, -9, -8, -10, 10, -11};
        for (int i = 0; i < names.length; i++) OFFSETS.put(names[i], hours[i]);
    }

    /**
     * "Tornado near Mayfield around 9:30 PM.": when the weather service says it is near this very town, "" when it
     * doesn't or that's past. Never worked out by us. The town has to stand in the list by its own name.
     */
    static String near(JSONObject props, String place, long now, boolean es, boolean h24) {
        Matcher list = NEAR.matcher(WarningRules.str(props, "description").replace("\r", ""));
        String name = place.split(",", 2)[0].trim();
        long sent = IsoTime.parse(WarningRules.str(props, "sent"));
        if (name.isEmpty() || sent == IsoTime.NONE || !list.find()) return "";
        for (Matcher m = STOP.matcher(oneLine(list.group(2))); m.find(); ) {
            boolean here = false;
            for (String town : m.group(1).split("(?i)\\.{3}|,| and ")) here |= town.trim().equalsIgnoreCase(name);
            if (!here) continue;
            Integer off = OFFSETS.get(m.group(5).toUpperCase(Locale.US));
            if (off == null) return "";
            long day = 24 * 3_600_000L, shift = off * 3_600_000L;
            int hour = Integer.parseInt(m.group(2)) % 12 + (m.group(4).equalsIgnoreCase("PM") ? 12 : 0);
            long at = Math.floorDiv(sent + shift, day) * day + hour * 3_600_000L + (m.group(3) == null ? 0 : Integer.parseInt(m.group(3))) * 60_000L - shift;
            // Said before midnight for after it.
            if (at < sent - 3_600_000L) at += day;
            if (at <= now || at - sent >= 3 * 3_600_000L) return "";
            boolean tornado = list.group(1).equalsIgnoreCase("TORNADO");
            String time = WarningText.until(at, at, TimeZone.getTimeZone(String.format(Locale.US, "GMT%s%02d:00", off < 0 ? "-" : "+", Math.abs(off))), es, h24);
            String says = es ? (tornado ? "Tornado" : "Tormenta") + " cerca de " + name + " hacia " + time : (tornado ? "Tornado" : "Storm") + " near " + name + " around " + time;
            return says.endsWith(".") ? says : says + ".";
        }
        return "";
    }
}
