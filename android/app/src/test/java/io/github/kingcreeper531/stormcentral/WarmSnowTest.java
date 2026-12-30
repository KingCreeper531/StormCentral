package io.github.kingcreeper531.stormcentral;

import static org.junit.Assert.assertEquals;

import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Paths;
import org.json.JSONArray;
import org.json.JSONObject;
import org.junit.Test;

/** Where a forecast's snow is too warm to be any: the page's cases (lib/weather/warm-snow.test.ts). */
public class WarmSnowTest {

    @Test
    public void comesToWhatThePageHas() throws Exception {
        String fixture = "src/test/resources/warm-snow.json";
        if (!Files.exists(Paths.get(fixture))) fixture = "android/app/" + fixture;
        JSONArray cases = new JSONArray(new String(Files.readAllBytes(Paths.get(fixture)), StandardCharsets.UTF_8));
        JSONObject mix = new JSONObject().put("mixed", true);
        for (int i = 0; i < cases.length(); i++) {
            JSONObject c = cases.getJSONObject(i);
            String where = c.getString("where");
            double from = StoredForecast.rainFrom(where.equals("here") ? mix : null, where.equals("blend") ? "ncep_nbm_conus" : null);
            assertEquals(c.toString(), c.getInt("is"), StoredForecast.snowAt(c.getInt("code"), c.isNull("cold") ? Double.NaN : c.getDouble("cold"), from));
        }
        assertEquals(5, StoredForecast.rainFrom(mix, "ecmwf_ifs025"), 0);
    }

    /** A stored mix with hours from 10 to noon UTC. */
    private static JSONObject stored(int code, double... temps) throws Exception {
        JSONArray hours = new JSONArray();
        for (int i = 0; i < temps.length; i++) hours.put(new JSONObject().put("time", "2026-12-28T1" + i + ":00:00.000Z").put("code", code).put("tempC", temps[i]));
        return new JSONObject().put("mixed", true).put("hours", hours);
    }

    @Test
    public void aReadingGoesByItsHourAlsoWithoutHoursInTheAnswer() throws Exception {
        long at = IsoTime.parse("2026-12-28T10:15:00.000Z");
        double none = Double.NaN;
        // It cools through 3 °C in this hour.
        assertEquals(73, StoredForecast.nowAt(73, 3.2, none, stored(63, 3.4, 2.6, 1.8), at, 3));
        assertEquals(63, StoredForecast.nowAt(73, 3.2, none, stored(63, 3.4, 3.1, 1.8), at, 3));
        // The hour before noon is colder, but it's another.
        assertEquals(73, StoredForecast.nowAt(73, 3.2, none, stored(63, 3.4, 3.1, 1.8), at + 3_600_000L, 3));
        // The page has snow in this hour: the National Blend's.
        assertEquals(73, StoredForecast.nowAt(73, 4.5, none, stored(75, 4.4, 4.3), at, 3));
        // It makes no snow of rain, and nothing of hours it doesn't have.
        assertEquals(63, StoredForecast.nowAt(63, 1, none, stored(75, 1, 1), at, 3));
        assertEquals(63, StoredForecast.nowAt(73, 3.2, none, stored(73, 2, 2), at + 24 * 3_600_000L, 3));
        assertEquals(63, StoredForecast.nowAt(73, 5.2, none, null, at, 5));
        // Hours in the answer itself come first.
        assertEquals(63, StoredForecast.nowAt(73, 3.2, 3.1, stored(73, 2, 2), at, 3));
        assertEquals(-1, StoredForecast.nowAt(-1, 1, none, null, at, 5));
    }

    @Test
    public void anHourGoesByItsColderEnd() {
        assertEquals(2.5, StoredForecast.colder(2.5, 6), 0);
        assertEquals(6, StoredForecast.colder(Double.NaN, 6), 0);
        assertEquals(63, StoredForecast.hour(0, 73, 90, 2, 1.4, 10.3, 3).code);
        assertEquals(0, StoredForecast.hour(0, 73, 90, 2, 1.4, 10.3, 3).cm, 0);
        assertEquals(1.4, StoredForecast.hour(0, 73, 90, 2, 1.4, 1, 3).cm, 0);
    }
}
