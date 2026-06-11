/**
 * Arena & environment — Shadow & Light: Ninja Duel.
 *
 * The star of the show is the FLOOR: a circular stone disc whose surface is
 * painted live by the zone field (ZONE_GLSL). Wherever the moving geometric
 * light shapes pass, the stone reads as warm moonlit ivory; everywhere else
 * collapses into near-black indigo. A thin molten-gold rim traces every
 * light/dark frontier and blooms.
 *
 * Above the floor, volumetric shafts (additive cones / slabs) track the
 * moving shapes in 3D. Around the arena: a torii gate, stone lanterns with
 * flickering flames, rocks, dead trees and bamboo, and slowly drifting
 * geometric shards with glowing wireframe edges. Overhead: a gradient night
 * sky, stars, and a huge blooming moon.
 */

import * as THREE from 'three';
import type { CreateArena, ZoneShapeSnapshot } from '../types';
import { TUNING } from '../types';
import { ZONE_GLSL } from '../zones/zoneField';

// ---------------------------------------------------------------------------
// Deterministic PRNG so the arena layout is stable run-to-run
// ---------------------------------------------------------------------------

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ---------------------------------------------------------------------------
// GLSL — floor
// ---------------------------------------------------------------------------

const FLOOR_VERT = /* glsl */ `
varying vec3 vWorldPos;
void main() {
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vWorldPos = wp.xyz;
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;

// NOTE: ZONE_GLSL is prepended at material creation; it declares the zone
// uniforms (uShapeA / uShapeB / uShapeCount) and zoneLight(). Do not redeclare.
const FLOOR_FRAG = /* glsl */ `
uniform float uTime;
uniform float uArenaRadius;
varying vec3 vWorldPos;

float hash21(vec2 p) {
  p = fract(p * vec2(234.34, 435.345));
  p += dot(p, p + 34.23);
  return fract(p.x * p.y);
}

void main() {
  vec2 p = vWorldPos.xz;
  float r = length(p);
  float L = zoneLight(p);
  // crisp graphic shapes
  float lit = smoothstep(0.35, 0.65, L);

  // ---- LIT: warm moonlit ivory stone tiles -------------------------------
  vec2 tp = p * 0.5;
  vec2 cellId = floor(tp);
  vec2 gt = abs(fract(tp) - 0.5);
  float groove = smoothstep(0.40, 0.485, max(gt.x, gt.y));
  float shade = hash21(cellId) * 0.07;
  vec3 litCol = vec3(0.78, 0.77, 0.71);
  litCol *= 1.0 - groove * 0.22;
  litCol -= shade;
  // slight radial falloff so the disc reads as a stage
  litCol *= 1.0 - smoothstep(4.0, uArenaRadius + 5.0, r) * 0.30;

  // ---- DARK: near-black indigo, faint grid shimmer, twinkling specks -----
  vec3 darkCol = vec3(0.010, 0.012, 0.034);
  vec2 gg = abs(fract(p * 0.22) - 0.5);
  float grid = smoothstep(0.46, 0.5, max(gg.x, gg.y));
  float shimmer = 0.5 + 0.5 * sin(uTime * 0.6 + p.x * 0.35 - p.y * 0.27);
  darkCol += vec3(0.018, 0.022, 0.052) * grid * shimmer;
  vec2 sp = p * 1.3;
  vec2 sCell = floor(sp);
  float sh = hash21(sCell);
  float speck = step(0.96, sh);
  float sd = length(fract(sp) - 0.5);
  float spark = (1.0 - smoothstep(0.02, 0.10, sd)) * speck;
  float tw = 0.35 + 0.65 * (0.5 + 0.5 * sin(uTime * (1.0 + sh * 4.0) + sh * 50.0));
  darkCol += vec3(0.30, 0.42, 0.85) * spark * tw * 0.3; // faint — must never read as eyes

  vec3 col = mix(darkCol, litCol, lit);

  // ---- molten-gold rim wherever light meets dark (blooms) ----------------
  float band = smoothstep(0.34, 0.5, L) * (1.0 - smoothstep(0.5, 0.66, L));
  band = band * band * (3.0 - 2.0 * band);
  col += vec3(1.5, 1.0, 0.30) * band;

  // ---- arena boundary -----------------------------------------------------
  float outside = smoothstep(uArenaRadius + 0.4, uArenaRadius + 5.0, r);
  col = mix(col, vec3(0.003, 0.003, 0.009), outside);
  float ringD = abs(r - uArenaRadius);
  float ringCore = 1.0 - smoothstep(0.0, 0.28, ringD);
  float ringHalo = exp(-ringD * 1.6) * 0.10;
  float pulse = 0.85 + 0.15 * sin(uTime * 1.7);
  col += vec3(2.6, 1.75, 0.5) * ringCore * pulse;
  col += vec3(0.9, 0.6, 0.2) * ringHalo;

  // ---- depth haze: distant floor sinks into the night ---------------------
  float viewDist = distance(vWorldPos, cameraPosition);
  col = mix(col, vec3(0.004, 0.004, 0.010), smoothstep(18.0, 50.0, viewDist));

  gl_FragColor = vec4(col, 1.0);
}
`;

// ---------------------------------------------------------------------------
// GLSL — sky dome (top-down black -> indigo gradient)
// ---------------------------------------------------------------------------

const SKY_VERT = /* glsl */ `
varying vec3 vDir;
void main() {
  vDir = position;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const SKY_FRAG = /* glsl */ `
varying vec3 vDir;
void main() {
  float t = clamp(normalize(vDir).y * 0.5 + 0.5, 0.0, 1.0);
  vec3 zenith = vec3(0.001, 0.001, 0.005);
  vec3 mid = vec3(0.028, 0.034, 0.100);
  vec3 horizon = vec3(0.052, 0.044, 0.110);
  vec3 col = mix(horizon, mid, smoothstep(0.42, 0.60, t));
  col = mix(col, zenith, smoothstep(0.60, 0.98, t));
  // below the horizon: fall to pitch black
  col = mix(vec3(0.0015, 0.0015, 0.004), col, smoothstep(0.30, 0.48, t));
  gl_FragColor = vec4(col, 1.0);
}
`;

// ---------------------------------------------------------------------------
// GLSL — moon halo (soft additive radial glow)
// ---------------------------------------------------------------------------

const HALO_VERT = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const HALO_FRAG = /* glsl */ `
varying vec2 vUv;
void main() {
  float d = distance(vUv, vec2(0.5)) * 2.0;
  float a = pow(max(0.0, 1.0 - d), 2.6) * 0.5;
  gl_FragColor = vec4(vec3(0.72, 0.78, 1.0) * a, a);
}
`;

// ---------------------------------------------------------------------------
// Factory
// ---------------------------------------------------------------------------

export const createArena: CreateArena = (scene, zone) => {
  const rng = mulberry32(0x5a6d4a01);
  const root = new THREE.Group();
  root.name = 'arena';
  scene.add(root);

  // Night fog (sky / stars / shafts opt out individually)
  const previousFog = scene.fog;
  scene.fog = new THREE.FogExp2(0x05060d, 0.0085);

  let elapsed = 0;

  // =========================================================================
  // 1. THE FLOOR
  // =========================================================================

  const uTime: THREE.IUniform = { value: 0 };
  const floorMat = new THREE.ShaderMaterial({
    uniforms: {
      ...zone.uniforms, // shared IUniform objects — ZoneField updates them in place
      uTime,
      uArenaRadius: { value: TUNING.ARENA_RADIUS },
    },
    vertexShader: FLOOR_VERT,
    fragmentShader: ZONE_GLSL + FLOOR_FRAG,
  });
  const floorGeo = new THREE.CircleGeometry(TUNING.ARENA_RADIUS + 6, 96);
  const floor = new THREE.Mesh(floorGeo, floorMat);
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = 0;
  root.add(floor);

  // Physical boundary ring hovering just above the painted one (blooms)
  const boundaryMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(1.0, 0.72, 0.22).multiplyScalar(2.6),
    toneMapped: false,
    fog: false,
  });
  const boundary = new THREE.Mesh(
    new THREE.TorusGeometry(TUNING.ARENA_RADIUS, 0.06, 8, 128),
    boundaryMat,
  );
  boundary.rotation.x = -Math.PI / 2;
  boundary.position.y = 0.05;
  root.add(boundary);

  // Vast dark ground beneath/beyond the disc so the props sit on something
  const groundMat = new THREE.MeshStandardMaterial({
    color: 0x05060c,
    roughness: 1,
    metalness: 0,
  });
  const ground = new THREE.Mesh(new THREE.CircleGeometry(180, 48), groundMat);
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -0.06;
  ground.receiveShadow = true;
  root.add(ground);

  // =========================================================================
  // 2. VOLUMETRIC LIGHT SHAFTS — synced to zone.getShapes() every frame
  // =========================================================================

  const shaftGroup = new THREE.Group();
  shaftGroup.name = 'lightShafts';
  root.add(shaftGroup);

  // unit geometries spanning y: 0..1, scaled per shape
  const coneGeo = new THREE.CylinderGeometry(0.55, 1, 1, 24, 1, true);
  coneGeo.translate(0, 0.5, 0);
  const slabGeo = new THREE.BoxGeometry(1, 1, 1);
  slabGeo.translate(0, 0.5, 0);
  const columnGeo = new THREE.CylinderGeometry(0.9, 1, 1, 18, 1, true);
  columnGeo.translate(0, 0.5, 0);

  const lightShaftMat = new THREE.MeshBasicMaterial({
    color: 0xfff2cf,
    transparent: true,
    opacity: 0.02,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.FrontSide,
    fog: false,
  });
  const beamShaftMat = new THREE.MeshBasicMaterial({
    color: 0xffeec2,
    transparent: true,
    opacity: 0.014,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.FrontSide,
    fog: false,
  });
  const darkShaftMat = new THREE.MeshBasicMaterial({
    color: 0x2a1040, // faint violet-black smoke column
    transparent: true,
    opacity: 0.035,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.FrontSide,
    fog: false,
  });

  const conePool: THREE.Mesh[] = [];
  const slabPool: THREE.Mesh[] = [];
  const darkPool: THREE.Mesh[] = [];

  function acquire(pool: THREE.Mesh[], i: number, geo: THREE.BufferGeometry, mat: THREE.Material): THREE.Mesh {
    while (pool.length <= i) {
      const m = new THREE.Mesh(geo, mat);
      m.renderOrder = 4;
      m.frustumCulled = false;
      shaftGroup.add(m);
      pool.push(m);
    }
    const mesh = pool[i]!;
    mesh.visible = true;
    return mesh;
  }

  function syncShafts(shapes: readonly ZoneShapeSnapshot[]): void {
    let nCone = 0;
    let nSlab = 0;
    let nDark = 0;
    for (const s of shapes) {
      if (s.kind === 'circle' && s.sign === 1) {
        const m = acquire(conePool, nCone++, coneGeo, lightShaftMat);
        m.position.set(s.x, 0, s.z);
        m.scale.set(Math.max(s.a, 0.01), 9, Math.max(s.a, 0.01));
        m.rotation.set(0, 0, 0);
      } else if (s.kind === 'beam' && s.sign === 1) {
        const m = acquire(slabPool, nSlab++, slabGeo, beamShaftMat);
        m.position.set(s.x, 0, s.z);
        // beam runs along direction (cos b, sin b) in xz; box is long on local x
        m.rotation.set(0, -s.b, 0);
        m.scale.set(70, 8, Math.max(s.a * 2, 0.01));
      } else if (s.kind === 'circle' && s.sign === -1) {
        const m = acquire(darkPool, nDark++, columnGeo, darkShaftMat);
        m.position.set(s.x, 0, s.z);
        m.scale.set(Math.max(s.a * 0.85, 0.01), 7, Math.max(s.a * 0.85, 0.01));
        m.rotation.set(0, 0, 0);
      }
      // 'ring' / 'sector': floor pattern only, no volumetrics
    }
    for (let i = nCone; i < conePool.length; i++) conePool[i]!.visible = false;
    for (let i = nSlab; i < slabPool.length; i++) slabPool[i]!.visible = false;
    for (let i = nDark; i < darkPool.length; i++) darkPool[i]!.visible = false;
  }

  // =========================================================================
  // 3. SURROUNDINGS — graphic silhouettes against the night
  // =========================================================================

  const props = new THREE.Group();
  props.name = 'props';
  root.add(props);

  const woodMat = new THREE.MeshStandardMaterial({ color: 0x1c1014, roughness: 0.92, metalness: 0.02 });
  const stoneMat = new THREE.MeshStandardMaterial({
    color: 0x16181f,
    roughness: 0.95,
    metalness: 0,
    flatShading: true,
  });
  const rockMat = new THREE.MeshStandardMaterial({
    color: 0x121419,
    roughness: 1,
    metalness: 0,
    flatShading: true,
  });
  const bambooMat = new THREE.MeshStandardMaterial({ color: 0x0d1410, roughness: 0.85, metalness: 0 });

  const addShadowed = (parent: THREE.Object3D, mesh: THREE.Mesh): THREE.Mesh => {
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  };

  // ---- Torii gate ----------------------------------------------------------
  {
    const torii = new THREE.Group();
    const pillarGeo = new THREE.CylinderGeometry(0.55, 0.72, 10, 10);
    const left = addShadowed(torii, new THREE.Mesh(pillarGeo, woodMat));
    left.position.set(-5.5, 5, 0);
    left.rotation.z = -0.035;
    const right = addShadowed(torii, new THREE.Mesh(pillarGeo, woodMat));
    right.position.set(5.5, 5, 0);
    right.rotation.z = 0.035;
    // kasagi (top beam) + curved-feel cap above it
    const kasagi = addShadowed(torii, new THREE.Mesh(new THREE.BoxGeometry(15, 0.95, 1.35), woodMat));
    kasagi.position.set(0, 9.3, 0);
    const cap = addShadowed(torii, new THREE.Mesh(new THREE.BoxGeometry(16.6, 0.55, 1.55), woodMat));
    cap.position.set(0, 9.95, 0);
    const endGeo = new THREE.BoxGeometry(2.2, 0.55, 1.55);
    const endL = addShadowed(torii, new THREE.Mesh(endGeo, woodMat));
    endL.position.set(-8.3, 10.15, 0);
    endL.rotation.z = 0.2;
    const endR = addShadowed(torii, new THREE.Mesh(endGeo, woodMat));
    endR.position.set(8.3, 10.15, 0);
    endR.rotation.z = -0.2;
    // nuki (lower crossbeam) + center strut
    const nuki = addShadowed(torii, new THREE.Mesh(new THREE.BoxGeometry(12.4, 0.7, 0.9), woodMat));
    nuki.position.set(0, 7.3, 0);
    const strut = addShadowed(torii, new THREE.Mesh(new THREE.BoxGeometry(0.7, 1.7, 0.8), woodMat));
    strut.position.set(0, 8.3, 0);
    torii.position.set(0, 0, -34);
    props.add(torii);
  }

  // ---- Stone lanterns with flickering flames -------------------------------
  const flames: { mat: THREE.MeshStandardMaterial; phase: number; base: number }[] = [];
  {
    const baseGeo = new THREE.BoxGeometry(1.5, 0.5, 1.5);
    const colGeo = new THREE.CylinderGeometry(0.26, 0.4, 1.6, 8);
    const platGeo = new THREE.BoxGeometry(1.25, 0.3, 1.25);
    const boxGeo = new THREE.BoxGeometry(0.95, 0.9, 0.95);
    const winGeoX = new THREE.BoxGeometry(1.05, 0.42, 0.5);
    const winGeoZ = new THREE.BoxGeometry(0.5, 0.42, 1.05);
    const roofGeo = new THREE.CylinderGeometry(0.12, 1.15, 0.72, 4);
    const knobGeo = new THREE.SphereGeometry(0.17, 8, 6);

    const lanternAngles = [0.45, 1.55, 2.65, 3.85, 5.1];
    for (let i = 0; i < lanternAngles.length; i++) {
      const lantern = new THREE.Group();
      addShadowed(lantern, new THREE.Mesh(baseGeo, stoneMat)).position.y = 0.25;
      addShadowed(lantern, new THREE.Mesh(colGeo, stoneMat)).position.y = 1.3;
      addShadowed(lantern, new THREE.Mesh(platGeo, stoneMat)).position.y = 2.25;
      addShadowed(lantern, new THREE.Mesh(boxGeo, stoneMat)).position.y = 2.85;
      // glowing flame windows poking through the firebox on all four sides
      const flameMat = new THREE.MeshStandardMaterial({
        color: 0x402008,
        emissive: 0xffa84d,
        emissiveIntensity: 3.2,
      });
      const wx = new THREE.Mesh(winGeoX, flameMat);
      wx.position.y = 2.85;
      lantern.add(wx);
      const wz = new THREE.Mesh(winGeoZ, flameMat);
      wz.position.y = 2.85;
      lantern.add(wz);
      const roof = addShadowed(lantern, new THREE.Mesh(roofGeo, stoneMat));
      roof.position.y = 3.66;
      roof.rotation.y = Math.PI / 4;
      addShadowed(lantern, new THREE.Mesh(knobGeo, stoneMat)).position.y = 4.15;

      const ang = lanternAngles[i]! + rng() * 0.25;
      const r = 25 + rng() * 3;
      lantern.position.set(Math.cos(ang) * r, 0, Math.sin(ang) * r);
      lantern.rotation.y = rng() * Math.PI;
      const scale = 0.9 + rng() * 0.45;
      lantern.scale.setScalar(scale);
      props.add(lantern);
      flames.push({ mat: flameMat, phase: rng() * Math.PI * 2, base: 3.2 });
    }
  }

  // ---- Rock clusters --------------------------------------------------------
  {
    const rockGeo = new THREE.DodecahedronGeometry(1, 0);
    const clusterAngles = [0.95, 2.1, 3.3, 4.5, 5.7];
    for (const ca of clusterAngles) {
      const r = 27 + rng() * 7;
      const cx = Math.cos(ca) * r;
      const cz = Math.sin(ca) * r;
      const n = 3 + Math.floor(rng() * 3);
      for (let i = 0; i < n; i++) {
        const rock = addShadowed(props, new THREE.Mesh(rockGeo, rockMat));
        const s = 0.6 + rng() * 1.9;
        rock.scale.set(s * (0.7 + rng() * 0.6), s * (0.5 + rng() * 0.5), s * (0.7 + rng() * 0.6));
        rock.position.set(cx + (rng() - 0.5) * 5, rock.scale.y * 0.42, cz + (rng() - 0.5) * 5);
        rock.rotation.set(rng() * Math.PI, rng() * Math.PI, rng() * Math.PI);
      }
    }
  }

  // ---- Bamboo poles & dead trees ---------------------------------------------
  {
    // bamboo: thin straight poles in two stands
    const poleGeo = new THREE.CylinderGeometry(0.13, 0.17, 1, 6);
    const stands = [
      { ang: 1.05, r: 30 },
      { ang: 4.0, r: 31 },
    ];
    for (const st of stands) {
      const cx = Math.cos(st.ang) * st.r;
      const cz = Math.sin(st.ang) * st.r;
      for (let i = 0; i < 5; i++) {
        const h = 7 + rng() * 4.5;
        const pole = addShadowed(props, new THREE.Mesh(poleGeo, bambooMat));
        pole.scale.set(1, h, 1);
        pole.position.set(cx + (rng() - 0.5) * 4, h / 2, cz + (rng() - 0.5) * 4);
        pole.rotation.set((rng() - 0.5) * 0.12, 0, (rng() - 0.5) * 0.12);
      }
    }
    // dead trees: tapered trunk + a couple of bare branches
    const trunkGeo = new THREE.CylinderGeometry(0.09, 0.34, 1, 7);
    const branchGeo = new THREE.CylinderGeometry(0.045, 0.1, 1, 5);
    const treeSpots = [
      { ang: 2.55, r: 29 },
      { ang: 5.35, r: 28 },
      { ang: 0.1, r: 33 },
    ];
    for (const ts of treeSpots) {
      const tree = new THREE.Group();
      const h = 7.5 + rng() * 3;
      const trunk = addShadowed(tree, new THREE.Mesh(trunkGeo, woodMat));
      trunk.scale.set(1, h, 1);
      trunk.position.y = h / 2;
      const nb = 2 + Math.floor(rng() * 2);
      for (let i = 0; i < nb; i++) {
        const bl = 2.2 + rng() * 1.8;
        const branch = addShadowed(tree, new THREE.Mesh(branchGeo, woodMat));
        branch.scale.set(1, bl, 1);
        const ba = rng() * Math.PI * 2;
        const by = h * (0.55 + rng() * 0.35);
        branch.position.set(Math.cos(ba) * bl * 0.32, by + bl * 0.3, Math.sin(ba) * bl * 0.32);
        branch.rotation.set(Math.sin(ba) * 1.0, 0, -Math.cos(ba) * 1.0);
      }
      tree.position.set(Math.cos(ts.ang) * ts.r, 0, Math.sin(ts.ang) * ts.r);
      tree.rotation.y = rng() * Math.PI * 2;
      props.add(tree);
    }
  }

  // ---- Floating geometric shards (echo the zone-shape theme) -----------------
  interface Shard {
    obj: THREE.Object3D;
    r: number;
    y: number;
    ang: number;
    orbit: number;
    bobAmp: number;
    bobSpeed: number;
    phase: number;
    spinX: number;
    spinY: number;
    spinZ: number;
  }
  const shards: Shard[] = [];
  {
    const octa = new THREE.OctahedronGeometry(1, 0);
    const tetra = new THREE.TetrahedronGeometry(1, 0);
    const octaEdges = new THREE.EdgesGeometry(octa);
    const tetraEdges = new THREE.EdgesGeometry(tetra);
    const shardBodyMat = new THREE.MeshStandardMaterial({
      color: 0x0a0a14,
      roughness: 0.35,
      metalness: 0.7,
      flatShading: true,
    });
    const edgeMatCool = new THREE.LineBasicMaterial({
      color: new THREE.Color(0x9fdcff).multiplyScalar(3.0),
      toneMapped: false,
      transparent: true,
      opacity: 0.9,
      fog: false,
    });
    const edgeMatViolet = new THREE.LineBasicMaterial({
      color: new THREE.Color(0xb03cff).multiplyScalar(3.0),
      toneMapped: false,
      transparent: true,
      opacity: 0.9,
      fog: false,
    });

    const count = 11;
    for (let i = 0; i < count; i++) {
      const useOcta = rng() > 0.45;
      const body = new THREE.Mesh(useOcta ? octa : tetra, shardBodyMat);
      const edges = new THREE.LineSegments(
        useOcta ? octaEdges : tetraEdges,
        i % 2 === 0 ? edgeMatCool : edgeMatViolet,
      );
      body.add(edges);
      const s = 0.7 + rng() * 1.4;
      body.scale.setScalar(s);
      const shard: Shard = {
        obj: body,
        r: 24 + rng() * 12,
        y: 6 + rng() * 11,
        ang: rng() * Math.PI * 2,
        orbit: (rng() > 0.5 ? 1 : -1) * (0.015 + rng() * 0.04),
        bobAmp: 0.5 + rng() * 1.1,
        bobSpeed: 0.25 + rng() * 0.5,
        phase: rng() * Math.PI * 2,
        spinX: (rng() - 0.5) * 0.5,
        spinY: (rng() - 0.5) * 0.7,
        spinZ: (rng() - 0.5) * 0.4,
      };
      body.position.set(Math.cos(shard.ang) * shard.r, shard.y, Math.sin(shard.ang) * shard.r);
      props.add(body);
      shards.push(shard);
    }
  }

  // =========================================================================
  // 4. SKY — gradient dome, stars, moon + halo
  // =========================================================================

  const sky = new THREE.Group();
  sky.name = 'sky';
  root.add(sky);

  const skyMat = new THREE.ShaderMaterial({
    vertexShader: SKY_VERT,
    fragmentShader: SKY_FRAG,
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
  });
  const skyDome = new THREE.Mesh(new THREE.SphereGeometry(300, 28, 18), skyMat);
  skyDome.renderOrder = -10;
  skyDome.frustumCulled = false;
  sky.add(skyDome);

  // stars
  {
    const N = 600;
    const pos = new Float32Array(N * 3);
    const col = new Float32Array(N * 3);
    const tmp = new THREE.Color();
    for (let i = 0; i < N; i++) {
      // random direction biased to the upper hemisphere
      let x = rng() * 2 - 1;
      let y = rng() * 0.95 + 0.05;
      let z = rng() * 2 - 1;
      const len = Math.hypot(x, y, z) || 1;
      const R = 282;
      x = (x / len) * R;
      y = (y / len) * R;
      z = (z / len) * R;
      pos[i * 3] = x;
      pos[i * 3 + 1] = y;
      pos[i * 3 + 2] = z;
      const warm = rng() < 0.18;
      const b = 0.35 + rng() * 0.65;
      tmp.setRGB(warm ? b : b * 0.82, warm ? b * 0.88 : b * 0.9, warm ? b * 0.7 : b);
      col[i * 3] = tmp.r;
      col[i * 3 + 1] = tmp.g;
      col[i * 3 + 2] = tmp.b;
    }
    const starGeo = new THREE.BufferGeometry();
    starGeo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    starGeo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    const starMat = new THREE.PointsMaterial({
      size: 1.8,
      sizeAttenuation: false,
      vertexColors: true,
      transparent: true,
      opacity: 0.95,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      fog: false,
      toneMapped: false,
    });
    const stars = new THREE.Points(starGeo, starMat);
    stars.renderOrder = -9;
    stars.frustumCulled = false;
    sky.add(stars);
  }

  // moon + halo, high and at an angle
  // low on the horizon so the fight camera actually frames it behind the torii
  const moonPos = new THREE.Vector3(30, 46, -150);
  {
    const haloMat = new THREE.ShaderMaterial({
      vertexShader: HALO_VERT,
      fragmentShader: HALO_FRAG,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      fog: false,
    });
    const halo = new THREE.Mesh(new THREE.PlaneGeometry(58, 58), haloMat);
    halo.position.copy(moonPos).multiplyScalar(1.02);
    halo.lookAt(0, 0, 0);
    halo.renderOrder = -8;
    sky.add(halo);

    const moonMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(1.0, 0.97, 0.88).multiplyScalar(3.0),
      toneMapped: false,
      fog: false,
    });
    const moon = new THREE.Mesh(new THREE.CircleGeometry(9.5, 48), moonMat);
    moon.position.copy(moonPos);
    moon.lookAt(0, 0, 0);
    moon.renderOrder = -7;
    sky.add(moon);
  }

  // =========================================================================
  // 5. LIGHTING — dim and blue; the floor shader carries the drama
  // =========================================================================

  const hemi = new THREE.HemisphereLight(0x32406e, 0x05060a, 0.4);
  root.add(hemi);

  const ambient = new THREE.AmbientLight(0x18203a, 0.22);
  root.add(ambient);

  const moonlight = new THREE.DirectionalLight(0x9db4ff, 0.5);
  moonlight.position.copy(moonPos).normalize().multiplyScalar(60);
  moonlight.castShadow = true;
  moonlight.shadow.mapSize.set(2048, 2048);
  moonlight.shadow.camera.left = -25;
  moonlight.shadow.camera.right = 25;
  moonlight.shadow.camera.top = 25;
  moonlight.shadow.camera.bottom = -25;
  moonlight.shadow.camera.near = 10;
  moonlight.shadow.camera.far = 160;
  moonlight.shadow.bias = -0.0004;
  root.add(moonlight);
  root.add(moonlight.target);
  moonlight.target.position.set(0, 0, 0);

  // initial sync so frame 0 already matches the floor
  syncShafts(zone.getShapes());

  // =========================================================================
  // 6. API
  // =========================================================================

  return {
    update(dt: number): void {
      elapsed += dt;
      uTime.value = elapsed;

      // volumetric shafts follow the moving shapes exactly
      syncShafts(zone.getShapes());
      // gentle breathing of the shaft glow — bases must stay faint: these are
      // additive and stack across the whole arena; high values veil the frame
      lightShaftMat.opacity = 0.02 + 0.005 * Math.sin(elapsed * 1.25);
      beamShaftMat.opacity = 0.013 + 0.004 * Math.sin(elapsed * 1.6 + 1.1);

      // lantern flames flicker
      for (const f of flames) {
        f.mat.emissiveIntensity =
          f.base +
          0.5 * Math.sin(elapsed * 9.2 + f.phase) +
          0.3 * Math.sin(elapsed * 23.7 + f.phase * 2.3) +
          0.15 * Math.sin(elapsed * 41.3 + f.phase * 0.7);
      }

      // floating shards drift, bob, and tumble
      for (const sh of shards) {
        sh.ang += sh.orbit * dt;
        sh.obj.position.set(
          Math.cos(sh.ang) * sh.r,
          sh.y + Math.sin(elapsed * sh.bobSpeed + sh.phase) * sh.bobAmp,
          Math.sin(sh.ang) * sh.r,
        );
        sh.obj.rotation.x += sh.spinX * dt;
        sh.obj.rotation.y += sh.spinY * dt;
        sh.obj.rotation.z += sh.spinZ * dt;
      }
    },

    dispose(): void {
      root.traverse((o) => {
        const m = o as Partial<THREE.Mesh> & THREE.Object3D;
        if (m.geometry) m.geometry.dispose();
        const mat = (m as { material?: THREE.Material | THREE.Material[] }).material;
        if (Array.isArray(mat)) for (const x of mat) x.dispose();
        else if (mat) mat.dispose();
      });
      moonlight.shadow.map?.dispose();
      scene.remove(root);
      scene.fog = previousFog;
    },
  };
};
