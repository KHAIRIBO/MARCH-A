# Download the wallet app from the website — design

**Date:** 2026-12-22 · **Status:** approved by the user ("oui")

## Intent
Customers should find and install the MARCHA Wallet Android app from the website, and the website must
always offer the newest APK: publishing a new version (`npm run app:publish`) is the only step.

## What the user sees
- **Profile (/compte, overview):** a card under the wallet block: "MARCHA Wallet pour Android", the version,
  one line of pitch, a download button with the size, a small link to the 32-bit APK, and a fold-out
  "Comment installer (3 étapes)".
- **Public page /application:** the same content, larger, for visitors who are not signed in.
- **Footer:** a link "Application Android" to /application.
- **Nothing published yet:** "Bientôt disponible", no button.
- **iPhone / iPad:** "Disponible sur Android uniquement", no button.
- All new text is translated to Tunisian Arabic like the rest of the site.

## Approaches
1. **Read `/api/app/latest` live (chosen).** The server already answers with the newest version and its
   APK links (used by the app's own updater). The site shows whatever it returns; a new publish shows up
   within about a minute (60 s cache). No change to the publish script.
2. A fixed `latest.apk` overwritten on each publish: simpler link, but phones and CDNs may keep the old file
   cached, and the publish script must change. Rejected.
3. A link written by hand: must be edited at every release, which is exactly what the user wants to avoid.

## Rules
- Main button: the arm64-v8a APK (almost every phone); if only armeabi-v7a exists, that one.
- The 32-bit link appears only when both exist.
- Only https links from the server are used.
- Size shown in Mo, rounded.

## Non-goals
No iOS app, no Play Store, no change to the server or the publish command.
