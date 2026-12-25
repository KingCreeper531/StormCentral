package io.github.kingcreeper531.stormcentral;
import org.json.JSONObject;
import java.io.*;
import java.lang.reflect.Method;
import java.nio.charset.StandardCharsets;
public class Run {
    public static void main(String[] a) throws Exception {
        Method called = NightRules.class.getDeclaredMethod("called", JSONObject.class); called.setAccessible(true);
        try (BufferedReader in = new BufferedReader(new InputStreamReader(new FileInputStream(a[0]), StandardCharsets.UTF_8)); PrintWriter out = new PrintWriter(a[1])) {
            out.println("id,night_kind,night_called,back_to,back_ff");
            for (String l; (l = in.readLine()) != null; ) {
                JSONObject p = new JSONObject(l).getJSONObject("properties");
                out.println(p.getString("id").substring(4) + "," + NightRules.kind(p) + "," + called.invoke(null, p) + "," + (WarningRules.tornadoEmergency(p) ? 1 : 0) + "," + (WarningRules.floodEmergency(p) ? 1 : 0));
            }
        }
    }
}
