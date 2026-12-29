package io.github.kingcreeper531.stormcentral;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

import org.json.JSONObject;
import org.junit.Test;

public class ShownTest {
    private static final String KEY = "KTSA.TO.W.0042@36.15,-95.99", RUN = "1000:7", RESTARTED = "1000:8", UPDATED = "2000:7";

    @Test
    public void onlyWhatAndroidTookDownComesBack() throws Exception {
        JSONObject shown = new JSONObject();
        Shown.note(shown, KEY, true, RUN);
        assertFalse("still there", Shown.takenByAndroid(shown, KEY, true, RESTARTED));
        assertTrue("the phone restarted", Shown.takenByAndroid(shown, KEY, false, RESTARTED));
        assertTrue("the app was updated", Shown.takenByAndroid(shown, KEY, false, UPDATED));
        assertFalse("swiped away", Shown.takenByAndroid(shown, KEY, false, RUN));
        Shown.note(shown, KEY, false, RUN);
        assertFalse("swiped away, and then the phone restarted", Shown.takenByAndroid(shown, KEY, false, RESTARTED));
        assertFalse("never shown", Shown.takenByAndroid(shown, "KTSA.SV.W.0100@36.15,-95.99", false, RESTARTED));
    }

    /** Nothing says what versions before 0.11.1 had on the phone: all they told with a notification of its own comes back, once. */
    @Test
    public void whatOlderVersionsToldComesBackOnce() throws Exception {
        JSONObject told = new JSONObject().put("KTSA.TO.W.0042@home", 1).put("KTSA.WS.W.0003@home", 1).put("KTSA.TO.W.0042@cabin", 1);
        JSONObject spots = new JSONObject().put("KTSA.TO.W.0042@home", "36.15,-95.99").put("KTSA.WS.W.0003@home", "36.15,-95.99");
        JSONObject shown = Shown.before(told, spots);
        assertEquals("the one heard at the other place had no notification of its own", 2, shown.length());
        assertTrue(Shown.takenByAndroid(shown, KEY, false, UPDATED));
        Shown.note(shown, KEY, true, UPDATED);
        assertFalse(Shown.takenByAndroid(shown, KEY, false, UPDATED));
        spots.remove("KTSA.WS.W.0003@home");
        Shown.forgetOthers(shown, spots);
        assertEquals("forgotten with the warning", 1, shown.length());
    }
}
