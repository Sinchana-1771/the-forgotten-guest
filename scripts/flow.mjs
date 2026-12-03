// Full journey capture: reception -> elevator -> panel -> floor -> doors -> landing -> step out.
// Usage: node scripts/flow.mjs [floor=2]
import { chromium } from 'playwright-core';
const floor = process.argv[2] || '2';
const browser = await chromium.launch({ channel: 'msedge' });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
page.on('console', (m) => ['error', 'warning'].includes(m.type()) && console.log('[browser]', m.type(), m.text()));
page.on('pageerror', (e) => console.log('[pageerror]', e.message));
await page.goto('http://localhost:5173');
await page.waitForTimeout(1000);
await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
await page.waitForTimeout(7000);
const proj = (expr) =>
  page.evaluate((e) => {
    const h = window.__hotel;
    const obj = new Function('h', `return ${e}`)(h);
    const v = obj.getWorldPosition(new h.THREE.Vector3()).project(h.engine.camera);
    const r = document.getElementById('stage').getBoundingClientRect();
    return { x: r.left + (v.x * 0.5 + 0.5) * r.width, y: r.top + (-v.y * 0.5 + 0.5) * r.height };
  }, expr);
const bell = await proj('h.reception.bell');
await page.mouse.click(bell.x, bell.y);
await page.waitForTimeout(300);
for (const i of [1, 1, 1]) {
  await page.click('#dialogue-options button:nth-child(1)');
  await page.waitForTimeout(200);
}
const shot = (n) => page.screenshot({ path: `shots/flow-${n}.png` });
await page.waitForTimeout(3600);
await shot('01-elevator-ready');
const stage = () => page.evaluate(() => window.__hotel.sequence.stage);
console.log('stage', await stage());
const panel = await proj('h.elevator.panel');
console.log('panel at', panel);
await page.mouse.click(panel.x, panel.y);
await page.waitForTimeout(1800);
console.log('stage', await stage());
await shot('02-panel-open');
await page.click(`#floor-panel button[data-floor="${floor}"]`);
await page.waitForTimeout(1500);
await shot('03-travel');
await page.waitForTimeout(3200);
await shot('04-arrived');
await page.waitForTimeout(1200);
await shot('05-doors-opening');
await page.waitForTimeout(1500);
await shot('06-doors-open');
await page.waitForTimeout(2500);
await shot('07-haunt');
await page.waitForTimeout(2500);
await shot('08-stepping');
await page.waitForTimeout(3500);
console.log('stage', await stage());
await shot('09-landing');
console.log('hint opacity', await page.evaluate(() => getComputedStyle(document.getElementById('hint')).opacity));
await browser.close();
