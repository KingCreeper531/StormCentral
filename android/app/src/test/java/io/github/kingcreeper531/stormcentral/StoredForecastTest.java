package io.github.kingcreeper531.stormcentral;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertNotNull;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertTrue;

import org.json.JSONObject;
import org.junit.Before;
import org.junit.Test;

import java.io.InputStream;
import java.util.Scanner;

/**
 * The widgets and the briefing say what the app said. The fixture is written by
 * src/lib/stored-forecast.test.ts: Des Moines, stored at 6:15 AM on Dec 24, 2026.
 */
public class StoredForecastTest {
    private static final double LAT = 41.5;
    private static final double LON = -93.7;
    private static final long HOUR = 3_600_000L;
    private static final long NOW = WeatherWidgetData.parseIso("2026-12-24T12:20:00Z");

    private String raw;

    @Before
    public void read() throws Exception {
        try (InputStream in = getClass().getResourceAsStream("/stored-forecast.json")) {
            raw = new Scanner(in, "UTF-8").useDelimiter("\\A").next();
        }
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
        assertEquals(WeatherWidgetData.STORED_HOURS, fresh.getJSONArray("hours").length());
    }

    @Test
    public void afterThePlacesMidnightTheNextDayIsToday() throws Exception {
        JSONObject fresh = ownNow();
        StoredForecast.fill(fresh, new JSONObject(raw), WeatherWidgetData.parseIso("2026-12-25T06:10:00Z"));
        assertEquals("2026-12-25", fresh.getJSONArray("days").getJSONObject(0).getString("date"));
        assertEquals(7.0, fresh.getJSONObject("now").getDouble("hiC"), 0);
    }

    @Test
    public void theBriefingSaysTheAppsFigures() throws Exception {
        StoredForecast.Today t = StoredForecast.briefing(new JSONObject(raw), NOW);
        assertEquals(15, t.rainHour); // not 3 AM, which is over, nor tomorrow
        String english = AlertsWorker.briefingText(
                new JSONObject("{\"lang\":\"en\",\"units\":{\"temp\":\"F\",\"wind\":\"mph\"}}"), t, false);
        assertTrue(english, english.endsWith("High 42°, low 21°. 65% chance of rain, most likely around 3 PM. Gusts to 39 mph."));
        String spanish = AlertsWorker.briefingText(
                new JSONObject("{\"lang\":\"es\",\"units\":{\"temp\":\"C\",\"wind\":\"kmh\"}}"), t, true);
        assertTrue(spanish, spanish.contains("Máxima de 6°, mínima de -6°. 65% de probabilidad de lluvia, sobre todo cerca de las 15:00."));
        assertFalse(spanish, spanish.contains("UV"));
    }
}
