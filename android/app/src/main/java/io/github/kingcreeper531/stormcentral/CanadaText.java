package io.github.kingcreeper531.stormcentral;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.io.UnsupportedEncodingException;
import java.net.URLEncoder;
import java.util.Calendar;
import java.util.Locale;
import java.util.TimeZone;

/**
 * One of Environment Canada's warnings, as our server hands it over (src/lib/feeds/canada-alerts.ts): its own name and
 * its own text, whole, in English or French, and as few words of ours as there can be.
 *
 * <p>The page words it in src/lib/alerting/canada-words.ts, and src/lib/alerting/canada-checks.json holds both to the
 * same answers (CanadaTextTest): change them together. Nothing of Android in here, so that test runs without a phone.
 */
final class CanadaText {

    private static final String[] DAYS = {"dimanche", "lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi"};
    private static final String[] MONTHS = {"janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"};
    private static final long DAY = 24 * 3_600_000L;
    /** No line ends before a colon or within a time. */
    private static final String NB = "\u00a0";

    /** Android (14 for one) keeps this much of a notification's text and drops the rest without a word. */
    static final int ROOM = 1024;
    /** Environment Canada's own French page, for a place (its city forecasts link to it like this). */
    static final String PAGE = "https://meteo.gc.ca/fr/location/index.html?coords=";

    private CanadaText() {}

    static boolean is(JSONObject props) {
        return props.optJSONObject("said") != null;
    }

    /** Whether a notification's text is of a warning Canada gave its red: it begins with the color's name. */
    static boolean isRed(String body) {
        return body != null && (body.startsWith("Red. ") || body.startsWith("Rouge. "));
    }

    private static String said(JSONObject props, String key) {
        return WarningRules.str(props.optJSONObject("said"), key);
    }

    private static boolean french(JSONObject props) {
        return "fr".equals(said(props, "lang"));
    }

    /**
     * Our server's answer in the form of the NWS's: "features" with "properties", and "updated" for when the list last
     * changed. Without that when it may lack some: then nothing is taken down by it. Without a list it has no features.
     */
    static JSONObject asNws(JSONObject answer) throws JSONException {
        JSONObject out = new JSONObject();
        JSONArray alerts = answer.optJSONArray("alerts");
        if (alerts == null) return out;
        JSONArray features = new JSONArray();
        for (int i = 0; i < alerts.length(); i++) {
            JSONObject alert = alerts.optJSONObject(i);
            // One that can't be told is counted as unread, never left out as if there were none (AlertsWorker.checkWarnings).
            boolean whole = alert != null && is(alert) && !WarningRules.str(alert, "event").isEmpty();
            features.put(new JSONObject().put("properties", whole ? alert : JSONObject.NULL));
        }
        out.put("features", features);
        return answer.optBoolean("partial", false) ? out : out.put("updated", WarningRules.str(answer, "listChanged"));
    }

    /** {@link #asNws} of a list that has nothing for the place but may lack some: no "no warnings". */
    static boolean saysNothing(JSONObject nws) {
        return !nws.has("updated") && nws.optJSONArray("features") != null && nws.optJSONArray("features").length() == 0;
    }

    static String title(JSONObject props, String place) {
        return said(props, "name") + (french(props) ? NB : "") + ": " + place;
    }

    /** {@code es}: the app is in Spanish, for our words around an English warning. A French one has French ones. */
    static String body(JSONObject props, long now, boolean es, boolean h24) {
        StringBuilder body = new StringBuilder();
        if (!said(props, "color").isEmpty()) body.append(said(props, "color")).append(". ");
        String when = french(props) ? frenchWhen(props, now) : when(props, now, es, h24);
        if (!when.isEmpty()) body.append(when).append(' ');
        String area = WarningRules.str(props, "areaDesc");
        if (!area.isEmpty()) body.append(area).append(". ");
        // All of the text: its warnings may be passed on, not altered. What a shorter one leaves out can be the advice.
        body.append(french(props) ? "Environnement Canada" + NB + ": " : "Environment Canada: ").append(said(props, "text").trim());
        return fitted(body.toString(), french(props) ? "Touchez pour lire l\u2019alerte complète sur meteo.gc.ca." : es ? "Toca para leer el aviso completo." : "Tap for the whole warning.");
    }

    /** What there's no room for is cut off here, between two words, and {@code more} says so: the advice must never look complete when it isn't. */
    static String fitted(String text, String more) {
        if (text.length() <= ROOM) return text;
        String end = "…\n\n" + more;
        int cut = ROOM - end.length();
        while (cut > 0 && !Character.isWhitespace(text.charAt(cut))) cut--;
        return text.substring(0, cut).trim() + end;
    }

    /** Where the whole warning is: in the app at that place, which has it in English; a French one at Environment Canada. */
    static String page(JSONObject props, String server, double lat, double lon, String name) {
        if (french(props)) return PAGE + String.format(Locale.US, "%.2f,%.2f", lat, lon);
        if (server == null) return null;
        try {
            return server + String.format(Locale.US, "/?mode=daily&lat=%.4f&lon=%.4f&name=", lat, lon) + URLEncoder.encode(name, "UTF-8");
        } catch (UnsupportedEncodingException e) {
            throw new IllegalStateException(e);
        }
    }

    /** When it begins, or {@link IsoTime#NONE} once it has. */
    private static long startOf(JSONObject props, long now) {
        long start = IsoTime.parse(WarningRules.str(props, "onset"));
        return start > now ? start : IsoTime.NONE;
    }

    private static String when(JSONObject props, long now, boolean es, boolean h24) {
        long start = startOf(props, now);
        boolean ahead = start != IsoTime.NONE;
        // No end that can be read: it goes on.
        if (WarningRules.endOf(props) == IsoTime.NONE) return !ahead ? "" : oneStop((es ? "Desde " : "From ") + WarningText.until(start, now, PlaceClock.written(WarningRules.str(props, "onset")), es, h24));
        String end = WarningText.end(WarningRules.endOf(props), now, ahead ? start : now, PlaceClock.written(WarningRules.endText(props)), es, h24);
        String text = ahead
                ? (es ? "Desde " : "From ") + WarningText.until(start, now, PlaceClock.written(WarningRules.str(props, "onset")), es, h24) + (es ? " hasta " : " until ") + end
                : (es ? "Hasta " : "Until ") + end;
        return oneStop(text);
    }

    /** Spanish clock times already end in a period. */
    private static String oneStop(String text) {
        return text.endsWith(".") ? text : text + ".";
    }

    /** "Début" and "Fin" with a colon need no "au" or "le" that would have to fit the time after them. */
    private static String frenchWhen(JSONObject props, long now) {
        String end = WarningRules.endOf(props) == IsoTime.NONE ? "" : "Fin" + NB + ": " + frenchTime(WarningRules.endText(props), now) + ".";
        return startOf(props, now) == IsoTime.NONE ? end : ("Début" + NB + ": " + frenchTime(WarningRules.str(props, "onset"), now) + ". " + end).trim();
    }

    /** "16 h", "16 h 5", and with the day when it isn't today: "jeudi à 16 h", "4 janvier à 16 h". */
    static String frenchTime(String iso, long now) {
        PlaceClock written = PlaceClock.written(iso);
        TimeZone zone = written.zone;
        long ms = IsoTime.parse(iso);
        String name = written.name(ms, "heure locale");
        Calendar c = Calendar.getInstance(zone, Locale.US);
        c.setTimeInMillis(ms);
        int min = c.get(Calendar.MINUTE);
        String clock = c.get(Calendar.HOUR_OF_DAY) + NB + "h" + (min > 0 ? NB + min : "") + (name.isEmpty() ? "" : " (" + name + ")");
        Calendar today = Calendar.getInstance(zone, Locale.US);
        today.setTimeInMillis(now);
        if (c.get(Calendar.YEAR) == today.get(Calendar.YEAR) && c.get(Calendar.DAY_OF_YEAR) == today.get(Calendar.DAY_OF_YEAR)) return clock;
        int date = c.get(Calendar.DAY_OF_MONTH);
        String day = Math.abs(ms - now) < 6 * DAY ? DAYS[c.get(Calendar.DAY_OF_WEEK) - 1] : (date == 1 ? "1er" : String.valueOf(date)) + " " + MONTHS[c.get(Calendar.MONTH)];
        return day + " à " + clock;
    }
}
