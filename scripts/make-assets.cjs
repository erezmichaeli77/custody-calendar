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
  // Scale the artwork down so it sits inside the adaptive-icon safe zone and
  // extend with the exact background colour of the source image.
  const inner = Math.round(size * scale);
  const pad = Math.round((size - inner) / 2);
  return sharp(SRC)
    .resize(inner, inner)
    .extend({ top: pad, bottom: size - inner - pad, left: pad, right: size - inner - pad, background: BG })
    .png()
    .toBuffer();
}

function roundedMask(size, radius) {
  return Buffer.from(`<svg width="${size}" height="${size}"><rect width="${size}" height="${size}" rx="${radius}" ry="${radius}"/></svg>`);
}

async function main() {
  for (const [d, k] of Object.entries(DENSITIES)) {
    const dir = path.join(RES, `mipmap-${d}`);
    fs.mkdirSync(dir, { recursive: true });
    const fg = Math.round(108 * k);
    await sharp(await art(fg, 0.8)).toFile(path.join(dir, 'ic_launcher_foreground.png'));
    const legacy = Math.round(48 * k);
    const base = await art(legacy, 0.98);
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
  await sharp(await art(512, 0.98)).toFile(path.join(__dirname, '..', 'public', 'icon-512.png'));
  await sharp(await art(192, 0.98)).toFile(path.join(__dirname, '..', 'public', 'icon-192.png'));
  console.log('assets generated');
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
