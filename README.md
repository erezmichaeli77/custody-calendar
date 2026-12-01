# לוח ראות — Custody Calendar v2

One Android app (plus the same app on the web) that shows which home the kids are at, every day, for the whole family.
Everyone sees changes in real time. Only the editor can change anything.

<img src="src/assets/art.webp" width="180" alt="">

## What it does

| | |
|---|---|
| **Month view** | Each day tinted by home, with continuous ribbons that show who has the kids, a highlighted today, Hebrew dates and Israeli holidays. Swipe between months. |
| **Today card** | Who has the kids today, how many days until the next handover, today's holiday and events. |
| **Upcoming** | The next 45 days: handovers, holidays, shared events and (optionally) your own calendars. |
| **Year view** | 12 mini-months plus fairness stats: days per home, Friday/Saturday split, chag-day split, number of changed days. |
| **Two modes** | **Viewer** (default, e.g. the kids' phones): only the custody split, Israeli holidays and Hebrew dates. **Editor**: a checkbox in Settings that requires signing in and unlocks everything below. The server enforces both, so tampering with the app gives a viewer nothing more. |
| **Events** *(editor)* | School, activities, doctor, trips, birthdays… Mirrored into the editor's Google Calendar. Readable only by the editor, including at the database level. |
| **My calendars** *(editor)* | Personal and work calendars from the phone, overlaid on the month. They are read on the device and never uploaded. |
| **Change log** | Every change is recorded server-side (who, when, what, note), with one-tap revert. |
| **Offline** | The last data is cached, so the app opens instantly and works without a connection (read-only). |

Hebrew dates and holidays are computed on the device with [`@hebcal/core`](https://github.com/hebcal/hebcal-es6), with Israel rules.

## Architecture

```
React 19 + TypeScript + Vite  ──►  Capacitor 9 (Android)
        │                              └─ DeviceCalendarPlugin.java  (CalendarContract: read phone calendars, write Google events)
        ▼
Supabase (free tier)  ── Postgres + Row Level Security + Realtime + Auth
   overrides      custody changes (date → home)
   cc_events      events (editor-only)
   settings       display names
   cc_audit_log   change log (written only by server functions)
   cc_editors     who may edit
   rpc: cc_apply_custody · cc_save_event · cc_delete_event · cc_set_settings · cc_whoami
   fn:  ics-feed  (Google Calendar subscription of custody days)
```

* The regular schedule is a 14-day cycle anchored on Sunday 1 June 2025 (`src/lib/custody.ts`); `overrides` holds the exceptions.
* Reads are public (anon key). Writes only go through `SECURITY DEFINER` functions that check `cc_editors` and append to the audit log in the same transaction.
* Google sync: events are written to a Google calendar on the editor's phone through Android's calendar provider, which syncs them to Google. Each copy carries a `[cc:<uuid>]` marker, so **Settings › Sync now** can reconcile at any time.

## One-time server setup

1. Open `supabase/migrations/001_v2_secure_editor_events_log.sql`, replace `CHANGE_ME@example.com` with the editor's e-mail, and run it in **Supabase › SQL Editor**. Then run `002_events_editor_only.sql`.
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

Launcher icons and splash screens are generated from `assets/icon-source.jpg` with `node scripts/make-assets.cjs`.

## Web

Every push to `main` builds the same app and deploys it to GitHub Pages (`.github/workflows/pages.yml`).
