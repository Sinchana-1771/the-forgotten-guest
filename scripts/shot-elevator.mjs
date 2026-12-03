// Temporary visual check for the physical elevator panel. Needs `npm run dev`.
import { chromium } from 'playwright-core';
const browser = await chromium.launch({ channel: 'msedge' });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const stage = () => page.evaluate(() => window.__hotel.sequence.stage);
const wait = async (wanted) => {
  for (let i = 0; i < 450; i++) {
    if ((await stage()) === wanted) return;
    await page.waitForTimeout(100);
  }
  throw new Error(`timeout: ${wanted}; got ${await stage()}`);
};
const project = (expr) => page.evaluate((source) => {
  const h = window.__hotel;
  const value = new Function('h', `return ${source}`)(h);
  const world = value.isVector3 ? value : value.getWorldPosition(new h.THREE.Vector3());
  const p = world.clone().project(h.engine.camera);
  const r = document.getElementById('stage').getBoundingClientRect();
  return { x: r.left + (p.x * .5 + .5) * r.width, y: r.top + (-p.y * .5 + .5) * r.height };
}, expr);
await page.goto('http://localhost:5173');
await page.waitForTimeout(1000);
await page.evaluate(() => scrollTo(0, document.body.scrollHeight));
await page.waitForTimeout(6500);
const bell = await project('h.reception.bell');
await page.mouse.click(bell.x, bell.y);
for (let i = 0; i < 3; i++) { await page.waitForTimeout(150); await page.click('#dialogue-options button:first-child'); }
await wait('elevatorReady');
await page.screenshot({ path: 'shots/part1-elevator-ready.png' });
await page.click('#panel-open');
await wait('panelOpen');
await page.waitForSelector('#floor-panel:not([hidden])');
await page.waitForTimeout(150);
await page.screenshot({ path: 'shots/part1-elevator-panel.png' });
const button = await project(`(() => { let found; h.elevator.panel.traverse(o => { if (!found && o.isMesh && o.userData.floor === 2) found = o; }); return found; })()`);
console.log('button screen point:', button);
const hits = await page.evaluate(({ x, y }) => {
  const h = window.__hotel;
  const rect = document.getElementById('stage').getBoundingClientRect();
  const ray = new h.THREE.Raycaster();
  ray.setFromCamera(new h.THREE.Vector2(((x - rect.left) / rect.width) * 2 - 1, -((y - rect.top) / rect.height) * 2 + 1), h.engine.camera);
  return ray.intersectObject(h.elevator.panel, true).slice(0, 6).map((hit) => ({
    type: hit.object.geometry?.type,
    floor: hit.object.userData.floor,
    parentFloor: hit.object.parent?.userData.floor,
    visible: hit.object.visible,
    distance: hit.distance,
  }));
}, button);
console.log('ray hits:', hits);
await page.mouse.click(button.x, button.y);
await page.waitForTimeout(80);
await page.screenshot({ path: 'shots/part1-elevator-pressed.png' });
await page.waitForTimeout(250);
const selected = await page.$eval('.fp-floor[data-floor="2"]', (e) => e.getAttribute('aria-checked'));
console.log('physical floor 2 selected:', selected, 'stage:', await stage());
const buttonAgain = await project(`(() => { let found; h.elevator.panel.traverse(o => { if (!found && o.isMesh && o.userData.floor === 2) found = o; }); return found; })()`);
console.log('second screen point:', buttonAgain);
await page.mouse.click(buttonAgain.x, buttonAgain.y);
await page.waitForTimeout(700);
console.log('second press started journey:', await stage());
await browser.close();
