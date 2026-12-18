#!/bin/bash
# Build the xpeugin Android APK without Gradle, using Android build-tools
# directly (same approach as Kobra Sleep). The editor in ../build is bundled
# as assets/www and served by MainActivity.shouldInterceptRequest.
# Signed with a local debug key; not a Play Store release key.
set -euo pipefail
cd "$(dirname "$0")"
if [ -n "${ANDROID_SDK_ROOT:-}" ]; then
  # CI (GitHub Actions): Java and the Android SDK come from the runner.
  SDK="$ANDROID_SDK_ROOT"
  BT="$(ls -d "$SDK"/build-tools/34.* | sort -V | tail -1)"
  ANDROID_JAR="$SDK/platforms/android-34/android.jar"
  if [ ! -f "$ANDROID_JAR" ]; then
    yes | "$SDK/cmdline-tools/latest/bin/sdkmanager" "platforms;android-34" "build-tools;34.0.0" >/dev/null
    BT="$SDK/build-tools/34.0.0"
  fi
else
  TOOLS="$HOME/workspace/kobra-sleep/tools"
  export JAVA_HOME="$TOOLS/jdk"
  BT="$TOOLS/android-sdk/build-tools/34.0.0"
  ANDROID_JAR="$TOOLS/android-sdk/platforms/android-34/android.jar"
fi
export PATH="$JAVA_HOME/bin:$PATH"
OUT="$PWD/build-apk"
DIST="$PWD/../dist-apps"
APK="$DIST/xpeugin-1.0.0-android.apk"
mkdir -p "$OUT/classes" "$OUT/dex" "$DIST"
rm -rf "$OUT/assets" "$OUT/classes"/* "$OUT/dex"/*
mkdir -p "$OUT/assets/www"

# 1. Stage the web editor as assets/www (same file set as the Gradle task)
cp ../build/index.html ../build/gui.js "$OUT/assets/www/"
rsync -a --exclude '*.map' --exclude '*.LICENSE.txt' ../build/chunks ../build/static "$OUT/assets/www/"

# 2. Compile Java
"$JAVA_HOME/bin/javac" -encoding UTF-8 -source 8 -target 8 -classpath "$ANDROID_JAR" \
  -d "$OUT/classes" app/src/main/java/org/scratchmod/editor/MainActivity.java

# 3. Dex
"$BT/d8" --lib "$ANDROID_JAR" --min-api 23 --output "$OUT/dex" \
  $(find "$OUT/classes" -name '*.class')

# 4. Compile resources and link manifest + assets
# (aapt2 needs the package attribute that Gradle injects from namespace)
sed 's|<manifest |<manifest package="org.scratchmod.editor" |' \
  app/src/main/AndroidManifest.xml > "$OUT/AndroidManifest.xml"
"$BT/aapt2" compile --dir app/src/main/res -o "$OUT/res.zip"
"$BT/aapt2" link -o "$OUT/unsigned.apk" -I "$ANDROID_JAR" \
  --manifest "$OUT/AndroidManifest.xml" \
  -A "$OUT/assets" \
  --min-sdk-version 23 --target-sdk-version 34 \
  --version-code 1 --version-name 1.0.0 \
  "$OUT/res.zip"

# 5. Add classes.dex and align
(cd "$OUT/dex" && zip -q "$OUT/unsigned.apk" classes.dex)
"$BT/zipalign" -f 4 "$OUT/unsigned.apk" "$OUT/aligned.apk"

# 6. Debug keystore + sign
KS="$OUT/debug.keystore"
if [ ! -f "$KS" ]; then
  "$JAVA_HOME/bin/keytool" -genkeypair -keystore "$KS" -storepass android \
    -alias androiddebugkey -keypass android -keyalg RSA -keysize 2048 \
    -validity 10000 -dname "CN=Android Debug,O=Android,C=US" >/dev/null 2>&1
fi
"$BT/apksigner" sign --ks "$KS" --ks-pass pass:android --key-pass pass:android \
  --out "$APK" "$OUT/aligned.apk"

"$BT/apksigner" verify --verbose "$APK"
ls -lh "$APK"
