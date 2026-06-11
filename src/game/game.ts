/**
 * Game — the orchestrator. Owns the phase machine (select → countdown →
 * fight → ko), both fighters, AI, combat resolution, hitstop/slow-mo,
 * camera, HUD wiring and the window.__GAME__ debug/testing surface.
 */

import * as THREE from 'three';
import {
  FIGHTER_NAMES,
  TUNING,
  type EffectsAPI,
  type GameDebugAPI,
  type GamePhase,
  type HUDAPI,
  type ArenaAPI,
  type Team,
  type ZoneFieldAPI,
} from '../types';
import { createNinjaVisual } from '../actors/ninjaModel';
import type { Input } from '../core/input';
import type { Sfx, SfxName } from '../core/sfx';
import { Character, EMPTY_INTENT, type Intent } from './character';
import { Combat } from './combat';
import { AIController } from './ai';
import { CameraRig } from './cameraRig';

const SPAWN_X = 5.5;

export class Game {
  private phase: GamePhase = 'select';
  private player: Character | null = null;
  private enemy: Character | null = null;
  private ai: AIController | null = null;
  private combat: Combat;
  private rig: CameraRig;

  private hitstopTimer = 0;
  private slowmoTimer = 0;
  private countdownTimer = 0;
  private countdownStep = 0;
  private koTimer = 0;
  private koResolved = false;
  private aiEnabled = true;

  constructor(
    private scene: THREE.Scene,
    private camera: THREE.PerspectiveCamera,
    private input: Input,
    private zone: ZoneFieldAPI,
    private arena: ArenaAPI,
    private effects: EffectsAPI,
    private hud: HUDAPI,
    private sfx: Sfx
  ) {
    this.rig = new CameraRig(camera);
    this.combat = new Combat(zone, effects, {
      onHitConnect: (pos, damage, heavy, victim) => {
        this.hitstopTimer = TUNING.HITSTOP * (heavy ? 1.6 : 1);
        this.rig.shake(heavy ? 0.55 : 0.3);
        this.sfx.play(heavy ? 'hitHeavy' : 'hit');
        const ndc = pos.clone().project(this.camera);
        this.hud.damagePop((ndc.x + 1) / 2, (1 - ndc.y) / 2, damage, heavy);
        if (!victim.alive) this.onDeath(victim);
      },
    });
    this.installDebugAPI();
    this.toMenu();
  }

  // -------------------------------------------------------------------------
  // Phase transitions
  // -------------------------------------------------------------------------

  toMenu() {
    this.phase = 'select';
    this.disposeFighters();
    this.hud.hideAll();
    this.hud.showSelect((team) => this.selectCharacter(team));
  }

  selectCharacter(team: Team) {
    if (this.phase !== 'select') return;
    this.sfx.play('select');
    this.hud.hideSelect();
    this.spawnFighters(team);
    this.startCountdown();
  }

  private spawnFighters(playerTeam: Team) {
    this.disposeFighters();
    const enemyTeam: Team = playerTeam === 'light' ? 'dark' : 'light';

    const events = (isPlayer: boolean) => ({
      onStrike: (self: Character, kind: 'light' | 'heavy' | 'special', comboIdx: number, strikeIdx: number) =>
        this.combat.resolveStrike(self, kind, comboIdx, strikeIdx),
      onSpecialStart: (self: Character) => this.combat.specialStarted(self),
      onDeath: (_self: Character) => {
        /* resolved via onHitConnect (needs hit context) */
      },
      sfx: (name: string) => this.sfx.play(name as SfxName),
    });

    this.player = new Character(playerTeam, createNinjaVisual(playerTeam), this.zone, this.effects, events(true));
    this.enemy = new Character(enemyTeam, createNinjaVisual(enemyTeam), this.zone, this.effects, events(false));
    this.player.opponent = this.enemy;
    this.enemy.opponent = this.player;
    this.scene.add(this.player.visual.root);
    this.scene.add(this.enemy.visual.root);

    this.player.reset(-SPAWN_X, 0, Math.PI / 2);
    this.enemy.reset(SPAWN_X, 0, -Math.PI / 2);

    this.ai = new AIController(this.enemy, this.player, this.zone);
    this.ai.enabled = this.aiEnabled;

    this.hud.setFighters(
      { name: this.player.name, team: this.player.team },
      { name: this.enemy.name, team: this.enemy.team }
    );
    this.hud.showControls(playerTeam);
  }

  private disposeFighters() {
    for (const c of [this.player, this.enemy]) {
      if (!c) continue;
      this.scene.remove(c.visual.root);
      c.visual.dispose();
    }
    this.player = null;
    this.enemy = null;
    this.ai = null;
  }

  private startCountdown() {
    this.phase = 'countdown';
    this.countdownTimer = 0.85;
    this.countdownStep = 3;
    this.hud.banner('3');
    this.sfx.play('tick');
  }

  rematch() {
    if (!this.player || !this.enemy) return;
    this.hud.hideKO();
    this.hud.clearBanner();
    this.player.reset(-SPAWN_X, 0, Math.PI / 2);
    this.enemy.reset(SPAWN_X, 0, -Math.PI / 2);
    this.koResolved = false;
    this.startCountdown();
  }

  private onDeath(victim: Character) {
    if (this.phase === 'ko') return;
    this.phase = 'ko';
    this.koTimer = 1.7;
    this.koResolved = false;
    this.slowmoTimer = 0.9;
    this.effects.koBurst(victim.pos.clone().add(new THREE.Vector3(0, 1, 0)), victim.team);
    this.rig.shake(1.0);
    this.sfx.play('ko');
    this.hud.banner('K.O.', { sticky: true });
  }

  // -------------------------------------------------------------------------
  // Per-frame update (owns world subsystem updates so time scaling is global)
  // -------------------------------------------------------------------------

  update(realDt: number) {
    // time dilation: hitstop (near-freeze) and KO slow-mo
    let ts = 1;
    if (this.hitstopTimer > 0) {
      this.hitstopTimer -= realDt;
      ts = 0.05;
    } else if (this.slowmoTimer > 0) {
      this.slowmoTimer -= realDt;
      ts = 0.3;
    }
    const dt = realDt * ts;

    this.zone.update(dt);
    this.arena.update(dt);

    switch (this.phase) {
      case 'select':
        this.rig.updateOrbit(realDt);
        break;
      case 'countdown':
        this.updateCountdown(realDt, dt);
        break;
      case 'fight':
        this.updateFight(dt);
        break;
      case 'ko':
        this.updateKO(realDt, dt);
        break;
    }

    this.effects.update(dt, this.camera);
    if (this.player && this.enemy && this.phase !== 'select') {
      this.hud.update(this.hudStats(this.player), this.hudStats(this.enemy));
    }
  }

  private hudStats(c: Character) {
    return {
      name: c.name,
      team: c.team,
      hp: c.hp,
      maxHp: TUNING.HP_MAX,
      stamina: c.stamina,
      maxStamina: TUNING.STAMINA_MAX,
      inElement: c.inElement,
      specialReady: c.stamina >= TUNING.SPECIAL_COST,
    };
  }

  private updateCountdown(realDt: number, dt: number) {
    const p = this.player!;
    const e = this.enemy!;
    p.update(dt, { ...EMPTY_INTENT });
    e.update(dt, { ...EMPTY_INTENT });
    this.rig.updateFight(realDt, p.pos, e.pos);

    this.countdownTimer -= realDt;
    if (this.countdownTimer <= 0) {
      this.countdownStep--;
      if (this.countdownStep > 0) {
        this.hud.banner(String(this.countdownStep));
        this.sfx.play('tick');
        this.countdownTimer = 0.85;
      } else {
        this.hud.banner('FIGHT!');
        this.sfx.play('fight');
        this.phase = 'fight';
      }
    }
  }

  private updateFight(dt: number) {
    const p = this.player!;
    const e = this.enemy!;

    const playerIntent = this.buildPlayerIntent();
    if (p.attacking) p.feedAttackIntent(playerIntent);
    p.update(dt, playerIntent);

    const aiIntent = this.ai ? this.ai.update(dt) : { ...EMPTY_INTENT };
    e.update(dt, aiIntent);

    this.rig.updateFight(dt, p.pos, e.pos);
  }

  private updateKO(realDt: number, dt: number) {
    const p = this.player!;
    const e = this.enemy!;
    p.update(dt, { ...EMPTY_INTENT });
    e.update(dt, { ...EMPTY_INTENT });
    this.rig.updateFight(realDt, p.pos, e.pos);

    this.koTimer -= realDt;
    if (this.koTimer <= 0 && !this.koResolved) {
      this.koResolved = true;
      const winner = p.alive ? p : e;
      winner.setVictory();
      this.hud.clearBanner();
      this.hud.showKO(
        winner.name,
        () => this.rematch(),
        () => this.toMenu()
      );
    }
  }

  private buildPlayerIntent(): Intent {
    const mv = this.input.moveVector();
    const yaw = this.rig.getYaw();
    const s = Math.sin(yaw);
    const c = Math.cos(yaw);
    // camera-relative: forward = away from camera
    const moveX = c * mv.x - s * mv.y;
    const moveZ = -s * mv.x - c * mv.y;
    return {
      moveX,
      moveZ,
      jump: this.input.consumePressed('jump'),
      light: this.input.consumePressed('light'),
      heavy: this.input.consumePressed('heavy'),
      special: this.input.consumePressed('special'),
    };
  }

  // -------------------------------------------------------------------------
  // Debug / testing surface
  // -------------------------------------------------------------------------

  private installDebugAPI() {
    const pick = (who: 'player' | 'enemy') => (who === 'player' ? this.player : this.enemy);
    const api: GameDebugAPI = {
      getPhase: () => this.phase,
      getPlayer: () => this.player?.snapshot() ?? null,
      getEnemy: () => this.enemy?.snapshot() ?? null,
      selectCharacter: (team) => this.selectCharacter(team),
      skipIntro: () => {
        if (this.phase === 'countdown') {
          this.countdownStep = 0;
          this.hud.banner('FIGHT!');
          this.phase = 'fight';
        }
      },
      setAIEnabled: (on) => {
        this.aiEnabled = on;
        if (this.ai) this.ai.enabled = on;
      },
      teleport: (who, x, z) => {
        const c = pick(who);
        if (c) {
          c.pos.set(x, c.pos.y, z);
          c.vel.set(0, c.vel.y, 0);
        }
      },
      setHP: (who, hp) => {
        const c = pick(who);
        if (c) c.hp = Math.max(0.0001, Math.min(TUNING.HP_MAX, hp));
      },
      setStamina: (who, v) => {
        const c = pick(who);
        if (c) c.stamina = Math.max(0, Math.min(TUNING.STAMINA_MAX, v));
      },
      zoneSample: (x, z) => this.zone.sample(x, z),
      setZoneFrozen: (frozen) => {
        this.zone.frozen = frozen;
      },
      findSpot: (lit) => this.zone.findSpot(lit),
      rematch: () => this.rematch(),
      toMenu: () => this.toMenu(),
    };
    window.__GAME__ = api;
  }
}

export { FIGHTER_NAMES };
