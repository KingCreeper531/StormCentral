package io.github.kingcreeper531.stormcentral;

import org.json.JSONObject;

import java.text.SimpleDateFormat;
import java.util.ArrayList;
import java.util.Calendar;
import java.util.Date;
import java.util.List;
import java.util.Locale;
import java.util.TimeZone;
import java.util.regex.Pattern;

/**
 * What a warning's notification says: what to do where minutes count, how long it lasts, what makes it dangerous, and
 * what's coming in the weather service's own words. As the
 * page words it (warningNotification in src/lib/alerting/engine.ts). Nothing of Android in here, so it's tested
 * without a phone.
 */
final class WarningText {

    private static final long DAY = 24 * 3_600_000L;

    private WarningText() {}

    /** {@code all}: everything listed for the place, to say it when it's under a tornado and a flash flood warning at once. */
    static String body(JSONObject props, List<JSONObject> all, long now, PlaceClock clock, boolean es, boolean h24) {
        return body(props, all, now, clock, es, h24, false, "");
    }

    /**
     * {@code clock}: the place's; Canada's times are written by it already. {@code example}: for a place nobody chose, so
     * what to do is for whoever is there, and they're asked (src/lib/alerting/named-place.ts). {@code place}: its name,
     * to find it in the bulletin.
     */
    static String body(JSONObject props, List<JSONObject> all, long now, PlaceClock clock, boolean es, boolean h24, boolean example, String place) {
        if (CanadaText.is(props)) return CanadaText.body(props, now, es, h24);
        // A river's flood says which one, how bad it gets and when it's highest (floodLead in src/lib/rivers.ts).
        String river = Rivers.lead(props, now, es);
        String lead = (Rivers.says(props) ? river : says(props, es) + " " + river).trim();
        // A flash flood called considerable, said once: in English with the bulletin's own line, unless that has the stronger word.
        String said = Said.detail(props);
        String tag = considerable(es);
        boolean flash = lead.contains(tag);
        if (flash) lead = lead.replace(tag + ", ", "").replace(tag + ".", "").replaceAll(" {2,}", " ").trim();
        boolean tagged = flash && !es && !Said.graveFlood(said);
        if (es && river.isEmpty() && event(props).toLowerCase(Locale.US).contains("flood")) {
            String flood = FloodCause.says(Said.floodLine(props), WarningRules.str(props, "event"), flash);
            // Behind that it's a particularly dangerous situation.
            int at = lead.startsWith(DANGEROUS) ? DANGEROUS.length() : 0;
            lead = (lead.substring(0, at) + " " + flood + " " + lead.substring(at).trim()).replaceAll(" {2,}", " ").trim();
        }
        String[] also = also(props, all, now, es);
        String danger = WarningRules.danger(props);
        // On a locked phone some forty letters are read, so what to do comes first, and where, if water is there too:
        // never up a hill and into a tornado, nor into a basement that floods. Then when.
        String act = example || !on(props, now) ? "" : also != null && !also[1].isEmpty() && away(props) ? also[1] : (whatToDo(props, all, now, es) + " " + (also == null ? "" : also[1])).trim();
        String water = Said.surge(props, es);
        List<String> parts = new ArrayList<>();
        if (act.isEmpty()) parts.add(lead);
        else {
            parts.add(act);
            parts.add(water);
            if (danger.equals("tornado")) parts.add(Said.near(props, place, now, clock, es, h24));
        }
        parts.add(when(props, now, clock, es, h24));
        if (!act.isEmpty()) parts.add(lead);
        // To a reader of Spanish what to do, as the bulletin's words are English; or those with a word before them.
        String own = !es ? "" : also != null || !act.isEmpty() ? " " : hurricane(props) ? whatToDo(props, all, now, true) : OwnAdvice.line(event(props), WarningRules.dangerousSituation(props) || WarningRules.is(props, "thunderstormDamageThreat", "DESTRUCTIVE"), WarningRules.floodEmergency(props));
        if (example && (also == null || also[1].isEmpty()) && on(props, now)) {
            if (es && !danger.isEmpty()) own = " ";
            if (danger.equals("tornado")) parts.add(es ? "Si estás ahí: refúgiate ahora." : "If you're there: take cover now.");
            else if (danger.equals("flood")) parts.add(es ? "Si estás ahí: ve a un terreno más alto ahora." : "If you're there: move to higher ground now.");
        }
        if (also != null) parts.add(act.isEmpty() ? (also[0] + " " + also[1]).trim() : also[0]);
        String detail;
        if (!river.isEmpty()) detail = es ? "Nunca cruces una calle o carretera inundada, ni en auto ni a pie." : "Never drive or walk through water on a road.";
        else if (!water.isEmpty()) detail = act.isEmpty() ? (own + " " + water).trim() : "";
        else if (!own.isEmpty()) detail = own.trim();
        else {
            detail = said;
            if (es && !detail.isEmpty() && !detail.equals(Said.areas(props))) detail = "En inglés: " + detail;
            detail = !es && event(props).toLowerCase(Locale.US).contains("flood") ? FloodCause.with(detail, Said.floodLine(props), WarningRules.str(props, "event"), DETAIL) : Said.cutTo(detail, DETAIL);
            // Once it's cut, or the tag would count as a whole sentence and the place be cut off.
            if (tagged) detail = detail.toLowerCase(Locale.US).startsWith("flash flooding") ? tag + detail.substring(14) : (tag + ". " + detail).trim();
        }
        // The NWS's headlines end without a period.
        parts.add(example && detail.matches(".*\\w") ? detail + "." : detail);
        if (example) parts.add(es ? "¿Es este tu lugar? Di dónde estás." : "Is this your place? Say where you are.");
        StringBuilder body = new StringBuilder();
        for (String part : parts) if (!part.isEmpty()) body.append(body.length() > 0 ? " " : "").append(part);
        return body.toString();
    }

    private static final String DANGEROUS = "Situación particularmente peligrosa.";

    private static String considerable(boolean es) {
        return es ? "Inundaciones repentinas considerables" : "Considerable flash flooding";
    }

    /** The longest that the weather service's own words get. */
    private static final int DETAIL = 140;

    /** "Until 4:45 PM.", "From Wed 6:00 AM until 6:00 PM.", "Until further notice.", or "". */
    private static String when(JSONObject props, long now, PlaceClock clock, boolean es, boolean h24) {
        long ends = WarningRules.endOf(props);
        if (ends == IsoTime.NONE) return "";
        StringBuilder when = new StringBuilder();
        // Sent ahead of time (lib/alert-when.ts): "From Wed 6:00 AM until 6:00 PM."
        long start = IsoTime.parse(WarningRules.str(props, "onset"));
        boolean ahead = start != IsoTime.NONE && start > now;
        if (ahead) when.append(es ? "Desde " : "From ").append(until(start, now, clock, es, h24));
        // A flood without an end: its message can expire before the water rises.
        String end = end(ends, now, ahead ? start : now, clock, es, h24);
        boolean open = WarningRules.openEnded(props);
        if (!ahead && open) when.append(es ? "Hasta nuevo aviso" : "Until further notice");
        else if (!ahead) when.append(es ? "Hasta " : "Until ").append(end);
        else if (ends > start && !open) when.append(es ? " hasta " : " until ").append(end);
        // Spanish clock times already end in a period.
        return when.charAt(when.length() - 1) == '.' ? when.toString() : when.append('.').toString();
    }

    /** It sends people out: up a hill, away from the coast (AWAY in src/lib/alerting/engine.ts). */
    private static boolean away(JSONObject props) {
        return WarningRules.danger(props).equals("flood") || hurricane(props);
    }

    /** Its bulletin says until when to leave, and when it's too late (HURRICANE in src/lib/alerting/engine.ts). */
    private static boolean hurricane(JSONObject props) {
        return WarningRules.surge(props) || WarningRules.hurricane(props);
    }

    private static final Pattern STAY_OFF = Pattern.compile("(?i)(snow ?squall|dust storm) warning");

    private static final Pattern OFFICIAL = Pattern.compile("(?i)evacuation|shelter in place|civil (danger|emergency)|nuclear|radiological|hazardous materials|law enforcement|^fire warning");

    /** What to do, for the warnings where minutes count, or where people may have to leave; "" for the others. (whatToDo in src/lib/alerting/engine.ts). */
    private static String whatToDo(JSONObject props, List<JSONObject> all, long now, boolean es) {
        String event = WarningRules.str(props, "event"), danger = WarningRules.danger(props);
        // Whoever sits in a car that's stuck is right to stay inside too.
        if (event.equals("Blizzard Warning")) return es ? "Quédate adentro. No conduzcas." : "Stay inside. Don't drive.";
        if (danger.equals("tornado") || WarningRules.extremeWind(props) || worstStorm(props)) return es ? "Refúgiate ahora." : "Take cover now.";
        if (danger.equals("flood")) return es ? "Ve a un terreno más alto ahora." : "Move to higher ground now.";
        if (STAY_OFF.matcher(event).find()) return es ? "No salgas a conducir ahora." : "Stay off the roads now.";
        if (hurricane(props)) {
            // By the newest bulletin's own words, of all that are listed.
            JSONObject newest = Said.tells(props) > 0 ? props : null;
            for (JSONObject o : all) if (Said.tells(o) > 0 && WarningRules.inEffect(o, now) && (newest == null || IsoTime.parse(WarningRules.str(o, "sent")) > IsoTime.parse(WarningRules.str(newest, "sent")))) newest = o;
            return Said.doSo(newest == null ? 0 : Said.tells(newest), es);
        }
        if ((OFFICIAL.matcher(event).find() && WarningRules.leads(props)) || CivilOrders.ordered(props)) return es ? "Haz ya lo que digan las autoridades." : "Follow local officials now.";
        if (event.equals("Tsunami Warning")) return es ? "Aléjate de la costa ahora." : "Get away from the shore now.";
        return "";
    }

    /**
     * For a warning to take cover (a tornado, a hurricane's core) and one that sends people away (a flash flood, a storm
     * surge, a hurricane) that are both on: what the other one is, and what goes for both. A storm that says to take cover
     * for its wind or hail and a flash flood warning only name each other. Null for any other (alsoOn in src/lib/alerting/engine.ts).
     */
    private static String[] also(JSONObject props, List<JSONObject> all, long now, boolean es) {
        String danger = WarningRules.danger(props);
        boolean cover = danger.equals("tornado") || WarningRules.extremeWind(props);
        if (!on(props, now)) return null;
        if (!cover && !away(props)) return worstStorm(props) ? floodBeside(all, now, es) : null;
        boolean first = false, emergency = false, second = false;
        for (JSONObject o : all) {
            if (!on(o, now)) continue;
            // The flash flood warning is named before the sea's, a tornado before a hurricane's core.
            second |= cover ? WarningRules.surge(o) : WarningRules.extremeWind(o);
            if (!WarningRules.danger(o).equals(cover ? "flood" : "tornado")) continue;
            first = true;
            emergency |= cover ? WarningRules.floodEmergency(o) : WarningRules.tornadoEmergency(o);
        }
        if (!first && !second) {
            if (danger.equals("flood")) for (JSONObject o : all) if (on(o, now) && worstStorm(o)) return new String[] {es ? "También vigente: Aviso de tormenta eléctrica severa." : "Severe Thunderstorm Warning also in effect.", ""};
            return null;
        }
        String where = es ? (cover ? "Piso más bajo que siga seco, lejos de ventanas." : "Refúgiate en el piso más bajo que siga seco.") : cover ? "Lowest floor that stays dry, away from windows." : "Shelter on the lowest floor that stays dry.";
        if (!first && hurricane(props)) where = Said.doSo(3, es);
        String name;
        if (!first) name = es ? (cover ? "Aviso de marejada ciclónica" : "Aviso de vientos extremos") : cover ? "Storm Surge Warning" : "Extreme Wind Warning";
        else if (es) name = (emergency ? "Emergencia de " : "Aviso de ") + (cover ? "inundaciones repentinas" : "tornado");
        else name = (cover ? "Flash Flood " : "Tornado ") + (emergency ? "Emergency" : "Warning");
        return new String[] {es ? "También vigente: " + name + "." : name + " also in effect.", where};
    }

    /** A thunderstorm that says to take cover, for its wind or hail. */
    private static boolean worstStorm(JSONObject props) {
        return WarningRules.str(props, "event").equals("Severe Thunderstorm Warning") && WarningRules.danger(props).isEmpty() && (WarningRules.is(props, "thunderstormDamageThreat", "DESTRUCTIVE") || WarningRules.dangerousSituation(props));
    }

    private static String[] floodBeside(List<JSONObject> all, long now, boolean es) {
        boolean flood = false, emergency = false;
        for (JSONObject o : all) {
            if (!on(o, now) || !WarningRules.danger(o).equals("flood")) continue;
            flood = true;
            emergency |= WarningRules.floodEmergency(o);
        }
        if (!flood) return null;
        String name = es ? (emergency ? "Emergencia de " : "Aviso de ") + "inundaciones repentinas" : "Flash Flood " + (emergency ? "Emergency" : "Warning");
        return new String[] {es ? "También vigente: " + name + "." : name + " also in effect.", ""};
    }

    /** In effect, and not only from later on. */
    private static boolean on(JSONObject props, long now) {
        long start = IsoTime.parse(WarningRules.str(props, "onset"));
        return WarningRules.inEffect(props, now) && (start == IsoTime.NONE || start <= now);
    }

    /** The name it goes by, in English: an emergency by that name, though it's sent as a warning (calledEvent in src/lib/alerts.ts). */
    static String event(JSONObject props) {
        if (WarningRules.tornadoEmergency(props)) return "Tornado Emergency";
        CivilOrders order = CivilOrders.in(props);
        if (order != null && order.is == CivilOrders.Is.ORDERED) return "Evacuation Ordered";
        String event = WarningRules.str(props, "event");
        return WarningRules.floodEmergency(props) && event.toLowerCase(Locale.US).contains("flood") ? "Flash Flood Emergency" : event;
    }

    /** What makes it dangerous, besides what the title says: "Tornado possible, Destructive.", or "". */
    static String says(JSONObject props, boolean es) {
        StringBuilder s = new StringBuilder();
        boolean emergency = WarningRules.tornadoEmergency(props);
        if (!emergency && WarningRules.dangerousSituation(props)) s.append(es ? DANGEROUS : "Particularly dangerous situation.");
        StringBuilder tags = new StringBuilder();
        if (WarningRules.floodEmergency(props)) {
            if (!event(props).equals("Flash Flood Emergency")) tag(tags, es ? "Emergencia de inundaciones repentinas" : "Flash flood emergency");
        } else if (WarningRules.is(props, "flashFloodDamageThreat", "CONSIDERABLE")) tag(tags, considerable(es));
        if (WarningRules.is(props, "tornadoDetection", "OBSERVED")) tag(tags, es ? "Tornado observado" : "Tornado observed");
        else if (WarningRules.tornadoPossible(props)) tag(tags, es ? "Posible tornado" : "Tornado possible");
        if (WarningRules.is(props, "thunderstormDamageThreat", "DESTRUCTIVE")) tag(tags, es ? "Destructivo" : "Destructive");
        else if (WarningRules.is(props, "thunderstormDamageThreat", "CONSIDERABLE")) tag(tags, "Considerable");
        int flood = WarningRules.floodLevel(props);
        if (flood == 2) tag(tags, es ? "Inundación mayor" : "Major flooding");
        else if (flood == 1) tag(tags, es ? "Inundación moderada" : "Moderate flooding");
        if (tags.length() > 0) s.append(s.length() > 0 ? " " : "").append(tags).append('.');
        return s.toString();
    }

    private static void tag(StringBuilder tags, String tag) {
        tags.append(tags.length() > 0 ? ", " : "").append(tag);
    }

    /** "4:05 PM" / "4:05 p. m." / "16:05", and whose it is where that isn't this phone's: "4:05 PM CST". */
    static String clock(long ms, PlaceClock clock, boolean es, boolean h24) {
        return clock(ms, clock.zone, es, h24) + clock.after(ms, es);
    }

    private static String clock(long ms, TimeZone zone, boolean es, boolean h24) {
        Calendar c = Calendar.getInstance(zone, Locale.US);
        c.setTimeInMillis(ms);
        int h = c.get(Calendar.HOUR_OF_DAY);
        if (h24) return String.format(Locale.US, "%02d:%02d", h, c.get(Calendar.MINUTE));
        int minute = c.get(Calendar.MINUTE);
        // "5 PM", as the page has it.
        return (h % 12 == 0 ? 12 : h % 12) + (minute == 0 ? "" : String.format(Locale.US, ":%02d", minute)) + " " + (es ? (h < 12 ? "a. m." : "p. m.") : (h < 12 ? "AM" : "PM"));
    }

    /**
     * When something ends, to go after "until": the clock, and the day too when that isn't today (untilBy in
     * lib/alerting/format.ts). In Spanish with its article.
     */
    static String until(long ms, long now, PlaceClock clock, boolean es, boolean h24) {
        TimeZone zone = clock.zone;
        String at = clock(ms, clock, es, h24);
        if (es) at = (at.startsWith("1:") || at.startsWith("1 ") || at.startsWith("01:") ? "la " : "las ") + at;
        if (day("yyyy-MM-dd", ms, zone, es).equals(day("yyyy-MM-dd", now, zone, es))) return at;
        String day = day(Math.abs(ms - now) < 6 * DAY ? "EEE" : es ? "d MMM" : "MMM d", ms, zone, es);
        // "Hasta el mar" is as far as the sea.
        return es ? "el " + day.replaceFirst("^mar\\.?$", "martes") + " a " + at : day + " " + at;
    }

    /**
     * {@link #until} for the end of a warning, which is often midnight: "midnight tonight", "midnight Friday" (endBy
     * in lib/alerting/format.ts). {@code from}: when it begins, if that's still ahead.
     */
    static String end(long ms, long now, long from, PlaceClock clock, boolean es, boolean h24) {
        TimeZone zone = clock.zone;
        if (!clock(ms, zone, es, true).equals("00:00")) return until(ms, from, clock, es, h24);
        return midnight(ms, now, from, zone, es) + clock.after(ms, es);
    }

    private static String midnight(long ms, long now, long from, TimeZone zone, boolean es) {
        long eve = ms - 1;
        String on = day("yyyy-MM-dd", eve, zone, es);
        if (on.equals(day("yyyy-MM-dd", now, zone, es))) return es ? "la medianoche de hoy" : "midnight tonight";
        if (on.equals(day("yyyy-MM-dd", from, zone, es))) return es ? "la medianoche" : "midnight";
        String day = day(Math.abs(eve - from) < 6 * DAY ? "EEEE" : es ? "d MMM" : "MMM d", eve, zone, es);
        return (es ? "la medianoche del " : "midnight ") + day;
    }

    private static String day(String pattern, long ms, TimeZone zone, boolean es) {
        SimpleDateFormat format = new SimpleDateFormat(pattern, es ? new Locale("es", "US") : Locale.US);
        format.setTimeZone(zone);
        return format.format(new Date(ms));
    }
}
