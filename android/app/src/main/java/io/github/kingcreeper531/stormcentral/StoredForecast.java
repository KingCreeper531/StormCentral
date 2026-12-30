package io.github.kingcreeper531.stormcentral;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.text.SimpleDateFormat;
import java.util.ArrayList;
import java.util.Calendar;
import java.util.Date;
import java.util.List;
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

    /** No airport's report is good for longer. */
    private static final long AIRPORT_MS = 75 * 60_000L;

    /**
     * What it is now: {@code was} as long as the airport's word in it is good ("until", written by the page), not what the
     * forecast alone says then. Thunder and freezing rain come first. As keepAirport in lib/alerting/widget.ts; both run
     * widget-now.json.
     */
    static JSONObject keepAirport(JSONObject was, JSONObject next, long now) throws JSONException {
        long until = was == null || was.isNull("until") ? IsoTime.NONE : IsoTime.parse(was.optString("until"));
        if (next == null || until == IsoTime.NONE || until <= now || until - now > AIRPORT_MS) return next;
        int code = next.optInt("code", -1);
        if (code >= 95 || code == 56 || code == 57 || code == 66 || code == 67) return next;
        double temp = number(was, "tempC");
        if (Double.isNaN(temp)) return next;
        JSONObject out = copy(next, "hiC", "loC", "isDay");
        for (String key : new String[] {"tempC", "code", "text", "time", "until"}) if (!was.isNull(key)) out.put(key, was.get(key));
        if (!next.isNull("hiC")) out.put("hiC", Math.max(number(next, "hiC"), temp));
        if (!next.isNull("loC")) out.put("loC", Math.min(number(next, "loC"), temp));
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

    /** One of a day's hours still to come, for a forecast of our own. */
    static final class Hour {
        /** When it begins (ms). */
        final long at;
        /** WMO weather code, or -1 when unknown. */
        final int code;
        /** %, mm and cm. */
        final double chance;
        final double mm;
        final double cm;
        private String kind;

        Hour(long at, int code, double chance, double mm, double cm) {
            this.at = at;
            this.code = code;
            this.chance = Double.isNaN(chance) ? 100 : chance;
            this.mm = Double.isNaN(mm) ? 0 : mm;
            this.cm = Double.isNaN(cm) ? 0 : cm;
        }
    }

    /** From this chance (%) on an hour is likely (lib/day-code.ts). */
    private static final int LIKELY = 50;

    /**
     * Ice or thunder that's likely in no hour of the day; rain between the thunder doesn't make it so (dayCourse in
     * lib/day-course.ts). The page adds the hours up as its own chance does; the chance beside these words is the largest hour's.
     */
    private static boolean maybe(String kind, List<Hour> wet) {
        if (!"ice".equals(kind) && !"storm".equals(kind)) return false;
        for (Hour h : wet) if (kind.equals(h.kind) && h.chance >= LIKELY && ("ice".equals(kind) || h.code >= 95)) return false;
        return true;
    }

    private static boolean isHeavySnow(int code) {
        return code == 75 || code == 86;
    }

    /** Those of the hours with rain or snow, each with its kind (wetHours in lib/day-code.ts). With one unknown: none, unless there's ice or thunder in the others. */
    private static List<Hour> wet(List<Hour> left) {
        List<Hour> wet = new ArrayList<>();
        long thunder = IsoTime.NONE;
        boolean likely = false;
        boolean known = true;
        boolean danger = false;
        // An hour or two of ice at under 10% aren't told (slightIce in lib/day-chance.ts).
        int slight = 0;
        for (Hour h : left) if (isIce(h.code) && h.chance < 10) slight++;
        for (Hour h : left) {
            known &= h.code >= 0;
            if (h.code < WET_CODE || (slight <= 2 && isIce(h.code) && h.chance < 10)) continue;
            h.kind = h.code >= 95 ? "storm" : isIce(h.code) ? "ice" : isSnow(h.code) ? "snow" : h.code == 68 ? "mix" : "rain";
            // Rain so soon after thunder is still the thunderstorms', but not likely rain after unlikely thunder.
            boolean near = thunder != IsoTime.NONE && h.at - thunder <= 3 * HOUR;
            if ("rain".equals(h.kind) && near && (likely || h.chance < LIKELY)) h.kind = "storm";
            if (h.code >= 95) likely = h.chance >= LIKELY || (near && likely);
            if ("storm".equals(h.kind)) thunder = h.at;
            danger |= "storm".equals(h.kind) || ("ice".equals(h.kind) && h.chance >= 20);
            wet.add(h);
        }
        return known || danger ? wet : new ArrayList<>();
    }

    /** What gives these hours their name (mainOf in lib/day-code.ts). */
    private static String main(List<Hour> wet) {
        double chance = 0;
        double mm = 0;
        double cm = 0;
        double iceChance = 0;
        double snowChance = 0;
        int heavy = 0;
        boolean storm = false;
        boolean ice = true;
        for (Hour h : wet) {
            chance += h.chance;
            mm += h.mm;
            if ("snow".equals(h.kind)) cm += h.cm;
            if (isHeavySnow(h.code)) heavy++;
            storm |= "storm".equals(h.kind);
            ice &= "ice".equals(h.kind);
            if ("ice".equals(h.kind)) iceChance += h.chance;
            if ("snow".equals(h.kind)) snowChance += h.chance;
        }
        if (ice) return "ice";
        boolean much = cm >= 5 || heavy >= 3;
        double rain = 0;
        double snow = 0;
        double mix = 0;
        for (Hour h : wet) {
            if ("ice".equals(h.kind) && h.chance >= 20 && (!much || h.code != 56 || iceChance > snowChance)) return "ice";
            double share = h.chance / (chance > 0 ? chance : 1) + h.mm / (mm > 0 ? mm : 1);
            if ("rain".equals(h.kind)) rain += share;
            else if ("snow".equals(h.kind)) snow += share;
            else if ("mix".equals(h.kind)) mix += share;
        }
        if (storm) return "storm";
        if (much) return "snow";
        return mix > Math.max(rain, snow) ? "mix" : snow > rain ? "snow" : "rain";
    }

    /** Heavy snow goes before snow showers, whose code is higher. */
    private static int rank(int code) {
        return code + (isHeavySnow(code) ? 20 : 0);
    }

    /** Heavy freezing rain, heavy snow, and thunderstorms with hail (isWorst in lib/day-course.ts). */
    private static boolean isWorst(int code) {
        return code == 67 || isHeavySnow(code) || code == 96 || code == 99;
    }

    /**
     * A day's code from its hours still to come, for a forecast of our own: Open-Meteo's is the highest hour's, and one hour
     * of snow makes a day of rain "Snow". By the page's rules (lib/day-code.ts). {@code own}: the day's, for one whose hours
     * aren't known.
     */
    static int dayCode(int own, List<Hour> left) {
        List<Hour> wet = wet(left);
        String main = main(wet);
        int code = -1;
        for (Hour h : wet) if (main.equals(h.kind) && (code < 0 || rank(h.code) > rank(code))) code = h.code;
        if (code >= 0 || left.isEmpty()) return code >= 0 ? code : own;
        // An hour or two of ice at under 10% among dry ones don't name the day either.
        int ice = -1;
        for (Hour h : left) {
            if (h.code < 0) return own;
            if (isIce(h.code)) ice = Math.max(ice, h.code);
            else code = cloudier(code, h.code);
        }
        // A dry day has the word of its average cloud (daySky in lib/day-chance.ts), not that of its grayest hour.
        if (ice < 0 && own >= 0 && own <= MOSTLY_CLOUDY && code <= MOSTLY_CLOUDY) return own;
        return code >= 0 ? code : ice;
    }

    /** Our code for "Mostly cloudy", between 2 and 3 (lib/weather/sky.ts). */
    static final int MOSTLY_CLOUDY = 4;

    /** The code of a sky with so much cloud, in percent; the source's own for anything that isn't a sky, or without an amount (withSky in lib/weather/sky.ts). */
    static int sky(int code, double cloud) {
        if (code < 0 || code > MOSTLY_CLOUDY || Double.isNaN(cloud)) return code;
        return cloud <= 12.5 ? 0 : cloud <= 37.5 ? 1 : cloud <= 62.5 ? 2 : cloud <= 87.5 ? MOSTLY_CLOUDY : 3;
    }

    /**
     * From how many °C on a forecast's snow is rain (lib/weather/warm-snow.ts has the count): Open-Meteo's best match in the
     * lower 48, which the page has stored as the mix, any other, and the National Blend, whose word holds.
     */
    static double rainFrom(JSONObject stored, String model) {
        if ("ncep_nbm_conus".equals(model)) return Double.POSITIVE_INFINITY;
        return model == null && stored != null && stored.optBoolean("mixed") ? 3 : 5;
    }

    /** What a code comes to at so many °C: any but snow stays, and so does snow where nobody knows how warm it is. */
    static int snowAt(int code, double cold, double from) {
        if (!isSnow(code) || Double.isNaN(cold) || cold < from) return code;
        return code == 71 ? 61 : code == 73 ? 63 : code == 75 ? 65 : code == 77 ? 51 : code == 85 ? 80 : 82;
    }

    /** The colder end of an hour, by what is known of it. */
    static double colder(double begin, double end) {
        return Double.isNaN(begin) ? end : Double.isNaN(end) ? begin : Math.min(begin, end);
    }

    /**
     * The code of a reading. Its snow goes by the colder one of its own temperature and the hour it's in, {@code cold}. An
     * answer without hours has none: then the stored hour has it, and where that hour is snow, snow it stays.
     */
    static int nowAt(int code, double tempC, double cold, JSONObject stored, long at, double from) {
        JSONArray hours = stored == null || !Double.isNaN(cold) ? null : stored.optJSONArray("hours");
        for (int i = 0; hours != null && i < hours.length(); i++) {
            JSONObject h = hours.optJSONObject(i);
            long begin = h == null ? IsoTime.NONE : IsoTime.parse(h.optString("time"));
            if (begin == IsoTime.NONE || at < begin || at >= begin + HOUR) continue;
            if (isSnow(h.optInt("code", -1))) return code;
            JSONObject next = hours.optJSONObject(i + 1);
            cold = colder(number(h, "tempC"), next == null ? Double.NaN : number(next, "tempC"));
            break;
        }
        return snowAt(code, colder(tempC, cold), from);
    }

    /** An hour with snow, and its centimeters, only where it's cold enough. */
    static Hour hour(long at, int code, double chance, double mm, double cm, double cold, double from) {
        return new Hour(at, snowAt(code, cold, from), chance, mm, cold >= from ? 0 : cm);
    }

    /** The higher code, but an overcast sky before a mostly cloudy one. */
    private static int cloudier(int a, int b) {
        return a == 3 && b == MOSTLY_CLOUDY || a == MOSTLY_CLOUDY && b == 3 ? 3 : Math.max(a, b);
    }

    /** The day's code, what falls and what comes after what, from its hours (dayCourse in lib/day-course.ts). After the high is known. */
    static void course(Today t, int own, List<Hour> left, long offsetSeconds, long now) {
        t.code = dayCode(own, left);
        List<Hour> wet = wet(left);
        String main = main(wet);
        List<Hour> real = new ArrayList<>();
        for (Hour h : wet) if (told(h.kind, main, wet)) real.add(h);
        List<List<Hour>> runs = together(real);
        // An hour of rain right before the thunder is the storm's own.
        for (int i = runs.size() - 2; i >= 0; i--) {
            Hour first = runs.get(i).get(0);
            Hour next = runs.get(i + 1).get(0);
            if (runs.get(i).size() == 1 && "rain".equals(first.kind) && (first.chance < LIKELY || !maybe("storm", wet)) && "storm".equals(next.kind) && next.at - first.at == HOUR) runs.remove(i);
        }
        t.runs = new String[runs.size()];
        t.runHours = new int[runs.size()];
        t.runHeavy = new int[runs.size()];
        t.runFaint = new boolean[runs.size()];
        t.runMaybe = new boolean[runs.size()];
        t.runLater = new boolean[runs.size()];
        double mm = 0;
        double cm = 0;
        for (Hour h : left) {
            mm += h.mm;
            cm += h.cm;
        }
        // Where the code names nothing the amounts do, however unlikely: "Little chance of snow".
        String falls = t.code < WET_CODE && cm / 0.7 > 0.2 * mm ? "snow" : falls(t.code, t.hiC);
        boolean rain = falls.startsWith("rain");
        boolean snow = falls.endsWith("snow");
        boolean ice = "freezing rain".equals(falls);
        for (int i = 0; i < t.runs.length; i++) {
            String kind = runs.get(i).get(0).kind;
            t.runs[i] = kind;
            t.runMaybe[i] = maybe(kind, wet);
            t.runLater[i] = runs.get(i).get(0).at - now > HOUR;
            t.runHours[i] = clockHour(runs.get(i).get(0).at, offsetSeconds);
            t.runHeavy[i] = -1;
            for (Hour h : runs.get(i)) if (t.runHeavy[i] < 0 && isWorst(h.code)) t.runHeavy[i] = clockHour(h.at, offsetSeconds);
            rain |= "rain".equals(kind) || "storm".equals(kind) || "mix".equals(kind);
            snow |= "snow".equals(kind) || "mix".equals(kind);
            ice |= "ice".equals(kind);
        }
        // As dayFalls in lib/weather/day-rain.ts: the chance is for all of it.
        t.what = rain && snow ? (ice ? "rain, snow or freezing rain" : "rain or snow") : !ice ? falls : rain ? "rain or freezing rain" : snow ? "snow or freezing rain" : falls;
    }

    /** Whether what falls is worth a word: not a single unlikely hour, unless it's a danger. */
    private static boolean told(String kind, String main, List<Hour> wet) {
        if (kind.equals(main) || "storm".equals(kind) || "ice".equals(kind)) return true;
        int n = 0;
        for (Hour h : wet) {
            if (!kind.equals(h.kind)) continue;
            n++;
            if (h.chance >= LIKELY || ("snow".equals(kind) && h.cm >= 1) || isHeavySnow(h.code)) return true;
        }
        return n > 1;
    }

    /** Hours of the same after one another. */
    private static List<List<Hour>> together(List<Hour> wet) {
        List<List<Hour>> runs = new ArrayList<>();
        for (Hour h : wet) {
            if (runs.isEmpty() || !runs.get(runs.size() - 1).get(0).kind.equals(h.kind)) runs.add(new ArrayList<>());
            runs.get(runs.size() - 1).add(h);
        }
        return runs;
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
        /** What falls: "rain", "snow", "freezing rain" or some of them, "rain or snow" (lib/weather/day-rain.ts). */
        String what = "rain";
        /** The forecast has an amount or thunder, however small the chance. */
        boolean wet;
        /** From which chance (%) on a figure is said. */
        int some = SOME_CHANCE;
        /** What comes one after the other, "rain", "snow", "ice" or "storm", where that changes; and the place's clock hours it begins at. */
        String[] runs = {};
        int[] runHours = {};
        /** The clock hour its worst begins at (heavy snow, heavy freezing rain, hail); -1 without any. */
        int[] runHeavy = {};
        /** Heavy snow with so small a chance that it's only "a chance of". */
        boolean[] runFaint = {};
        /** Ice or thunder without a likely hour: "possible". */
        boolean[] runMaybe = {};
        /** Begins more than an hour from now. */
        boolean[] runLater = {};
        /** What begins between midnight and 9 AM, told in the evening (null without any), and at which clock hour. */
        String early;
        int earlyHour;
    }

    /** What falls on a day of this code and high, for a forecast of our own (kindAt in lib/weather/day-rain.ts). */
    static String falls(int code, double hiC) {
        if (code == 68) return "rain or snow";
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
            t.runHeavy = new int[runs.length()];
            t.runFaint = new boolean[runs.length()];
            t.runMaybe = new boolean[runs.length()];
            t.runLater = new boolean[runs.length()];
            for (int i = 0; i < t.runs.length; i++) {
                JSONObject r = runs.optJSONObject(i);
                t.runs[i] = r == null ? "" : r.optString("kind");
                t.runFaint[i] = r != null && r.optBoolean("faint");
                t.runMaybe[i] = r != null && r.optBoolean("maybe");
                t.runLater[i] = r != null && r.optLong("at") - now > HOUR;
                t.runHeavy[i] = r == null || !r.has("heavy") ? -1 : clockHour(r.optLong("heavy"), f.optLong("utcOffsetSeconds", 0));
                t.runHours[i] = r == null ? 0 : clockHour(r.optLong("at"), f.optLong("utcOffsetSeconds", 0));
            }
        }
        double pop = number(d, "pop");
        t.pop = Double.isNaN(pop) ? -1 : (int) Math.round(pop);
        String date = dateAt(f, now);
        double best = -1;
        double rest = Double.NaN;
        int ahead = -1;
        int slight = 0;
        int ice = -1;
        boolean known = true;
        JSONArray hours = f.optJSONArray("hours");
        for (int i = 0; hours != null && i < hours.length(); i++) {
            JSONObject h = hours.optJSONObject(i);
            long at = h == null ? IsoTime.NONE : IsoTime.parse(h.optString("time"));
            if (at == IsoTime.NONE || at + HOUR <= now || !date.equals(dateAt(f, at))) continue;
            if (at <= now) rest = number(h, "rest");
            double p = number(h, "pop");
            int code = h.optInt("code", -1);
            known &= code >= 0;
            // An hour or two of ice at under 10% don't name the day (slightIce in lib/day-chance.ts).
            if (isIce(code) && p < 10) {
                slight++;
                ice = Math.max(ice, code);
            } else ahead = Math.max(ahead, code);
            // The Weather Service's chances are for blocks of hours: none is the likeliest.
            if (f.optBoolean("nws") || !(p > best)) continue;
            best = p;
            t.rainHour = clockHour(at, f.optLong("utcOffsetSeconds", 0));
        }
        // Stored hours ago, the day's own chance counts rain that is over by now.
        if (!Double.isNaN(rest)) {
            t.pop = (int) Math.round(rest);
            if (slight > 2) ahead = Math.max(ahead, ice);
            // Rain that's over goes with its chance (lib/day-chance.ts, withDayChances).
            if (t.pop < t.some && t.code >= WET_CODE && ahead >= 0 && known) t.code = ahead;
        }
        early(t, f, now);
        return t;
    }

    private static final String[] GRAVE = {"freezing rain", "heavy snow", "thunderstorms"};

    private static String kind(int code) {
        if (isIce(code)) return GRAVE[0];
        if (isHeavySnow(code)) return GRAVE[1];
        if (code >= 95) return GRAVE[2];
        if (code == 68 || code == 69) return "rain or snow";
        return isSnow(code) ? "snow" : code >= WET_CODE ? "rain" : null;
    }

    /** From 5 PM on, what begins between midnight and 9 AM: the gravest, or else the first (earlyMorning in lib/alerting/early-morning.ts, held to it by early-morning.json). */
    static void early(Today t, JSONObject f, long now) {
        long off = f.optLong("utcOffsetSeconds", 0);
        if (clockHour(now, off) < 17) return;
        long day = 24 * HOUR;
        long own = now + off * 1000L;
        long midnight = (own + day - 1) / day * day - off * 1000L;
        JSONArray hours = f.optJSONArray("hours");
        String before = null;
        String[] what = new String[GRAVE.length + 1];
        long[] when = new long[what.length];
        for (int i = 0; hours != null && i < hours.length(); i++) {
            JSONObject h = hours.optJSONObject(i);
            long at = h == null ? IsoTime.NONE : IsoTime.parse(h.optString("time"));
            if (at == IsoTime.NONE || at < midnight - HOUR || at >= midnight + 9 * HOUR) continue;
            String kind = kind(h.optInt("code", -1));
            // Written so that an unknown chance counts.
            if (kind == null || number(h, "pop") < LIKELY) continue;
            if (at < midnight) {
                before = kind;
                continue;
            }
            for (int k = 0; k < what.length; k++) {
                if (what[k] != null || (k < GRAVE.length ? !GRAVE[k].equals(kind) || kind.equals(before) : before != null)) continue;
                what[k] = kind;
                when[k] = at;
            }
        }
        for (int k = 0; k < what.length && t.early == null; k++) {
            t.early = what[k];
            t.earlyHour = clockHour(when[k], off);
        }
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

    /**
     * What to ask for where an older app stored {@code m}, until this one is opened: a model that has left the list is the
     * best match (null), as in modelToday of lib/forecast-source-ids.ts.
     */
    static String modelToday(String m) {
        // Passed into a URL: only model-name characters.
        if (m == null || !m.matches("[a-z0-9_]{1,40}")) return null;
        if (m.equals("ncep_aigfs025") || m.equals("jma_seamless")) return null;
        return m.equals("ecmwf_ifs025") ? "ecmwf_ifs" : m;
    }
}
