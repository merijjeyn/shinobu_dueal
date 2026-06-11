/**
 * Clip library — all 17 contract clips, hand-keyed.
 *
 * Conventions (rig faces +Z, left = +X, right = -X):
 *  - upperArm / thigh rot.x NEGATIVE swings the limb forward (+Z),
 *    POSITIVE swings it backward.
 *  - knee rot.x positive folds the shin backward (heel up).
 *  - elbow rot.x negative flexes the forearm forward.
 *  - foot rot.x negative = toes up, positive = toes pointed.
 *  - torso/hips rot.x positive = lean forward; rot.y positive = turn left.
 *  - hips pos.y negative = crouch (added to the 0.92 rest height).
 *
 * Strike frames land EXACTLY at CLIP_INFO strike times (normalized below):
 *  attackLight1 0.16/0.38=0.4211 | attackLight2 0.15/0.36=0.4167
 *  attackLight3 0.22/0.52=0.4231 | attackHeavy  0.50/0.85=0.5882
 *  specialLight 0.45/1.10=0.4091 | specialDark  0.3548 / 0.5290 / 0.7097
 */

import type { ClipName } from '../types';
import type { ClipDef, Keyframe, Pose, Vec3Tuple, EaseName } from './animation';

const D = Math.PI / 180;
const r = (x: number, y: number, z: number): Vec3Tuple => [x * D, y * D, z * D];
const v = (x: number, y: number, z: number): Vec3Tuple => [x, y, z];
const K = (t: number, pose: Pose, ease?: EaseName): Keyframe => ({ t, pose, ease });
/** merge poses left-to-right (later bones override earlier ones) */
const M = (...poses: Pose[]): Pose => Object.assign({}, ...poses) as Pose;

// ---------------------------------------------------------------------------
// Base fighting stance — sword-ready, weight low, blade angled across.
// ---------------------------------------------------------------------------

const STANCE: Pose = {
  hips: { rot: r(2, 14, 0), pos: v(0, -0.05, 0) },
  torso: { rot: r(5, -8, 0) },
  chest: { rot: r(3, -8, 2) },
  neck: { rot: r(0, 4, 0) },
  head: { rot: r(-4, 8, -2) },
  shoulderL: { rot: r(0, 0, 4) },
  shoulderR: { rot: r(0, 0, -4) },
  upperArmL: { rot: r(-42, 14, 16) },
  elbowL: { rot: r(-58, 0, 0) },
  handL: { rot: r(-12, 0, 0) },
  upperArmR: { rot: r(-32, -10, -14) },
  elbowR: { rot: r(-54, 0, 0) },
  handR: { rot: r(-10, 0, 0) },
  katana: { rot: r(-18, 0, 10) },
  thighL: { rot: r(-12, 8, 2) },
  kneeL: { rot: r(16, 0, 0) },
  footL: { rot: r(-6, -8, 0) },
  thighR: { rot: r(-4, -12, -2) },
  kneeR: { rot: r(12, 0, 0) },
  footR: { rot: r(-8, 12, 0) },
};

// ---------------------------------------------------------------------------
// idle — breathing sword-ready stance, blade drifting in a slow figure.
// ---------------------------------------------------------------------------

const idle: ClipDef = {
  keys: [
    K(0, STANCE),
    K(
      0.25,
      M(STANCE, {
        katana: { rot: r(-14, 3, 12) },
        upperArmR: { rot: r(-34, -10, -15) },
        head: { rot: r(-5, 9, -2) },
      }),
    ),
    K(
      0.5,
      M(STANCE, {
        hips: { rot: r(2, 14, 0), pos: v(0, -0.035, 0) },
        chest: { rot: r(1, -8, 2) },
        torso: { rot: r(3.5, -8, 0) },
        shoulderL: { rot: r(0, 0, 7) },
        shoulderR: { rot: r(0, 0, -7) },
        upperArmL: { rot: r(-45, 14, 17) },
        upperArmR: { rot: r(-35, -10, -16) },
        katana: { rot: r(-12, 0, 8) },
        head: { rot: r(-6, 7, -2) },
      }),
    ),
    K(
      0.75,
      M(STANCE, {
        katana: { rot: r(-20, -3, 9) },
        head: { rot: r(-4, 10, -3) },
        hips: { rot: r(2, 14, 0), pos: v(0, -0.045, 0) },
      }),
    ),
    K(1, STANCE),
  ],
};

// ---------------------------------------------------------------------------
// run — ninja sprint. Hard forward lean, arms swept back, big strides.
// ---------------------------------------------------------------------------

const RUN_ARMS: Pose = {
  shoulderL: { rot: r(10, 0, 6) },
  shoulderR: { rot: r(10, 0, -6) },
  upperArmL: { rot: r(54, -10, 26) },
  elbowL: { rot: r(-24, 0, 0) },
  handL: { rot: r(-12, 0, 0) },
  upperArmR: { rot: r(58, 10, -24) },
  elbowR: { rot: r(-18, 0, 0) },
  handR: { rot: r(0, 0, 0) },
  katana: { rot: r(-34, 0, 0) },
};

const RUN_LEAN: Pose = {
  neck: { rot: r(-6, 0, 0) },
  head: { rot: r(-21, 0, 0) },
};

/** left-foot contact / right-foot contact + the two passing frames */
const runContactL: Pose = M(RUN_ARMS, RUN_LEAN, {
  hips: { rot: r(5, -9, 3), pos: v(0, -0.06, 0) },
  torso: { rot: r(19, 7, -2) },
  chest: { rot: r(14, 5, -2) },
  thighL: { rot: r(-52, 4, 0) },
  kneeL: { rot: r(14, 0, 0) },
  footL: { rot: r(-24, 0, 0) },
  thighR: { rot: r(36, -4, 0) },
  kneeR: { rot: r(86, 0, 0) },
  footR: { rot: r(28, 0, 0) },
});

const runPassL: Pose = M(RUN_ARMS, RUN_LEAN, {
  hips: { rot: r(7, 0, 0), pos: v(0, -0.012, 0) },
  torso: { rot: r(21, 0, 0) },
  chest: { rot: r(15, 0, 0) },
  thighL: { rot: r(10, 2, 0) },
  kneeL: { rot: r(30, 0, 0) },
  footL: { rot: r(10, 0, 0) },
  thighR: { rot: r(-16, -2, 0) },
  kneeR: { rot: r(98, 0, 0) },
  footR: { rot: r(34, 0, 0) },
});

const runContactR: Pose = M(RUN_ARMS, RUN_LEAN, {
  hips: { rot: r(5, 9, -3), pos: v(0, -0.06, 0) },
  torso: { rot: r(19, -7, 2) },
  chest: { rot: r(14, -5, 2) },
  thighR: { rot: r(-52, -4, 0) },
  kneeR: { rot: r(14, 0, 0) },
  footR: { rot: r(-24, 0, 0) },
  thighL: { rot: r(36, 4, 0) },
  kneeL: { rot: r(86, 0, 0) },
  footL: { rot: r(28, 0, 0) },
});

const runPassR: Pose = M(RUN_ARMS, RUN_LEAN, {
  hips: { rot: r(7, 0, 0), pos: v(0, -0.012, 0) },
  torso: { rot: r(21, 0, 0) },
  chest: { rot: r(15, 0, 0) },
  thighR: { rot: r(10, -2, 0) },
  kneeR: { rot: r(30, 0, 0) },
  footR: { rot: r(10, 0, 0) },
  thighL: { rot: r(-16, 2, 0) },
  kneeL: { rot: r(98, 0, 0) },
  footL: { rot: r(34, 0, 0) },
});

const run: ClipDef = {
  keys: [
    K(0, runContactL),
    K(0.25, runPassL),
    K(0.5, runContactR),
    K(0.75, runPassR),
    K(1, runContactL),
  ],
};

// ---------------------------------------------------------------------------
// jumpUp — crouch launch, then knees pull into a rising tuck.
// ---------------------------------------------------------------------------

const jumpUp: ClipDef = {
  keys: [
    K(
      0,
      M(STANCE, {
        hips: { rot: r(10, 0, 0), pos: v(0, -0.2, 0) },
        torso: { rot: r(16, 0, 0) },
        chest: { rot: r(10, 0, 0) },
        thighL: { rot: r(-55, 6, 0) },
        kneeL: { rot: r(80, 0, 0) },
        thighR: { rot: r(-55, -6, 0) },
        kneeR: { rot: r(80, 0, 0) },
        upperArmL: { rot: r(40, 0, 18) },
        upperArmR: { rot: r(44, 0, -16) },
        elbowL: { rot: r(-20, 0, 0) },
        elbowR: { rot: r(-16, 0, 0) },
        head: { rot: r(-10, 0, 0) },
      }),
    ),
    K(
      0.38,
      M(STANCE, {
        hips: { rot: r(-4, 0, 0), pos: v(0, 0.05, 0) },
        torso: { rot: r(-4, 0, 0) },
        chest: { rot: r(-6, 0, 0) },
        thighL: { rot: r(6, 4, 2) },
        kneeL: { rot: r(8, 0, 0) },
        footL: { rot: r(28, 0, 0) },
        thighR: { rot: r(6, -4, -2) },
        kneeR: { rot: r(8, 0, 0) },
        footR: { rot: r(28, 0, 0) },
        upperArmL: { rot: r(-120, 0, 30) },
        elbowL: { rot: r(-20, 0, 0) },
        upperArmR: { rot: r(-110, 0, -26) },
        elbowR: { rot: r(-16, 0, 0) },
        katana: { rot: r(-30, 0, 0) },
        head: { rot: r(-12, 0, 0) },
      }),
      'easeOut',
    ),
    K(
      1,
      M(STANCE, {
        hips: { rot: r(6, 0, 0), pos: v(0, 0, 0) },
        torso: { rot: r(8, 0, 0) },
        thighL: { rot: r(-62, 6, 0) },
        kneeL: { rot: r(72, 0, 0) },
        footL: { rot: r(18, 0, 0) },
        thighR: { rot: r(-48, -6, 0) },
        kneeR: { rot: r(64, 0, 0) },
        footR: { rot: r(22, 0, 0) },
        upperArmL: { rot: r(-70, 0, 28) },
        elbowL: { rot: r(-50, 0, 0) },
        upperArmR: { rot: r(-55, 0, -24) },
        elbowR: { rot: r(-44, 0, 0) },
        head: { rot: r(-6, 0, 0) },
      }),
    ),
  ],
};

// ---------------------------------------------------------------------------
// doubleJump — full forward flip with a hard tuck (Hikari).
// ---------------------------------------------------------------------------

const TUCK: Pose = {
  thighL: { rot: r(-112, 4, 0) },
  kneeL: { rot: r(122, 0, 0) },
  footL: { rot: r(26, 0, 0) },
  thighR: { rot: r(-112, -4, 0) },
  kneeR: { rot: r(122, 0, 0) },
  footR: { rot: r(26, 0, 0) },
  upperArmL: { rot: r(-78, 0, 14) },
  elbowL: { rot: r(-118, 0, 0) },
  upperArmR: { rot: r(-72, 0, -12) },
  elbowR: { rot: r(-110, 0, 0) },
  katana: { rot: r(-20, 0, 0) },
  torso: { rot: r(16, 0, 0) },
  chest: { rot: r(14, 0, 0) },
  head: { rot: r(24, 0, 0) },
};

const doubleJump: ClipDef = {
  keys: [
    K(
      0,
      M(STANCE, {
        hips: { rot: r(0, 0, 0), pos: v(0, -0.04, 0) },
        upperArmL: { rot: r(-130, 0, 24) },
        upperArmR: { rot: r(-120, 0, -22) },
        head: { rot: r(-10, 0, 0) },
      }),
    ),
    K(0.22, M(STANCE, TUCK, { hips: { rot: r(105, 0, 0), pos: v(0, 0.1, 0) } }), 'easeOut'),
    K(0.55, M(STANCE, TUCK, { hips: { rot: r(255, 0, 0), pos: v(0, 0.14, 0) } }), 'linear'),
    K(
      0.85,
      M(STANCE, {
        hips: { rot: r(338, 0, 0), pos: v(0, 0.05, 0) },
        thighL: { rot: r(-40, 4, 0) },
        kneeL: { rot: r(40, 0, 0) },
        thighR: { rot: r(-30, -4, 0) },
        kneeR: { rot: r(34, 0, 0) },
        upperArmL: { rot: r(-110, 0, 30) },
        upperArmR: { rot: r(-100, 0, -26) },
        elbowL: { rot: r(-30, 0, 0) },
        elbowR: { rot: r(-26, 0, 0) },
        head: { rot: r(-8, 0, 0) },
      }),
      'easeOut',
    ),
    K(
      1,
      M(STANCE, {
        hips: { rot: r(360, 0, 0), pos: v(0, 0, 0) },
        thighL: { rot: r(-18, 6, 2) },
        kneeL: { rot: r(26, 0, 0) },
        thighR: { rot: r(-10, -6, -2) },
        kneeR: { rot: r(20, 0, 0) },
        upperArmL: { rot: r(-95, 0, 34) },
        upperArmR: { rot: r(-85, 0, -30) },
        elbowL: { rot: r(-24, 0, 0) },
        elbowR: { rot: r(-20, 0, 0) },
        head: { rot: r(-10, 0, 0) },
      }),
    ),
  ],
};

// ---------------------------------------------------------------------------
// airDash — horizontal superman lunge (Kage). Body flattens, blade trails.
// ---------------------------------------------------------------------------

const airDash: ClipDef = {
  keys: [
    K(
      0,
      M(STANCE, {
        hips: { rot: r(24, -10, 0), pos: v(0, 0, 0) },
        torso: { rot: r(8, -14, 0) },
        chest: { rot: r(6, -10, 0) },
        upperArmL: { rot: r(-70, 0, 24) },
        elbowL: { rot: r(-40, 0, 0) },
        upperArmR: { rot: r(38, 0, -18) },
        elbowR: { rot: r(-14, 0, 0) },
        katana: { rot: r(-40, 0, 0) },
        head: { rot: r(-26, 6, 0) },
      }),
    ),
    K(
      0.32,
      M(STANCE, {
        hips: { rot: r(80, 0, 0), pos: v(0, 0.16, 0) },
        torso: { rot: r(4, 0, 0) },
        chest: { rot: r(2, 0, 0) },
        neck: { rot: r(-20, 0, 0) },
        head: { rot: r(-48, 0, 0) },
        upperArmL: { rot: r(-168, 0, 12) },
        elbowL: { rot: r(-4, 0, 0) },
        handL: { rot: r(0, 0, 0) },
        upperArmR: { rot: r(14, 0, -12) },
        elbowR: { rot: r(-8, 0, 0) },
        katana: { rot: r(-60, 0, 0) },
        thighL: { rot: r(4, 3, 1) },
        kneeL: { rot: r(8, 0, 0) },
        footL: { rot: r(32, 0, 0) },
        thighR: { rot: r(8, -3, -1) },
        kneeR: { rot: r(12, 0, 0) },
        footR: { rot: r(32, 0, 0) },
      }),
      'easeOut',
    ),
    K(
      1,
      M(STANCE, {
        hips: { rot: r(70, 0, 0), pos: v(0, 0.12, 0) },
        torso: { rot: r(6, 0, 0) },
        neck: { rot: r(-18, 0, 0) },
        head: { rot: r(-44, 0, 0) },
        upperArmL: { rot: r(-160, 0, 16) },
        elbowL: { rot: r(-8, 0, 0) },
        upperArmR: { rot: r(18, 0, -14) },
        elbowR: { rot: r(-10, 0, 0) },
        katana: { rot: r(-55, 0, 0) },
        thighL: { rot: r(2, 3, 1) },
        kneeL: { rot: r(14, 0, 0) },
        footL: { rot: r(30, 0, 0) },
        thighR: { rot: r(10, -3, -1) },
        kneeR: { rot: r(18, 0, 0) },
        footR: { rot: r(30, 0, 0) },
      }),
    ),
  ],
};

// ---------------------------------------------------------------------------
// fall — limbs trailing upward, slow flail between two shapes.
// ---------------------------------------------------------------------------

const fallA: Pose = M(STANCE, {
  hips: { rot: r(-6, 0, 0), pos: v(0, 0, 0) },
  torso: { rot: r(-6, 0, 2) },
  chest: { rot: r(-4, 0, 0) },
  head: { rot: r(8, 0, 0) },
  upperArmL: { rot: r(-130, 0, 40) },
  elbowL: { rot: r(-26, 0, 0) },
  upperArmR: { rot: r(-118, 0, -36) },
  elbowR: { rot: r(-20, 0, 0) },
  katana: { rot: r(-28, 0, 0) },
  thighL: { rot: r(-34, 6, 2) },
  kneeL: { rot: r(38, 0, 0) },
  footL: { rot: r(14, 0, 0) },
  thighR: { rot: r(8, -6, -2) },
  kneeR: { rot: r(26, 0, 0) },
  footR: { rot: r(24, 0, 0) },
});

const fallB: Pose = M(STANCE, {
  hips: { rot: r(-2, 0, 0), pos: v(0, 0, 0) },
  torso: { rot: r(-8, 0, -2) },
  chest: { rot: r(-4, 0, 0) },
  head: { rot: r(10, 0, 0) },
  upperArmL: { rot: r(-118, 0, 32) },
  elbowL: { rot: r(-34, 0, 0) },
  upperArmR: { rot: r(-130, 0, -42) },
  elbowR: { rot: r(-26, 0, 0) },
  katana: { rot: r(-20, 0, 0) },
  thighL: { rot: r(6, 6, 2) },
  kneeL: { rot: r(28, 0, 0) },
  footL: { rot: r(22, 0, 0) },
  thighR: { rot: r(-30, -6, -2) },
  kneeR: { rot: r(40, 0, 0) },
  footR: { rot: r(12, 0, 0) },
});

const fall: ClipDef = {
  keys: [K(0, fallA), K(0.5, fallB), K(1, fallA)],
};

// ---------------------------------------------------------------------------
// land — deep crouch absorb, arms flung forward for balance.
// ---------------------------------------------------------------------------

const land: ClipDef = {
  keys: [
    K(
      0,
      M(STANCE, {
        hips: { rot: r(8, 4, 0), pos: v(0, -0.12, 0) },
        torso: { rot: r(12, 0, 0) },
        thighL: { rot: r(-38, 8, 2) },
        kneeL: { rot: r(46, 0, 0) },
        thighR: { rot: r(-30, -10, -2) },
        kneeR: { rot: r(40, 0, 0) },
        upperArmL: { rot: r(-50, 0, 30) },
        upperArmR: { rot: r(-42, 0, -28) },
        elbowL: { rot: r(-20, 0, 0) },
        elbowR: { rot: r(-18, 0, 0) },
      }),
    ),
    K(
      0.45,
      M(STANCE, {
        hips: { rot: r(16, 6, 0), pos: v(0, -0.36, 0) },
        torso: { rot: r(24, -4, 0) },
        chest: { rot: r(14, -4, 0) },
        head: { rot: r(-16, 4, 0) },
        thighL: { rot: r(-74, 10, 2) },
        kneeL: { rot: r(98, 0, 0) },
        footL: { rot: r(-18, -6, 0) },
        thighR: { rot: r(-62, -14, -2) },
        kneeR: { rot: r(92, 0, 0) },
        footR: { rot: r(-14, 10, 0) },
        upperArmL: { rot: r(-58, 0, 44) },
        elbowL: { rot: r(-14, 0, 0) },
        upperArmR: { rot: r(-50, 0, -42) },
        elbowR: { rot: r(-12, 0, 0) },
        katana: { rot: r(-10, 0, 20) },
      }),
      'easeOut',
    ),
    K(
      1,
      M(STANCE, {
        hips: { rot: r(8, 10, 0), pos: v(0, -0.18, 0) },
        torso: { rot: r(12, -6, 0) },
        thighL: { rot: r(-40, 8, 2) },
        kneeL: { rot: r(56, 0, 0) },
        thighR: { rot: r(-30, -12, -2) },
        kneeR: { rot: r(48, 0, 0) },
      }),
    ),
  ],
};

// ---------------------------------------------------------------------------
// attackLight1 — forehand slash, right to left. Strike at u=0.4211.
// ---------------------------------------------------------------------------

const attackLight1: ClipDef = {
  keys: [
    K(0, STANCE),
    K(
      0.2,
      M(STANCE, {
        // wind up: coil right, blade cocked high behind the right shoulder
        hips: { rot: r(2, -16, 0), pos: v(0, -0.07, 0) },
        torso: { rot: r(6, -30, 0) },
        chest: { rot: r(4, -24, 0) },
        head: { rot: r(-4, 34, -2) },
        upperArmR: { rot: r(-72, -48, -36) },
        elbowR: { rot: r(-74, 0, 0) },
        handR: { rot: r(-16, 0, 0) },
        katana: { rot: r(-34, 0, 42) },
        upperArmL: { rot: r(-58, 30, 10) },
        elbowL: { rot: r(-78, 0, 0) },
        thighL: { rot: r(-16, 10, 2) },
        kneeL: { rot: r(20, 0, 0) },
      }),
    ),
    K(
      0.4211,
      M(STANCE, {
        // STRIKE: blade rips across to the front-left, arm fully extended
        hips: { rot: r(4, 16, 0), pos: v(0, -0.09, 0) },
        torso: { rot: r(13, 30, 0) },
        chest: { rot: r(9, 24, -4) },
        head: { rot: r(-6, -18, 0) },
        upperArmR: { rot: r(-96, 26, 6) },
        elbowR: { rot: r(-8, 0, 0) },
        handR: { rot: r(0, 0, 0) },
        katana: { rot: r(6, 0, -64) },
        upperArmL: { rot: r(-20, 0, 14) },
        elbowL: { rot: r(-86, 0, 0) },
        thighL: { rot: r(-34, 8, 2) },
        kneeL: { rot: r(34, 0, 0) },
        thighR: { rot: r(14, -12, -2) },
        kneeR: { rot: r(16, 0, 0) },
      }),
      'easeOut',
    ),
    K(
      0.58,
      M(STANCE, {
        // follow-through, blade carried low past the left hip
        hips: { rot: r(4, 20, 0), pos: v(0, -0.09, 0) },
        torso: { rot: r(14, 34, 0) },
        chest: { rot: r(9, 26, -4) },
        head: { rot: r(-6, -20, 0) },
        upperArmR: { rot: r(-72, 38, 14) },
        elbowR: { rot: r(-16, 0, 0) },
        katana: { rot: r(14, 0, -76) },
        upperArmL: { rot: r(-12, 0, 16) },
        elbowL: { rot: r(-70, 0, 0) },
      }),
    ),
    K(
      1,
      M(STANCE, {
        // chain-ready: blade resting low-left, primed for the backhand
        hips: { rot: r(2, 16, 0), pos: v(0, -0.06, 0) },
        torso: { rot: r(8, 20, 0) },
        chest: { rot: r(5, 14, 0) },
        upperArmR: { rot: r(-56, 28, 4) },
        elbowR: { rot: r(-34, 0, 0) },
        katana: { rot: r(-2, 0, -48) },
        upperArmL: { rot: r(-34, 8, 14) },
        elbowL: { rot: r(-62, 0, 0) },
      }),
    ),
  ],
};

// ---------------------------------------------------------------------------
// attackLight2 — backhand slash, left to right. Strike at u=0.4167.
// ---------------------------------------------------------------------------

const attackLight2: ClipDef = {
  keys: [
    K(
      0,
      M(STANCE, {
        // begins where attackLight1 ends — blade low on the left
        hips: { rot: r(2, 16, 0), pos: v(0, -0.06, 0) },
        torso: { rot: r(8, 20, 0) },
        chest: { rot: r(5, 14, 0) },
        upperArmR: { rot: r(-56, 28, 4) },
        elbowR: { rot: r(-34, 0, 0) },
        katana: { rot: r(-2, 0, -48) },
        upperArmL: { rot: r(-34, 8, 14) },
        elbowL: { rot: r(-62, 0, 0) },
      }),
    ),
    K(
      0.17,
      M(STANCE, {
        // quick lift: wrist cocks the blade up on the left side
        hips: { rot: r(2, 22, 0), pos: v(0, -0.07, 0) },
        torso: { rot: r(6, 30, 0) },
        chest: { rot: r(4, 22, 0) },
        head: { rot: r(-4, -22, 0) },
        upperArmR: { rot: r(-92, 42, 10) },
        elbowR: { rot: r(-52, 0, 0) },
        handR: { rot: r(-14, 0, 0) },
        katana: { rot: r(-26, 0, -54) },
        upperArmL: { rot: r(-26, 0, 12) },
        elbowL: { rot: r(-58, 0, 0) },
      }),
    ),
    K(
      0.4167,
      M(STANCE, {
        // STRIKE: savage backhand rip across to the right
        hips: { rot: r(4, -18, 0), pos: v(0, -0.09, 0) },
        torso: { rot: r(12, -28, 0) },
        chest: { rot: r(8, -22, 4) },
        head: { rot: r(-6, 20, 0) },
        upperArmR: { rot: r(-94, -36, -16) },
        elbowR: { rot: r(-6, 0, 0) },
        handR: { rot: r(0, 0, 0) },
        katana: { rot: r(4, 0, 70) },
        upperArmL: { rot: r(-44, 24, 20) },
        elbowL: { rot: r(-80, 0, 0) },
        thighR: { rot: r(-30, -10, -2) },
        kneeR: { rot: r(30, 0, 0) },
        thighL: { rot: r(12, 10, 2) },
        kneeL: { rot: r(16, 0, 0) },
      }),
      'easeOut',
    ),
    K(
      0.58,
      M(STANCE, {
        // follow-through past the right hip
        hips: { rot: r(4, -22, 0), pos: v(0, -0.09, 0) },
        torso: { rot: r(13, -32, 0) },
        chest: { rot: r(8, -24, 4) },
        upperArmR: { rot: r(-66, -44, -22) },
        elbowR: { rot: r(-18, 0, 0) },
        katana: { rot: r(12, 0, 82) },
      }),
    ),
    K(
      1,
      M(STANCE, {
        // ready on the right — primed for the spin finisher
        hips: { rot: r(2, -14, 0), pos: v(0, -0.06, 0) },
        torso: { rot: r(7, -22, 0) },
        chest: { rot: r(5, -16, 2) },
        upperArmR: { rot: r(-52, -34, -18) },
        elbowR: { rot: r(-40, 0, 0) },
        katana: { rot: r(-6, 0, 52) },
      }),
    ),
  ],
};

// ---------------------------------------------------------------------------
// attackLight3 — spinning finisher: full 360° body spin, blade extended.
// Strike at u=0.4231.
// ---------------------------------------------------------------------------

const attackLight3: ClipDef = {
  keys: [
    K(
      0,
      M(STANCE, {
        hips: { rot: r(2, -14, 0), pos: v(0, -0.06, 0) },
        torso: { rot: r(7, -22, 0) },
        upperArmR: { rot: r(-52, -34, -18) },
        elbowR: { rot: r(-40, 0, 0) },
        katana: { rot: r(-6, 0, 52) },
      }),
    ),
    K(
      0.16,
      M(STANCE, {
        // deep coil: crouch and wind hard to the right, blade tucked
        hips: { rot: r(4, -44, 0), pos: v(0, -0.13, 0) },
        torso: { rot: r(8, -26, 0) },
        chest: { rot: r(6, -18, 0) },
        head: { rot: r(-4, 44, 0) },
        upperArmR: { rot: r(-60, -46, -28) },
        elbowR: { rot: r(-70, 0, 0) },
        katana: { rot: r(-20, 0, 60) },
        upperArmL: { rot: r(-50, 26, 16) },
        elbowL: { rot: r(-84, 0, 0) },
        thighL: { rot: r(-20, 14, 2) },
        kneeL: { rot: r(28, 0, 0) },
      }),
    ),
    K(
      0.4231,
      M(STANCE, {
        // STRIKE: whirling cut — body whipped 200° around, arm horizontal
        hips: { rot: r(4, 205, 0), pos: v(0, -0.11, 0) },
        torso: { rot: r(10, 14, 0) },
        chest: { rot: r(7, 10, 0) },
        head: { rot: r(-4, -10, 0) },
        upperArmR: { rot: r(-90, 8, -2) },
        elbowR: { rot: r(-4, 0, 0) },
        handR: { rot: r(0, 0, 0) },
        katana: { rot: r(0, 0, -86) },
        upperArmL: { rot: r(-66, 0, 52) },
        elbowL: { rot: r(-20, 0, 0) },
        thighL: { rot: r(-26, 16, 4) },
        kneeL: { rot: r(30, 0, 0) },
        thighR: { rot: r(-18, -16, -4) },
        kneeR: { rot: r(26, 0, 0) },
      }),
      'easeOut',
    ),
    K(
      0.62,
      M(STANCE, {
        // spin carries on through 330°
        hips: { rot: r(5, 330, 0), pos: v(0, -0.12, 0) },
        torso: { rot: r(10, 8, 0) },
        upperArmR: { rot: r(-86, 14, -2) },
        elbowR: { rot: r(-8, 0, 0) },
        katana: { rot: r(4, 0, -86) },
        upperArmL: { rot: r(-60, 0, 46) },
      }),
      'linear',
    ),
    K(
      0.8,
      M(STANCE, {
        // land the spin: settle low, blade finishing down-right
        hips: { rot: r(4, 360, 0), pos: v(0, -0.15, 0) },
        torso: { rot: r(12, -10, 0) },
        chest: { rot: r(8, -8, 0) },
        upperArmR: { rot: r(-44, -16, -14) },
        elbowR: { rot: r(-24, 0, 0) },
        katana: { rot: r(-8, 0, 36) },
        upperArmL: { rot: r(-44, 14, 18) },
        elbowL: { rot: r(-64, 0, 0) },
        thighL: { rot: r(-26, 10, 2) },
        kneeL: { rot: r(36, 0, 0) },
        thighR: { rot: r(-14, -14, -2) },
        kneeR: { rot: r(28, 0, 0) },
      }),
      'easeOut',
    ),
    K(
      1,
      M(STANCE, {
        hips: { rot: r(2, 374, 0), pos: v(0, -0.05, 0) }, // 374 ≡ stance yaw 14
      }),
    ),
  ],
};

// ---------------------------------------------------------------------------
// attackHeavy — two-hand overhead chop, long windup. Strike at u=0.5882.
// ---------------------------------------------------------------------------

const attackHeavy: ClipDef = {
  keys: [
    K(0, STANCE),
    K(
      0.24,
      M(STANCE, {
        // gather: sink, both hands begin raising the blade
        hips: { rot: r(4, -10, 0), pos: v(0, -0.12, 0) },
        torso: { rot: r(8, -14, 0) },
        chest: { rot: r(4, -10, 0) },
        upperArmR: { rot: r(-110, -16, -14) },
        elbowR: { rot: r(-48, 0, 0) },
        katana: { rot: r(10, 0, 8) },
        upperArmL: { rot: r(-100, 10, 14) },
        elbowL: { rot: r(-54, 0, 0) },
      }),
    ),
    K(
      0.47,
      M(STANCE, {
        // full overhead: arched back, blade hanging behind, on the rise
        hips: { rot: r(-4, 0, 0), pos: v(0, -0.02, 0) },
        torso: { rot: r(-9, 0, 0) },
        chest: { rot: r(-13, 0, 0) },
        head: { rot: r(-12, 0, 0) },
        upperArmR: { rot: r(-172, -6, -8) },
        elbowR: { rot: r(-28, 0, 0) },
        handR: { rot: r(-12, 0, 0) },
        katana: { rot: r(38, 0, 0) },
        upperArmL: { rot: r(-164, 6, 10) },
        elbowL: { rot: r(-32, 0, 0) },
        thighL: { rot: r(-8, 6, 2) },
        kneeL: { rot: r(8, 0, 0) },
        thighR: { rot: r(-2, -8, -2) },
        kneeR: { rot: r(6, 0, 0) },
      }),
    ),
    K(
      0.5882,
      M(STANCE, {
        // STRIKE: violent chop — whole body folds forward, deep front stance
        hips: { rot: r(10, 0, 0), pos: v(0, -0.24, 0) },
        torso: { rot: r(36, 0, 0) },
        chest: { rot: r(22, 0, 0) },
        neck: { rot: r(4, 0, 0) },
        head: { rot: r(8, 0, 0) },
        upperArmR: { rot: r(-58, -6, -8) },
        elbowR: { rot: r(-6, 0, 0) },
        handR: { rot: r(6, 0, 0) },
        katana: { rot: r(-16, 0, 0) },
        upperArmL: { rot: r(-52, 6, 10) },
        elbowL: { rot: r(-10, 0, 0) },
        thighL: { rot: r(-58, 6, 2) },
        kneeL: { rot: r(64, 0, 0) },
        footL: { rot: r(-12, -6, 0) },
        thighR: { rot: r(30, -8, -2) },
        kneeR: { rot: r(14, 0, 0) },
        footR: { rot: r(28, 10, 0) },
      }),
      'easeOut',
    ),
    K(
      0.72,
      M(STANCE, {
        // buried follow-through, weight settled
        hips: { rot: r(11, 0, 0), pos: v(0, -0.26, 0) },
        torso: { rot: r(38, 0, 0) },
        chest: { rot: r(23, 0, 0) },
        head: { rot: r(6, 0, 0) },
        upperArmR: { rot: r(-52, -6, -8) },
        elbowR: { rot: r(-8, 0, 0) },
        katana: { rot: r(-20, 0, 0) },
        upperArmL: { rot: r(-46, 6, 10) },
        elbowL: { rot: r(-12, 0, 0) },
        thighL: { rot: r(-58, 6, 2) },
        kneeL: { rot: r(64, 0, 0) },
        thighR: { rot: r(30, -8, -2) },
        kneeR: { rot: r(14, 0, 0) },
      }),
    ),
    K(
      1,
      M(STANCE, {
        hips: { rot: r(4, 8, 0), pos: v(0, -0.12, 0) },
        torso: { rot: r(14, -4, 0) },
        chest: { rot: r(8, -4, 0) },
        thighL: { rot: r(-30, 8, 2) },
        kneeL: { rot: r(36, 0, 0) },
        thighR: { rot: r(8, -10, -2) },
        kneeR: { rot: r(14, 0, 0) },
      }),
    ),
  ],
};

// ---------------------------------------------------------------------------
// specialLight — "Solar Rend": coiled crouch, then a blinding lunging stab.
// Strike at u=0.4091; the lunge holds while gameplay carries the dash.
// ---------------------------------------------------------------------------

const LUNGE: Pose = {
  hips: { rot: r(14, 0, 0), pos: v(0, -0.14, 0) },
  torso: { rot: r(22, -4, 0) },
  chest: { rot: r(14, -4, 0) },
  neck: { rot: r(-10, 0, 0) },
  head: { rot: r(-22, 4, 0) },
  upperArmR: { rot: r(-96, -4, -2) },
  elbowR: { rot: r(0, 0, 0) },
  handR: { rot: r(0, 0, 0) },
  katana: { rot: r(86, 0, 0) }, // blade dead ahead, along the arm line
  upperArmL: { rot: r(38, 0, 28) },
  elbowL: { rot: r(-10, 0, 0) },
  thighL: { rot: r(-64, 6, 2) },
  kneeL: { rot: r(78, 0, 0) },
  footL: { rot: r(-16, -4, 0) },
  thighR: { rot: r(38, -6, -2) },
  kneeR: { rot: r(10, 0, 0) },
  footR: { rot: r(34, 8, 0) },
};

const specialLight: ClipDef = {
  keys: [
    K(0, STANCE),
    K(
      0.18,
      M(STANCE, {
        // draw the blade back to the right hip, both hands, sinking
        hips: { rot: r(4, -28, 0), pos: v(0, -0.16, 0) },
        torso: { rot: r(8, -26, 0) },
        chest: { rot: r(5, -18, 0) },
        head: { rot: r(-6, 40, 0) },
        upperArmR: { rot: r(-18, -28, -20) },
        elbowR: { rot: r(-56, 0, 0) },
        katana: { rot: r(64, 0, 0) },
        upperArmL: { rot: r(-36, 34, 8) },
        elbowL: { rot: r(-96, 0, 0) },
        thighL: { rot: r(-26, 12, 2) },
        kneeL: { rot: r(34, 0, 0) },
      }),
    ),
    K(
      0.33,
      M(STANCE, {
        // full compression — coiled spring, blade humming at the hip
        hips: { rot: r(6, -34, 0), pos: v(0, -0.22, 0) },
        torso: { rot: r(10, -28, 0) },
        chest: { rot: r(6, -20, 0) },
        head: { rot: r(-8, 46, 0) },
        upperArmR: { rot: r(-14, -30, -22) },
        elbowR: { rot: r(-62, 0, 0) },
        katana: { rot: r(68, 0, 0) },
        upperArmL: { rot: r(-38, 36, 8) },
        elbowL: { rot: r(-100, 0, 0) },
        thighL: { rot: r(-34, 14, 2) },
        kneeL: { rot: r(44, 0, 0) },
        thighR: { rot: r(-8, -14, -2) },
        kneeR: { rot: r(22, 0, 0) },
      }),
    ),
    // STRIKE: explode forward — blade dead ahead
    K(0.4091, M(STANCE, LUNGE), 'easeOut'),
    K(0.62, M(STANCE, LUNGE, { katana: { rot: r(84, 0, 6) }, head: { rot: r(-24, 2, 0) } }), 'linear'),
    K(
      0.8,
      M(STANCE, {
        // unwind with a rising flourish, blade sweeping out right
        hips: { rot: r(2, -6, 0), pos: v(0, -0.08, 0) },
        torso: { rot: r(6, -14, 0) },
        chest: { rot: r(4, -10, 0) },
        upperArmR: { rot: r(-70, -40, -26) },
        elbowR: { rot: r(-26, 0, 0) },
        katana: { rot: r(-12, 0, 46) },
        upperArmL: { rot: r(-44, 16, 18) },
        elbowL: { rot: r(-62, 0, 0) },
      }),
    ),
    K(1, STANCE),
  ],
};

// ---------------------------------------------------------------------------
// specialDark — "Void Step": coil, then three savage rends; gameplay
// teleports the body between them. Strikes at u=0.3548 / 0.5290 / 0.7097.
// ---------------------------------------------------------------------------

const specialDark: ClipDef = {
  keys: [
    K(0, STANCE),
    K(
      0.14,
      M(STANCE, {
        // gather the dark: crouch low, arms crossing, blade behind the neck
        hips: { rot: r(8, 0, 0), pos: v(0, -0.2, 0) },
        torso: { rot: r(14, 0, 0) },
        chest: { rot: r(8, 0, 0) },
        head: { rot: r(14, 0, 0) },
        upperArmR: { rot: r(-150, -40, -20) },
        elbowR: { rot: r(-70, 0, 0) },
        katana: { rot: r(40, 0, 30) },
        upperArmL: { rot: r(-40, 50, 6) },
        elbowL: { rot: r(-110, 0, 0) },
        thighL: { rot: r(-40, 8, 2) },
        kneeL: { rot: r(52, 0, 0) },
        thighR: { rot: r(-34, -10, -2) },
        kneeR: { rot: r(46, 0, 0) },
      }),
    ),
    K(
      0.27,
      M(STANCE, {
        // vanish coil — wrapped tight, ready to erupt
        hips: { rot: r(10, -20, 0), pos: v(0, -0.26, 0) },
        torso: { rot: r(16, -16, 0) },
        chest: { rot: r(10, -10, 0) },
        head: { rot: r(18, 10, 0) },
        upperArmR: { rot: r(-156, -44, -22) },
        elbowR: { rot: r(-76, 0, 0) },
        katana: { rot: r(44, 0, 34) },
        upperArmL: { rot: r(-44, 54, 6) },
        elbowL: { rot: r(-116, 0, 0) },
        thighL: { rot: r(-48, 10, 2) },
        kneeL: { rot: r(60, 0, 0) },
        thighR: { rot: r(-40, -12, -2) },
        kneeR: { rot: r(54, 0, 0) },
      }),
    ),
    K(
      0.3548,
      M(STANCE, {
        // STRIKE 1: diagonal rend, high-right to low-left, full commitment
        hips: { rot: r(6, 18, 0), pos: v(0, -0.15, 0) },
        torso: { rot: r(30, 24, 0) },
        chest: { rot: r(18, 18, -4) },
        head: { rot: r(-8, -16, 0) },
        upperArmR: { rot: r(-70, 30, 8) },
        elbowR: { rot: r(-6, 0, 0) },
        handR: { rot: r(4, 0, 0) },
        katana: { rot: r(10, 0, -58) },
        upperArmL: { rot: r(2, 0, 24) },
        elbowL: { rot: r(-40, 0, 0) },
        thighL: { rot: r(-50, 8, 2) },
        kneeL: { rot: r(58, 0, 0) },
        thighR: { rot: r(26, -10, -2) },
        kneeR: { rot: r(14, 0, 0) },
      }),
      'easeOut',
    ),
    K(
      0.44,
      M(STANCE, {
        // recoil into the second wind — blade whipping up the left side
        hips: { rot: r(4, 26, 0), pos: v(0, -0.12, 0) },
        torso: { rot: r(8, 32, 0) },
        chest: { rot: r(5, 24, 0) },
        head: { rot: r(-4, -26, 0) },
        upperArmR: { rot: r(-100, 44, 14) },
        elbowR: { rot: r(-58, 0, 0) },
        katana: { rot: r(-30, 0, -52) },
        upperArmL: { rot: r(-30, 10, 14) },
        elbowL: { rot: r(-70, 0, 0) },
      }),
    ),
    K(
      0.529,
      M(STANCE, {
        // STRIKE 2: rising reverse cut, left to high-right, body stretched
        hips: { rot: r(-2, -22, 0), pos: v(0, -0.06, 0) },
        torso: { rot: r(-10, -28, 0) },
        chest: { rot: r(-8, -20, 4) },
        head: { rot: r(-10, 22, 0) },
        upperArmR: { rot: r(-126, -34, -22) },
        elbowR: { rot: r(-8, 0, 0) },
        handR: { rot: r(-6, 0, 0) },
        katana: { rot: r(-22, 0, 64) },
        upperArmL: { rot: r(28, 0, 26) },
        elbowL: { rot: r(-16, 0, 0) },
        thighR: { rot: r(-36, -10, -2) },
        kneeR: { rot: r(38, 0, 0) },
        thighL: { rot: r(16, 10, 2) },
        kneeL: { rot: r(12, 0, 0) },
      }),
      'easeOut',
    ),
    K(
      0.63,
      M(STANCE, {
        // gather overhead with both hands for the kill stroke
        hips: { rot: r(-4, -36, 0), pos: v(0, -0.1, 0) },
        torso: { rot: r(-10, -18, 0) },
        chest: { rot: r(-12, -12, 0) },
        head: { rot: r(-10, 18, 0) },
        upperArmR: { rot: r(-168, -10, -10) },
        elbowR: { rot: r(-30, 0, 0) },
        katana: { rot: r(36, 0, 6) },
        upperArmL: { rot: r(-158, 8, 12) },
        elbowL: { rot: r(-34, 0, 0) },
      }),
    ),
    K(
      0.7097,
      M(STANCE, {
        // STRIKE 3: full-body overhead rend, twisting through the target
        hips: { rot: r(12, 130, 0), pos: v(0, -0.26, 0) },
        torso: { rot: r(40, 18, 0) },
        chest: { rot: r(24, 12, 0) },
        neck: { rot: r(4, 0, 0) },
        head: { rot: r(8, -10, 0) },
        upperArmR: { rot: r(-54, -4, -6) },
        elbowR: { rot: r(-6, 0, 0) },
        handR: { rot: r(6, 0, 0) },
        katana: { rot: r(-18, 0, -8) },
        upperArmL: { rot: r(-48, 4, 10) },
        elbowL: { rot: r(-12, 0, 0) },
        thighL: { rot: r(-58, 8, 2) },
        kneeL: { rot: r(66, 0, 0) },
        thighR: { rot: r(28, -8, -2) },
        kneeR: { rot: r(16, 0, 0) },
      }),
      'easeOut',
    ),
    K(
      0.84,
      M(STANCE, {
        // blade buried, shoulders heaving in the after-silence
        hips: { rot: r(11, 138, 0), pos: v(0, -0.26, 0) },
        torso: { rot: r(38, 14, 0) },
        chest: { rot: r(22, 10, 0) },
        head: { rot: r(10, -8, 0) },
        upperArmR: { rot: r(-50, -4, -6) },
        elbowR: { rot: r(-10, 0, 0) },
        katana: { rot: r(-22, 0, -8) },
        upperArmL: { rot: r(-44, 4, 10) },
        elbowL: { rot: r(-16, 0, 0) },
        thighL: { rot: r(-58, 8, 2) },
        kneeL: { rot: r(66, 0, 0) },
        thighR: { rot: r(28, -8, -2) },
        kneeR: { rot: r(16, 0, 0) },
      }),
    ),
    K(
      1,
      M(STANCE, {
        hips: { rot: r(2, 14, 0), pos: v(0, -0.05, 0) }, // unwind back to stance
      }),
    ),
  ],
};

// ---------------------------------------------------------------------------
// hit — sharp head/torso recoil, then recover.
// ---------------------------------------------------------------------------

const hit: ClipDef = {
  keys: [
    K(
      0,
      M(STANCE, {
        hips: { rot: r(-6, 8, 0), pos: v(0, -0.04, -0.07) },
        torso: { rot: r(-16, -4, 3) },
        chest: { rot: r(-12, -4, 0) },
        neck: { rot: r(-8, 0, 0) },
        head: { rot: r(-24, -10, 4) },
        upperArmL: { rot: r(-58, 8, 26) },
        elbowL: { rot: r(-40, 0, 0) },
        upperArmR: { rot: r(-46, -8, -24) },
        elbowR: { rot: r(-36, 0, 0) },
        katana: { rot: r(-6, 0, 16) },
        thighL: { rot: r(-18, 8, 2) },
        kneeL: { rot: r(24, 0, 0) },
        thighR: { rot: r(4, -12, -2) },
        kneeR: { rot: r(18, 0, 0) },
      }),
    ),
    K(
      0.45,
      M(STANCE, {
        hips: { rot: r(-3, 10, 0), pos: v(0, -0.05, -0.04) },
        torso: { rot: r(-8, -6, 2) },
        chest: { rot: r(-6, -6, 0) },
        head: { rot: r(-14, -4, 2) },
      }),
      'easeOut',
    ),
    K(1, STANCE),
  ],
};

// ---------------------------------------------------------------------------
// knockdown — blasted off the feet, lands flat on the back.
// ---------------------------------------------------------------------------

const knockdown: ClipDef = {
  keys: [
    K(
      0,
      M(STANCE, {
        hips: { rot: r(-12, 0, 0), pos: v(0, -0.05, -0.06) },
        torso: { rot: r(-20, 0, 4) },
        chest: { rot: r(-12, 0, 0) },
        head: { rot: r(-26, -8, 0) },
        upperArmL: { rot: r(-80, 0, 34) },
        elbowL: { rot: r(-30, 0, 0) },
        upperArmR: { rot: r(-70, 0, -32) },
        elbowR: { rot: r(-26, 0, 0) },
        katana: { rot: r(-12, 0, 14) },
      }),
    ),
    K(
      0.3,
      M(STANCE, {
        // airborne, tipping backward
        hips: { rot: r(-55, 0, 0), pos: v(0, -0.22, -0.14) },
        torso: { rot: r(-10, 0, 4) },
        chest: { rot: r(-6, 0, 0) },
        head: { rot: r(-22, 0, 0) },
        upperArmL: { rot: r(-120, 0, 44) },
        elbowL: { rot: r(-20, 0, 0) },
        upperArmR: { rot: r(-110, 0, -42) },
        elbowR: { rot: r(-18, 0, 0) },
        katana: { rot: r(-20, 0, 0) },
        thighL: { rot: r(-42, 6, 2) },
        kneeL: { rot: r(44, 0, 0) },
        thighR: { rot: r(-34, -6, -2) },
        kneeR: { rot: r(38, 0, 0) },
      }),
      'easeIn',
    ),
    K(
      0.52,
      M(STANCE, {
        // IMPACT: flat on the back, knees up, arms thrown wide
        hips: { rot: r(-86, 0, 0), pos: v(0, -0.74, -0.24) },
        torso: { rot: r(2, 0, 0) },
        chest: { rot: r(2, 0, 0) },
        neck: { rot: r(6, 0, 0) },
        head: { rot: r(18, 0, 0) },
        upperArmL: { rot: r(-30, 0, 72) },
        elbowL: { rot: r(-14, 0, 0) },
        upperArmR: { rot: r(-26, 0, -70) },
        elbowR: { rot: r(-12, 0, 0) },
        katana: { rot: r(-10, 0, 0) },
        thighL: { rot: r(-44, 8, 2) },
        kneeL: { rot: r(56, 0, 0) },
        footL: { rot: r(12, 0, 0) },
        thighR: { rot: r(-36, -8, -2) },
        kneeR: { rot: r(48, 0, 0) },
        footR: { rot: r(12, 0, 0) },
      }),
      'easeOut',
    ),
    K(
      0.68,
      M(STANCE, {
        // small bounce — legs start to drop
        hips: { rot: r(-87, 0, 0), pos: v(0, -0.7, -0.27) },
        torso: { rot: r(1, 0, 0) },
        chest: { rot: r(1, 0, 0) },
        head: { rot: r(10, 0, 0) },
        upperArmL: { rot: r(-24, 0, 76) },
        upperArmR: { rot: r(-20, 0, -74) },
        thighL: { rot: r(-20, 8, 2) },
        kneeL: { rot: r(26, 0, 0) },
        thighR: { rot: r(-14, -8, -2) },
        kneeR: { rot: r(22, 0, 0) },
      }),
      'easeOut',
    ),
    K(
      1,
      M(STANCE, {
        // settled flat, limp
        hips: { rot: r(-88, 0, 0), pos: v(0, -0.76, -0.3) },
        torso: { rot: r(0, 0, 0) },
        chest: { rot: r(0, 0, 0) },
        neck: { rot: r(2, 0, 0) },
        head: { rot: r(4, 6, 0) },
        upperArmL: { rot: r(-18, 0, 78) },
        elbowL: { rot: r(-8, 0, 0) },
        upperArmR: { rot: r(-14, 0, -76) },
        elbowR: { rot: r(-6, 0, 0) },
        katana: { rot: r(-6, 0, 0) },
        thighL: { rot: r(-8, 8, 2) },
        kneeL: { rot: r(10, 0, 0) },
        footL: { rot: r(22, 0, 0) },
        thighR: { rot: r(-4, -8, -2) },
        kneeR: { rot: r(8, 0, 0) },
        footR: { rot: r(22, 0, 0) },
      }),
    ),
  ],
};

// ---------------------------------------------------------------------------
// ko — final collapse: knees buckle, pitches forward, face-down. Clamps at
// the last frame so the body stays down.
// ---------------------------------------------------------------------------

const ko: ClipDef = {
  keys: [
    K(
      0,
      M(STANCE, {
        // staggered — everything going slack
        hips: { rot: r(6, 6, 2), pos: v(0, -0.08, 0) },
        torso: { rot: r(12, 6, -3) },
        chest: { rot: r(8, 4, 0) },
        head: { rot: r(16, -6, 4) },
        upperArmL: { rot: r(-6, 0, 10) },
        elbowL: { rot: r(-12, 0, 0) },
        upperArmR: { rot: r(-4, 0, -10) },
        elbowR: { rot: r(-10, 0, 0) },
        katana: { rot: r(-30, 0, 0) },
        thighL: { rot: r(-14, 8, 2) },
        kneeL: { rot: r(20, 0, 0) },
        thighR: { rot: r(-8, -10, -2) },
        kneeR: { rot: r(16, 0, 0) },
      }),
    ),
    K(
      0.22,
      M(STANCE, {
        // knees buckle
        hips: { rot: r(10, 4, 2), pos: v(0, -0.42, 0) },
        torso: { rot: r(18, 4, -4) },
        chest: { rot: r(12, 2, 0) },
        head: { rot: r(26, -4, 6) },
        upperArmL: { rot: r(0, 0, 8) },
        elbowL: { rot: r(-8, 0, 0) },
        upperArmR: { rot: r(2, 0, -8) },
        elbowR: { rot: r(-6, 0, 0) },
        katana: { rot: r(-36, 0, 0) },
        thighL: { rot: r(-66, 8, 2) },
        kneeL: { rot: r(98, 0, 0) },
        thighR: { rot: r(-60, -10, -2) },
        kneeR: { rot: r(94, 0, 0) },
      }),
    ),
    K(
      0.45,
      M(STANCE, {
        // slumped kneel
        hips: { rot: r(14, 2, 2), pos: v(0, -0.62, 0) },
        torso: { rot: r(26, 2, -4) },
        chest: { rot: r(16, 0, 0) },
        head: { rot: r(32, 0, 6) },
        upperArmL: { rot: r(4, 0, 8) },
        upperArmR: { rot: r(6, 0, -8) },
        katana: { rot: r(-40, 0, 0) },
        thighL: { rot: r(-92, 8, 2) },
        kneeL: { rot: r(124, 0, 0) },
        footL: { rot: r(30, 0, 0) },
        thighR: { rot: r(-86, -10, -2) },
        kneeR: { rot: r(120, 0, 0) },
        footR: { rot: r(30, 0, 0) },
      }),
      'easeIn',
    ),
    K(
      0.7,
      M(STANCE, {
        // pitching forward
        hips: { rot: r(56, 0, 2), pos: v(0, -0.7, 0.12) },
        torso: { rot: r(18, 0, -2) },
        chest: { rot: r(10, 0, 0) },
        head: { rot: r(10, 8, 0) },
        upperArmL: { rot: r(-70, 0, 22) },
        elbowL: { rot: r(-18, 0, 0) },
        upperArmR: { rot: r(-62, 0, -20) },
        elbowR: { rot: r(-16, 0, 0) },
        katana: { rot: r(-20, 0, 0) },
        thighL: { rot: r(-50, 6, 2) },
        kneeL: { rot: r(70, 0, 0) },
        thighR: { rot: r(-44, -8, -2) },
        kneeR: { rot: r(66, 0, 0) },
      }),
      'easeIn',
    ),
    K(
      0.88,
      M(STANCE, {
        // face-down impact, sprawled
        hips: { rot: r(83, 0, 3), pos: v(0, -0.8, 0.24) },
        torso: { rot: r(3, 0, -2) },
        chest: { rot: r(2, 0, 0) },
        neck: { rot: r(-4, 0, 0) },
        head: { rot: r(-8, 24, 0) },
        upperArmL: { rot: r(-148, 0, 30) },
        elbowL: { rot: r(-10, 0, 0) },
        upperArmR: { rot: r(-20, 0, -54) },
        elbowR: { rot: r(-14, 0, 0) },
        katana: { rot: r(-8, 0, 0) },
        thighL: { rot: r(6, 4, 2) },
        kneeL: { rot: r(12, 0, 0) },
        footL: { rot: r(36, 0, 0) },
        thighR: { rot: r(10, -4, -2) },
        kneeR: { rot: r(16, 0, 0) },
        footR: { rot: r(36, 0, 0) },
      }),
      'easeOut',
    ),
    K(
      1,
      M(STANCE, {
        // utterly still
        hips: { rot: r(85, 0, 3), pos: v(0, -0.83, 0.26) },
        torso: { rot: r(1, 0, -2) },
        chest: { rot: r(0, 0, 0) },
        neck: { rot: r(-4, 0, 0) },
        head: { rot: r(-10, 26, 0) },
        upperArmL: { rot: r(-152, 0, 32) },
        elbowL: { rot: r(-8, 0, 0) },
        upperArmR: { rot: r(-16, 0, -56) },
        elbowR: { rot: r(-12, 0, 0) },
        katana: { rot: r(-6, 0, 0) },
        thighL: { rot: r(8, 4, 2) },
        kneeL: { rot: r(10, 0, 0) },
        footL: { rot: r(38, 0, 0) },
        thighR: { rot: r(12, -4, -2) },
        kneeR: { rot: r(14, 0, 0) },
        footR: { rot: r(38, 0, 0) },
      }),
    ),
  ],
};

// ---------------------------------------------------------------------------
// victory — a small kata: flourish, sheathe the blade at the left hip,
// bow the head, rise proud, and back around. Loops.
// ---------------------------------------------------------------------------

const VICTORY_BASE: Pose = M(STANCE, {
  hips: { rot: r(0, 4, 0), pos: v(0, -0.03, 0) },
  torso: { rot: r(2, -2, 0) },
  chest: { rot: r(-2, -2, 0) },
  head: { rot: r(-6, 2, 0) },
  thighL: { rot: r(-6, 8, 2) },
  kneeL: { rot: r(8, 0, 0) },
  thighR: { rot: r(-2, -10, -2) },
  kneeR: { rot: r(8, 0, 0) },
});

const victory: ClipDef = {
  keys: [
    K(
      0,
      M(VICTORY_BASE, {
        // blade held out wide to the right, triumphant
        upperArmR: { rot: r(-78, -52, -30) },
        elbowR: { rot: r(-10, 0, 0) },
        katana: { rot: r(-4, 0, 60) },
        upperArmL: { rot: r(-12, 0, 12) },
        elbowL: { rot: r(-20, 0, 0) },
      }),
    ),
    K(
      0.18,
      M(VICTORY_BASE, {
        // flourish: blade circles up overhead
        upperArmR: { rot: r(-150, -20, -16) },
        elbowR: { rot: r(-30, 0, 0) },
        handR: { rot: r(-14, 0, 0) },
        katana: { rot: r(20, 0, 20) },
        upperArmL: { rot: r(-20, 8, 12) },
        elbowL: { rot: r(-40, 0, 0) },
        head: { rot: r(-10, 0, 0) },
      }),
    ),
    K(
      0.34,
      M(VICTORY_BASE, {
        // sweep across to the left hip — sheathing line
        torso: { rot: r(6, 14, 0) },
        chest: { rot: r(2, 10, 0) },
        upperArmR: { rot: r(-42, 34, 6) },
        elbowR: { rot: r(-66, 0, 0) },
        handR: { rot: r(0, 0, 0) },
        katana: { rot: r(40, 0, -70) },
        upperArmL: { rot: r(-26, 22, 10) },
        elbowL: { rot: r(-92, 0, 0) },
        head: { rot: r(2, 6, 0) },
      }),
      'easeOut',
    ),
    K(
      0.46,
      M(VICTORY_BASE, {
        // the click — head bows
        torso: { rot: r(8, 10, 0) },
        chest: { rot: r(4, 8, 0) },
        upperArmR: { rot: r(-38, 38, 8) },
        elbowR: { rot: r(-74, 0, 0) },
        katana: { rot: r(48, 0, -78) },
        upperArmL: { rot: r(-28, 24, 10) },
        elbowL: { rot: r(-96, 0, 0) },
        neck: { rot: r(8, 0, 0) },
        head: { rot: r(20, 0, 0) },
      }),
    ),
    K(
      0.64,
      M(VICTORY_BASE, {
        // rise — chin up, chest open, arms settling to the sides
        chest: { rot: r(-6, -2, 0) },
        torso: { rot: r(0, 0, 0) },
        neck: { rot: r(-4, 0, 0) },
        head: { rot: r(-12, 0, 0) },
        upperArmR: { rot: r(-14, 6, -8) },
        elbowR: { rot: r(-16, 0, 0) },
        katana: { rot: r(30, 0, -60) },
        upperArmL: { rot: r(-12, 0, 10) },
        elbowL: { rot: r(-14, 0, 0) },
      }),
    ),
    K(
      0.84,
      M(VICTORY_BASE, {
        // hold the pose, breathing
        chest: { rot: r(-8, -2, 0) },
        neck: { rot: r(-4, 0, 0) },
        head: { rot: r(-13, 3, 0) },
        upperArmR: { rot: r(-12, 6, -9) },
        elbowR: { rot: r(-14, 0, 0) },
        katana: { rot: r(28, 0, -58) },
        upperArmL: { rot: r(-10, 0, 11) },
        elbowL: { rot: r(-12, 0, 0) },
        shoulderL: { rot: r(0, 0, 6) },
        shoulderR: { rot: r(0, 0, -6) },
      }),
    ),
    K(
      1,
      M(VICTORY_BASE, {
        // re-draw back to the start of the loop
        upperArmR: { rot: r(-78, -52, -30) },
        elbowR: { rot: r(-10, 0, 0) },
        katana: { rot: r(-4, 0, 60) },
        upperArmL: { rot: r(-12, 0, 12) },
        elbowL: { rot: r(-20, 0, 0) },
      }),
    ),
  ],
};

// ---------------------------------------------------------------------------

export const CLIPS: Record<ClipName, ClipDef> = {
  idle,
  run,
  jumpUp,
  doubleJump,
  airDash,
  fall,
  land,
  attackLight1,
  attackLight2,
  attackLight3,
  attackHeavy,
  specialLight,
  specialDark,
  hit,
  knockdown,
  ko,
  victory,
};
