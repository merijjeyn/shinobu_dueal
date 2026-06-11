/**
 * Visual smoke harness: boots the game headless, walks through key states,
 * and saves screenshots to shots/. Usage: node scripts/screens.mjs
 * (expects the vite dev server already running on :5183)
 */
import { chromium } from '@playwright/test';
import { mkdirSync } from 'node:fs';

mkdirSync('shots', { recursive: true });

const browser = await chromium.launch({
  args: ['--enable-unsafe-swiftshader'],
});
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
page.on('pageerror', (e) => console.error('PAGEERROR:', e.message));
page.on('console', (m) => {
  if (m.type() === 'error') console.error('CONSOLE-ERROR:', m.text());
});

await page.goto('http://localhost:5183');
await page.waitForFunction(() => window.__APP_READY__ === true, undefined, { timeout: 30000 });
await page.waitForTimeout(2500); // let the select-screen orbit settle
await page.screenshot({ path: 'shots/01-select.png' });

await page.getByTestId('select-light').click();
await page.waitForTimeout(1200); // countdown running
await page.screenshot({ path: 'shots/02-countdown.png' });

await page.evaluate(() => window.__GAME__.skipIntro());
await page.evaluate(() => window.__GAME__.setAIEnabled(false));
await page.waitForTimeout(800);
await page.screenshot({ path: 'shots/03-fight-start.png' });

// run toward the enemy + jump for motion/particles
await page.keyboard.down('KeyW');
await page.waitForTimeout(700);
await page.keyboard.press('Space');
await page.waitForTimeout(300);
await page.keyboard.press('Space'); // double jump (light)
await page.waitForTimeout(250);
await page.screenshot({ path: 'shots/04-double-jump.png' });
await page.keyboard.up('KeyW');
await page.waitForTimeout(900);

// melee exchange
const p = await page.evaluate(() => window.__GAME__.getPlayer());
await page.evaluate(
  ({ x, z }) => window.__GAME__.teleport('enemy', x, z),
  { x: p.pos.x + Math.sin(p.facing) * 2, z: p.pos.z + Math.cos(p.facing) * 2 }
);
await page.keyboard.press('KeyJ');
await page.waitForTimeout(220);
await page.screenshot({ path: 'shots/05-hit.png' });
await page.waitForTimeout(600);

// special
await page.keyboard.press('KeyL');
await page.waitForTimeout(550);
await page.screenshot({ path: 'shots/06-special-light.png' });
await page.waitForTimeout(1200);

// invisibility: stand in light as the light ninja
await page.evaluate(() => window.__GAME__.setZoneFrozen(true));
const lit = await page.evaluate(() => window.__GAME__.findSpot(true));
if (lit) {
  await page.evaluate(({ x, z }) => window.__GAME__.teleport('player', x, z), lit);
  await page.waitForTimeout(1100);
  await page.screenshot({ path: 'shots/07-invisible-in-light.png' });
}
await page.evaluate(() => window.__GAME__.setZoneFrozen(false));

// KO
const p2 = await page.evaluate(() => window.__GAME__.getPlayer());
await page.evaluate(
  ({ x, z }) => window.__GAME__.teleport('enemy', x, z),
  { x: p2.pos.x + Math.sin(p2.facing) * 1.8, z: p2.pos.z + Math.cos(p2.facing) * 1.8 }
);
await page.evaluate(() => window.__GAME__.setHP('enemy', 1));
await page.keyboard.press('KeyJ');
await page.waitForTimeout(500);
await page.screenshot({ path: 'shots/08-ko.png' });
await page.waitForTimeout(2200);
await page.screenshot({ path: 'shots/09-ko-screen.png' });

// dark ninja quick look
await page.evaluate(() => window.__GAME__.toMenu());
await page.waitForTimeout(400);
await page.getByTestId('select-dark').click();
await page.waitForTimeout(300);
await page.evaluate(() => {
  window.__GAME__.skipIntro();
  window.__GAME__.setAIEnabled(false);
});
await page.waitForTimeout(600);
await page.keyboard.down('KeyW');
await page.keyboard.press('Space');
await page.waitForTimeout(280);
await page.keyboard.press('Space'); // air dash
await page.waitForTimeout(180);
await page.screenshot({ path: 'shots/10-dark-airdash.png' });
await page.keyboard.up('KeyW');
await page.keyboard.press('KeyL'); // void step
await page.waitForTimeout(700);
await page.screenshot({ path: 'shots/11-dark-special.png' });

await browser.close();
console.log('screenshots written to shots/');
