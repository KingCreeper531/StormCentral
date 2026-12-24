package io.github.kingcreeper531.stormcentral;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertNotNull;
import static org.junit.Assert.assertNull;

import org.json.JSONObject;
import org.junit.Before;
import org.junit.Test;

import java.io.File;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;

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
        StoredForecast.fill(fresh, new JSONObject(raw), NOW + 2 * HOUR);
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

    @Test
    public void whatItIsNowIsWithinTodaysHighAndLow() throws Exception {
        for (double[] c : new double[][] {{8.2, 8.2, -6.2}, {-9.4, 5.5, -9.4}}) {
            JSONObject fresh = new JSONObject().put("now", new JSONObject().put("tempC", c[0]));
            StoredForecast.fill(fresh, new JSONObject(raw), NOW);
            JSONObject now = fresh.getJSONObject("now");
            JSONObject day = fresh.getJSONArray("days").getJSONObject(0);
            for (JSONObject shown : new JSONObject[] {now, day}) {
                assertEquals(c[1], shown.getDouble("hiC"), 0);
                assertEquals(c[2], shown.getDouble("loC"), 0);
            }
            assertEquals(7.0, fresh.getJSONArray("days").getJSONObject(1).getDouble("hiC"), 0);
        }
    }

    @Test
    public void afterThePlacesMidnightTheNextDayIsToday() throws Exception {
        JSONObject fresh = ownNow();
        StoredForecast.fill(fresh, new JSONObject(raw), IsoTime.parse("2026-12-25T06:10:00Z"));
        assertEquals("2026-12-25", fresh.getJSONArray("days").getJSONObject(0).getString("date"));
        assertEquals(7.0, fresh.getJSONObject("now").getDouble("hiC"), 0);
    }

    @Test
    public void theBriefingSaysTheAppsFigures() throws Exception {
        StoredForecast.Today t = StoredForecast.briefing(new JSONObject(raw), NOW);
        assertEquals(15, t.rainHour); // not 3 AM, which is over, nor tomorrow
        assertEquals(61, t.code);
        assertEquals(5.5, t.hiC, 0);
        assertEquals(-6.2, t.loC, 0);
        assertEquals(65, t.pop);
        assertEquals(63, t.gustKmh, 1e-9);
        assertEquals(1.4, t.uv, 0);
    }
}
