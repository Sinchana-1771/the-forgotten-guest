// One-shot functional check for the full reception -> elevator -> landing
// flow. Prints state at each step; not a visual screenshot loop.
import { chromium } from 'playwright-core';

const browser = await chromium.launch({ channel: 'msedge' });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
page.on('console', (m) => console.log('[browser]', m.type(), m.text()));
page.on('pageerror', (e) => console.log('[pageerror]', e.message));

await page.goto('http://localhost:5173');
await page.waitForTimeout(1000);

await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
await page.waitForTimeout(7000);

const clickPoint = await page.evaluate(() => {
  const h = window.__hotel;
  const cam = h.engine.camera;
  const bell = h.reception.bell;
  const ndc = bell.position.clone().project(cam);
  const rect = document.getElementById('stage').getBoundingClientRect();
  return {
    x: rect.left + (ndc.x * 0.5 + 0.5) * rect.width,
    y: rect.top + (-ndc.y * 0.5 + 0.5) * rect.height,
  };
});
await page.mouse.click(clickPoint.x, clickPoint.y);
await page.waitForTimeout(300);
console.log('dialogue open after bell click:', await page.evaluate(() => !document.getElementById('dialogue').hidden));

// Walk the "reservation -> yes -> thank you" path.
await page.click('#dialogue-options button:nth-child(1)'); // I have a reservation.
await page.waitForTimeout(200);
await page.click('#dialogue-options button:nth-child(1)'); // Yes, please.
await page.waitForTimeout(200);
await page.click('#dialogue-options button:nth-child(1)'); // Thank you.
console.log('sequence stage right after Thank you:', await page.evaluate(() => window.__hotel.sequence.stage));

// Wait through the fade-to-black + fade-up into the elevator.
await page.waitForTimeout(3500);
console.log('sequence stage once elevator ready:', await page.evaluate(() => window.__hotel.sequence.stage));
console.log('floor panel hidden?', await page.evaluate(() => document.getElementById('floor-panel').hidden));

await page.screenshot({ path: 'shots/elevator-ready.png' });

// Select floor 2.
await page.click('#floor-panel button[data-floor="2"]');
console.log('stage right after selecting floor 2:', await page.evaluate(() => window.__hotel.sequence.stage));
await page.waitForTimeout(600); // doors mid-close
await page.screenshot({ path: 'shots/elevator-doors-closing.png' });
await page.waitForTimeout(700); // doors should be fully closed now (close tween is 1.0s)
await page.screenshot({ path: 'shots/elevator-doors-closed.png' });

await page.waitForTimeout(3500); // travel
console.log('stage after travel wait:', await page.evaluate(() => window.__hotel.sequence.stage));

await page.waitForTimeout(1500); // arrival pause + door open start
await page.screenshot({ path: 'shots/elevator-arriving.png' });

await page.waitForTimeout(2000); // door open finish + haunt start
console.log('stage mid-haunt:', await page.evaluate(() => window.__hotel.sequence.stage));
await page.screenshot({ path: 'shots/landing-haunt-early.png' });

await page.waitForTimeout(3500); // haunt completes
console.log('stage after haunt:', await page.evaluate(() => window.__hotel.sequence.stage));
console.log('room-entry hidden?', await page.evaluate(() => document.getElementById('room-entry').hidden));
console.log('room-entry text:', await page.evaluate(() => document.getElementById('room-entry').textContent));
await page.screenshot({ path: 'shots/landing-haunt-final.png' });

// Confirm the room number mapping is correct for floor 2 -> Room 202.
const roomText = await page.evaluate(() => document.getElementById('room-entry').textContent);
console.log('PASS room mapping:', roomText.includes('202'));

await browser.close();
