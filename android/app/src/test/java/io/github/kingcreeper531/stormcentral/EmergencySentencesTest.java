package io.github.kingcreeper531.stormcentral;

import static org.junit.Assert.assertEquals;

import org.json.JSONArray;
import org.json.JSONObject;
import org.junit.Test;

import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.Locale;

/** The page answers to the same sentences: src/lib/alerting/emergency-sentences.test.ts. */
public class EmergencySentencesTest {
    @Test
    public void readsWhetherAnEmergencyIsRunning() throws Exception {
        JSONArray all = WarningRulesTest.checks("emergency-sentences.json").getJSONArray("sentences");
        // All of them at once: one that's wrong mustn't hide the next.
        List<String> wrong = new ArrayList<>();
        for (int i = 0; i < all.length(); i++) {
            JSONObject s = all.getJSONObject(i);
            boolean tornado = s.getString("event").equals("Tornado Warning"), running = s.getString("kind").equals("running");
            for (String words : new String[] {s.getString("says"), s.getString("says").toUpperCase(Locale.US)}) {
                JSONObject props = new JSONObject().put("event", s.getString("event")).put("description", words).put("parameters", new JSONObject());
                if (is(props, tornado) != running || is(props, !tornado)) wrong.add(s.getString("kind") + ": " + words);
                props.getJSONObject("parameters").put(tornado ? "tornadoDamageThreat" : "flashFloodDamageThreat", new JSONArray().put("CATASTROPHIC"));
                if (!is(props, tornado)) wrong.add("with the tag: " + words);
            }
        }
        assertEquals(Collections.emptyList(), wrong);
    }

    private static boolean is(JSONObject props, boolean tornado) {
        return tornado ? WarningRules.tornadoEmergency(props) : WarningRules.floodEmergency(props);
    }
}
