/**
 * Procedural articulated ninja visual — Shadow & Light.
 *
 * Fully procedural rig (~1.8u tall, origin at the FEET, facing +Z) made of
 * THREE.Group "bones" with primitive meshes, in a stark toon look:
 *  - hips/torso/chest/neck/hooded head, full arm + leg chains
 *  - katana in the right hand (dark blade + glowing edge), back scabbard
 *  - two emissive eyes that NEVER fade — at full elementBlend the whole body
 *    melts to opacity ~0.05 and the character reads as two glowing eyes
 *  - trailing verlet scarf, additive sword trail while attacking
 *  - hurt flash, idle breathing, run lean, eye glow pulse
 */

import * as THREE from 'three';
import type { CreateNinjaVisual, NinjaVisual, Team, VisualPose } from '../types';
import { TEAM_COLORS, TUNING } from '../types';
import { Animator } from './animation';
import { CLIPS } from './clips';

// ---------------------------------------------------------------------------
// shared scratch (module-level temps, never kept across frames)
// ---------------------------------------------------------------------------

const _vA = new THREE.Vector3();
const _vB = new THREE.Vector3();
const _vC = new THREE.Vector3();

// ---------------------------------------------------------------------------
// toon gradient (4 hard steps — graphic, Samurai-Jack-flat)
// ---------------------------------------------------------------------------

function makeToonGradient(): THREE.DataTexture {
  const data = new Uint8Array([70, 145, 215, 255]);
  const tex = new THREE.DataTexture(data, 4, 1, THREE.RedFormat);
  tex.minFilter = THREE.NearestFilter;
  tex.magFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  return tex;
}

// ---------------------------------------------------------------------------
// scarf
// ---------------------------------------------------------------------------

const SCARF_POINTS = 8; // 7 segments
const SCARF_SEG_LEN = 0.125;

interface ScarfPoint {
  pos: THREE.Vector3;
  prev: THREE.Vector3;
}

// ---------------------------------------------------------------------------
// sword trail
// ---------------------------------------------------------------------------

const TRAIL_MAX = 22;
const TRAIL_LIFE = 0.17;

// ---------------------------------------------------------------------------

class NinjaVisualImpl implements NinjaVisual {
  readonly root: THREE.Group;
  readonly animator: Animator;
  readonly team: Team;

  private readonly bones: Record<string, THREE.Object3D> = {};
  private readonly anchors: Record<'weaponTip' | 'head' | 'chest' | 'feet', THREE.Object3D>;

  private readonly gradient: THREE.DataTexture;
  private readonly fadeMats: THREE.Material[] = [];
  private readonly flashables: { mat: THREE.MeshToonMaterial; base: THREE.Color }[] = [];
  private readonly eyeMat: THREE.MeshStandardMaterial;
  private eyeGlowMat!: THREE.SpriteMaterial;
  private eyeHaloMat!: THREE.SpriteMaterial;
  private readonly edgeMat: THREE.MeshStandardMaterial;
  private readonly edgeBaseIntensity: number;
  private readonly bodyMeshes: THREE.Mesh[] = [];

  private readonly leanPivot: THREE.Group;
  private readonly breathMesh: THREE.Mesh;

  // scarf
  private readonly scarfPts: ScarfPoint[] = [];
  private readonly scarfMeshes: THREE.Mesh[] = [];
  private readonly scarfAnchor: THREE.Object3D;
  private scarfInit = false;

  // sword trail (ring buffer of world-space blade samples)
  private readonly trailMesh: THREE.Mesh;
  private readonly trailGeo: THREE.BufferGeometry;
  private readonly trailPosAttr: THREE.BufferAttribute;
  private readonly trailColAttr: THREE.BufferAttribute;
  private readonly trailBaseW = new Float32Array(TRAIL_MAX * 3);
  private readonly trailTipW = new Float32Array(TRAIL_MAX * 3);
  private readonly trailAge = new Float32Array(TRAIL_MAX);
  private trailTail = 0;
  private trailCount = 0;
  private readonly trailColor: THREE.Color;
  private readonly bladeBaseAnchor: THREE.Object3D;

  private time = Math.random() * 100;
  private fadeSmooth = 0;
  private lean = 0;
  private breath = 0;
  private disposed = false;

  constructor(team: Team) {
    this.team = team;
    const C = TEAM_COLORS[team];

    this.root = new THREE.Group();
    this.root.name = `ninja-${team}`;

    // -- materials ----------------------------------------------------------
    this.gradient = makeToonGradient();

    const bodyMat = new THREE.MeshToonMaterial({
      color: C.body,
      gradientMap: this.gradient,
      transparent: true,
    });
    const accentMat = new THREE.MeshToonMaterial({
      color: C.accent,
      gradientMap: this.gradient,
      transparent: true,
    });
    const scarfColor = new THREE.Color(C.accent).lerp(new THREE.Color(C.glow), 0.22);
    const scarfMat = new THREE.MeshToonMaterial({
      color: scarfColor,
      gradientMap: this.gradient,
      transparent: true,
      side: THREE.DoubleSide,
    });
    const maskMat = new THREE.MeshToonMaterial({
      color: team === 'light' ? 0x1c1a22 : 0x07050c,
      gradientMap: this.gradient,
      transparent: true,
    });
    const gripMat = new THREE.MeshToonMaterial({
      color: team === 'light' ? 0x4a4150 : 0x3b2f52,
      gradientMap: this.gradient,
      transparent: true,
    });
    const bladeMat = new THREE.MeshStandardMaterial({
      color: team === 'light' ? 0x39394a : 0x191722,
      metalness: 0.85,
      roughness: 0.32,
      transparent: true,
    });
    this.edgeBaseIntensity = team === 'light' ? 3.4 : 2.6;
    this.edgeMat = new THREE.MeshStandardMaterial({
      color: 0x000000,
      emissive: new THREE.Color(team === 'light' ? C.glow : 0x7a2bb8),
      emissiveIntensity: this.edgeBaseIntensity,
      transparent: true,
    });
    this.eyeMat = new THREE.MeshStandardMaterial({
      color: 0x000000,
      emissive: new THREE.Color(C.eyes),
      emissiveIntensity: 4,
    });

    this.fadeMats.push(bodyMat, accentMat, scarfMat, maskMat, gripMat, bladeMat, this.edgeMat);
    for (const m of [bodyMat, accentMat, scarfMat, maskMat, gripMat]) {
      this.flashables.push({ mat: m, base: m.color.clone() });
    }

    // -- rig helpers --------------------------------------------------------
    const bone = (name: string, parent: THREE.Object3D, x: number, y: number, z: number): THREE.Group => {
      const g = new THREE.Group();
      g.name = name;
      g.position.set(x, y, z);
      parent.add(g);
      this.bones[name] = g;
      return g;
    };

    const mesh = (
      parent: THREE.Object3D,
      geo: THREE.BufferGeometry,
      mat: THREE.Material,
      x: number,
      y: number,
      z: number,
      rx = 0,
      ry = 0,
      rz = 0,
    ): THREE.Mesh => {
      const m = new THREE.Mesh(geo, mat);
      m.position.set(x, y, z);
      m.rotation.set(rx, ry, rz);
      m.castShadow = true;
      m.receiveShadow = false;
      parent.add(m);
      this.bodyMeshes.push(m);
      return m;
    };

    const cap = (r: number, len: number) => new THREE.CapsuleGeometry(r, len, 4, 8);

    // -- skeleton + meshes ---------------------------------------------------
    this.leanPivot = new THREE.Group();
    this.leanPivot.name = 'leanPivot';
    this.root.add(this.leanPivot);

    const hips = bone('hips', this.leanPivot, 0, 0.92, 0);
    mesh(hips, cap(0.13, 0.08), bodyMat, 0, 0.01, 0);
    // sash / belt
    mesh(hips, new THREE.CylinderGeometry(0.155, 0.165, 0.08, 10, 1, true), accentMat, 0, 0, 0);
    mesh(hips, new THREE.BoxGeometry(0.08, 0.07, 0.06), accentMat, 0, 0, -0.16);
    mesh(hips, new THREE.BoxGeometry(0.085, 0.24, 0.018), accentMat, 0.03, -0.13, -0.16, 0.22, 0.1, 0.06);
    mesh(hips, new THREE.BoxGeometry(0.06, 0.3, 0.014), accentMat, -0.035, -0.16, -0.15, 0.4, -0.12, -0.05);

    const torso = bone('torso', hips, 0, 0.07, 0);
    mesh(torso, cap(0.115, 0.12), bodyMat, 0, 0.1, 0);

    const chest = bone('chest', torso, 0, 0.25, 0);
    this.breathMesh = mesh(chest, cap(0.15, 0.14), bodyMat, 0, 0.1, 0);
    // back scabbard (saya)
    mesh(chest, new THREE.BoxGeometry(0.045, 0.78, 0.05), accentMat, 0.04, 0.02, -0.17, 0.08, 0, 0.62);

    const neck = bone('neck', chest, 0, 0.24, 0);
    mesh(neck, new THREE.CylinderGeometry(0.05, 0.058, 0.09, 8), bodyMat, 0, 0.01, 0);

    this.scarfAnchor = new THREE.Object3D();
    this.scarfAnchor.position.set(0, 0.04, -0.08);
    neck.add(this.scarfAnchor);

    const head = bone('head', neck, 0, 0.09, 0);
    // hood (covers the skull), peak fold + back fold
    mesh(head, new THREE.SphereGeometry(0.148, 10, 8), bodyMat, 0, 0.06, -0.02).scale.set(1.02, 0.92, 1.05);
    mesh(head, new THREE.ConeGeometry(0.082, 0.16, 6), bodyMat, 0, 0.2, -0.045, -0.34, 0, 0);
    mesh(head, new THREE.ConeGeometry(0.07, 0.2, 6), bodyMat, 0, 0.04, -0.15, -2.2, 0, 0);
    // dark mask slit where the eyes live
    mesh(head, new THREE.BoxGeometry(0.19, 0.078, 0.08), maskMat, 0, 0.045, 0.12);
    // EYES — emissive, bloom-bright, excluded from every fade
    const eyeGeo = new THREE.SphereGeometry(0.024, 8, 6);
    const eyeL = new THREE.Mesh(eyeGeo, this.eyeMat);
    eyeL.position.set(0.047, 0.048, 0.158);
    eyeL.scale.set(1.4, 0.62, 0.5);
    eyeL.rotation.z = -0.21;
    const eyeR = new THREE.Mesh(eyeGeo.clone(), this.eyeMat);
    eyeR.position.set(-0.047, 0.048, 0.158);
    eyeR.scale.set(1.4, 0.62, 0.5);
    eyeR.rotation.z = 0.21;
    head.add(eyeL, eyeR);

    // Billboarded eye glows: when invisible, the third-person camera mostly
    // sees the BACK of the player's head — meshes on the face vanish from
    // view. These sprites face every direction, so the "two glowing eyes"
    // signature survives any camera angle. Opacity tracks elementBlend.
    // Each glow is an additive hot core over a normal-blended near-black
    // halo: pure additive light mathematically cannot show on the blown-white
    // lit floor, so the dark ring is what makes Hikari's eyes read in light.
    this.eyeGlowMat = new THREE.SpriteMaterial({
      map: makeGlowTexture(C.eyes),
      transparent: true,
      opacity: 0,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      fog: false,
    });
    this.eyeHaloMat = new THREE.SpriteMaterial({
      map: makeGlowTexture(0x000000),
      color: 0x000000,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      fog: false,
    });
    // sprites hold a ~constant on-screen size: world scale follows camera
    // distance (clamped), set in onBeforeRender where the camera is known
    const mkGlow = (x: number, mat: THREE.SpriteMaterial, base: number, order: number) => {
      const s = new THREE.Sprite(mat);
      s.position.set(x, 0.048, 0.1);
      s.scale.setScalar(base);
      s.renderOrder = order;
      s.onBeforeRender = (_r, _sc, cam) => {
        _vC.setFromMatrixPosition(s.matrixWorld);
        const d = _vC.distanceTo((cam as THREE.PerspectiveCamera).position);
        const k = THREE.MathUtils.clamp(d / 9, 0.55, 2.2); // ~constant px
        s.scale.setScalar(base * k);
      };
      head.add(s);
      return s;
    };
    mkGlow(0.062, this.eyeHaloMat, 0.3, 5);
    mkGlow(-0.062, this.eyeHaloMat, 0.3, 5);
    mkGlow(0.062, this.eyeGlowMat, 0.15, 6);
    mkGlow(-0.062, this.eyeGlowMat, 0.15, 6);

    // arms ------------------------------------------------------------------
    const buildArm = (side: 'L' | 'R'): THREE.Object3D => {
      const s = side === 'L' ? 1 : -1;
      const shoulder = bone(`shoulder${side}`, chest, 0.205 * s, 0.17, 0);
      const pad = mesh(shoulder, new THREE.SphereGeometry(0.082, 8, 6), accentMat, 0, 0.015, 0);
      pad.scale.set(1.15, 0.72, 1.0);
      const upper = bone(`upperArm${side}`, shoulder, 0.01 * s, -0.02, 0);
      mesh(upper, cap(0.054, 0.17), bodyMat, 0, -0.13, 0);
      const elbow = bone(`elbow${side}`, upper, 0, -0.27, 0);
      const forearm = bone(`forearm${side}`, elbow, 0, 0, 0);
      mesh(forearm, cap(0.047, 0.16), bodyMat, 0, -0.12, 0);
      // forearm wrap
      mesh(forearm, new THREE.CylinderGeometry(0.054, 0.058, 0.08, 8), accentMat, 0, -0.18, 0);
      const hand = bone(`hand${side}`, forearm, 0, -0.26, 0);
      const palm = mesh(hand, new THREE.SphereGeometry(0.05, 8, 6), bodyMat, 0, -0.01, 0.008);
      palm.scale.set(0.9, 1.15, 1.05);
      return hand;
    };
    buildArm('L');
    const handR = buildArm('R');

    // katana ------------------------------------------------------------------
    const katana = bone('katana', handR, 0, -0.02, 0.02);
    katana.rotation.set(1.65, 0, -0.12); // rest grip: blade forward — captured as rest by the Animator
    mesh(katana, new THREE.CylinderGeometry(0.017, 0.019, 0.24, 8), gripMat, 0, 0, 0);
    mesh(katana, new THREE.CylinderGeometry(0.052, 0.052, 0.014, 10), accentMat, 0, 0.125, 0);
    mesh(katana, new THREE.BoxGeometry(0.02, 0.76, 0.052), bladeMat, 0, 0.52, -0.004);
    // glowing edge line down the leading face of the blade
    mesh(katana, new THREE.BoxGeometry(0.011, 0.76, 0.012), this.edgeMat, 0, 0.52, 0.026);
    // tip wedge
    const tip = mesh(katana, new THREE.ConeGeometry(0.026, 0.07, 4), bladeMat, 0, 0.935, 0);
    tip.scale.set(0.75, 1, 1.9);

    const weaponTip = new THREE.Object3D();
    weaponTip.name = 'weaponTip';
    weaponTip.position.set(0, 0.95, 0);
    katana.add(weaponTip);
    this.bladeBaseAnchor = new THREE.Object3D();
    this.bladeBaseAnchor.position.set(0, 0.28, 0);
    katana.add(this.bladeBaseAnchor);

    // legs ------------------------------------------------------------------
    const buildLeg = (side: 'L' | 'R'): void => {
      const s = side === 'L' ? 1 : -1;
      const thigh = bone(`thigh${side}`, hips, 0.125 * s, -0.03, 0);
      mesh(thigh, cap(0.074, 0.2), bodyMat, 0, -0.18, 0);
      const knee = bone(`knee${side}`, thigh, 0, -0.4, 0);
      const shin = bone(`shin${side}`, knee, 0, 0, 0);
      mesh(shin, cap(0.06, 0.2), bodyMat, 0, -0.18, 0);
      // ankle wrap
      mesh(shin, new THREE.CylinderGeometry(0.066, 0.07, 0.07, 8), accentMat, 0, -0.32, 0);
      const foot = bone(`foot${side}`, shin, 0, -0.4, 0);
      mesh(foot, new THREE.BoxGeometry(0.09, 0.055, 0.21), bodyMat, 0, -0.025, 0.05);
    };
    buildLeg('L');
    buildLeg('R');

    // anchors -----------------------------------------------------------------
    const headAnchor = new THREE.Object3D();
    headAnchor.position.set(0, 0.05, 0);
    head.add(headAnchor);
    const chestAnchor = new THREE.Object3D();
    chestAnchor.position.set(0, 0.1, 0.05);
    chest.add(chestAnchor);
    const feetAnchor = new THREE.Object3D();
    this.root.add(feetAnchor);
    this.anchors = { weaponTip, head: headAnchor, chest: chestAnchor, feet: feetAnchor };

    // scarf -------------------------------------------------------------------
    const scarfGroup = new THREE.Group();
    scarfGroup.name = 'scarf';
    this.root.add(scarfGroup);
    for (let i = 0; i < SCARF_POINTS; i++) {
      this.scarfPts.push({ pos: new THREE.Vector3(), prev: new THREE.Vector3() });
    }
    for (let i = 0; i < SCARF_POINTS - 1; i++) {
      const w = 0.13 - (i / (SCARF_POINTS - 2)) * 0.065;
      const seg = new THREE.Mesh(new THREE.BoxGeometry(w, 0.016, SCARF_SEG_LEN * 1.06), scarfMat);
      seg.castShadow = true;
      seg.frustumCulled = false;
      scarfGroup.add(seg);
      this.scarfMeshes.push(seg);
      this.bodyMeshes.push(seg);
    }

    // sword trail ---------------------------------------------------------------
    this.trailColor = new THREE.Color(C.glow);
    this.trailGeo = new THREE.BufferGeometry();
    this.trailPosAttr = new THREE.BufferAttribute(new Float32Array(TRAIL_MAX * 2 * 3), 3);
    this.trailPosAttr.setUsage(THREE.DynamicDrawUsage);
    this.trailColAttr = new THREE.BufferAttribute(new Float32Array(TRAIL_MAX * 2 * 3), 3);
    this.trailColAttr.setUsage(THREE.DynamicDrawUsage);
    this.trailGeo.setAttribute('position', this.trailPosAttr);
    this.trailGeo.setAttribute('color', this.trailColAttr);
    const idx = new Uint16Array((TRAIL_MAX - 1) * 6);
    for (let i = 0; i < TRAIL_MAX - 1; i++) {
      const a = i * 2;
      idx[i * 6] = a;
      idx[i * 6 + 1] = a + 1;
      idx[i * 6 + 2] = a + 2;
      idx[i * 6 + 3] = a + 1;
      idx[i * 6 + 4] = a + 3;
      idx[i * 6 + 5] = a + 2;
    }
    this.trailGeo.setIndex(new THREE.BufferAttribute(idx, 1));
    this.trailGeo.setDrawRange(0, 0);
    const trailMat = new THREE.MeshBasicMaterial({
      vertexColors: true,
      blending: THREE.AdditiveBlending,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      toneMapped: false,
    });
    this.trailMesh = new THREE.Mesh(this.trailGeo, trailMat);
    this.trailMesh.frustumCulled = false;
    this.trailMesh.castShadow = false;
    this.root.add(this.trailMesh);

    // animator ------------------------------------------------------------------
    this.animator = new Animator(this.bones, CLIPS, 'idle');
  }

  // ---------------------------------------------------------------------------

  getAnchor(name: 'weaponTip' | 'head' | 'chest' | 'feet'): THREE.Object3D {
    return this.anchors[name];
  }

  update(dt: number, pose: VisualPose): void {
    if (this.disposed) return;
    const step = Math.min(dt, 0.05);
    this.time += step;

    // make sure world matrices are current for scarf / trail world sampling
    this.root.updateWorldMatrix(true, false);

    // -- invisibility fade + shimmer ----------------------------------------
    const targetBlend = THREE.MathUtils.clamp(pose.elementBlend, 0, 1);
    this.fadeSmooth += (targetBlend - this.fadeSmooth) * Math.min(1, step * 7);
    let opacity = THREE.MathUtils.lerp(1, 0.05, this.fadeSmooth);
    if (this.fadeSmooth > 0.55) {
      // faint shimmer when nearly invisible — a ghost of an outline
      opacity += (Math.sin(this.time * 27) * 0.018 + Math.sin(this.time * 41 + 1.7) * 0.012) * this.fadeSmooth;
    }
    opacity = THREE.MathUtils.clamp(opacity, 0.035, 1);
    const depthWrite = opacity > 0.4;
    for (const m of this.fadeMats) {
      m.opacity = opacity;
      m.depthWrite = depthWrite;
    }
    // an invisible ninja casts no shadow
    const castShadow = opacity > 0.45;
    for (const m of this.bodyMeshes) m.castShadow = castShadow;

    // -- hurt flash ----------------------------------------------------------
    const f = THREE.MathUtils.clamp(pose.hurtFlash, 0, 1);
    for (const fl of this.flashables) {
      fl.mat.color.copy(fl.base).lerp(_whiteScratch, f * 0.85);
      fl.mat.emissive.setRGB(2.6 * f, 0.42 * f, 0.36 * f);
    }

    // -- eye glow pulse (eyes never fade — they brighten when hidden) --------
    this.eyeMat.emissiveIntensity =
      4 + Math.sin(this.time * 3.1) * 0.45 + this.fadeSmooth * 1.6 + f * 1.4;
    // billboarded glows only appear while fading/invisible
    this.eyeGlowMat.opacity =
      this.fadeSmooth * (0.85 + Math.sin(this.time * 3.1) * 0.12);
    this.eyeHaloMat.opacity = this.fadeSmooth * 0.55;
    this.edgeMat.emissiveIntensity = this.edgeBaseIntensity + (pose.attacking ? 0.9 : 0);

    // -- procedural lean into run speed --------------------------------------
    const leanTarget = pose.grounded
      ? THREE.MathUtils.clamp(pose.speed / TUNING.MOVE_SPEED, 0, 1.25) * 0.11
      : 0;
    this.lean += (leanTarget - this.lean) * Math.min(1, step * 9);
    this.leanPivot.rotation.x = this.lean;

    // -- breathing on idle ----------------------------------------------------
    const idleish = pose.grounded && pose.speed < 0.6 && !pose.attacking ? 1 : 0;
    this.breath += (idleish - this.breath) * Math.min(1, step * 5);
    const rate = pose.hp < 30 ? 4.6 : 2.5; // panting when nearly beaten
    const b = 1 + Math.sin(this.time * rate) * 0.028 * this.breath;
    this.breathMesh.scale.set(b, 1 + (b - 1) * 0.5, b);

    // -- scarf + trail ---------------------------------------------------------
    this.updateScarf(step);
    this.updateTrail(step, pose.attacking, this.fadeSmooth);
  }

  // ---------------------------------------------------------------------------

  private updateScarf(dt: number): void {
    this.scarfAnchor.getWorldPosition(_vA);
    const pts = this.scarfPts;

    if (!this.scarfInit) {
      this.scarfInit = true;
      for (let i = 0; i < pts.length; i++) {
        const p = pts[i] as ScarfPoint;
        p.pos.set(_vA.x, _vA.y - i * 0.02, _vA.z - i * SCARF_SEG_LEN);
        p.prev.copy(p.pos);
      }
    }

    const p0 = pts[0] as ScarfPoint;
    p0.pos.copy(_vA);
    p0.prev.copy(_vA);

    const g = -3.4 * dt * dt;
    for (let i = 1; i < pts.length; i++) {
      const p = pts[i] as ScarfPoint;
      _vB.subVectors(p.pos, p.prev).multiplyScalar(0.94);
      p.prev.copy(p.pos);
      p.pos.add(_vB);
      p.pos.y += g;
      // gentle flutter so it never sits dead
      p.pos.x += Math.sin(this.time * 7.3 + i * 1.7) * 0.16 * dt;
      p.pos.z += Math.cos(this.time * 5.9 + i * 1.2) * 0.12 * dt;
    }
    // distance constraints, anchored at the neck
    for (let iter = 0; iter < 3; iter++) {
      for (let i = 0; i < pts.length - 1; i++) {
        const a = (pts[i] as ScarfPoint).pos;
        const bP = (pts[i + 1] as ScarfPoint).pos;
        _vB.subVectors(bP, a);
        const len = _vB.length();
        if (len > 1e-6) {
          _vB.multiplyScalar(SCARF_SEG_LEN / len);
          bP.copy(a).add(_vB);
        }
      }
    }
    // place segment meshes (root-local positions, world-space orientation)
    for (let i = 0; i < this.scarfMeshes.length; i++) {
      const m = this.scarfMeshes[i] as THREE.Mesh;
      const a = (pts[i] as ScarfPoint).pos;
      const bP = (pts[i + 1] as ScarfPoint).pos;
      _vC.addVectors(a, bP).multiplyScalar(0.5);
      m.position.copy(this.root.worldToLocal(_vC));
      m.lookAt(bP);
    }
  }

  // ---------------------------------------------------------------------------

  private updateTrail(dt: number, attacking: boolean, hidden: number): void {
    // age + expire from the tail (oldest first)
    for (let i = 0; i < this.trailCount; i++) {
      const idx = (this.trailTail + i) % TRAIL_MAX;
      this.trailAge[idx] = (this.trailAge[idx] as number) + dt;
    }
    while (this.trailCount > 0 && (this.trailAge[this.trailTail] as number) >= TRAIL_LIFE) {
      this.trailTail = (this.trailTail + 1) % TRAIL_MAX;
      this.trailCount--;
    }

    // emit a new blade sample while attacking
    if (attacking) {
      if (this.trailCount === TRAIL_MAX) {
        this.trailTail = (this.trailTail + 1) % TRAIL_MAX;
        this.trailCount--;
      }
      const head = (this.trailTail + this.trailCount) % TRAIL_MAX;
      this.bladeBaseAnchor.getWorldPosition(_vA);
      this.anchors.weaponTip.getWorldPosition(_vB);
      this.trailBaseW[head * 3] = _vA.x;
      this.trailBaseW[head * 3 + 1] = _vA.y;
      this.trailBaseW[head * 3 + 2] = _vA.z;
      this.trailTipW[head * 3] = _vB.x;
      this.trailTipW[head * 3 + 1] = _vB.y;
      this.trailTipW[head * 3 + 2] = _vB.z;
      this.trailAge[head] = 0;
      this.trailCount++;
    }

    // rebuild the ribbon (positions converted into root-local space)
    if (this.trailCount < 2) {
      this.trailGeo.setDrawRange(0, 0);
      this.trailMesh.visible = false;
      return;
    }
    this.trailMesh.visible = true;
    const pos = this.trailPosAttr.array as Float32Array;
    const col = this.trailColAttr.array as Float32Array;
    const dim = 1 - hidden * 0.7;
    for (let i = 0; i < this.trailCount; i++) {
      const idx = (this.trailTail + i) % TRAIL_MAX;
      const age = this.trailAge[idx] as number;
      const fade = Math.max(0, 1 - age / TRAIL_LIFE);
      const glow = fade * fade * 2.6 * dim;

      _vA.set(
        this.trailBaseW[idx * 3] as number,
        this.trailBaseW[idx * 3 + 1] as number,
        this.trailBaseW[idx * 3 + 2] as number,
      );
      this.root.worldToLocal(_vA);
      _vB.set(
        this.trailTipW[idx * 3] as number,
        this.trailTipW[idx * 3 + 1] as number,
        this.trailTipW[idx * 3 + 2] as number,
      );
      this.root.worldToLocal(_vB);

      const o = i * 6;
      pos[o] = _vA.x;
      pos[o + 1] = _vA.y;
      pos[o + 2] = _vA.z;
      pos[o + 3] = _vB.x;
      pos[o + 4] = _vB.y;
      pos[o + 5] = _vB.z;
      // inner edge dimmer, tip edge hot
      col[o] = this.trailColor.r * glow * 0.45;
      col[o + 1] = this.trailColor.g * glow * 0.45;
      col[o + 2] = this.trailColor.b * glow * 0.45;
      col[o + 3] = this.trailColor.r * glow;
      col[o + 4] = this.trailColor.g * glow;
      col[o + 5] = this.trailColor.b * glow;
    }
    this.trailPosAttr.needsUpdate = true;
    this.trailColAttr.needsUpdate = true;
    this.trailGeo.setDrawRange(0, (this.trailCount - 1) * 6);
  }

  // ---------------------------------------------------------------------------

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.root.traverse((obj) => {
      const m = obj as THREE.Mesh;
      if (m.isMesh) {
        m.geometry.dispose();
        const mat = m.material;
        if (Array.isArray(mat)) for (const mm of mat) mm.dispose();
        else mat.dispose();
      }
    });
    this.gradient.dispose();
    this.eyeGlowMat.map?.dispose();
    this.eyeGlowMat.dispose();
    this.eyeHaloMat.map?.dispose();
    this.eyeHaloMat.dispose();
    this.root.removeFromParent();
  }
}

const _whiteScratch = new THREE.Color(0xffffff);

// ---------------------------------------------------------------------------

export const createNinjaVisual: CreateNinjaVisual = (team: Team): NinjaVisual =>
  new NinjaVisualImpl(team);

// ---------------------------------------------------------------------------

/** soft radial glow with a hot core — used by the billboarded eye sprites */
function makeGlowTexture(color: number): THREE.CanvasTexture {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const c = new THREE.Color(color);
  const rgb = `${Math.round(c.r * 255)},${Math.round(c.g * 255)},${Math.round(c.b * 255)}`;
  const grad = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.18, `rgba(${rgb},0.95)`);
  grad.addColorStop(0.45, `rgba(${rgb},0.35)`);
  grad.addColorStop(1, `rgba(${rgb},0)`);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  return new THREE.CanvasTexture(canvas);
}
