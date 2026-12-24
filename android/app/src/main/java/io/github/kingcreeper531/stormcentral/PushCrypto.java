package io.github.kingcreeper531.stormcentral;

import java.math.BigInteger;
import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.security.KeyFactory;
import java.security.KeyPair;
import java.security.KeyPairGenerator;
import java.security.interfaces.ECPrivateKey;
import java.security.interfaces.ECPublicKey;
import java.security.spec.ECFieldFp;
import java.security.spec.ECGenParameterSpec;
import java.security.spec.ECParameterSpec;
import java.security.spec.ECPoint;
import java.security.spec.ECPublicKeySpec;
import java.security.spec.PKCS8EncodedKeySpec;
import java.util.Arrays;

import javax.crypto.Cipher;
import javax.crypto.KeyAgreement;
import javax.crypto.Mac;
import javax.crypto.spec.GCMParameterSpec;
import javax.crypto.spec.SecretKeySpec;

/**
 * Web push (RFC 8291): this phone's keys, and reading a message that was written for them. Whoever wrote it knew the
 * phone's secret, which only our server is told: Google, who carries it, can neither read nor change it.
 *
 * <p>Only with what Android 7 has built in, and nothing of Android in here, so it's tested without a phone.
 */
final class PushCrypto {

    /** Bytes of the secret that goes with the public key. */
    static final int SECRET = 16;

    private static final int SALT = 16;
    /** A public key as it is sent: 4, x, y. */
    private static final int POINT = 65;
    /** Salt, record size, length of the key, key. */
    private static final int HEAD = SALT + 4 + 1 + POINT;
    private static final int TAG = 16;
    /** The most a push service takes. */
    private static final int MAX = 4096;

    private PushCrypto() {}

    static KeyPair newKeys() throws GeneralSecurityException {
        KeyPairGenerator g = KeyPairGenerator.getInstance("EC");
        g.initialize(new ECGenParameterSpec("secp256r1"));
        return g.generateKeyPair();
    }

    /** From {@code getEncoded()}, which carries the curve too. */
    static ECPrivateKey privateKey(byte[] encoded) throws GeneralSecurityException {
        return (ECPrivateKey) KeyFactory.getInstance("EC").generatePrivate(new PKCS8EncodedKeySpec(encoded));
    }

    static byte[] publicBytes(ECPublicKey key) {
        byte[] out = new byte[POINT];
        out[0] = 4;
        put(key.getW().getAffineX(), out, 1);
        put(key.getW().getAffineY(), out, 33);
        return out;
    }

    /** 32 bytes, whatever the number's own length and sign byte. */
    private static void put(BigInteger n, byte[] out, int at) {
        byte[] b = n.toByteArray();
        int from = Math.max(0, b.length - 32);
        System.arraycopy(b, from, out, at + 32 - (b.length - from), b.length - from);
    }

    /** A sender's public key. One that isn't a point of the curve could give away parts of ours. */
    private static ECPublicKey point(byte[] raw, ECParameterSpec spec) throws GeneralSecurityException {
        BigInteger x = new BigInteger(1, Arrays.copyOfRange(raw, 1, 33));
        BigInteger y = new BigInteger(1, Arrays.copyOfRange(raw, 33, POINT));
        BigInteger p = ((ECFieldFp) spec.getCurve().getField()).getP();
        BigInteger right = x.multiply(x).add(spec.getCurve().getA()).multiply(x).add(spec.getCurve().getB()).mod(p);
        if (raw[0] != 4 || x.compareTo(p) >= 0 || y.compareTo(p) >= 0 || !y.multiply(y).mod(p).equals(right)) {
            throw new GeneralSecurityException("not a point of the curve");
        }
        return (ECPublicKey) KeyFactory.getInstance("EC").generatePublic(new ECPublicKeySpec(new ECPoint(x, y), spec));
    }

    /** What a message says. Throws when it wasn't written for these keys, or isn't as it was written. */
    static byte[] open(byte[] body, ECPrivateKey mine, byte[] minePublic, byte[] secret) throws GeneralSecurityException {
        if (body.length < HEAD + 1 + TAG || body.length > MAX || (body[SALT + 4] & 0xff) != POINT) throw new GeneralSecurityException("not a push message");
        // All of it in one record, as our server and push services do it.
        long record = new BigInteger(1, Arrays.copyOfRange(body, SALT, SALT + 4)).longValue();
        if (body.length - HEAD > record) throw new GeneralSecurityException("more than one record");

        byte[] salt = Arrays.copyOf(body, SALT);
        byte[] theirs = Arrays.copyOfRange(body, HEAD - POINT, HEAD);
        KeyAgreement agreement = KeyAgreement.getInstance("ECDH");
        agreement.init(mine);
        agreement.doPhase(point(theirs, mine.getParams()), true);
        byte[] key = derive(secret, agreement.generateSecret(), 32, ascii("WebPush: info\0"), minePublic, theirs);

        Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
        cipher.init(Cipher.DECRYPT_MODE, new SecretKeySpec(derive(salt, key, 16, ascii("Content-Encoding: aes128gcm\0")), "AES"),
                new GCMParameterSpec(TAG * 8, derive(salt, key, 12, ascii("Content-Encoding: nonce\0"))));
        byte[] text = cipher.doFinal(body, HEAD, body.length - HEAD);
        // The last record ends in a 2, and then any number of zeros.
        int end = text.length;
        while (end > 0 && text[end - 1] == 0) end--;
        if (end == 0 || text[end - 1] != 2) throw new GeneralSecurityException("no end");
        return Arrays.copyOf(text, end - 1);
    }

    /** HKDF (RFC 5869) with SHA-256, for 32 bytes at most. */
    private static byte[] derive(byte[] salt, byte[] secret, int length, byte[]... info) throws GeneralSecurityException {
        byte[][] once = Arrays.copyOf(info, info.length + 1);
        once[info.length] = new byte[] {1};
        return Arrays.copyOf(hmac(hmac(salt, secret), once), length);
    }

    private static byte[] hmac(byte[] key, byte[]... parts) throws GeneralSecurityException {
        Mac mac = Mac.getInstance("HmacSHA256");
        mac.init(new SecretKeySpec(key, "HmacSHA256"));
        for (byte[] part : parts) mac.update(part);
        return mac.doFinal();
    }

    private static byte[] ascii(String s) {
        return s.getBytes(StandardCharsets.US_ASCII);
    }
}
