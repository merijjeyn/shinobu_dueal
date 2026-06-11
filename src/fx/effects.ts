/**
 * SHADOW & LIGHT — combat & ambient effects choreography.
 *
 * Implements the EffectsAPI contract from src/types.ts on top of the pooled
 * particle engine (src/fx/particles.ts). Two particle pools:
 *   - additive: sparks, light streaks, energy flashes, motes, wisps
 *   - normal blend: dark smoke and gray-blue dust
 * plus pooled shockwave rings and vertical light pillars.
 *
 * Also owns the ambient atmosphere: golden motes drifting up inside LIT
 * zones, faint violet wisps swirling in DARKNESS — both sampled live from
 * the zone field every frame (budget-capped).
 */

import * as THREE from 'three';
import type { CreateEffects } from '../types';
import { TEAM_COLORS, TUNING } from '../types';
import {
  ParticlePool,
  RingPool,
  PillarPool,
  rand,
  randDir,
} from './particles';

// ---------------------------------------------------------------------------
// Palette (non-team colors)
// ---------------------------------------------------------------------------

const WHITE_HOT = 0xfffbe9;
const DUST_BRIGHT = 0x5d6678; // gray-blue dust, fresh
const DUST_DARK = 0x23262f; //  gray-blue dust, settled
const SMOKE_VIOLET = 0x241430; // purple-black smoke, fresh
const SMOKE_BLACK = 0x07050c; //  purple-black smoke, dissolved
const GOLD = 0xffd86b;
const MOTE_GOLD = 0xffe2a0;

const RUN_DUST_INTERVAL = 1 / 12; // throttle: max ~12 spawns per second
const AMBIENT_PER_SECOND = 25; //   total ambient spawn budget

const _v = new THREE.Vector3();
const _d = new THREE.Vector3();
const _r = new THREE.Vector3();

// ---------------------------------------------------------------------------
// Factory
// ---------------------------------------------------------------------------

export const createEffects: CreateEffects = (scene, zone) => {
  const additive = new ParticlePool(scene, 5000, THREE.AdditiveBlending, 10);
  const smoke = new ParticlePool(scene, 2500, THREE.NormalBlending, 9);
  const rings = new RingPool(scene, 24);
  const pillars = new PillarPool(scene, 10);

  let time = 0;
  let lastRunDust = -Infinity;
  let ambientAcc = 0;
  let disposed = false;

  /** tiny scheduler for staggered sub-bursts */
  const pending: { t: number; fn: () => void }[] = [];
  const later = (t: number, fn: () => void): void => {
    pending.push({ t, fn });
  };

  // -------------------------------------------------------------------------
  // Shared building blocks
  // -------------------------------------------------------------------------

  /** horizontal donut of dust around `pos` (jump/land puffs) */
  const dustDonut = (
    pos: THREE.Vector3,
    count: number,
    speed: number,
    sizeStart: number,
    sizeEnd: number,
    life: number,
    alpha: number,
  ): void => {
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2 + rand(-0.3, 0.3);
      const c = Math.cos(a);
      const s = Math.sin(a);
      const sp = speed * rand(0.7, 1.3);
      smoke.spawnOne(
        pos.x + c * 0.3, pos.y + rand(0.02, 0.18), pos.z + s * 0.3,
        c * sp, rand(0.3, 1.1), s * sp,
        {
          life: life * rand(0.8, 1.25),
          sizeStart, sizeEnd,
          colorStart: DUST_BRIGHT, colorEnd: DUST_DARK,
          alphaStart: alpha, alphaEnd: 0,
          gravity: -1.6, drag: 3.2,
        },
      );
    }
  };

  /** normal-blended near-black burst — gives every additive light effect a
   *  dark silhouette component so it still reads on the blown-white lit
   *  floor (additive light alone cannot show on white) */
  const inkBurst = (pos: THREE.Vector3, count: number, speed: number, size: number, life = 0.4): void => {
    for (let i = 0; i < count; i++) {
      randDir(_r).multiplyScalar(speed * rand(0.4, 1));
      smoke.spawnOne(
        pos.x + rand(-0.12, 0.12), pos.y + rand(-0.12, 0.12), pos.z + rand(-0.12, 0.12),
        _r.x, Math.abs(_r.y) * 0.5, _r.z,
        {
          life: life * rand(0.75, 1.3),
          sizeStart: size * rand(0.7, 1.2), sizeEnd: size * 2.2,
          colorStart: 0x14101e, colorEnd: 0x0a0812,
          alphaStart: 0.5, alphaEnd: 0,
          gravity: -0.8, drag: 3.4,
        },
      );
    }
  };

  /** single big additive flash sprite */
  const flash = (
    pos: THREE.Vector3,
    size: number,
    color: THREE.ColorRepresentation,
    fade: THREE.ColorRepresentation,
    life = 0.13,
    intensity = 4,
  ): void => {
    additive.spawnOne(pos.x, pos.y, pos.z, 0, 0, 0, {
      life,
      sizeStart: size, sizeEnd: size * 0.25,
      colorStart: color, colorEnd: fade,
      alphaStart: 1, alphaEnd: 0,
      intensity,
      fadeIn: 0,
    });
  };

  // -------------------------------------------------------------------------
  // Ambient atmosphere (gold motes in light, violet wisps in darkness)
  // -------------------------------------------------------------------------

  const spawnAmbient = (): void => {
    const r = TUNING.ARENA_RADIUS * 0.97 * Math.sqrt(Math.random());
    const a = Math.random() * Math.PI * 2;
    const x = Math.cos(a) * r;
    const z = Math.sin(a) * r;
    const s = zone.sample(x, z);

    if (s > 0.6) {
      // drifting golden mote, slow upward, long life, tiny — kept subtle
      additive.spawnOne(
        x, rand(0.08, 1.5), z,
        rand(-0.12, 0.12), rand(0.25, 0.6), rand(-0.12, 0.12),
        {
          life: rand(2.6, 3.8),
          sizeStart: rand(0.04, 0.07), sizeEnd: rand(0.1, 0.16),
          colorStart: MOTE_GOLD, colorEnd: GOLD,
          alphaStart: rand(0.4, 0.6), alphaEnd: 0,
          swirl: rand(-0.9, 0.9),
          drag: 0.15,
          intensity: 2.2,
          fadeIn: 0.25,
        },
      );
    } else if (s < 0.2) {
      // faint violet wisp, slow swirl through the dark
      const da = Math.random() * Math.PI * 2;
      const sp = rand(0.2, 0.5);
      additive.spawnOne(
        x, rand(0.08, 1.2), z,
        Math.cos(da) * sp, rand(0.04, 0.18), Math.sin(da) * sp,
        {
          life: rand(2.8, 4.2),
          sizeStart: rand(0.1, 0.16), sizeEnd: rand(0.26, 0.38),
          colorStart: TEAM_COLORS.dark.fx, colorEnd: 0x32104e,
          alphaStart: rand(0.16, 0.26), alphaEnd: 0,
          swirl: rand(1.2, 2.4) * (Math.random() < 0.5 ? -1 : 1),
          intensity: 0.9,
          fadeIn: 0.3,
        },
      );
    }
    // mid-range samples consume budget without spawning — keeps the global
    // ambient rate capped at AMBIENT_PER_SECOND regardless of zone layout.
  };

  // -------------------------------------------------------------------------
  // API
  // -------------------------------------------------------------------------

  return {
    update(dt: number, _camera: THREE.Camera): void {
      if (disposed || !(dt > 0)) return;
      if (dt > 0.1) dt = 0.1;
      time += dt;

      // staggered sub-bursts
      for (let i = pending.length - 1; i >= 0; i--) {
        const p = pending[i];
        p.t -= dt;
        if (p.t <= 0) {
          pending.splice(i, 1);
          p.fn();
        }
      }

      // ambient motes & wisps (budgeted)
      ambientAcc = Math.min(ambientAcc + dt * AMBIENT_PER_SECOND, 6);
      while (ambientAcc >= 1) {
        ambientAcc -= 1;
        spawnAmbient();
      }

      additive.update(dt);
      smoke.update(dt);
      rings.update(dt);
      pillars.update(dt);
    },

    // -----------------------------------------------------------------------
    hitSpark(pos, dir, team, heavy): void {
      const C = TEAM_COLORS[team];
      _d.copy(dir);
      if (_d.lengthSq() < 1e-6) _d.set(0, 1, 0);
      _d.normalize();

      const count = Math.round(rand(10, 18)) * (heavy ? 2 : 1);
      const baseSize = heavy ? 0.32 : 0.17;
      for (let i = 0; i < count; i++) {
        const sp = rand(6, 15) * (heavy ? 1.15 : 1);
        randDir(_r).multiplyScalar(rand(0, 5.5));
        additive.spawnOne(
          pos.x + rand(-0.1, 0.1), pos.y + rand(-0.1, 0.1), pos.z + rand(-0.1, 0.1),
          _d.x * sp + _r.x, _d.y * sp + _r.y, _d.z * sp + _r.z,
          {
            life: rand(0.22, 0.45),
            sizeStart: baseSize * rand(0.7, 1.3), sizeEnd: 0.02,
            colorStart: C.fx, colorEnd: C.glow,
            gravity: -14, drag: 2.4,
            intensity: 3.2,
            fadeIn: 0,
          },
        );
      }

      // quick bright core flash + dark silhouette so it reads on lit floor
      flash(pos, heavy ? 2.1 : 1.25, WHITE_HOT, C.glow, heavy ? 0.16 : 0.11, 4.2);
      inkBurst(pos, heavy ? 10 : 5, heavy ? 5 : 3.4, heavy ? 0.3 : 0.2, 0.32);

      if (heavy) {
        rings.spawn({
          pos,
          color: C.glow,
          intensity: 2.6,
          startScale: 0.2,
          endScale: 1.7,
          life: 0.32,
          alpha: 0.9,
          normal: _d,
        });
      }
    },

    // -----------------------------------------------------------------------
    impactRing(pos, team): void {
      const C = TEAM_COLORS[team];
      _v.set(pos.x, Math.max(0.05, pos.y) + 0.04, pos.z);
      rings.spawn({
        pos: _v,
        color: C.glow,
        intensity: 2.8,
        startScale: 0.5,
        endScale: 4,
        life: 0.55,
        alpha: 0.95,
      });
      dustDonut(pos, 10, rand(2.6, 3.6), 0.3, 0.85, 0.7, 0.45);
      flash(pos, 1.4, C.fx, C.glow, 0.14, 3);
      inkBurst(pos, 8, 4.2, 0.32, 0.4);
    },

    // -----------------------------------------------------------------------
    jumpPuff(pos): void {
      dustDonut(pos, 9, rand(1.9, 2.6), 0.22, 0.6, 0.46, 0.5);
    },

    landPuff(pos, strength): void {
      const s = Math.min(1, Math.max(0, strength));
      const count = 8 + Math.round(14 * s);
      dustDonut(pos, count, 2 + 4.5 * s, 0.24 + 0.26 * s, 0.65 + 0.7 * s, 0.5 + 0.32 * s, 0.42 + 0.2 * s);
      if (s > 0.55) {
        _v.set(pos.x, pos.y + 0.05, pos.z);
        rings.spawn({
          pos: _v,
          color: 0xcfd8ee,
          intensity: 1.7,
          startScale: 0.4,
          endScale: 2.2 + 2.4 * s,
          life: 0.42,
          alpha: 0.55,
        });
      }
    },

    // -----------------------------------------------------------------------
    runDust(pos): void {
      if (time - lastRunDust < RUN_DUST_INTERVAL) return; // internal throttle
      lastRunDust = time;
      const n = Math.random() < 0.4 ? 2 : 1;
      for (let i = 0; i < n; i++) {
        smoke.spawnOne(
          pos.x + rand(-0.2, 0.2), pos.y + rand(0.02, 0.12), pos.z + rand(-0.2, 0.2),
          rand(-0.6, 0.6), rand(0.5, 1.2), rand(-0.6, 0.6),
          {
            life: rand(0.32, 0.5),
            sizeStart: 0.12, sizeEnd: 0.36,
            colorStart: DUST_BRIGHT, colorEnd: DUST_DARK,
            alphaStart: 0.34, alphaEnd: 0,
            gravity: -1, drag: 3,
          },
        );
      }
    },

    // -----------------------------------------------------------------------
    doubleJumpFlash(pos): void {
      inkBurst(pos, 6, 2.6, 0.22, 0.34);
      // radiant gold ring under the feet
      rings.spawn({
        pos,
        color: GOLD,
        intensity: 3,
        startScale: 0.25,
        endScale: 2.4,
        life: 0.45,
        alpha: 1,
      });
      // upward sparkle fountain
      for (let i = 0; i < 22; i++) {
        const a = Math.random() * Math.PI * 2;
        const hr = rand(0.2, 1.4);
        additive.spawnOne(
          pos.x + rand(-0.25, 0.25), pos.y + rand(-0.1, 0.1), pos.z + rand(-0.25, 0.25),
          Math.cos(a) * hr, rand(3.2, 7.5), Math.sin(a) * hr,
          {
            life: rand(0.5, 1.0),
            sizeStart: rand(0.1, 0.2), sizeEnd: 0.03,
            colorStart: TEAM_COLORS.light.fx, colorEnd: TEAM_COLORS.light.glow,
            gravity: -9, drag: 1.2,
            intensity: 3,
            fadeIn: 0,
          },
        );
      }
      flash(pos, 1.5, WHITE_HOT, GOLD, 0.12, 3.6);
    },

    // -----------------------------------------------------------------------
    dashTrail(pos): void {
      // elongated purple-black smoke ribbon (3-4 puffs per frame of the dash)
      const puffs = 3 + (Math.random() < 0.5 ? 1 : 0);
      for (let i = 0; i < puffs; i++) {
        randDir(_r).multiplyScalar(rand(0.05, 0.38));
        smoke.spawnOne(
          pos.x + _r.x, pos.y + _r.y * 0.6, pos.z + _r.z,
          rand(-0.7, 0.7), rand(0.1, 0.7), rand(-0.7, 0.7),
          {
            life: rand(0.42, 0.7),
            sizeStart: rand(0.26, 0.4), sizeEnd: rand(0.8, 1.05),
            colorStart: SMOKE_VIOLET, colorEnd: SMOKE_BLACK,
            alphaStart: 0.6, alphaEnd: 0,
            gravity: 0.4, drag: 2,
          },
        );
      }
      // violet sparks
      for (let i = 0; i < 3; i++) {
        randDir(_r).multiplyScalar(rand(0.6, 2));
        additive.spawnOne(
          pos.x, pos.y + rand(-0.2, 0.2), pos.z,
          _r.x, _r.y, _r.z,
          {
            life: rand(0.2, 0.36),
            sizeStart: rand(0.08, 0.15), sizeEnd: 0.02,
            colorStart: TEAM_COLORS.dark.glow, colorEnd: TEAM_COLORS.dark.fx,
            gravity: -2, drag: 1.5,
            intensity: 3,
            fadeIn: 0,
          },
        );
      }
    },

    // -----------------------------------------------------------------------
    specialLightStreak(from, to): void {
      const C = TEAM_COLORS.light;
      const dist = from.distanceTo(to);
      const n = Math.max(16, Math.min(64, Math.round(dist * 7)));
      for (let i = 0; i < n; i++) {
        const t = n > 1 ? i / (n - 1) : 0;
        _v.lerpVectors(from, to, t);
        randDir(_r).multiplyScalar(rand(0, 0.2));
        _v.add(_r);
        randDir(_r).multiplyScalar(rand(0.2, 0.9));
        additive.spawnOne(_v.x, _v.y, _v.z, _r.x, _r.y + 0.4, _r.z, {
          life: rand(0.3, 0.6),
          sizeStart: rand(0.22, 0.36), sizeEnd: 0.04,
          colorStart: WHITE_HOT, colorEnd: C.glow,
          drag: 1.2,
          intensity: 3.5,
          fadeIn: 0,
        });
      }
      // light pillar rising at the destination
      _v.set(to.x, 0, to.z);
      pillars.spawn({
        pos: _v,
        color: C.fx,
        intensity: 2.8,
        radius: 0.8,
        height: 7,
        life: 0.6,
        alpha: 0.8,
      });
      rings.spawn({
        pos: _v.clone().setY(0.05),
        color: C.fx,
        intensity: 2.6,
        startScale: 0.3,
        endScale: 2.6,
        life: 0.4,
        alpha: 0.8,
      });
    },

    specialLightBurst(pos): void {
      const C = TEAM_COLORS.light;
      // big radial explosion
      for (let i = 0; i < 48; i++) {
        randDir(_r).multiplyScalar(rand(4, 13));
        additive.spawnOne(pos.x, pos.y, pos.z, _r.x, _r.y, _r.z, {
          life: rand(0.4, 0.9),
          sizeStart: rand(0.2, 0.38), sizeEnd: 0.04,
          colorStart: C.fx, colorEnd: C.glow,
          gravity: -5, drag: 1.6,
          intensity: 3.5,
          fadeIn: 0,
        });
      }
      // one large flash sprite
      flash(pos, 3.2, WHITE_HOT, C.fx, 0.17, 5);
      // ground shockwave + tall pillar
      _v.set(pos.x, 0.05, pos.z);
      rings.spawn({
        pos: _v,
        color: C.fx,
        intensity: 3,
        startScale: 0.5,
        endScale: 5,
        life: 0.6,
        alpha: 1,
      });
      _v.setY(0);
      pillars.spawn({
        pos: _v,
        color: C.fx,
        intensity: 3,
        radius: 1.2,
        height: 9.5,
        life: 0.85,
        alpha: 0.9,
      });
      dustDonut(pos, 12, 4, 0.32, 0.95, 0.7, 0.4);
      // dark shock silhouette so the nova reads even on blown-white floor
      inkBurst(pos, 16, 6.5, 0.4, 0.5);
    },

    // -----------------------------------------------------------------------
    specialDarkVanish(pos): void {
      const C = TEAM_COLORS.dark;
      // imploding smoke shell — spawned out in a shell, velocities aim inward
      for (let i = 0; i < 26; i++) {
        randDir(_d);
        const r = rand(1.4, 2.3);
        const sp = r / 0.32;
        smoke.spawnOne(
          pos.x + _d.x * r, pos.y + Math.abs(_d.y) * r * 0.7 + 0.1, pos.z + _d.z * r,
          -_d.x * sp, -Math.abs(_d.y) * sp * 0.7, -_d.z * sp,
          {
            life: rand(0.28, 0.42),
            sizeStart: 0.55, sizeEnd: 0.12,
            colorStart: SMOKE_VIOLET, colorEnd: SMOKE_BLACK,
            alphaStart: 0.65, alphaEnd: 0.05,
            fadeIn: 0.1,
          },
        );
      }
      // imploding violet embers
      for (let i = 0; i < 12; i++) {
        randDir(_d);
        const r = rand(1.5, 2.1);
        const sp = r / 0.28;
        additive.spawnOne(
          pos.x + _d.x * r, pos.y + _d.y * r, pos.z + _d.z * r,
          -_d.x * sp, -_d.y * sp, -_d.z * sp,
          {
            life: rand(0.24, 0.32),
            sizeStart: 0.16, sizeEnd: 0.03,
            colorStart: C.glow, colorEnd: C.fx,
            intensity: 3,
            fadeIn: 0,
          },
        );
      }
      // collapsing ring
      _v.set(pos.x, 0.05, pos.z);
      rings.spawn({
        pos: _v,
        color: C.glow,
        intensity: 2.5,
        startScale: 2.6,
        endScale: 0.15,
        life: 0.35,
        alpha: 0.85,
      });
      // tiny violet snap once the implosion converges
      const at = pos.clone();
      later(0.3, () => flash(at, 1.1, C.glow, C.fx, 0.1, 3.4));
    },

    specialDarkStrike(pos): void {
      const C = TEAM_COLORS.dark;
      // violent flattened slash burst of violet sparks
      for (let i = 0; i < 30; i++) {
        randDir(_r);
        _r.y *= 0.4;
        _r.normalize().multiplyScalar(rand(7, 16));
        additive.spawnOne(pos.x, pos.y, pos.z, _r.x, _r.y, _r.z, {
          life: rand(0.2, 0.42),
          sizeStart: rand(0.18, 0.3), sizeEnd: 0.03,
          colorStart: C.glow, colorEnd: C.fx,
          gravity: -8, drag: 2.2,
          intensity: 3.4,
          fadeIn: 0,
        });
      }
      // black smoke shock
      for (let i = 0; i < 14; i++) {
        randDir(_r).multiplyScalar(rand(2.5, 6));
        smoke.spawnOne(pos.x, pos.y, pos.z, _r.x, _r.y * 0.6, _r.z, {
          life: rand(0.4, 0.65),
          sizeStart: 0.34, sizeEnd: 1.0,
          colorStart: SMOKE_VIOLET, colorEnd: SMOKE_BLACK,
          alphaStart: 0.6, alphaEnd: 0,
          gravity: 0.5, drag: 3,
        });
      }
      flash(pos, 2.4, C.glow, C.fx, 0.12, 4);
      _v.set(pos.x, Math.max(0.05, pos.y - 0.8), pos.z);
      rings.spawn({
        pos: _v,
        color: C.glow,
        intensity: 2.6,
        startScale: 0.3,
        endScale: 2.8,
        life: 0.36,
        alpha: 0.9,
      });
    },

    // -----------------------------------------------------------------------
    koBurst(pos, team): void {
      const C = TEAM_COLORS[team];
      // ~80 particles: bright team energy + trailing smoke
      for (let i = 0; i < 56; i++) {
        randDir(_r).multiplyScalar(rand(3, 15));
        additive.spawnOne(pos.x, pos.y, pos.z, _r.x, _r.y, _r.z, {
          life: rand(0.7, 1.5),
          sizeStart: rand(0.22, 0.42), sizeEnd: 0.04,
          colorStart: C.fx, colorEnd: C.glow,
          gravity: -7, drag: 1.3,
          intensity: 3.5,
          fadeIn: 0,
        });
      }
      const smokeStart = team === 'dark' ? SMOKE_VIOLET : DUST_BRIGHT;
      const smokeEnd = team === 'dark' ? SMOKE_BLACK : DUST_DARK;
      for (let i = 0; i < 24; i++) {
        randDir(_r).multiplyScalar(rand(1.5, 6));
        smoke.spawnOne(pos.x, pos.y, pos.z, _r.x, Math.abs(_r.y) * 0.7, _r.z, {
          life: rand(0.7, 1.2),
          sizeStart: 0.4, sizeEnd: 1.3,
          colorStart: smokeStart, colorEnd: smokeEnd,
          alphaStart: 0.55, alphaEnd: 0,
          gravity: 0.6, drag: 2.2,
        });
      }
      // double shockwave ring
      _v.set(pos.x, 0.05, pos.z);
      rings.spawn({
        pos: _v,
        color: C.glow,
        intensity: 3,
        startScale: 0.5,
        endScale: 6.5,
        life: 0.7,
        alpha: 1,
      });
      const ringPos = _v.clone();
      const ringColor = C.fx;
      later(0.12, () => {
        rings.spawn({
          pos: ringPos,
          color: ringColor,
          intensity: 2.6,
          startScale: 0.3,
          endScale: 4.5,
          life: 0.6,
          alpha: 0.75,
        });
      });
      // towering pillar + huge flash
      _v.setY(0);
      pillars.spawn({
        pos: _v,
        color: C.glow,
        intensity: 3,
        radius: 1.5,
        height: 13,
        life: 1.2,
        alpha: 0.95,
      });
      flash(pos, 4.5, WHITE_HOT, C.fx, 0.2, 5);
      const at = pos.clone();
      later(0.08, () => flash(at, 3, C.fx, C.glow, 0.22, 4));
    },

    // -----------------------------------------------------------------------
    dispose(): void {
      if (disposed) return;
      disposed = true;
      pending.length = 0;
      additive.dispose();
      smoke.dispose();
      rings.dispose();
      pillars.dispose();
    },
  };
};
