/**
 * Visual smoke test: opens the running dev server in a real (headless) browser,
 * scrolls through the journey, and saves screenshots to ./shots.
 *
 *   npm run dev            (in one terminal)
 *   npm run shots          (desktop 1280x720)
 *   npm run shots -- mobile
 *
 * Uses the Edge that ships with Windows, so no browser download is needed.
 * Headless Edge renders WebGL in software, so this checks correctness (does the
 * scene render, is the framing right), not real-world frame rate.
 */
import { chromium } from 'playwright-core';
import { mkdirSync } from 'node:fs';

const mobile = process.argv.includes('mobile');
const url = process.env.URL ?? 'http://localhost:5173/';
const stops = (process.env.STOPS ?? '0,0.25,0.5,0.75,1').split(',').map(Number);

mkdirSync('shots', { recursive: true });

const browser = await chromium.launch({
  channel: 'msedge',
  headless: true,
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--enable-webgl'],
});

const context = await browser.newContext(
  mobile
    ? { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true }
    : { viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 },
);
const page = await context.newPage();
page.on('console', (m) => console.log('[browser]', m.type(), m.text()));
page.on('pageerror', (e) => console.log('[pageerror]', e.message));

await page.goto(url, { waitUntil: 'load' });
await page.waitForTimeout(5000); // intro veil + shader compile

for (const p of stops) {
  await page.evaluate((progress) => {
    const max = document.documentElement.scrollHeight - window.innerHeight;
    window.scrollTo(0, max * progress);
  }, p);
  await page.waitForTimeout(7000); // let the damped camera settle (headless/swiftshader ticks slower than real time)
  const name = `shots/${mobile ? 'mobile' : 'desktop'}-${String(Math.round(p * 100)).padStart(3, '0')}.png`;
  await page.screenshot({ path: name });
  console.log('saved', name);
}

await browser.close();
