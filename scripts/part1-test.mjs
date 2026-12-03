// Part 1 acceptance checks driven through the guest-visible journey. Needs `npm run dev`.
import { chromium } from 'playwright-core';
import { readFileSync } from 'node:fs';

const results = [];
const check = (name, ok, detail = '') => {
  results.push(Boolean(ok));
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  ${detail}` : ''}`);
};
const browser = await chromium.launch({ channel: 'msedge' });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
page.on('console', (m) => m.type() === 'error' && !/404/.test(m.text()) && errors.push(m.text()));
const stage = () => page.evaluate(() => window.__hotel.sequence.stage);
const waitStage = async (wanted, timeout = 50000) => {
  const start = Date.now();
  while (Date.now() - start < timeout) {
    if ((await stage()) === wanted) return true;
    await page.waitForTimeout(100);
  }
  return false;
};
const waitApparition = async (timeout = 12000) => {
  const start = Date.now();
  while (Date.now() - start < timeout) {
    if (await page.evaluate(() => window.__hotel.landing.apparitionState.visible)) return true;
    await page.waitForTimeout(80);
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
const floorButton = (floor) => project(`(() => { let found; h.elevator.panel.traverse(o => { if (!found && o.isMesh && o.userData.floor === ${floor} && o.geometry.type === 'CircleGeometry') found = o; }); return found; })()`);

const source = ['src/world/exterior.ts', 'src/world/textures.ts'].map((file) => readFileSync(file, 'utf8')).join('\n');
check('obsolete Grand Hotel branding is absent', !/Grand Hotel|GRAND HOTEL|makeGrandHotelSign/.test(source));
check('facade sign uses the hotel name texture', /FORGOTTEN GUEST/.test(readFileSync('src/world/textures.ts', 'utf8')) && /makeFacadeSign/.test(source));

await page.goto('http://localhost:5173');
await page.waitForTimeout(1000);
let audio = await page.evaluate(() => window.__hotel.Audio.debug());
check('sound is intended on but remains browser-locked before interaction', audio.context === 'not-created' && !audio.muted && !audio.unlocked, JSON.stringify(audio));
await page.keyboard.press('Tab');
await page.waitForTimeout(120);
audio = await page.evaluate(() => window.__hotel.Audio.debug());
check('first permitted interaction starts exterior ambience and one music layer', audio.context === 'running' && audio.unlocked && audio.musicActive && audio.musicStarts === 1 && audio.scene === 'exterior', JSON.stringify(audio));

await page.evaluate(() => scrollTo(0, document.body.scrollHeight));
await page.waitForTimeout(6500);
const bell = await project('h.reception.bell');
await page.mouse.click(bell.x, bell.y);
for (let i = 0; i < 3; i++) { await page.waitForTimeout(140); await page.click('#dialogue-options button:first-child'); }
check('journey reaches the redesigned elevator', await waitStage('elevatorReady'));
const floors = await page.evaluate(() => {
  const out = new Set();
  window.__hotel.elevator.panel.traverse((object) => { if (object.userData.floor) out.add(object.userData.floor); });
  return [...out].sort();
});
check('physical panel contains four interactive floors', JSON.stringify(floors) === '[1,2,3,4]', JSON.stringify(floors));
await page.click('#panel-open');
await page.waitForSelector('#floor-panel:not([hidden])');
await page.waitForTimeout(120);
const physical = await floorButton(1);
const cardRect = await page.$eval('#floor-panel', (element) => { const r = element.getBoundingClientRect(); return { left: r.left, right: r.right }; });
check('HTML directory does not cover physical controls', physical.x < cardRect.left || physical.x > cardRect.right, `button=${Math.round(physical.x)} card=${Math.round(cardRect.left)}..${Math.round(cardRect.right)}`);
const startX = await page.evaluate(() => { let value = 0; window.__hotel.elevator.panel.traverse((o) => { if (o.userData.floor === 1 && !o.isMesh) value = o.position.x; }); return value; });
await page.mouse.click(physical.x, physical.y);
await page.waitForTimeout(45);
const pressed = await page.evaluate(() => { let value = 0; window.__hotel.elevator.panel.traverse((o) => { if (o.userData.floor === 1 && !o.isMesh) value = o.position.x; }); return value; });
const lamp = await page.evaluate(() => { let value = 0; window.__hotel.elevator.panel.traverse((o) => { if (o.userData.floor === 1 && o.geometry?.type === 'SphereGeometry') value = o.material.emissiveIntensity; }); return value; });
await page.waitForTimeout(220);
const released = await page.evaluate(() => { let value = 0; window.__hotel.elevator.panel.traverse((o) => { if (o.userData.floor === 1 && !o.isMesh) value = o.position.x; }); return value; });
check('button depresses and releases mechanically', pressed < startX && Math.abs(released - startX) < 0.005, `${startX.toFixed(3)} -> ${pressed.toFixed(3)} -> ${released.toFixed(3)}`);
check('selected floor lamp illuminates', lamp > 3, `emissive=${lamp}`);
check('physical selection updates its accessible companion', await page.$eval('.fp-floor[data-floor="1"]', (e) => e.getAttribute('aria-checked') === 'true'));
await page.mouse.click(physical.x, physical.y);
check('second press confirms the physical selection', await waitStage('traveling', 3000));

const walls = new Set();
const ghostBehaviors = new Set();
const expectedBehavior = { 1: 'archive-weave', 2: 'forgotten-return', 3: 'unfinished-stutter', 4: 'departed-drift' };
for (const floor of [1, 2, 3, 4]) {
  if (floor > 1) {
    await page.click(`.fp-floor[data-floor="${floor}"]`);
    await page.click('#floor-confirm');
  }
  check(`floor ${floor} produces an apparition`, await waitApparition());
  const first = await page.evaluate(() => window.__hotel.landing.debug());
  await page.waitForTimeout(1200);
  const second = await page.evaluate(() => window.__hotel.landing.debug());
  ghostBehaviors.add(first.apparition.behavior);
  const distance = Math.hypot(second.apparitionX - first.apparitionX, second.apparitionZ - first.apparitionZ);
  check(`floor ${floor} uses its authored apparition path`, first.apparition.mode === 'cross' && first.apparition.behavior === expectedBehavior[floor] && distance > 0.08, `${first.apparition.behavior}: (${first.apparitionX.toFixed(2)},${first.apparitionZ.toFixed(2)}) -> (${second.apparitionX.toFixed(2)},${second.apparitionZ.toFixed(2)})`);
  check(`floor ${floor} reaches a navigable landing`, await waitStage('landingReady'));
  const debug = await page.evaluate(() => window.__hotel.landing.debug());
  walls.add(debug.wall);
  check(`floor ${floor} completes the environmental reveal`, debug.transform > 0.98, `transform=${debug.transform.toFixed(2)}`);
  check(`floor ${floor} has substantial physical dressing`, debug.dressingMeshes >= 25, `meshes=${debug.dressingMeshes}`);
  const floorAudio = await page.evaluate(() => window.__hotel.Audio.debug());
  check(`floor ${floor} owns its ambience without restarting music`, floorAudio.scene === `floor${floor}` && floorAudio.ambientActive && floorAudio.musicActive && floorAudio.musicStarts === (floor === 1 ? 1 : 2), JSON.stringify(floorAudio));
  if (floor === 1) {
    await page.click('#btn-mute');
    const muted = await page.evaluate(() => window.__hotel.Audio.debug());
    check('mute stops ambience, music and transient loops', muted.muted && !muted.ambientActive && !muted.musicActive && !muted.humActive, JSON.stringify(muted));
    await page.click('#btn-mute');
    const resumed = await page.evaluate(() => window.__hotel.Audio.debug());
    check('unmute resumes one current ambience and one music layer', !resumed.muted && resumed.scene === 'floor1' && resumed.ambientActive && resumed.musicActive && resumed.musicStarts === 2, JSON.stringify(resumed));
  }
  await page.click('#corridor-elevator');
  check(`floor ${floor} returns to the panel`, await waitStage('panelOpen'));
  await page.waitForSelector('#floor-panel:not([hidden])');
}
check('all four floors have distinct wall palettes', walls.size === 4, `unique=${walls.size}`);
check('all four floors use distinct apparition behaviors', ghostBehaviors.size === 4, `unique=${ghostBehaviors.size}`);
check('full apparition encounter played once on every floor', await page.evaluate(() => window.__hotel.landing.apparitionState.plays === 4));

// Reduced motion receives a still, readable cue and the caption remains independent of speech support.
await page.click('#btn-motion');
await page.click('.fp-floor[data-floor="1"]');
await page.click('#floor-confirm');
check('reduced-motion apparition appears', await waitApparition());
const reducedA = await page.evaluate(() => window.__hotel.landing.debug());
await page.waitForTimeout(450);
const reducedB = await page.evaluate(() => window.__hotel.landing.debug());
check('reduced motion uses a still glimpse', reducedA.apparition.mode === 'glimpse' && Math.abs(reducedB.apparitionX - reducedA.apparitionX) < 0.02, `${reducedA.apparitionX.toFixed(2)} -> ${reducedB.apparitionX.toFixed(2)}`);
check('floor voice has a visible caption fallback', await page.$eval('#caption', (e) => e.classList.contains('visible') && e.textContent.length > 20));
check('reduced-motion journey still reaches the landing', await waitStage('landingReady'));
check('corridor exposes three keyboard/touch room controls', await page.$$eval('#corridor-doors button', (buttons) => buttons.length === 3));
await page.click('#corridor-doors button:first-child');
check('room entry remains functional after Part 1 changes', await waitStage('inRoom'));
check('room routing remains data-correct', await page.$eval('.ru-head h2', (e) => e.textContent.trim().startsWith('101')));

check('no browser console or page errors', errors.length === 0, errors.join(' | '));
const passed = results.filter(Boolean).length;
console.log(`\n${passed}/${results.length} Part 1 checks passed`);
await browser.close();
if (passed !== results.length) process.exitCode = 1;
