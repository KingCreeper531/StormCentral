package io.github.kingcreeper531.stormcentral;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertNotNull;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertTrue;

import org.json.JSONArray;
import org.json.JSONObject;
import org.junit.Before;
import org.junit.Test;

import java.io.File;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.util.ArrayList;
import java.util.List;

/**
 * The widgets and the briefing say what the app said. The fixture is written by
 * src/lib/stored-forecast.test.ts: Des Moines, stored at 6:15 AM on Dec 24, 2026.
 */
public class StoredForecastTest {
    private static final double LAT = 41.5;
    private static final double LON = -93.7;
    private static final long HOUR = 3_600_000L;
    private static final long NOW = IsoTime.parse("2026-12-24T12:20:00Z");

    private String raw;

    @Before
    public void read() throws Exception {
        File dir = new File("").getAbsoluteFile();
        String fixture = "android/app/src/test/resources/stored-forecast.json";
        while (dir != null && !new File(dir, fixture).exists()) dir = dir.getParentFile();
        raw = new String(Files.readAllBytes(new File(dir, fixture).toPath()), StandardCharsets.UTF_8);
    }

    private static JSONObject ownNow() throws Exception {
        return new JSONObject("{\"now\":{\"tempC\":-3.1,\"code\":3,\"hiC\":9.9,\"loC\":9.9}}");
    }

    @Test
    public void takenForTheSamePlaceWhileRecent() {
        assertNotNull(StoredForecast.pick(LAT, LON, NOW, raw));
        assertNotNull(StoredForecast.pick(LAT, LON, NOW + 5 * HOUR, raw));
        assertNull(StoredForecast.pick(LAT, LON, NOW + 6 * HOUR, raw));
        assertNull(StoredForecast.pick(LAT, LON + 0.01, NOW, raw));
        assertNull(StoredForecast.pick(LAT, LON, NOW, null, "", "broken", "{}"));
    }

    @Test
    public void theBriefingsOwnPlaceIsFoundToo() throws Exception {
        String elsewhere = new JSONObject(raw).put("lat", 30).toString();
        assertNotNull(StoredForecast.pick(LAT, LON, NOW, elsewhere, raw));
    }

    @Test
    public void notTakenWithoutTodaysHighAndLow() throws Exception {
        JSONObject f = new JSONObject(raw);
        f.getJSONArray("days").getJSONObject(0).put("hiC", JSONObject.NULL);
        assertNull(StoredForecast.pick(LAT, LON, NOW, f.toString()));
    }

    @Test
    public void theWidgetShowsTheAppsDaysAndItsOwnTemperatureNow() throws Exception {
        JSONObject fresh = ownNow();
        StoredForecast.fill(fresh, new JSONObject(raw), null, NOW + 2 * HOUR);
        JSONObject now = fresh.getJSONObject("now");
        assertEquals(-3.1, now.getDouble("tempC"), 0);
        assertEquals(5.5, now.getDouble("hiC"), 0);
        assertEquals(-6.2, now.getDouble("loC"), 0);
        JSONObject day = fresh.getJSONArray("days").getJSONObject(0);
        assertEquals("2026-12-24", day.getString("date"));
        assertEquals(5.5, day.getDouble("hiC"), 0);
        assertEquals("2026-12-24T14:00:00.000Z", fresh.getJSONArray("hours").getJSONObject(0).getString("time"));
        assertEquals(StoredForecast.HOURS, fresh.getJSONArray("hours").length());
    }

    private static JSONObject reading(double tempC, String time) throws Exception {
        return new JSONObject().put("tempC", tempC).put("time", time);
    }

    /** A refresh with this reading, after those kept in {@code seen}; checks what every widget shows for today. */
    private String refresh(String seen, double tempC, String time, double high, double low) throws Exception {
        JSONObject f = new JSONObject(raw);
        JSONObject fresh = new JSONObject().put("now", reading(tempC, time));
        long now = IsoTime.parse(time);
        JSONObject kept = StoredForecast.seen(seen, f, now, null, fresh.getJSONObject("now"));
        StoredForecast.fill(fresh, f, kept, now);
        for (JSONObject shown : new JSONObject[] {fresh.getJSONObject("now"), fresh.getJSONArray("days").getJSONObject(0)}) {
            assertEquals(high, shown.getDouble("hiC"), 0);
            assertEquals(low, shown.getDouble("loC"), 0);
        }
        return kept.toString();
    }

    @Test
    public void todaysReadingsStayInTodaysHighAndLow() throws Exception {
        String seen = refresh(null, -9.4, "2026-12-24T12:15:00Z", 5.5, -9.4);
        seen = refresh(seen, 8.2, "2026-12-24T17:00:00Z", 8.2, -9.4);
        seen = refresh(seen, 3, "2026-12-24T18:00:00Z", 8.2, -9.4);
        // Des Moines' next day starts over.
        refresh(seen, 1, "2026-12-25T06:10:00Z", 7, -3);
        refresh("broken", 1, "2026-12-24T18:00:00Z", 5.5, -6.2);
    }

    /** Stored: 5.0° at noon and 6.0° at 1 PM; the best match alone says 9° at 12:30, above the day's high of 5.5°. */
    @Test
    public void aRefreshGoesHalfwayToTheMixedForecast() throws Exception {
        String time = "2026-12-24T18:30:00Z";
        JSONObject f = new JSONObject(raw).put("mixed", true);
        f.getJSONArray("hours").getJSONObject(6).put("tempC", 5);
        f.getJSONArray("hours").getJSONObject(7).put("tempC", 6);
        long now = IsoTime.parse(time);
        JSONObject fresh = new JSONObject().put("now", reading(9, time));
        StoredForecast.blend(fresh.getJSONObject("now"), f, now);
        assertEquals(7.3, fresh.getJSONObject("now").getDouble("tempC"), 1e-9);
        // The high goes up to what the widget shows, not to the best match's own.
        StoredForecast.fill(fresh, f, StoredForecast.seen(null, f, now, null, fresh.getJSONObject("now")), now);
        assertEquals(7.3, fresh.getJSONObject("now").getDouble("hiC"), 1e-9);

        JSONObject other = reading(9, time);
        StoredForecast.blend(other, new JSONObject(raw), now); // not mixed
        assertEquals(9, other.getDouble("tempC"), 0);
        other = reading(9, "2026-12-24T11:30:00Z"); // before the stored hours
        StoredForecast.blend(other, f, now);
        assertEquals(9, other.getDouble("tempC"), 0);
    }

    @Test
    public void readingsOfAnotherPlaceOrDayDontCount() throws Exception {
        JSONObject f = new JSONObject(raw);
        String elsewhere = "{\"lat\":30,\"lon\":-93.7,\"date\":\"2026-12-24\",\"hiC\":25,\"loC\":20}";
        JSONObject kept = StoredForecast.seen(elsewhere, f, NOW,
                reading(12, "2026-12-24T05:30:00Z"), reading(-3.1, "2026-12-24T12:15:00Z"));
        assertEquals(-3.1, kept.getDouble("hiC"), 0);
        // The last snapshot's reading, which the app wrote.
        kept = StoredForecast.seen(null, f, NOW, reading(2, "2026-12-24T11:00:00Z"), reading(-3.1, "2026-12-24T12:15:00Z"));
        assertEquals(2, kept.getDouble("hiC"), 0);
        assertEquals(-3.1, kept.getDouble("loC"), 0);
    }

    @Test
    public void afterThePlacesMidnightTheNextDayIsToday() throws Exception {
        JSONObject fresh = ownNow();
        StoredForecast.fill(fresh, new JSONObject(raw), null, IsoTime.parse("2026-12-25T06:10:00Z"));
        assertEquals("2026-12-25", fresh.getJSONArray("days").getJSONObject(0).getString("date"));
        assertEquals(7.0, fresh.getJSONObject("now").getDouble("hiC"), 0);
    }

    @Test
    public void theBriefingKnowsAnUnknownChanceOfRainFromNone() throws Exception {
        JSONObject f = new JSONObject(raw);
        for (int i = 0; i < f.getJSONArray("days").length(); i++) f.getJSONArray("days").getJSONObject(i).put("pop", JSONObject.NULL);
        for (int i = 0; i < f.getJSONArray("hours").length(); i++) f.getJSONArray("hours").getJSONObject(i).put("pop", JSONObject.NULL).put("rest", JSONObject.NULL);
        assertEquals(-1, StoredForecast.briefing(f, NOW).pop);
    }

    @Test
    public void theBriefingSaysTheAppsFigures() throws Exception {
        StoredForecast.Today t = StoredForecast.briefing(new JSONObject(raw), NOW);
        assertEquals(14, t.rainHour); // not 3 AM, which is over, nor tomorrow
        assertEquals(61, t.code);
        assertEquals(5.5, t.hiC, 0);
        assertEquals(-6.2, t.loC, 0);
        assertEquals(89, t.pop);
        assertEquals(63, t.gustKmh, 1e-9);
        assertEquals(1.4, t.uv, 0);
    }

    /** Heavy rain this morning, which the store of 6:15 AM still has ahead: at 10 AM it's over. */
    @Test
    public void theBriefingLeavesOutRainThatIsOver() throws Exception {
        JSONObject f = new JSONObject(raw);
        f.getJSONArray("days").getJSONObject(0).put("pop", 95).put("code", 65);
        for (int i = 0; i < f.getJSONArray("hours").length(); i++) {
            f.getJSONArray("hours").getJSONObject(i).put("rest", i < 3 ? 95 : 6).put("pop", i < 3 ? 90 : 1).put("code", i < 3 ? 65 : 2);
        }
        StoredForecast.Today early = StoredForecast.briefing(f, NOW);
        assertEquals(95, early.pop);
        assertEquals(65, early.code);
        StoredForecast.Today late = StoredForecast.briefing(f, NOW + 4 * HOUR);
        assertEquals(6, late.pop);
        assertEquals(2, late.code);
        // A store from before the hours had it: the day's.
        for (int i = 0; i < f.getJSONArray("hours").length(); i++) f.getJSONArray("hours").getJSONObject(i).remove("rest");
        late = StoredForecast.briefing(f, NOW + 4 * HOUR);
        assertEquals(95, late.pop);
        assertEquals(65, late.code);
    }

    /** "None", "little" or a figure where the page says so, and snow for snow (briefingText in lib/alerting/extras.ts). */
    @Test
    public void theBriefingSpeaksOfRainAsThePageDoes() throws Exception {
        JSONObject cfg = new JSONObject().put("units", new JSONObject().put("temp", "F").put("wind", "mph"));
        String[][] cases = {
            {"{\"pop\":4}", "No rain expected."},
            {"{\"pop\":4,\"wet\":true}", "Little chance of rain."},
            {"{\"pop\":12}", "Little chance of rain."},
            {"{\"pop\":30,\"what\":\"snow\"}", "30% chance of snow."},
        };
        for (String[] c : cases) {
            JSONObject f = new JSONObject(raw).put("nws", true);
            JSONObject day = f.getJSONArray("days").getJSONObject(0);
            JSONObject put = new JSONObject(c[0]);
            for (String key : new String[] {"pop", "wet", "what"}) if (put.has(key)) day.put(key, put.get(key));
            for (int i = 0; i < f.getJSONArray("hours").length(); i++) f.getJSONArray("hours").getJSONObject(i).remove("rest");
            String text = BriefingText.of(cfg, StoredForecast.briefing(f, NOW), false, false);
            assertTrue(text, text.contains(c[1]));
        }
        // Elsewhere a figure from 10 % on.
        JSONObject f = new JSONObject(raw).put("some", 10);
        assertEquals(10, StoredForecast.briefing(f, NOW).some);
        assertEquals("snow", StoredForecast.falls(3, -1));
        assertEquals("rain or snow", StoredForecast.falls(3, 1));
        assertEquals("freezing rain", StoredForecast.falls(66, 1));
        assertEquals("rain", StoredForecast.falls(95, 20));
        assertEquals("snow", StoredForecast.falls(73, 4));
    }

    /** Rain, and snow after it: the words of the page (dayWords in lib/weather/day-rain.ts), and later in the day what's left. */
    @Test
    public void aDayOfRainWithAnHourOfSnowIsRainThenSnow() throws Exception {
        JSONObject f = new JSONObject(raw);
        JSONObject day = f.getJSONArray("days").getJSONObject(0);
        day.put("code", 63).put("what", "rain or snow").put("runs", runs("rain", NOW, "snow", IsoTime.parse("2026-12-24T15:00:00Z")));
        JSONObject cfg = new JSONObject().put("units", new JSONObject().put("temp", "F")).put("lang", "en");
        assertStarts("Rain, then snow from 9 AM. High 42°", BriefingText.of(cfg, StoredForecast.briefing(f, NOW), false, false));
        assertStarts("Rain, then snow from 09:00. High", BriefingText.of(cfg, StoredForecast.briefing(f, NOW), true, false));
        assertStarts("Lluvia, luego nieve desde las 9 a. m. Máxima", BriefingText.of(new JSONObject(cfg.toString()).put("lang", "es"), StoredForecast.briefing(f, NOW), false, false));
        day.put("runs", runs("rain", NOW, "ice", IsoTime.parse("2026-12-24T19:00:00Z"), "rain", IsoTime.parse("2026-12-24T20:00:00Z")));
        assertStarts("Freezing rain from 1 PM. Rain. High", BriefingText.of(cfg, StoredForecast.briefing(f, NOW), false, false));
        // Three hours on the rain is over.
        f.getJSONArray("hours").getJSONObject(3).put("left", new JSONObject().put("code", 73).put("what", "snow"));
        StoredForecast.Today late = StoredForecast.briefing(f, NOW + 3 * HOUR);
        assertEquals(73, late.code);
        assertEquals("snow", late.what);
        assertEquals(0, late.runs.length);
        JSONObject fresh = ownNow();
        StoredForecast.fill(fresh, f, null, NOW + 3 * HOUR);
        assertEquals(73, fresh.getJSONArray("days").getJSONObject(0).getInt("code"));
        fresh = ownNow();
        StoredForecast.fill(fresh, f, null, NOW);
        assertEquals(63, fresh.getJSONArray("days").getJSONObject(0).getInt("code"));
    }

    private static JSONArray runs(Object... of) throws Exception {
        JSONArray out = new JSONArray();
        for (int i = 0; i < of.length; i += 2) out.put(new JSONObject().put("kind", of[i]).put("at", of[i + 1]));
        return out;
    }

    private static void assertStarts(String start, String text) {
        assertTrue(text, text.startsWith(start));
    }

    /** As in lib/day-code.ts, for a forecast of our own. */
    @Test
    public void aDaysCodeIsWhatFallsLongest() {
        assertEquals(63, code(73, new int[] {63, 63, 63, 63, 73, 73, 3}, 100, 100, 100, 100, 59, 24, 2));
        assertEquals(73, code(73, new int[] {63, 73, 73}, 60, 60, 60));
        // Freezing rain before thunder, and both before the rest.
        assertEquals(66, code(73, new int[] {63, 66, 73, 73}, 90, 30, 90, 90));
        assertEquals(66, code(95, new int[] {63, 95, 66}, 90, 30, 90));
        assertEquals(95, code(73, new int[] {63, 95, 73}, 90, 30, 90));
        // Three hours of heavy snow name the day whatever else falls.
        assertEquals(75, code(75, new int[] {51, 51, 51, 51, 51, 51, 51, 75, 75, 75}, 90, 90, 90, 90, 90, 90, 90, 90, 90, 90));
        // An hour that isn't known doesn't hide the ice in the others, and an unlikely one of ice doesn't name a day of rain.
        assertEquals(66, code(63, new int[] {63, 66, 63, -1}, 90, 90, 90, 0));
        assertEquals(63, code(63, new int[] {56, 63, 63}, 3, 90, 90));
        assertEquals(65, code(68, new int[] {65, 65, 68}, 90, 90, 30));
        // All of it over: the sky's. An hour that isn't known: the day's own.
        assertEquals(3, code(73, new int[] {3, 2, 1}, 5, 5, 5));
        assertEquals(61, code(61, new int[] {3, 2, -1}, 5, 5, 5));
        assertEquals(61, code(61, new int[] {}));
    }

    private static int code(int own, int[] codes, double... chances) {
        List<StoredForecast.Hour> left = new ArrayList<>();
        for (int i = 0; i < codes.length; i++) left.add(new StoredForecast.Hour(i * HOUR, codes[i], chances[i], Double.NaN, Double.NaN));
        return StoredForecast.dayCode(own, left);
    }

    @Test
    public void noLikeliestHourInTheWeatherServicesBlocks() throws Exception {
        StoredForecast.Today t = StoredForecast.briefing(new JSONObject(raw).put("nws", true), NOW);
        assertEquals(-1, t.rainHour);
        assertEquals(89, t.pop);
    }

    @Test
    public void aSkyHasTheWordOfItsAmountOfCloudAsOnThePage() {
        int[] eighths = {0, 0, 1, 1, 2, 2, 4, 4, 3};
        for (int i = 0; i < eighths.length; i++) assertEquals(i + " eighths", eighths[i], StoredForecast.sky(2, i * 12.5));
        assertEquals("rain keeps its name", 61, StoredForecast.sky(61, 70));
        assertEquals("fog too", 45, StoredForecast.sky(45, 0));
        assertEquals("without an amount", 2, StoredForecast.sky(2, Double.NaN));
        assertEquals("without a code", -1, StoredForecast.sky(-1, 70));
        List<StoredForecast.Hour> dry = new ArrayList<>();
        for (int code : new int[] {3, 4, 1}) dry.add(new StoredForecast.Hour(dry.size() * 3_600_000L, code, 0, 0, 0));
        assertEquals("a dry day keeps its own word", 1, StoredForecast.dayCode(1, dry));
        assertEquals("rain that is over: overcast before mostly cloudy", 3, StoredForecast.dayCode(61, dry));
    }

    @Test
    public void asksForTheBestMatchWhereAModelLeftTheList() {
        assertNull(StoredForecast.modelToday("ncep_aigfs025"));
        assertNull(StoredForecast.modelToday("jma_seamless"));
        assertNull(StoredForecast.modelToday(""));
        assertNull(StoredForecast.modelToday(null));
        assertNull(StoredForecast.modelToday("gfs&x=1"));
        assertEquals("ecmwf_ifs", StoredForecast.modelToday("ecmwf_ifs025"));
        assertEquals("icon_seamless", StoredForecast.modelToday("icon_seamless"));
    }

    @Test
    public void theAirportsWordStandsWhileItIsGood() throws Exception {
        long now = IsoTime.parse("2026-12-29T00:50:00Z");
        JSONArray cases = WarningRulesTest.checks("widget-now.json").getJSONArray("cases");
        for (int i = 0; i < cases.length(); i++) {
            JSONObject c = cases.getJSONObject(i);
            JSONObject got = StoredForecast.keepAirport(c.optJSONObject("was"), c.optJSONObject("next"), now);
            JSONObject want = c.getJSONObject("out");
            for (String key : new String[] {"tempC", "hiC", "loC"}) assertEquals(c.getString("name") + ", " + key, want.optDouble(key, -99), got.optDouble(key, -99), 0.001);
            for (String key : new String[] {"code", "text", "isDay", "time", "until"}) assertEquals(c.getString("name") + ", " + key, String.valueOf(want.opt(key)), String.valueOf(got.opt(key)));
        }
        assertTrue(cases.length() >= 8);
    }
}
