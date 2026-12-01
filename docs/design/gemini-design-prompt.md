# Gemini design prompt — לוח ראות

**How to use**
1. In Gemini, attach **one image**: `docs/design/gemini-reference.png`. It contains the app icon (top left) and the four current screens.
2. Paste the **main prompt** below.
3. Then send **one style direction at a time** (A, B or C) to get a full set of screens in that style.
4. Gemini sometimes garbles Hebrew letters in images. If that happens, add: *"Render all Hebrew text exactly as given, right-to-left. If you can't render a word reliably, draw a neutral grey text bar instead of invented letters."*

---

## Main prompt

> You are a senior mobile product designer. Redesign the screens of an Android app called **"לוח ראות"** (Custody Calendar). The attached image shows the app icon (top left) and the current screens. Keep everything the app does; make it look and read better.
>
> **What the app is**
> A shared family calendar for divorced parents. Every day the kids are with either **ארז** (dad, colour **royal blue #3D6BF5**) or **הילה** (mom, colour **rose-coral #F0567A**). Dad is the only editor; the kids (e.g. Eitan, 12) use the same app in view-only mode. The whole UI is **Hebrew, right-to-left** (Sunday is the right-most column). Target phone: **Samsung Galaxy S22 — 360 × 780 pt**, light and dark themes.
>
> **Brand**
> Deep navy **#0E1734** (brand/background of the icon), blue **#3D6BF5** (ארז), rose **#F0567A** (הילה), warm gold **#F5A524** (Jewish/Israeli holidays). Font: Heebo. The icon is a glossy 3D clay scene: a blue house and a rose house joined by a white arch with two small golden kids on it — friendly, warm, premium.
>
> **Hard requirements for the month screen (the most important screen)**
> - A full month in a **7-column grid that fits 360 pt wide with no horizontal scroll and no list below the calendar**.
> - Each day must show: the day number, the Hebrew date (small, e.g. "כ״א"), and a holiday name when there is one (gold, e.g. "חנוכה ג׳").
> - **Who has the kids** must be obvious at a glance: each continuous stretch with the same parent is **one bar spanning those days with the parent's name** ("ארז" / "הילה"); the day tile is tinted in that parent's colour.
> - **Today** is clearly highlighted.
> - **Events** that everyone sees: a **multi-day event is one continuous bar** with an icon and title (e.g. "🏕️ סופ״ש בצפון", Thu–Sat); a **one-day event shows its title readable in the tile, wrapping onto two lines** ("יומולדת / לאלה") — never cut to "יומ…".
> - **Birthdays** take the colour of the parent who has the kids that day, with a small 🎂.
> - Above the grid: month name + year ("דצמבר 2026"), the Hebrew month span ("כסלו–טבת תשפ״ז"), previous/next arrows and a share button; a slim "today" strip ("היום אצל הילה · מחר ← ארז"); summary chips ("ארז · 16 ימים", "הילה · 15 ימים", "חג").
> - Bottom navigation: חודש · קרוב · שנה · הגדרות (editor also sees יומן שינויים).
>
> **Other screens to design**
> 1. **Day sheet** (bottom sheet): date + Hebrew date, who has the kids that day, holiday, and an **hour-by-hour timeline** (all-day items on top; timed items as blocks by real time; overlapping items side by side; a red "now" line on today). Example items: "Weekly sync 10:00–11:00" (work calendar), "🎉 יומולדת לאלה 17:00–19:00".
> 2. **Add event** (bottom sheet): title, an icon picker (swipeable row of emoji: 🏖️🧳✈️⛺🎂🎉🎒⚽🩺🏠…), from/to dates, a duration stepper "משך − 3 ימים +", all-day toggle, times, location, notes, a big "הוספה" button.
> 3. **Upcoming** list: the next 45 days — handovers ("עוברים לארז"), holidays, events, birthdays — grouped by day.
> 4. **Settings**: editor mode switch (requires sign-in), birthdays list, display options, holidays toggles, phone calendars with two columns ("בלוח" / "ל-Google").
> 5. **Share image**: a beautiful portrait poster of one month (custody split + holidays only) to send on WhatsApp.
>
> **Deliverable**
> High-fidelity phone mockups (360 × 780 pt frames), real Hebrew text as above, light theme for every screen plus a dark-theme version of the month screen. Show the month screen first and biggest. Make it feel premium, calm and warm — a product a family is happy to open every day. Prioritise legibility on a small screen over decoration.

---

## Style directions (send one at a time after the main prompt)

**A — Warm 3D clay** (continues the icon)
> Direction A: "Warm 3D clay". Soft, tactile surfaces with gentle depth and rounded 20–28 pt corners, subtle inner highlights like the icon, pastel tints of blue/rose for the days, glossy custody bars, playful but premium. Use small 3D-style emoji/icons for events. Keep text crisp and flat on top of the soft shapes.

**B — Calm editorial**
> Direction B: "Calm editorial". Typography-led and minimal: generous white space, thin hairline grid, large elegant numerals, colour used only for the custody bars and today. Feels like a beautifully designed paper planner. Dark mode in deep navy with luminous blue/rose accents.

**C — Expressive Material You**
> Direction C: "Expressive Material You". Bold colour blocks and confident shapes from Material 3 Expressive: custody stretches as wide pill shapes, dynamic rounded containers, strong hierarchy, springy feel, tonal surfaces generated from the navy/blue/rose palette.

---

## Follow-ups that work well
- "Show only the month screen, light and dark side by side, at actual size."
- "Same direction, but make one-day event labels larger and allow two lines; the grid must still fit 360 pt."
- "Give me a component sheet: day tile states (normal, today, holiday, changed day, with event, with birthday), custody bar, event bar, chips, bottom sheet."
- "Design the empty state for a month with no events, and the first-run screen for the kids' view-only mode."

When you get a design you like, drop the image into the project folder and I'll implement it.
