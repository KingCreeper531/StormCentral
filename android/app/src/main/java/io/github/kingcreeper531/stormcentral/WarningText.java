package io.github.kingcreeper531.stormcentral;

import org.json.JSONObject;

import java.text.SimpleDateFormat;
import java.util.Calendar;
import java.util.Date;
import java.util.List;
import java.util.Locale;
import java.util.TimeZone;

/**
 * What a warning's notification says: what makes it dangerous, how long it lasts, and the NWS's own headline. As the
 * page words it (warningNotification in src/lib/alerting/engine.ts). Nothing of Android in here, so it's tested
 * without a phone.
 */
final class WarningText {

    private static final long DAY = 24 * 3_600_000L;

    private WarningText() {}

    /** {@code all}: everything listed for the place, to say it when it's under a tornado and a flash flood warning at once. */
    static String body(JSONObject props, List<JSONObject> all, long now, PlaceClock clock, boolean es, boolean h24) {
        return body(props, all, now, clock, es, h24, false);
    }

    /** {@code clock}: the place's; Canada's times are written by it already. {@code example}: for a place nobody chose, so what to do is for whoever is there, and they're asked (src/lib/alerting/named-place.ts). */
    static String body(JSONObject props, List<JSONObject> all, long now, PlaceClock clock, boolean es, boolean h24, boolean example) {
        if (CanadaText.is(props)) return CanadaText.body(props, now, es, h24);
        // A river's flood says which one, how bad it gets and when it's highest (floodLead in src/lib/rivers.ts).
        String river = Rivers.lead(props, now, es);
        StringBuilder body = new StringBuilder((Rivers.says(props) ? river : says(props, es) + " " + river).trim());
        if (body.length() > 0) body.append(' ');
        long ends = WarningRules.endOf(props);
        if (ends != IsoTime.NONE) {
            // Sent ahead of time (lib/alert-when.ts): "From Wed 6:00 AM until 6:00 PM."
            String onset = WarningRules.str(props, "onset");
            long start = IsoTime.parse(onset);
            boolean ahead = start != IsoTime.NONE && start > now;
            if (ahead) body.append(es ? "Desde " : "From ").append(until(start, now, clock, es, h24));
            // A flood without an end: its message can expire before the water rises.
            String end = end(ends, now, ahead ? start : now, clock, es, h24);
            boolean open = WarningRules.openEnded(props);
            if (!ahead && open) body.append(es ? "Hasta nuevo aviso" : "Until further notice");
            else if (!ahead) body.append(es ? "Hasta " : "Until ").append(end);
            else if (ends > start && !open) body.append(es ? " hasta " : " until ").append(end);
            // Spanish clock times already end in a period.
            body.append(body.charAt(body.length() - 1) == '.' ? " " : ". ");
        }
        String also = also(props, all, now, es);
        // To a reader of Spanish what to do, as the headline is English; or that headline with a word before it.
        String own = !es ? "" : also.isEmpty() ? OwnAdvice.line(event(props), WarningRules.dangerousSituation(props) || WarningRules.is(props, "thunderstormDamageThreat", "DESTRUCTIVE"), WarningRules.floodEmergency(props)) : " ";
        if (example && also.isEmpty() && on(props, now)) {
            String danger = WarningRules.danger(props);
            if (es && (danger.equals("tornado") || danger.equals("flood"))) own = " ";
            if (danger.equals("tornado")) body.append(es ? "Si estás ahí: refúgiate ahora. " : "If you're there: take cover now. ");
            else if (danger.equals("flood")) body.append(es ? "Si estás ahí: ve a un terreno más alto ahora. " : "If you're there: move to higher ground now. ");
        }
        body.append(also);
        String headline = WarningRules.str(props, "headline");
        if (es && !headline.isEmpty()) headline = "En inglés: " + headline;
        String detail = river.isEmpty() ? own.isEmpty() ? headline : own : es ? "Nunca cruces una calle o carretera inundada, ni en auto ni a pie." : "Never drive or walk through water on a road.";
        detail = (detail.isEmpty() ? WarningRules.str(props, "areaDesc") : detail).replaceAll("\\s+", " ").trim();
        if (detail.isEmpty() && body.length() > 0) body.setLength(body.length() - 1);
        if (own.isEmpty() && detail.length() > 160) detail = detail.substring(0, 157) + "…";
        body.append(detail);
        // The NWS's headlines end without a period.
        if (example && detail.matches(".*\\w")) body.append('.');
        if (example) body.append(es ? " ¿Es este tu lugar? Di dónde estás." : " Is this your place? Say where you are.");
        return body.toString().trim();
    }

    /**
     * For a tornado warning and a flash flood warning that are both on: what the other one is, and what goes for both,
     * with a space after it. "" for any other (alsoOn in src/lib/alerting/engine.ts).
     */
    private static String also(JSONObject props, List<JSONObject> all, long now, boolean es) {
        String danger = WarningRules.danger(props);
        if (danger.isEmpty() || !on(props, now)) return "";
        boolean other = false;
        boolean emergency = false;
        boolean tornado = danger.equals("tornado");
        boolean surge = false;
        for (JSONObject o : all) {
            surge |= tornado && on(o, now) && WarningRules.surge(o);
            if (!on(o, now) || !WarningRules.danger(o).equals(tornado ? "flood" : "tornado")) continue;
            other = true;
            emergency |= tornado ? WarningRules.floodEmergency(o) : WarningRules.tornadoEmergency(o);
        }
        if (!other && !surge) return "";
        // The flash flood warning is named first where there are both.
        surge &= !other;
        if (es) {
            String name = (emergency ? "Emergencia de " : "Aviso de ") + (surge ? "marejada ciclónica" : tornado ? "inundaciones repentinas" : "tornado");
            return "También vigente: " + name + ". " + (tornado ? "Piso más bajo que siga seco, lejos de ventanas. " : "Refúgiate en el piso más bajo que siga seco. ");
        }
        String name = (surge ? "Storm Surge " : tornado ? "Flash Flood " : "Tornado ") + (emergency ? "Emergency" : "Warning");
        return name + " also in effect. " + (tornado ? "Lowest floor that stays dry, away from windows. " : "Shelter on the lowest floor that stays dry. ");
    }

    /** In effect, and not only from later on. */
    private static boolean on(JSONObject props, long now) {
        long start = IsoTime.parse(WarningRules.str(props, "onset"));
        return WarningRules.inEffect(props, now) && (start == IsoTime.NONE || start <= now);
    }

    /** The name it goes by, in English: an emergency by that name, though it's sent as a warning (calledEvent in src/lib/alerts.ts). */
    static String event(JSONObject props) {
        if (WarningRules.tornadoEmergency(props)) return "Tornado Emergency";
        String event = WarningRules.str(props, "event");
        return WarningRules.floodEmergency(props) && event.toLowerCase(Locale.US).contains("flood") ? "Flash Flood Emergency" : event;
    }

    /** What makes it dangerous, besides what the title says: "Tornado possible, Destructive.", or "". */
    static String says(JSONObject props, boolean es) {
        StringBuilder s = new StringBuilder();
        boolean emergency = WarningRules.tornadoEmergency(props);
        if (!emergency && WarningRules.dangerousSituation(props)) s.append(es ? "Situación particularmente peligrosa." : "Particularly dangerous situation.");
        StringBuilder tags = new StringBuilder();
        if (WarningRules.floodEmergency(props)) {
            if (!event(props).equals("Flash Flood Emergency")) tag(tags, es ? "Emergencia de inundaciones repentinas" : "Flash flood emergency");
        } else if (WarningRules.is(props, "flashFloodDamageThreat", "CONSIDERABLE")) tag(tags, "Considerable");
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
        return String.format(Locale.US, "%d:%02d %s", h % 12 == 0 ? 12 : h % 12, c.get(Calendar.MINUTE), es ? (h < 12 ? "a. m." : "p. m.") : (h < 12 ? "AM" : "PM"));
    }

    /**
     * When something ends, to go after "until": the clock, and the day too when that isn't today (untilBy in
     * lib/alerting/format.ts). In Spanish with its article.
     */
    static String until(long ms, long now, PlaceClock clock, boolean es, boolean h24) {
        TimeZone zone = clock.zone;
        String at = clock(ms, clock, es, h24);
        if (es) at = (at.startsWith("1:") || at.startsWith("01:") ? "la " : "las ") + at;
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
