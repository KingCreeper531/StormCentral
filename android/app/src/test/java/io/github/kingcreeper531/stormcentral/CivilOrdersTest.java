package io.github.kingcreeper531.stormcentral;

import static org.junit.Assert.assertEquals;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;
import org.junit.Test;

import java.io.File;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.util.Locale;

/** What a civil emergency message orders is the same as on the page (src/lib/civil-orders.test.ts, with the same file). */
public class CivilOrdersTest {

    private static JSONObject message(String event, String headline, String text) throws JSONException {
        return new JSONObject().put("id", "c").put("event", event).put("severity", "Unknown").put("sent", "2026-05-20T20:50:00Z").put("expires", "2026-05-21T01:00:00Z").put("description", text)
                .put("parameters", new JSONObject().put("NWSheadline", new JSONArray().put(headline)));
    }

    @Test
    public void readsTheSameAsThePage() throws Exception {
        JSONArray cases = WarningRulesTest.checks("civil-orders-checks.json").getJSONArray("cases");
        for (int i = 0; i < cases.length(); i++) {
            JSONObject c = cases.getJSONObject(i);
            CivilOrders order = CivilOrders.in(message(c.getString("event"), c.getString("headline"), c.getString("text")));
            assertEquals(c.getString("from"), c.isNull("is") ? null : c.getString("is"), order == null ? null : order.is.name().toLowerCase(Locale.US));
            if (order != null) assertEquals(c.getString("from"), c.getString("says"), order.says);
        }
    }

    @Test
    public void standsWithTheOrders() throws Exception {
        long now = IsoTime.parse("2026-05-20T21:00:00Z");
        JSONObject ordered = message("Civil Emergency Message", "", "A MANDATORY EVACUATION HAS BEEN ORDERED FOR SOUTHTOWN."), lifted = message("Civil Emergency Message", "", "THE EVACUATION ORDER HAS BEEN LIFTED.");
        assertEquals(WidgetWarning.urgency(message("Evacuation Immediate", "", ""), now), WidgetWarning.urgency(ordered, now), 0);
        assertEquals(35, WidgetWarning.urgency(lifted, now), 0);
        assertEquals("Evacuation Ordered", WarningText.event(ordered));
        assertEquals("Orden de evacuación", Lang.event(true, WarningText.event(ordered)));
        assertEquals("Civil Emergency Message", WarningText.event(lifted));
        assertEquals(2, WarningRules.dangerLevel(ordered), 0);
        assertEquals(0, WarningRules.dangerLevel(lifted), 0);
        assertEquals(false, Said.isMilder(ordered, new JSONObject(), "home"));
        assertEquals(false, Said.isMilder(lifted, new JSONObject(), "home"));
    }

    /** As many right as on the page, of the sentences made up to mislead it (research/civil-orders/made-up.txt). */
    @Test
    public void isAsHardToMisleadAsThePage() throws Exception {
        File dir = new File("").getAbsoluteFile();
        while (!new File(dir, "research/civil-orders/made-up.txt").exists()) dir = dir.getParentFile();
        int right = 0, falsely = 0;
        for (String line : Files.readAllLines(new File(dir, "research/civil-orders/made-up.txt").toPath(), StandardCharsets.UTF_8)) {
            if (!line.matches("[NFSLO]+\\|.*")) continue;
            String[] c = line.split("\\|", 2);
            CivilOrders order = CivilOrders.in(message("Civil Emergency Message", "", c[1]));
            String is = order == null ? "N" : order.is == CivilOrders.Is.LIFTED ? "F" : order.is.name().substring(0, 1);
            if (c[0].contains(is)) right++;
            else if (c[0].matches("[NF]+") && "OL".contains(is)) falsely++;
        }
        assertEquals(492, right);
        assertEquals(3, falsely);
    }
}
