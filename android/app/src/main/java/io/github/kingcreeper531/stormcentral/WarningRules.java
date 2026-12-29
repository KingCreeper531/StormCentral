package io.github.kingcreeper531.stormcentral;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.util.ArrayList;
import java.util.Calendar;
import java.util.Collection;
import java.util.Collections;
import java.util.HashSet;
import java.util.IdentityHashMap;
import java.util.Iterator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.TimeZone;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Which warnings are news: each is told about once per place, and again only when it gets more dangerous.
 *
 * <p>The page has the same rules in src/lib/alerting/told.ts, which says more about them, and
 * src/lib/alerting/warning-checks.json holds both to the same answers (WarningRulesTest): change them together.
 * Nothing of Android in here, so that test runs without a phone.
 */
final class WarningRules {

    private static final long HOUR = 3_600_000L;
    /** Kept this long past the last end known: the message that extends a warning can be missed or late. */
    private static final long KEEP_MS = 48 * HOUR;

    /** Cancelled, run out or replaced by another warning, or not a real one ("/T.…"). */
    private static final Pattern OVER = Pattern.compile("^/(?:[TE]|[A-Z]\\.(?:CAN|EXP|UPG))\\.");
    /** What it does ("NEW", "EXT"…) and the event: office, kind and number. */
    private static final Pattern EVENT = Pattern.compile("^/O\\.([A-Z]{3})\\.([A-Z]{4}\\.[A-Z]{2}\\.[A-Z]\\.(?!0000)\\d{4})\\.");

    /** The line of a message that says what is coming, up to the next one ("* WHERE..."). */
    private static final Pattern WHAT = Pattern.compile("\\* WHAT\\.\\.\\.(.*?)(?= \\* |$)");
    private static final Pattern MAJOR = Pattern.compile("\\b(?:MAJOR|RECORD)(?: TO [A-Z]+)? FLOODING");
    private static final Pattern MODERATE = Pattern.compile("\\bMODERATE(?: TO [A-Z]+)? FLOODING");

    /** Listed until they end (tornado, thunderstorm, flash flood..., and all of Canada's). The rest drop off the list when a message runs out, and come back with the next one, hours later at times. */
    static final Pattern LISTED_TO_THE_END = Pattern.compile("^(?:\\d+\\.\\w{4}\\.(?:TO|SV|FF|SQ|MA|EW|DS)\\.W\\.|eccc:)");

    /**
     * An emergency by its words only: told as one, but just below a declared one. When that comes, it's news again, with
     * its sound, so no wording that nobody has thought of can silence it.
     */
    static final double NAMED_ONLY = 2.75;

    /** The levels there are ({@link #dangerLevel}), as the notifications' ids have them. */
    static final double[] LEVELS = {0, 0.5, 1, 1.5, 2, 2.5, NAMED_ONLY, 3};

    private WarningRules() {}

    /** A warning to tell about, and what to note once it's been told. */
    static final class News {
        final JSONObject props;
        final String id;
        /** The event, or the message where it has no number. Without the place. */
        final String event;
        final String place;
        final long ends;
        final double level;
        /** From {@link #sinceTold}: it isn't over, only missing from this list ({@link #goneForGood}). */
        boolean gone;

        News(JSONObject props, String id, String event, String place, long ends, double level) {
            this.props = props;
            this.id = id;
            this.event = event;
            this.place = place;
            this.ends = ends;
            this.level = level;
        }
    }

    /** NWS event → the muteable category the settings use (mirrors alertCategory in lib/alerting/engine.ts). */
    static String category(String event) {
        return category(event, false);
    }

    /** {@code canada}: one of Environment Canada's, which has names of its own. */
    private static String category(String event, boolean canada) {
        String e = event.toLowerCase(Locale.US);
        if (e.contains("tornado")) return "tornado";
        if (canada) {
            if (e.matches("(?!freezing).*rain.*|.*(storm surge|coastal flood).*")) return "flood";
            if (e.matches(".*(squall|flash freeze|arctic outflow).*")) return "winter";
        }
        if (e.matches(".*(hurricane|tropical|typhoon|storm surge).*")) return "tropical";
        if (e.contains("severe thunderstorm")) return "severe";
        if (e.contains("flood")) return "flood";
        if (e.matches(".*(fire|red flag).*")) return "fire";
        if (e.matches(".*(winter|blizzard|ice storm|snow|sleet|freez|frost|wind chill|cold).*")) return "winter";
        if (e.contains("heat")) return "heat";
        if (e.matches(".*(wind|gale|dust storm).*")) return "wind";
        return "other";
    }

    /** The first value of a CAP parameter, or "". */
    static String param(JSONObject props, String key) {
        JSONObject params = props.optJSONObject("parameters");
        JSONArray v = params == null ? null : params.optJSONArray(key);
        return v == null ? "" : v.optString(0, "");
    }

    static boolean is(JSONObject props, String key, String value) {
        return value.equals(param(props, key));
    }

    static String str(JSONObject o, String key) {
        return o == null || o.isNull(key) ? "" : o.optString(key, "");
    }

    /** The text in capitals on one line: it's sent in lines of 69 letters, which can split any of the words looked for. */
    static String text(JSONObject props) {
        return oneLine(str(props, "description"));
    }

    private static String oneLine(String text) {
        return text.toUpperCase(Locale.US).replaceAll("\\s+", " ");
    }

    /** What can be one (CAN_BE in src/lib/alerts.ts): any other alert that has the words speaks of another's. */
    private static final Pattern CAN_BE_TORNADO = Pattern.compile("Tornado (?:Warning|Emergency)|Severe Weather Statement");
    private static final Pattern CAN_BE_FLOOD = Pattern.compile("Flash Flood (?:Warning|Statement|Emergency)");
    private static final Pattern EMERGENCY = Pattern.compile("\\b(TORNA[DG]O|FLOOD)(?: WARNING)? EMERGENC(?:Y|IES)\\b");
    /** What stands before one that isn't there, or not any more: "may need a Flash Flood Emergency". */
    private static final Pattern NOT_BEFORE = Pattern.compile("\\b(?:NEED A|FOLLOWED BY A|UPGRADE TO A|POTENTIAL FOR A|REPLACES THE|NO LONGER (?:IN |UNDER )?(?:AN?|THE)|(?:IS|WAS) NOT (?:YET )?(?:AN?|THE)) (?:FLASH )?$");
    /** And after it: "may be issued". */
    private static final Pattern NOT_AFTER = Pattern.compile("^(?: (?:MAY|WILL|MIGHT|COULD|WOULD) (?:BE (?:ISSUED|NECESSARY|NEEDED|DECLARED)|FOLLOW)| TO FOLLOW)\\b");
    /** That it's over, said of the emergency itself: right after it, or after its own place, "for Kerr County has expired". Farther on that's said of a watch, of the rain or of another place, and in doubt it stands. */
    private static final Pattern ENDED = Pattern.compile("^(?: CANCELL?ED\\b|(?: SITUATION)?(?: FOR (?:THE )?(?:(?! THE | - |\\b(?:TORNADO|STORM|WARNING|WATCH|ADVISORY|STATEMENT|EMERG|CONTINUE|REMAIN|UNTIL|WHE|RAIN|FLOOD|WATER|(?:BUT|IS|WAS|HAS|WILL)\\b))[^\\d.:;]){1,120})?,? (?:HAS|WAS|IS)(?: NOW| ALSO| BEEN)* (?:ENDED|EXPIRED|CANCELL?ED|DOWNGRADED|ALLOWED TO EXPIRE|NO LONGER IN EFFECT|OVER(?=$|\\.(?!\\.)|,| BUT | FOR ))\\b)(?!(?:(?!WARNING|WATCH|ADVISORY|STATEMENT).){0,200}\\b(?:ONLY|EXCEPT|(?:BUT|AND|IT|EMERGENCY) (?:IT )?(?:STILL )?(?:CONTINUES|REMAINS|(?:IS|HAS BEEN) (?:STILL|EXTENDED|EXPANDED))))");
    /** "For a flood emergency call 911." But "This is a FLASH FLOOD EMERGENCY, call 911" is one. */
    private static final Pattern ANY = Pattern.compile("(?:^|\\. )(?:FOR|IN) AN? (?:FLASH )?$");
    private static final Pattern CALL = Pattern.compile("^,? (?:PLEASE )?(?:CALL|DIAL)\\b");
    /** A flash flood warning's own words for it, mostly where a dam fails. */
    private static final Pattern PLAIN_EMERGENCY = Pattern.compile("\\b(?:THIS IS AN EMERGENCY|EMERGENCY FLOODING CONDITIONS|PUBLIC EMERGENCY)\\b");
    /** How an office declares one, mostly with the tag. */
    private static final String ANNOUNCED = "\\bTHIS IS AN? %1$s EMERGENCY\\b|(?:^\\W*|\\.\\.\\. ?|[.,*] )%1$s EMERGENCY FOR\\b(?![^.]*\\bCANCEL)";
    private static final Pattern TORNADO_ANNOUNCED = Pattern.compile(String.format(ANNOUNCED, "TORNADO"));
    private static final Pattern FLOOD_ANNOUNCED = Pattern.compile(String.format(ANNOUNCED, "FLASH FLOOD"));

    /**
     * Whether the words of a warning call it an emergency, in its text or its headline, for all of its area or a part. Any
     * mention counts but those that say it's over or not there yet: one too many is better than one too few (emergencyIn in src/lib/alerts.ts).
     */
    private static boolean named(JSONObject props, boolean flood) {
        if (!(flood ? CAN_BE_FLOOD : CAN_BE_TORNADO).matcher(str(props, "event")).matches()) return false;
        for (String s : new String[] {text(props), oneLine(param(props, "NWSheadline"))}) {
            for (Matcher m = EMERGENCY.matcher(s); m.find(); ) {
                if (m.group(1).equals("FLOOD") == flood && isOn(s.substring(0, m.start()), s.substring(m.end()))) return true;
            }
            if (flood && PLAIN_EMERGENCY.matcher(s).find()) return true;
        }
        return false;
    }

    /** Whether a mention with this before and after it says that there is one. */
    private static boolean isOn(String before, String after) {
        return !NOT_BEFORE.matcher(before).find() && !NOT_AFTER.matcher(after).find() && !ENDED.matcher(after).find() && !(ANY.matcher(before).find() && CALL.matcher(after).find());
    }

    /** By the NWS's tag for it, or announced in its text or headline: "...FLASH FLOOD EMERGENCY FOR ROSWELL...", "This is a FLASH FLOOD EMERGENCY for". */
    static boolean declared(JSONObject props, boolean flood) {
        if (is(props, flood ? "flashFloodDamageThreat" : "tornadoDamageThreat", "CATASTROPHIC")) return true;
        Pattern announced = flood ? FLOOD_ANNOUNCED : TORNADO_ANNOUNCED;
        return named(props, flood) && (announced.matcher(text(props)).find() || announced.matcher(oneLine(param(props, "NWSheadline"))).find());
    }

    /** Declared, or by its words all the same. */
    static boolean tornadoEmergency(JSONObject props) {
        return is(props, "tornadoDamageThreat", "CATASTROPHIC") || named(props, false);
    }

    static boolean floodEmergency(JSONObject props) {
        return is(props, "flashFloodDamageThreat", "CATASTROPHIC") || named(props, true);
    }

    /** Whether it's a tornado warning ("tornado"), a flash flood warning ("flood") or anything else (""), also an emergency sent in another kind of alert (warningKind and slabLevel in src/lib/warning-advice.ts). */
    static String danger(JSONObject props) {
        String event = str(props, "event");
        if (event.matches(".*(Watch|Advisory|Discussion)$")) return "";
        if (tornadoEmergency(props) || "Tornado Warning".equals(event)) return "tornado";
        return (floodEmergency(props) && !event.contains("Tornado")) || "Flash Flood Warning".equals(event) ? "flood" : "";
    }

    /** Whether it's a storm surge warning: the sea comes in, and what's low is no shelter (isFlooding in src/lib/warning-advice.ts). */
    static boolean surge(JSONObject props) {
        return "Storm Surge Warning".equals(str(props, "event"));
    }

    /** Whether it's for the core of a hurricane: to take cover as in a tornado (warningKind "wind" on the page). */
    static boolean extremeWind(JSONObject props) {
        return "Extreme Wind Warning".equals(str(props, "event"));
    }

    static boolean hurricane(JSONObject props) {
        return str(props, "event").matches("(Hurricane|Typhoon) Warning");
    }

    private static final Pattern ACT_NOW = Pattern.compile("(?i)tornado|extreme wind|special marine|thunderstorm|flash flood|snow ?squall|dust storm|tsunami|storm surge|^(hurricane|typhoon) warning|evacuation|shelter in place|civil (danger|emergency)|nuclear|radiological|hazardous materials|law enforcement|^fire warning");

    /** Whether it's one of those that lead the app's page, red or orange (slabLevel in src/lib/warning-advice.ts). */
    static boolean leads(JSONObject props) {
        // Canada's come with it, by their color (src/lib/canada-advice.ts).
        JSONObject advice = props.optJSONObject("advice");
        if (advice != null) return !advice.isNull("level");
        String event = str(props, "event");
        if (event.matches(".*(Watch|Advisory|Discussion)$")) return false;
        if (tornadoEmergency(props) || floodEmergency(props) || (!CanadaText.is(props) && AlertReader.unknownDanger(event))) return true;
        if (CivilOrders.ordered(props)) return true;
        // Gales and storms at sea never do, whatever their text says.
        if (WidgetWarning.atSea(event)) return false;
        return event.matches(".*(Warning|Emergency)$|.*Evacuation Immediate.*") && (dangerousSituation(props) || is(props, "thunderstormDamageThreat", "DESTRUCTIVE") || ACT_NOW.matcher(event).find());
    }

    /** Whether the page has it red, of those that lead it: under these people take cover, or it's an emergency. The others are orange (slabLevel there). */
    static boolean red(JSONObject props) {
        if (!leads(props)) return false;
        JSONObject advice = props.optJSONObject("advice");
        if (advice != null) return "red".equals(advice.optString("level"));
        String event = str(props, "event");
        if (tornadoEmergency(props) || floodEmergency(props)) return true;
        if (!CanadaText.is(props) && AlertReader.unknownDanger(event)) return event.toLowerCase(Locale.US).contains("emergency");
        return event.toLowerCase(Locale.US).contains("tornado") || extremeWind(props) || dangerousSituation(props) || is(props, "thunderstormDamageThreat", "DESTRUCTIVE");
    }

    /** Red only by "a particularly dangerous situation", of a kind that runs for days: after all that asks to act now (urgency in src/lib/warning-advice.ts). */
    static boolean onlyInWords(JSONObject props) {
        String event = str(props, "event");
        return leads(props) && !event.equals("Local Area Emergency") && props.optJSONObject("advice") == null && !tornadoEmergency(props) && !floodEmergency(props) && !AlertReader.unknownDanger(event)
                && dangerousSituation(props) && !ACT_NOW.matcher(event).find();
    }

    /** As urgent as a red one, though it's orange. */
    static boolean tsunami(JSONObject props) {
        return leads(props) && props.optJSONObject("advice") == null && !tornadoEmergency(props) && !floodEmergency(props) && str(props, "event").toLowerCase(Locale.US).contains("tsunami");
    }

    /** A tornado or thunderstorm watch (isStormWatch in src/lib/warning-advice.ts). */
    static boolean watches(JSONObject props) {
        return str(props, "event").matches("(?i)(tornado|severe thunderstorm) watch");
    }

    /** WET_WARNING in src/lib/warning-advice.ts. */
    private static final Pattern WET_WARNING = Pattern.compile("(?i)(winter storm|ice storm|tropical storm|snowstorm|blizzard|squall|snow|snowfall|rain|rainfall) warning$");

    /** Whether the briefing promises no dry weather under it: one that leads the page, a storm watch, or one of rain or snow that begins before the end of the place's day, or within 18 hours (noDry in src/lib/alerting/extras.ts). Asked of those in effect. {@code offsetMs}: how far the place's clocks are ahead of UTC. */
    static boolean noDry(JSONObject props, long now, long offsetMs) {
        if (leads(props) || watches(props)) return true;
        long onset = IsoTime.parse(str(props, "onset"));
        return WET_WARNING.matcher(str(props, "event")).find() && (onset == IsoTime.NONE || onset <= now + Math.max(18 * 3_600_000L, 86_400_000L - (now + offsetMs) % 86_400_000L));
    }

    /** Called a "particularly dangerous situation". */
    static boolean dangerousSituation(JSONObject props) {
        return is(props, "tornadoDamageThreat", "CONSIDERABLE") || text(props).contains("PARTICULARLY DANGEROUS SITUATION");
    }

    /** A thunderstorm that may bring a tornado. Tornado warnings have this tag too, where it says nothing. */
    static boolean tornadoPossible(JSONObject props) {
        return is(props, "tornadoDetection", "POSSIBLE") && "Severe Thunderstorm Warning".equals(str(props, "event"));
    }

    /** How bad a river flood is, 0 to 2 (major, or a record). Only its WHAT line says that: what follows names floods of higher water too. */
    static int floodLevel(JSONObject props) {
        Matcher what = WHAT.matcher("Flood Warning".equals(str(props, "event")) ? text(props) : "");
        if (!what.find()) return 0;
        return MAJOR.matcher(what.group(1)).find() ? 2 : MODERATE.matcher(what.group(1)).find() ? 1 : 0;
    }

    /**
     * 0 none, 1 tornado observed or a considerable thunderstorm or moderate flooding, 2 PDS or destructive or considerable
     * or major flooding, 3 tornado or flash flood emergency ({@link #NAMED_ONLY} by its words only). A thunderstorm that may bring a tornado is a half more. Canada's: 1 orange, 2 red.
     */
    static double dangerLevel(JSONObject props) {
        // Canada says it by color: orange, red.
        if (CanadaText.is(props)) return "Extreme".equals(str(props, "severity")) ? 2 : "Severe".equals(str(props, "severity")) ? 1 : 0;
        if (declared(props, false) || declared(props, true)) return 3;
        if (tornadoEmergency(props) || floodEmergency(props)) return NAMED_ONLY;
        CivilOrders order = CivilOrders.in(props);
        if (order != null && order.is != CivilOrders.Is.LIFTED) return order.is == CivilOrders.Is.ORDERED ? 2 : 1;
        double level = floodLevel(props);
        if (dangerousSituation(props) || is(props, "flashFloodDamageThreat", "CONSIDERABLE") || is(props, "thunderstormDamageThreat", "DESTRUCTIVE")) level = 2;
        else if (is(props, "thunderstormDamageThreat", "CONSIDERABLE") || is(props, "tornadoDetection", "OBSERVED")) level = 1;
        return tornadoPossible(props) ? level + 0.5 : level;
    }

    /** Whether the settings ask for this kind: warnings, emergencies and evacuation orders, or everything ("all"), without the muted groups. */
    static boolean wanted(JSONObject props, JSONObject settings) {
        String event = str(props, "event");
        boolean all = "all".equals(settings.optString("level", "warnings"));
        if (!all && !event.matches("(?i).*(warning|emergency|evacuation).*") && !tornadoEmergency(props) && !floodEmergency(props)) return false;
        JSONObject categories = settings.optJSONObject("categories");
        return categories == null || categories.optBoolean(category(event, CanadaText.is(props)), true);
    }

    /** Hurricane, tropical storm and storm surge warnings never have an end: they're taken back. */
    private static final Pattern NEVER_ENDS = Pattern.compile("(?i)(?:Hurricane|Typhoon|Tropical Storm|Storm Surge) (?:Warning|Watch)");
    /** An event line that says "no end". Those of storms always have one, so there it's a mistake, and the message's own time counts. */
    private static final Pattern NO_END = Pattern.compile("^/O\\.[A-Z]{3}\\.[A-Z]{4}\\.(?!(?:TO|SV|FF|SQ|MA|EW|DS)\\.W\\.)[A-Z]{2}\\.[A-Z]\\.\\d{4}\\.\\d{6}T\\d{4}Z-000000T0000Z/");
    /** One without an end counts as going on this long after its last message has run out: bulletins can be hours late. */
    static final long HOLD_MS = 6 * HOUR;

    /**
     * Whether it goes on until further notice (openEnded in src/lib/alerting/told.ts). Then its message only runs out:
     * the next one comes a few hours later, and read as the warning's end it would sound like the all-clear.
     */
    static boolean openEnded(JSONObject props) {
        boolean says = text(props).contains("UNTIL FURTHER NOTICE") || (param(props, "NWSheadline") + " " + str(props, "headline")).toUpperCase(Locale.US).contains("UNTIL FURTHER NOTICE");
        if (CanadaText.is(props)) return says && str(props, "ends").isEmpty();
        boolean never = NEVER_ENDS.matcher(str(props, "event")).matches();
        boolean noEnd = NO_END.matcher(eventLine(props)).find();
        if (!str(props, "ends").isEmpty()) return never && noEnd;
        return never || noEnd || says;
    }

    /** When it ends (else when its message does), as the NWS writes it. */
    static String endText(JSONObject props) {
        String ends = str(props, "ends");
        return ends.isEmpty() ? str(props, "expires") : ends;
    }

    /** When it ends (else when its message does), or {@link IsoTime#NONE}. */
    static long endOf(JSONObject props) {
        return IsoTime.parse(endText(props));
    }

    /** The event line of a message (VTEC, "/O.EXT.KTAE.FF.W.0062.…/"): of several, the first still going. */
    static String eventLine(JSONObject props) {
        JSONObject params = props.optJSONObject("parameters");
        JSONArray lines = params == null ? null : params.optJSONArray("VTEC");
        for (int i = 0; lines != null && i < lines.length(); i++) if (!OVER.matcher(lines.optString(i)).find()) return lines.optString(i);
        return param(props, "VTEC");
    }

    /**
     * The time to go by for the widget's warning ({@code alert} in its snapshot): the phone's, less what it was ahead
     * when that was written. With a clock two hours fast, a warning in effect was gone from the widget.
     */
    static long widgetNow(JSONObject alert, long phoneNow) {
        return alert == null ? phoneNow : phoneNow - Math.max(0, alert.optLong("fast", 0));
    }

    /** A real one, in effect: not a test, ended, cancelled or replaced by another warning. */
    static boolean inEffect(JSONObject props, long now) {
        String event = str(props, "event");
        return !event.isEmpty() && !event.toLowerCase(Locale.US).contains("test message") && !isOver(props, now);
    }

    /** The message itself says that its warning is cancelled, replaced or past its end. */
    static boolean isOver(JSONObject props, long now) {
        long end = endOf(props);
        return "Cancel".equalsIgnoreCase(str(props, "messageType")) || (end != IsoTime.NONE && end <= now && !openEnded(props)) || OVER.matcher(eventLine(props)).find();
    }

    private static String idOf(JSONObject props) {
        return str(props, "id").isEmpty() ? str(props, "event") + "-" + str(props, "sent") : str(props, "id");
    }

    /** What a message is known by: its event (the message itself where that has no number), itself, and the messages it says it updates. */
    static List<String> namesOf(JSONObject props, JSONObject told, String place) {
        String id = idOf(props);
        long sent = IsoTime.parse(str(props, "sent"));
        List<String> names = new ArrayList<>();
        names.add(id);
        names.add(id);
        long first = sent;
        JSONArray refs = props.optJSONArray("references");
        for (int i = 0; refs != null && i < refs.length(); i++) {
            JSONObject ref = refs.optJSONObject(i);
            if (!str(ref, "identifier").isEmpty()) names.add(str(ref, "identifier"));
            long at = IsoTime.parse(str(ref, "sent"));
            if (at != IsoTime.NONE) first = Math.min(first, at);
        }
        Matcher m = EVENT.matcher(eventLine(props));
        if (m.find()) {
            // Numbers start over every year. In January, one still going since last year has last year's.
            Calendar began = Calendar.getInstance(TimeZone.getTimeZone("UTC"), Locale.US);
            began.setTimeInMillis(first);
            String before = (began.get(Calendar.YEAR) - 1) + "." + m.group(2);
            String event = began.get(Calendar.YEAR) + "." + m.group(2);
            if (!"NEW".equals(m.group(1)) && !told.has(event + "@" + place) && told.optLong(before + "@" + place, 0) >= sent) event = before;
            names.set(0, event);
        }
        return names;
    }

    /** Two messages of one event can be out at once: the more dangerous counts, then the newer. */
    private static boolean above(JSONObject a, JSONObject b) {
        int more = Double.compare(dangerLevel(a), dangerLevel(b));
        return more > 0 || (more == 0 && IsoTime.parse(str(a, "sent")) > IsoTime.parse(str(b, "sent")));
    }

    /**
     * The alerts at a place that are news. For one told about before, its end and danger are brought up to date in
     * {@code told} and {@code levels} whatever comes of it. The news itself is noted with {@link #remember}, once it
     * has been shown.
     */
    static Collection<News> newsFor(JSONObject told, JSONObject levels, List<JSONObject> alerts, String place, long now) throws JSONException {
        return newsFor(told, levels, new JSONObject(), alerts, place, now);
    }

    /** {@code rang}: with it a storm surge that is much higher now is news again ({@link Surges}), and a flash flood once a dam fails ({@link Dams}). */
    static Collection<News> newsFor(JSONObject told, JSONObject levels, JSONObject rang, List<JSONObject> alerts, String place, long now) throws JSONException {
        Map<String, News> news = new LinkedHashMap<>();
        for (JSONObject props : alerts) {
            if (!inEffect(props, now)) continue;
            long ends = endOf(props);
            if (ends == IsoTime.NONE) ends = now + HOLD_MS;
            else if (openEnded(props)) ends = Math.max(ends, now) + HOLD_MS;
            List<String> names = namesOf(props, told, place);
            String event = names.get(0);
            double was = -1;
            List<String> known = new ArrayList<>();
            for (String name : names) {
                String key = name + "@" + place;
                if (!told.has(key)) continue;
                known.add(key);
                was = Math.max(was, levels.optDouble(key, 0));
                ends = Math.max(ends, told.optLong(key, 0));
            }
            News item = new News(props, idOf(props), event, place, ends, dangerLevel(props));
            if (was >= 0) remember(told, levels, new News(props, item.id, event, place, ends, was));
            if (item.level <= was) {
                if (known.isEmpty() || !(Dams.since(rang, props, known) || Surges.hasRisen(rang, props, known, now))) continue;
                item = new News(props, item.id, event, place, ends, was);
            }
            News other = news.get(event);
            if (other == null || above(props, other.props)) news.put(event, item);
        }
        return news.values();
    }

    /** How grave a warning is; -1 when that can't be told: it's told all the same. */
    static double gravity(JSONObject props, long now) {
        try {
            return WidgetWarning.urgency(props, now);
        } catch (RuntimeException e) {
            return -1;
        }
    }

    /** Android sorts the notifications of an app by these, from A to Z: the graver, the smaller. */
    static String sortKey(double gravity) {
        return String.format(Locale.US, "%07d", 5_000_000 - Math.round(Math.max(-1, Math.min(gravity, 9_999)) * 100));
    }

    /**
     * News in the order it's told: the gravest first, as the page has it (urgency in src/lib/warning-advice.ts), then the
     * newest; a phone may end the check at any moment, and of two sounds within a second Android plays only one. After them
     * the rivers' floods, the worst first, with a sound: the others may come without. Every one that came in is in what
     * comes out: one that can't be ranked goes last.
     */
    static List<News> gravestFirst(Collection<News> news, long now) {
        Map<News, Double> ranks = new IdentityHashMap<>();
        List<News> others = new ArrayList<>();
        List<News> floods = new ArrayList<>();
        for (News n : news) {
            (Floods.is(n.props) ? floods : others).add(n);
            ranks.put(n, gravity(n.props, now));
        }
        Collections.sort(others, (a, b) -> {
            int graver = Double.compare(ranks.get(b), ranks.get(a));
            return graver != 0 ? graver : Long.compare(IsoTime.parse(str(b.props, "sent")), IsoTime.parse(str(a.props, "sent")));
        });
        Collections.sort(floods, (a, b) -> Double.compare(b.level, a.level));
        others.addAll(floods);
        return others;
    }

    /**
     * What there is to say now about the events told about at a place, for notifications that are still showing: the
     * event's message among all that are listed there, or none ({@code props} null) when it's over or has left the place.
     * One that isn't listed and may still go on is left out ({@code runs}, by {@code listNow}, the time where the list
     * comes from: on a phone whose clock is slow, a late bulletin would look taken back).
     */
    static List<News> sinceTold(JSONObject told, JSONObject levels, List<JSONObject> alerts, String place, long now, JSONObject runs, long listNow) {
        List<News> out = new ArrayList<>();
        for (Iterator<String> it = told.keys(); it.hasNext(); ) {
            String key = it.next();
            if (!key.endsWith("@" + place)) continue;
            String event = key.substring(0, key.length() - place.length() - 1);
            boolean listed = false;
            JSONObject latest = null;
            for (JSONObject props : alerts) {
                if (!namesOf(props, told, place).contains(event)) continue;
                listed = true;
                if (inEffect(props, now) && (latest == null || above(props, latest))) latest = props;
            }
            if (!listed && told.optLong(key, 0) > now && !LISTED_TO_THE_END.matcher(event).find() && runs.optLong(key, 0) <= listNow) continue;
            News n = new News(latest, "", event, place, told.optLong(key, 0), levels.optDouble(key, 0));
            n.gone = !listed && n.ends > now;
            out.add(n);
        }
        return out;
    }

    /** For a message whose warning has an end: it's listed to that end. */
    private static final long TO_THE_END = 8_640_000_000_000_000L;

    /**
     * Notes from a place's whole list until when the last message about each event stays there. Missing before that, it was
     * cancelled, replaced or lowered; after that, which only happens to one without an end, the next bulletin may only be
     * late (noteRuns in told-more.ts, which says how that is known).
     */
    static void noteRuns(JSONObject runs, JSONObject told, List<JSONObject> alerts, String place, long now) throws JSONException {
        for (JSONObject props : alerts) {
            long until = IsoTime.parse(str(props, "expires"));
            if (!inEffect(props, now) || until == IsoTime.NONE) continue;
            String key = namesOf(props, told, place).get(0) + "@" + place;
            if (told.has(key)) runs.put(key, openEnded(props) || endOf(props) == IsoTime.NONE ? until : TO_THE_END);
        }
    }

    /** Notes that this was told. Its earlier end and danger give way to these. */
    static void remember(JSONObject told, JSONObject levels, News n) throws JSONException {
        for (String name : new String[] {n.event, n.id}) {
            told.put(name + "@" + n.place, n.ends);
            levels.put(name + "@" + n.place, n.level);
        }
    }

    /** The town on the screen, for whom that is watched beside one's own (LOOKING_PLACE_ID in src/lib/alerting/types.ts). */
    static final String LOOKING = "looking";

    /**
     * One warning rings once for a person, wherever they look (heardAlready in src/lib/alerting/watch.ts): a town that's only
     * on the screen doesn't ring for what one's own or a saved place was told, unless it has become worse. Never the other way.
     */
    static boolean heardAlready(JSONObject told, JSONObject levels, News n, Set<String> watched, long now) {
        if (!LOOKING.equals(n.place)) return false;
        for (String id : watched) {
            String theirs = n.event + "@" + id;
            if (!LOOKING.equals(id) && told.optLong(theirs, 0) > now && levels.optDouble(theirs, 0) >= n.level) return true;
        }
        return false;
    }

    /** Where a place was when its warning's notification was shown (spotTold in told.ts): the notification's id has that spot in it, and "My location" moves on. */
    static String spotTold(JSONObject spots, String event, String place, String here) {
        return spots.optString(event + "@" + place, here);
    }

    /**
     * Whether two places count as one (src/lib/same-spot.ts): never in two countries, within a kilometre in one, and within
     * 300 m where a country isn't known (""). Not told is worse than told twice.
     */
    static boolean isSameSpot(double lat, double lon, String country, double lat2, double lon2, String country2) {
        boolean known = !country.isEmpty() && !country2.isEmpty();
        if (known && !country.equals(country2)) return false;
        double dy = (lat - lat2) * 111.195;
        double dx = (lon - lon2) * 111.195 * Math.cos(Math.toRadians((lat + lat2) / 2));
        return Math.sqrt(dx * dx + dy * dy) < (known ? 1 : 0.3);
    }

    /** How far a place is from a spot that something was told at ("35.222,-97.440"). An unknown one is nowhere near. */
    static double kmFrom(String spot, double lat, double lon) {
        String[] at = spot.split(",");
        try {
            double dy = (lat - Double.parseDouble(at[0])) * 111.195;
            double dx = (lon - Double.parseDouble(at[1])) * 111.195 * Math.cos(Math.toRadians(lat));
            return Math.sqrt(dx * dx + dy * dy);
        } catch (RuntimeException e) {
            return Double.POSITIVE_INFINITY;
        }
    }

    /** Nearer than any two places that are told about apart: then it's the same one. */
    private static final double HERE_KM = 0.3;
    /** My location is still about where it was told. */
    private static final double THERE_KM = 1.2;

    /** Whether a place is where its warning was told (isAt in src/lib/alerting/watch.ts). Notes from before had a spot to two decimals only: up to 0.75 km off. */
    static boolean isAt(String spot, double lat, double lon) {
        return kmFrom(spot, lat, lon) < HERE_KM + (spot.matches(".*\\.\\d{3}.*") ? 0 : 0.75);
    }

    /**
     * {@code place} has been told what was told here under another id (takeOverTold in src/lib/alerting/watch.ts), and only
     * that: My location brings along what it was told at work. Of several notes the one told the worst, and none past its
     * end. {@code watched}: where those places are that are told about themselves.
     */
    static void takeOver(JSONObject told, JSONObject levels, JSONObject spots, String place, double lat, double lon, Map<String, double[]> watched, long now) throws JSONException {
        List<String> keys = new ArrayList<>();
        for (Iterator<String> it = told.keys(); it.hasNext(); ) keys.add(it.next());
        Set<String> taken = new HashSet<>();
        for (String key : keys) {
            int at = key.lastIndexOf('@');
            String id = key.substring(at + 1);
            String mine = key.substring(0, at + 1) + place;
            String spot = spots.optString(key);
            if (id.equals(place) || told.optLong(key, 0) <= now || (told.has(mine) && !(taken.contains(mine) && levels.optDouble(key, 0) > levels.optDouble(mine, 0)))) continue;
            double[] its = watched.get(id);
            boolean here = kmFrom(spot, lat, lon) < HERE_KM && (its == null || kmFrom(spot, its[0], its[1]) >= THERE_KM);
            if (!here) continue;
            taken.add(mine);
            told.put(mine, told.optLong(key));
            levels.put(mine, levels.optDouble(key, 0));
            spots.put(mine, spot);
        }
    }

    /** For every watched place at once, before anything is told or taken down: the checks go place by place. */
    static void takeOver(JSONObject told, JSONObject levels, JSONObject spots, Map<String, double[]> watched, long now) throws JSONException {
        for (Map.Entry<String, double[]> p : watched.entrySet()) takeOver(told, levels, spots, p.getKey(), p.getValue()[0], p.getValue()[1], watched, now);
        // Two that change ids, as when the town on the screen becomes one's own: the first has its note under the other's id by
        // now, and what the other was told here lies under one that nobody watches any more (takeOverTold in watch.ts).
        List<String> keys = new ArrayList<>();
        for (Iterator<String> it = told.keys(); it.hasNext(); ) keys.add(it.next());
        for (String mine : keys) {
            int at = mine.lastIndexOf('@');
            double[] p = watched.get(mine.substring(at + 1));
            if (p == null || !isAnothers(spots, mine.substring(0, at), mine.substring(at + 1), watched)) continue;
            for (String key : keys) {
                if (key.lastIndexOf('@') != at || !key.startsWith(mine.substring(0, at + 1)) || watched.containsKey(key.substring(at + 1)) || kmFrom(spots.optString(key), p[0], p[1]) >= HERE_KM || told.optLong(key, 0) <= now) continue;
                told.put(mine, told.optLong(key));
                levels.put(mine, levels.optDouble(key, 0));
                spots.put(mine, spots.optString(key));
                break;
            }
        }
    }

    /**
     * Of two places noted with one spot, because the first was saved, the notification is the nearer one's (isAnothers in
     * src/lib/alerting/watch.ts). Only of those that are watched now: nobody else would keep it up to date.
     */
    static boolean isAnothers(JSONObject spots, String event, String place, Map<String, double[]> watched) {
        String spot = spots.optString(event + "@" + place);
        double[] mine = watched.get(place);
        if (spot.isEmpty() || mine == null) return false;
        for (Map.Entry<String, double[]> o : watched.entrySet()) {
            if (!o.getKey().equals(place) && spot.equals(spots.optString(event + "@" + o.getKey())) && kmFrom(spot, o.getValue()[0], o.getValue()[1]) < kmFrom(spot, mine[0], mine[1])) return true;
        }
        return false;
    }

    /** The spot in the id of a place's notification: where it was when it was told, unless that notification is another's by now. */
    static String spotFor(JSONObject spots, String event, String place, String here, Map<String, double[]> watched) {
        return isAnothers(spots, event, place, watched) ? here : spotTold(spots, event, place, here);
    }

    /**
     * Notifications nobody looks after any more, of places that aren't watched now (leftBehind in src/lib/alerting/watch.ts):
     * over by what they say, or a watched place within a kilometre has one for the same warning. The keys in {@code spots}.
     */
    static List<String> leftBehind(JSONObject told, JSONObject spots, Map<String, double[]> watched, long now) {
        List<String> out = new ArrayList<>();
        for (Iterator<String> it = spots.keys(); it.hasNext(); ) {
            String key = it.next();
            int at = key.lastIndexOf('@');
            String event = key.substring(0, at);
            String spot = spots.optString(key);
            if (watched.containsKey(key.substring(at + 1))) continue;
            boolean over = told.optLong(key, 0) <= now;
            boolean taken = false;
            for (Map.Entry<String, double[]> p : watched.entrySet()) {
                String theirs = event + "@" + p.getKey();
                taken |= spot.equals(spots.optString(theirs));
                over |= told.has(theirs) && kmFrom(spot, p.getValue()[0], p.getValue()[1]) < THERE_KM;
            }
            if (over && !taken) out.add(key);
        }
        return out;
    }

    /**
     * A notification is gone, so what it said hasn't been told any more: neither to {@code place} nor to any other with a
     * note of it (untell in src/lib/alerting/watch.ts), also of what is only noted by the messages' ids.
     */
    static void untell(JSONObject told, JSONObject levels, JSONObject spots, String event, String spot, String place) {
        untell(told, levels, spots, event, spot, place, null, 0);
    }

    /**
     * The same for what {@link #sinceTold} says is over or gone. One of LISTED_TO_THE_END that goes on after all is news
     * too: extended at the last moment, a list that's a minute old still has it ending. Not where the new end is known
     * here already: closed by hand, it would sound each time that one of the NWS's servers is behind the other.
     */
    static void untell(JSONObject told, JSONObject levels, JSONObject spots, News n, String spot, String place, Map<String, double[]> watched, long now) {
        boolean ended = LISTED_TO_THE_END.matcher(n.event).find() && n.ends <= now;
        untell(told, levels, spots, n.event, spot, place, n.gone || ended ? null : watched, now);
    }

    /**
     * The same when it went because it's over by what {@code place} was told, with {@code watched}: those keep their notes
     * who were told the same. Some warnings run out and come back with the next message.
     */
    static void untell(JSONObject told, JSONObject levels, JSONObject spots, String event, String spot, String place, Map<String, double[]> watched, long now) {
        Set<String> places = new HashSet<>();
        places.add(place);
        for (Iterator<String> it = spots.keys(); it.hasNext(); ) {
            String k = it.next();
            int at = k.lastIndexOf('@');
            if (k.substring(0, at).equals(event) && spot.equals(spots.optString(k))) places.add(k.substring(at + 1));
        }
        for (String id : places) {
            String key = event + "@" + id;
            if (watched != null && (id.equals(place) || (watched.containsKey(id) && told.optLong(key, 0) <= now))) continue;
            List<String> gone = new ArrayList<>();
            for (Iterator<String> it = told.keys(); it.hasNext(); ) {
                String k = it.next();
                if (k.equals(key) || (k.endsWith("@" + id) && !spots.has(k))) gone.add(k);
            }
            for (String k : gone) {
                told.remove(k);
                levels.remove(k);
            }
            spots.remove(key);
        }
    }

    /**
     * Whether a warning has really left the place, now that the list of {@code listAt} lacks it (goneForGood in told.ts):
     * cancelled for a part and continued for the rest, it can be missing between the two messages. {@code missing}: the
     * time of the first list without it, by the NWS's clock. Below zero: none has been yet, and those from before that
     * time don't count: a list of that time had it ({@link #stillListed}), or our server told this phone of it then ({@link #pushed}).
     */
    static boolean goneForGood(JSONObject missing, String event, String place, long listAt) throws JSONException {
        String key = event + "@" + place;
        if (listAt == IsoTime.NONE) return false;
        if (missing.has(key)) {
            long since = missing.optLong(key);
            if (since >= 0) return listAt - since >= 60_000L;
            if (listAt <= -since) return false;
        }
        missing.put(key, listAt);
        return false;
    }

    /** Notes that the list of {@code listAt} has the warning. One of the NWS's servers can be minutes behind the others: a list from before that isn't missing it (stillListed in told.ts). */
    static void stillListed(JSONObject missing, String event, String place, long listAt) throws JSONException {
        String key = event + "@" + place;
        if (listAt == IsoTime.NONE) missing.remove(key);
        else if (Math.abs(missing.optLong(key, 0)) <= listAt) missing.put(key, -listAt);
    }

    /** {@code down}: the first list without a warning whose notification was taken down for that, by event and the place's spot. A list from before it still has the warning, and that's no news (wasTakenDown in told.ts). */
    static boolean wasTakenDown(JSONObject down, String event, String spot, long listAt) {
        return listAt != IsoTime.NONE && listAt < down.optLong(event + "@" + spot, 0);
    }

    /** Drops those no server can be behind by. */
    static void forgetDown(JSONObject down, long now) {
        List<String> old = new ArrayList<>();
        for (Iterator<String> it = down.keys(); it.hasNext(); ) {
            String key = it.next();
            if (down.optLong(key, 0) + KEEP_MS < now) old.add(key);
        }
        for (String key : old) down.remove(key);
    }

    /** Notes that our server told of this at {@code now}: the NWS's lists from before that can't know of it. */
    static void pushed(JSONObject missing, News n, long now) throws JSONException {
        missing.put(n.event + "@" + n.place, -now);
    }

    /** Drops the spots, and the times in {@link #goneForGood}, of what {@link #forget} dropped. */
    static void forgetOthers(JSONObject spots, JSONObject told) {
        List<String> gone = new ArrayList<>();
        for (Iterator<String> it = spots.keys(); it.hasNext(); ) {
            String key = it.next();
            if (!told.has(key)) gone.add(key);
        }
        for (String key : gone) spots.remove(key);
    }

    /** Drops what ended long enough ago. */
    static void forget(JSONObject told, JSONObject levels, long now) {
        List<String> gone = new ArrayList<>();
        for (Iterator<String> it = told.keys(); it.hasNext(); ) {
            String key = it.next();
            if (told.optLong(key, 0) + KEEP_MS < now) gone.add(key);
        }
        for (String key : gone) told.remove(key);
        gone.clear();
        for (Iterator<String> it = levels.keys(); it.hasNext(); ) {
            String key = it.next();
            if (!told.has(key)) gone.add(key);
        }
        for (String key : gone) levels.remove(key);
    }
}
