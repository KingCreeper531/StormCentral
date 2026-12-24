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
     * Puts the stored days and hours, from now on, into a refresh of the widget
     * ({now, days, hours} as WeatherWidgetData stores them), whose own request
     * then only told the conditions right now.
     */
    static void fill(JSONObject fresh, JSONObject f, long now) throws JSONException {
        String date = dateAt(f, now);
        JSONArray days = new JSONArray();
        JSONArray allDays = f.optJSONArray("days");
        for (int i = 0; allDays != null && i < allDays.length() && days.length() < DAYS; i++) {
            JSONObject d = allDays.optJSONObject(i);
            if (d == null || d.optString("date").compareTo(date) < 0) continue;
            days.put(copy(d, "date", "code", "hiC", "loC"));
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
        // A forecast some hours old may be past already: what it is now is part of today, in every widget.
        double temp = number(conditions, "tempC");
        double high = number(today, "hiC");
        double low = number(today, "loC");
        if (!Double.isNaN(temp)) {
            high = Math.max(high, temp);
            low = Math.min(low, temp);
        }
        conditions.put("hiC", high);
        conditions.put("loC", low);
        JSONObject first = days.optJSONObject(0);
        if (first != null && date.equals(first.optString("date"))) first.put("hiC", high).put("loC", low);
    }

    private static JSONObject copy(JSONObject from, String... keys) throws JSONException {
        JSONObject out = new JSONObject();
        for (String key : keys) if (!from.isNull(key)) out.put(key, from.get(key));
        return out;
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
        int pop = 0;
        /** The place's clock hour rain is likeliest, of those still ahead today; -1 when unknown. */
        int rainHour = -1;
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
        double pop = number(d, "pop");
        t.pop = Double.isNaN(pop) ? 0 : (int) Math.round(pop);
        String date = dateAt(f, now);
        double best = -1;
        JSONArray hours = f.optJSONArray("hours");
        for (int i = 0; hours != null && i < hours.length(); i++) {
            JSONObject h = hours.optJSONObject(i);
            long at = h == null ? IsoTime.NONE : IsoTime.parse(h.optString("time"));
            if (at == IsoTime.NONE || at + HOUR <= now || !date.equals(dateAt(f, at))) continue;
            double p = number(h, "pop");
            if (!(p > best)) continue;
            best = p;
            t.rainHour = clockHour(at, f.optLong("utcOffsetSeconds", 0));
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
