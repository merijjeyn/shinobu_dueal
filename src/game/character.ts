/**
 * Character — gameplay core for one ninja: movement physics, jumps
 * (double-jump for light / air-dash for dark), stamina, health, attack state
 * machine, element (light/dark) detection driving buffs + invisibility.
 */

import * as THREE from 'three';
import {
  CLIP_INFO,
  FIGHTER_NAMES,
  TUNING,
  type CharacterSnapshot,
  type ClipName,
  type EffectsAPI,
  type NinjaVisual,
  type Team,
  type ZoneFieldAPI,
} from '../types';

export interface Intent {
  /** desired world-space move direction, length <= 1 */
  moveX: number;
  moveZ: number;
  jump: boolean; // edge-triggered
  light: boolean;
  heavy: boolean;
  special: boolean;
}

export const EMPTY_INTENT: Intent = {
  moveX: 0,
  moveZ: 0,
  jump: false,
  light: false,
  heavy: false,
  special: false,
};

export type AttackKind = 'light' | 'heavy' | 'special';

interface ActiveAttack {
  kind: AttackKind;
  clip: ClipName;
  t: number;
  comboIdx: number; // for light combo 0..2
  strikesDone: number;
  comboBuffered: boolean;
  /** for specials: scripted motion data */
  dashDir?: THREE.Vector3;
  teleported?: boolean;
  startPos?: THREE.Vector3;
}

type ControlState = 'free' | 'attack' | 'hitstun' | 'knockdown' | 'dead' | 'victory';

export interface CharacterEvents {
  /** an attack strike-frame fired; the combat resolver decides if it lands */
  onStrike(self: Character, kind: AttackKind, comboIdx: number, strikeIdx: number): void;
  onSpecialStart(self: Character): void;
  onDeath(self: Character): void;
  sfx(name: string): void;
}

const LIGHT_CLIPS: ClipName[] = ['attackLight1', 'attackLight2', 'attackLight3'];

export class Character {
  readonly team: Team;
  readonly name: string;
  readonly visual: NinjaVisual;

  pos = new THREE.Vector3();
  vel = new THREE.Vector3();
  facing = 0; // yaw; 0 faces +Z
  grounded = true;

  hp: number = TUNING.HP_MAX;
  stamina: number = TUNING.STAMINA_MAX;

  state: ControlState = 'free';
  private attack: ActiveAttack | null = null;
  private hitstunTimer = 0;
  private knockdownTimer = 0;
  private invulnTimer = 0;

  // jumps
  private jumpsUsed = 0;
  private airDashUsed = false;
  private dashTimer = 0;
  private dashDir = new THREE.Vector3();

  // element
  elementBlend = 0; // smoothed 0..1
  inElement = false;

  private hurtFlash = 0;
  private landAnimTimer = 0;
  private oneShotAir: ClipName | null = null;

  /** set by Game so specials can target / teleport */
  opponent: Character | null = null;

  constructor(
    team: Team,
    visual: NinjaVisual,
    private zone: ZoneFieldAPI,
    private effects: EffectsAPI,
    private events: CharacterEvents
  ) {
    this.team = team;
    this.name = FIGHTER_NAMES[team];
    this.visual = visual;
  }

  get alive(): boolean {
    return this.hp > 0;
  }

  get invisible(): boolean {
    return this.elementBlend > 0.6;
  }

  get attacking(): boolean {
    return this.state === 'attack';
  }

  get invulnerable(): boolean {
    return this.invulnTimer > 0 || this.state === 'dead';
  }

  /** effective max ground speed including element buff */
  get moveSpeedEffective(): number {
    const buff = this.team === 'light' && this.inElement ? TUNING.BUFF_SPEED_MULT : 1;
    return TUNING.MOVE_SPEED * buff;
  }

  get damageMult(): number {
    return this.team === 'dark' && this.inElement ? TUNING.BUFF_DAMAGE_MULT : 1;
  }

  reset(x: number, z: number, facing: number) {
    this.pos.set(x, 0, z);
    this.vel.set(0, 0, 0);
    this.facing = facing;
    this.hp = TUNING.HP_MAX;
    this.stamina = TUNING.STAMINA_MAX;
    this.state = 'free';
    this.attack = null;
    this.grounded = true;
    this.jumpsUsed = 0;
    this.airDashUsed = false;
    this.dashTimer = 0;
    this.hitstunTimer = 0;
    this.knockdownTimer = 0;
    this.invulnTimer = 0;
    this.hurtFlash = 0;
    this.oneShotAir = null;
    this.visual.root.visible = true;
    this.visual.animator.play('idle', { restart: true });
    this.syncVisual(0);
  }

  update(dt: number, intent: Intent) {
    // --- element detection & buffs ---
    const sample = this.zone.sample(this.pos.x, this.pos.z);
    this.inElement =
      this.team === 'light'
        ? sample >= TUNING.LIGHT_THRESHOLD
        : sample < TUNING.LIGHT_THRESHOLD;
    const targetBlend = this.inElement && this.alive ? 1 : 0;
    const fade = 3.2;
    this.elementBlend += THREE.MathUtils.clamp(targetBlend - this.elementBlend, -fade * dt, fade * dt);

    // --- stamina regen ---
    const regenMult = this.inElement ? TUNING.BUFF_REGEN_MULT : 1;
    this.stamina = Math.min(TUNING.STAMINA_MAX, this.stamina + TUNING.STAMINA_REGEN * regenMult * dt);

    // --- timers ---
    this.invulnTimer = Math.max(0, this.invulnTimer - dt);
    this.hurtFlash = Math.max(0, this.hurtFlash - dt * 3.5);
    this.landAnimTimer = Math.max(0, this.landAnimTimer - dt);

    // --- state machine ---
    switch (this.state) {
      case 'dead':
      case 'victory':
        this.applyPhysics(dt, 0, 0);
        break;
      case 'hitstun':
        this.hitstunTimer -= dt;
        this.applyPhysics(dt, 0, 0);
        if (this.hitstunTimer <= 0) this.state = 'free';
        break;
      case 'knockdown':
        this.knockdownTimer -= dt;
        this.applyPhysics(dt, 0, 0);
        if (this.knockdownTimer <= 0) {
          this.state = 'free';
          this.invulnTimer = 0.5;
        }
        break;
      case 'attack':
        this.updateAttack(dt);
        break;
      case 'free':
        this.updateFree(dt, intent);
        break;
    }

    this.updateAnimation();
    this.syncVisual(dt);
  }

  // -------------------------------------------------------------------------
  // Free movement
  // -------------------------------------------------------------------------

  private updateFree(dt: number, intent: Intent) {
    // actions first
    if (intent.special && this.stamina >= TUNING.SPECIAL_COST && this.grounded) {
      this.startSpecial();
      return;
    }
    if (intent.light) {
      this.startAttack('light', 0);
      return;
    }
    if (intent.heavy) {
      this.startAttack('heavy', 0);
      return;
    }
    if (intent.jump) this.tryJump(intent);

    this.applyPhysics(dt, intent.moveX, intent.moveZ);

    // face movement direction
    const moveLen = Math.hypot(intent.moveX, intent.moveZ);
    if (moveLen > 0.1 && this.dashTimer <= 0) {
      const targetYaw = Math.atan2(intent.moveX, intent.moveZ);
      this.facing = dampAngle(this.facing, targetYaw, TUNING.TURN_SPEED, dt);
    }

    // run dust
    if (this.grounded && moveLen > 0.1 && this.horizSpeed() > 2) {
      this.effects.runDust(this.pos.clone());
    }
  }

  private tryJump(intent: Intent) {
    if (this.grounded) {
      this.vel.y = TUNING.JUMP_VELOCITY;
      this.grounded = false;
      this.jumpsUsed = 1;
      this.airDashUsed = false;
      this.oneShotAir = 'jumpUp';
      this.visual.animator.play('jumpUp', { restart: true });
      this.effects.jumpPuff(this.pos.clone());
      this.events.sfx('jump');
      return;
    }
    if (this.team === 'light' && this.jumpsUsed < 2) {
      // DOUBLE JUMP
      this.vel.y = TUNING.DOUBLE_JUMP_VELOCITY;
      this.jumpsUsed = 2;
      this.oneShotAir = 'doubleJump';
      this.visual.animator.play('doubleJump', { restart: true });
      this.effects.doubleJumpFlash(this.pos.clone());
      this.events.sfx('doublejump');
      return;
    }
    if (this.team === 'dark' && !this.airDashUsed) {
      // AIR DASH
      this.airDashUsed = true;
      this.dashTimer = TUNING.AIR_DASH_TIME;
      const len = Math.hypot(intent.moveX, intent.moveZ);
      if (len > 0.1) {
        this.dashDir.set(intent.moveX / len, 0, intent.moveZ / len);
      } else {
        this.dashDir.set(Math.sin(this.facing), 0, Math.cos(this.facing));
      }
      this.facing = Math.atan2(this.dashDir.x, this.dashDir.z);
      this.oneShotAir = 'airDash';
      this.visual.animator.play('airDash', { restart: true });
      this.events.sfx('dash');
    }
  }

  private applyPhysics(dt: number, moveX: number, moveZ: number) {
    if (this.dashTimer > 0) {
      // air dash overrides physics: flat, fast, no gravity
      this.dashTimer -= dt;
      this.vel.x = this.dashDir.x * TUNING.AIR_DASH_SPEED;
      this.vel.z = this.dashDir.z * TUNING.AIR_DASH_SPEED;
      this.vel.y = 0;
      this.effects.dashTrail(this.pos.clone().add(new THREE.Vector3(0, 1, 0)));
    } else {
      const speed = this.moveSpeedEffective;
      const accel = TUNING.MOVE_ACCEL * (this.grounded ? 1 : TUNING.AIR_CONTROL);
      const canSteer = this.state === 'free';
      const targetVx = canSteer ? moveX * speed : 0;
      const targetVz = canSteer ? moveZ * speed : 0;
      // in hitstun/knockdown keep momentum (knockback), only damp on ground
      if (canSteer || this.grounded) {
        const damp = canSteer ? 1 : 0.35;
        this.vel.x = moveTowards(this.vel.x, targetVx, accel * damp * dt);
        this.vel.z = moveTowards(this.vel.z, targetVz, accel * damp * dt);
      }
      this.vel.y += TUNING.GRAVITY * dt;
    }

    this.pos.addScaledVector(this.vel, dt);

    // ground
    if (this.pos.y <= 0) {
      const fallSpeed = -this.vel.y;
      this.pos.y = 0;
      this.vel.y = 0;
      if (!this.grounded) {
        this.grounded = true;
        this.jumpsUsed = 0;
        this.airDashUsed = false;
        this.dashTimer = 0;
        this.oneShotAir = null;
        this.landAnimTimer = CLIP_INFO.land.duration;
        const strength = THREE.MathUtils.clamp(fallSpeed / 22, 0.2, 1);
        this.effects.landPuff(this.pos.clone(), strength);
        if (strength > 0.7) this.effects.impactRing(this.pos.clone(), this.team);
        this.events.sfx('land');
      }
    }

    // arena bounds
    const r = Math.hypot(this.pos.x, this.pos.z);
    if (r > TUNING.ARENA_RADIUS) {
      const s = TUNING.ARENA_RADIUS / r;
      this.pos.x *= s;
      this.pos.z *= s;
    }
  }

  private horizSpeed(): number {
    return Math.hypot(this.vel.x, this.vel.z);
  }

  // -------------------------------------------------------------------------
  // Attacks
  // -------------------------------------------------------------------------

  private startAttack(kind: AttackKind, comboIdx: number) {
    const clip: ClipName =
      kind === 'heavy'
        ? 'attackHeavy'
        : kind === 'special'
          ? this.team === 'light'
            ? 'specialLight'
            : 'specialDark'
          : LIGHT_CLIPS[comboIdx];
    this.state = 'attack';
    this.attack = {
      kind,
      clip,
      t: 0,
      comboIdx,
      strikesDone: 0,
      comboBuffered: false,
    };
    // auto-face the opponent if reasonably close
    const opp = this.opponent;
    if (opp && opp.alive) {
      const dx = opp.pos.x - this.pos.x;
      const dz = opp.pos.z - this.pos.z;
      if (Math.hypot(dx, dz) < 8) this.facing = Math.atan2(dx, dz);
    }
    this.visual.animator.play(clip, { restart: true, fade: 0.06 });
    this.events.sfx(kind === 'heavy' ? 'swingHeavy' : 'swing');
  }

  private startSpecial() {
    this.stamina -= TUNING.SPECIAL_COST;
    this.startAttack('special', 0);
    const atk = this.attack!;
    atk.startPos = this.pos.clone();
    if (this.team === 'light') {
      // Solar Rend: dash toward opponent (or facing)
      const opp = this.opponent;
      const dir = new THREE.Vector3(Math.sin(this.facing), 0, Math.cos(this.facing));
      if (opp && opp.alive) {
        const to = new THREE.Vector3(opp.pos.x - this.pos.x, 0, opp.pos.z - this.pos.z);
        if (to.lengthSq() > 0.01) dir.copy(to.normalize());
      }
      atk.dashDir = dir;
      this.facing = Math.atan2(dir.x, dir.z);
    }
    this.events.onSpecialStart(this);
    this.events.sfx(this.team === 'light' ? 'specialLight' : 'specialDark');
  }

  private updateAttack(dt: number) {
    const atk = this.attack;
    if (!atk) {
      this.state = 'free';
      return;
    }
    const info = CLIP_INFO[atk.clip];
    atk.t += dt;

    // ---- special: scripted motion ----
    if (atk.kind === 'special') {
      if (this.team === 'light') {
        // Solar Rend: dash toward the foe, but BRAKE on arrival — without
        // this the 24 u/s dash sails straight through anyone closer than
        // the strike frame's travel distance and the hit always whiffs.
        const opp = this.opponent;
        const dist =
          opp && opp.alive ? Math.hypot(opp.pos.x - this.pos.x, opp.pos.z - this.pos.z) : Infinity;
        const arrived = dist < 2.0;
        if (atk.t > 0.12 && atk.t < 0.5 && atk.dashDir && !arrived) {
          this.vel.x = atk.dashDir.x * 24;
          this.vel.z = atk.dashDir.z * 24;
          // track the target while dashing so the hit cone stays on them
          if (opp && opp.alive) this.facing = Math.atan2(opp.pos.x - this.pos.x, opp.pos.z - this.pos.z);
        } else {
          this.vel.x *= 0.6;
          this.vel.z *= 0.6;
        }
        // arriving early: land the strike on contact instead of overshooting
        if (arrived && atk.strikesDone === 0 && atk.t > 0.12) {
          this.events.onStrike(this, atk.kind, atk.comboIdx, 0);
          atk.strikesDone = 1;
        }
      } else {
        // Void Step: vanish, teleport behind opponent, rend
        if (!atk.teleported && atk.t >= 0.18) {
          if (atk.t < 0.38) {
            this.visual.root.visible = false; // mid-vanish
          } else {
            atk.teleported = true;
            this.visual.root.visible = true;
            const opp = this.opponent;
            if (opp && opp.alive) {
              const behind = new THREE.Vector3(Math.sin(opp.facing), 0, Math.cos(opp.facing))
                .multiplyScalar(-1.7);
              this.pos.set(opp.pos.x + behind.x, 0, opp.pos.z + behind.z);
              const dx = opp.pos.x - this.pos.x;
              const dz = opp.pos.z - this.pos.z;
              this.facing = Math.atan2(dx, dz);
            }
            this.effects.specialDarkStrike(this.pos.clone().add(new THREE.Vector3(0, 1.2, 0)));
            this.zone.addPool(this.pos.x, this.pos.z, 'dark');
          }
        }
        // keep tracking the victim between the three rends so drift/knockback
        // can't push them out of the hit cone mid-combo
        if (atk.teleported) {
          const opp = this.opponent;
          if (opp && opp.alive) {
            const dx = opp.pos.x - this.pos.x;
            const dz = opp.pos.z - this.pos.z;
            const d = Math.hypot(dx, dz);
            this.facing = Math.atan2(dx, dz);
            if (d > 2.0) {
              // step with them
              this.vel.x = (dx / d) * 6;
              this.vel.z = (dz / d) * 6;
            }
          }
        }
        this.vel.x *= 0.6;
        this.vel.z *= 0.6;
      }
    } else {
      // small forward step on melee strikes for reach
      const stepWindow = (info.strikes?.[0] ?? 0.15);
      if (atk.t > stepWindow - 0.08 && atk.t < stepWindow + 0.05 && this.grounded) {
        this.vel.x += Math.sin(this.facing) * 1.2;
        this.vel.z += Math.cos(this.facing) * 1.2;
      }
      this.vel.x *= Math.pow(0.05, dt);
      this.vel.z *= Math.pow(0.05, dt);
    }

    this.applyPhysics(dt, 0, 0);

    // ---- strike frames ----
    const strikes = info.strikes ?? [];
    while (atk.strikesDone < strikes.length && atk.t >= strikes[atk.strikesDone]) {
      this.events.onStrike(this, atk.kind, atk.comboIdx, atk.strikesDone);
      atk.strikesDone++;
    }

    // ---- light combo buffering ----
    if (atk.kind === 'light' && atk.comboIdx < 2) {
      // buffered input is consumed by Game feeding intents; Game calls bufferCombo()
    }

    // ---- end of clip ----
    if (atk.t >= info.duration) {
      if (atk.kind === 'light' && atk.comboBuffered && atk.comboIdx < 2) {
        this.startAttack('light', atk.comboIdx + 1);
      } else {
        this.attack = null;
        this.state = 'free';
      }
    }
  }

  /** called by the controller while an attack plays to chain the light combo */
  feedAttackIntent(intent: Intent) {
    const atk = this.attack;
    if (!atk) return;
    // buffer unconditionally — the chain is only acted on at clip end, and
    // dropping presses made during attack startup feels like eaten inputs
    if (intent.light && atk.kind === 'light' && atk.comboIdx < 2) {
      atk.comboBuffered = true;
    }
  }

  // -------------------------------------------------------------------------
  // Damage
  // -------------------------------------------------------------------------

  applyHit(damage: number, fromPos: THREE.Vector3, knockback: number, hitstun: number, heavy: boolean) {
    if (!this.alive || this.invulnerable) return false;
    this.hp = Math.max(0, this.hp - damage);
    this.hurtFlash = 1;

    // knockback away from attacker
    const dir = new THREE.Vector3(this.pos.x - fromPos.x, 0, this.pos.z - fromPos.z);
    if (dir.lengthSq() < 0.001) dir.set(Math.sin(this.facing + Math.PI), 0, Math.cos(this.facing + Math.PI));
    dir.normalize();
    this.vel.x = dir.x * knockback;
    this.vel.z = dir.z * knockback;

    // interrupt whatever we were doing — and make sure an interrupted
    // Void Step can't strand the model invisible mid-vanish
    this.attack = null;
    this.dashTimer = 0;
    this.visual.root.visible = true;

    if (this.hp <= 0) {
      this.state = 'dead';
      this.vel.y = 4.5;
      this.grounded = false;
      this.visual.animator.play('ko', { restart: true });
      this.events.onDeath(this);
      return true;
    }

    if (knockback >= TUNING.KNOCKBACK_HEAVY) {
      this.state = 'knockdown';
      this.knockdownTimer = CLIP_INFO.knockdown.duration;
      this.invulnTimer = CLIP_INFO.knockdown.duration + 0.3;
      this.vel.y = 3.5;
      this.grounded = false;
      this.visual.animator.play('knockdown', { restart: true });
    } else {
      this.state = 'hitstun';
      this.hitstunTimer = hitstun;
      this.visual.animator.play('hit', { restart: true, fade: 0.04 });
    }
    return true;
  }

  setVictory() {
    if (!this.alive) return;
    this.state = 'victory';
    this.vel.x = 0;
    this.vel.z = 0;
    this.visual.animator.play('victory', { restart: true });
  }

  // -------------------------------------------------------------------------
  // Animation & visual sync
  // -------------------------------------------------------------------------

  private updateAnimation() {
    const anim = this.visual.animator;
    if (this.state === 'dead' || this.state === 'victory') return;
    if (this.state === 'hitstun' || this.state === 'knockdown') return;
    if (this.state === 'attack') return; // attack clips set at start

    // airborne one-shots play out, then fall
    if (!this.grounded) {
      if (this.oneShotAir && anim.current === this.oneShotAir && !anim.finished) return;
      if (this.vel.y < -0.5 || (this.oneShotAir && anim.finished)) {
        this.oneShotAir = null;
        anim.play('fall');
      }
      return;
    }

    if (this.landAnimTimer > 0) {
      anim.play('land');
      return;
    }
    anim.play(this.horizSpeed() > 0.8 ? 'run' : 'idle');
  }

  private syncVisual(dt: number) {
    this.visual.root.position.copy(this.pos);
    this.visual.root.rotation.set(0, this.facing, 0);
    if (dt > 0) {
      this.visual.animator.update(dt);
      this.visual.update(dt, {
        speed: this.horizSpeed(),
        grounded: this.grounded,
        velY: this.vel.y,
        elementBlend: this.elementBlend,
        hurtFlash: this.hurtFlash,
        attacking: this.state === 'attack',
        hp: this.hp,
      });
    }
  }

  snapshot(): CharacterSnapshot {
    return {
      team: this.team,
      name: this.name,
      hp: this.hp,
      stamina: this.stamina,
      pos: { x: this.pos.x, y: this.pos.y, z: this.pos.z },
      facing: this.facing,
      grounded: this.grounded,
      inElement: this.inElement,
      invisible: this.invisible,
      attacking: this.attacking,
      alive: this.alive,
      currentClip: this.visual.animator.current,
      moveSpeedEffective: this.moveSpeedEffective,
    };
  }
}

// ---------------------------------------------------------------------------

function moveTowards(v: number, target: number, maxDelta: number): number {
  if (Math.abs(target - v) <= maxDelta) return target;
  return v + Math.sign(target - v) * maxDelta;
}

function dampAngle(a: number, b: number, speed: number, dt: number): number {
  let diff = b - a;
  diff = Math.atan2(Math.sin(diff), Math.cos(diff));
  const step = THREE.MathUtils.clamp(diff * speed * dt, -Math.abs(diff), Math.abs(diff));
  return a + step;
}
