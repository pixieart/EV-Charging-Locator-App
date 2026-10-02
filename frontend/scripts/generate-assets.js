// Generates the placeholder icon and splash assets required by Expo and Google
// Play. Uses jimp-compact, which ships with Expo's asset tooling, so no extra
// dependency is added.
//
// Run from frontend/:  node scripts/generate-assets.js
//
// These are functional placeholders in the app's brand colours. Replace them
// with designed artwork before a real store submission.

const fs = require("fs");
const path = require("path");
const Jimp = require("jimp-compact");

const ASSETS_DIR = path.join(__dirname, "..", "assets");

// Brand palette, matching the login screen.
const BRAND_DARK = 0x0e2a22ff; // deep green background
const BRAND_GREEN = 0x16814eff; // action green
const WHITE = 0xffffffff;

const sizes = {
  "icon.png": 1024,
  "adaptive-icon.png": 1024,
  "splash.png": 1284,
  "favicon.png": 48,
};

// Draw a rounded-rect panel with a simple lightning bolt, the app's mark.
function drawBolt(image, size) {
  const cx = size / 2;
  const cy = size / 2;
  const unit = size / 100;

  // Lightning bolt as a filled polygon, defined in 0-100 space then scaled.
  const points = [
    [58, 18],
    [38, 54],
    [50, 54],
    [42, 82],
    [64, 44],
    [52, 44],
  ].map(([x, y]) => [cx + (x - 50) * unit, cy + (y - 50) * unit]);

  // Fill the polygon using a scanline test.
  const xs = points.map((p) => p[0]);
  const ys = points.map((p) => p[1]);
  const minY = Math.max(0, Math.floor(Math.min(...ys)));
  const maxY = Math.min(size - 1, Math.ceil(Math.max(...ys)));

  function inside(px, py) {
    let hit = false;
    for (let i = 0, j = points.length - 1; i < points.length; j = i, i += 1) {
      const [xi, yi] = points[i];
      const [xj, yj] = points[j];
      if (
        yi > py !== yj > py &&
        px < ((xj - xi) * (py - yi)) / (yj - yi) + xi
      ) {
        hit = !hit;
      }
    }
    return hit;
  }

  for (let y = minY; y <= maxY; y += 1) {
    for (
      let x = Math.floor(Math.min(...xs));
      x <= Math.ceil(Math.max(...xs));
      x += 1
    ) {
      if (x >= 0 && x < size && inside(x + 0.5, y + 0.5)) {
        image.setPixelColor(WHITE, x, y);
      }
    }
  }
}

async function makeIcon(filename, size, { transparent = false } = {}) {
  const image = new Jimp(size, size, transparent ? 0x00000000 : BRAND_DARK);

  // Inner rounded panel in the action green, so the mark reads at small sizes.
  if (!transparent) {
    const inset = Math.round(size * 0.18);
    const radius = Math.round(size * 0.12);
    for (let y = inset; y < size - inset; y += 1) {
      for (let x = inset; x < size - inset; x += 1) {
        const dx = Math.min(x - inset, size - inset - 1 - x);
        const dy = Math.min(y - inset, size - inset - 1 - y);
        if (dx >= 0 && dy >= 0) {
          const cornerCut =
            dx < radius &&
            dy < radius &&
            (radius - dx) ** 2 + (radius - dy) ** 2 > radius ** 2;
          if (!cornerCut) image.setPixelColor(BRAND_GREEN, x, y);
        }
      }
    }
  }

  // Adaptive icons must keep the mark within the safe zone, so it is drawn
  // smaller on a transparent background.
  if (transparent) {
    const layer = new Jimp(size, size, 0x00000000);
    drawBolt(layer, Math.round(size * 0.55));
    const offset = Math.round((size - layer.bitmap.width) / 2);
    image.composite(layer, offset, offset);
  } else {
    drawBolt(image, size);
  }

  await image.writeAsync(path.join(ASSETS_DIR, filename));
  console.log(`wrote ${filename} (${size}x${size})`);
}

async function makeSplash(size) {
  // Expo centres the splash image on the background colour set in app.config.js,
  // so this is a transparent PNG holding just the mark.
  const image = new Jimp(size, size, 0x00000000);
  const mark = new Jimp(
    Math.round(size * 0.32),
    Math.round(size * 0.32),
    BRAND_DARK,
  );
  drawBolt(mark, Math.round(size * 0.32));
  image.composite(
    mark,
    Math.round((size - mark.bitmap.width) / 2),
    Math.round((size - mark.bitmap.height) / 2),
  );
  await image.writeAsync(path.join(ASSETS_DIR, "splash.png"));
  console.log(`wrote splash.png (${size}x${size})`);
}

async function main() {
  fs.mkdirSync(ASSETS_DIR, { recursive: true });
  await makeIcon("icon.png", sizes["icon.png"]);
  await makeIcon("adaptive-icon.png", sizes["adaptive-icon.png"], {
    transparent: true,
  });
  await makeIcon("favicon.png", sizes["favicon.png"]);
  await makeSplash(sizes["splash.png"]);
  console.log(
    "\nDone. Replace these placeholders with designed artwork before publishing.",
  );
}

main().catch((error) => {
  console.error("Asset generation failed:", error.message);
  process.exit(1);
});
