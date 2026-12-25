#!/usr/bin/env bash
# A certificate for the stand-in, made anew in each run and trusted by the debug build of that run alone.
set -euo pipefail
cd "$(dirname "$0")/../.."
keys="$1" site="$2"
mkdir -p "$keys"
openssl req -x509 -newkey rsa:2048 -nodes -days 2 -subj "/CN=Android check of this run" -keyout "$keys/ca.key" -out "$keys/ca.pem" \
  -addext "basicConstraints=critical,CA:TRUE" -addext "keyUsage=critical,keyCertSign" 2>/dev/null
openssl req -newkey rsa:2048 -nodes -subj "/CN=$site" -keyout "$keys/leaf.key" -out "$keys/leaf.csr" 2>/dev/null
printf 'subjectAltName=DNS:%s,DNS:api.weather.gov\nextendedKeyUsage=serverAuth\n' "$site" > "$keys/leaf.ext"
openssl x509 -req -in "$keys/leaf.csr" -CA "$keys/ca.pem" -CAkey "$keys/ca.key" -CAcreateserial -days 2 -extfile "$keys/leaf.ext" -out "$keys/leaf.pem" 2>/dev/null

debug=android/app/src/debug
mkdir -p "$debug/res/raw" "$debug/res/xml"
cp "$keys/ca.pem" "$debug/res/raw/stand_in.pem"
cat > "$debug/res/xml/stand_in.xml" <<'XML'
<?xml version="1.0" encoding="utf-8"?>
<network-security-config>
    <base-config>
        <trust-anchors>
            <certificates src="system" />
            <certificates src="@raw/stand_in" />
        </trust-anchors>
    </base-config>
</network-security-config>
XML
cat > "$debug/AndroidManifest.xml" <<'XML'
<?xml version="1.0" encoding="utf-8"?>
<manifest xmlns:android="http://schemas.android.com/apk/res/android">
    <application android:networkSecurityConfig="@xml/stand_in" />
</manifest>
XML
