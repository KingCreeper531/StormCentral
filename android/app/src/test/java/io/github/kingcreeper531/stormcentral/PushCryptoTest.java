package io.github.kingcreeper531.stormcentral;

import static org.junit.Assert.assertArrayEquals;
import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertNotEquals;
import static org.junit.Assert.fail;

import org.json.JSONArray;
import org.json.JSONObject;
import org.junit.Test;

import java.security.GeneralSecurityException;
import java.security.KeyPair;
import java.security.interfaces.ECPrivateKey;
import java.security.interfaces.ECPublicKey;
import java.util.Arrays;
import java.util.Random;

/** Opening what our server encrypted for a phone, and nothing else. */
public class PushCryptoTest {

    /** RFC 8291, appendix A. */
    private static final String EXAMPLE = "DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN";

    private static void refuses(ForPhones phone, String what, byte[] sealed) {
        try {
            phone.open(sealed);
        } catch (GeneralSecurityException e) {
            return;
        }
        fail("opened " + what);
    }

    @Test
    public void opensTheExampleOfTheStandard() throws Exception {
        assertEquals("When I grow up, I want to be a watermelon", new ForPhones().open(ForPhones.bytes(EXAMPLE)));
    }

    @Test
    public void opensWhatOurServerEncrypts() throws Exception {
        ForPhones phone = new ForPhones();
        JSONArray all = phone.list.getJSONArray("warnings");
        for (int i = 0; i < all.length(); i++) assertEquals(all.getJSONObject(i).getString("text"), phone.open(ForPhones.bytes(all.getJSONObject(i).getString("sealed"))));
    }

    @Test
    public void refusesWhatWasChanged() throws Exception {
        ForPhones phone = new ForPhones();
        byte[] sealed = ForPhones.bytes(EXAMPLE);
        // Each byte but those that only say how long a record may be.
        for (int i = 0; i < sealed.length; i++) {
            if (i >= 16 && i < 20) continue;
            byte[] changed = sealed.clone();
            changed[i] ^= 1;
            refuses(phone, "one with byte " + i + " changed", changed);
        }
        for (int length = 0; length < sealed.length; length++) refuses(phone, "the first " + length + " bytes", Arrays.copyOf(sealed, length));
        refuses(phone, "one with more behind it", Arrays.copyOf(sealed, sealed.length + 1));
        refuses(phone, "one longer than there are", new byte[5000]);
        byte[] tooShort = sealed.clone();
        tooShort[18] = 0;
        refuses(phone, "one of several records", tooShort);
        Random random = new Random(1);
        for (int i = 0; i < 300; i++) {
            byte[] noise = new byte[random.nextInt(4097)];
            random.nextBytes(noise);
            if (noise.length > 21) noise[20] = 65;
            refuses(phone, "noise", noise);
        }
    }

    @Test
    public void refusesASenderKeyThatIsNoPointOfTheCurve() throws Exception {
        ForPhones phone = new ForPhones();
        byte[] sealed = ForPhones.bytes(EXAMPLE);
        for (int fill : new int[] {0, 0xff}) {
            byte[] bad = sealed.clone();
            Arrays.fill(bad, 22, 86, (byte) fill);
            refuses(phone, "one with a key of " + fill, bad);
        }
    }

    @Test
    public void refusesWhatIsForAnotherPhone() throws Exception {
        ForPhones phone = new ForPhones();
        byte[] sealed = ForPhones.bytes(EXAMPLE);
        KeyPair other = PushCrypto.newKeys();
        try {
            PushCrypto.open(sealed, (ECPrivateKey) other.getPrivate(), PushCrypto.publicBytes((ECPublicKey) other.getPublic()), phone.secret);
            fail("opened with another key");
        } catch (GeneralSecurityException e) {
            // As it should be.
        }
        // The key alone, which Google may see, is not enough.
        try {
            PushCrypto.open(sealed, phone.privateKey, phone.publicKey, new byte[PushCrypto.SECRET]);
            fail("opened without the secret");
        } catch (GeneralSecurityException e) {
            // As it should be.
        }
    }

    @Test
    public void makesKeysOfItsOwn() throws Exception {
        byte[] before = null;
        // Many, for the ones whose numbers begin with a zero.
        for (int i = 0; i < 300; i++) {
            KeyPair keys = PushCrypto.newKeys();
            ECPublicKey key = (ECPublicKey) keys.getPublic();
            byte[] sent = PushCrypto.publicBytes(key);
            assertEquals(65, sent.length);
            assertEquals(4, sent[0]);
            assertEquals(key.getW().getAffineX(), new java.math.BigInteger(1, Arrays.copyOfRange(sent, 1, 33)));
            assertEquals(key.getW().getAffineY(), new java.math.BigInteger(1, Arrays.copyOfRange(sent, 33, 65)));
            assertNotEquals(Arrays.toString(before), Arrays.toString(sent));
            before = sent;
        }
        ECPrivateKey key = (ECPrivateKey) PushCrypto.newKeys().getPrivate();
        assertArrayEquals(key.getEncoded(), PushCrypto.privateKey(key.getEncoded()).getEncoded());
        assertEquals(key.getS(), PushCrypto.privateKey(key.getEncoded()).getS());
    }

    @Test
    public void keepsTheTestMessageApart() throws Exception {
        ForPhones phone = new ForPhones();
        JSONObject test = phone.list.getJSONObject("test");
        PushMessage m = PushMessage.read(phone.open(ForPhones.bytes(test.getString("sealed"))));
        assertEquals(PushMessage.Kind.TEST, m.kind);
        assertEquals(test.getLong("at"), m.at);
        assertEquals("nothing in it that could be told as a warning", null, m.warning);
    }
}
