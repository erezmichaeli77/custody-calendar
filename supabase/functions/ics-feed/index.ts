// supabase/functions/ics-feed/index.ts
// מחזיר קובץ .ics דינמי עם כל ימי הלוח
// URL: /functions/v1/ics-feed?user=araz  או  ?user=hila

import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const SUPABASE_URL   = Deno.env.get("SUPABASE_URL")!;
const SUPABASE_KEY   = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

// Custody logic — same as frontend
const WEEK_A = ['araz','hila','hila','araz','hila','araz','araz'];
const WEEK_B = ['hila','araz','araz','hila','araz','hila','hila'];
const ANCHOR = new Date(Date.UTC(2025, 5, 1)); // June 1 2025 UTC

function defaultCustody(dateStr: string): string {
  const d = new Date(dateStr + 'T00:00:00Z');
  const diff = Math.round((d.getTime() - ANCHOR.getTime()) / 86400000);
  const norm = ((diff % 14) + 14) % 14;
  return norm < 7 ? WEEK_A[norm] : WEEK_B[norm - 7];
}

function formatICSDate(dateStr: string): string {
  // dateStr = "YYYY-MM-DD" → "YYYYMMDD"
  return dateStr.replace(/-/g, '');
}

function escapeICS(str: string): string {
  return str.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\n/g, '\\n');
}

function generateUID(dateStr: string, user: string): string {
  return `custody-${dateStr}-${user}@custody-calendar`;
}

serve(async (req) => {
  // CORS
  if (req.method === 'OPTIONS') {
    return new Response('ok', {
      headers: {
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
      }
    });
  }

  const url    = new URL(req.url);
  const user   = url.searchParams.get('user') || 'araz'; // 'araz' | 'hila'
  const months = parseInt(url.searchParams.get('months') || '6'); // how many months ahead

  const userName = user === 'araz' ? 'ארז' : 'הילה';
  const otherName = user === 'araz' ? 'הילה' : 'ארז';

  try {
    // Load overrides from DB
    const sb = createClient(SUPABASE_URL, SUPABASE_KEY);
    const { data: overrides } = await sb.from('overrides').select('date, owner');
    const overrideMap: Record<string, string> = {};
    (overrides || []).forEach((r: any) => { overrideMap[r.date] = r.owner; });

    // Generate date range: from 3 months ago to N months ahead
    const today  = new Date();
    const start  = new Date(today.getFullYear(), today.getMonth() - 3, 1);
    const end    = new Date(today.getFullYear(), today.getMonth() + months + 1, 0);

    // Build events — one per day for THIS user
    const events: string[] = [];
    const nowStamp = new Date().toISOString().replace(/[-:]/g,'').replace(/\.\d+/,'') + 'Z';

    const cursor = new Date(start);
    while (cursor <= end) {
      const y = cursor.getFullYear();
      const m = String(cursor.getMonth() + 1).padStart(2, '0');
      const d = String(cursor.getDate()).padStart(2, '0');
      const dateStr = `${y}-${m}-${d}`;

      const custody = overrideMap[dateStr] ?? defaultCustody(dateStr);

      if (custody === user) {
        const dateICS  = formatICSDate(dateStr);
        // End date = next day (ICS all-day events are exclusive end)
        const nextDay  = new Date(cursor);
        nextDay.setDate(nextDay.getDate() + 1);
        const nextY    = nextDay.getFullYear();
        const nextM    = String(nextDay.getMonth() + 1).padStart(2, '0');
        const nextD    = String(nextDay.getDate()).padStart(2, '0');
        const endICS   = `${nextY}${nextM}${nextD}`;

        const isOverride = overrideMap[dateStr] !== undefined;
        const summary    = escapeICS(`📅 ${userName}` + (isOverride ? ' ✎' : ''));
        const description = escapeICS(`יום ראות של ${userName}`);

        events.push([
          'BEGIN:VEVENT',
          `UID:${generateUID(dateStr, user)}`,
          `DTSTAMP:${nowStamp}`,
          `DTSTART;VALUE=DATE:${dateICS}`,
          `DTEND;VALUE=DATE:${endICS}`,
          `SUMMARY:${summary}`,
          `DESCRIPTION:${description}`,
          'STATUS:CONFIRMED',
          'TRANSP:TRANSPARENT',
          'END:VEVENT',
        ].join('\r\n'));
      }

      cursor.setDate(cursor.getDate() + 1);
    }

    // Build ICS file
    const calName = escapeICS(`לוח ראות — ${userName}`);
    const ics = [
      'BEGIN:VCALENDAR',
      'VERSION:2.0',
      'PRODID:-//Custody Calendar//HE',
      `X-WR-CALNAME:${calName}`,
      'X-WR-TIMEZONE:Asia/Jerusalem',
      'CALSCALE:GREGORIAN',
      'METHOD:PUBLISH',
      'REFRESH-INTERVAL;VALUE=DURATION:PT4H',
      'X-PUBLISHED-TTL:PT4H',
      ...events,
      'END:VCALENDAR',
    ].join('\r\n');

    return new Response(ics, {
      headers: {
        'Content-Type': 'text/calendar; charset=utf-8',
        'Content-Disposition': `attachment; filename="custody-${user}.ics"`,
        'Access-Control-Allow-Origin': '*',
        'Cache-Control': 'no-cache, max-age=0',
      }
    });

  } catch (err: any) {
    return new Response(JSON.stringify({ error: err.message }), {
      status: 500,
      headers: { 'Content-Type': 'application/json' }
    });
  }
});
