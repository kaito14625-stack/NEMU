# NEMU TEST — Apple signing credential setup

This is a secure handoff guide for the **TEST** native iOS target only. It does not issue certificates, create an Apple identity, or bypass Apple's signing rules.

## The hard boundary

Apple is the only issuer of Apple Development certificates and provisioning profiles. NEMU can prepare, package, and validate those assets, but it cannot mint them from an iPhone or from a GitHub Actions runner.

Apple documents two relevant facts:

- A free Apple Account can use a **Personal Team** in Xcode to install and test on personal devices. Xcode manages the App IDs, device registration, certificates, and profiles. Personal Team App IDs, devices, and profiles expire after 7 days; apps must be rebuilt and reinstalled after expiry. See [Apple's Japanese account overview](https://developer.apple.com/jp/help/account/basics/about-your-developer-account/).
- Creating development profiles manually requires an App ID, development certificate, and registered device. Xcode automatic signing can manage these assets. See [Apple's development profile guide](https://developer.apple.com/jp/help/account/provisioning-profiles/create-a-development-provisioning-profile/) and [physical-device signing guide](https://developer.apple.com/documentation/xcode/running-your-app-on-simulated-or-physical-devices).

**Current constraint:** with an iPhone only, no Mac/Xcode access, and no paid Apple Developer Program membership, there is no supported route identified for generating the Personal Team certificate/private key and device-specific profiles needed by this native IPA workflow. A GitHub runner cannot create the Personal Team identity on your behalf. A one-time session on a trusted Mac with Xcode is the lowest-cost Apple-supported route; it can use a free Personal Team, but the assets are short-lived. A paid membership is not assumed or required by this guide.


## Cloud macOS route when the owner has only an iPhone

A cloud Mac removes the need to own a Mac, but it does **not** automatically remove the need for a computer-side connection to the iPhone.

- GitHub-hosted macOS runners are suitable for the repeatable build/sign stage after a valid certificate/private key and provisioning profiles have been created. GitHub's documented workflow imports a P12 certificate and provisioning profile from Actions secrets. A runner cannot invent the user's Apple identity or register a Personal Team device without the required Apple-side setup.
- MacinCloud documents that connecting a physical iPhone/USB device to its server requires a **Dedicated** plan plus a third-party USB-redirection application. Its Managed and Pay-As-You-Go plans instead recommend TestFlight or exporting an already provisioned build. TestFlight distribution requires the appropriate paid Apple Developer Program membership; it is not a free Personal Team workaround.
- USB-redirection tools require a supported client computer where the USB device is physically connected. An iPhone running a remote-desktop client is not equivalent to a Windows/macOS/Linux USB-redirection host. NoMachine explicitly documents iOS as a remote-desktop client; its USB-forwarding documentation does not establish an iPhone-only USB-host route.
- Therefore, with the current constraints (iPhone only, no owned or borrowed computer, no paid Apple Developer Program membership), a cloud Mac by itself is **not yet a verified end-to-end route** to create a free Personal Team signing identity and register this iPhone. Do not rent a cloud Mac or buy a USB-redirection subscription on the assumption that it will work.

### Decision gate before any cloud Mac purchase

1. Keep using GitHub-hosted macOS for unsigned builds and automated source validation; this part already works.
2. Do not pay for a cloud Mac until the provider confirms in writing that its service can register a real iPhone for Xcode Personal Team signing when the customer has only an iPhone and no local USB-host computer.
3. If that cannot be confirmed, the remaining fully supported paths are either (a) a one-time trusted computer session with Xcode and a direct iPhone connection, or (b) a paid Apple Developer Program distribution workflow that can be provisioned without a local USB session. Neither is being purchased or enabled automatically.
4. Never send Apple Account credentials, verification codes, private keys, P12 files, or provisioning profiles to ChatGPT or a cloud provider's support staff.

This section is a feasibility boundary, not a request for the user to rent a service. NEMU TEST and production remain separate.

## Windows route for installing the unsigned TEST IPA (Sideloadly; device validation pending)

The current unsigned IPA is a normal `Payload/NEMU TEST.app` package containing both the main app and `PlugIns/NEMU Widget.appex`. Sideloadly's current documentation says it can sign an IPA with a free Apple Account, process embedded app extensions, and install from Windows. This is a promising route for the user's Windows PC and avoids creating/exporting a P12 and provisioning profiles manually.

- Official Windows installer and requirements: https://sideloadly.io/ and https://sideloadly.org/download/
- Windows requires Apple iTunes and iCloud desktop components from Apple's website (not the Microsoft Store versions), plus a USB cable for first pairing.
- Sideloadly documents app-extension handling and notes that each extension consumes its own App ID. NEMU currently contains two identifiers: the main app and one WidgetKit extension, so this install should consume two App IDs under a free account.
- A free Apple Account signing lasts 7 days; the documented limits include up to 3 installed sideloaded apps and 10 App IDs created in a rolling 7-day period. Re-sign/refresh is needed before expiry.
- Keep the same Apple Account and the same resulting bundle identifiers on later refreshes to preserve the installed app container. Do not strip the WidgetKit extension: doing so removes the Home Screen feature being tested.

Suggested first-install sequence (only after the user is ready to test):
1. Download the latest `nemu-iphoneos-unsigned-ipa` artifact from the successful **NEMU native iOS build (TEST scaffold)** run. Extract the ZIP once to obtain `NEMU-TEST-unsigned.ipa`.
2. Install Sideloadly from its official site, and install Apple's Windows iTunes/iCloud components if not already present.
3. Connect and unlock the iPhone by USB, accept **Trust This Computer**, and confirm Sideloadly detects it.
4. Drop `NEMU-TEST-unsigned.ipa` into Sideloadly, enter the Apple Account locally in Sideloadly, and keep the WidgetKit extension enabled. Do not share the Apple Account password or verification code with anyone.
5. Let Sideloadly sign and install the app and extension. If it reports an App ID or extension-signing error, stop and capture the exact error; do not remove the extension as a workaround.
6. On iPhone, trust the developer profile if iOS asks, enable Developer Mode if required, then launch **NEMU TEST** and perform the voice acceptance checks. Installation alone is not proof that background microphone, headless WebPage/WebGPU, or Japanese TTS works.

**Status:** Sideloadly is a documented candidate route, not yet validated against this exact NEMU IPA on the target iPhone/iOS 26.2. No credentials are stored in the repository, and this does not alter the separate GitHub signing workflow's acceptance gate.

## One-time trusted-Mac route (free Personal Team)

1. On a trusted Mac, install a current Xcode version and open Xcode → Settings → Accounts. Sign in to your Apple Account **only on that Mac** and confirm that Xcode shows your **Personal Team**. Do not send your Apple Account password or verification codes to anyone.
2. In Xcode → Settings → Accounts → select the Personal Team → Manage Certificates, create or confirm an **Apple Development** certificate. The Team ID is the 10-character value shown in the certificate identity, in parentheses after the certificate name (or in the certificate's OU field).
3. Connect your iPhone 16e to that Mac, accept the iPhone's Trust prompt, enable Developer Mode if iOS requests it, and use Xcode → Window → Devices and Simulators to obtain the iPhone UDID. Confirm it is the intended device.
4. Obtain the NEMU TEST repository on that Mac. From the repository root, run the new bootstrap helper:
   ```bash
   bash native-companion/scripts/bootstrap-personal-team-signing.sh \
     "YOUR_10_CHARACTER_TEAM_ID" \
     "YOUR_IPHONE_UDID" \
     "$HOME/Desktop/nemu-apple-profiles"
   ```
   This creates a temporary copy of the native project, changes **only that temporary copy** to Xcode automatic signing, builds NEMU TEST for the connected iPhone, installs it, then locates and validates the two Apple-issued development profiles for the exact app/widget IDs, Team ID, and iPhone UDID. It copies the two profiles into the output directory. It does not edit or commit the repository's manual-signing configuration, and it does not collect your Apple Account password.
5. In Xcode → Settings → Accounts → select the Personal Team → Manage Certificates, export the same **Apple Development** certificate **with its private key** as a password-protected `.p12`. Keep the export password private. The bootstrap helper intentionally does not export or handle the private key.
6. Run the packaging helper using the P12 and the two profile files produced in step 4:
   ```bash
   bash native-companion/scripts/package-apple-signing-inputs.sh \
     "/path/to/AppleDevelopment.p12" \
     "$HOME/Desktop/nemu-apple-profiles/NEMU-App.mobileprovision" \
     "$HOME/Desktop/nemu-apple-profiles/NEMU-Widget.mobileprovision" \
     "YOUR_IPHONE_UDID" \
     "$HOME/Desktop/nemu-signing-secrets"
   ```
   It asks for the P12 export password without echoing it, verifies that the certificate is an unexpired Apple Development identity and that its private key matches the certificate, checks both profile identities/expiry/device membership and certificate authorization, then writes restricted-permission Base64 files locally. The extracted private key is held only in a temporary directory and removed before packaging. It does not upload anything and does not save the P12 password.
7. In GitHub on the iPhone or Mac, open the NEMU repository → Settings → Secrets and variables → Actions → New repository secret. Add the six values listed below. Paste the P12 password separately into `APPLE_CERTIFICATE_PASSWORD`; never put it in a source file, issue, chat, or commit.
8. **Do not run signing merely because the IPA can be built.** Signing is blocked by default. Only after the target iPhone has passed every NEMU Home Screen voice acceptance test—Japanese capture, the exact Web NEMU shared answer engine, existing memory/history/specialist routing, native spoken reply, character speaking state, repeated turns, and operation without presenting the app UI—may the acceptance input be set to true. Then manually run the **NEMU native iOS signing (TEST only)** workflow. The workflow checks this acceptance gate before reading any signing secrets, then revalidates the inputs and the exported IPA's embedded app/widget signatures and profiles. A green run and the `nemu-test-signed-development-ipa` artifact are evidence of a signed development IPA; the artifact is not proof of successful installation until installed and opened on the iPhone.
9. Delete the local packaging directory, profile copies, and exported P12 from the temporary Mac when no longer needed. Remove the signing secrets from GitHub when you no longer need this test identity. Personal Team profiles expire after 7 days and must be renewed.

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

## 2027-01-02 Windows Sideloadly compatibility check

The current Sideloadly FAQ lists iOS 26 support, and its current download page lists version 0.80.0. Its documentation describes signing an IPA during install and processing app extensions; NEMU's package contains two bundle identifiers (the app and WidgetKit extension), so the free Apple account App ID quota must have room for both. A free-account signature is documented as seven days and needs periodic refresh.

A public issue reported a provisioning-profile rejection (`0xe8008024`) on iOS 26.2 with Sideloadly 0.60 and a free Apple account. This is not proof that current Sideloadly 0.80.0 fails, but it is a relevant warning: do not promise that the current NEMU IPA will install on iOS 26.2 until it has been tried on the actual device. If the current version returns a provisioning-profile rejection, stop and preserve the complete log; do not strip the WidgetKit extension or repeatedly create new App IDs as a blind workaround.

References checked 2027-01-02:
- Sideloadly FAQ: https://sideloadly.io/faq
- Sideloadly current download page: https://sideloadly.io/
- Public iOS 26.2 / Sideloadly 0.60 provisioning-profile issue: https://github.com/SideloadlyiOS/Sideloadly-Download/issues/18

This check does not change the acceptance gate, does not sign the IPA, and does not require the user to share Apple credentials. Windows installation remains pending explicit device-side testing.

## 2027-01-02 Sideloadly 0.80.0 Windows preparation (TEST)

The current Sideloadly release checked on 2027-01-02 is 0.80.0. The official site lists Windows support and iOS 7 through 27+, free Apple ID sideloading, automatic app refreshing, and an option to remove extensions. The FAQ says a free Apple Developer account allows three sideloaded apps, each expires after seven days, and automatic refresh requires the computer to detect the device over USB or Wi-Fi. The official Windows setup instructions require Apple's web-distributed iTunes and iCloud components rather than the Microsoft Store versions.

For NEMU, do not select "Remove Extensions": the WidgetKit extension is essential to the requested Home Screen widget. The official public documentation does not explicitly guarantee that this exact app + WidgetKit extension + iOS 26.2 combination installs successfully with a free Apple ID. Therefore Sideloadly 0.80.0 is a candidate tool, not a validated install route. Before attempting installation, preserve the unsigned IPA unchanged, use the exact TEST bundle IDs, and capture the complete Sideloadly installation log if it fails. Do not repeatedly revoke/create certificates or App IDs as a blind retry.

Preparation checklist (do not enter credentials in ChatGPT):
1. On Windows, confirm 64-bit Windows and install the current Sideloadly 64-bit installer from https://sideloadly.io/.
2. Install Apple's Windows iTunes and iCloud desktop components from Apple's own download links (not Microsoft Store editions), then restart Windows if requested.
3. Keep the iPhone on iOS 26.2, connect it by USB, unlock it, and approve the iPhone's Trust prompt.
4. Enable iPhone Developer Mode under Settings > Privacy & Security > Developer Mode if it is not already enabled; restart and confirm if iOS requests it.
5. Only when explicitly approved for the actual install attempt, load the unchanged NEMU TEST IPA, retain the app extension, and follow Sideloadly's own signing prompts. Never share Apple ID passwords or 2FA codes in chat.
6. If installation succeeds, verify both the NEMU app and Home Screen widget extension. If it fails, stop and inspect the full log rather than removing the extension.

References checked 2027-01-02:
- Official Sideloadly site / version / feature overview: https://sideloadly.io/
- Official Sideloadly FAQ (Developer Mode, free-account expiry, three-app limit, auto-refresh prerequisites, Windows Apple components): https://sideloadly.io/faq
- Official changelog for 0.80.0: https://sideloadly.io/changelog

This checklist is preparation only. It does not assert that Sideloadly has installed NEMU, and it does not authorize starting the signing workflow or modifying production.


## 2027-01-02 Sideloadly FAQ re-check for NEMU's two-target IPA

The current official FAQ clarifies two separate free-account limits: up to 10 App IDs created every seven days, and up to three sideloaded apps installed simultaneously. A free-account app signature lasts seven days. Automatic refresh requires a computer with Wi-Fi pairing configured or a USB-connected iPhone; the daemon refreshes only when it detects the device. Wi-Fi pairing starts with USB, and Developer Mode is required on iOS 16 and later. The FAQ says Sideloadly should support iOS 26/27+, but that is a general tool claim, not a tested result for NEMU's exact WidgetKit package.

For NEMU, both bundle identifiers must remain intact: `com.kaito14625stack.nemu` and `com.kaito14625stack.nemu.widget`. The widget extension must not be removed. The Sideloadly public FAQ does not provide an explicit guarantee for preserving and installing this exact WidgetKit extension with a free Apple account on iOS 26.2. The first install attempt must therefore be treated as a controlled compatibility test; retain the full log and stop on a provisioning-profile error rather than changing bundle IDs or stripping the extension.

Official references re-checked 2027-01-02:
- Sideloadly FAQ: https://sideloadly.io/faq (Developer Mode, seven-day expiry, three-app limit, 10 App IDs per seven days, PC/device requirements for auto-refresh, and general iOS 26/27 support).
- Sideloadly v0.80.0 changelog: https://sideloadly.io/changelog (signing and certificate handling changes; does not certify NEMU WidgetKit compatibility).
- Sideloadly homepage: https://sideloadly.io/ (current v0.80.0 and Windows web iTunes/iCloud requirement).

No signing, Apple account login, or device installation was performed by this re-check. The IPA remains unsigned and the signing/installation path remains unvalidated.
