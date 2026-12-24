package io.github.kingcreeper531.stormcentral;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertTrue;

import org.json.JSONArray;
import org.json.JSONObject;
import org.junit.Test;

import java.io.File;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;

/** What the page is told of a check: src/lib/native/last-checks.json, which the page's test reads too. */
public class CheckResultTest {

    private static JSONArray cases() throws Exception {
        String name = "src/lib/native/last-checks.json";
        File dir = new File("").getAbsoluteFile();
        while (dir != null && !new File(dir, name).exists()) dir = dir.getParentFile();
        return new JSONArray(new String(Files.readAllBytes(new File(dir, name).toPath()), StandardCharsets.UTF_8));
    }

    private static CheckResult made(int watched, int known, int warnings, int sent) {
        return CheckResult.of(watched).counted(known, warnings, sent);
    }

    @Test
    public void saysWhatThePageKnows() throws Exception {
        CheckResult several = CheckResult.of(3);
        several.problem(CheckResult.NOT_COVERED, "London, England");
        several.problem(CheckResult.WARNINGS, "Norman, OK");
        several.problem(CheckResult.LIGHTNING);
        several.problem(CheckResult.RAIN);
        CheckResult nothing = CheckResult.of(1);
        nothing.problem(CheckResult.WARNINGS, "Tulsa");
        nothing.problem(CheckResult.SPOTTER);
        nothing.problem(CheckResult.BRIEFING);
        nothing.problem(CheckResult.STORMS);
        nothing.problem(CheckResult.ACTIVITY);
        CheckResult[] all = {
                CheckResult.not(CheckResult.UNSAVED), CheckResult.not(CheckResult.OFF), CheckResult.not(CheckResult.BLOCKED), CheckResult.failed(new IllegalStateException("x")),
                made(0, 0, 0, 0), made(1, 1, 0, 0), made(3, 3, 1, 1), several.counted(1, 2, 2), nothing.counted(0, 0, 0),
        };
        JSONArray cases = cases();
        assertEquals(cases.length(), all.length);
        for (int i = 0; i < all.length; i++) {
            JSONObject want = cases.getJSONObject(i).getJSONObject("check");
            assertTrue(want + " / " + all[i], want.similar(new JSONObject(all[i].toString())));
        }
    }

    @Test
    public void onlyAnErrorIsOne() {
        assertTrue(CheckResult.failed(new RuntimeException()).isError());
        assertTrue(!CheckResult.not(CheckResult.OFF).isError() && !made(1, 0, 0, 0).isError());
    }
}
