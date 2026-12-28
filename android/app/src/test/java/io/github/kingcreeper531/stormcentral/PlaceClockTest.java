package io.github.kingcreeper531.stormcentral;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertTrue;

import org.json.JSONArray;
import org.json.JSONObject;
import org.junit.After;
import org.junit.Test;

import java.io.File;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.util.ArrayList;
import java.util.TimeZone;

/** By whose clock a notification says when a warning ends, on the same list the page's tests run (src/lib/alerting/place-clock.test.ts). */
public class PlaceClockTest {

    private final TimeZone phone = TimeZone.getDefault();

    @After
    public void ownPhoneAgain() {
        TimeZone.setDefault(phone);
    }

    private static JSONObject checks() throws Exception {
        String name = "src/lib/alerting/place-clock-checks.json";
        File dir = new File("").getAbsoluteFile();
        while (dir != null && !new File(dir, name).exists()) dir = dir.getParentFile();
        return new JSONObject(new String(Files.readAllBytes(new File(dir, name).toPath()), StandardCharsets.UTF_8));
    }

    @Test
    public void saysWhatThePageSays() throws Exception {
        JSONArray cases = checks().getJSONArray("cases");
        assertTrue(cases.length() > 20);
        for (int i = 0; i < cases.length(); i++) {
            JSONObject c = cases.getJSONObject(i);
            TimeZone.setDefault(TimeZone.getTimeZone(c.getString("phone")));
            long now = IsoTime.parse(c.getString("now"));
            JSONObject props = new JSONObject().put("event", "Tornado Warning").put("sent", c.getString("now")).put("expires", c.getString("ends")).put("ends", c.getString("ends")).put("headline", "As it came.");
            PlaceClock clock = PlaceClock.at(c.getDouble("lat"), c.getDouble("lon"));
            assertEquals(c.getString("what"), "Take cover now. Until " + c.getString("en") + ". As it came.", WarningText.body(props, new ArrayList<JSONObject>(), now, clock, false, false));
            String es = c.getString("es");
            assertEquals(c.getString("what"), "Refúgiate ahora. Hasta " + es + (es.endsWith(".") ? "" : "."), WarningText.body(props, new ArrayList<JSONObject>(), now, clock, true, false));
        }
    }

    /** Every box, by points just inside its corners and its middle: the first one that has a point tells its zone. */
    @Test
    public void hasTheSamePlaces() throws Exception {
        JSONArray boxes = checks().getJSONArray("boxes");
        for (int i = 0; i < boxes.length(); i++) {
            double[] b = new double[4];
            for (int k = 0; k < 4; k++) b[k] = boxes.getJSONArray(i).getDouble(k);
            for (double x : new double[] {-1e-6, 1e-6, 0.5, 1 - 1e-6, 1 + 1e-6}) {
                for (double y : new double[] {-1e-6, 1e-6, 0.5, 1 - 1e-6, 1 + 1e-6}) {
                    double lon = b[0] + x * (b[1] - b[0]);
                    double lat = b[2] + y * (b[3] - b[2]);
                    assertEquals(lat + ", " + lon, zoneIn(boxes, lat, lon), PlaceClock.zoneAt(lat, lon));
                }
            }
        }
    }

    private static String zoneIn(JSONArray boxes, double lat, double lon) throws Exception {
        for (int i = 0; i < boxes.length(); i++) {
            JSONArray b = boxes.getJSONArray(i);
            if (lon > b.getDouble(0) && lon < b.getDouble(1) && lat > b.getDouble(2) && lat < b.getDouble(3)) return b.getString(4);
        }
        return null;
    }
}
