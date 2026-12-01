import { Capacitor } from '@capacitor/core';
import { Directory, Filesystem } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';
import art from '../assets/art.webp';
import type { Birthday, Names, SharedEvent } from './api';
import { birthdaysByDay } from './birthdays';
import { type Owner, type OverrideMap, countOwners, ownerOf } from './custody';
import { type MonthRef, MONTHS_HE, WEEKDAYS_HE, monthGrid, parseKey } from './dates';
import { type HolidayPrefs, holidaysOn } from './hebrew';
import { type StripItem, dayIconMap, weekStrip } from './monthContent';

/**
 * Renders a shareable picture of one month, drawn on a canvas so it is crisp
 * and identical on every phone. Never includes "today" or personal calendars.
 */

const W = 1440;
const PAD = 56;
const FONT = '"Heebo Variable", Heebo, Arial, sans-serif';
const EMOJI_FONT = '"Noto Color Emoji", "Apple Color Emoji", "Segoe UI Emoji", sans-serif';

const C = {
  bg: '#F4F2EE',
  card: '#FFFFFF',
  ink: '#0E1734',
  ink2: '#4A5476',
  ink3: '#8B93AE',
  line: 'rgba(14,23,52,0.08)',
  navy: '#0E1734',
  navy2: '#1C2A66',
  gold: '#F5A524',
  goldInk: '#9A6000',
  goldSoft: '#FFF4DC',
  owner: {
    araz: { strong: '#3D6BF5', light: '#6F8FFF', soft: '#E9EFFF', ink: '#2447C8' },
    hila: { strong: '#F0567A', light: '#FF8AA2', soft: '#FFEAF0', ink: '#C4234C' },
  } as Record<Owner, { strong: string; light: string; soft: string; ink: string }>,
};

function font(weight: number, size: number) {
  return `${weight} ${size}px ${FONT}`;
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

/** Fit text into maxWidth, adding an ellipsis when needed. */
function fit(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string {
  if (ctx.measureText(text).width <= maxWidth) return text;
  let t = text;
  while (t.length > 1 && ctx.measureText(t + '…').width > maxWidth) t = t.slice(0, -1);
  return t + '…';
}

function loadImage(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

async function ensureFonts() {
  try {
    await Promise.all([
      document.fonts.load(font(800, 40), 'אבגדה 0123'),
      document.fonts.load(font(700, 40), 'אבגדה 0123'),
      document.fonts.load(font(500, 40), 'אבגדה 0123'),
      document.fonts.load(font(300, 40), '0123'),
    ]);
  } catch {
    /* fall back to system fonts */
  }
}

export interface ShareExtras {
  events: SharedEvent[];
  birthdays: Birthday[];
}

/**
 * The month as a poster, in the same language as the app: square tiles in the
 * parent's colour (name in every tile), the day's icons, and under each week a
 * strip with the full text. Holidays always; events/birthdays only if asked.
 */
export async function renderMonthImage(
  ref: MonthRef,
  overrides: OverrideMap,
  names: Names,
  holidayPrefs: HolidayPrefs,
  extras: ShareExtras | null = null,
): Promise<HTMLCanvasElement> {
  await ensureFonts();
  const artImg = await loadImage(art);

  const cells = monthGrid(ref);
  const weeks = Array.from({ length: cells.length / 7 }, (_, r) => cells.slice(r * 7, r * 7 + 7));
  const from = cells[0].key;
  const to = cells[cells.length - 1].key;
  const events = extras?.events ?? [];
  const bdays = birthdaysByDay(extras?.birthdays ?? [], from, to);
  const icons = dayIconMap(from, to, events, bdays, holidayPrefs);
  const strips = weeks.map((w) => weekStrip(w, events, bdays, holidayPrefs, overrides));

  const GAP = 10;
  const cellW = (W - PAD * 2 - GAP * 6) / 7;
  const tileH = Math.round(cellW * 1.08);
  const headerH = 280;
  const legendH = 120;
  const weekH = 70;
  const CHIP_H = 54;
  const CHIP_GAP = 10;

  // Pre-measure the chip rows so the canvas gets exactly the height it needs
  const measure = document.createElement('canvas').getContext('2d')!;
  measure.font = font(700, 30);
  const chipW = (it: StripItem) => {
    measure.font = font(700, 30);
    const t = measure.measureText(it.text).width;
    measure.font = font(500, 26);
    const w = measure.measureText(it.when).width;
    return Math.min(W - PAD * 2, 28 + 40 + t + 14 + w + 24);
  };
  const layouts = strips.map((items) => {
    const rows: { item: StripItem; w: number }[][] = [];
    let row: { item: StripItem; w: number }[] = [];
    let used = 0;
    for (const item of items) {
      const w = chipW(item);
      if (row.length && used + CHIP_GAP + w > W - PAD * 2) {
        rows.push(row);
        row = [];
        used = 0;
      }
      row.push({ item, w });
      used += (row.length > 1 ? CHIP_GAP : 0) + w;
    }
    if (row.length) rows.push(row);
    return rows;
  });

  const blocksH = weeks.reduce((sum, _, r) => sum + tileH + (layouts[r].length ? 14 + layouts[r].length * (CHIP_H + CHIP_GAP) : 0) + 22, 0);
  const footerH = 90;
  const H = headerH + legendH + weekH + blocksH + footerH;

  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d')!;
  ctx.direction = 'rtl';
  ctx.textBaseline = 'alphabetic';

  ctx.fillStyle = C.bg;
  ctx.fillRect(0, 0, W, H);

  // ── Header band ──────────────────────────────────────────────────────────
  const grad = ctx.createLinearGradient(0, 0, W, 0);
  grad.addColorStop(0, C.navy);
  grad.addColorStop(0.3, C.navy);
  grad.addColorStop(1, C.navy2);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, W, headerH);
  ctx.fillStyle = 'rgba(255,255,255,0.06)';
  ctx.beginPath();
  ctx.arc(W - 120, -60, 260, 0, Math.PI * 2);
  ctx.fill();
  if (artImg) {
    const ah = 220;
    const aw = (artImg.width / artImg.height) * ah;
    const ax = PAD - 10;
    const ay = (headerH - ah) / 2;
    ctx.save();
    roundRect(ctx, ax, ay, aw, ah, 36);
    ctx.clip();
    ctx.drawImage(artImg, ax, ay, aw, ah);
    ctx.restore();
  }
  ctx.textAlign = 'right';
  ctx.fillStyle = '#FFFFFF';
  ctx.font = font(800, 120);
  const monthName = MONTHS_HE[ref.m];
  ctx.fillText(monthName, W - PAD, 178);
  const mw = ctx.measureText(monthName).width;
  ctx.font = font(300, 104);
  ctx.fillStyle = 'rgba(255,255,255,0.75)';
  ctx.fillText(String(ref.y), W - PAD - mw - 28, 178);

  // ── Legend ───────────────────────────────────────────────────────────────
  const inMonth = cells.filter((c) => c.inMonth).map((c) => c.key);
  const counts = countOwners(inMonth, overrides);
  let lx = W - PAD;
  const ly = headerH + 32;
  for (const o of ['araz', 'hila'] as Owner[]) {
    const label = `${names[o]} · ${counts[o]} ימים`;
    ctx.font = font(700, 38);
    const pw = ctx.measureText(label).width + 96;
    ctx.fillStyle = C.card;
    roundRect(ctx, lx - pw, ly, pw, 66, 33);
    ctx.fill();
    ctx.fillStyle = C.owner[o].strong;
    roundRect(ctx, lx - 60, ly + 23, 36, 20, 10);
    ctx.fill();
    ctx.fillStyle = C.ink;
    ctx.textAlign = 'right';
    ctx.fillText(label, lx - 74, ly + 46);
    lx -= pw + 18;
  }

  // ── Weekday names (Sunday on the right) ─────────────────────────────────
  const colX = (i: number) => W - PAD - (cellW + GAP) * i - cellW; // left edge of column i
  ctx.font = font(700, 32);
  ctx.textAlign = 'center';
  for (let i = 0; i < 7; i++) {
    ctx.fillStyle = i >= 5 ? C.ink2 : C.ink3;
    ctx.fillText(WEEKDAYS_HE[i], colX(i) + cellW / 2, headerH + legendH + 46);
  }

  // ── Weeks: square tiles + the week's strip ─────────────────────────────
  let y = headerH + legendH + weekH;
  weeks.forEach((week, r) => {
    for (let i = 0; i < 7; i++) {
      const cell = week[i];
      const x = colX(i);
      const { d } = parseKey(cell.key);
      if (!cell.inMonth) {
        ctx.fillStyle = 'rgba(14,23,52,0.22)';
        ctx.font = font(600, 52);
        ctx.textAlign = 'right';
        ctx.fillText(String(d), x + cellW - 22, y + 70);
        continue;
      }
      const owner = ownerOf(cell.key, overrides);
      const pal = C.owner[owner];
      // glossy tile
      ctx.save();
      ctx.shadowColor = pal.strong + '55';
      ctx.shadowBlur = 24;
      ctx.shadowOffsetY = 10;
      const g = ctx.createLinearGradient(x, y, x + cellW * 0.6, y + tileH);
      g.addColorStop(0, pal.light);
      g.addColorStop(0.6, pal.strong);
      ctx.fillStyle = g;
      roundRect(ctx, x, y, cellW, tileH, 30);
      ctx.fill();
      ctx.restore();
      // a real day off: a gold ring that follows the corners (the icon marks any holiday)
      if (holidaysOn(cell.key, holidayPrefs).some((h) => h.dayOff)) {
        ctx.strokeStyle = '#FFD35C';
        ctx.lineWidth = 7;
        roundRect(ctx, x + 3.5, y + 3.5, cellW - 7, tileH - 7, 26.5);
        ctx.stroke();
      }
      // number (top-right) and name (bottom-right)
      ctx.textAlign = 'right';
      ctx.fillStyle = '#FFFFFF';
      ctx.font = font(800, 64);
      ctx.fillText(String(d), x + cellW - 22, y + 78);
      ctx.globalAlpha = 0.85;
      ctx.font = font(700, 30);
      ctx.fillText(fit(ctx, names[owner], cellW - 40), x + cellW - 22, y + tileH - 22);
      ctx.globalAlpha = 1;
      // icons (top-left, stacked), each with a soft white aura behind it
      const list = icons.get(cell.key) ?? [];
      list.slice(0, 2).forEach((ic, j) => {
        const cx = x + 38;
        const cy = y + 40 + j * 56;
        const aura = ctx.createRadialGradient(cx, cy, 0, cx, cy, 34);
        aura.addColorStop(0, 'rgba(255,255,255,0.78)');
        aura.addColorStop(0.5, 'rgba(255,255,255,0.42)');
        aura.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.fillStyle = aura;
        ctx.beginPath();
        ctx.arc(cx, cy, 34, 0, Math.PI * 2);
        ctx.fill();
        ctx.save();
        ctx.shadowColor = 'rgba(0,0,0,0.28)';
        ctx.shadowBlur = 4;
        ctx.shadowOffsetY = 2;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.font = `38px ${EMOJI_FONT}`;
        ctx.fillText(ic, cx, cy + 2);
        ctx.restore();
      });
      if (list.length > 2) {
        ctx.textAlign = 'left';
        ctx.font = font(800, 26);
        ctx.fillStyle = '#FFFFFF';
        ctx.fillText(`+${list.length - 2}`, x + 20, y + 60 + 2 * 52);
      }
    }
    y += tileH;

    // strip
    const rows = layouts[r];
    if (rows.length) {
      y += 14;
      for (const row of rows) {
        let cx = W - PAD;
        for (const { item, w } of row) {
          const accent = item.kind === 'holiday' ? C.gold : item.kind === 'birthday' ? C.owner[item.owner ?? 'araz'].strong : item.color ?? '#94A3B8';
          const bg = item.kind === 'holiday' ? C.goldSoft : item.kind === 'birthday' ? C.owner[item.owner ?? 'araz'].soft : '#FFFFFF';
          ctx.fillStyle = bg;
          roundRect(ctx, cx - w, y, w, CHIP_H, 18);
          ctx.fill();
          ctx.save();
          roundRect(ctx, cx - w, y, w, CHIP_H, 18);
          ctx.clip();
          ctx.fillStyle = accent;
          ctx.fillRect(cx - 7, y, 7, CHIP_H);
          ctx.restore();
          // icon, text, when (right to left)
          ctx.textAlign = 'right';
          ctx.font = `30px ${EMOJI_FONT}`;
          ctx.fillStyle = C.ink;
          ctx.fillText(item.icon, cx - 20, y + 38);
          ctx.font = font(500, 26);
          const whenW = ctx.measureText(item.when).width;
          ctx.font = font(700, 30);
          ctx.fillStyle = item.kind === 'holiday' ? C.goldInk : item.kind === 'birthday' ? C.owner[item.owner ?? 'araz'].ink : C.ink;
          const text = fit(ctx, item.text, w - 64 - 14 - whenW - 20);
          ctx.fillText(text, cx - 64, y + 37);
          const tw = ctx.measureText(text).width;
          ctx.font = font(500, 26);
          ctx.fillStyle = C.ink3;
          ctx.fillText(item.when, cx - 64 - tw - 14, y + 37);
          cx -= w + CHIP_GAP;
        }
        y += CHIP_H + CHIP_GAP;
      }
    }
    y += 22;
  });

  // ── Footer ───────────────────────────────────────────────────────────────
  ctx.textAlign = 'center';
  ctx.font = font(500, 28);
  ctx.fillStyle = C.ink3;
  ctx.fillText('לוח ראות', W / 2, H - 36);

  return canvas;
}

export function monthFileName(ref: MonthRef) {
  return `custody-${ref.y}-${String(ref.m + 1).padStart(2, '0')}.png`;
}

/** Opens the system share sheet (WhatsApp, Gmail, Photos…) with the image. */
export async function shareImage(dataUrl: string, ref: MonthRef): Promise<'shared' | 'cancelled' | 'downloaded'> {
  const fileName = monthFileName(ref);
  const title = `לוח ראות — ${MONTHS_HE[ref.m]} ${ref.y}`;
  try {
    if (Capacitor.isNativePlatform()) {
      const written = await Filesystem.writeFile({ path: `share/${fileName}`, data: dataUrl.split(',')[1], directory: Directory.Cache, recursive: true });
      await Share.share({ title, files: [written.uri], dialogTitle: 'שיתוף החודש' });
      return 'shared';
    }
    const blob = await (await fetch(dataUrl)).blob();
    const file = new File([blob], fileName, { type: 'image/png' });
    if (navigator.canShare?.({ files: [file] })) {
      await navigator.share({ files: [file], title });
      return 'shared';
    }
    const a = document.createElement('a');
    a.href = dataUrl;
    a.download = fileName;
    a.click();
    return 'downloaded';
  } catch (e: any) {
    const msg = String(e?.message ?? e).toLowerCase();
    if (msg.includes('cancel') || e?.name === 'AbortError') return 'cancelled';
    throw e;
  }
}
