/**
 * Shadow & Light — bootstrap. Wires engine, zone field, arena, effects, HUD,
 * SFX, input and the Game orchestrator into the render loop.
 */

import { Engine } from './core/engine';
import { Input } from './core/input';
import { Sfx } from './core/sfx';
import { ZoneField } from './zones/zoneField';
import { createArena } from './world/arena';
import { createEffects } from './fx/effects';
import { createHUD } from './ui/hud';
import { Game } from './game/game';

const canvas = document.getElementById('app-canvas') as HTMLCanvasElement;

const engine = new Engine(canvas);
const input = new Input(canvas);
const sfx = new Sfx();
const zone = new ZoneField();
const arena = createArena(engine.scene, zone);
const effects = createEffects(engine.scene, zone);
const hud = createHUD();

const game = new Game(engine.scene, engine.camera, input, zone, arena, effects, hud, sfx);

let last = performance.now();
engine.renderer.setAnimationLoop(() => {
  const now = performance.now();
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;

  game.update(dt);
  engine.render();
  input.endFrame();
});

// signal for e2e: the app booted without throwing
(window as unknown as { __APP_READY__: boolean }).__APP_READY__ = true;
