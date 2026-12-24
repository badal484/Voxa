// Renders store/screens.html into PNGs at each store's required size:
//   pnpm --filter @voxa/web store-assets
// Google Play: phone 1080 × 1920, feature graphic 1024 × 500, icon 512 × 512.
// App Store: 6.9" iPhone 1320 × 2868 and 6.5" 1242 × 2688.
import { mkdirSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';

const require = createRequire(import.meta.url);
let chromium;
try {
  ({ chromium } = require('playwright'));
} catch {
  console.error(
    'Needs Playwright: pnpm dlx playwright install chromium (or run where it is installed)',
  );
  process.exit(1);
}

const here = (p) => fileURLToPath(new URL(p, import.meta.url));
const out = here('../store-assets/');
const page = pathToFileURL(here('../store/screens.html')).href;

// Every set is laid out 360 CSS px wide and scaled up to the store's pixel size, so text and
// the phone keep the same proportions; taller stores just get a taller phone.
const SETS = [
  { dir: 'google-play/phone', px: [1080, 1920] },
  { dir: 'app-store/iphone-6.9', px: [1320, 2868] },
  { dir: 'app-store/iphone-6.5', px: [1242, 2688] },
].map((s) => ({ ...s, w: 360, scale: s.px[0] / 360, h: s.px[1] / (s.px[0] / 360) }));

rmSync(out, { recursive: true, force: true });
const browser = await chromium.launch();
for (const set of SETS) {
  mkdirSync(out + set.dir, { recursive: true });
  const tab = await browser.newPage({
    viewport: { width: 1400, height: 1000 },
    deviceScaleFactor: set.scale,
  });
  await tab.goto(page);
  await tab.addStyleTag({ content: `.shot{--w:${set.w}px;--h:${set.h}px}` });
  await tab.evaluate(() => document.fonts.ready);
  for (const el of await tab.$$('.shot')) {
    const id = await el.getAttribute('id');
    const box = await el.evaluate((n) => {
      const r = n.getBoundingClientRect();
      return { x: r.left + scrollX, y: r.top + scrollY };
    });
    // Clip to the exact pixel size (the CSS height can be fractional).
    // A little extra height so the pixel height doesn't round down (2795 instead of 2796).
    await tab.screenshot({
      path: `${out}${set.dir}/${id}.png`,
      fullPage: true,
      clip: { x: box.x, y: box.y, width: set.w, height: set.h + 0.4 / set.scale },
    });
  }
  await tab.close();
}
mkdirSync(out + 'google-play', { recursive: true });
const one = await browser.newPage({
  viewport: { width: 1400, height: 1000 },
  deviceScaleFactor: 1,
});
await one.goto(page);
await one.evaluate(() => document.fonts.ready);
await (await one.$('#feature')).screenshot({ path: `${out}google-play/feature-graphic.png` });
await (await one.$('#icon')).screenshot({ path: `${out}google-play/icon-512.png` });
await browser.close();
console.warn(`Store assets written to ${out}`);
