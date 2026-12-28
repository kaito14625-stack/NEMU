#!/usr/bin/env bash
# Package Apple-issued NEMU TEST signing assets for GitHub Actions.
# This script does not create or issue Apple credentials.
set -euo pipefail
umask 077

if [[ $# -ne 5 ]]; then
  echo "Usage: $0 <certificate.p12> <app.mobileprovision> <widget.mobileprovision> <iPhone-UDID> <new-output-directory>" >&2
  exit 2
fi

P12="$1"
APP_PROFILE="$2"
WIDGET_PROFILE="$3"
DEVICE_UDID="$4"
OUT="$5"

for file in "$P12" "$APP_PROFILE" "$WIDGET_PROFILE"; do
  [[ -f "$file" ]] || { echo "Missing input file: $file" >&2; exit 2; }
done
[[ "$DEVICE_UDID" =~ ^[A-Za-z0-9-]{20,40}$ ]] || { echo "Invalid iPhone UDID format." >&2; exit 2; }
[[ ! -e "$OUT" ]] || { echo "Output directory already exists; choose a new empty path." >&2; exit 2; }

command -v security >/dev/null
command -v openssl >/dev/null
command -v python3 >/dev/null
mkdir -m 700 -p "$OUT"
WORK="$(mktemp -d "${TMPDIR:-/tmp}/nemu-signing-package.XXXXXX")"
cleanup() {
  rm -rf "$WORK"
}
trap cleanup EXIT

read -r -s -p "Enter the export password for the Apple Development .p12: " P12_PASSWORD
printf '\n'
export P12_PASSWORD
openssl pkcs12 -in "$P12" -clcerts -nokeys -passin env:P12_PASSWORD -out "$WORK/certificate.pem"
openssl pkcs12 -in "$P12" -nocerts -nodes -passin env:P12_PASSWORD -out "$WORK/private-key.pem"
chmod 600 "$WORK/private-key.pem"
openssl x509 -in "$WORK/certificate.pem" -checkend 0 -noout
openssl x509 -in "$WORK/certificate.pem" -subject -nameopt RFC2253 -noout | grep -F "CN=Apple Development:" >/dev/null || {
  echo "The P12 does not contain an Apple Development certificate." >&2
  exit 1
}
openssl x509 -in "$WORK/certificate.pem" -pubkey -noout | openssl pkey -pubin -outform DER -out "$WORK/certificate-public.der"
openssl pkey -in "$WORK/private-key.pem" -pubout -outform DER -out "$WORK/private-key-public.der"
cmp -s "$WORK/certificate-public.der" "$WORK/private-key-public.der" || {
  echo "The P12 private key does not match its Apple Development certificate." >&2
  exit 1
}
openssl x509 -in "$WORK/certificate.pem" -outform DER -out "$WORK/certificate.der"
rm -f "$WORK/private-key.pem" "$WORK/certificate-public.der" "$WORK/private-key-public.der"

security cms -D -i "$APP_PROFILE" > "$WORK/app.plist"
security cms -D -i "$WIDGET_PROFILE" > "$WORK/widget.plist"

TEAM_ID="$(/usr/libexec/PlistBuddy -c 'Print :TeamIdentifier:0' "$WORK/app.plist")"
[[ "$TEAM_ID" =~ ^[A-Z0-9]{10}$ ]] || { echo "Could not derive a valid Apple Team ID from the app profile." >&2; exit 1; }
openssl x509 -in "$WORK/certificate.pem" -noout -subject -nameopt RFC2253 | grep -F "OU=$TEAM_ID" >/dev/null || {
  echo "The P12 certificate Team ID does not match the app profile." >&2
  exit 1
}

python3 - "$WORK/app.plist" "$WORK/widget.plist" "$WORK/certificate.der" "$TEAM_ID" "$DEVICE_UDID" <<'PY'
import datetime, hashlib, plistlib, sys
app_path, widget_path, cert_path, team, udid = sys.argv[1:]
with open(cert_path, "rb") as stream:
    fingerprint = hashlib.sha256(stream.read()).hexdigest()
targets = (
    ("App", app_path, "com.kaito14625stack.nemu"),
    ("Widget", widget_path, "com.kaito14625stack.nemu.widget"),
)
uuids = []
for label, path, bundle_id in targets:
    with open(path, "rb") as stream:
        profile = plistlib.load(stream)
    expiry = profile["ExpirationDate"]
    if expiry.tzinfo is None:
        expiry = expiry.replace(tzinfo=datetime.timezone.utc)
    if expiry <= datetime.datetime.now(datetime.timezone.utc):
        raise SystemExit(label + " profile has expired")
    if profile.get("TeamIdentifier", [None])[0] != team:
        raise SystemExit(label + " profile Team ID mismatch")
    if profile.get("Entitlements", {}).get("application-identifier") != team + "." + bundle_id:
        raise SystemExit(label + " profile App ID mismatch")
    if profile.get("Entitlements", {}).get("get-task-allow") is not True:
        raise SystemExit(label + " profile is not an Apple Development profile")
    if udid not in profile.get("ProvisionedDevices", []):
        raise SystemExit(label + " profile does not include the selected iPhone UDID")
    authorized = [hashlib.sha256(item).hexdigest() for item in profile.get("DeveloperCertificates", [])]
    if fingerprint not in authorized:
        raise SystemExit(label + " profile does not authorize the supplied P12 certificate")
    uuids.append(profile["UUID"])
if uuids[0] == uuids[1]:
    raise SystemExit("App and Widget must use distinct provisioning profiles")
print("Apple-issued App and Widget profiles, target UDID, and P12 certificate match.")
PY

base64 < "$P12" | tr -d '\n' > "$OUT/APPLE_CERTIFICATE_P12_BASE64.txt"
base64 < "$APP_PROFILE" | tr -d '\n' > "$OUT/NEMU_APP_PROVISIONING_PROFILE_BASE64.txt"
base64 < "$WIDGET_PROFILE" | tr -d '\n' > "$OUT/NEMU_WIDGET_PROVISIONING_PROFILE_BASE64.txt"
printf '%s' "$TEAM_ID" > "$OUT/APPLE_TEAM_ID.txt"
printf '%s' "$DEVICE_UDID" > "$OUT/NEMU_DEVICE_UDID.txt"
chmod 600 "$OUT"/*
unset P12_PASSWORD

cat <<EOF
Validated signing inputs were packaged locally:
  $OUT/APPLE_CERTIFICATE_P12_BASE64.txt
  $OUT/NEMU_APP_PROVISIONING_PROFILE_BASE64.txt
  $OUT/NEMU_WIDGET_PROVISIONING_PROFILE_BASE64.txt
  $OUT/APPLE_TEAM_ID.txt
  $OUT/NEMU_DEVICE_UDID.txt

The P12 export password was not saved. Add it separately as APPLE_CERTIFICATE_PASSWORD.
Do not upload this directory as a public artifact or commit it to source control.
EOF
