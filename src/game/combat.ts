/**
 * Combat — resolves strike frames between the two fighters: range/arc checks,
 * damage (with the dark ninja's in-element damage buff), knockback, and the
 * juicy feedback hooks (hitstop, camera shake, sparks, damage numbers).
 */

import * as THREE from 'three';
import { TUNING, type EffectsAPI, type Team, type ZoneFieldAPI } from '../types';
import type { AttackKind, Character } from './character';

export interface HitFeedback {
  /** world position of the connect, damage dealt, was it a heavy-class hit */
  onHitConnect(pos: THREE.Vector3, damage: number, heavy: boolean, victim: Character): void;
}

export class Combat {
  constructor(
    private zone: ZoneFieldAPI,
    private effects: EffectsAPI,
    private feedback: HitFeedback
  ) {}

  /** called from Character.events.onStrike */
  resolveStrike(attacker: Character, kind: AttackKind, comboIdx: number, strikeIdx: number) {
    const defender = attacker.opponent;
    if (!defender || !defender.alive || !attacker.alive) return;

    const heavyClass = kind === 'heavy' || kind === 'special';
    const range = heavyClass ? TUNING.ATTACK_RANGE_HEAVY : TUNING.ATTACK_RANGE_LIGHT;

    const dx = defender.pos.x - attacker.pos.x;
    const dz = defender.pos.z - attacker.pos.z;
    const dist = Math.hypot(dx, dz);
    const dy = Math.abs(defender.pos.y - attacker.pos.y);
    if (dist > range + 0.5 || dy > 2.2) {
      this.missFeedback(attacker, kind);
      return;
    }

    // hit cone check
    const toDef = Math.atan2(dx, dz);
    let diff = toDef - attacker.facing;
    diff = Math.atan2(Math.sin(diff), Math.cos(diff));
    if (Math.abs(diff) > (TUNING.ATTACK_ARC_DEG * Math.PI) / 180) {
      this.missFeedback(attacker, kind);
      return;
    }

    // damage
    let dmg: number;
    let knockback: number;
    let hitstun: number;
    if (kind === 'light') {
      dmg = TUNING.DMG_LIGHT_COMBO[comboIdx];
      knockback = comboIdx === 2 ? TUNING.KNOCKBACK_LIGHT * 1.8 : TUNING.KNOCKBACK_LIGHT;
      hitstun = TUNING.HITSTUN_LIGHT;
    } else if (kind === 'heavy') {
      dmg = TUNING.DMG_HEAVY;
      knockback = TUNING.KNOCKBACK_HEAVY;
      hitstun = TUNING.HITSTUN_HEAVY;
    } else if (attacker.team === 'light') {
      dmg = TUNING.DMG_SPECIAL_LIGHT;
      knockback = TUNING.KNOCKBACK_SPECIAL;
      hitstun = TUNING.HITSTUN_HEAVY;
    } else {
      dmg = TUNING.DMG_SPECIAL_DARK[strikeIdx] ?? TUNING.DMG_SPECIAL_DARK[0];
      // final rend launches; earlier hits must NOT push the victim out of
      // range of the remaining rends
      knockback = strikeIdx === 2 ? TUNING.KNOCKBACK_SPECIAL : 0.4;
      hitstun = strikeIdx === 2 ? TUNING.HITSTUN_HEAVY : TUNING.HITSTUN_LIGHT + 0.1;
    }
    dmg = Math.round(dmg * attacker.damageMult);

    const landed = defender.applyHit(dmg, attacker.pos, knockback, hitstun, heavyClass);
    if (!landed) return;

    // ---- feedback ----
    const hitPos = new THREE.Vector3(
      (attacker.pos.x + defender.pos.x) / 2,
      Math.max(attacker.pos.y, defender.pos.y) + 1.25,
      (attacker.pos.z + defender.pos.z) / 2
    );
    const dir = new THREE.Vector3(dx, 0.3, dz).normalize();
    this.effects.hitSpark(hitPos, dir, attacker.team, heavyClass);
    if (heavyClass) {
      this.effects.impactRing(defender.pos.clone(), attacker.team);
    }
    // Solar Rend ignites the ground at the point of impact
    if (kind === 'special' && attacker.team === 'light') {
      this.effects.specialLightBurst(hitPos.clone());
      this.zone.addPool(defender.pos.x, defender.pos.z, 'light');
    }
    this.feedback.onHitConnect(hitPos, dmg, heavyClass, defender);
  }

  /** light streak shown even on whiff for the light special */
  specialStarted(attacker: Character) {
    if (attacker.team === 'light') {
      const from = attacker.pos.clone().add(new THREE.Vector3(0, 1.2, 0));
      const fwd = new THREE.Vector3(Math.sin(attacker.facing), 0, Math.cos(attacker.facing));
      const to = from.clone().addScaledVector(fwd, 7);
      this.effects.specialLightStreak(from, to);
    } else {
      this.effects.specialDarkVanish(attacker.pos.clone().add(new THREE.Vector3(0, 1, 0)));
    }
  }

  private missFeedback(_attacker: Character, _kind: AttackKind) {
    // whiff: no-op for now (whoosh sfx already played on swing)
  }
}

export function teamColorHex(team: Team): number {
  return team === 'light' ? 0xffe9a8 : 0xb03cff;
}
