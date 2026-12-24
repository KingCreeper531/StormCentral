package io.github.kingcreeper531.stormcentral;

import org.json.JSONException;
import org.json.JSONObject;

import java.io.File;
import java.io.IOException;
import java.math.BigInteger;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.security.GeneralSecurityException;
import java.security.KeyFactory;
import java.security.interfaces.ECPrivateKey;
import java.security.interfaces.ECPublicKey;
import java.security.spec.ECPrivateKeySpec;
import java.util.Base64;

/** Messages our server makes for phones, and the keys they're for: src/lib/server/push/testing/for-phones.json. */
final class ForPhones {

    final JSONObject list;
    final ECPrivateKey privateKey;
    final byte[] publicKey;
    final byte[] secret;

    ForPhones() throws IOException, JSONException, GeneralSecurityException {
        String name = "src/lib/server/push/testing/for-phones.json";
        File dir = new File("").getAbsoluteFile();
        while (dir != null && !new File(dir, name).exists()) dir = dir.getParentFile();
        list = new JSONObject(new String(Files.readAllBytes(new File(dir, name).toPath()), StandardCharsets.UTF_8));
        JSONObject phone = list.getJSONObject("phone");
        // Any key of the curve has its numbers.
        ECPublicKey curve = (ECPublicKey) PushCrypto.newKeys().getPublic();
        privateKey = (ECPrivateKey) KeyFactory.getInstance("EC").generatePrivate(new ECPrivateKeySpec(new BigInteger(1, bytes(phone.getString("private"))), curve.getParams()));
        publicKey = bytes(phone.getString("public"));
        secret = bytes(phone.getString("secret"));
    }

    String open(byte[] sealed) throws GeneralSecurityException {
        return new String(PushCrypto.open(sealed, PushCrypto.privateKey(privateKey.getEncoded()), publicKey, secret), StandardCharsets.UTF_8);
    }

    static byte[] bytes(String text) {
        return Base64.getUrlDecoder().decode(text);
    }
}
