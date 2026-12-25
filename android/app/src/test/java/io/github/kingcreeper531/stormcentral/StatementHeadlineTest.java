package io.github.kingcreeper531.stormcentral;

import static org.junit.Assert.assertEquals;

import org.json.JSONArray;
import org.json.JSONObject;
import org.junit.Test;

/** The page and our server answer to the same list: src/lib/alerting/statement-headline.test.ts. */
public class StatementHeadlineTest {
    @Test
    public void saysWhatAStatementIsAbout() throws Exception {
        JSONArray checks = WarningRulesTest.checks("statement-headline-checks.json").getJSONArray("checks");
        for (int i = 0; i < checks.length(); i++) {
            JSONObject c = checks.getJSONObject(i);
            assertEquals(c.getString("says"), StatementHeadline.of(c.getString("nws"), c.getString("text"), c.getString("areas")));
        }
    }

    @Test
    public void isItsHeadlineOnAndroid() throws Exception {
        String issued = "Special Weather Statement issued December 25 at 4:06AM EST by NWS Greenville-Spartanburg SC";
        assertEquals("Patchy black ice this morning", headline("Special Weather Statement", issued, "PATCHY BLACK ICE THIS MORNING"));
        assertEquals(issued, headline("Special Weather Statement", issued, null));
        assertEquals(issued, headline("Wind Advisory", issued, "WIND ADVISORY IN EFFECT"));
    }

    private static String headline(String event, String headline, String nws) throws Exception {
        JSONObject parameters = new JSONObject();
        if (nws != null) parameters.put("NWSheadline", new JSONArray().put(nws));
        JSONObject props = new JSONObject().put("id", "s1").put("event", event).put("headline", headline).put("sent", "2026-12-25T04:06:00-05:00")
                .put("expires", "2026-12-25T09:00:00-05:00").put("messageType", "Alert").put("description", "Roads remain wet.").put("areaDesc", "Rabun").put("parameters", parameters);
        return AlertReader.read(new JSONObject().put("type", "Feature").put("properties", props)).getString("headline");
    }
}
