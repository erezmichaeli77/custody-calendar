# לוח ראות — Custody Calendar v2

One Android app (plus the same app on the web) that shows which home the kids are at, every day, for the whole family.
Everyone sees changes in real time. Only the editor can change anything.

<img src="assets/app-icon-1024.png" width="140" alt="לוח ראות app icon">

## What it does

| | |
|---|---|
| **Month view** | Square day tiles in the colour of the parent who has the kids (name in every tile), icons for that day's holiday / events / birthdays, a highlighted today, and under each week a strip with the full text. The whole month fits on a phone screen without scrolling. Swipe between months. |
| **Today card** | Who has the kids today, how many days until the next handover, today's holiday and events. |
| **Upcoming** | The next 45 days: handovers, holidays, shared events and (optionally) your own calendars. |
| **Year view** | 12 mini-months plus fairness stats: days per home, Friday/Saturday split, chag-day split, number of changed days. |
| **Two modes** | **Viewer** (default, e.g. the kids' phones): the custody split, holidays, events and birthdays — read only. **Editor**: a checkbox in Settings that requires signing in; adds editing, the phone calendars, Google sync and the change log. The server enforces it, so tampering with the app gives a viewer nothing more. |
| **Events** | One-off or multi-day events (a weekend trip = one bar across 3 days) with an icon from the built-in library. Everyone sees them; only the editor adds them. Mirrored into the editor's Google Calendar. |
| **Birthdays** | Yearly, managed in Settings, visible to everyone; on the calendar they take the colour of the parent who has the kids that day, with the age when the birth year is known. |
| **My calendars** *(editor)* | Personal and work calendars from the phone, overlaid on the month. They are read on the device and never uploaded. |
| **Change log** | Every change is recorded server-side (who, when, what, note), with one-tap revert. |
| **Offline** | The last data is cached, so the app opens instantly and works without a connection (read-only). |

Israeli holidays are computed on the device with [`@hebcal/core`](https://github.com/hebcal/hebcal-es6), with Israel rules.

## Architecture

```
React 19 + TypeScript + Vite  ──►  Capacitor 9 (Android)
        │                              └─ DeviceCalendarPlugin.java  (CalendarContract: read phone calendars, write Google events)
        ▼
Supabase (free tier)  ── Postgres + Row Level Security + Realtime + Auth
   overrides      custody changes (date → home)
   cc_events      events (with icon)
   cc_birthdays   yearly birthdays
   settings       display names
   cc_audit_log   change log (written only by server functions)
   cc_editors     who may edit
   rpc: cc_apply_custody · cc_save_event · cc_delete_event · cc_save_birthday · cc_delete_birthday · cc_set_settings · cc_whoami
   fn:  ics-feed  (Google Calendar subscription of custody days)
```

* The regular schedule is a 14-day cycle anchored on Sunday 1 June 2025 (`src/lib/custody.ts`); `overrides` holds the exceptions.
* Reads are public (anon key). Writes only go through `SECURITY DEFINER` functions that check `cc_editors` and append to the audit log in the same transaction.
* Google sync: events are written to a Google calendar on the editor's phone through Android's calendar provider, which syncs them to Google. Each copy carries a `[cc:<uuid>]` marker, so **Settings › Sync now** can reconcile at any time.

## One-time server setup

1. Open `supabase/migrations/001_v2_secure_editor_events_log.sql`, replace `CHANGE_ME@example.com` with the editor's e-mail, and run it in **Supabase › SQL Editor**. Then run `002_events_editor_only.sql` and `003_birthdays_icons_public_events.sql` (in order).
2. **Authentication › Users › Add user › Create new user**: the same e-mail plus a password, with *Auto Confirm User* ticked.
3. In the app: **Settings › Editor mode**, then sign in.

## Develop

```bash
npm install
npm run dev          # http://localhost:5199 (phone calendars are simulated in dev)
npm run typecheck
```

## Build the APK

Requirements: Node 22+, Android SDK (platform 37), JDK 21+ (Android Studio's JBR works).

```bash
npm run build && npx cap sync android
cd android && ./gradlew assembleRelease
# → android/app/build/outputs/apk/release/app-release.apk
```

Release signing is read from `android/keystore.properties`, which is not committed:

```properties
storeFile=/path/to/release.keystore
storePassword=…
keyAlias=…
keyPassword=…
```

Logo: `assets/icon-source.jpg` is the original 2048×2048 artwork; `assets/app-icon-1024.png` is the zoomed version used on the home screen. Launcher icons, splash screens and web icons are generated from it with `node scripts/make-assets.cjs`.

## Web

Every push to `main` builds the same app and deploys it to GitHub Pages (`.github/workflows/pages.yml`).
