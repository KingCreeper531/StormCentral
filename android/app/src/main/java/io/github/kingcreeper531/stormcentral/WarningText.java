package io.github.kingcreeper531.stormcentral;

import org.json.JSONObject;

import java.text.SimpleDateFormat;
import java.util.Calendar;
import java.util.Date;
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

    static String body(JSONObject props, long now, boolean es, boolean h24) {
        StringBuilder body = new StringBuilder(says(props, es));
        if (body.length() > 0) body.append(' ');
        long ends = WarningRules.endOf(props);
        if (ends != IsoTime.NONE) {
            // Sent ahead of time (lib/alert-when.ts): "From Wed 6:00 AM until 6:00 PM."
            String onset = WarningRules.str(props, "onset");
            long start = IsoTime.parse(onset);
            boolean ahead = start != IsoTime.NONE && start > now;
            if (ahead) body.append(es ? "Desde " : "From ").append(until(start, now, zone(onset), es, h24));
            // A flood without an end: its message can expire before the water rises.
            String end = until(ends, ahead ? start : now, zone(WarningRules.endText(props)), es, h24);
            if (!ahead) body.append(es ? "Hasta " : "Until ").append(end);
            else if (ends > start && !WarningRules.text(props).contains("UNTIL FURTHER NOTICE")) body.append(es ? " hasta " : " until ").append(end);
            // Spanish clock times already end in a period.
            body.append(body.charAt(body.length() - 1) == '.' ? " " : ". ");
        }
        String detail = WarningRules.str(props, "headline");
        detail = (detail.isEmpty() ? WarningRules.str(props, "areaDesc") : detail).replaceAll("\\s+", " ").trim();
        if (detail.length() > 160) detail = detail.substring(0, 157) + "…";
        return body.append(detail).toString().trim();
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
            if (!event(props).equals("Flash Flood Emergency")) tag(tags, es ? "Emergencia de inundación repentina" : "Flash flood emergency");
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

    /** The zone a time of the NWS is written in, which is the place's own; the phone's for one without. */
    private static TimeZone zone(String iso) {
        TimeZone zone = IsoTime.zone(iso);
        return zone == null ? TimeZone.getDefault() : zone;
    }

    /** "4:05 PM" / "4:05 p. m." / "16:05" */
    static String clock(long ms, TimeZone zone, boolean es, boolean h24) {
        Calendar c = Calendar.getInstance(zone, Locale.US);
        c.setTimeInMillis(ms);
        int h = c.get(Calendar.HOUR_OF_DAY);
        if (h24) return String.format(Locale.US, "%02d:%02d", h, c.get(Calendar.MINUTE));
        return String.format(Locale.US, "%d:%02d %s", h % 12 == 0 ? 12 : h % 12, c.get(Calendar.MINUTE), es ? (h < 12 ? "a. m." : "p. m.") : (h < 12 ? "AM" : "PM"));
    }

    /**
     * When something ends, to go after "until": the clock, and the day too when that isn't today (untilFromIso in
     * lib/alerting/format.ts). In Spanish with its article.
     */
    static String until(long ms, long now, TimeZone zone, boolean es, boolean h24) {
        String at = clock(ms, zone, es, h24);
        if (es) at = (at.startsWith("1:") || at.startsWith("01:") ? "la " : "las ") + at;
        if (day("yyyy-MM-dd", ms, zone, es).equals(day("yyyy-MM-dd", now, zone, es))) return at;
        String day = day(Math.abs(ms - now) < 6 * DAY ? "EEE" : es ? "d MMM" : "MMM d", ms, zone, es);
        return es ? "el " + day + " a " + at : day + " " + at;
    }

    private static String day(String pattern, long ms, TimeZone zone, boolean es) {
        SimpleDateFormat format = new SimpleDateFormat(pattern, es ? new Locale("es", "US") : Locale.US);
        format.setTimeZone(zone);
        return format.format(new Date(ms));
    }
}
