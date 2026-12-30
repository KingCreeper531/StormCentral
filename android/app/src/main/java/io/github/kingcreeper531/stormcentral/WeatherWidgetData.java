package io.github.kingcreeper531.stormcentral;

import android.content.Context;
import android.content.SharedPreferences;
import android.content.res.Configuration;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;
import org.json.JSONTokener;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.text.SimpleDateFormat;
import java.util.ArrayList;
import java.util.Calendar;
import java.util.Date;
import java.util.List;
import java.util.Locale;
import java.util.TimeZone;

/**
 * Data for the home-screen widget: the snapshot the web app and the background
 * runner store, and the widget's own refresh of the conditions right now (the
 * days and hours come from {@link StoredForecast}).
 *
 * <p>The snapshot is a JSON string under {@link #KEY} in the SharedPreferences
 * file the background runner's key-value store uses (its label, RUNNER_LABEL
 * in capacitor.config.ts):
 *
 * <pre>
 * { "place": { "name": "Norman, OK", "lat": 35.22, "lon": -97.44 },
 *   "unit": "F",
 *   "now": { "tempC": 24.5, "code": 95, "text": "Thunderstorm", "hiC": 31.0, "loC": 17.2,
 *            "isDay": true, "time": "2026-10-07T19:00:00Z" },
 *   "alert": { "event": "Tornado Warning", "zone": "America/Chicago", "until": "2026-10-07T20:12:00Z" },   (no "zone" where only the phone's clock is known; and "from" while it's still ahead,
 *            "fast" with how many ms the phone's clock was ahead, "open" in place of "until" for one until further notice, with the time it may stand there; "vague" beside it where nobody can read the end;
 *            "urgency", "rank" (the older number) and "id" to tell it from another; "at" by the phone's clock, in ms, when Android put it there, or the time of the list it's from: {@link WidgetWarning})
 *   "warnings": { "at": "2026-10-07T19:05:00Z", "unsure": true },   (when the list was last known in full, by the phone's clock; {@link WidgetDoubt})
 *   "days": [ { "date": "2026-10-07", "code": 95, "hiC": 31.0, "loC": 17.2 }, ... ],
 *   "hours": [ { "time": "2026-10-07T19:00:00Z", "code": 95, "tempC": 24.5 }, ... ],
 *   "updated": "2026-10-07T19:05:00Z" }
 * </pre>
 *
 * {@code now}, {@code alert}, {@code warnings}, {@code days} and {@code hours} may be missing or
 * null. Days are the place's local dates; hours are instants.
 */
final class WeatherWidgetData {

    /** The background runner's label, which names its SharedPreferences file. */
    static final String PREFS = "io.github.kingcreeper531.stormcentral.alerts";
    static final String KEY = "widget";
    /** Today's readings so far ({@link StoredForecast#seen}). */
    private static final String SEEN = "widget-seen";

    /** Returned by {@link #parseIso} for a missing or unreadable time. */
    static final long NO_TIME = IsoTime.NONE;

    /** Forecast lengths the widgets show (the hourly list also has the current hour). */
    static final int DAYS = 5;
    static final int HOURS = 5;
    /**
     * Forecast lengths stored: more than shown, so the widgets still have a
     * forecast when the next refresh comes late (the phone dozing with the app
     * closed) instead of running out and showing "No data yet".
     */
    static final int STORED_DAYS = StoredForecast.DAYS;
    static final int STORED_HOURS = StoredForecast.HOURS;

    /** A snapshot whose conditions are newer than this is not refetched. */
    private static final long FRESH_MS = 10 * 60 * 1000L;
    private static final int TIMEOUT_MS = 10_000;
    private static final int MAX_BODY_BYTES = 256 * 1024;
    private static final String USER_AGENT = "StormCentral-Widget";

    private WeatherWidgetData() {}

    // ---- Snapshot ----------------------------------------------------------

    private static SharedPreferences prefs(Context context) {
        return context.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }

    /** The app's theme setting: "light", "dark" or "system" (the default). */
    static String theme(Context context) {
        try {
            String t = prefs(context).getString("theme", null);
            return t == null ? "system" : t;
        } catch (RuntimeException e) {
            return "system";
        }
    }

    /** Whether the widgets are transparent over the wallpaper (the app's "widgetBg" setting) rather than on a panel. */
    static boolean transparent(Context context) {
        try {
            return "transparent".equals(prefs(context).getString("widgetBg", null));
        } catch (RuntimeException e) {
            return false;
        }
    }

    /** The app's clock setting: "12", "24" or "auto" (follow the phone; the default). */
    static String clock(Context context) {
        try {
            String c = prefs(context).getString("clock", null);
            return "12".equals(c) || "24".equals(c) ? c : "auto";
        } catch (RuntimeException e) {
            return "auto";
        }
    }

    /** True when times should read "15:00" rather than "3:00 PM". */
    static boolean use24Hour(Context context) {
        String c = clock(context);
        if ("24".equals(c)) return true;
        if ("12".equals(c)) return false;
        return android.text.format.DateFormat.is24HourFormat(context);
    }

    /** The stored snapshot, or null when there is none or it is not a JSON object. */
    static JSONObject read(Context context) {
        String raw;
        try {
            raw = prefs(context).getString(KEY, null);
        } catch (RuntimeException e) { // e.g. ClassCastException for a non-string value
            return null;
        }
        if (raw == null) return null;
        try {
            Object value = new JSONTokener(raw).nextValue();
            if (value instanceof String) { // tolerate a double-encoded string
                value = new JSONTokener((String) value).nextValue();
            }
            return value instanceof JSONObject ? (JSONObject) value : null;
        } catch (JSONException e) {
            return null;
        }
    }

    /** The place's {lat, lon}, or null when the snapshot has no usable place. */
    static double[] coordinates(JSONObject snapshot) {
        JSONObject place = snapshot == null ? null : snapshot.optJSONObject("place");
        if (place == null) return null;
        double lat = place.optDouble("lat", Double.NaN);
        double lon = place.optDouble("lon", Double.NaN);
        // Written so NaN fails too.
        if (!(lat >= -90 && lat <= 90 && lon >= -180 && lon <= 180)) return null;
        return new double[] {lat, lon};
    }

    /**
     * True when the snapshot has a place and its conditions or forecast are
     * missing, or older than 10 minutes (an hour when Google is the source:
     * its free tier is per key).
     */
    static boolean needsRefresh(Context context, JSONObject snapshot, long nowMs) {
        if (coordinates(snapshot) == null) return false;
        if (snapshot.optJSONObject("now") == null) return true;
        if (snapshot.optJSONArray("days") == null || snapshot.optJSONArray("hours") == null) return true;
        long updated = parseIso(string(snapshot, "updated"));
        long fresh = googleKey(context) != null ? GOOGLE_FRESH_MS : FRESH_MS;
        return updated == NO_TIME || Math.abs(nowMs - updated) >= fresh;
    }

    // ---- Forecast source ("Forecast from" in the app) -----------------------

    private static final long GOOGLE_FRESH_MS = 60 * 60 * 1000L;

    private static String pref(Context context, String key) {
        try {
            String v = prefs(context).getString(key, null);
            return v == null || v.trim().isEmpty() ? null : v.trim();
        } catch (RuntimeException e) {
            return null;
        }
    }

    /** The Open-Meteo model chosen in the app ("ecmwf_ifs"), or null for the best match. */
    static String forecastModel(Context context) {
        return StoredForecast.modelToday(pref(context, "forecastModel"));
    }

    /** The person's Google key, only while Google is the chosen source. */
    static String googleKey(Context context) {
        return "google".equals(pref(context, "forecastSource")) ? pref(context, "googleKey") : null;
    }

    /**
     * Writes fresh conditions and forecast (the keys of {@code fresh}: now, days,
     * hours) into the latest stored snapshot, so a place, unit or alert written
     * meanwhile is kept, and returns it. Returns null, writing nothing, when the
     * place was removed or moved since the fetch started.
     */
    static synchronized JSONObject storeForecast(Context context, double[] fetchedFor, JSONObject fresh) {
        JSONObject latest = read(context);
        double[] place = coordinates(latest);
        if (place == null
                || Math.abs(place[0] - fetchedFor[0]) > 1e-4
                || Math.abs(place[1] - fetchedFor[1]) > 1e-4) {
            return null;
        }
        try {
            for (String key : new String[] {"now", "days", "hours"}) {
                if (fresh.has(key)) latest.put(key, "now".equals(key) ? StoredForecast.keepAirport(latest.optJSONObject("now"), fresh.optJSONObject("now"), System.currentTimeMillis()) : fresh.get(key));
            }
            latest.put("updated", formatIso(System.currentTimeMillis()));
        } catch (JSONException e) {
            return null;
        }
        prefs(context).edit().putString(KEY, latest.toString()).commit();
        return latest;
    }

    /**
     * Puts the warning Android itself knows of ({@link WidgetWarning}) into the snapshot of the same place. Returns that,
     * or null when nothing changes that is seen. {@code alone}: others may be out that whoever told of this one doesn't say.
     */
    static synchronized JSONObject storeWarning(Context context, double lat, double lon, JSONObject alert, boolean alone) throws JSONException {
        JSONObject latest = read(context);
        double[] place = coordinates(latest);
        if (alert == null || place == null || Math.abs(place[0] - lat) > 1e-4 || Math.abs(place[1] - lon) > 1e-4) return null;
        JSONObject before = latest.optJSONObject("alert");
        if (!WidgetWarning.givesWay(before, alert, alone, System.currentTimeMillis())) return null;
        prefs(context).edit().putString(KEY, latest.put("alert", alert).toString()).commit();
        return before != null && WidgetWarning.looksLike(before, alert) ? null : latest;
    }

    /** Takes a warning that was cancelled ({@code event}, its number) from the snapshot of the same place; null when another stands there, or none. */
    static synchronized JSONObject clearWarning(Context context, double lat, double lon, String event) throws JSONException {
        JSONObject latest = read(context);
        double[] place = coordinates(latest);
        if (place == null || Math.abs(place[0] - lat) > 1e-4 || Math.abs(place[1] - lon) > 1e-4) return null;
        JSONObject alert = latest.optJSONObject("alert");
        if (alert == null || !WidgetWarning.number(event).equals(alert.optString("id"))) return null;
        prefs(context).edit().putString(KEY, latest.put("alert", JSONObject.NULL).toString()).commit();
        return latest;
    }

    /** Today's highlight saved by the app ("Near-record high: 84°…"), or null when there is none or it has expired. */
    static String note(JSONObject snapshot, long nowMs) {
        JSONObject note = snapshot == null ? null : snapshot.optJSONObject("note");
        String text = string(note, "text");
        if (text == null) return null;
        long until = parseIso(string(note, "until"));
        return until != NO_TIME && until <= nowMs ? null : text;
    }

    /** A non-empty string value, or null for a missing, null or empty one. */
    static String string(JSONObject object, String key) {
        if (object == null || object.isNull(key)) return null;
        Object value = object.opt(key);
        if (!(value instanceof String)) return null;
        String s = ((String) value).trim();
        return s.isEmpty() ? null : s;
    }

    /** A finite number value, or NaN. */
    static double number(JSONObject object, String key) {
        if (object == null) return Double.NaN;
        double value = object.optDouble(key, Double.NaN);
        return Double.isInfinite(value) ? Double.NaN : value;
    }

    /** Whether to show Fahrenheit: the snapshot's unit, else the locale's custom. */
    static boolean fahrenheit(JSONObject snapshot) {
        String unit = string(snapshot, "unit");
        if ("F".equalsIgnoreCase(unit)) return true;
        if ("C".equalsIgnoreCase(unit)) return false;
        String country = Locale.getDefault().getCountry();
        return "US".equals(country) || "LR".equals(country) || "MM".equals(country)
                || "BS".equals(country) || "BZ".equals(country) || "KY".equals(country)
                || "PW".equals(country);
    }

    /** A Celsius temperature rounded in the display unit. */
    static int displayTemp(double celsius, boolean fahrenheit) {
        return (int) Math.round(fahrenheit ? celsius * 9.0 / 5.0 + 32.0 : celsius);
    }

    /** What the app or its background script last worked out for a place, while it's recent; or null. */
    static JSONObject storedForecast(Context context, double lat, double lon, long nowMs) {
        return StoredForecast.pick(lat, lon, nowMs, pref(context, StoredForecast.KEY), pref(context, StoredForecast.HOME_KEY));
    }

    // ---- Open-Meteo --------------------------------------------------------

    /**
     * A refresh for the widgets as {now, days, hours} (snapshot shapes): the
     * conditions right now, with the days and hours the app stored for this
     * place. Only when it has stored none lately does the forecast come from
     * here too. Throws on any failure.
     */
    static JSONObject fetchForecast(Context context, double lat, double lon)
            throws IOException, JSONException {
        long now = System.currentTimeMillis();
        JSONObject stored = storedForecast(context, lat, lon, now);
        JSONObject fresh = fetchChosen(context, lat, lon, stored != null);
        if (stored != null) {
            JSONObject conditions = fresh.optJSONObject("now");
            if (conditions != null) StoredForecast.blend(conditions, stored, now);
            // The snapshot's own reading too: the app may have written it since the last refresh.
            JSONObject last = read(context);
            double[] place = coordinates(last);
            boolean same = place != null && Math.abs(place[0] - lat) <= 1e-4 && Math.abs(place[1] - lon) <= 1e-4;
            JSONObject seen = StoredForecast.seen(pref(context, SEEN), stored, now,
                    same ? last.optJSONObject("now") : null, conditions);
            prefs(context).edit().putString(SEEN, seen.toString()).apply();
            StoredForecast.fill(fresh, stored, seen, now);
        }
        return fresh;
    }

    /**
     * Conditions and forecast from the source chosen in the app: Google (with
     * the person's key), one Open-Meteo model, or the best match, falling back
     * to the best match when the chosen one fails or has nothing here.
     * {@code nowOnly}: just the conditions, without days and hours.
     */
    private static JSONObject fetchChosen(Context context, double lat, double lon, boolean nowOnly)
            throws IOException, JSONException {
        String key = googleKey(context);
        if (key != null) {
            try {
                return fetchGoogle(context, key, lat, lon, nowOnly);
            } catch (IOException | JSONException | RuntimeException e) {
                // Rejected key, quota or no network: an Open-Meteo forecast below.
            }
        }
        String model = forecastModel(context);
        if (model != null) {
            try {
                return fetchOpenMeteo(context, lat, lon, model, nowOnly);
            } catch (IOException | JSONException e) {
                // A regional model outside its area answers with nulls: the best match below.
            }
        }
        return fetchOpenMeteo(context, lat, lon, null, nowOnly);
    }

    private static JSONObject fetchOpenMeteo(Context context, double lat, double lon, String model, boolean nowOnly)
            throws IOException, JSONException {
        String url = String.format(Locale.US,
                "https://api.open-meteo.com/v1/forecast?latitude=%.4f&longitude=%.4f"
                        + "&current=temperature_2m,weather_code,cloud_cover,is_day&timezone=auto",
                lat, lon)
                + (nowOnly ? "" : String.format(Locale.US,
                        "&hourly=temperature_2m,weather_code,cloud_cover,precipitation_probability,precipitation,snowfall"
                                + "&daily=weather_code,cloud_cover_mean,temperature_2m_max,temperature_2m_min"
                                + "&forecast_days=%d&forecast_hours=%d",
                        STORED_DAYS, STORED_HOURS))
                + (model == null ? "" : "&models=" + model);
        HttpURLConnection connection = (HttpURLConnection) new URL(url).openConnection();
        try {
            connection.setConnectTimeout(TIMEOUT_MS);
            connection.setReadTimeout(TIMEOUT_MS);
            connection.setUseCaches(false);
            connection.setRequestProperty("User-Agent", USER_AGENT);
            connection.setRequestProperty("Accept", "application/json");
            int status = connection.getResponseCode();
            if (status != HttpURLConnection.HTTP_OK) {
                throw new IOException("Open-Meteo returned HTTP " + status);
            }
            try (InputStream in = connection.getInputStream()) {
                JSONObject body = new JSONObject(readBody(in));
                JSONObject out = new JSONObject();
                JSONObject stored = storedForecast(context, lat, lon, System.currentTimeMillis());
                double from = StoredForecast.rainFrom(stored, model);
                out.put("now", parseNow(context, body, System.currentTimeMillis(), from, stored));
                if (!nowOnly) {
                    out.put("days", parseDays(body, from));
                    out.put("hours", parseHours(body, from));
                }
                return out;
            }
        } finally {
            connection.disconnect();
        }
    }

    private static JSONObject getJson(String url) throws IOException, JSONException {
        HttpURLConnection connection = (HttpURLConnection) new URL(url).openConnection();
        try {
            connection.setConnectTimeout(TIMEOUT_MS);
            connection.setReadTimeout(TIMEOUT_MS);
            connection.setUseCaches(false);
            connection.setRequestProperty("User-Agent", USER_AGENT);
            connection.setRequestProperty("Accept", "application/json");
            int status = connection.getResponseCode();
            if (status != HttpURLConnection.HTTP_OK) throw new IOException("HTTP " + status);
            try (InputStream in = connection.getInputStream()) {
                return new JSONObject(readBody(in));
            }
        } finally {
            connection.disconnect();
        }
    }

    /** Google's current conditions, next hours and days in the snapshot's shape (three calls with the person's key, or one for the conditions alone). */
    private static JSONObject fetchGoogle(Context context, String key, double lat, double lon, boolean nowOnly) throws IOException, JSONException {
        String base = "https://weather.googleapis.com/v1/";
        String loc = String.format(Locale.US, "location.latitude=%.3f&location.longitude=%.3f&key=%s",
                lat, lon, java.net.URLEncoder.encode(key, "UTF-8"));
        JSONObject current = getJson(base + "currentConditions:lookup?" + loc);
        JSONObject daysBody = nowOnly ? new JSONObject() : getJson(base + "forecast/days:lookup?" + loc + "&days=" + STORED_DAYS + "&pageSize=" + STORED_DAYS);
        JSONObject hoursBody = nowOnly ? new JSONObject() : getJson(base + "forecast/hours:lookup?" + loc + "&hours=" + STORED_HOURS + "&pageSize=" + STORED_HOURS);

        double tempC = current.optJSONObject("temperature") == null ? Double.NaN : current.getJSONObject("temperature").optDouble("degrees", Double.NaN);
        if (Double.isNaN(tempC)) throw new JSONException("Google returned no temperature");
        JSONObject now = new JSONObject();
        now.put("tempC", round1(tempC));
        JSONObject cond = current.optJSONObject("weatherCondition");
        int code = googleCode(cond == null ? null : cond.optString("type", null));
        now.put("code", code);
        String text = cond == null || cond.optJSONObject("description") == null ? null : cond.getJSONObject("description").optString("text", null);
        if (text == null || text.isEmpty()) text = conditionText(speaking(context), code);
        if (text != null) now.put("text", text);
        now.put("isDay", current.optBoolean("isDaytime", true));
        long t = parseIso(string(current, "currentTime"));
        now.put("time", formatIso(t == NO_TIME ? System.currentTimeMillis() : t));

        JSONArray days = new JSONArray();
        JSONArray rawDays = daysBody.optJSONArray("forecastDays");
        for (int i = 0; rawDays != null && i < rawDays.length() && days.length() < STORED_DAYS; i++) {
            JSONObject d = rawDays.optJSONObject(i);
            JSONObject date = d == null ? null : d.optJSONObject("displayDate");
            if (date == null) continue;
            JSONObject day = new JSONObject();
            day.put("date", String.format(Locale.US, "%04d-%02d-%02d", date.optInt("year"), date.optInt("month"), date.optInt("day")));
            JSONObject daytime = d.optJSONObject("daytimeForecast");
            JSONObject dc = daytime == null ? null : daytime.optJSONObject("weatherCondition");
            if (dc != null) day.put("code", googleCode(dc.optString("type", null)));
            double hi = d.optJSONObject("maxTemperature") == null ? Double.NaN : d.getJSONObject("maxTemperature").optDouble("degrees", Double.NaN);
            double lo = d.optJSONObject("minTemperature") == null ? Double.NaN : d.getJSONObject("minTemperature").optDouble("degrees", Double.NaN);
            if (!Double.isNaN(hi)) day.put("hiC", round1(hi));
            if (!Double.isNaN(lo)) day.put("loC", round1(lo));
            if (days.length() == 0) {
                if (!Double.isNaN(hi)) now.put("hiC", round1(hi));
                if (!Double.isNaN(lo)) now.put("loC", round1(lo));
            }
            days.put(day);
        }

        JSONArray hours = new JSONArray();
        JSONArray rawHours = hoursBody.optJSONArray("forecastHours");
        for (int i = 0; rawHours != null && i < rawHours.length(); i++) {
            JSONObject h = rawHours.optJSONObject(i);
            JSONObject interval = h == null ? null : h.optJSONObject("interval");
            JSONObject temp = h == null ? null : h.optJSONObject("temperature");
            if (interval == null || temp == null || Double.isNaN(temp.optDouble("degrees", Double.NaN))) continue;
            JSONObject hour = new JSONObject();
            hour.put("time", interval.optString("startTime"));
            JSONObject hc = h.optJSONObject("weatherCondition");
            if (hc != null) hour.put("code", googleCode(hc.optString("type", null)));
            hour.put("tempC", round1(temp.optDouble("degrees")));
            hours.put(hour);
        }

        JSONObject out = new JSONObject();
        out.put("now", now);
        out.put("days", days);
        out.put("hours", hours);
        return out;
    }

    /** Google condition type ("SCATTERED_THUNDERSTORMS") → the nearest WMO code (as googleTypeToWmo in lib/google-weather.ts). */
    static int googleCode(String type) {
        String t = type == null ? "" : type.toUpperCase(Locale.US);
        if (t.isEmpty()) return 3;
        if (t.contains("THUNDER")) return 95;
        if (t.contains("HAIL")) return 96;
        if (t.equals("RAIN_AND_SNOW")) return 68;
        if (t.contains("SNOW")) return t.contains("HEAVY") || t.contains("STORM") ? 75 : t.contains("LIGHT") ? 71 : t.contains("SHOWER") ? 85 : 73;
        if (t.contains("SHOWER")) return t.contains("HEAVY") ? 82 : t.contains("LIGHT") || t.contains("CHANCE") ? 80 : 81;
        if (t.contains("RAIN")) return t.contains("HEAVY") ? 65 : t.contains("LIGHT") ? 61 : 63;
        if (t.contains("DRIZZLE")) return 53;
        if (t.contains("FOG") || t.contains("HAZE")) return 45;
        if (t.equals("CLEAR")) return 0;
        if (t.equals("MOSTLY_CLEAR")) return 1;
        if (t.equals("PARTLY_CLOUDY")) return 2;
        if (t.equals("MOSTLY_CLOUDY")) return StoredForecast.MOSTLY_CLOUDY;
        return 3;
    }

    private static String readBody(InputStream in) throws IOException {
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        byte[] buffer = new byte[8192];
        int n;
        while ((n = in.read(buffer)) != -1) {
            out.write(buffer, 0, n);
            if (out.size() > MAX_BODY_BYTES) throw new IOException("Open-Meteo response too large");
        }
        return out.toString("UTF-8");
    }

    /** Turns an Open-Meteo forecast response into a snapshot "now" object. */
    static JSONObject parseNow(Context context, JSONObject body, long fetchedAt, double from, JSONObject stored) throws JSONException {
        JSONObject current = body.getJSONObject("current");
        double tempC = current.getDouble("temperature_2m");
        if (Double.isNaN(tempC) || Double.isInfinite(tempC)) {
            throw new JSONException("temperature_2m is not a number");
        }
        // With timezone=auto, times are the place's local wall time without an
        // offset; utc_offset_seconds turns them back into an instant.
        long local = parseIso(string(current, "time"));
        long time = local == NO_TIME
                ? fetchedAt
                : local - body.optLong("utc_offset_seconds", 0L) * 1000L;
        int code = current.isNull("weather_code") ? -1 : current.optInt("weather_code", -1);
        code = StoredForecast.sky(StoredForecast.nowAt(code, tempC, coldNow(body, string(current, "time")), stored, time, from), current.optDouble("cloud_cover", Double.NaN));

        JSONObject now = new JSONObject();
        now.put("tempC", round1(tempC));
        if (code >= 0) now.put("code", code);
        String text = conditionText(speaking(context), code);
        if (text != null) now.put("text", text);
        JSONObject daily = body.optJSONObject("daily");
        double hi = first(daily, "temperature_2m_max");
        double lo = first(daily, "temperature_2m_min");
        if (!Double.isNaN(hi)) now.put("hiC", round1(hi));
        if (!Double.isNaN(lo)) now.put("loC", round1(lo));
        now.put("isDay", current.optInt("is_day", 1) != 0);
        now.put("time", formatIso(time));
        return now;
    }

    /** Daily forecast as snapshot "days": the place's local date, code, high and low. */
    static JSONArray parseDays(JSONObject body, double from) throws JSONException {
        JSONArray out = new JSONArray();
        JSONObject daily = body.optJSONObject("daily");
        JSONArray dates = daily == null ? null : daily.optJSONArray("time");
        if (dates == null) return out;
        for (int i = 0; i < dates.length() && out.length() < STORED_DAYS; i++) {
            String date = dates.optString(i, "");
            if (date.length() < 10) continue;
            JSONObject day = new JSONObject();
            day.put("date", date.substring(0, 10));
            int code = at(daily, "weather_code", i) >= 0 ? (int) at(daily, "weather_code", i) : -1;
            // Today's from its hours, which are here from now on. The other days' hours aren't.
            if (i == 0 && code >= 0) code = codeToday(body, date.substring(0, 10), code, from);
            // By its coldest hour: none of its snow falls where that is too warm for any.
            code = StoredForecast.sky(StoredForecast.snowAt(code, at(daily, "temperature_2m_min", i), from), at(daily, "cloud_cover_mean", i));
            if (code >= 0) day.put("code", code);
            double hi = at(daily, "temperature_2m_max", i);
            double lo = at(daily, "temperature_2m_min", i);
            if (!Double.isNaN(hi)) day.put("hiC", round1(hi));
            if (!Double.isNaN(lo)) day.put("loC", round1(lo));
            out.put(day);
        }
        return out;
    }

    private static int codeToday(JSONObject body, String date, int own, double from) {
        JSONObject hourly = body.optJSONObject("hourly");
        JSONArray times = hourly == null ? null : hourly.optJSONArray("time");
        if (times == null) return own;
        List<StoredForecast.Hour> left = new ArrayList<>();
        // The first hour's code is for what fell up to now.
        for (int i = 1; i < times.length() && times.optString(i, "").startsWith(date); i++) {
            double code = at(hourly, "weather_code", i);
            left.add(StoredForecast.hour(i * 3_600_000L, Double.isNaN(code) ? -1 : (int) code, at(hourly, "precipitation_probability", i), at(hourly, "precipitation", i), at(hourly, "snowfall", i), coldIn(hourly, i), from));
        }
        return StoredForecast.dayCode(own, left);
    }

    /** Hourly forecast as snapshot "hours": instants, code and temperature. */
    static JSONArray parseHours(JSONObject body, double from) throws JSONException {
        JSONArray out = new JSONArray();
        JSONObject hourly = body.optJSONObject("hourly");
        JSONArray times = hourly == null ? null : hourly.optJSONArray("time");
        if (times == null) return out;
        long offset = body.optLong("utc_offset_seconds", 0L) * 1000L;
        for (int i = 0; i < times.length() && out.length() < STORED_HOURS; i++) {
            long local = parseIso(times.optString(i, null));
            double temp = at(hourly, "temperature_2m", i);
            if (local == NO_TIME || Double.isNaN(temp)) continue;
            JSONObject hour = new JSONObject();
            hour.put("time", formatIso(local - offset));
            hour.put("tempC", round1(temp));
            // An hour's code is for what falls up to its time: the hour that begins here has the next one (lib/weather/hour-row.ts).
            int k = Double.isNaN(at(hourly, "weather_code", i + 1)) ? i : i + 1;
            double code = at(hourly, "weather_code", k);
            if (!Double.isNaN(code)) hour.put("code", StoredForecast.sky(StoredForecast.snowAt((int) code, coldIn(hourly, k), from), at(hourly, "cloud_cover", k)));
            out.put(hour);
        }
        return out;
    }

    /** The colder end of the hour that this local time is in, or NaN without the hours. */
    private static double coldNow(JSONObject body, String local) {
        JSONObject hourly = body.optJSONObject("hourly");
        JSONArray times = hourly == null ? null : hourly.optJSONArray("time");
        // Both as "2026-12-28T09:15": the first one later by its letters is the hour's end.
        for (int i = 0; local != null && times != null && i < times.length(); i++) {
            if (times.optString(i, "").compareTo(local) > 0) return coldIn(hourly, i);
        }
        return Double.NaN;
    }

    /** The colder end of the hour that ends at {@code i}. */
    private static double coldIn(JSONObject hourly, int i) {
        return StoredForecast.colder(i > 0 ? at(hourly, "temperature_2m", i - 1) : Double.NaN, at(hourly, "temperature_2m", i));
    }

    /** values[key][i] as a finite number, or NaN. */
    private static double at(JSONObject block, String key, int i) {
        JSONArray values = block == null ? null : block.optJSONArray(key);
        if (values == null || i >= values.length() || values.isNull(i)) return Double.NaN;
        double value = values.optDouble(i, Double.NaN);
        return Double.isInfinite(value) ? Double.NaN : value;
    }

    private static double first(JSONObject daily, String key) {
        JSONArray values = daily == null ? null : daily.optJSONArray(key);
        if (values == null || values.length() == 0 || values.isNull(0)) return Double.NaN;
        double value = values.optDouble(0, Double.NaN);
        return Double.isInfinite(value) ? Double.NaN : value;
    }

    private static double round1(double value) {
        return Math.round(value * 10.0) / 10.0;
    }

    /** An emoji for a WMO weather code (the moon for clear nights). */
    static String icon(int code, boolean isDay) {
        switch (code) {
            case 0:
                return isDay ? "\u2600\uFE0F" : "\uD83C\uDF19";
            case 1:
                return isDay ? "\uD83C\uDF24\uFE0F" : "\uD83C\uDF19";
            case 2:
                return "\u26C5";
            case 3:
                return "\u2601\uFE0F";
            case StoredForecast.MOSTLY_CLOUDY:
                return "\uD83C\uDF25\uFE0F";
            case 36:
                return "\uD83C\uDF2C\uFE0F";
            case 45:
            case 48:
                return "\uD83C\uDF2B\uFE0F";
            case 51:
            case 53:
            case 55:
            case 80:
            case 81:
            case 82:
                return "\uD83C\uDF26\uFE0F";
            case 56:
            case 57:
            case 61:
            case 63:
            case 65:
            case 66:
            case 67:
                return "\uD83C\uDF27\uFE0F";
            case 68:
            case 71:
            case 73:
            case 75:
            case 77:
            case 85:
            case 86:
                return "\uD83C\uDF28\uFE0F";
            case 95:
            case 96:
            case 99:
                return "\u26C8\uFE0F";
            default:
                return "\u2601\uFE0F";
        }
    }

    /** Short text for a WMO weather code, or null for an unknown code. */
    static String conditionText(Context context, int code) {
        int res;
        switch (code) {
            case 0:
                res = R.string.widget_cond_clear;
                break;
            case 1:
                res = R.string.widget_cond_mostly_clear;
                break;
            case 2:
                res = R.string.widget_cond_partly_cloudy;
                break;
            case 3:
                res = R.string.widget_cond_overcast;
                break;
            case StoredForecast.MOSTLY_CLOUDY:
                res = R.string.widget_cond_mostly_cloudy;
                break;
            case 36:
                res = R.string.widget_cond_drifting_snow;
                break;
            case 45:
            case 48:
                res = R.string.widget_cond_fog;
                break;
            case 51:
            case 53:
            case 55:
                res = R.string.widget_cond_drizzle;
                break;
            case 56:
            case 57:
            case 66:
            case 67:
                res = R.string.widget_cond_freezing_rain;
                break;
            case 61:
            case 63:
            case 65:
                res = R.string.widget_cond_rain;
                break;
            case 68:
                res = R.string.widget_cond_rain_and_snow;
                break;
            case 71:
            case 73:
            case 75:
            case 77:
            case 85:
            case 86:
                res = R.string.widget_cond_snow;
                break;
            case 80:
            case 81:
            case 82:
                res = R.string.widget_cond_showers;
                break;
            case 95:
            case 96:
            case 99:
                res = R.string.widget_cond_thunderstorm;
                break;
            default:
                return null;
        }
        return context.getString(res);
    }

    // ---- Times -------------------------------------------------------------

    /** Epoch milliseconds, or {@link #NO_TIME} ({@link IsoTime}). */
    static long parseIso(String s) {
        return IsoTime.parse(s);
    }

    /**
     * The context the widgets are drawn with: in the app's language, which needn't be the phone's. Else the warning's name
     * would be Spanish and the "until 8:15 PM" after it English. The phone's region stays, and its dark mode.
     */
    static Context speaking(Context context) {
        try {
            Configuration phone = context.getResources().getConfiguration();
            String app = Lang.spanish(AlertsWorker.readConfig(context)) ? "es" : "en";
            Locale now = phone.getLocales().get(0);
            if (app.equals(now.getLanguage())) return context;
            Configuration own = new Configuration(phone);
            own.setLocale(new Locale(app, now.getCountry()));
            return context.createConfigurationContext(own);
        } catch (RuntimeException e) {
            // Two languages in one line are better than no widget.
            return context;
        }
    }

    /** The language {@code context} speaks ({@link #speaking}). */
    private static Locale locale(Context context) {
        return context.getResources().getConfiguration().getLocales().get(0);
    }

    /** "3 PM" or "15:00" in the device's zone, following the app's clock setting. */
    static String formatHour(Context context, long millis) {
        String pattern = use24Hour(context) ? "HH:mm" : "h a";
        return new SimpleDateFormat(pattern, locale(context)).format(new Date(millis));
    }

    /** Today's date on the device ("2026-10-07"), to compare with "days" dates. */
    static String localDate(long millis) {
        return new SimpleDateFormat("yyyy-MM-dd", Locale.US).format(new Date(millis));
    }

    /** Short weekday ("Thu") for a "yyyy-MM-dd" date, or null when unreadable. */
    static String weekday(Context context, String date) {
        try {
            SimpleDateFormat in = new SimpleDateFormat("yyyy-MM-dd", Locale.US);
            in.setLenient(false);
            Date d = in.parse(date);
            return d == null ? null : new SimpleDateFormat("EEE", locale(context)).format(d);
        } catch (java.text.ParseException e) {
            return null;
        }
    }

    /** Formats epoch milliseconds as "2026-10-07T19:05:00Z". */
    static String formatIso(long millis) {
        SimpleDateFormat format = new SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss'Z'", Locale.US);
        format.setTimeZone(TimeZone.getTimeZone("UTC"));
        return format.format(new Date(millis));
    }

    /**
     * A time in the device's zone and the app's 12/24-hour setting ("3:12 PM"), with the
     * weekday in front when it is not today ("Thu 3:12 PM").
     */
    static String formatTime(Context context, long millis, long nowMs) {
        String day = dayUnlessToday(context, millis, nowMs, TimeZone.getDefault());
        return day == null ? clock(context, millis) : context.getString(R.string.widget_day_time, day, clock(context, millis));
    }

    /**
     * The same to go after "until" or "from". Spanish needs its articles there: "las 6:00 p. m.",
     * "la 1:00 p. m.", "el mié a las 6:00 a. m.". By {@code clock}, as the notification says it.
     */
    static String formatWhen(Context context, long millis, long nowMs, PlaceClock clock) {
        String time = clock(context, millis, clock.zone) + clock.after(millis, "es".equals(locale(context).getLanguage()));
        boolean one = time.matches("0?1\\D.*");
        String at = context.getString(one ? R.string.widget_at_one : R.string.widget_at, time);
        String day = dayUnlessToday(context, millis, nowMs, clock.zone);
        // "Hasta el mar" is as far as the sea (WarningText).
        return day == null ? at : context.getString(R.string.widget_day_at, day.replaceFirst("^mar\\.?$", "martes"), at);
    }

    /** "3:12 PM" in the device's zone and the app's 12/24-hour setting. */
    private static String clock(Context context, long millis) {
        return clock(context, millis, TimeZone.getDefault());
    }

    private static String clock(Context context, long millis, TimeZone zone) {
        SimpleDateFormat format = new SimpleDateFormat(use24Hour(context) ? "HH:mm" : "h:mm a", locale(context));
        format.setTimeZone(zone);
        return format.format(new Date(millis));
    }

    /** The weekday in {@code zone} ("Thu"), or null when it's today. */
    private static String dayUnlessToday(Context context, long millis, long nowMs, TimeZone zone) {
        Calendar then = Calendar.getInstance(zone);
        then.setTimeInMillis(millis);
        Calendar today = Calendar.getInstance(zone);
        today.setTimeInMillis(nowMs);
        if (then.get(Calendar.YEAR) == today.get(Calendar.YEAR)
                && then.get(Calendar.DAY_OF_YEAR) == today.get(Calendar.DAY_OF_YEAR)) {
            return null;
        }
        SimpleDateFormat format = new SimpleDateFormat("EEE", locale(context));
        format.setTimeZone(zone);
        return format.format(new Date(millis));
    }
}
