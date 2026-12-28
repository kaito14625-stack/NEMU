# NEMU TEST — Apple signing credential setup

This is a secure handoff guide for the **TEST** native iOS target only. It does not issue certificates, create an Apple identity, or bypass Apple's signing rules.

## The hard boundary

Apple is the only issuer of Apple Development certificates and provisioning profiles. NEMU can prepare, package, and validate those assets, but it cannot mint them from an iPhone or from a GitHub Actions runner.

Apple documents two relevant facts:

- A free Apple Account can use a **Personal Team** in Xcode to install and test on personal devices. Xcode manages the App IDs, device registration, certificates, and profiles. Personal Team App IDs, devices, and profiles expire after 7 days; apps must be rebuilt and reinstalled after expiry. See [Apple's Japanese account overview](https://developer.apple.com/jp/help/account/basics/about-your-developer-account/).
- Creating development profiles manually requires an App ID, development certificate, and registered device. Xcode automatic signing can manage these assets. See [Apple's development profile guide](https://developer.apple.com/jp/help/account/provisioning-profiles/create-a-development-provisioning-profile/) and [physical-device signing guide](https://developer.apple.com/documentation/xcode/running-your-app-on-simulated-or-physical-devices).

**Current constraint:** with an iPhone only, no Mac/Xcode access, and no paid Apple Developer Program membership, there is no supported route identified for generating the Personal Team certificate/private key and device-specific profiles needed by this native IPA workflow. A GitHub runner cannot create the Personal Team identity on your behalf. A one-time session on a trusted Mac with Xcode is the lowest-cost Apple-supported route; it can use a free Personal Team, but the assets are short-lived. A paid membership is not assumed or required by this guide.

## One-time trusted-Mac route (free Personal Team)

1. On a trusted Mac, install a current Xcode version and open Xcode → Settings → Accounts. Sign in to your Apple Account **only on that Mac** and confirm that Xcode shows your **Personal Team**. Do not send your Apple Account password or verification codes to anyone.
2. Connect your iPhone 16e to that Mac and accept the iPhone's Trust prompt. In Xcode's Devices and Simulators window, identify the iPhone's UDID. Confirm it is the intended device.
3. Obtain the NEMU TEST source on that Mac and generate the Xcode project from `native-companion/project.yml` using XcodeGen. The two target bundle IDs are:
   - App: `com.kaito14625stack.nemu`
   - Widget: `com.kaito14625stack.nemu.widget`
4. In Xcode, temporarily use **Automatically manage signing** for both the app and Widget extension and select the Personal Team. Build/run the TEST scheme on the connected iPhone so Xcode registers the device and creates the app and extension development signing assets. This is a local setup step; do not commit changes that switch the repository's manual-signing configuration.
5. In Xcode → Settings → Accounts → select the Personal Team → Manage Certificates, create or confirm an **Apple Development** certificate, then export that certificate **with its private key** as a password-protected `.p12`. Keep the export password private.
6. Locate the two generated `.mobileprovision` files in `~/Library/MobileDevice/Provisioning Profiles/`. Use the profile metadata to select the profiles whose App IDs match the two bundle IDs above and whose device list contains this iPhone's UDID. Do not substitute an App Store or Ad Hoc profile.
7. On the Mac, run the packaging helper from the repository:
   ```bash
   bash native-companion/scripts/package-apple-signing-inputs.sh \
     "/path/to/AppleDevelopment.p12" \
     "/path/to/NEMU-App.mobileprovision" \
     "/path/to/NEMU-Widget.mobileprovision" \
     "YOUR_IPHONE_UDID" \
     "$HOME/Desktop/nemu-signing-secrets"
   ```
   It asks for the P12 export password without echoing it, verifies that the certificate is an unexpired Apple Development identity and that its private key matches the certificate, checks both profile identities/expiry/device membership and certificate authorization, then writes restricted-permission Base64 files locally. The extracted private key is held only in a temporary directory and removed before packaging. It does not upload anything and does not save the P12 password.
8. In GitHub on the iPhone or Mac, open the NEMU repository → Settings → Secrets and variables → Actions → New repository secret. Add the six values listed below. Paste the P12 password separately into `APPLE_CERTIFICATE_PASSWORD`; never put it in a source file, issue, chat, or commit.
9. Only after all six secrets are present, manually run the **NEMU native iOS signing (TEST only)** workflow. The workflow revalidates the inputs and the exported IPA's embedded app/widget signatures and profiles. A green run and the `nemu-test-signed-development-ipa` artifact are the evidence of a signed development IPA; the artifact is not proof of successful installation until installed and opened on the iPhone.
10. Delete the local packaging directory and exported P12 from the temporary Mac when no longer needed. Remove the signing secrets from GitHub when you no longer need this test identity. Personal Team profiles expire after 7 days and must be renewed.

## Exact GitHub Actions secret names

| Secret | Source |
|---|---|
| `APPLE_CERTIFICATE_P12_BASE64` | Contents of `APPLE_CERTIFICATE_P12_BASE64.txt` |
| `APPLE_CERTIFICATE_PASSWORD` | Password chosen when exporting the P12 |
| `APPLE_TEAM_ID` | Contents of `APPLE_TEAM_ID.txt` |
| `NEMU_APP_PROVISIONING_PROFILE_BASE64` | Contents of `NEMU_APP_PROVISIONING_PROFILE_BASE64.txt` |
| `NEMU_WIDGET_PROVISIONING_PROFILE_BASE64` | Contents of `NEMU_WIDGET_PROVISIONING_PROFILE_BASE64.txt` |
| `NEMU_DEVICE_UDID` | Contents of `NEMU_DEVICE_UDID.txt` |

## Security rules

- Never send Apple Account credentials, 2FA codes, P12 files, P12 passwords, private keys, or provisioning profiles in ChatGPT.
- Never commit generated signing material or upload it as a public build artifact.
- Do not use another person's certificate, enterprise signing, revoked certificates, jailbreak installation, or unknown signing services.
- The existing unsigned build remains available without signing secrets. Production files and workflows are out of scope.

## Official Apple references

- [Developer account and Personal Team limits](https://developer.apple.com/jp/help/account/basics/about-your-developer-account/)
- [Create a development provisioning profile](https://developer.apple.com/jp/help/account/provisioning-profiles/create-a-development-provisioning-profile/)
- [Run on a physical device with Xcode](https://developer.apple.com/documentation/xcode/running-your-app-on-simulated-or-physical-devices)
- [Create and export signing certificates](https://help.apple.com/xcode/mac/current/en.lproj/dev154b28f09.html)
