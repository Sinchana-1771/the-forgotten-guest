// End-to-end check of the four floors and twelve rooms, driven like a guest:
// click the bell, press the panel, choose a floor, click a door, use the room, come back.
// Usage: node scripts/hotel-test.mjs        (needs `npm run dev` on :5173)
import { chromium } from 'playwright-core';

const browser = await chromium.launch({ channel: 'msedge' });
const context = await browser.newContext({ viewport: { width: 1280, height: 720 } });
const page = await context.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
page.on('console', (m) => m.type() === 'error' && !/404/.test(m.text()) && errors.push(m.text()));
const results = [];
const check = (name, ok, extra = '') => {
  results.push({ name, ok });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${extra ? '  ' + extra : ''}`);
};
const stage = () => page.evaluate(() => window.__hotel.sequence.stage);
const waitStage = async (s, ms = 45000) => {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) {
    if ((await stage()) === s) return true;
    await page.waitForTimeout(150);
  }
  console.log('  timeout waiting for', s, 'now', await stage());
  return false;
};
const shot = (n) => page.screenshot({ path: `shots/hotel-${n}.png` });
const project = (expr) =>
  page.evaluate((e) => {
    const h = window.__hotel;
    const v = new Function('h', `return ${e}`)(h);
    const p = (v.isVector3 ? v : v.getWorldPosition(new h.THREE.Vector3())).clone().project(h.engine.camera);
    const r = document.getElementById('stage').getBoundingClientRect();
    return { x: r.left + (p.x * 0.5 + 0.5) * r.width, y: r.top + (-p.y * 0.5 + 0.5) * r.height, z: p.z };
  }, expr);
const today = new Date().toLocaleDateString('en-CA');

await page.goto('http://localhost:5173');
await page.waitForTimeout(1000);
await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
await page.waitForTimeout(6500);
const bell = await project('h.reception.bell');
await page.mouse.click(bell.x, bell.y);
await page.waitForTimeout(300);
for (let i = 0; i < 3; i++) {
  await page.click('#dialogue-options button:nth-child(1)');
  await page.waitForTimeout(150);
}
check('elevator ready', await waitStage('elevatorReady'));
await page.waitForTimeout(500);

async function chooseFloor(n) {
  const panel = await project('h.elevator.panel');
  await page.mouse.click(panel.x, panel.y);
  await waitStage('panelOpen');
  await page.waitForSelector('#floor-panel:not([hidden])');
  await page.waitForTimeout(300);
  const cards = await page.$$eval('.fp-floor', (els) => els.map((e) => ({ name: e.querySelector('.fp-name').textContent, quote: e.querySelector('.fp-quote').textContent, purpose: e.querySelector('.fp-purpose').textContent })));
  if (n === 1) {
    check('panel lists 4 floors with name, line and purpose', cards.length === 4 && cards.every((c) => c.name && c.quote && c.purpose), JSON.stringify(cards.map((c) => c.name)));
    await shot('panel');
  }
  check(`confirm disabled before choosing (floor ${n})`, await page.$eval('#floor-confirm', (b) => b.disabled));
  await page.click(`.fp-floor[data-floor="${n}"]`);
  check(`floor ${n} marked selected`, (await page.$eval(`.fp-floor[data-floor="${n}"]`, (b) => b.getAttribute('aria-checked'))) === 'true');
  await page.click('#floor-confirm');
  check(`arrived corridor floor ${n}`, await waitStage('landingReady'));
  await page.waitForTimeout(400);
  await shot(`corridor-${n}`);
}

async function enterRoom(slot, floor) {
  const door = await project(`h.landing.doorCentre(${slot})`);
  const onScreen = door.x > 0 && door.x < 1280 && door.y > 0 && door.y < 720 && door.z < 1;
  check(`door ${floor * 100 + slot} visible from the landing`, onScreen, `(${Math.round(door.x)},${Math.round(door.y)})`);
  await page.mouse.click(door.x, door.y);
  const ok = await waitStage('inRoom');
  await page.waitForTimeout(700);
  const head = await page.$eval('.ru-head h2', (e) => e.textContent.trim()).catch(() => '');
  check(`door ${floor * 100 + slot} opens room ${floor * 100 + slot}`, ok && head.startsWith(String(floor * 100 + slot)), head);
  await shot(`room-${floor * 100 + slot}`);
}
async function leaveRoom() {
  await page.click('.ru-foot .ru-btn');
  check('left room to corridor', await waitStage('landingReady'));
}
const body = () => page.$eval('#room-ui', (e) => e.innerText);
// A save is finished when the room panel has re-rendered with its result; typing before that would be wiped by the re-render.
const settled = (re) => page.waitForFunction((src) => new RegExp(src).test(document.getElementById('room-ui').innerText), re.source, { timeout: 10000 });

const fill101 = async (title, extra = {}) => {
  await page.fill('input[name=title]', title);
  if (extra.description !== undefined) await page.fill('textarea[name=description]', extra.description);
  if (extra.url !== undefined) await page.fill('input[name=url]', extra.url);
  if (extra.why !== undefined) await page.fill('textarea[name=why]', extra.why);
  if (extra.next !== undefined) await page.fill('textarea[name=next]', extra.next);
  await page.fill('input[name=returnOn]', extra.returnOn ?? today);
  await page.click('.ru-form button[type=submit]');
  await page.waitForTimeout(600);
};

/* ------------------------------------------------ Floor 1 */
await chooseFloor(1);
await enterRoom(1, 1);
// Validation and failure handling keep what was typed.
await page.fill('textarea[name=description]', 'Kept despite the missing title.');
await page.click('.ru-form button[type=submit]');
await page.waitForTimeout(200);
check('a missing title is refused and the typed text is kept', /needs a title/.test(await body()) && (await page.inputValue('textarea[name=description]')) === 'Kept despite the missing title.');
await page.fill('input[name=title]', 'Bad link');
await page.fill('input[name=url]', 'javascript:alert(1)');
await page.click('.ru-form button[type=submit]');
await page.waitForTimeout(500);
check('a script link is refused', /web address/.test(await body()));
await page.fill('input[name=url]', '');
await page.fill('input[name=returnOn]', '2001-01-01');
await page.evaluate(() => (document.querySelector('input[name=returnOn]').min = ''));
await page.click('.ru-form button[type=submit]');
await page.waitForTimeout(300);
check('a past return date is refused', /cannot be in the past/.test(await body()));
await page.fill('textarea[name=description]', '');
await page.fill('input[name=title]', '');
await fill101('Learn the cello', { description: 'Start with Bach suite one.', url: 'cellolessons.example/start', why: 'I loved the sound of it.', next: 'Rent an instrument.', returnOn: today });
check('check-in shows a receipt', /RECEIVED/.test(await body()) && /Learn the cello/.test(await body()));
await shot('101-receipt');
await page.click('.ru-actions .ru-btn');
await fill101('Cello repair notes', { description: 'Cello maintenance, new strings and Bach suite practice.', returnOn: today });
check('a second entry is received', /RECEIVED/.test(await body()));
await page.click('.ru-actions .ru-btn');
const later = await page.evaluate(() => { const d = new Date(); d.setDate(d.getDate() + 30); return d.toLocaleDateString('en-CA'); });
await fill101('Sourdough starter', { why: 'Bread on Sundays.', returnOn: later });
check('an entry with only a title and a date is accepted', /RECEIVED/.test(await body()));
await leaveRoom();

await enterRoom(2, 1);
check('registry lists the three entries from the database', /Learn the cello/.test(await body()) && /Cello repair notes/.test(await body()) && /Sourdough starter/.test(await body()));
await page.fill('input[name=q]', 'repair');
await page.waitForTimeout(150);
check('registry search narrows the list', (await page.$$('.ru-card')).length === 1);
await page.fill('input[name=q]', '');
await page.selectOption('select[aria-label="Filter by status"]', 'continuing');
check('status filter shows nothing continuing yet', (await page.$$('.ru-card')).length === 0);
await page.selectOption('select[aria-label="Filter by status"]', 'active');
await page.click('.ru-card:has-text("Learn the cello")');
await page.click('text=Amend…');
await page.fill('input[name=title]', 'Learn the cello properly');
await page.click('.ru-form button[type=submit]');
await page.waitForTimeout(500);
check('amending keeps status and return date', /Learn the cello properly/.test(await body()) && /Waiting/.test(await body()));
await shot('102-detail');
await leaveRoom();

await enterRoom(3, 1);
await page.click('[aria-label^="Drawer 1"]');
await page.waitForTimeout(150);
check('cabinet drawer opens to the recorded reason', /I loved the sound of it/.test(await body()));
check('reasons are not grouped with too few recorded', /waiting for more recorded reasons/.test(await body()));
await page.click('text=Open the entry');
check('the drawer opens the original entry', /Learn the cello properly/.test(await body()) && /Rent an instrument/.test(await body()));
await leaveRoom();

/* ------------------------------------------------ Floor 2 */
await page.click('#corridor-elevator');
await waitStage('panelOpen');
await page.waitForSelector('#floor-panel:not([hidden])');
await page.click('.fp-floor[data-floor="2"]');
await page.click('#floor-confirm');
check('arrived floor 2', await waitStage('landingReady'));
await enterRoom(1, 2);
check('waiting room separates eligible from still-waiting', /Eligible now/i.test(await body()) && /Still waiting/i.test(await body()) && /Sourdough starter/.test(await body()));
await leaveRoom();

await enterRoom(2, 2);
await settled(/To the guest of the hotel|No letters/i);
const letter = await body();
check('only one letter is presented, for the earliest entry', /Learn the cello properly/.test(letter) && !/Dear/.test(letter) && /one at a time/.test(letter));
check('the letter quotes the guest and says how it was written', /Start with Bach suite one/.test(letter) && /I loved the sound of it/.test(letter) && /Written from your record alone/.test(letter));
await shot('202-letter');
await page.click('.ru-letter >> text=Continue');
await page.waitForTimeout(600);
check('Continue sends it to the workshop and the next letter can be read', /Workshop/.test(await body()));
await page.waitForTimeout(400);
check('the second due entry now has the letter', /Cello repair notes/.test(await body()));
await page.click('.ru-letter >> text=Return Later');
await page.waitForTimeout(600);
check('Return Later holds it and keeps the answered letters as artifacts', /Held\. We will write again/.test(await body()) && /Letters kept/i.test(await body()));
await page.click('.ru-kept summary');
await page.click('text=Remove this letter');
await page.waitForTimeout(500);
check('a kept letter can be removed', (await page.$$('.ru-kept')).length === 1);
await leaveRoom();

await enterRoom(3, 2);
check('echo chamber finds the evidence-backed connection and quotes it', /bach|cello|suite/i.test(await body()) && /“/.test(await body()) && /Found by comparing your words/.test(await body()));
await shot('203-echo');
await leaveRoom();

/* ------------------------------------------------ Floor 3 */
await page.click('#corridor-elevator');
await waitStage('panelOpen');
await page.waitForSelector('#floor-panel:not([hidden])');
await page.click('.fp-floor[data-floor="3"]');
await page.click('#floor-confirm');
check('arrived floor 3', await waitStage('landingReady'));
await enterRoom(1, 3);
check('workshop shows only the continued project', /Learn the cello properly/.test(await body()) && !/Sourdough/.test(await body()));
await page.click('.ru-card:has-text("Learn the cello")');
check('workshop offers the resource link', (await page.$$('.ru-link')).length === 1);
await leaveRoom();
await enterRoom(2, 3);
await page.fill('textarea[name=progress]', 'Found a teacher nearby.');
await page.click('text=Leave this note');
await settled(/Found a teacher nearby/);
await page.fill('input[name=next]', 'Book a first lesson');
await page.click('text=Record it');
await settled(/Book a first lesson/);
check('worktable keeps notes and the new next action', /Found a teacher nearby/.test(await body()) && /Book a first lesson/.test(await body()));
await shot('302-worktable');
await leaveRoom();
await enterRoom(3, 3);
await page.fill('input[name=step]', 'Email the teacher');
await page.click('text=Add step');
await settled(/Email the teacher/);
check('blueprint shows the recorded outline and the guest\'s own step', /Where it began/i.test(await body()) && /Email the teacher/.test(await body()) && /Book a first lesson/.test(await body()));
check('no assistant: no suggestions are invented', /No assistant is configured/.test(await body()));
await shot('303-blueprint');
await leaveRoom();

/* ------------------------------------------------ Floor 4 */
await page.click('#corridor-elevator');
await waitStage('panelOpen');
await page.waitForSelector('#floor-panel:not([hidden])');
await page.click('.fp-floor[data-floor="4"]');
await page.click('#floor-confirm');
check('arrived floor 4', await waitStage('landingReady'));
await enterRoom(1, 4);
check('release explains what it means', /What releasing means/i.test(await body()) && /Nothing is erased/.test(await body()));
await page.click('.ru-card:has-text("Sourdough starter")');
await page.click('text=Release…');
check('release asks for confirmation', /Release “Sourdough starter”\?/.test(await body()));
await shot('401-confirm');
await page.click('text=Not yet');
check('cancel keeps the entry', /Sourdough starter/.test(await body()));
await page.click('text=Release…');
await page.fill('textarea[name=parting]', 'Thank you for the idea.');
await page.click('.ru-confirm .danger');
await page.waitForTimeout(600);
await leaveRoom();
await enterRoom(2, 4);
check('lost and found lists the released entry', /Sourdough starter/.test(await body()));
await page.click('.ru-card:has-text("Sourdough starter")');
check('nothing recovers silently', /Recover…/.test(await body()));
await page.click('text=Recover…');
await page.click('.ru-confirm .ru-btn:has-text("Recover it")');
await page.waitForTimeout(600);
check('recovery is explicit and returns it to the register', /Returned to the register/.test(await body()));
await leaveRoom();
await enterRoom(3, 4);
check('final ledger records the release (with the parting word) and the recovery', /Sourdough starter/.test(await body()) && /Released/.test(await body()) && /Recovered/.test(await body()) && /Thank you for the idea/.test(await body()));
check('final ledger never claims completion', /does not record whether anything was finished/.test(await body()));
await shot('403-ledger');
await leaveRoom();

/* ------------------------------------------------ persistence + consistency + privacy */
const server = await page.evaluate(async () => (await (await fetch('/api/entries', { headers: { 'x-requested-with': 'forgotten-guest' } })).json()).entries.map((e) => ({ t: e.title, s: e.status })));
check('the server holds the same state every room showed', server.some((e) => e.t === 'Learn the cello properly' && e.s === 'continuing') && server.some((e) => e.t === 'Sourdough starter' && e.s === 'waiting'), JSON.stringify(server));
await page.reload();
await page.waitForTimeout(1500);
const afterReload = await page.evaluate(async () => (await (await fetch('/api/entries', { headers: { 'x-requested-with': 'forgotten-guest' } })).json()).entries.length);
check('records survive a reload (server-side persistence)', afterReload === 3);
await page.click('#btn-privacy');
await page.waitForSelector('.pv-card');
check('privacy explains what is kept, what is sent and how to erase', /What the hotel keeps/i.test(await page.$eval('.pv-card', (e) => e.innerText)) && /No assistant is configured/.test(await page.$eval('.pv-card', (e) => e.innerText)) && /Backups/.test(await page.$eval('.pv-card', (e) => e.innerText)));
await shot('privacy');
check('no page errors', errors.length === 0, errors.slice(0, 3).join(' | '));
console.log(`\n${results.filter((r) => r.ok).length}/${results.length} checks passed`);
await browser.close();
process.exit(results.every((r) => r.ok) ? 0 : 1);