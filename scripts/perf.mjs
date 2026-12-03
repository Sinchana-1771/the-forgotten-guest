// Measures renderer cost and sampled frame rate in the major guest-visible scenes.
// Usage: node scripts/perf.mjs <label> [mobile]    (needs `npm run dev`)
import { chromium } from 'playwright-core';
import { mkdirSync, writeFileSync } from 'node:fs';

const label = process.argv[2] || 'run';
const mobile = process.argv.includes('mobile');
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
const waitStage = async (wanted, timeout = 45000) => {
  const start = Date.now();
  while (Date.now() - start < timeout) {
    if ((await stage()) === wanted) return;
    await page.waitForTimeout(100);
  }
  throw new Error(`Timed out waiting for ${wanted}; stage=${await stage()}`);
};
const project = (expr) =>
  page.evaluate((source) => {
    const h = window.__hotel;
    const value = new Function('h', `return ${source}`)(h);
    const world = value.isVector3 ? value : value.getWorldPosition(new h.THREE.Vector3());
    const p = world.clone().project(h.engine.camera);
    const r = document.getElementById('stage').getBoundingClientRect();
    return { x: r.left + (p.x * 0.5 + 0.5) * r.width, y: r.top + (-p.y * 0.5 + 0.5) * r.height };
  }, expr);
const sample = async () => {
  await page.waitForTimeout(500);
  return page.evaluate(async () => {
    const renderer = window.__hotel.engine.renderer;
    const frames = await new Promise((resolve) => {
      let count = 0;
      const start = performance.now();
      const tick = () => {
        count++;
        if (performance.now() - start >= 2000) resolve({ count, ms: performance.now() - start });
        else requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    });
    return {
      calls: renderer.info.render.calls,
      triangles: renderer.info.render.triangles,
      geometries: renderer.info.memory.geometries,
      textures: renderer.info.memory.textures,
      programs: renderer.info.programs?.length ?? 0,
      pixelRatio: renderer.getPixelRatio(),
      fps: Math.round((frames.count * 1000) / frames.ms),
    };
  });
};
const out = { label, mobile, scenes: {}, errors };
await page.goto('http://localhost:5173');
await page.waitForTimeout(1600);
out.scenes.exterior = await sample();
await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
await page.waitForTimeout(6500);
out.scenes.reception = await sample();
const bell = await project('h.reception.bell');
await page.mouse.click(bell.x, bell.y);
for (let i = 0; i < 3; i++) {
  await page.waitForTimeout(120);
  await page.click('#dialogue-options button:first-child');
}
await waitStage('elevatorReady');
out.scenes.elevator = await sample();
for (const floor of [1, 2, 3, 4]) {
  if ((await stage()) === 'elevatorReady') {
    await page.click('#panel-open');
    await waitStage('panelOpen');
  }
  await page.waitForSelector('#floor-panel:not([hidden])');
  await page.click(`.fp-floor[data-floor="${floor}"]`);
  await page.click('#floor-confirm');
  await waitStage('landingReady');
  out.scenes[`floor${floor}`] = await sample();
  await page.click('#corridor-elevator');
  await waitStage('panelOpen');
}
mkdirSync('shots', { recursive: true });
writeFileSync(`shots/perf-${label}${mobile ? '-mobile' : ''}.json`, JSON.stringify(out, null, 2));
for (const [name, data] of Object.entries(out.scenes)) console.log(name.padEnd(10), JSON.stringify(data));
if (errors.length) console.log('errors', errors);
await browser.close();
