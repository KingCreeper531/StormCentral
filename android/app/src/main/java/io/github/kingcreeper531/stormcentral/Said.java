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

    private static final Pattern TIMES = Pattern.compile("^(?:[^a-z]|(?:in|effect|remains?|is|now|issued|until|from|to|through|at|on|and|has|been|extended|this|today|tonight|tomorrow|early|late|evening|morning|afternoon|night|midnight|noon|further|notice|am|pm|[aecmph][sd]t|ak[sd]t|chst|(?:mon|tues|wednes|thurs|fri|satur|sun)day|january|february|march|april|may|june|july|august|september|october|november|december)\\b)*+$");

    /** The name of an alert, as a headline has it. */
    private static final Pattern NAMES = Pattern.compile("\\b(?:tornado|severe thunderstorm|flash flood|flood|coastal flood|lakeshore flood|storm surge|high surf|rip current|beach hazards|high wind|extreme wind|lake wind|wind|wind chill|extreme cold|cold weather|extreme heat|excessive heat|heat|winter storm|winter weather|ice storm|blizzard|snow squall|lake effect snow|freeze|frost|freezing fog|dense fog|dense smoke|dust storm|blowing dust|red flag|fire weather|air quality|hurricane|tropical storm|gale|storm|small craft|avalanche|tsunami) (?:warning|watch|advisory|statement)\\b");

    /** Whether a headline only repeats the name and the times ("all"), or says where too ("place"); "" when it says more. One for several alerts that names others and not this one says nothing of it: "all". */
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
        // Only of one whose headlines have its name: an evacuation order's say what to do, and no name.
        if (NAMES.matcher(h).find() && NAMES.matcher(event).find() && !h.contains(event) && !h.contains(WarningText.event(props).toLowerCase(Locale.US))) return "all";
        return onlyLists(h) ? "place" : "";
    }

    /** One line for several products, as those for hurricanes have it: "HURRICANE WARNING IN EFFECT... ...STORM SURGE WARNING REMAINS IN EFFECT". */
    private static final Pattern LISTED = Pattern.compile("^[a-z][a-z ]*? (?:warning|watch|advisory|statement)\\b(.*)$");

    private static boolean onlyLists(String h) {
        int parts = 0;
        for (String part : h.split("\\.{2,}")) {
            if (part.trim().isEmpty()) continue;
            parts++;
            Matcher m = LISTED.matcher(part.trim());
            if (!m.find() || !TIMES.matcher(m.group(1).replaceFirst(" is cancelled$", "")).find()) return false;
        }
        return parts > 1;
    }

    /** How high the sea comes, in feet above the ground: in the bulletin, or as {@link #whatIn} has said it (a push message carries only that). */
    private static final Pattern SURGE = Pattern.compile("Peak Storm Surge Inundation: The potential for (?:(\\d+)(?:-| to )|up to )(\\d+) feet above ground|^Water (?:(\\d+) to|up to) (\\d+) feet above ground");

    private static String surge(String text, boolean es) {
        Matcher m = SURGE.matcher(oneLine(text));
        if (!m.find()) return "";
        String low = m.group(1) == null ? m.group(3) : m.group(1), high = m.group(2) == null ? m.group(4) : m.group(2);
        if (low == null) return es ? "Posible agua de hasta " + high + " pies sobre el suelo cerca de la costa." : "Water up to " + high + " feet above ground possible near the coast.";
        return es ? "Posible agua de " + low + " a " + high + " pies sobre el suelo cerca de la costa." : "Water " + low + " to " + high + " feet above ground possible near the coast.";
    }

    /** What a storm surge warning says of the water, or "" (surgeIn in said.ts). */
    static String surge(JSONObject props, boolean es) {
        if (!WarningRules.surge(props)) return "";
        String said = surge(WarningRules.str(props, "description"), es);
        return said.isEmpty() ? surge(WarningRules.str(props, "headline"), es) : said;
    }

    /** The most that a storm surge warning says the water may be above the ground, in feet; 0 where it doesn't say. */
    static int feet(JSONObject props) {
        Matcher m = Pattern.compile("(\\d+) feet").matcher(surge(props, false));
        return m.find() ? Integer.parseInt(m.group(1)) : 0;
    }

    /** What a hurricane's bulletin tells people to do, by its own sentences, the first that is in it: to leave counts for as long as it's said, and the hurricane's wind isn't there. */
    private static final Pattern[] TELLS = {
        Pattern.compile("(?i)\\b(?:leave|evacuate)(?: immediately)? if (?:an )?evacuation orders? (?:are|is|have been|has been) (?:given|issued)"),
        Pattern.compile("(?i)(?:^|[.,;:*-] ?)it(?:'s| is)(?: now)? too late to (?:leave|evacuate)"),
        Pattern.compile("(?i)\\bmove to (?:an )?upper floors?\\b"),
        Pattern.compile("(?i)\\bdo not venture outside|\\bremain sheltered|\\bevacuations should be complete|\\bnow is the time to (?:urgently )?(?:hide|shelter) from [^.]*wind|window for hurricane force winds: (?:until|through) "),
    };

    /** "Window for Hurricane force winds: until early Monday morning", without a beginning: it's blowing. */
    private static final Pattern BLOWS = Pattern.compile("(?i)window for hurricane force winds: (?:until|through) ");

    /** Which of these a hurricane's or a storm surge's bulletin has, from 1; 0 for none, and for any other alert. A push message has only this number ("q"). */
    static int tells(JSONObject props) {
        if (!WarningRules.surge(props) && !WarningRules.hurricane(props)) return 0;
        String text = oneLine(WarningRules.str(props, "description"));
        for (int i = BLOWS.matcher(text).find() ? 1 : 0; i < TELLS.length; i++) if (TELLS[i].matcher(text).find()) return i + 1;
        return 0;
    }

    /** By that number, a sentence it is read from again. */
    static final String[] TOLD_TO = {"", "Leave if evacuation orders are given.", "It is too late to leave.", "Move to upper floors.", "Remain sheltered."};

    /** By that number, what a notification says. Where the bulletin says neither, or its text isn't here, neither do we. */
    static String doSo(int tells, boolean es) {
        return es
                ? new String[] {"Haz lo que digan las autoridades.", "Evacúa ahora si te lo indican.", "Refúgiate ahora: ya es tarde para evacuar.", "Quédate adentro, lejos de ventanas. Si entra agua, sube a otro piso.", "Refúgiate adentro, lejos de ventanas y del agua."}[tells]
                : new String[] {"Do what officials tell you.", "Leave now if you are told to.", "Shelter now: it's too late to leave.", "Stay inside, away from windows. If water comes in, go to a higher floor.", "Shelter inside, away from windows and water."}[tells];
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
        if (event.equals("Storm Surge Warning")) return surge(text, false);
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

    /** Whether it takes the place of a worse one that was told of here, and the bulletin says so: then nobody has to be woken, it got better. Nor for an order that is lifted. In doubt it rings. */
    static boolean isMilder(JSONObject props, JSONObject told, String place) {
        CivilOrders order = CivilOrders.in(props);
        if (order != null && order.is == CivilOrders.Is.LIFTED) return true;
        String event = WarningRules.str(props, "event");
        String text = oneLine(headline(props) + " " + WarningRules.str(props, "description"));
        if (!SNOW.matcher(event).find() || event.equals("Blizzard Warning") || GRAVE.matcher(text).find() || !MILDER.matcher(text).find()) return false;
        for (Iterator<String> i = told.keys(); i.hasNext(); ) {
            String key = i.next();
            if (key.contains(".BZ.W.") && key.endsWith("@" + place)) return true;
        }
        return false;
    }

    /** "Flash Flood Warning for... An Ice Jam Break in... Southwestern Valley County": what it is for, where that's more than a place. */
    private static final Pattern TITLE = Pattern.compile("(?i)\\bflood warning for\\.\\.\\. ?(an? [^.*]{3,90}?) in\\.\\.\\.");

    /** All that a flood's bulletin says of what's coming: its own line, the headline, which an emergency has in its place, and last its title: that says "A Dam Failure" also of one that is only about to. */
    static String floodLine(JSONObject props) {
        String what = whatIn(WarningRules.str(props, "description"), WarningRules.str(props, "event")), said = detail(props);
        Matcher title = TITLE.matcher(oneLine(WarningRules.str(props, "description")));
        return (what + (said.equals(what) ? "" : "\n" + said) + (title.find() ? "\n" + title.group(1) + "." : "")).trim();
    }

    static String areas(JSONObject props) {
        return oneLine(WarningRules.str(props, "areaDesc"));
    }

    /** "Life threatening flash flooding. Thunderstorms producing flash flooding in and around the Museum Fire scar." is one sentence. */
    private static final Pattern TWICE = Pattern.compile("(?i)^(life.threatening flash flooding)\\. (Thunderstorms|Heavy rain) producing flash flooding\\b");
    private static final Pattern GRAVE_FLOOD = Pattern.compile("(?i)life.threatening[^.]*flash flooding");

    private static String once(String what) {
        Matcher m = TWICE.matcher(what);
        return m.find() ? m.group(1) + " caused by " + m.group(2).toLowerCase(Locale.US) + what.substring(m.end()) : what;
    }

    /** Whether the bulletin's own line of a flash flood has a stronger word than the tag "considerable". */
    static boolean graveFlood(String said) {
        return GRAVE_FLOOD.matcher(said).find();
    }

    /** What a warning's notification says after the times. */
    static String detail(JSONObject props) {
        // What is ordered, or lifted: above it such a message has who sends it.
        CivilOrders order = CivilOrders.in(props);
        if (order != null) return order.says + ".";
        String headline = headline(props);
        String same = headline.isEmpty() ? "all" : repeats(headline, props);
        String what = same.isEmpty() ? "" : once(gravest(whatIn(WarningRules.str(props, "description"), WarningRules.str(props, "event")), props));
        return !what.isEmpty() ? what : !same.equals("all") ? headline : areas(props);
    }

    private static final Pattern WHOLE = Pattern.compile("^.*[a-z)][.!](?= [A-Z])");

    /** No longer than {@code max}: whole sentences where they fit. */
    static String cutTo(String text, int max) {
        if (text.length() <= max) return text;
        Matcher whole = WHOLE.matcher(text.substring(0, Math.min(text.length(), max + 2)));
        return whole.find() && whole.group().length() >= 25 && whole.group().length() <= max ? whole.group() : text.substring(0, max - 3) + "…";
    }

    private static final Pattern NEAR = Pattern.compile("(?i)\\b(TORNADO|STORM)(?:E?S)? WILL BE NEAR\\.{3}\\s*([\\s\\S]*?)(?:\\n\\s*\\n|$)");
    private static final Pattern STOP = Pattern.compile("(?i)(.+?) (?:around|by|at) (\\d{1,2}?)(\\d\\d)? ([AP]M) ([A-Z]{2,4})\\b\\.?");
    private static final Map<String, Integer> OFFSETS = new HashMap<>();
    static {
        String[] names = {"AST", "EST", "EDT", "CST", "CDT", "MST", "MDT", "PST", "PDT", "AKST", "AKDT", "HST", "CHST", "SST"};
        int[] hours = {-4, -5, -4, -6, -5, -7, -6, -8, -7, -9, -8, -10, 10, -11};
        for (int i = 0; i < names.length; i++) OFFSETS.put(names[i], hours[i]);
    }

    /**
     * "Tornado around 9:30 PM near Mayfield.": when the weather service says it is near this very town, "" when it
     * doesn't or that's past. Never worked out by us. The town has to stand in the list by its own name.
     */
    static String near(JSONObject props, String place, long now, PlaceClock clock, boolean es, boolean h24) {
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
            String time = WarningText.until(at, at, clock, es, h24);
            return es ? (tornado ? "Tornado" : "Tormenta") + " hacia " + time + " cerca de " + name + "." : (tornado ? "Tornado" : "Storm") + " around " + time + " near " + name + ".";
        }
        return "";
    }
}
