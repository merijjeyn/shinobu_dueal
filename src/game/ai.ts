/**
 * AI opponent — a state-driven duelist.
 *
 * Notably, the AI respects INVISIBILITY: when the player is faded into their
 * element, the AI only knows the player's last seen position (refreshed when
 * the player attacks, leaves the element, or gets very close) and hunts that
 * area instead of perfectly tracking. The AI also seeks its own element when
 * hurt, gaining its own invisibility/buff.
 */

import * as THREE from 'three';
import { TUNING, type ZoneFieldAPI } from '../types';
import { EMPTY_INTENT, type Character, type Intent } from './character';

type Mode = 'approach' | 'strafe' | 'retreat' | 'seekElement' | 'hunt';

export class AIController {
  enabled = true;

  private mode: Mode = 'approach';
  private thinkTimer = 0;
  private strafeSign = 1;
  private lastSeen = new THREE.Vector3();
  private playerVisible = true;
  private attackCooldown = 0;
  private specialCooldown = 3;
  private jumpUrge = 0;
  private seekTarget: { x: number; z: number } | null = null;
  private rng: () => number;

  constructor(
    private self: Character,
    private player: Character,
    private zone: ZoneFieldAPI,
    seed = 1337
  ) {
    // tiny deterministic-ish PRNG so tests are stable when AI is enabled
    let s = seed;
    this.rng = () => {
      s = (s * 1664525 + 1013904223) >>> 0;
      return s / 0xffffffff;
    };
    this.lastSeen.copy(player.pos);
  }

  update(dt: number): Intent {
    if (!this.enabled || !this.self.alive || !this.player.alive) {
      return { ...EMPTY_INTENT };
    }

    this.attackCooldown = Math.max(0, this.attackCooldown - dt);
    this.specialCooldown = Math.max(0, this.specialCooldown - dt);
    this.thinkTimer -= dt;

    // ---- perception ----
    const distToPlayer = this.self.pos.distanceTo(this.player.pos);
    this.playerVisible =
      !this.player.invisible || this.player.attacking || distToPlayer < 3.5;
    if (this.playerVisible) this.lastSeen.copy(this.player.pos);

    if (this.thinkTimer <= 0) {
      this.thinkTimer = 0.14 + this.rng() * 0.12;
      this.decide(distToPlayer);
    }

    return this.act(dt, distToPlayer);
  }

  private decide(dist: number) {
    const self = this.self;
    const hpFrac = self.hp / TUNING.HP_MAX;

    if (!this.playerVisible) {
      this.mode = 'hunt';
      return;
    }

    // hurt and out of element -> sometimes slip into own element to heal the
    // matchup (invisibility + buff)
    if (hpFrac < 0.45 && !self.inElement && this.rng() < 0.35) {
      const spot = this.zone.findSpot(self.team === 'light');
      if (spot) {
        this.seekTarget = spot;
        this.mode = 'seekElement';
        return;
      }
    }

    if (this.mode === 'seekElement' && this.seekTarget) {
      const d = Math.hypot(self.pos.x - this.seekTarget.x, self.pos.z - this.seekTarget.z);
      if (d > 1.5 && !self.inElement) return; // keep going
      this.seekTarget = null;
    }

    if (dist > 3.2) {
      this.mode = this.rng() < 0.25 ? 'strafe' : 'approach';
    } else {
      const roll = this.rng();
      if (roll < 0.55) this.mode = 'approach'; // press in & attack
      else if (roll < 0.85) this.mode = 'strafe';
      else this.mode = 'retreat';
      if (this.rng() < 0.5) this.strafeSign *= -1;
    }

    // occasional evasive hop
    if (this.player.attacking && this.rng() < 0.3) this.jumpUrge = 1;
    else if (this.rng() < 0.06) this.jumpUrge = 1;
  }

  private act(dt: number, dist: number): Intent {
    const intent: Intent = { ...EMPTY_INTENT };
    const self = this.self;
    const target = this.playerVisible ? this.player.pos : this.lastSeen;

    const toT = new THREE.Vector3(target.x - self.pos.x, 0, target.z - self.pos.z);
    const dT = toT.length();
    if (dT > 0.01) toT.normalize();
    const side = new THREE.Vector3(-toT.z, 0, toT.x).multiplyScalar(this.strafeSign);

    switch (this.mode) {
      case 'approach':
        if (dT > 1.7) {
          intent.moveX = toT.x;
          intent.moveZ = toT.z;
        }
        break;
      case 'strafe': {
        const mix = new THREE.Vector3()
          .addScaledVector(side, 0.85)
          .addScaledVector(toT, dT > 4 ? 0.5 : 0);
        mix.normalize();
        intent.moveX = mix.x;
        intent.moveZ = mix.z;
        break;
      }
      case 'retreat':
        intent.moveX = -toT.x * 0.9 + side.x * 0.4;
        intent.moveZ = -toT.z * 0.9 + side.z * 0.4;
        break;
      case 'seekElement':
        if (this.seekTarget) {
          const s = new THREE.Vector3(
            this.seekTarget.x - self.pos.x,
            0,
            this.seekTarget.z - self.pos.z
          );
          if (s.length() > 0.5) {
            s.normalize();
            intent.moveX = s.x;
            intent.moveZ = s.z;
          }
        }
        break;
      case 'hunt': {
        // prowl toward last-seen with a wandering arc
        const wob = Math.sin(performance.now() * 0.0013) * 0.6;
        const w = new THREE.Vector3()
          .addScaledVector(toT, 1)
          .addScaledVector(side, wob);
        if (dT > 1.2) {
          w.normalize();
          intent.moveX = w.x;
          intent.moveZ = w.z;
        } else {
          // poke at the shadows
          if (this.attackCooldown <= 0 && this.rng() < 0.4) {
            intent.light = true;
            this.attackCooldown = 0.7;
          }
        }
        break;
      }
    }

    // ---- attacks (only when player is trackable & in front-ish range) ----
    if (this.playerVisible && this.player.alive && this.attackCooldown <= 0) {
      if (
        this.specialCooldown <= 0 &&
        self.stamina >= TUNING.SPECIAL_COST &&
        dist < (self.team === 'light' ? 9 : 7) &&
        this.rng() < 0.5
      ) {
        intent.special = true;
        this.specialCooldown = 6 + this.rng() * 3;
        this.attackCooldown = 1.2;
      } else if (dist < TUNING.ATTACK_RANGE_LIGHT + 0.3) {
        if (this.rng() < 0.3) {
          intent.heavy = true;
          this.attackCooldown = 1.0 + this.rng() * 0.5;
        } else {
          intent.light = true;
          this.attackCooldown = 0.45 + this.rng() * 0.4;
        }
      } else if (dist < TUNING.ATTACK_RANGE_HEAVY + 0.4 && this.rng() < 0.18) {
        intent.heavy = true;
        this.attackCooldown = 1.1 + this.rng() * 0.5;
      }
    }

    // chain the light combo when already attacking
    if (self.attacking && this.rng() < 0.7) {
      self.feedAttackIntent({ ...EMPTY_INTENT, light: true });
    }

    // ---- jumps ----
    if (this.jumpUrge > 0) {
      this.jumpUrge = 0;
      intent.jump = true;
    } else if (!self.grounded && this.rng() < 0.02) {
      // occasionally show off the air ability (double jump / air dash)
      intent.jump = true;
    }

    return intent;
  }
}
