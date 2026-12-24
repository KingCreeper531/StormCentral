package io.github.kingcreeper531.stormcentral;

import android.content.Context;
import android.content.SharedPreferences;
import android.util.Base64;

import org.json.JSONException;
import org.json.JSONObject;

import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.security.KeyPair;
import java.security.SecureRandom;
import java.security.interfaces.ECPublicKey;

/**
 * What the phone remembers about being woken by our server. In a file of its own, not the one the background runner
 * reads too: the keys in it are for nobody else.
 *
 * <p>A copy of it on a second phone would share the first one's registration: that one would get nothing and still say
 * "Ready". So it stays out of backups (allowBackup in the manifest) and out of what a new phone takes over from the old
 * one (res/xml/data_extraction_rules.xml). In case it's copied all the same, a file that Android never copies says which
 * installation it belongs to: without that one next to it, the phone starts over with keys of its own.
 */
final class PushState {

    /** The hidden switch. */
    static final String ON = "on";
    /** This phone's keys, and the secret that goes with them. */
    static final String PRIVATE = "private";
    static final String PUBLIC = "public";
    static final String SECRET = "secret";
    /** Random too: what Google calls this app's one registration. */
    static final String CHANNEL = "channel";
    /** What shows our server that it's this phone again. */
    static final String TOKEN = "token";

    /** Our server's key, which the address at Google was made for. */
    static final String SERVER_KEY = "server-key";
    static final String ADDRESS = "address";
    static final String ADDRESS_AT = "address-at";
    static final String ASKED_AT = "asked-at";
    /** Whether our server may have a registration of this phone. Noted before the first is sent. */
    static final String KNOWN = "known";
    /** The registration our server last confirmed, and when. */
    static final String SENT = "sent";
    static final String SENT_AT = "sent-at";
    /** What went wrong last: "google", "server", or "off" while our server sends nothing. */
    static final String PROBLEM = "problem";
    /** How far our server's clock is ahead of the phone's (ms). */
    static final String CLOCK = "clock";
    static final String ZONES = "zones";
    static final String ZONES_TRIED = "zones-tried";

    /** The last test message asked for: when our server sent it, and how long it took once it has come. */
    static final String TEST_AT = "test-at";
    static final String TEST_TOOK = "test-took";
    /** The last message of any kind, how long it took, and how many couldn't be read. */
    static final String LAST_AT = "last-at";
    static final String LAST_TOOK = "last-took";
    static final String UNREADABLE = "unreadable";

    /** Random: which installation this belongs to. */
    private static final String INSTALLATION = "installation";

    private static final int B64 = Base64.URL_SAFE | Base64.NO_PADDING | Base64.NO_WRAP;

    /** Whether this process has compared the two. */
    private static boolean compared;

    private PushState() {}

    static synchronized SharedPreferences of(Context ctx) {
        SharedPreferences state = ctx.getSharedPreferences(ctx.getPackageName() + ".push", Context.MODE_PRIVATE);
        if (!compared && state.contains(PRIVATE) && !installation(ctx).equals(state.getString(INSTALLATION, null))) {
            // Without a word to our server: what it knows is the other phone's registration.
            forgetRegistration(state);
        }
        compared = true;
        return state;
    }

    private static File mark(Context ctx) {
        return new File(ctx.getNoBackupFilesDir(), "push-installation");
    }

    /** "" when there is none. */
    private static String installation(Context ctx) {
        try (FileInputStream in = new FileInputStream(mark(ctx))) {
            byte[] name = new byte[64];
            int n = in.read(name);
            return n > 0 ? new String(name, 0, n, StandardCharsets.UTF_8) : "";
        } catch (IOException e) {
            return "";
        }
    }

    static JSONObject json(SharedPreferences state, String key) {
        try {
            return new JSONObject(state.getString(key, "{}"));
        } catch (JSONException e) {
            return new JSONObject();
        }
    }

    static String text(byte[] bytes) {
        return Base64.encodeToString(bytes, B64);
    }

    static byte[] bytes(SharedPreferences state, String key) {
        return Base64.decode(state.getString(key, ""), B64);
    }

    private static String random(int length) {
        byte[] bytes = new byte[length];
        new SecureRandom().nextBytes(bytes);
        return text(bytes);
    }

    static void ensureKeys(Context ctx, SharedPreferences state) throws GeneralSecurityException, IOException {
        if (state.contains(PRIVATE)) return;
        String installation = random(16);
        // First: keys without it would be taken for a copy.
        try (FileOutputStream out = new FileOutputStream(mark(ctx))) {
            out.write(installation.getBytes(StandardCharsets.UTF_8));
        }
        KeyPair keys = PushCrypto.newKeys();
        state.edit()
                .putString(INSTALLATION, installation)
                .putString(PRIVATE, text(keys.getPrivate().getEncoded()))
                .putString(PUBLIC, text(PushCrypto.publicBytes((ECPublicKey) keys.getPublic())))
                .putString(SECRET, random(PushCrypto.SECRET))
                .putString(CHANNEL, random(16))
                .putString(TOKEN, random(32))
                .commit();
    }

    /** Everything about the registration. The next one has new keys and a new name, with nothing to tell it's the same phone. */
    static void forgetRegistration(SharedPreferences state) {
        SharedPreferences.Editor e = state.edit();
        for (String key : new String[] {INSTALLATION, PRIVATE, PUBLIC, SECRET, CHANNEL, TOKEN, SERVER_KEY, ADDRESS, ADDRESS_AT, ASKED_AT, KNOWN, SENT, SENT_AT, PROBLEM, ZONES, ZONES_TRIED, TEST_AT, TEST_TOOK}) e.remove(key);
        e.commit();
    }
}
