#!/usr/bin/env bash
# Builds youpi-observer.apk straight from the Android SDK build-tools.
# No Gradle, no Maven, no dependencies.
set -euo pipefail

cd "$(dirname "$0")"

SDK="${ANDROID_SDK_ROOT:-${ANDROID_HOME:-C:/Android/Sdk}}"
BT="$SDK/build-tools/35.0.0"
PLATFORM="$SDK/platforms/android-34/android.jar"
OUT=build
KS=youpi-observer.keystore

if [ ! -f "$BT/aapt2.exe" ] && [ ! -f "$BT/aapt2" ]; then
  echo "Android build-tools 35.0.0 not found at $BT" >&2
  exit 1
fi

rm -rf "$OUT"
mkdir -p "$OUT/classes" "$OUT/dex"

RES_ARG=()
if [ -d res ]; then
  echo "==> aapt2 compile resources"
  "$BT/aapt2.exe" compile --dir res -o "$OUT/res.zip"
  RES_ARG=(-R "$OUT/res.zip")
fi

echo "==> aapt2 link"
"$BT/aapt2.exe" link \
  -o "$OUT/app-unsigned.apk" \
  -I "$PLATFORM" \
  "${RES_ARG[@]+"${RES_ARG[@]}"}" \
  --manifest AndroidManifest.xml \
  --min-sdk-version 24 \
  --target-sdk-version 34 \
  --version-code 3 \
  --version-name 1.2

echo "==> javac"
find src -name '*.java' > "$OUT/sources.txt"
javac --release 11 -encoding UTF-8 -classpath "$PLATFORM" -d "$OUT/classes" @"$OUT/sources.txt"

echo "==> d8 (dex)"
find "$OUT/classes" -name '*.class' > "$OUT/classes.txt"
"$BT/d8.bat" --release --min-api 24 --lib "$PLATFORM" --output "$OUT/dex" @"$OUT/classes.txt"

echo "==> package classes.dex"
python - "$OUT" <<'PY'
import sys, zipfile
out = sys.argv[1]
with zipfile.ZipFile(f"{out}/app-unsigned.apk", "a", zipfile.ZIP_DEFLATED) as z:
    z.write(f"{out}/dex/classes.dex", "classes.dex")
PY

echo "==> zipalign"
"$BT/zipalign.exe" -f 4 "$OUT/app-unsigned.apk" "$OUT/app-aligned.apk"

if [ ! -f "$KS" ]; then
  echo "==> creating signing key"
  keytool -genkeypair -v \
    -keystore "$KS" -alias youpi-observer \
    -keyalg RSA -keysize 2048 -validity 10000 \
    -storepass youpi-observer -keypass youpi-observer \
    -dname "CN=RupeeDesk Observer, O=RupeeDesk, C=IN" >/dev/null 2>&1
fi

echo "==> apksigner"
"$BT/apksigner.bat" sign \
  --ks "$KS" --ks-pass pass:youpi-observer --key-pass pass:youpi-observer \
  --out "$OUT/youpi-observer.apk" "$OUT/app-aligned.apk"

"$BT/apksigner.bat" verify --print-certs "$OUT/youpi-observer.apk" | head -2
ls -la "$OUT/youpi-observer.apk" | awk '{print "apk bytes:", $5}'
