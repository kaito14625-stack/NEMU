#!/usr/bin/env bash
# Bootstrap Apple Personal Team development signing assets for NEMU TEST.
# Requires a trusted Mac with Xcode and a connected, trusted iPhone.
# This script does not collect Apple ID credentials or export a private key.
set -euo pipefail
umask 077

if [[ $# -ne 3 ]]; then
  echo "Usage: $0 <10-character-APPLE_TEAM_ID> <iPhone-UDID> <new-output-directory>" >&2
  exit 2
fi
TEAM_ID="$1"
DEVICE_UDID="$2"
OUT="$3"
[[ "$TEAM_ID" =~ ^[A-Z0-9]{10}$ ]] || { echo "Invalid Apple Team ID." >&2; exit 2; }
[[ "$DEVICE_UDID" =~ ^[A-Za-z0-9-]{20,40}$ ]] || { echo "Invalid iPhone UDID format." >&2; exit 2; }
[[ ! -e "$OUT" ]] || { echo "Output directory already exists; choose a new path." >&2; exit 2; }

for tool in xcodebuild xcrun curl unzip python3 security shasum; do
  command -v "$tool" >/dev/null || { echo "Required macOS tool not found: $tool" >&2; exit 2; }
done
xcode-select -p >/dev/null
xcrun devicectl list devices | grep -F "$DEVICE_UDID" >/dev/null || {
  echo "The target iPhone is not visible to Xcode. Connect it, accept Trust, enable Developer Mode if prompted, and retry." >&2
  exit 1
}

ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
WORK="$(mktemp -d "${TMPDIR:-/tmp}/nemu-personal-team.XXXXXX")"
cleanup() { rm -rf "$WORK"; }
trap cleanup EXIT

cp -R "$ROOT/native-companion" "$WORK/native-companion"
python3 - "$WORK/native-companion/project.yml" "$TEAM_ID" <<'PY'
from pathlib import Path
import sys
path = Path(sys.argv[1])
team = sys.argv[2]
source = path.read_text()
if source.count("CODE_SIGN_STYLE: Manual") != 2:
    raise SystemExit("Expected exactly two manual-signing targets; refusing to modify an unexpected project spec.")
if source.count('DEVELOPMENT_TEAM: "$(NEMU_TEAM_ID)"') != 2:
    raise SystemExit("Expected exactly two NEMU team placeholders; refusing to modify an unexpected project spec.")
if source.count("PROVISIONING_PROFILE_SPECIFIER:") != 2:
    raise SystemExit("Expected exactly two profile UUID settings; refusing to modify an unexpected project spec.")
source = source.replace("CODE_SIGN_STYLE: Manual", "CODE_SIGN_STYLE: Automatic")
source = source.replace('DEVELOPMENT_TEAM: "$(NEMU_TEAM_ID)"', f'DEVELOPMENT_TEAM: "{team}"')
source = "\n".join(line for line in source.splitlines() if "PROVISIONING_PROFILE_SPECIFIER:" not in line) + "\n"
path.write_text(source)
print("Created an isolated automatic-signing copy; repository files remain unchanged.")
PY

curl --fail --location --silent --show-error \
  https://github.com/yonaskolb/XcodeGen/releases/download/2.42.0/xcodegen.zip \
  --output "$WORK/xcodegen.zip"
EXPECTED_XCODEGEN_SHA256="a760b4bf97460341316a2c00d8c87b2946c6c2729eb57e9a72abb3ef7bc0ef82"
ACTUAL_XCODEGEN_SHA256="$(shasum -a 256 "$WORK/xcodegen.zip" | awk '{print $1}')"
[[ "$ACTUAL_XCODEGEN_SHA256" == "$EXPECTED_XCODEGEN_SHA256" ]] || {
  echo "Pinned XcodeGen archive checksum mismatch; refusing to execute the downloaded binary." >&2
  exit 1
}
mkdir "$WORK/xcodegen"
unzip -q "$WORK/xcodegen.zip" -d "$WORK/xcodegen"
XCODEGEN="$(find "$WORK/xcodegen" -type f -name xcodegen -perm -111 | head -n 1)"
[[ -n "$XCODEGEN" ]] || { echo "Pinned XcodeGen binary was not found." >&2; exit 1; }

DERIVED="$WORK/DerivedData"
(
  cd "$WORK/native-companion"
  "$XCODEGEN" generate --spec project.yml
  xcodebuild \
    -project NEMU.xcodeproj \
    -scheme NEMU \
    -configuration Debug \
    -destination "id=$DEVICE_UDID" \
    -derivedDataPath "$DERIVED" \
    -allowProvisioningUpdates \
    -allowProvisioningDeviceRegistration \
    DEVELOPMENT_TEAM="$TEAM_ID" \
    CODE_SIGN_STYLE=Automatic \
    build
)

APP_PATH="$DERIVED/Build/Products/Debug-iphoneos/NEMU TEST.app"
[[ -d "$APP_PATH" ]] || { echo "Xcode build succeeded but the expected NEMU TEST.app was not found at $APP_PATH." >&2; exit 1; }
WIDGET_PATH="$APP_PATH/PlugIns/NEMU Widget.appex"
[[ -d "$WIDGET_PATH" ]] || { echo "The built app does not contain the expected NEMU Widget extension." >&2; exit 1; }

# Validate the actual signed build products before installing anything.
codesign --verify --deep --strict --verbose=2 "$APP_PATH"
codesign --verify --strict --verbose=2 "$WIDGET_PATH"
codesign -dv --verbose=4 "$APP_PATH" 2> "$WORK/app-signature.txt"
grep -F "Authority=Apple Development:" "$WORK/app-signature.txt" >/dev/null || {
  echo "The app is not signed with an Apple Development identity." >&2
  exit 1
}
grep -F "TeamIdentifier=$TEAM_ID" "$WORK/app-signature.txt" >/dev/null || {
  echo "The app signature Team ID does not match the requested Personal Team." >&2
  exit 1
}
codesign -dv --verbose=4 "$WIDGET_PATH" 2> "$WORK/widget-signature.txt"
grep -F "Authority=Apple Development:" "$WORK/widget-signature.txt" >/dev/null || {
  echo "The widget is not signed with an Apple Development identity." >&2
  exit 1
}
grep -F "TeamIdentifier=$TEAM_ID" "$WORK/widget-signature.txt" >/dev/null || {
  echo "The widget signature Team ID does not match the requested Personal Team." >&2
  exit 1
}

# Extract the actual leaf certificates embedded in each code signature. A matching
# Team ID alone is insufficient: each embedded profile must authorize this exact cert.
(
  cd "$WORK"
  codesign -d --extract-certificates "$APP_PATH" >/dev/null 2>&1
  mv codesign0 app-signing-certificate.der
  codesign -d --extract-certificates "$WIDGET_PATH" >/dev/null 2>&1
  mv codesign0 widget-signing-certificate.der
)
codesign -d --entitlements :- "$APP_PATH" > "$WORK/app-entitlements.plist" 2>/dev/null
codesign -d --entitlements :- "$WIDGET_PATH" > "$WORK/widget-entitlements.plist" 2>/dev/null
security cms -D -i "$APP_PATH/embedded.mobileprovision" > "$WORK/embedded-app-profile.plist"
security cms -D -i "$WIDGET_PATH/embedded.mobileprovision" > "$WORK/embedded-widget-profile.plist"
python3 - "$APP_PATH/Info.plist" "$WIDGET_PATH/Info.plist" "$WORK/app-entitlements.plist" "$WORK/widget-entitlements.plist" "$WORK/embedded-app-profile.plist" "$WORK/embedded-widget-profile.plist" "$WORK/app-signing-certificate.der" "$WORK/widget-signing-certificate.der" "$TEAM_ID" "$DEVICE_UDID" <<'PY'
import datetime, hashlib, plistlib, sys
app_info, widget_info, app_signed, widget_signed, app_profile_path, widget_profile_path, app_cert_path, widget_cert_path, team, udid = sys.argv[1:]
def load(path):
    with open(path, "rb") as stream:
        return plistlib.load(stream)
targets = (
    ("App", app_info, app_signed, app_profile_path, "com.kaito14625stack.nemu"),
    ("Widget", widget_info, widget_signed, widget_profile_path, "com.kaito14625stack.nemu.widget"),
)
uuids = []
cert_paths = (app_cert_path, widget_cert_path)
cert_fingerprints = []
for cert_path in cert_paths:
    with open(cert_path, "rb") as stream:
        cert_fingerprints.append(hashlib.sha256(stream.read()).hexdigest())
if cert_fingerprints[0] != cert_fingerprints[1]:
    raise SystemExit("App and Widget were signed by different Apple Development certificates")
for (label, info_path, signed_path, profile_path, bundle), cert_fingerprint in zip(targets, cert_fingerprints):
    info, signed, profile = load(info_path), load(signed_path), load(profile_path)
    authorized = [hashlib.sha256(cert).hexdigest() for cert in profile.get("DeveloperCertificates", [])]
    if cert_fingerprint not in authorized:
        raise SystemExit(label + " embedded profile does not authorize the exact signing certificate")
    if info.get("CFBundleIdentifier") != bundle:
        raise SystemExit(label + " built bundle identifier mismatch")
    expected_app_id = team + "." + bundle
    if signed.get("application-identifier") != expected_app_id:
        raise SystemExit(label + " signed application identifier mismatch")
    if signed.get("get-task-allow") is not True:
        raise SystemExit(label + " executable is not development-signed")
    if profile.get("TeamIdentifier", [None])[0] != team:
        raise SystemExit(label + " embedded profile Team ID mismatch")
    if profile.get("Entitlements", {}).get("application-identifier") != expected_app_id:
        raise SystemExit(label + " embedded profile App ID mismatch")
    if profile.get("Entitlements", {}).get("get-task-allow") is not True:
        raise SystemExit(label + " embedded profile is not a development profile")
    if udid not in profile.get("ProvisionedDevices", []):
        raise SystemExit(label + " embedded profile does not include the connected iPhone")
    expiry = profile.get("ExpirationDate")
    if not expiry:
        raise SystemExit(label + " embedded profile has no expiry")
    if expiry.tzinfo is None:
        expiry = expiry.replace(tzinfo=datetime.timezone.utc)
    if expiry <= datetime.datetime.now(datetime.timezone.utc):
        raise SystemExit(label + " embedded profile has expired")
    uuids.append(profile.get("UUID"))
if not all(uuids) or uuids[0] == uuids[1]:
    raise SystemExit("App and Widget must contain distinct valid provisioning profiles")
print("Built app and widget signatures, bundle IDs, development entitlements, profile expiry, Team ID, and iPhone UDID verified.")
PY

xcrun devicectl device install app --device "$DEVICE_UDID" "$APP_PATH"

PROFILE_SOURCE="$HOME/Library/MobileDevice/Provisioning Profiles"
[[ -d "$PROFILE_SOURCE" ]] || { echo "Xcode did not create the expected provisioning profile directory." >&2; exit 1; }
mkdir "$WORK/decoded-profiles"
shopt -s nullglob
profile_count=0
for profile in "$PROFILE_SOURCE"/*.mobileprovision; do
  profile_count=$((profile_count + 1))
  security cms -D -i "$profile" > "$WORK/decoded-profiles/profile-$profile_count.plist" 2>/dev/null || true
done
(( profile_count > 0 )) || { echo "No provisioning profiles were found after Xcode automatic signing." >&2; exit 1; }

mkdir -m 700 -p "$OUT"
python3 - "$WORK/decoded-profiles" "$TEAM_ID" "$DEVICE_UDID" "$OUT" <<'PY'
import datetime, glob, os, plistlib, shutil, sys
source, team, udid, out = sys.argv[1:]
targets = (
    ("App", "com.kaito14625stack.nemu", "NEMU-App.mobileprovision"),
    ("Widget", "com.kaito14625stack.nemu.widget", "NEMU-Widget.mobileprovision"),
)
chosen = []
for label, bundle, filename in targets:
    matches = []
    for path in glob.glob(os.path.join(source, "*.plist")):
        try:
            with open(path, "rb") as stream:
                profile = plistlib.load(stream)
        except Exception:
            continue
        expiry = profile.get("ExpirationDate")
        if not expiry:
            continue
        if expiry.tzinfo is None:
            expiry = expiry.replace(tzinfo=datetime.timezone.utc)
        entitlements = profile.get("Entitlements", {})
        if profile.get("TeamIdentifier", [None])[0] != team:
            continue
        if entitlements.get("application-identifier") != team + "." + bundle:
            continue
        if entitlements.get("get-task-allow") is not True:
            continue
        if udid not in profile.get("ProvisionedDevices", []):
            continue
        if expiry <= datetime.datetime.now(datetime.timezone.utc):
            continue
        matches.append((expiry, path, profile.get("UUID")))
    if not matches:
        raise SystemExit(label + " development profile for this Team ID and iPhone was not generated by Xcode.")
    matches.sort(reverse=True)
    chosen.append((matches[0][2], matches[0][1], filename))
if chosen[0][0] == chosen[1][0]:
    raise SystemExit("Xcode returned the same profile UUID for the app and widget; expected two distinct target profiles.")
for _, path, filename in chosen:
    destination = os.path.join(out, filename)
    shutil.copyfile(path, destination)
    os.chmod(destination, 0o600)
print("Validated and copied both Apple-issued development profiles:")
for _, _, filename in chosen:
    print("  " + os.path.join(out, filename))
PY

cat <<EOF
NEMU TEST was built with Xcode automatic signing and installed on the connected iPhone.
Both matching development profiles were copied to:
  $OUT/NEMU-App.mobileprovision
  $OUT/NEMU-Widget.mobileprovision

Next: export the same Apple Development certificate WITH its private key from
Xcode > Settings > Accounts > Personal Team > Manage Certificates > Export Certificate.
Then run package-apple-signing-inputs.sh with that P12 and these two profile files.
No Apple ID password, verification code, or private key was requested by this script.
EOF
