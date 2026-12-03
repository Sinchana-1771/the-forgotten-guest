// Atmosphere/audio lifecycle checks through a real room revisit. Needs `npm run dev`.
import { chromium } from 'playwright-core';

const browser = await chromium.launch({ channel: 'msedge' });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const results = [];
const errors = [];
const check = (name, ok, detail = '') => {
  results.push(Boolean(ok));
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  ${detail}` : ''}`);
};
page.on('pageerror', (error) => errors.push(error.message));
page.on('console', (message) => message.type() === 'error' && !/404/.test(message.text()) && errors.push(message.text()));
const stage = () => page.evaluate(() => window.__hotel.sequence.stage);
const waitStage = async (wanted, timeout = 50000) => {
  const start = Date.now();
  while (Date.now() - start < timeout) {
    if ((await stage()) === wanted) return true;
    await page.waitForTimeout(100);
  }
  return false;
};
const project = (expr) => page.evaluate((source) => {
  const h = window.__hotel;
  const value = new Function('h', `return ${source}`)(h);
  const world = value.isVector3 ? value : value.getWorldPosition(new h.THREE.Vector3());
  const p = world.clone().project(h.engine.camera);
  const rect = document.getElementById('stage').getBoundingClientRect();
  return { x: rect.left + (p.x * .5 + .5) * rect.width, y: rect.top + (-p.y * .5 + .5) * rect.height };
}, expr);
const state = () => page.evaluate(() => ({
  audio: window.__hotel.Audio.debug(),
  rooms: window.__hotel.rooms.debug(),
  geometries: window.__hotel.engine.renderer.info.memory.geometries,
  textures: window.__hotel.engine.renderer.info.memory.textures,
}));

await page.goto('http://localhost:5173');
await page.waitForTimeout(900);
check('sound control starts enabled', await page.$eval('#btn-mute', (button) => button.textContent.includes('on') && button.getAttribute('aria-pressed') === 'false'));
let current = await state();
check('opening scene is prepared but browser-locked', current.audio.scene === 'exterior' && !current.audio.muted && !current.audio.unlocked && current.audio.context === 'not-created', JSON.stringify(current.audio));
await page.keyboard.press('Tab');
await page.waitForTimeout(150);
current = await state();
check('first interaction starts exterior music and ambience', current.audio.musicActive && current.audio.ambientActive && current.audio.musicStarts === 1 && current.audio.scene === 'exterior', JSON.stringify(current.audio));
check('audible mix uses limiter-safe recording gain', current.audio.masterGain > 0.85 && !current.audio.failure, JSON.stringify(current.audio));

await page.evaluate(() => scrollTo(0, document.body.scrollHeight));
await page.waitForTimeout(6500);
current = await state();
check('music continues into reception without restart', current.audio.scene === 'reception' && current.audio.musicStarts === 1 && current.audio.musicActive, JSON.stringify(current.audio));
const bell = await project('h.reception.bell');
await page.mouse.click(bell.x, bell.y);
for (let i = 0; i < 3; i++) { await page.waitForTimeout(140); await page.click('#dialogue-options button:first-child'); }
check('elevator is reached', await waitStage('elevatorReady'));
current = await state();
check('music continues through elevator', current.audio.scene === 'elevator' && current.audio.musicStarts === 1 && current.audio.musicActive, JSON.stringify(current.audio));
await page.click('#panel-open');
await page.waitForSelector('#floor-panel:not([hidden])');
await page.click('.fp-floor[data-floor="1"]');
await page.click('#floor-confirm');
check('floor landing is reached', await waitStage('landingReady'));
current = await state();
check('music continues into landing', current.audio.scene === 'floor1' && current.audio.musicStarts === 1 && current.audio.musicActive, JSON.stringify(current.audio));

await page.click('#corridor-doors button:first-child');
check('room 101 opens', await waitStage('inRoom'));
await page.waitForTimeout(500);
const first = await state();
check('room-specific ambience is active', first.audio.scene === 'room' && first.audio.roomNumber === 101 && first.audio.ambientActive, JSON.stringify(first.audio));
check('room music does not restart', first.audio.musicStarts === 1 && first.audio.musicNodes === 5, JSON.stringify(first.audio));
check('only the active room animation list runs', first.rooms.activeRoom === 101 && first.rooms.activeAnimations > 0, JSON.stringify(first.rooms));

await page.click('.ru-foot .ru-btn');
check('leaving restores the landing', await waitStage('landingReady'));
const left = await state();
check('leaving stops room ambience and restores floor ambience', left.audio.scene === 'floor1' && left.audio.roomNumber === null && left.audio.musicStarts === 1, JSON.stringify(left.audio));
await page.click('#corridor-doors button:first-child');
check('room 101 revisits successfully', await waitStage('inRoom'));
await page.waitForTimeout(500);
const revisit = await state();
check('revisit reuses the cached room', revisit.rooms.builtRooms === first.rooms.builtRooms && revisit.geometries === first.geometries && revisit.textures === first.textures, `built ${first.rooms.builtRooms}->${revisit.rooms.builtRooms}, geometry ${first.geometries}->${revisit.geometries}, textures ${first.textures}->${revisit.textures}`);
check('revisit does not duplicate music or room audio', revisit.audio.musicStarts === 1 && revisit.audio.musicNodes === first.audio.musicNodes && revisit.audio.ambientNodes === first.audio.ambientNodes && revisit.audio.eventTimers === first.audio.eventTimers, JSON.stringify(revisit.audio));
check('revisit keeps one active animation list', revisit.rooms.activeRoom === 101 && revisit.rooms.activeAnimations === first.rooms.activeAnimations, JSON.stringify(revisit.rooms));
check('no browser errors', errors.length === 0, errors.join(' | '));

const passed = results.filter(Boolean).length;
console.log(`\n${passed}/${results.length} atmosphere checks passed`);
await browser.close();
if (passed !== results.length) process.exitCode = 1;
