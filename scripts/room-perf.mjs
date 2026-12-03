// Measures all cached room scenes without changing guest data. Usage: node scripts/room-perf.mjs <label> [mobile]
// Needs `npm run dev`; output is written to ignored shots/.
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
page.on('pageerror', (error) => errors.push(error.message));
page.on('console', (message) => message.type() === 'error' && !/404/.test(message.text()) && errors.push(message.text()));
await page.goto('http://localhost:5173');
await page.waitForTimeout(1600);
const rooms = {};
for (const room of [101, 102, 103, 201, 202, 203, 301, 302, 303, 401, 402, 403]) {
  await page.evaluate(({ number, mobileView }) => {
    const h = window.__hotel;
    h.sequence.stage = 'inRoom';
    h.world.group.visible = false;
    h.reception.group.visible = false;
    h.elevator.group.visible = false;
    h.landing.group.visible = false;
    h.engine.scene.fog = null;
    h.engine.setMinFov(64);
    h.engine.setSideInset(mobileView ? 0 : 580);
    const placement = h.rooms.show(number);
    h.engine.camera.position.copy(placement.pos);
    h.engine.camera.lookAt(placement.look);
  }, { number: room, mobileView: mobile });
  await page.waitForTimeout(550);
  rooms[room] = await page.evaluate(async () => {
    const renderer = window.__hotel.engine.renderer;
    const start = performance.now();
    let frames = 0;
    await new Promise((resolve) => {
      const tick = () => {
        frames++;
        if (performance.now() - start >= 1600) resolve();
        else requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    });
    const elapsed = performance.now() - start;
    return {
      calls: renderer.info.render.calls,
      triangles: renderer.info.render.triangles,
      geometries: renderer.info.memory.geometries,
      textures: renderer.info.memory.textures,
      programs: renderer.info.programs?.length ?? 0,
      pixelRatio: renderer.getPixelRatio(),
      fps: Math.round((frames * 1000) / elapsed),
    };
  });
  console.log(room, JSON.stringify(rooms[room]));
}
mkdirSync('shots', { recursive: true });
writeFileSync(`shots/room-perf-${label}${mobile ? '-mobile' : ''}.json`, JSON.stringify({ label, mobile, rooms, errors }, null, 2));
if (errors.length) console.log('errors', errors);
await browser.close();
