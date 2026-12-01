import { Capacitor } from '@capacitor/core';
import { Directory, Filesystem } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';
import art from '../assets/art.webp';
import type { Names } from './api';
import { type Owner, type OverrideMap, countOwners, ownerOf } from './custody';
import { type MonthRef, MONTHS_HE, WEEKDAYS_HE, daysInMonth, makeKey, monthGrid, parseKey } from './dates';
import { type Holiday, type HolidayPrefs, hebrewDate, hebrewMonthSpan, holidaysOn } from './hebrew';

/**
 * Renders a clean, shareable picture of one month: the custody split and the
 * Israeli holidays only — no "today", no personal calendars, no events.
 * Drawn on a canvas so it is crisp and identical on every phone.
 */

const W = 1440;
const PAD = 56;
const FONT = '"Heebo Variable", Heebo, Arial, sans-serif';

const C = {
  bg: '#F4F6FB',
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
    araz: { strong: '#3D6BF5', soft: '#E9EFFF', ink: '#2447C8' },
    hila: { strong: '#F0567A', soft: '#FFEAF0', ink: '#C4234C' },
  } as Record<Owner, { strong: string; soft: string; ink: string }>,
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

/** Group a month's holidays into compact chips: "חנוכה 4–12", "סוכות א׳ 25". */
function holidayChips(ref: MonthRef, prefs: HolidayPrefs): { label: string; dayOff: boolean }[] {
  const out: { base: string; from: number; to: number; dayOff: boolean }[] = [];
  for (let d = 1; d <= daysInMonth(ref.y, ref.m); d++) {
    const h: Holiday | undefined = holidaysOn(makeKey(ref.y, ref.m, d), prefs)[0];
    if (!h) continue;
    const base = h.short.startsWith('חנוכה') ? 'חנוכה' : h.short;
    const last = out[out.length - 1];
    if (last && last.base === base && last.to === d - 1) {
      last.to = d;
      last.dayOff ||= h.dayOff;
    } else out.push({ base, from: d, to: d, dayOff: h.dayOff });
  }
  return out.map((g) => ({ label: `${g.base} · ${g.from === g.to ? g.from : `${g.from}–${g.to}`}`, dayOff: g.dayOff }));
}

export async function renderMonthImage(ref: MonthRef, overrides: OverrideMap, names: Names, holidayPrefs: HolidayPrefs): Promise<HTMLCanvasElement> {
  await ensureFonts();
  const artImg = await loadImage(art);

  const cells = monthGrid(ref);
  const rows = cells.length / 7;
  const cellW = (W - PAD * 2) / 7;
  const cellH = 206;
  const headerH = 300;
  const legendH = 120;
  const weekH = 76;
  const gridTop = headerH + legendH;
  const gridH = weekH + rows * cellH + 20;
  const chips = holidayChips(ref, holidayPrefs);
  const chipsH = chips.length ? 150 : 0;
  const footerH = 96;
  const H = gridTop + gridH + chipsH + footerH;

  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d')!;
  ctx.direction = 'rtl';
  ctx.textBaseline = 'alphabetic';

  // Background
  ctx.fillStyle = C.bg;
  ctx.fillRect(0, 0, W, H);

  // ── Header band ──────────────────────────────────────────────────────────
  // Darkest on the left, where the artwork sits, so its navy background blends in.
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
  ctx.beginPath();
  ctx.arc(W * 0.62, headerH + 60, 170, 0, Math.PI * 2);
  ctx.fill();

  if (artImg) {
    const ah = 236;
    const aw = (artImg.width / artImg.height) * ah;
    const ax = PAD - 10;
    const ay = (headerH - ah) / 2 + 6;
    ctx.save();
    roundRect(ctx, ax, ay, aw, ah, 36);
    ctx.clip();
    ctx.drawImage(artImg, ax, ay, aw, ah);
    ctx.restore();
  }

  ctx.textAlign = 'right';
  ctx.fillStyle = '#FFFFFF';
  ctx.font = font(800, 118);
  const monthName = MONTHS_HE[ref.m];
  ctx.fillText(monthName, W - PAD, 168);
  const mw = ctx.measureText(monthName).width;
  ctx.font = font(300, 104);
  ctx.fillStyle = 'rgba(255,255,255,0.75)';
  ctx.fillText(String(ref.y), W - PAD - mw - 28, 168);
  ctx.font = font(500, 42);
  ctx.fillStyle = 'rgba(255,255,255,0.72)';
  ctx.fillText(hebrewMonthSpan(ref), W - PAD, 236);

  // ── Legend ───────────────────────────────────────────────────────────────
  const inMonth = cells.filter((c) => c.inMonth).map((c) => c.key);
  const counts = countOwners(inMonth, overrides);
  let lx = W - PAD;
  const ly = headerH + 34;
  for (const o of ['araz', 'hila'] as Owner[]) {
    const label = `${names[o]} · ${counts[o]} ימים`;
    ctx.font = font(700, 38);
    const tw = ctx.measureText(label).width;
    const pw = tw + 96;
    ctx.fillStyle = C.card;
    roundRect(ctx, lx - pw, ly, pw, 64, 32);
    ctx.fill();
    ctx.strokeStyle = C.line;
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = C.owner[o].strong;
    roundRect(ctx, lx - 58, ly + 22, 34, 20, 10);
    ctx.fill();
    ctx.fillStyle = C.ink;
    ctx.textAlign = 'right';
    ctx.fillText(label, lx - 72, ly + 45);
    lx -= pw + 20;
  }
  if (chips.length) {
    const label = 'חג';
    ctx.font = font(700, 34);
    const pw = ctx.measureText(label).width + 84;
    ctx.fillStyle = C.goldSoft;
    roundRect(ctx, lx - pw, ly + 4, pw, 56, 28);
    ctx.fill();
    ctx.fillStyle = C.gold;
    ctx.fillRect(lx - 52, ly + 22, 26, 8);
    ctx.fillStyle = C.goldInk;
    ctx.fillText(label, lx - 64, ly + 44);
  }

  // ── Calendar card ────────────────────────────────────────────────────────
  ctx.save();
  ctx.shadowColor = 'rgba(14,23,52,0.10)';
  ctx.shadowBlur = 40;
  ctx.shadowOffsetY = 12;
  ctx.fillStyle = C.card;
  roundRect(ctx, PAD - 20, gridTop, W - (PAD - 20) * 2, gridH, 36);
  ctx.fill();
  ctx.restore();

  // Weekday headers (Sunday on the right)
  ctx.font = font(700, 30);
  ctx.textAlign = 'center';
  for (let i = 0; i < 7; i++) {
    const cx = W - PAD - cellW * i - cellW / 2;
    ctx.fillStyle = i >= 5 ? C.ink2 : C.ink3;
    ctx.fillText(WEEKDAYS_HE[i], cx, gridTop + 50);
  }

  const top0 = gridTop + weekH;
  for (let r = 0; r < rows; r++) {
    const y = top0 + r * cellH;
    for (let i = 0; i < 7; i++) {
      const cell = cells[r * 7 + i];
      if (!cell.inMonth) continue;
      const x = W - PAD - cellW * (i + 1);
      const owner = ownerOf(cell.key, overrides);
      const pal = C.owner[owner];
      const hols = holidaysOn(cell.key, holidayPrefs);
      const dayOff = hols.some((h) => h.dayOff);

      ctx.fillStyle = pal.soft;
      roundRect(ctx, x + 5, y + 5, cellW - 10, cellH - 10, 22);
      ctx.fill();
      if (dayOff) {
        ctx.save();
        roundRect(ctx, x + 5, y + 5, cellW - 10, cellH - 10, 22);
        ctx.clip();
        ctx.fillStyle = C.gold;
        ctx.fillRect(x + 5, y + 5, cellW - 10, 9);
        ctx.restore();
      }

      // Day number (top-right) and Hebrew date (top-left)
      const { d } = parseKey(cell.key);
      ctx.textAlign = 'right';
      ctx.fillStyle = pal.ink;
      ctx.font = font(800, 58);
      ctx.fillText(String(d), x + cellW - 24, y + 72);
      const heb = hebrewDate(cell.key);
      ctx.textAlign = 'left';
      ctx.fillStyle = heb.day === 'א׳' ? C.ink2 : C.ink3;
      ctx.font = heb.day === 'א׳' ? font(700, 26) : font(500, 28);
      ctx.fillText(heb.day === 'א׳' ? heb.month : heb.day, x + 22, y + 56);

      // Holiday label (up to two lines)
      const h = hols[0];
      if (h) {
        ctx.textAlign = 'right';
        ctx.fillStyle = h.kind === 'modern' || h.kind === 'roshchodesh' || h.kind === 'fast' ? C.ink2 : C.goldInk;
        ctx.font = font(700, 27);
        const maxW = cellW - 40;
        const words = h.short.split(' ');
        let line1 = '';
        let i2 = 0;
        for (; i2 < words.length; i2++) {
          const t = line1 ? `${line1} ${words[i2]}` : words[i2];
          if (ctx.measureText(t).width > maxW && line1) break;
          line1 = t;
        }
        ctx.fillText(fit(ctx, line1, maxW), x + cellW - 24, y + 114);
        if (i2 < words.length) ctx.fillText(fit(ctx, words.slice(i2).join(' '), maxW), x + cellW - 24, y + 146);
      }
    }

    // Custody ribbons: one bar per run of the same parent within the week row
    let i = 0;
    while (i < 7) {
      const cell = cells[r * 7 + i];
      if (!cell.inMonth) {
        i++;
        continue;
      }
      const owner = ownerOf(cell.key, overrides);
      let j = i;
      while (j + 1 < 7 && cells[r * 7 + j + 1].inMonth && ownerOf(cells[r * 7 + j + 1].key, overrides) === owner) j++;
      const xRight = W - PAD - cellW * i - 12;
      const xLeft = W - PAD - cellW * (j + 1) + 12;
      const by = y + cellH - 58;
      ctx.fillStyle = C.owner[owner].strong;
      roundRect(ctx, xLeft, by, xRight - xLeft, 40, 20);
      ctx.fill();
      ctx.fillStyle = '#FFFFFF';
      ctx.font = font(800, 27);
      ctx.textAlign = 'right';
      ctx.fillText(fit(ctx, names[owner], xRight - xLeft - 32), xRight - 18, by + 29);
      i = j + 1;
    }
  }

  // ── Holiday chips ────────────────────────────────────────────────────────
  let fy = gridTop + gridH + 34;
  if (chips.length) {
    ctx.textAlign = 'right';
    ctx.font = font(800, 32);
    ctx.fillStyle = C.ink2;
    ctx.fillText('חגים ומועדים החודש', W - PAD, fy + 30);
    let cx = W - PAD;
    let cy = fy + 52;
    ctx.font = font(700, 30);
    for (const c of chips) {
      const pw = ctx.measureText(c.label).width + 44;
      if (cx - pw < PAD) {
        cx = W - PAD;
        cy += 60;
        if (cy > fy + 52 + 60) break; // at most two lines
      }
      ctx.fillStyle = c.dayOff ? C.goldSoft : C.card;
      roundRect(ctx, cx - pw, cy, pw, 50, 25);
      ctx.fill();
      ctx.fillStyle = c.dayOff ? C.goldInk : C.ink2;
      ctx.fillText(c.label, cx - 22, cy + 35);
      cx -= pw + 14;
    }
    fy += chipsH;
  }

  // ── Footer ───────────────────────────────────────────────────────────────
  ctx.textAlign = 'center';
  ctx.font = font(500, 28);
  ctx.fillStyle = C.ink3;
  ctx.fillText('לוח ראות', W / 2, H - 40);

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
