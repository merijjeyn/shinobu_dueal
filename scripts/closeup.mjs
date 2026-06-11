import { chromium } from '@playwright/test';
const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
page.on('pageerror', (e) => console.error('PAGEERROR:', e.message));
await page.goto('http://localhost:5183');
await page.waitForFunction(() => window.__APP_READY__ === true);
await page.getByTestId('select-light').click();
await page.evaluate(() => { window.__GAME__.skipIntro(); window.__GAME__.setAIEnabled(false); window.__GAME__.setZoneFrozen(true); });
// park both in a dark spot so both are fully visible (light ninja visible in dark)
const dark = await page.evaluate(() => window.__GAME__.findSpot(false));
await page.evaluate(({x,z}) => { window.__GAME__.teleport('player', x, z); window.__GAME__.teleport('enemy', x+2.2, z); }, dark);
await page.waitForTimeout(1500);
await page.screenshot({ path: 'shots/closeup-idle.png', clip: { x: 340, y: 160, width: 600, height: 460 } });
// run pose
await page.keyboard.down('KeyD');
await page.waitForTimeout(450);
await page.screenshot({ path: 'shots/closeup-run.png', clip: { x: 340, y: 160, width: 600, height: 460 } });
await page.keyboard.up('KeyD');
// heavy attack pose
await page.evaluate(({x,z}) => { window.__GAME__.teleport('player', x, z); window.__GAME__.teleport('enemy', x+2.0, z); }, dark);
await page.keyboard.press('KeyK');
await page.waitForTimeout(480);
await page.screenshot({ path: 'shots/closeup-heavy.png', clip: { x: 340, y: 160, width: 600, height: 460 } });
await browser.close();
console.log('done');
