/**
 * E2E — Shadow & Light. Drives the real game through the select screen,
 * movement, jumps (double jump / air dash), combat, stamina, the
 * light/dark invisibility + buff mechanics, and the KO/rematch flow,
 * using real keyboard events plus the window.__GAME__ debug surface.
 */

import { test, expect, type Page } from '@playwright/test';

declare global {
  interface Window {
    __APP_READY__: boolean;
    __maxY: number;
    __tracker: ReturnType<typeof setInterval>;
  }
}

const pageErrors: string[] = [];

async function boot(page: Page) {
  page.on('pageerror', (err) => pageErrors.push(String(err)));
  await page.goto('/');
  await page.waitForFunction(() => window.__APP_READY__ === true, undefined, { timeout: 30_000 });
}

/** select a fighter, skip countdown, disable AI for determinism */
async function startFight(page: Page, team: 'light' | 'dark', aiEnabled = false) {
  await boot(page);
  await page.getByTestId(`select-${team}`).click();
  await page.waitForFunction(() => window.__GAME__.getPhase() === 'countdown');
  await page.evaluate((on) => window.__GAME__.setAIEnabled(on), aiEnabled);
  await page.evaluate(() => window.__GAME__.skipIntro());
  await page.waitForFunction(() => window.__GAME__.getPhase() === 'fight');
}

const snap = async (page: Page, who: 'player' | 'enemy' = 'player') => {
  const s = await page.evaluate(
    (w) => (w === 'player' ? window.__GAME__.getPlayer() : window.__GAME__.getEnemy()),
    who
  );
  if (!s) throw new Error(`no ${who} snapshot — fighters not spawned`);
  return s;
};

test.beforeEach(() => {
  pageErrors.length = 0;
});

test.afterEach(() => {
  expect(pageErrors, `uncaught page errors: ${pageErrors.join('\n')}`).toHaveLength(0);
});

// ---------------------------------------------------------------------------

test('boots, renders WebGL canvas, shows character select', async ({ page }) => {
  await boot(page);
  await expect(page.locator('#app-canvas')).toBeVisible();
  const hasGL = await page.evaluate(() => {
    const c = document.getElementById('app-canvas') as HTMLCanvasElement;
    return !!(c.getContext('webgl2') || c.getContext('webgl'));
  });
  expect(hasGL).toBe(true);
  await expect(page.getByTestId('select-light')).toBeVisible();
  await expect(page.getByTestId('select-dark')).toBeVisible();
});

test('selecting a ninja starts countdown then the fight with full HUD', async ({ page }) => {
  await boot(page);
  await page.getByTestId('select-light').click();
  await page.waitForFunction(() => window.__GAME__.getPhase() === 'countdown');
  await expect(page.getByTestId('banner')).toBeVisible();
  // countdown runs 3-2-1-FIGHT on its own
  await page.waitForFunction(() => window.__GAME__.getPhase() === 'fight', undefined, { timeout: 10_000 });
  await expect(page.getByTestId('hud-root')).toBeVisible();
  expect(await page.getByTestId('hp-p1').getAttribute('data-hp')).toBe('100');
  expect(await page.getByTestId('hp-p2').getAttribute('data-hp')).toBe('100');
  const p = await snap(page);
  expect(p.team).toBe('light');
  const e = await snap(page, 'enemy');
  expect(e.team).toBe('dark');
});

test('WASD moves the player', async ({ page }) => {
  await startFight(page, 'light');
  const before = await snap(page);
  await page.keyboard.down('KeyW');
  await page.waitForTimeout(600);
  await page.keyboard.up('KeyW');
  const after = await snap(page);
  const moved = Math.hypot(after.pos.x - before.pos.x, after.pos.z - before.pos.z);
  expect(moved).toBeGreaterThan(1.5);
});

test('light ninja can DOUBLE JUMP higher than a single jump', async ({ page }) => {
  await startFight(page, 'light');

  const trackMaxY = () =>
    page.evaluate(() => {
      window.__maxY = 0;
      window.__tracker = setInterval(() => {
        window.__maxY = Math.max(window.__maxY, window.__GAME__.getPlayer()!.pos.y);
      }, 25);
    });
  const stopTrack = async () => {
    await page.evaluate(() => clearInterval(window.__tracker));
    return page.evaluate(() => window.__maxY);
  };

  // single jump apex
  await trackMaxY();
  await page.keyboard.press('Space');
  await page.waitForTimeout(1400);
  const singleApex = await stopTrack();

  await page.waitForFunction(() => window.__GAME__.getPlayer()!.grounded);

  // double jump apex
  await trackMaxY();
  await page.keyboard.press('Space');
  await page.waitForTimeout(380);
  await page.keyboard.press('Space');
  await page.waitForTimeout(1700);
  const doubleApex = await stopTrack();

  expect(singleApex).toBeGreaterThan(1.5);
  expect(doubleApex).toBeGreaterThan(singleApex + 1.0);
});

test('dark ninja AIR DASHES instead of double jumping', async ({ page }) => {
  await startFight(page, 'dark');
  const before = await snap(page);
  await page.keyboard.down('KeyW');
  await page.keyboard.press('Space');
  await page.waitForTimeout(300);
  await page.keyboard.press('Space'); // second press in air = dash
  // catch the dash pose quickly
  const sawDash = await page
    .waitForFunction(() => window.__GAME__.getPlayer()!.currentClip === 'airDash', undefined, { timeout: 800 })
    .then(() => true)
    .catch(() => false);
  await page.waitForTimeout(250);
  await page.keyboard.up('KeyW');
  const after = await snap(page);
  expect(sawDash).toBe(true);
  const horizontal = Math.hypot(after.pos.x - before.pos.x, after.pos.z - before.pos.z);
  expect(horizontal).toBeGreaterThan(3); // dash covers ground fast
  // and the dark ninja must NOT gain double-jump height
  const y = await page.evaluate(() => window.__GAME__.getPlayer()!.pos.y);
  expect(y).toBeLessThan(4);
});

test('light attack combo damages the enemy', async ({ page }) => {
  await startFight(page, 'light');
  // park the enemy right in front of the player
  const p = await snap(page);
  await page.evaluate(
    ({ x, z }) => window.__GAME__.teleport('enemy', x, z),
    { x: p.pos.x + 1.8, z: p.pos.z }
  );
  await page.keyboard.press('KeyJ');
  await page.waitForFunction(() => window.__GAME__.getEnemy()!.hp < 100, undefined, { timeout: 2000 });
  const e = await snap(page, 'enemy');
  expect(e.hp).toBeLessThanOrEqual(94); // first combo hit = 6
});

test('Solar Rend (light special) actually damages the enemy at practical range', async ({ page }) => {
  await startFight(page, 'light');
  const p = await snap(page);
  // a mid-range gap the dash must close (regression: it used to overshoot)
  await page.evaluate(
    ({ x, z }) => window.__GAME__.teleport('enemy', x, z),
    { x: p.pos.x + Math.sin(p.facing) * 4.5, z: p.pos.z + Math.cos(p.facing) * 4.5 }
  );
  await page.keyboard.press('KeyL');
  await page.waitForFunction(() => window.__GAME__.getEnemy()!.hp < 100, undefined, { timeout: 2500 });
  const e = await snap(page, 'enemy');
  expect(100 - e.hp).toBeGreaterThanOrEqual(20); // special hits for 24
});

test('Void Step (dark special) lands all three rends', async ({ page }) => {
  await startFight(page, 'dark');
  await page.evaluate(() => window.__GAME__.setZoneFrozen(true));
  // fight in LIGHT so Kage has no damage buff — expected total exactly 7+7+11
  const lit = await page.evaluate(() => window.__GAME__.findSpot(true));
  const p = await snap(page);
  await page.evaluate(
    ({ x, z, fx, fz }) => {
      window.__GAME__.teleport('player', x, z);
      window.__GAME__.teleport('enemy', x + fx * 3, z + fz * 3);
    },
    { x: lit!.x, z: lit!.z, fx: Math.sin(p.facing), fz: Math.cos(p.facing) }
  );
  await page.keyboard.press('KeyL');
  // wait for the full special to play out (game time dilates under software
  // rendering, so wait on state rather than wall-clock)
  await page.waitForFunction(() => window.__GAME__.getPlayer()!.attacking, undefined, { timeout: 3000 });
  await page.waitForFunction(() => !window.__GAME__.getPlayer()!.attacking, undefined, { timeout: 15_000 });
  const e = await snap(page, 'enemy');
  expect(100 - e.hp).toBeGreaterThanOrEqual(25); // all three rends connected
  await page.evaluate(() => window.__GAME__.setZoneFrozen(false));
});

test('special eats stamina, stamina refills over time', async ({ page }) => {
  await startFight(page, 'light');
  const before = await snap(page);
  expect(before.stamina).toBeGreaterThanOrEqual(99); // starts full
  await page.keyboard.press('KeyL');
  await page.waitForFunction(() => window.__GAME__.getPlayer()!.stamina < 45, undefined, { timeout: 1500 });
  const drained = (await snap(page)).stamina;
  expect(drained).toBeLessThanOrEqual(46); // 100 - 60 = 40, plus regen until the poll fired
  await page.waitForTimeout(2500);
  const refilled = (await snap(page)).stamina;
  expect(refilled).toBeGreaterThan(drained + 20); // ~13/s baseline regen
});

test('LIGHT ninja turns INVISIBLE in light, visible in darkness (+speed buff)', async ({ page }) => {
  await startFight(page, 'light');
  await page.evaluate(() => window.__GAME__.setZoneFrozen(true));

  const lit = await page.evaluate(() => window.__GAME__.findSpot(true));
  expect(lit).not.toBeNull();
  await page.evaluate(({ x, z }) => window.__GAME__.teleport('player', x, z), lit!);
  await page.waitForFunction(() => window.__GAME__.getPlayer()!.invisible, undefined, { timeout: 3000 });
  const inLight = await snap(page);
  expect(inLight.inElement).toBe(true);
  expect(inLight.moveSpeedEffective).toBeGreaterThan(9); // 7.5 * 1.28 = 9.6

  const dark = await page.evaluate(() => window.__GAME__.findSpot(false));
  expect(dark).not.toBeNull();
  await page.evaluate(({ x, z }) => window.__GAME__.teleport('player', x, z), dark!);
  await page.waitForFunction(() => !window.__GAME__.getPlayer()!.invisible, undefined, { timeout: 3000 });
  const inDark = await snap(page);
  expect(inDark.inElement).toBe(false);
  expect(inDark.moveSpeedEffective).toBeLessThan(8); // no buff in darkness

  await page.evaluate(() => window.__GAME__.setZoneFrozen(false));
});

test('DARK ninja is invisible in darkness and hits harder there (damage buff)', async ({ page }) => {
  await startFight(page, 'dark');
  await page.evaluate(() => window.__GAME__.setZoneFrozen(true));

  const dark = await page.evaluate(() => window.__GAME__.findSpot(false));
  expect(dark).not.toBeNull();
  await page.evaluate(({ x, z }) => window.__GAME__.teleport('player', x, z), dark!);
  await page.waitForFunction(() => window.__GAME__.getPlayer()!.invisible, undefined, { timeout: 3000 });
  const p = await snap(page);
  expect(p.inElement).toBe(true);

  // park enemy in front, strike once: buffed light hit = round(6 * 1.3) = 8
  await page.evaluate(
    ({ x, z }) => window.__GAME__.teleport('enemy', x, z),
    { x: dark!.x + Math.sin(p.facing) * 1.8, z: dark!.z + Math.cos(p.facing) * 1.8 }
  );
  await page.keyboard.press('KeyJ');
  await page.waitForFunction(() => window.__GAME__.getEnemy()!.hp < 100, undefined, { timeout: 2000 });
  await page.waitForTimeout(600); // let the single swing finish (no combo input queued)
  const e = await snap(page, 'enemy');
  expect(100 - e.hp).toBeGreaterThanOrEqual(7);

  await page.evaluate(() => window.__GAME__.setZoneFrozen(false));
});

test('KO flow: banner, KO screen, rematch resets the duel', async ({ page }) => {
  await startFight(page, 'light');
  const p = await snap(page);
  await page.evaluate(
    ({ x, z }) => window.__GAME__.teleport('enemy', x, z),
    { x: p.pos.x + 1.8, z: p.pos.z }
  );
  await page.evaluate(() => window.__GAME__.setHP('enemy', 1));
  await page.keyboard.press('KeyJ');
  await page.waitForFunction(() => window.__GAME__.getPhase() === 'ko', undefined, { timeout: 3000 });
  await expect(page.getByTestId('banner')).toContainText('K.O');
  await expect(page.getByTestId('ko-screen')).toBeVisible({ timeout: 5000 });
  await page.getByTestId('rematch').click();
  await page.waitForFunction(() => window.__GAME__.getPhase() === 'countdown');
  await page.evaluate(() => window.__GAME__.skipIntro());
  const e = await snap(page, 'enemy');
  expect(e.hp).toBe(100);
  expect(e.alive).toBe(true);
});

test('AI opponent actually fights', async ({ page }) => {
  await startFight(page, 'light', true); // AI ON
  const enemyStart = await snap(page, 'enemy');
  // within 25s the AI should move AND either attack or damage the player
  await page.waitForFunction(
    (sx) => {
      const e = window.__GAME__.getEnemy()!;
      const moved = Math.hypot(e.pos.x - sx.x, e.pos.z - sx.z) > 2;
      const aggression = e.attacking || window.__GAME__.getPlayer()!.hp < 100;
      return moved && aggression;
    },
    { x: enemyStart.pos.x, z: enemyStart.pos.z },
    { timeout: 25_000, polling: 100 }
  );
});
