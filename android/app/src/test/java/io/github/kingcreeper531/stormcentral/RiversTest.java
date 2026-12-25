package io.github.kingcreeper531.stormcentral;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertTrue;

import org.json.JSONArray;
import org.json.JSONObject;
import org.junit.Test;

import java.io.File;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.util.Arrays;
import java.util.List;

public class RiversTest {

    private static JSONArray checks() throws Exception {
        File dir = new File("").getAbsoluteFile();
        while (dir != null && !new File(dir, "src/lib/river-checks.json").exists()) dir = dir.getParentFile();
        return new JSONObject(new String(Files.readAllBytes(new File(dir, "src/lib/river-checks.json").toPath()), StandardCharsets.UTF_8)).getJSONArray("checks");
    }

    @Test
    public void readsTheSameRiversAsThePage() throws Exception {
        JSONArray checks = checks();
        assertTrue(checks.length() >= 15);
        for (int i = 0; i < checks.length(); i++) {
            JSONObject c = checks.getJSONObject(i);
            long now = IsoTime.parse(c.getString("now"));
            assertEquals(c.getString("about") + c.getString("description"), c.getString("en"), Rivers.lead(c, now, false));
            assertEquals(c.getString("about"), c.getString("es"), Rivers.lead(c, now, true));
        }
    }

    private static JSONObject flood(int number, String where, String level) throws Exception {
        return new JSONObject().put("id", "m" + number).put("event", "Flood Warning").put("sent", "2026-12-25T05:10:00-05:00").put("expires", "2026-12-25T17:30:00-05:00")
                .put("description", "* WHAT..." + level + " flooding is forecast.\n\n* WHERE..." + where + ".")
                .put("parameters", new JSONObject().put("VTEC", new JSONArray().put("/O.NEW.KPHI.FL.W.00" + number + ".000000T0000Z-000000T0000Z/")));
    }

    @Test
    public void saysWhichRiverInTheNotification() throws Exception {
        long now = IsoTime.parse("2026-12-25T06:00:00-05:00");
        JSONObject brook = flood(12, "Passaic River at Pine Brook", "Major");
        assertEquals("Major flooding forecast: Passaic River at Pine Brook. Many buildings and roads can be under water. Until further notice. Never drive or walk through water on a road.", WarningText.body(brook, Arrays.asList(brook), now, PlaceClock.written(WarningRules.endText(brook)), false, false));
    }
}
