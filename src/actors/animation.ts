/**
 * Pose-keyframe animation system for the Group-bone ninja rig.
 *
 * A pose maps boneName -> { rot?: [x,y,z] euler (radians, added to the bone's
 * rest rotation), pos?: [x,y,z] offset (added to the bone's rest position) }.
 * A clip is an ordered list of keyframes { t: 0..1, pose, ease? } stretched
 * over CLIP_INFO[name].duration. Looping behaviour also comes from CLIP_INFO,
 * so durations / strike timings stay in lock-step with the combat contract.
 *
 * The Animator crossfades between clips by sampling both clips into flat
 * float buffers and blending numerically. Rotation components blend along the
 * shortest angular path during crossfades (so a 360° spin finisher fades
 * cleanly back to idle), while *within* a clip raw component lerp is used so
 * authored full-turn flips/spins travel the long way as intended.
 */

import * as THREE from 'three';
import type { AnimatorAPI, ClipName } from '../types';
import { CLIP_INFO } from '../types';

// ---------------------------------------------------------------------------
// Pose / clip data types (consumed by clips.ts, ninjaModel.ts)
// ---------------------------------------------------------------------------

export type Vec3Tuple = readonly [number, number, number];

export interface BonePose {
  /** euler offset (radians, XYZ order) added to the bone's rest rotation */
  rot?: Vec3Tuple;
  /** positional offset added to the bone's rest position */
  pos?: Vec3Tuple;
}

export type Pose = Readonly<Record<string, BonePose>>;

export type EaseName = 'linear' | 'easeIn' | 'easeOut' | 'easeInOut' | 'easeOutBack';

export interface Keyframe {
  /** normalized time 0..1 within the clip */
  t: number;
  pose: Pose;
  /** easing used while interpolating INTO this keyframe (default easeInOut) */
  ease?: EaseName;
}

export interface ClipDef {
  keys: readonly Keyframe[];
}

// ---------------------------------------------------------------------------
// Easing
// ---------------------------------------------------------------------------

const EASE: Record<EaseName, (t: number) => number> = {
  linear: (t) => t,
  easeIn: (t) => t * t * t,
  easeOut: (t) => 1 - Math.pow(1 - t, 3),
  easeInOut: (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2),
  easeOutBack: (t) => {
    const c1 = 1.70158;
    const c3 = c1 + 1;
    const u = t - 1;
    return 1 + c3 * u * u * u + c1 * u * u;
  },
};

const DEFAULT_FADE = 0.12;
const TWO_PI = Math.PI * 2;
const ZERO3: Vec3Tuple = [0, 0, 0];

function smooth01(t: number): number {
  const c = Math.min(1, Math.max(0, t));
  return c * c * (3 - 2 * c);
}

// ---------------------------------------------------------------------------
// Animator
// ---------------------------------------------------------------------------

interface RestState {
  rx: number;
  ry: number;
  rz: number;
  px: number;
  py: number;
  pz: number;
}

export class Animator implements AnimatorAPI {
  private readonly bones: THREE.Object3D[];
  private readonly boneNames: string[];
  private readonly rest: RestState[];
  private readonly clips: Record<ClipName, ClipDef>;

  // 6 floats per bone: rx, ry, rz, px, py, pz
  private readonly bufA: Float32Array;
  private readonly bufB: Float32Array;

  private _current: ClipName;
  private _time = 0;
  private _timeScale = 1;
  private _finished = false;

  private _prev: ClipName | null = null;
  private _prevTime = 0;
  private _prevTimeScale = 1;
  private _fadeDur = 0;
  private _fadeRemain = 0;

  constructor(
    bones: Readonly<Record<string, THREE.Object3D>>,
    clips: Record<ClipName, ClipDef>,
    initial: ClipName = 'idle',
  ) {
    this.clips = clips;
    this.boneNames = Object.keys(bones);
    this.bones = this.boneNames.map((n) => bones[n] as THREE.Object3D);
    this.rest = this.bones.map((b) => ({
      rx: b.rotation.x,
      ry: b.rotation.y,
      rz: b.rotation.z,
      px: b.position.x,
      py: b.position.y,
      pz: b.position.z,
    }));
    this.bufA = new Float32Array(this.bones.length * 6);
    this.bufB = new Float32Array(this.bones.length * 6);
    this._current = initial;
    this.sample(this._current, 0, this.bufA);
    this.apply(this.bufA);
  }

  get current(): ClipName {
    return this._current;
  }

  get clipTime(): number {
    return this._time;
  }

  get finished(): boolean {
    return this._finished;
  }

  play(name: ClipName, opts?: { fade?: number; restart?: boolean; timeScale?: number }): void {
    if (name === this._current && !opts?.restart) {
      if (opts?.timeScale !== undefined) this._timeScale = opts.timeScale;
      return;
    }
    this._prev = this._current;
    this._prevTime = this._time;
    this._prevTimeScale = this._timeScale;
    this._current = name;
    this._time = 0;
    this._finished = false;
    this._timeScale = opts?.timeScale ?? 1;
    const fade = opts?.fade ?? DEFAULT_FADE;
    this._fadeDur = Math.max(0, fade);
    this._fadeRemain = this._fadeDur;
    if (this._fadeDur <= 0) this._prev = null;
  }

  update(dt: number): void {
    // advance current clip
    const info = CLIP_INFO[this._current];
    this._time += dt * this._timeScale;
    if (!info.loop && this._time >= info.duration) {
      this._time = info.duration;
      this._finished = true;
    }
    this.sample(this._current, this._time, this.bufA);

    if (this._prev !== null && this._fadeRemain > 0) {
      // advance the outgoing clip too (loops keep cycling, one-shots clamp)
      this._fadeRemain -= dt;
      const pInfo = CLIP_INFO[this._prev];
      this._prevTime += dt * this._prevTimeScale;
      if (!pInfo.loop && this._prevTime > pInfo.duration) this._prevTime = pInfo.duration;
      this.sample(this._prev, this._prevTime, this.bufB);

      const w = this._fadeDur > 0 ? smooth01(1 - this._fadeRemain / this._fadeDur) : 1;
      const a = this.bufA;
      const b = this.bufB;
      for (let i = 0; i < a.length; i += 6) {
        // rotations: shortest angular path so spins don't unwind during fades
        for (let c = 0; c < 3; c++) {
          let pv = b[i + c] as number;
          const cv = a[i + c] as number;
          pv += Math.round((cv - pv) / TWO_PI) * TWO_PI;
          a[i + c] = pv + (cv - pv) * w;
        }
        for (let c = 3; c < 6; c++) {
          const pv = b[i + c] as number;
          const cv = a[i + c] as number;
          a[i + c] = pv + (cv - pv) * w;
        }
      }
      if (this._fadeRemain <= 0) this._prev = null;
    }

    this.apply(this.bufA);
  }

  // -------------------------------------------------------------------------

  /** Sample a clip at an absolute time (seconds) into a flat buffer. */
  private sample(name: ClipName, time: number, out: Float32Array): void {
    const info = CLIP_INFO[name];
    const def = this.clips[name];
    const keys = def.keys;
    const dur = Math.max(1e-6, info.duration);
    let u = time / dur;
    if (info.loop) {
      u -= Math.floor(u);
    } else {
      u = Math.min(1, Math.max(0, u));
    }

    const n = keys.length;
    const first = keys[0] as Keyframe;
    const last = keys[n - 1] as Keyframe;

    let k0: Keyframe;
    let k1: Keyframe;
    let alpha: number;

    if (n === 1 || u <= first.t) {
      k0 = first;
      k1 = first;
      alpha = 0;
    } else if (u >= last.t) {
      if (info.loop && last.t < 1) {
        // wrap segment from last key back to the first
        k0 = last;
        k1 = first;
        const span = 1 - last.t + first.t;
        alpha = span > 1e-6 ? (u - last.t) / span : 0;
      } else {
        k0 = last;
        k1 = last;
        alpha = 0;
      }
    } else {
      let idx = 0;
      for (let i = 0; i < n - 1; i++) {
        const next = keys[i + 1] as Keyframe;
        if (u <= next.t) {
          idx = i;
          break;
        }
      }
      k0 = keys[idx] as Keyframe;
      k1 = keys[idx + 1] as Keyframe;
      const span = k1.t - k0.t;
      alpha = span > 1e-6 ? (u - k0.t) / span : 1;
    }

    const easeFn = EASE[k1.ease ?? 'easeInOut'];
    const e = k0 === k1 ? 0 : easeFn(Math.min(1, Math.max(0, alpha)));

    const names = this.boneNames;
    for (let i = 0; i < names.length; i++) {
      const bn = names[i] as string;
      const p0 = k0.pose[bn];
      const p1 = k1.pose[bn];
      const r0 = p0?.rot ?? ZERO3;
      const r1 = p1?.rot ?? ZERO3;
      const o0 = p0?.pos ?? ZERO3;
      const o1 = p1?.pos ?? ZERO3;
      const base = i * 6;
      out[base] = r0[0] + (r1[0] - r0[0]) * e;
      out[base + 1] = r0[1] + (r1[1] - r0[1]) * e;
      out[base + 2] = r0[2] + (r1[2] - r0[2]) * e;
      out[base + 3] = o0[0] + (o1[0] - o0[0]) * e;
      out[base + 4] = o0[1] + (o1[1] - o0[1]) * e;
      out[base + 5] = o0[2] + (o1[2] - o0[2]) * e;
    }
  }

  /** Write a sampled buffer onto the bones (rest + offset). */
  private apply(buf: Float32Array): void {
    const bones = this.bones;
    const rest = this.rest;
    for (let i = 0; i < bones.length; i++) {
      const b = bones[i] as THREE.Object3D;
      const r = rest[i] as RestState;
      const base = i * 6;
      b.rotation.set(
        r.rx + (buf[base] as number),
        r.ry + (buf[base + 1] as number),
        r.rz + (buf[base + 2] as number),
      );
      b.position.set(
        r.px + (buf[base + 3] as number),
        r.py + (buf[base + 4] as number),
        r.pz + (buf[base + 5] as number),
      );
    }
  }
}
