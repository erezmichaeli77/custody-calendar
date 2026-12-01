# Gemini design prompt — לוח ראות (v2: fresh redesign)

**Why v2:** the first prompt attached screenshots of the current app, and image models copy whatever they're shown, so Gemini barely changed anything. This version attaches **only the app icon** (for brand and mood) and describes the screens in words. It explicitly asks for a new visual design.

**How to use**
1. In Gemini, attach **only** the icon: `assets/app-icon-1024.png` (a copy is in Downloads as `custody-icon.png`). Do **not** attach screenshots of the app.
2. Paste the **main prompt**.
3. Ask for one direction at a time (A, B, C). If a result still looks like a generic calendar, reply with the **push harder** follow-up.
4. If Hebrew comes out garbled, add: *"Render all Hebrew text exactly as given, right-to-left. If you can't render a word reliably, draw a neutral grey text bar instead of invented letters."*

---

## Main prompt

> You are an award-winning mobile product designer (think Apple Design Award, Material Design Awards). Design a **brand-new visual concept** for an Android app called **"לוח ראות"** (Custody Calendar). **Do not imitate any existing calendar app** — no default Google Calendar / Samsung Calendar look. I want a fresh, distinctive, memorable design. The only visual reference is the attached app icon: use it for the brand mood and colours.
>
> **What the app does**
> A shared family calendar for divorced parents. Every day the kids are with either **ארז** (dad, royal blue #3D6BF5) or **הילה** (mom, rose-coral #F0567A). Dad edits; the kids (Eitan, 12) only view. The UI is **Hebrew, right-to-left**. Phone: **Samsung Galaxy S22, 360 × 780 pt**. Brand navy #0E1734, holiday gold #F5A524, font Heebo. The icon: a glossy 3D clay blue house and rose house joined by a white arch with two little golden kids on it.
>
> **Information that must be on the month screen** (the layout and visual treatment are entirely up to you):
> - The month (e.g. "דצמבר 2026") and the Hebrew months ("כסלו–טבת תשפ״ז"), with a way to move between months and a share button.
> - For **every day**: which parent has the kids (this is the #1 thing — readable at a glance from across the room), the day number, the Hebrew date, and Israeli holidays ("חנוכה ג׳").
> - **Handovers**: the moments the kids switch homes should feel visible and meaningful (e.g. "מחר עוברים לארז").
> - **Today**, clearly.
> - **Events** visible to the whole family — one-day ("יומולדת לאלה", "רופא שיניים") and multi-day ("🏕️ סופ״ש בצפון", 3 days). Names must be readable, not cut to a single icon.
> - **Birthdays** (🎂 "סבתא רותי").
> - All 31 days must be visible **without scrolling** on a 360 × 780 screen. A 7-column grid is fine, but feel free to reinvent how a month is shown (week bands, a timeline, rings, stacked stripes…) as long as it stays instantly readable.
>
> **Other screens**
> 1. **Day view**: who has the kids, holiday, and an hour-by-hour plan of the day (dad's meetings, the kids' activities, birthdays).
> 2. **Add event**: title, icon from a library, dates and duration, time, place, notes.
> 3. **Upcoming**: the next weeks as a story — handovers, holidays, events, birthdays.
> 4. **Settings**: view-only vs editor mode, birthdays, display options, connected calendars.
> 5. **Share poster**: one month as a beautiful image to send on WhatsApp.
>
> **Deliverable**
> High-fidelity mockups in 360 × 780 phone frames, with real Hebrew text. Start with the month screen, large, in light and dark. The design should feel **warm, calm and premium** — something a family is happy to open every day — and must be very legible on a small screen. Be bold and surprising; don't play it safe.

---

## Style directions (send one at a time)

**A — Warm 3D clay world**
> Direction A: build the whole UI out of the icon's world — soft clay-like 3D surfaces, the two houses as recurring motifs, days as small tactile tiles or stones, handovers drawn as the kids crossing the bridge. Playful but premium, like a Pixar-quality product.

**B — Calm editorial planner**
> Direction B: a typography-led, magazine-quality design: big elegant numerals, generous white space, hairline rules, colour used sparingly for whose day it is. Feels like a luxury paper planner. Dark mode in deep navy with luminous blue and rose.

**C — Bold expressive Material**
> Direction C: Material 3 Expressive at full volume: big colour fields, custody shown as bold flowing shapes across the month, dynamic rounded containers, strong hierarchy and motion-ready layouts.

---

## Follow-ups
- **Push harder:** "This still looks like a standard calendar. Throw away the conventional grid look and give me a far more original concept, while keeping every day's parent instantly readable."
- "Show only the month screen, light and dark side by side, at actual size."
- "Give me a component sheet: day states (normal, today, holiday, handover, with event, with birthday), the custody indicator, event and birthday styles, bottom sheet, buttons."
- "Design the first screen the kids see in view-only mode."

When you get a design you like, drop the image into the project folder and I'll implement it.
