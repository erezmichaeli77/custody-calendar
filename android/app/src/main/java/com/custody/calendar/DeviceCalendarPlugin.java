package com.custody.calendar;

import android.Manifest;
import android.content.ActivityNotFoundException;
import android.content.ContentResolver;
import android.content.ContentUris;
import android.content.ContentValues;
import android.content.Intent;
import android.database.Cursor;
import android.net.Uri;
import android.provider.CalendarContract;
import android.provider.CalendarContract.Calendars;
import android.provider.CalendarContract.Events;
import android.provider.CalendarContract.Instances;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;

import org.json.JSONException;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Locale;
import java.util.TimeZone;

/**
 * Bridge to Android's CalendarContract.
 *
 * Reads every calendar synced to the phone (personal Google, work Google /
 * Exchange) and writes events into a chosen calendar. Events written to a
 * Google calendar are pushed to Google Calendar by Android's sync adapter.
 */
@CapacitorPlugin(
    name = "DeviceCalendar",
    permissions = {
        @Permission(alias = "calendar", strings = { Manifest.permission.READ_CALENDAR, Manifest.permission.WRITE_CALENDAR })
    }
)
public class DeviceCalendarPlugin extends Plugin {

    private static final String PERMISSION_ERROR = "Calendar permission not granted";

    private boolean granted() {
        return getPermissionState("calendar") == PermissionState.GRANTED;
    }

    private ContentResolver resolver() {
        return getContext().getContentResolver();
    }

    private static String hexColor(int color) {
        return String.format(Locale.US, "#%06X", (0xFFFFFF & color));
    }

    /** calendarId → [accountName, accountType] */
    private final Map<String, String[]> accountOf = new HashMap<>();

    /**
     * Puts an event colour on the values. Google calendars accept only colours
     * from their own palette (Tomato, Blueberry…), referenced by key — so pick
     * the palette entry closest to the wanted colour. Calendars without a
     * palette (local / some Exchange) take the raw colour.
     */
    private void putColor(ContentValues v, String calendarId, String hex) {
        int want;
        try {
            want = 0xFF000000 | Integer.parseInt(hex.replace("#", ""), 16);
        } catch (NumberFormatException e) {
            return;
        }
        String[] acc = accountOf.get(calendarId);
        if (acc == null) {
            try (Cursor c = resolver().query(Calendars.CONTENT_URI, new String[] { Calendars.ACCOUNT_NAME, Calendars.ACCOUNT_TYPE },
                    Calendars._ID + " = ?", new String[] { calendarId }, null)) {
                if (c != null && c.moveToFirst()) acc = new String[] { c.getString(0), c.getString(1) };
            } catch (Exception ignored) { /* fall through to a raw colour */ }
            if (acc != null) accountOf.put(calendarId, acc);
        }
        String bestKey = null;
        long best = Long.MAX_VALUE;
        if (acc != null) {
            String sel = CalendarContract.Colors.ACCOUNT_NAME + " = ? AND " + CalendarContract.Colors.ACCOUNT_TYPE + " = ? AND "
                + CalendarContract.Colors.COLOR_TYPE + " = " + CalendarContract.Colors.TYPE_EVENT;
            try (Cursor c = resolver().query(CalendarContract.Colors.CONTENT_URI,
                    new String[] { CalendarContract.Colors.COLOR_KEY, CalendarContract.Colors.COLOR }, sel, acc, null)) {
                while (c != null && c.moveToNext()) {
                    int col = c.getInt(1);
                    long dr = ((col >> 16) & 0xFF) - ((want >> 16) & 0xFF);
                    long dg = ((col >> 8) & 0xFF) - ((want >> 8) & 0xFF);
                    long db = (col & 0xFF) - (want & 0xFF);
                    long d = 2 * dr * dr + 4 * dg * dg + 3 * db * db;
                    if (d < best) {
                        best = d;
                        bestKey = c.getString(0);
                    }
                }
            } catch (Exception ignored) { /* no palette for this account */ }
        }
        if (bestKey != null) v.put(Events.EVENT_COLOR_KEY, bestKey);
        else v.put(Events.EVENT_COLOR, want);
    }

    // ─── Calendars ──────────────────────────────────────────────────────────

    @PluginMethod
    public void listCalendars(PluginCall call) {
        if (!granted()) {
            call.reject(PERMISSION_ERROR, "PERMISSION");
            return;
        }
        String[] projection = {
            Calendars._ID,
            Calendars.CALENDAR_DISPLAY_NAME,
            Calendars.ACCOUNT_NAME,
            Calendars.ACCOUNT_TYPE,
            Calendars.OWNER_ACCOUNT,
            Calendars.CALENDAR_COLOR,
            Calendars.CALENDAR_ACCESS_LEVEL,
            Calendars.IS_PRIMARY,
            Calendars.VISIBLE,
        };
        JSArray out = new JSArray();
        try (Cursor c = resolver().query(Calendars.CONTENT_URI, projection, null, null, Calendars.ACCOUNT_NAME + " ASC, " + Calendars.IS_PRIMARY + " DESC")) {
            if (c != null) {
                while (c.moveToNext()) {
                    JSObject o = new JSObject();
                    o.put("id", String.valueOf(c.getLong(0)));
                    o.put("name", nz(c.getString(1)));
                    o.put("account", nz(c.getString(2)));
                    o.put("accountType", nz(c.getString(3)));
                    o.put("owner", nz(c.getString(4)));
                    o.put("color", hexColor(c.getInt(5)));
                    o.put("writable", c.getInt(6) >= Calendars.CAL_ACCESS_CONTRIBUTOR);
                    o.put("primary", c.getInt(7) == 1);
                    o.put("visible", c.getInt(8) == 1);
                    out.put(o);
                }
            }
        } catch (Exception e) {
            call.reject("listCalendars failed: " + e.getMessage(), e);
            return;
        }
        JSObject ret = new JSObject();
        ret.put("calendars", out);
        call.resolve(ret);
    }

    // ─── Events (recurrences expanded via Instances) ────────────────────────

    @PluginMethod
    public void listEvents(PluginCall call) {
        if (!granted()) {
            call.reject(PERMISSION_ERROR, "PERMISSION");
            return;
        }
        Long start = call.getLong("start");
        Long end = call.getLong("end");
        JSArray ids = call.getArray("calendarIds");
        if (start == null || end == null) {
            call.reject("start and end are required");
            return;
        }
        List<String> calIds = new ArrayList<>();
        try {
            if (ids != null) for (Object id : ids.toList()) calIds.add(String.valueOf(id));
        } catch (JSONException e) {
            call.reject("bad calendarIds");
            return;
        }
        JSObject ret = new JSObject();
        JSArray out = new JSArray();
        if (calIds.isEmpty()) {
            ret.put("events", out);
            call.resolve(ret);
            return;
        }

        Uri.Builder b = Instances.CONTENT_URI.buildUpon();
        ContentUris.appendId(b, start);
        ContentUris.appendId(b, end);

        StringBuilder sel = new StringBuilder(Instances.CALENDAR_ID + " IN (");
        for (int i = 0; i < calIds.size(); i++) sel.append(i == 0 ? "?" : ",?");
        sel.append(")");

        String[] projection = {
            Instances.EVENT_ID,
            Instances.BEGIN,
            Instances.END,
            Instances.TITLE,
            Instances.ALL_DAY,
            Instances.CALENDAR_ID,
            Instances.EVENT_LOCATION,
            Instances.DISPLAY_COLOR,
            Instances.DESCRIPTION,
            Instances.SELF_ATTENDEE_STATUS,
            Instances.STATUS,
        };

        try (Cursor c = resolver().query(b.build(), projection, sel.toString(), calIds.toArray(new String[0]), Instances.BEGIN + " ASC")) {
            if (c != null) {
                while (c.moveToNext()) {
                    if (!c.isNull(10) && c.getInt(10) == Events.STATUS_CANCELED) continue;
                    JSObject o = new JSObject();
                    o.put("id", String.valueOf(c.getLong(0)));
                    o.put("begin", c.getLong(1));
                    o.put("end", c.getLong(2));
                    o.put("title", nz(c.getString(3)));
                    o.put("allDay", c.getInt(4) == 1);
                    o.put("calendarId", String.valueOf(c.getLong(5)));
                    o.put("location", c.getString(6));
                    o.put("color", c.isNull(7) ? null : hexColor(c.getInt(7)));
                    o.put("description", c.getString(8));
                    o.put("declined", !c.isNull(9) && c.getInt(9) == CalendarContract.Attendees.ATTENDEE_STATUS_DECLINED);
                    out.put(o);
                }
            }
        } catch (Exception e) {
            call.reject("listEvents failed: " + e.getMessage(), e);
            return;
        }
        ret.put("events", out);
        call.resolve(ret);
    }

    private ContentValues valuesFrom(PluginCall call) {
        ContentValues v = new ContentValues();
        boolean allDay = Boolean.TRUE.equals(call.getBoolean("allDay", false));
        String tz = call.getString("timeZone");
        if (allDay) tz = "UTC";
        if (tz == null || tz.isEmpty()) tz = TimeZone.getDefault().getID();
        v.put(Events.CALENDAR_ID, Long.parseLong(call.getString("calendarId")));
        v.put(Events.TITLE, call.getString("title", ""));
        v.put(Events.DESCRIPTION, call.getString("description", ""));
        v.put(Events.EVENT_LOCATION, call.getString("location", ""));
        v.put(Events.DTSTART, call.getLong("start"));
        v.put(Events.DTEND, call.getLong("end"));
        v.put(Events.ALL_DAY, allDay ? 1 : 0);
        v.put(Events.EVENT_TIMEZONE, tz);
        if (allDay) v.put(Events.EVENT_END_TIMEZONE, "UTC");
        // Private: people who share this calendar (e.g. colleagues on a work
        // calendar) see only that the slot exists, not the title or details.
        if (Boolean.TRUE.equals(call.getBoolean("private", false))) v.put(Events.ACCESS_LEVEL, Events.ACCESS_PRIVATE);
        v.put(Events.AVAILABILITY, Boolean.TRUE.equals(call.getBoolean("free", false)) ? Events.AVAILABILITY_FREE : Events.AVAILABILITY_BUSY);
        String color = call.getString("color");
        if (color != null && !color.isEmpty()) putColor(v, call.getString("calendarId"), color);
        return v;
    }

    @PluginMethod
    public void createEvent(PluginCall call) {
        if (!granted()) {
            call.reject(PERMISSION_ERROR, "PERMISSION");
            return;
        }
        if (call.getString("calendarId") == null || call.getLong("start") == null || call.getLong("end") == null) {
            call.reject("calendarId, start and end are required");
            return;
        }
        try {
            Uri uri = resolver().insert(Events.CONTENT_URI, valuesFrom(call));
            if (uri == null) {
                call.reject("insert returned null");
                return;
            }
            JSObject ret = new JSObject();
            ret.put("id", uri.getLastPathSegment());
            call.resolve(ret);
        } catch (Exception e) {
            call.reject("createEvent failed: " + e.getMessage(), e);
        }
    }

    @PluginMethod
    public void updateEvent(PluginCall call) {
        if (!granted()) {
            call.reject(PERMISSION_ERROR, "PERMISSION");
            return;
        }
        String id = call.getString("id");
        if (id == null) {
            call.reject("id is required");
            return;
        }
        try {
            Uri uri = ContentUris.withAppendedId(Events.CONTENT_URI, Long.parseLong(id));
            // Only update events that still exist (not deleted on the device)
            int exists = 0;
            try (Cursor c = resolver().query(uri, new String[] { Events._ID, Events.DELETED }, null, null, null)) {
                if (c != null && c.moveToFirst() && c.getInt(1) == 0) exists = 1;
            }
            int n = 0;
            if (exists == 1) n = resolver().update(uri, valuesFrom(call), null, null);
            JSObject ret = new JSObject();
            ret.put("updated", n);
            call.resolve(ret);
        } catch (Exception e) {
            call.reject("updateEvent failed: " + e.getMessage(), e);
        }
    }

    @PluginMethod
    public void deleteEvent(PluginCall call) {
        if (!granted()) {
            call.reject(PERMISSION_ERROR, "PERMISSION");
            return;
        }
        String id = call.getString("id");
        if (id == null) {
            call.reject("id is required");
            return;
        }
        try {
            int n = resolver().delete(ContentUris.withAppendedId(Events.CONTENT_URI, Long.parseLong(id)), null, null);
            JSObject ret = new JSObject();
            ret.put("deleted", n);
            call.resolve(ret);
        } catch (Exception e) {
            call.reject("deleteEvent failed: " + e.getMessage(), e);
        }
    }

    /**
     * Events in one calendar whose description contains `marker` and/or whose
     * title is exactly one of `titles` (either one matches).
     */
    @PluginMethod
    public void findEvents(PluginCall call) {
        if (!granted()) {
            call.reject(PERMISSION_ERROR, "PERMISSION");
            return;
        }
        String calendarId = call.getString("calendarId");
        String marker = call.getString("marker");
        List<String> titles = new ArrayList<>();
        JSArray t = call.getArray("titles");
        if (t != null) {
            for (int i = 0; i < t.length(); i++) {
                String s = t.optString(i, null);
                if (s != null && !s.isEmpty()) titles.add(s);
            }
        }
        boolean hasMarker = marker != null && !marker.isEmpty();
        if (calendarId == null || (!hasMarker && titles.isEmpty())) {
            call.reject("calendarId and a marker or titles are required");
            return;
        }
        List<String> args = new ArrayList<>();
        args.add(calendarId);
        List<String> any = new ArrayList<>();
        if (hasMarker) {
            any.add(Events.DESCRIPTION + " LIKE ? ESCAPE '\\'");
            args.add("%" + marker.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_") + "%");
        }
        if (!titles.isEmpty()) {
            StringBuilder in = new StringBuilder(Events.TITLE + " IN (");
            for (int i = 0; i < titles.size(); i++) in.append(i == 0 ? "?" : ",?");
            any.add(in.append(")").toString());
            args.addAll(titles);
        }
        String sel = Events.CALENDAR_ID + " = ? AND " + Events.DELETED + " = 0 AND (" + String.join(" OR ", any) + ")";
        JSArray out = new JSArray();
        try (Cursor c = resolver().query(Events.CONTENT_URI, new String[] { Events._ID, Events.DESCRIPTION, Events.TITLE }, sel, args.toArray(new String[0]), null)) {
            if (c != null) {
                while (c.moveToNext()) {
                    JSObject o = new JSObject();
                    o.put("id", String.valueOf(c.getLong(0)));
                    o.put("description", c.getString(1));
                    o.put("title", c.getString(2));
                    out.put(o);
                }
            }
        } catch (Exception e) {
            call.reject("findEvents failed: " + e.getMessage(), e);
            return;
        }
        JSObject ret = new JSObject();
        ret.put("events", out);
        call.resolve(ret);
    }

    /** Opens the event in the phone's calendar app (Google Calendar). */
    @PluginMethod
    public void openEvent(PluginCall call) {
        String id = call.getString("id");
        if (id == null) {
            call.reject("id is required");
            return;
        }
        try {
            Intent intent = new Intent(Intent.ACTION_VIEW);
            intent.setData(ContentUris.withAppendedId(Events.CONTENT_URI, Long.parseLong(id)));
            Long begin = call.getLong("begin");
            Long end = call.getLong("end");
            if (begin != null) intent.putExtra(CalendarContract.EXTRA_EVENT_BEGIN_TIME, begin.longValue());
            if (end != null) intent.putExtra(CalendarContract.EXTRA_EVENT_END_TIME, end.longValue());
            getActivity().startActivity(intent);
            call.resolve();
        } catch (ActivityNotFoundException e) {
            call.reject("No calendar app found");
        } catch (Exception e) {
            call.reject("openEvent failed: " + e.getMessage(), e);
        }
    }

    private static String nz(String s) {
        return s == null ? "" : s;
    }
}
