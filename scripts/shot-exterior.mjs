// Captures the exterior sign from the real guest camera. Needs `npm run dev`.
import { chromium } from 'playwright-core';
const browser = await chromium.launch({ channel: 'msedge' });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
await page.goto('http://localhost:5173');
await page.waitForTimeout(2500);
await page.screenshot({ path: 'shots/part1-exterior-start.png' });
await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight * 0.45));
await page.waitForTimeout(2500);
await page.screenshot({ path: 'shots/part1-exterior-mid.png' });
await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight * 0.6));
await page.waitForTimeout(2500);
await page.screenshot({ path: 'shots/part1-exterior-near.png' });
await browser.close();
