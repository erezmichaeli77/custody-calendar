/**
 * Generates the Android launcher icons and splash screens from
 * assets/icon-source.jpg (the 3D "two homes, two kids" artwork).
 *   node scripts/make-assets.cjs
 */
const fs = require('fs');
const path = require('path');
const sharp = require('sharp');

const SRC = path.join(__dirname, '..', 'assets', 'icon-source.jpg');
const RES = path.join(__dirname, '..', 'android', 'app', 'src', 'main', 'res');
const BG = '#0E1734';
const DENSITIES = { mdpi: 1, hdpi: 1.5, xhdpi: 2, xxhdpi: 3, xxxhdpi: 4 };

async function art(size, scale) {
  // Whole artwork (with its floor), scaled into a navy square — used for the splash.
  const inner = Math.round(size * scale);
  const pad = Math.round((size - inner) / 2);
  return sharp(SRC)
    .resize(inner, inner)
    .extend({ top: pad, bottom: size - inner - pad, left: pad, right: size - inner - pad, background: BG })
    .png()
    .toBuffer();
}

// Launcher icon zoom: crop in on the houses + kids (the floor falls off the
// bottom) so they fill the launcher shape. A CROP x CROP window of the 2048px
// source maps onto the whole 108dp adaptive layer, whose visible part is the
// central 72dp — so the houses span ~95% of the visible icon.
const CROP = 1900;
const CENTER = { x: 1027, y: 865 };
const PAD = 700;
async function zoomedLayer(size) {
  const padded = await sharp(SRC).extend({ top: PAD, bottom: PAD, left: PAD, right: PAD, background: BG }).toBuffer();
  return sharp(padded)
    .extract({ left: Math.round(CENTER.x + PAD - CROP / 2), top: Math.round(CENTER.y + PAD - CROP / 2), width: CROP, height: CROP })
    .resize(size, size)
    .png()
    .toBuffer();
}
/** Just the visible (central 2/3) part of the zoomed layer — for legacy/web icons. */
async function zoomedVisible(size) {
  const L = Math.round(size * 1.5);
  const full = await zoomedLayer(L);
  const off = Math.round((L - size) / 2);
  return sharp(full).extract({ left: off, top: off, width: size, height: size }).png().toBuffer();
}

function roundedMask(size, radius) {
  return Buffer.from(`<svg width="${size}" height="${size}"><rect width="${size}" height="${size}" rx="${radius}" ry="${radius}"/></svg>`);
}

async function main() {
  for (const [d, k] of Object.entries(DENSITIES)) {
    const dir = path.join(RES, `mipmap-${d}`);
    fs.mkdirSync(dir, { recursive: true });
    const fg = Math.round(108 * k);
    await sharp(await zoomedLayer(fg)).toFile(path.join(dir, 'ic_launcher_foreground.png'));
    const legacy = Math.round(48 * k);
    const base = await zoomedVisible(legacy);
    await sharp(base).composite([{ input: roundedMask(legacy, legacy * 0.22), blend: 'dest-in' }]).png().toFile(path.join(dir, 'ic_launcher.png'));
    await sharp(base).composite([{ input: roundedMask(legacy, legacy / 2), blend: 'dest-in' }]).png().toFile(path.join(dir, 'ic_launcher_round.png'));
  }

  fs.writeFileSync(
    path.join(RES, 'values', 'ic_launcher_background.xml'),
    `<?xml version="1.0" encoding="utf-8"?>\n<resources>\n    <color name="ic_launcher_background">${BG}</color>\n</resources>\n`,
  );

  // Splash screens: keep each template file's size, redraw it.
  const dirs = fs.readdirSync(RES).filter((n) => n.startsWith('drawable'));
  for (const n of dirs) {
    const file = path.join(RES, n, 'splash.png');
    if (!fs.existsSync(file)) continue;
    const { width, height } = await sharp(file).metadata();
    const side = Math.round(Math.min(width, height) * 0.62);
    const img = await sharp(SRC).resize(side, side).png().toBuffer();
    await sharp({ create: { width, height, channels: 3, background: BG } })
      .composite([{ input: img, gravity: 'center' }])
      .png()
      .toFile(file + '.tmp');
    fs.renameSync(file + '.tmp', file);
  }

  // Store / web icons
  fs.mkdirSync(path.join(__dirname, '..', 'public'), { recursive: true });
  await sharp(await zoomedVisible(512)).toFile(path.join(__dirname, '..', 'public', 'icon-512.png'));
  await sharp(await zoomedVisible(192)).toFile(path.join(__dirname, '..', 'public', 'icon-192.png'));
  // The logo as it appears on the home screen, for README / store listings.
  await sharp(await zoomedVisible(1024)).toFile(path.join(__dirname, '..', 'assets', 'app-icon-1024.png'));
  console.log('assets generated');
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
