/**
 * ZoneField — the dynamic light/dark battlefield.
 *
 * A set of moving geometric light shapes (rotating beams, gliding spotlights,
 * a pulsing ring, a sweeping lighthouse sector) defines where the arena is
 * LIT. Everywhere else is DARKNESS. Specials can spawn temporary light/dark
 * pools. The exact same math runs on the CPU (gameplay: invisibility, buffs,
 * AI) and on the GPU (floor shader) via ZONE_GLSL.
 */

import * as THREE from 'three';
import { TUNING, type Team, type ZoneFieldAPI, type ZoneShapeSnapshot } from '../types';

export const MAX_SHAPES = 20;

const KIND_CIRCLE = 0;
const KIND_BEAM = 1;
const KIND_RING = 2;
const KIND_SECTOR = 3;

const KIND_NAME: Record<number, ZoneShapeSnapshot['kind']> = {
  [KIND_CIRCLE]: 'circle',
  [KIND_BEAM]: 'beam',
  [KIND_RING]: 'ring',
  [KIND_SECTOR]: 'sector',
};

interface Shape {
  kind: number;
  sign: 1 | -1;
  x: number;
  z: number;
  a: number; // circle: radius | beam: half-width | ring: mid radius | sector: half-angle
  b: number; // beam: angle | ring: half-thickness | sector: facing angle
  strength: number; // 0..1 fade multiplier
  softness: number; // edge feather in world units (angular for sector)
  /** undefined = permanent base shape; otherwise remaining seconds */
  ttl?: number;
  maxTtl?: number;
  /** motion driver for base shapes */
  motion?: (s: Shape, t: number) => void;
}

function smoothstep(e0: number, e1: number, x: number): number {
  const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
}

/** CPU mirror of the GLSL coverage math. Returns 0..1. */
function coverage(s: Shape, px: number, pz: number): number {
  const soft = s.softness;
  switch (s.kind) {
    case KIND_CIRCLE: {
      const d = Math.hypot(px - s.x, pz - s.z);
      return 1 - smoothstep(s.a - soft, s.a + soft, d);
    }
    case KIND_BEAM: {
      // infinite band through (x,z) with direction angle b, half-width a
      const nx = -Math.sin(s.b);
      const nz = Math.cos(s.b);
      const d = Math.abs((px - s.x) * nx + (pz - s.z) * nz);
      return 1 - smoothstep(s.a - soft, s.a + soft, d);
    }
    case KIND_RING: {
      const d = Math.hypot(px - s.x, pz - s.z);
      return 1 - smoothstep(s.b - soft, s.b + soft, Math.abs(d - s.a));
    }
    case KIND_SECTOR: {
      const ang = Math.atan2(px - s.x, pz - s.z);
      let diff = ang - s.b;
      diff = Math.atan2(Math.sin(diff), Math.cos(diff));
      const angSoft = 0.12;
      return 1 - smoothstep(s.a - angSoft, s.a + angSoft, Math.abs(diff));
    }
    default:
      return 0;
  }
}

/**
 * GLSL chunk. Requires uniforms:
 *   uniform vec4 uShapeA[MAX_SHAPES]; // x, z, a, b
 *   uniform vec4 uShapeB[MAX_SHAPES]; // kind, sign, strength, softness
 *   uniform int uShapeCount;
 * Defines: float zoneLight(vec2 p) -> 0..1
 */
export const ZONE_GLSL = /* glsl */ `
const int ZONE_MAX_SHAPES = ${MAX_SHAPES};
uniform vec4 uShapeA[ZONE_MAX_SHAPES];
uniform vec4 uShapeB[ZONE_MAX_SHAPES];
uniform int uShapeCount;

float zoneCoverage(int i, vec2 p) {
  vec4 A = uShapeA[i];
  vec4 B = uShapeB[i];
  float kind = B.x;
  float soft = B.w;
  if (kind < 0.5) { // circle
    float d = distance(p, A.xy);
    return 1.0 - smoothstep(A.z - soft, A.z + soft, d);
  } else if (kind < 1.5) { // beam
    vec2 n = vec2(-sin(A.w), cos(A.w));
    float d = abs(dot(p - A.xy, n));
    return 1.0 - smoothstep(A.z - soft, A.z + soft, d);
  } else if (kind < 2.5) { // ring
    float d = distance(p, A.xy);
    return 1.0 - smoothstep(A.w - soft, A.w + soft, abs(d - A.z));
  } else { // sector
    vec2 q = p - A.xy;
    float ang = atan(q.x, q.y);
    float diff = ang - A.w;
    diff = atan(sin(diff), cos(diff));
    return 1.0 - smoothstep(A.z - 0.12, A.z + 0.12, abs(diff));
  }
}

float zoneLight(vec2 p) {
  float light = 0.0;
  float dark = 0.0;
  for (int i = 0; i < ZONE_MAX_SHAPES; i++) {
    if (i >= uShapeCount) break;
    float cov = zoneCoverage(i, p) * uShapeB[i].z;
    if (uShapeB[i].y > 0.0) light = max(light, cov);
    else dark = max(dark, cov);
  }
  return light * (1.0 - dark);
}
`;

export class ZoneField implements ZoneFieldAPI {
  frozen = false;
  private t = 0;
  private shapes: Shape[] = [];
  private snapshots: ZoneShapeSnapshot[] = [];

  readonly uniforms: Record<string, THREE.IUniform>;
  private uA: THREE.Vector4[] = [];
  private uB: THREE.Vector4[] = [];

  constructor() {
    for (let i = 0; i < MAX_SHAPES; i++) {
      this.uA.push(new THREE.Vector4());
      this.uB.push(new THREE.Vector4());
    }
    this.uniforms = {
      uShapeA: { value: this.uA },
      uShapeB: { value: this.uB },
      uShapeCount: { value: 0 },
    };
    this.buildBaseShapes();
    this.applyMotion();
    this.syncUniforms();
  }

  private buildBaseShapes() {
    const S = (s: Partial<Shape> & { kind: number; motion?: Shape['motion'] }): Shape => ({
      sign: 1,
      x: 0,
      z: 0,
      a: 1,
      b: 0,
      strength: 1,
      softness: 0.7,
      ...s,
    });

    this.shapes = [
      // Great moonbeam slat rotating through the middle
      S({
        kind: KIND_BEAM,
        a: 1.5,
        motion: (s, t) => {
          s.b = t * 0.16;
        },
      }),
      // Counter-rotating thinner slat, offset and slowly drifting
      S({
        kind: KIND_BEAM,
        a: 0.95,
        motion: (s, t) => {
          s.b = 1.3 - t * 0.12;
          s.x = Math.sin(t * 0.07) * 4;
          s.z = Math.cos(t * 0.09) * 4;
        },
      }),
      // Gliding spotlight on a Lissajous path
      S({
        kind: KIND_CIRCLE,
        a: 3.1,
        motion: (s, t) => {
          s.x = Math.sin(t * 0.23) * 10;
          s.z = Math.sin(t * 0.31 + 1.7) * 10;
        },
      }),
      // Spotlight on a circular orbit
      S({
        kind: KIND_CIRCLE,
        a: 2.5,
        motion: (s, t) => {
          s.x = Math.cos(t * 0.17 + 2.4) * 13;
          s.z = Math.sin(t * 0.17 + 2.4) * 13;
        },
      }),
      // Pulsing ring breathing outward and back
      S({
        kind: KIND_RING,
        b: 0.8,
        motion: (s, t) => {
          s.a = 10.5 + Math.sin(t * 0.21) * 4.5;
        },
      }),
      // Lighthouse sector sweeping around the center
      S({
        kind: KIND_SECTOR,
        a: 0.17,
        motion: (s, t) => {
          s.b = t * 0.24;
        },
      }),
      // Blinking pad: a spotlight that swells and dies in a corner
      S({
        kind: KIND_CIRCLE,
        x: -10,
        z: 7,
        motion: (s, t) => {
          s.a = Math.max(0.01, 2.0 + 1.6 * Math.sin(t * 0.45));
          s.strength = smoothstep(0.4, 1.4, s.a);
        },
      }),
      // Roaming shadow blob that eats light as it passes
      S({
        kind: KIND_CIRCLE,
        sign: -1,
        a: 5.0,
        softness: 1.2,
        motion: (s, t) => {
          s.x = Math.sin(t * 0.19 + 4.0) * 12;
          s.z = Math.sin(t * 0.27 + 0.8) * 12;
        },
      }),
    ];
  }

  update(dt: number): void {
    if (!this.frozen) {
      this.t += dt;
      this.applyMotion();
    }
    // Pools age even when frozen? No — freeze stops everything (deterministic tests).
    if (!this.frozen) {
      let anyExpired = false;
      for (const s of this.shapes) {
        if (s.ttl !== undefined && s.maxTtl !== undefined) {
          s.ttl -= dt;
          if (s.ttl <= 0) anyExpired = true;
          const fadeIn = smoothstep(0, 0.25, s.maxTtl - s.ttl);
          const fadeOut = smoothstep(0, 1.0, s.ttl);
          s.strength = Math.min(fadeIn, fadeOut);
        }
      }
      // avoid allocating a new array every frame — only compact on expiry
      if (anyExpired) {
        this.shapes = this.shapes.filter((s) => s.ttl === undefined || s.ttl > 0);
      }
    }
    this.syncUniforms();
  }

  private applyMotion() {
    for (const s of this.shapes) s.motion?.(s, this.t);
  }

  private syncUniforms() {
    const n = Math.min(this.shapes.length, MAX_SHAPES);
    for (let i = 0; i < n; i++) {
      const s = this.shapes[i];
      this.uA[i].set(s.x, s.z, s.a, s.b);
      this.uB[i].set(s.kind, s.sign, s.strength, s.softness);
    }
    this.uniforms.uShapeCount.value = n;
    // refresh snapshots in place (this runs every frame — no fresh arrays)
    this.snapshots.length = n;
    for (let i = 0; i < n; i++) {
      const s = this.shapes[i];
      const snap = this.snapshots[i] ?? (this.snapshots[i] = { kind: 'circle', x: 0, z: 0, a: 0, b: 0, sign: 1 });
      snap.kind = KIND_NAME[s.kind];
      snap.x = s.x;
      snap.z = s.z;
      snap.a = s.a;
      snap.b = s.b;
      snap.sign = s.sign;
    }
  }

  sample(x: number, z: number): number {
    let light = 0;
    let dark = 0;
    for (const s of this.shapes) {
      const cov = coverage(s, x, z) * s.strength;
      if (s.sign > 0) light = Math.max(light, cov);
      else dark = Math.max(dark, cov);
    }
    return light * (1 - dark);
  }

  addPool(x: number, z: number, kind: Team, radius = TUNING.POOL_RADIUS, duration = TUNING.POOL_DURATION): void {
    // keep room: drop oldest pool if at capacity
    const pools = this.shapes.filter((s) => s.ttl !== undefined);
    if (this.shapes.length >= MAX_SHAPES && pools.length > 0) {
      const oldest = pools.reduce((a, b) => ((a.ttl ?? 0) < (b.ttl ?? 0) ? a : b));
      this.shapes.splice(this.shapes.indexOf(oldest), 1);
    }
    this.shapes.push({
      kind: KIND_CIRCLE,
      sign: kind === 'light' ? 1 : -1,
      x,
      z,
      a: radius,
      b: 0,
      strength: 0,
      softness: 1.0,
      ttl: duration,
      maxTtl: duration,
    });
    this.syncUniforms();
  }

  getShapes(): readonly ZoneShapeSnapshot[] {
    return this.snapshots;
  }

  findSpot(lit: boolean): { x: number; z: number } | null {
    let best: { x: number; z: number } | null = null;
    let bestVal = lit ? -1 : 2;
    const R = TUNING.ARENA_RADIUS - 3;
    for (let ri = 0; ri <= 6; ri++) {
      const r = (ri / 6) * R;
      const steps = ri === 0 ? 1 : 16;
      for (let ai = 0; ai < steps; ai++) {
        const ang = (ai / steps) * Math.PI * 2;
        const x = Math.cos(ang) * r;
        const z = Math.sin(ang) * r;
        const v = this.sample(x, z);
        if (lit && v > bestVal) {
          bestVal = v;
          best = { x, z };
        } else if (!lit && v < bestVal) {
          bestVal = v;
          best = { x, z };
        }
      }
    }
    if (lit && bestVal < 0.6) return best; // still return best candidate
    if (!lit && bestVal > 0.4) return best;
    return best;
  }
}
