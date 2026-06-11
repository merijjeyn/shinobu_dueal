/**
 * SHADOW & LIGHT — pooled particle engine.
 *
 * One THREE.Points pool per blending mode (the effects layer instantiates an
 * additive pool for energy/sparks/light and a normal-blending pool for dark
 * smoke/dust). Particles are CPU-integrated each frame straight into the
 * position BufferAttribute; per-particle size / alpha / color-over-life are
 * recomputed into their attributes every frame.
 *
 * Also provides pooled, recycled mesh helpers: expanding shockwave RINGS and
 * vertical LIGHT PILLARS (open-ended cylinders that grow and fade).
 *
 * Bloom note: post bloom threshold is 0.82, so glowing things use color
 * intensities well above 1 (additive blending + non-tone-mapped materials).
 */

import * as THREE from 'three';

// ---------------------------------------------------------------------------
// Small math / random helpers
// ---------------------------------------------------------------------------

export function rand(min: number, max: number): number {
  return min + Math.random() * (max - min);
}

/** Uniform random direction on the unit sphere, written into `out`. */
export function randDir(out: THREE.Vector3): THREE.Vector3 {
  const u = Math.random() * 2 - 1;
  const t = Math.random() * Math.PI * 2;
  const s = Math.sqrt(Math.max(0, 1 - u * u));
  return out.set(s * Math.cos(t), u, s * Math.sin(t));
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function outCubic(t: number): number {
  const u = 1 - t;
  return 1 - u * u * u;
}

// ---------------------------------------------------------------------------
// Soft round sprite (canvas radial gradient)
// ---------------------------------------------------------------------------

function createSoftSpriteTexture(size = 64): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const half = size / 2;
  const grad = ctx.createRadialGradient(half, half, 0, half, half, half);
  grad.addColorStop(0.0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.3, 'rgba(255,255,255,0.85)');
  grad.addColorStop(0.62, 'rgba(255,255,255,0.32)');
  grad.addColorStop(1.0, 'rgba(255,255,255,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

/** Vertical alpha gradient (opaque at base, transparent at top) for pillars. */
function createPillarGradientTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 8;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createLinearGradient(0, 0, 0, 128);
  // flipY=true: canvas bottom maps to uv.y = 0 = cylinder base.
  grad.addColorStop(0.0, 'rgba(255,255,255,0)');
  grad.addColorStop(0.45, 'rgba(255,255,255,0.35)');
  grad.addColorStop(0.85, 'rgba(255,255,255,0.85)');
  grad.addColorStop(1.0, 'rgba(255,255,255,1)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 8, 128);
  const tex = new THREE.CanvasTexture(canvas);
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

// ---------------------------------------------------------------------------
// Point shader
// ---------------------------------------------------------------------------

const VERTEX_SHADER = /* glsl */ `
  attribute float aSize;
  attribute float aAlpha;
  attribute vec3 aColor;
  varying float vAlpha;
  varying vec3 vColor;
  void main() {
    vColor = aColor;
    vAlpha = aAlpha;
    vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
    float depth = max(0.12, -mvPosition.z);
    gl_PointSize = aSize * (300.0 / depth);
    gl_Position = projectionMatrix * mvPosition;
  }
`;

const FRAGMENT_SHADER = /* glsl */ `
  uniform sampler2D uMap;
  varying float vAlpha;
  varying vec3 vColor;
  void main() {
    float mask = texture2D(uMap, gl_PointCoord).a;
    float a = vAlpha * mask;
    if (a < 0.004) discard;
    gl_FragColor = vec4(vColor, a);
  }
`;

// ---------------------------------------------------------------------------
// Spawn parameter types
// ---------------------------------------------------------------------------

export interface ParticleParams {
  /** lifetime in seconds */
  life: number;
  /** world size at birth / death (lerped over life) */
  sizeStart: number;
  sizeEnd: number;
  /** color at birth / death (lerped over life) */
  colorStart: THREE.ColorRepresentation;
  colorEnd: THREE.ColorRepresentation;
  /** opacity at birth / death (lerped over life). Defaults 1 -> 0. */
  alphaStart?: number;
  alphaEnd?: number;
  /** vertical acceleration (negative = falls) */
  gravity?: number;
  /** velocity damping coefficient (vel *= exp(-drag*dt)) */
  drag?: number;
  /** rad/s the velocity vector rotates around world Y (curving wisps) */
  swirl?: number;
  /** HDR color multiplier; >= 2.5-ish pushes past the bloom threshold */
  intensity?: number;
  /** fraction of life spent fading IN (0 = instant pop). Default 0.06. */
  fadeIn?: number;
}

export interface ParticleBurst extends ParticleParams {
  pos: THREE.Vector3;
  /** base velocity applied to every particle */
  vel?: THREE.Vector3;
  count?: number;
  /** random extra velocity, uniform inside a sphere of this radius */
  spread?: number;
  /** random spawn offset, uniform inside a sphere of this radius */
  posSpread?: number;
  /** +- fractional randomization of life (0..1) */
  lifeVar?: number;
  /** +- fractional randomization of size (0..1) */
  sizeVar?: number;
}

// ---------------------------------------------------------------------------
// ParticlePool — a single THREE.Points with packed live particles in front
// ---------------------------------------------------------------------------

const _c0 = new THREE.Color();
const _c1 = new THREE.Color();
const _dir = new THREE.Vector3();
const _off = new THREE.Vector3();

export class ParticlePool {
  readonly points: THREE.Points;

  private readonly scene: THREE.Scene;
  private readonly capacity: number;
  private readonly geometry: THREE.BufferGeometry;
  private readonly material: THREE.ShaderMaterial;
  private readonly texture: THREE.CanvasTexture;

  private alive = 0;

  private readonly posAttr: THREE.BufferAttribute;
  private readonly colorAttr: THREE.BufferAttribute;
  private readonly sizeAttr: THREE.BufferAttribute;
  private readonly alphaAttr: THREE.BufferAttribute;

  // packed SoA particle state
  private readonly vel: Float32Array;
  private readonly age: Float32Array;
  private readonly life: Float32Array;
  private readonly size0: Float32Array;
  private readonly size1: Float32Array;
  private readonly col0: Float32Array;
  private readonly col1: Float32Array;
  private readonly alpha0: Float32Array;
  private readonly alpha1: Float32Array;
  private readonly grav: Float32Array;
  private readonly drag: Float32Array;
  private readonly swirl: Float32Array;
  private readonly fadeIn: Float32Array;

  constructor(
    scene: THREE.Scene,
    capacity = 5000,
    blending: THREE.Blending = THREE.AdditiveBlending,
    renderOrder = 10,
  ) {
    this.scene = scene;
    this.capacity = capacity;

    const geo = new THREE.BufferGeometry();
    this.posAttr = new THREE.BufferAttribute(new Float32Array(capacity * 3), 3);
    this.colorAttr = new THREE.BufferAttribute(new Float32Array(capacity * 3), 3);
    this.sizeAttr = new THREE.BufferAttribute(new Float32Array(capacity), 1);
    this.alphaAttr = new THREE.BufferAttribute(new Float32Array(capacity), 1);
    this.posAttr.setUsage(THREE.DynamicDrawUsage);
    this.colorAttr.setUsage(THREE.DynamicDrawUsage);
    this.sizeAttr.setUsage(THREE.DynamicDrawUsage);
    this.alphaAttr.setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('position', this.posAttr);
    geo.setAttribute('aColor', this.colorAttr);
    geo.setAttribute('aSize', this.sizeAttr);
    geo.setAttribute('aAlpha', this.alphaAttr);
    geo.setDrawRange(0, 0);
    geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0, 0), 1000);
    this.geometry = geo;

    this.texture = createSoftSpriteTexture();
    this.material = new THREE.ShaderMaterial({
      uniforms: { uMap: { value: this.texture } },
      vertexShader: VERTEX_SHADER,
      fragmentShader: FRAGMENT_SHADER,
      transparent: true,
      depthWrite: false,
      depthTest: true,
      blending,
    });

    this.points = new THREE.Points(geo, this.material);
    this.points.name = blending === THREE.AdditiveBlending ? 'fx-points-additive' : 'fx-points-normal';
    this.points.frustumCulled = false;
    this.points.renderOrder = renderOrder;
    scene.add(this.points);

    this.vel = new Float32Array(capacity * 3);
    this.age = new Float32Array(capacity);
    this.life = new Float32Array(capacity);
    this.size0 = new Float32Array(capacity);
    this.size1 = new Float32Array(capacity);
    this.col0 = new Float32Array(capacity * 3);
    this.col1 = new Float32Array(capacity * 3);
    this.alpha0 = new Float32Array(capacity);
    this.alpha1 = new Float32Array(capacity);
    this.grav = new Float32Array(capacity);
    this.drag = new Float32Array(capacity);
    this.swirl = new Float32Array(capacity);
    this.fadeIn = new Float32Array(capacity);
  }

  get aliveCount(): number {
    return this.alive;
  }

  /** Low-level: spawn a single particle with explicit position & velocity. */
  spawnOne(
    px: number, py: number, pz: number,
    vx: number, vy: number, vz: number,
    p: ParticleParams,
  ): void {
    if (this.alive >= this.capacity) return;
    const i = this.alive++;
    const i3 = i * 3;

    const pa = this.posAttr.array as Float32Array;
    pa[i3] = px;
    pa[i3 + 1] = py;
    pa[i3 + 2] = pz;

    this.vel[i3] = vx;
    this.vel[i3 + 1] = vy;
    this.vel[i3 + 2] = vz;

    this.age[i] = 0;
    this.life[i] = Math.max(0.016, p.life);
    this.size0[i] = p.sizeStart;
    this.size1[i] = p.sizeEnd;

    const k = p.intensity ?? 1;
    _c0.set(p.colorStart);
    _c1.set(p.colorEnd);
    this.col0[i3] = _c0.r * k;
    this.col0[i3 + 1] = _c0.g * k;
    this.col0[i3 + 2] = _c0.b * k;
    this.col1[i3] = _c1.r * k;
    this.col1[i3 + 1] = _c1.g * k;
    this.col1[i3 + 2] = _c1.b * k;

    this.alpha0[i] = p.alphaStart ?? 1;
    this.alpha1[i] = p.alphaEnd ?? 0;
    this.grav[i] = p.gravity ?? 0;
    this.drag[i] = p.drag ?? 0;
    this.swirl[i] = p.swirl ?? 0;
    this.fadeIn[i] = p.fadeIn ?? 0.06;

    // make the particle valid for rendering even before the next update()
    const ca = this.colorAttr.array as Float32Array;
    ca[i3] = this.col0[i3];
    ca[i3 + 1] = this.col0[i3 + 1];
    ca[i3 + 2] = this.col0[i3 + 2];
    (this.sizeAttr.array as Float32Array)[i] = p.sizeStart;
    (this.alphaAttr.array as Float32Array)[i] = this.fadeIn[i] > 0 ? 0 : this.alpha0[i];

    this.geometry.setDrawRange(0, this.alive);
    this.posAttr.needsUpdate = true;
    this.colorAttr.needsUpdate = true;
    this.sizeAttr.needsUpdate = true;
    this.alphaAttr.needsUpdate = true;
  }

  /** High-level burst spawn with randomized spread / life / size. */
  spawn(b: ParticleBurst): void {
    const count = Math.max(1, Math.round(b.count ?? 1));
    const lifeVar = b.lifeVar ?? 0;
    const sizeVar = b.sizeVar ?? 0;
    const baseVx = b.vel?.x ?? 0;
    const baseVy = b.vel?.y ?? 0;
    const baseVz = b.vel?.z ?? 0;

    for (let n = 0; n < count; n++) {
      let px = b.pos.x;
      let py = b.pos.y;
      let pz = b.pos.z;
      if (b.posSpread && b.posSpread > 0) {
        randDir(_off).multiplyScalar(b.posSpread * Math.cbrt(Math.random()));
        px += _off.x;
        py += _off.y;
        pz += _off.z;
      }
      let vx = baseVx;
      let vy = baseVy;
      let vz = baseVz;
      if (b.spread && b.spread > 0) {
        randDir(_dir).multiplyScalar(b.spread * Math.cbrt(Math.random()));
        vx += _dir.x;
        vy += _dir.y;
        vz += _dir.z;
      }
      const lifeMul = lifeVar > 0 ? 1 + (Math.random() * 2 - 1) * lifeVar : 1;
      const sizeMul = sizeVar > 0 ? 1 + (Math.random() * 2 - 1) * sizeVar : 1;
      this.spawnOne(px, py, pz, vx, vy, vz, {
        ...b,
        life: b.life * lifeMul,
        sizeStart: b.sizeStart * sizeMul,
        sizeEnd: b.sizeEnd * sizeMul,
      });
    }
  }

  /** Advance physics, recompute size/alpha/color attributes, recycle dead. */
  update(dt: number): void {
    if (dt <= 0) return;
    const pa = this.posAttr.array as Float32Array;
    const ca = this.colorAttr.array as Float32Array;
    const sa = this.sizeAttr.array as Float32Array;
    const aa = this.alphaAttr.array as Float32Array;

    let n = this.alive;
    let i = 0;
    while (i < n) {
      const a = this.age[i] + dt;
      const lf = this.life[i];
      if (a >= lf) {
        n--;
        if (i !== n) this.copyParticle(n, i, pa);
        continue;
      }
      this.age[i] = a;

      const i3 = i * 3;
      let vx = this.vel[i3];
      let vy = this.vel[i3 + 1];
      let vz = this.vel[i3 + 2];
      vy += this.grav[i] * dt;
      const dr = this.drag[i];
      if (dr > 0) {
        const f = Math.exp(-dr * dt);
        vx *= f;
        vy *= f;
        vz *= f;
      }
      const sw = this.swirl[i];
      if (sw !== 0) {
        const c = Math.cos(sw * dt);
        const s = Math.sin(sw * dt);
        const nx = vx * c - vz * s;
        vz = vx * s + vz * c;
        vx = nx;
      }
      this.vel[i3] = vx;
      this.vel[i3 + 1] = vy;
      this.vel[i3 + 2] = vz;
      pa[i3] += vx * dt;
      pa[i3 + 1] += vy * dt;
      pa[i3 + 2] += vz * dt;

      const t = a / lf;
      sa[i] = lerp(this.size0[i], this.size1[i], t);
      let al = lerp(this.alpha0[i], this.alpha1[i], t);
      const fi = this.fadeIn[i];
      if (fi > 0 && t < fi) al *= t / fi;
      aa[i] = al;
      ca[i3] = lerp(this.col0[i3], this.col1[i3], t);
      ca[i3 + 1] = lerp(this.col0[i3 + 1], this.col1[i3 + 1], t);
      ca[i3 + 2] = lerp(this.col0[i3 + 2], this.col1[i3 + 2], t);
      i++;
    }
    this.alive = n;
    this.geometry.setDrawRange(0, n);
    // upload only the live prefix — with no update range, three uploads the
    // FULL capacity arrays via bufferSubData every frame (~160KB/frame here)
    if (n > 0) {
      for (const [attr, itemSize] of [
        [this.posAttr, 3],
        [this.colorAttr, 3],
        [this.sizeAttr, 1],
        [this.alphaAttr, 1],
      ] as const) {
        attr.clearUpdateRanges();
        attr.addUpdateRange(0, n * itemSize);
        attr.needsUpdate = true;
      }
    }
  }

  /** swap-remove support: copy particle `src` into slot `dst` */
  private copyParticle(src: number, dst: number, posArray: Float32Array): void {
    const s3 = src * 3;
    const d3 = dst * 3;
    posArray[d3] = posArray[s3];
    posArray[d3 + 1] = posArray[s3 + 1];
    posArray[d3 + 2] = posArray[s3 + 2];
    this.vel[d3] = this.vel[s3];
    this.vel[d3 + 1] = this.vel[s3 + 1];
    this.vel[d3 + 2] = this.vel[s3 + 2];
    this.col0[d3] = this.col0[s3];
    this.col0[d3 + 1] = this.col0[s3 + 1];
    this.col0[d3 + 2] = this.col0[s3 + 2];
    this.col1[d3] = this.col1[s3];
    this.col1[d3 + 1] = this.col1[s3 + 1];
    this.col1[d3 + 2] = this.col1[s3 + 2];
    this.age[dst] = this.age[src];
    this.life[dst] = this.life[src];
    this.size0[dst] = this.size0[src];
    this.size1[dst] = this.size1[src];
    this.alpha0[dst] = this.alpha0[src];
    this.alpha1[dst] = this.alpha1[src];
    this.grav[dst] = this.grav[src];
    this.drag[dst] = this.drag[src];
    this.swirl[dst] = this.swirl[src];
    this.fadeIn[dst] = this.fadeIn[src];
  }

  clear(): void {
    this.alive = 0;
    this.geometry.setDrawRange(0, 0);
  }

  dispose(): void {
    this.scene.remove(this.points);
    this.geometry.dispose();
    this.material.dispose();
    this.texture.dispose();
  }
}

// ---------------------------------------------------------------------------
// RingPool — pooled expanding (or imploding) additive shockwave rings
// ---------------------------------------------------------------------------

export interface RingSpawnOptions {
  pos: THREE.Vector3;
  color: THREE.ColorRepresentation;
  /** HDR multiplier for bloom (default 2.5) */
  intensity?: number;
  /** ring radius at birth / death (death can be smaller -> implosion) */
  startScale?: number;
  endScale?: number;
  life?: number;
  alpha?: number;
  /** plane normal; default (0,1,0) = flat on the ground */
  normal?: THREE.Vector3;
}

interface RingItem {
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  active: boolean;
  age: number;
  life: number;
  from: number;
  to: number;
  alpha: number;
}

const _zAxis = new THREE.Vector3(0, 0, 1);
const _nrm = new THREE.Vector3();

export class RingPool {
  private readonly scene: THREE.Scene;
  private readonly capacity: number;
  private readonly geometry: THREE.RingGeometry;
  private readonly items: RingItem[] = [];

  constructor(scene: THREE.Scene, capacity = 24) {
    this.scene = scene;
    this.capacity = capacity;
    this.geometry = new THREE.RingGeometry(0.82, 1, 64);
  }

  private acquire(): RingItem {
    for (const it of this.items) {
      if (!it.active) return it;
    }
    if (this.items.length < this.capacity) {
      const mat = new THREE.MeshBasicMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
        toneMapped: false,
      });
      const mesh = new THREE.Mesh(this.geometry, mat);
      mesh.frustumCulled = false;
      mesh.renderOrder = 11;
      mesh.visible = false;
      this.scene.add(mesh);
      const it: RingItem = { mesh, mat, active: false, age: 0, life: 1, from: 0, to: 1, alpha: 1 };
      this.items.push(it);
      return it;
    }
    // steal the most-finished active ring
    let best = this.items[0];
    let bestT = -1;
    for (const it of this.items) {
      const t = it.age / it.life;
      if (t > bestT) {
        bestT = t;
        best = it;
      }
    }
    return best;
  }

  spawn(o: RingSpawnOptions): void {
    const it = this.acquire();
    it.active = true;
    it.age = 0;
    it.life = Math.max(0.05, o.life ?? 0.5);
    it.from = o.startScale ?? 0.5;
    it.to = o.endScale ?? 4;
    it.alpha = o.alpha ?? 1;
    it.mat.color.set(o.color).multiplyScalar(o.intensity ?? 2.5);
    it.mat.opacity = it.alpha;
    it.mesh.position.copy(o.pos);
    _nrm.copy(o.normal ?? THREE.Object3D.DEFAULT_UP);
    if (_nrm.lengthSq() < 1e-8) _nrm.set(0, 1, 0);
    _nrm.normalize();
    it.mesh.quaternion.setFromUnitVectors(_zAxis, _nrm);
    const s = Math.max(0.001, it.from);
    it.mesh.scale.set(s, s, 1);
    it.mesh.visible = true;
  }

  update(dt: number): void {
    for (const it of this.items) {
      if (!it.active) continue;
      it.age += dt;
      const t = it.age / it.life;
      if (t >= 1) {
        it.active = false;
        it.mesh.visible = false;
        it.mat.opacity = 0;
        continue;
      }
      const s = Math.max(0.001, lerp(it.from, it.to, outCubic(t)));
      it.mesh.scale.set(s, s, 1);
      const u = 1 - t;
      it.mat.opacity = it.alpha * u * Math.sqrt(u);
    }
  }

  dispose(): void {
    for (const it of this.items) {
      this.scene.remove(it.mesh);
      it.mat.dispose();
    }
    this.items.length = 0;
    this.geometry.dispose();
  }
}

// ---------------------------------------------------------------------------
// PillarPool — pooled vertical light pillars (open cylinders, grow & fade)
// ---------------------------------------------------------------------------

export interface PillarSpawnOptions {
  /** base of the pillar (it grows straight up from here) */
  pos: THREE.Vector3;
  color: THREE.ColorRepresentation;
  intensity?: number;
  radius?: number;
  height?: number;
  life?: number;
  alpha?: number;
}

interface PillarItem {
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  active: boolean;
  age: number;
  life: number;
  radius: number;
  height: number;
  alpha: number;
}

export class PillarPool {
  private readonly scene: THREE.Scene;
  private readonly capacity: number;
  private readonly geometry: THREE.CylinderGeometry;
  private readonly gradient: THREE.CanvasTexture;
  private readonly items: PillarItem[] = [];

  constructor(scene: THREE.Scene, capacity = 10) {
    this.scene = scene;
    this.capacity = capacity;
    // unit cylinder with its BASE at y=0 (translated up half a unit)
    this.geometry = new THREE.CylinderGeometry(0.86, 1, 1, 24, 1, true);
    this.geometry.translate(0, 0.5, 0);
    this.gradient = createPillarGradientTexture();
  }

  private acquire(): PillarItem {
    for (const it of this.items) {
      if (!it.active) return it;
    }
    if (this.items.length < this.capacity) {
      const mat = new THREE.MeshBasicMaterial({
        color: 0xffffff,
        map: this.gradient,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
        toneMapped: false,
      });
      const mesh = new THREE.Mesh(this.geometry, mat);
      mesh.frustumCulled = false;
      mesh.renderOrder = 11;
      mesh.visible = false;
      this.scene.add(mesh);
      const it: PillarItem = {
        mesh, mat, active: false, age: 0, life: 1, radius: 1, height: 6, alpha: 1,
      };
      this.items.push(it);
      return it;
    }
    let best = this.items[0];
    let bestT = -1;
    for (const it of this.items) {
      const t = it.age / it.life;
      if (t > bestT) {
        bestT = t;
        best = it;
      }
    }
    return best;
  }

  spawn(o: PillarSpawnOptions): void {
    const it = this.acquire();
    it.active = true;
    it.age = 0;
    it.life = Math.max(0.05, o.life ?? 0.8);
    it.radius = o.radius ?? 1;
    it.height = o.height ?? 6;
    it.alpha = o.alpha ?? 0.85;
    it.mat.color.set(o.color).multiplyScalar(o.intensity ?? 2.8);
    it.mat.opacity = 0;
    it.mesh.position.copy(o.pos);
    it.mesh.scale.set(it.radius, 0.001, it.radius);
    it.mesh.rotation.y = Math.random() * Math.PI * 2;
    it.mesh.visible = true;
  }

  update(dt: number): void {
    for (const it of this.items) {
      if (!it.active) continue;
      it.age += dt;
      const t = it.age / it.life;
      if (t >= 1) {
        it.active = false;
        it.mesh.visible = false;
        it.mat.opacity = 0;
        continue;
      }
      const grow = outCubic(Math.min(1, t * 2.2));
      const h = it.height * (0.25 + 0.75 * grow);
      const r = it.radius * (1 - 0.3 * t);
      it.mesh.scale.set(Math.max(0.001, r), Math.max(0.001, h), Math.max(0.001, r));
      it.mesh.rotation.y += dt * 0.8;
      const u = 1 - t;
      it.mat.opacity = it.alpha * u * u * (0.4 + 0.6 * grow) * 2.2;
      if (it.mat.opacity > 1) it.mat.opacity = 1;
    }
  }

  dispose(): void {
    for (const it of this.items) {
      this.scene.remove(it.mesh);
      it.mat.dispose();
    }
    this.items.length = 0;
    this.geometry.dispose();
    this.gradient.dispose();
  }
}
