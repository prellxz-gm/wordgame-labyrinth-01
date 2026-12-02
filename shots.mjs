// shots.mjs — captures the three dossier screenshots at 1024x640 JPEG.
// Run: node shots.mjs   (expects game/ served on http://localhost:8123)
import { createRequire } from 'node:module';
import { mkdirSync, statSync } from 'node:fs';
const require = createRequire(import.meta.url);
const { chromium } = require('/home/hatch/workspace/tools/makefun-tools/node_modules/playwright');

const SHELL = '/home/hatch/.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell';
const BASE = 'http://localhost:8123';
const SHOTS = [
  { name: '1-start.jpg', query: '?shot=start&seed=1' },
  { name: '2-play.jpg', query: '?shot=play&seed=1' },
  { name: '3-end.jpg', query: '?shot=end&seed=1' },
];

mkdirSync('screenshots', { recursive: true });
const browser = await chromium.launch({ executablePath: SHELL, args: ['--no-sandbox'] });
const page = await browser.newPage({ viewport: { width: 1024, height: 640 } });
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
for (const shot of SHOTS) {
  await page.goto(BASE + '/index.html' + shot.query, { waitUntil: 'networkidle' });
  await page.waitForTimeout(400);
  await page.screenshot({ path: `screenshots/${shot.name}`, type: 'jpeg', quality: 80 });
  const bytes = statSync(`screenshots/${shot.name}`).size;
  console.log(shot.name, bytes, 'bytes', bytes <= 262144 ? 'OK' : 'OVER 256 KiB!');
}
console.log(errors.length ? 'ERRORS: ' + errors.join(' | ') : 'no console errors');
await browser.close();
