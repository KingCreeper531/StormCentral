#!/usr/bin/env bash
# Runs the Android app's own tests (android/app/src/test) with a JDK alone, no Android SDK and no Gradle: they
# only use the classes that have nothing of Android in them. They hold the phone's rules to the page's.
set -euo pipefail
cd "$(dirname "$0")/.."

jars="${ANDROID_TEST_JARS:-$HOME/.cache/storm-central-android-test}"
out=$(mktemp -d)
trap 'rm -rf "$out"' EXIT
mkdir -p "$jars"
path="$out"
while read -r sum file; do
  jar="$jars/${file##*/}"
  echo "$sum  $jar" | sha256sum -c --status 2>/dev/null ||
    curl -fsS --retry 6 --retry-all-errors -m 60 -o "$jar" "https://repo1.maven.org/maven2/$file"
  echo "$sum  $jar" | sha256sum -c --quiet
  path="$path:$jar"
done <<'JARS'
8e495b634469d64fb8acfa3495a065cbacc8a0fff55ce1e31007be4c16dc57d3 junit/junit/4.13.2/junit-4.13.2.jar
66fdef91e9739348df7a096aa384a5685f4e875584cce89386a7a47251c4d8e9 org/hamcrest/hamcrest-core/1.3/hamcrest-core-1.3.jar
3ea61b2a06e31edf1c91134fe9106b0ebb16628be169f3db75bc7a2b06b45796 org/json/json/20250517/json-20250517.jar
JARS

tests=$(cd android/app/src/test/java && find . -name '*Test.java' | sed 's|^\./||; s|\.java$||; s|/|.|g')
# Java 8, as the app is built for old phones too.
find android/app/src/test/java -name '*.java' -print0 |
  xargs -0 javac --release 8 -Xlint:-options -encoding UTF-8 -d "$out" -sourcepath android/app/src/main/java -cp "$path"
# shellcheck disable=SC2086 # one word per test class
java -cp "$path" org.junit.runner.JUnitCore $tests
