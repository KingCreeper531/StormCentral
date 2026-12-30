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

    @Test
    public void anHourGoesByItsColderEnd() {
        assertEquals(2.5, StoredForecast.colder(2.5, 6), 0);
        assertEquals(6, StoredForecast.colder(Double.NaN, 6), 0);
        assertEquals(63, StoredForecast.hour(0, 73, 90, 2, 1.4, 10.3, 3).code);
        assertEquals(0, StoredForecast.hour(0, 73, 90, 2, 1.4, 10.3, 3).cm, 0);
        assertEquals(1.4, StoredForecast.hour(0, 73, 90, 2, 1.4, 1, 3).cm, 0);
    }
}
