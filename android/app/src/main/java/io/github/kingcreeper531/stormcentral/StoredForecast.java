package io.github.kingcreeper531.stormcentral;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.text.SimpleDateFormat;
import java.util.Calendar;
import java.util.Date;
import java.util.Locale;
import java.util.TimeZone;

/**
 * The forecast the app or its background script stored (lib/stored-forecast.ts),
 * so the widgets and the morning briefing say the same high, low, chance of rain
 * and gusts as the app. The app works its forecast out from more than one source;
 * a forecast asked for here would be another one, often degrees apart.
 *
 * <p>Nothing of Android in here, so it's tested without a phone.
 */
final class StoredForecast {

    /** For the selected location (STORED_KEY). */
    static final String KEY = "forecast";
    /** For the briefing's place when it is another one (STORED_HOME_KEY). */
    static final String HOME_KEY = "forecast-home";

    /** Older than this, a forecast of our own is asked for instead. */
    static final long MAX_AGE_MS = 6 * 3_600_000L;

    /** How much of it a widget keeps. */
    static final int DAYS = 7;
    static final int HOURS = 24;

    private static final long HOUR = 3_600_000L;
    /** As in lib/day-chance.ts: chances (%) worth a word, and codes that are rain, snow or a storm. */
    private static final int SOME_CHANCE = 20;
    private static final int WET_CODE = 51;

    private StoredForecast() {}

    /** The first of the stored texts that is a forecast for this place, new enough and with a high and low for today; or null. */
    static JSONObject pick(double lat, double lon, long now, String... stored) {
        for (String raw : stored) {
            if (raw == null) continue;
            JSONObject f;
            try {
                f = new JSONObject(raw);
            } catch (JSONException e) {
                continue;
            }
            // Written so NaN fails too.
            if (!(Math.abs(f.optDouble("lat", Double.NaN) - lat) <= 1e-4 && Math.abs(f.optDouble("lon", Double.NaN) - lon) <= 1e-4)) continue;
            long made = IsoTime.parse(f.optString("made"));
            if (made == IsoTime.NONE || Math.abs(now - made) > MAX_AGE_MS) continue;
            JSONObject today = today(f, now);
            if (Double.isNaN(number(today, "hiC")) || Double.isNaN(number(today, "loC"))) continue;
            return f;
        }
        return null;
    }

    /** The place's own date at an instant ("2026-10-07"). */
    private static String dateAt(JSONObject f, long at) {
        SimpleDateFormat day = new SimpleDateFormat("yyyy-MM-dd", Locale.US);
        day.setTimeZone(TimeZone.getTimeZone("UTC"));
        return day.format(new Date(at + f.optLong("utcOffsetSeconds", 0) * 1000L));
    }

    /** Today's row, or null. */
    static JSONObject today(JSONObject f, long now) {
        JSONArray days = f.optJSONArray("days");
        String date = dateAt(f, now);
        for (int i = 0; days != null && i < days.length(); i++) {
            JSONObject d = days.optJSONObject(i);
            if (d != null && date.equals(d.optString("date"))) return d;
        }
        return null;
    }

    /**
     * The temperature of a refresh is the best match's alone, the app's has the National Blend in it: halfway between it
     * and the stored hours, as the app mixes its own for now. On 262 runs that was as near to the thermometer as the fresh
     * one for six hours; the stored hours alone were 0.1 to 0.4 °F farther off. Before {@link #seen} and {@link #fill}, so
     * today's high isn't raised by the best match alone. Other forecasts stay as they are.
     */
    static void blend(JSONObject conditions, JSONObject f, long now) throws JSONException {
        double fresh = number(conditions, "tempC");
        if (!f.optBoolean("mixed") || Double.isNaN(fresh)) return;
        long at = IsoTime.parse(conditions.optString("time"));
        if (at == IsoTime.NONE) at = now;
        JSONArray hours = f.optJSONArray("hours");
        for (int i = 0; hours != null && i + 1 < hours.length(); i++) {
            JSONObject hour = hours.optJSONObject(i);
            JSONObject next = hours.optJSONObject(i + 1);
            long from = hour == null ? IsoTime.NONE : IsoTime.parse(hour.optString("time"));
            if (from == IsoTime.NONE || at < from || at >= from + HOUR) continue;
            double a = number(hour, "tempC");
            double b = number(next, "tempC");
            if (Double.isNaN(a) || Double.isNaN(b)) return;
            double stored = a + (b - a) * (at - from) / HOUR;
            conditions.put("tempC", Math.round((fresh + stored) / 2 * 10) / 10.0);
            return;
        }
    }

    /**
     * Puts the stored days and hours, from now on, into a refresh of the widget
     * ({now, days, hours} as WeatherWidgetData stores them), whose own request
     * then only told the conditions right now. {@code seen}: today's readings so
     * far ({@link #seen}).
     */
    static void fill(JSONObject fresh, JSONObject f, JSONObject seen, long now) throws JSONException {
        String date = dateAt(f, now);
        JSONArray days = new JSONArray();
        JSONArray allDays = f.optJSONArray("days");
        for (int i = 0; allDays != null && i < allDays.length() && days.length() < DAYS; i++) {
            JSONObject d = allDays.optJSONObject(i);
            if (d == null || d.optString("date").compareTo(date) < 0) continue;
            JSONObject day = copy(d, "date", "code", "hiC", "loC");
            JSONObject left = date.equals(d.optString("date")) ? left(f, now) : null;
            if (left != null) day.put("code", left.optInt("code"));
            days.put(day);
        }
        JSONArray hours = new JSONArray();
        JSONArray allHours = f.optJSONArray("hours");
        for (int i = 0; allHours != null && i < allHours.length() && hours.length() < HOURS; i++) {
            JSONObject h = allHours.optJSONObject(i);
            if (h == null || h.isNull("tempC") || IsoTime.parse(h.optString("time")) + HOUR <= now) continue;
            hours.put(copy(h, "time", "code", "tempC"));
        }
        fresh.put("days", days);
        fresh.put("hours", hours);
        JSONObject today = today(f, now);
        JSONObject conditions = fresh.optJSONObject("now");
        if (today == null || conditions == null) return;
        // A forecast some hours old may be past already: what it is now, or was earlier today, is part of today.
        double high = widest(number(today, "hiC"), number(seen, "hiC"), true);
        double low = widest(number(today, "loC"), number(seen, "loC"), false);
        conditions.put("hiC", high);
        conditions.put("loC", low);
        JSONObject first = days.optJSONObject(0);
        if (first != null && date.equals(first.optString("date"))) first.put("hiC", high).put("loC", low);
    }

    /**
     * The highest and lowest temperature the widget has had for "now" since the
     * place's midnight: {lat, lon, date, hiC, loC}. {@code raw}: what was kept
     * before; {@code conditions}: the "now" of the last snapshot and of a new one.
     * Only readings: a forecast high is given up when a newer forecast is lower.
     */
    static JSONObject seen(String raw, JSONObject f, long now, JSONObject... conditions) throws JSONException {
        String date = dateAt(f, now);
        double high = Double.NaN;
        double low = Double.NaN;
        try {
            JSONObject was = new JSONObject(raw == null ? "{}" : raw);
            if (date.equals(was.optString("date"))
                    && Math.abs(number(was, "lat") - number(f, "lat")) <= 1e-4
                    && Math.abs(number(was, "lon") - number(f, "lon")) <= 1e-4) {
                high = number(was, "hiC");
                low = number(was, "loC");
            }
        } catch (JSONException e) {
            // Unreadable: today starts over.
        }
        for (JSONObject c : conditions) {
            long at = c == null ? IsoTime.NONE : IsoTime.parse(c.optString("time"));
            if (at == IsoTime.NONE || !date.equals(dateAt(f, at))) continue;
            high = widest(high, number(c, "tempC"), true);
            low = widest(low, number(c, "tempC"), false);
        }
        JSONObject out = copy(f, "lat", "lon").put("date", date);
        if (!Double.isNaN(high)) out.put("hiC", high).put("loC", low);
        return out;
    }

    /** The higher (or lower) of two, or the one that's known. */
    private static double widest(double a, double b, boolean higher) {
        if (Double.isNaN(a) || Double.isNaN(b)) return Double.isNaN(a) ? b : a;
        return higher ? Math.max(a, b) : Math.min(a, b);
    }

    private static JSONObject copy(JSONObject from, String... keys) throws JSONException {
        JSONObject out = new JSONObject();
        for (String key : keys) if (!from.isNull(key)) out.put(key, from.get(key));
        return out;
    }

    /** What the rest of today is called where that isn't the day's name any more: snow, once the morning's rain is over (DayLeft in lib/stored-forecast.ts). */
    private static JSONObject left(JSONObject f, long now) {
        JSONArray hours = f.optJSONArray("hours");
        for (int i = 0; hours != null && i < hours.length(); i++) {
            JSONObject h = hours.optJSONObject(i);
            long at = h == null ? IsoTime.NONE : IsoTime.parse(h.optString("time"));
            if (at != IsoTime.NONE && at <= now && now < at + HOUR) return h.optJSONObject("left");
        }
        return null;
    }

    private static boolean isIce(int code) {
        return code == 56 || code == 57 || code == 66 || code == 67;
    }

    private static boolean isSnow(int code) {
        return (code >= 71 && code <= 77) || code == 85 || code == 86;
    }

    /**
     * A day's code from its hours, for a forecast of our own: Open-Meteo's is the highest hour's, and one hour of snow makes a
     * day of rain "Snow". Thunder and ice lead, else what falls longest, by the chances (dayCourse in lib/day-course.ts).
     * {@code own}: the day's, for one without rain or snow in its hours.
     */
    static int dayCode(int own, int[] codes, int[] chances) {
        int storm = -1;
        int ice = -1;
        int snow = -1;
        int rain = -1;
        double balance = 0;
        for (int i = 0; i < codes.length; i++) {
            int c = codes[i];
            if (c < WET_CODE) continue;
            if (c >= 95) storm = Math.max(storm, c);
            else if (isIce(c)) ice = Math.max(ice, c);
            else if (isSnow(c)) {
                snow = Math.max(snow, c);
                balance += chances[i];
            } else {
                rain = Math.max(rain, c);
                balance -= chances[i];
            }
        }
        if (storm >= 0) return storm;
        if (ice >= 0) return ice;
        if (snow < 0 && rain < 0) return own;
        return rain < 0 || (snow >= 0 && balance > 0) ? snow : rain;
    }

    /** What the morning briefing says about today. */
    static final class Today {
        /** WMO weather code, or -1. */
        int code = -1;
        /** °C, km/h and an index; NaN when unknown. */
        double hiC = Double.NaN;
        double loC = Double.NaN;
        double gustKmh = Double.NaN;
        double uv = Double.NaN;
        /** %, or -1 when unknown. */
        int pop = -1;
        /** The place's clock hour rain is likeliest, of those still ahead today; -1 when unknown. */
        int rainHour = -1;
        /** What falls: "rain", "snow", "rain or snow" or "freezing rain" (lib/weather/day-rain.ts). */
        String what = "rain";
        /** The forecast has an amount or thunder, however small the chance. */
        boolean wet;
        /** From which chance (%) on a figure is said. */
        int some = SOME_CHANCE;
        /** What comes one after the other, "rain", "snow", "ice" or "storm", where that changes; and the place's clock hours it begins at. */
        String[] runs = {};
        int[] runHours = {};
    }

    /** What falls on a day of this code and high, for a forecast of our own (kindAt in lib/weather/day-rain.ts). */
    static String falls(int code, double hiC) {
        if (isIce(code)) return "freezing rain";
        if (isSnow(code)) return "snow";
        if (code >= WET_CODE || Double.isNaN(hiC) || hiC > 2) return "rain";
        return hiC <= 0 ? "snow" : "rain or snow";
    }

    static Today briefing(JSONObject f, long now) {
        JSONObject d = today(f, now);
        Today t = new Today();
        if (d == null) return t;
        t.code = d.isNull("code") ? -1 : d.optInt("code", -1);
        t.hiC = number(d, "hiC");
        t.loC = number(d, "loC");
        t.gustKmh = number(d, "gust") * 3.6;
        t.uv = number(d, "uv");
        t.what = d.optString("what", "rain");
        t.wet = d.optBoolean("wet");
        t.some = f.optInt("some", SOME_CHANCE);
        JSONObject left = left(f, now);
        if (left != null) {
            t.code = left.optInt("code", t.code);
            t.what = left.optString("what", t.what);
        }
        JSONArray runs = (left != null ? left : d).optJSONArray("runs");
        if (runs != null) {
            t.runs = new String[runs.length()];
            t.runHours = new int[runs.length()];
            for (int i = 0; i < t.runs.length; i++) {
                JSONObject r = runs.optJSONObject(i);
                t.runs[i] = r == null ? "" : r.optString("kind");
                t.runHours[i] = r == null ? 0 : clockHour(r.optLong("at"), f.optLong("utcOffsetSeconds", 0));
            }
        }
        double pop = number(d, "pop");
        t.pop = Double.isNaN(pop) ? -1 : (int) Math.round(pop);
        String date = dateAt(f, now);
        double best = -1;
        double rest = Double.NaN;
        int ahead = -1;
        JSONArray hours = f.optJSONArray("hours");
        for (int i = 0; hours != null && i < hours.length(); i++) {
            JSONObject h = hours.optJSONObject(i);
            long at = h == null ? IsoTime.NONE : IsoTime.parse(h.optString("time"));
            if (at == IsoTime.NONE || at + HOUR <= now || !date.equals(dateAt(f, at))) continue;
            if (at <= now) rest = number(h, "rest");
            if (!h.isNull("code")) ahead = Math.max(ahead, h.optInt("code", -1));
            double p = number(h, "pop");
            // The Weather Service's chances are for blocks of hours: none is the likeliest.
            if (f.optBoolean("nws") || !(p > best)) continue;
            best = p;
            t.rainHour = clockHour(at, f.optLong("utcOffsetSeconds", 0));
        }
        // Stored hours ago, the day's own chance counts rain that is over by now.
        if (!Double.isNaN(rest)) {
            t.pop = (int) Math.round(rest);
            // Rain that's over goes with its chance (lib/day-chance.ts, withDayChances).
            if (t.pop < t.some && t.code >= WET_CODE && ahead >= 0) t.code = ahead;
        }
        return t;
    }

    /** A finite number, or NaN. */
    private static double number(JSONObject object, String key) {
        double value = object == null ? Double.NaN : object.optDouble(key, Double.NaN);
        return Double.isInfinite(value) ? Double.NaN : value;
    }

    static int clockHour(long at, long offsetSeconds) {
        Calendar c = Calendar.getInstance(TimeZone.getTimeZone("UTC"));
        c.setTimeInMillis(at + offsetSeconds * 1000L);
        return c.get(Calendar.HOUR_OF_DAY);
    }
}
