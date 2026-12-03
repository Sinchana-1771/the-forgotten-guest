// Captures Part 1 from the real guest camera. Usage: node scripts/part1-capture.mjs [mobile]
// Needs `npm run dev`; output is written to ignored shots/.
import { chromium } from 'playwright-core';

const mobile = process.argv.includes('mobile');
const tag = mobile ? 'mobile' : 'desktop';
const browser = await chromium.launch({ channel: 'msedge' });
const context = await browser.newContext(
  mobile
    ? { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true }
    : { viewport: { width: 1280, height: 720 } },
);
const page = await context.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
page.on('console', (m) => m.type() === 'error' && !/404/.test(m.text()) && errors.push(m.text()));
const stage = () => page.evaluate(() => window.__hotel.sequence.stage);
const waitStage = async (wanted, timeout = 50000) => {
  const start = Date.now();
  while (Date.now() - start < timeout) {
    if ((await stage()) === wanted) return;
    await page.waitForTimeout(100);
  }
  throw new Error(`Timed out waiting for ${wanted}; stage=${await stage()}`);
};
const waitApparition = async (timeout = 12000) => {
  const start = Date.now();
  while (Date.now() - start < timeout) {
    if (await page.evaluate(() => window.__hotel.landing.apparitionState.visible)) return;
    await page.waitForTimeout(80);
  }
  throw new Error('Apparition did not become visible');
};
const project = (expr) => page.evaluate((source) => {
  const h = window.__hotel;
  const value = new Function('h', `return ${source}`)(h);
  const world = value.isVector3 ? value : value.getWorldPosition(new h.THREE.Vector3());
  const p = world.clone().project(h.engine.camera);
  const r = document.getElementById('stage').getBoundingClientRect();
  return { x: r.left + (p.x * .5 + .5) * r.width, y: r.top + (-p.y * .5 + .5) * r.height };
}, expr);
const shot = (name) => page.screenshot({ path: `shots/part1-${tag}-${name}.png` });

await page.goto('http://localhost:5173');
await page.waitForTimeout(1800);
await shot('exterior');
await page.evaluate(() => scrollTo(0, document.body.scrollHeight));
await page.waitForTimeout(6500);
const bell = await project('h.reception.bell');
if (mobile) await page.touchscreen.tap(bell.x, bell.y); else await page.mouse.click(bell.x, bell.y);
for (let i = 0; i < 3; i++) { await page.waitForTimeout(140); await page.click('#dialogue-options button:first-child'); }
await waitStage('elevatorReady');
await shot('elevator');
await page.click('#panel-open');
await page.waitForSelector('#floor-panel:not([hidden])');
await page.waitForTimeout(150);
await shot('panel');

for (const floor of [1, 2, 3, 4]) {
  await page.click(`.fp-floor[data-floor="${floor}"]`);
  await page.click('#floor-confirm');
  await waitStage('haunting');
  await page.waitForTimeout(750);
  await shot(`floor${floor}-early`);
  await waitApparition();
  await page.waitForTimeout(700);
  await shot(`floor${floor}-apparition`);
  await waitStage('landingReady');
  await page.waitForTimeout(300);
  await shot(`floor${floor}-final`);
  await page.click('#corridor-elevator');
  await waitStage('panelOpen');
  await page.waitForSelector('#floor-panel:not([hidden])');
}
console.log('captures complete; apparition plays:', await page.evaluate(() => window.__hotel.landing.apparitionState.plays));
console.log('browser errors:', errors);
await browser.close();
