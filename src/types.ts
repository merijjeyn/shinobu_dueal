/**
 * SHARED CONTRACTS — Shadow & Light: Ninja Duel
 *
 * This file is the single source of truth for every cross-module interface
 * and gameplay tuning constant. All subsystems (visuals, arena, fx, ui,
 * gameplay core) import from here and must conform exactly.
 *
 * Game premise (inspired by Samurai Jack's light-vs-dark ninja duel):
 *  - A LIGHT ninja (Hikari) turns invisible while standing in light — only
 *    his glowing eyes remain. While in light he moves faster and regenerates
 *    stamina faster.
 *  - A DARK ninja (Kage) turns invisible in darkness — only his burning red
 *    eyes remain. While in darkness he deals more damage and regenerates
 *    stamina faster.
 *  - The arena is covered by MOVING geometric shapes of light (rotating
 *    beams, gliding spotlights, pulsing rings, sweeping sectors). Everything
 *    not lit is darkness.
 */

import * as THREE from 'three';

// ---------------------------------------------------------------------------
// Teams / fighters
// ---------------------------------------------------------------------------

export type Team = 'light' | 'dark';

export const FIGHTER_NAMES: Record<Team, string> = {
  light: 'HIKARI',
  dark: 'KAGE',
};

// ---------------------------------------------------------------------------
// Gameplay tuning constants (single source of truth)
// ---------------------------------------------------------------------------

export const TUNING = {
  ARENA_RADIUS: 21, // playable radius; characters are clamped inside this
  GRAVITY: -34,
  MOVE_SPEED: 7.5,
  MOVE_ACCEL: 55,
  AIR_CONTROL: 0.45, // fraction of ground accel while airborne
  TURN_SPEED: 14, // rad/s facing slerp
  JUMP_VELOCITY: 13.5,
  DOUBLE_JUMP_VELOCITY: 12, // light ninja only
  AIR_DASH_SPEED: 22, // dark ninja only
  AIR_DASH_TIME: 0.22, // seconds
  HP_MAX: 100,
  STAMINA_MAX: 100,
  STAMINA_REGEN: 13, // per second, baseline
  SPECIAL_COST: 60,
  // Element buffs (active when a ninja stands in its own element)
  BUFF_SPEED_MULT: 1.28, // light ninja in light
  BUFF_DAMAGE_MULT: 1.3, // dark ninja in dark
  BUFF_REGEN_MULT: 1.75, // both, in their element
  // Damage
  DMG_LIGHT_COMBO: [6, 7, 10] as readonly number[],
  DMG_HEAVY: 16,
  DMG_SPECIAL_LIGHT: 24, // single big hit
  DMG_SPECIAL_DARK: [7, 7, 11] as readonly number[], // 3-hit rend
  // Melee reach
  ATTACK_RANGE_LIGHT: 2.6,
  ATTACK_RANGE_HEAVY: 3.0,
  ATTACK_ARC_DEG: 75, // half-angle of the hit cone
  // Hit reactions
  HITSTUN_LIGHT: 0.28,
  HITSTUN_HEAVY: 0.55,
  KNOCKBACK_LIGHT: 4,
  KNOCKBACK_HEAVY: 11,
  KNOCKBACK_SPECIAL: 13,
  HITSTOP: 0.07, // global freeze on hit connect, seconds
  // Element zone threshold: zone sample >= this counts as "in light"
  LIGHT_THRESHOLD: 0.5,
  // Temporary element pools spawned by specials
  POOL_RADIUS: 5,
  POOL_DURATION: 6,
} as const;

// ---------------------------------------------------------------------------
// Animation clips — names and timings are CONTRACT. The animation module
// must author clips whose durations match these numbers exactly, because the
// combat system schedules hit-frames from `strike` times.
// ---------------------------------------------------------------------------

export type ClipName =
  | 'idle'
  | 'run'
  | 'jumpUp'
  | 'doubleJump' // light ninja mid-air flip
  | 'airDash' // dark ninja horizontal lunge pose
  | 'fall'
  | 'land'
  | 'attackLight1'
  | 'attackLight2'
  | 'attackLight3'
  | 'attackHeavy'
  | 'specialLight' // Hikari: "Solar Rend" dash-strike
  | 'specialDark' // Kage: "Void Step" teleport 3-hit rend
  | 'hit'
  | 'knockdown'
  | 'ko'
  | 'victory';

export interface ClipInfo {
  /** total clip duration in seconds */
  duration: number;
  /** whether the clip loops */
  loop: boolean;
  /** times (s from clip start) at which the attack connects, if any */
  strikes?: readonly number[];
}

export const CLIP_INFO: Record<ClipName, ClipInfo> = {
  idle: { duration: 2.4, loop: true },
  run: { duration: 0.66, loop: true },
  jumpUp: { duration: 0.45, loop: false },
  doubleJump: { duration: 0.5, loop: false },
  airDash: { duration: 0.35, loop: false },
  fall: { duration: 0.7, loop: true },
  land: { duration: 0.22, loop: false },
  attackLight1: { duration: 0.38, loop: false, strikes: [0.16] },
  attackLight2: { duration: 0.36, loop: false, strikes: [0.15] },
  attackLight3: { duration: 0.52, loop: false, strikes: [0.22] },
  attackHeavy: { duration: 0.85, loop: false, strikes: [0.5] },
  specialLight: { duration: 1.1, loop: false, strikes: [0.45] },
  specialDark: { duration: 1.55, loop: false, strikes: [0.55, 0.82, 1.1] },
  hit: { duration: 0.3, loop: false },
  knockdown: { duration: 0.95, loop: false },
  ko: { duration: 1.3, loop: false },
  victory: { duration: 2.0, loop: true },
};

// ---------------------------------------------------------------------------
// Animator — implemented by src/actors/animation.ts
// ---------------------------------------------------------------------------

export interface AnimatorAPI {
  /** Crossfade to a clip. No-op if already playing it (unless restart). */
  play(name: ClipName, opts?: { fade?: number; restart?: boolean; timeScale?: number }): void;
  /** Currently playing clip. */
  readonly current: ClipName;
  /** Seconds into the current clip. */
  readonly clipTime: number;
  /** True once a non-looping clip has reached its end. */
  readonly finished: boolean;
  update(dt: number): void;
}

// ---------------------------------------------------------------------------
// Ninja visual — implemented by src/actors/ninjaModel.ts
// ---------------------------------------------------------------------------

/** Per-frame info the gameplay core feeds to the visual layer. */
export interface VisualPose {
  /** horizontal speed in u/s (drives run-cycle rate, lean) */
  speed: number;
  grounded: boolean;
  /** vertical velocity (drives fall pose blending if desired) */
  velY: number;
  /** 0..1 — how deep in own element (drives invisibility fade) */
  elementBlend: number;
  /** true for a few frames after taking a hit (drives flash) */
  hurtFlash: number; // 0..1, decays
  attacking: boolean;
  hp: number;
}

export interface NinjaVisual {
  /** Root object; gameplay core positions/rotates this. Faces +Z locally. */
  readonly root: THREE.Object3D;
  readonly animator: AnimatorAPI;
  readonly team: Team;
  /**
   * Per-frame update: scarf sim, eye glow, invisibility fade, sword trail.
   * Invisibility: at elementBlend≈1 the body fades to near-invisible
   * (opacity ~0.05 shimmer) but the EYES stay fully bright (bloom-glowing).
   */
  update(dt: number, pose: VisualPose): void;
  /** Named attachment points (e.g. 'weaponTip', 'head', 'chest', 'feet'). */
  getAnchor(name: 'weaponTip' | 'head' | 'chest' | 'feet'): THREE.Object3D;
  dispose(): void;
}

/** Factory — implemented in src/actors/ninjaModel.ts */
export type CreateNinjaVisual = (team: Team) => NinjaVisual;

// ---------------------------------------------------------------------------
// Zone field — implemented by src/zones/zoneField.ts (gameplay core team).
// The arena floor shader and 3D light volumes are driven from this.
// ---------------------------------------------------------------------------

export interface ZoneShapeSnapshot {
  /** 'circle' = spotlight disc, 'beam' = long rotating bar through a point,
   *  'ring' = annulus, 'sector' = sweeping wedge from center */
  kind: 'circle' | 'beam' | 'ring' | 'sector';
  x: number;
  z: number;
  /** circle: radius; beam: half-width; ring: mid radius; sector: angular half-width (rad) */
  a: number;
  /** beam: rotation angle (rad); ring: half thickness; sector: facing angle (rad); circle: unused */
  b: number;
  /** 1 = adds light, -1 = adds darkness (carves light away) */
  sign: 1 | -1;
}

export interface ZoneFieldAPI {
  /** advance shape motion (no-op when frozen) */
  update(dt: number): void;
  /** light coverage 0..1 at world (x,z). >= TUNING.LIGHT_THRESHOLD = lit */
  sample(x: number, z: number): number;
  /** spawn a temporary light/dark pool (from specials) */
  addPool(x: number, z: number, kind: Team, radius?: number, duration?: number): void;
  /** CPU-side snapshot of active shapes, for the arena's 3D light volumes */
  getShapes(): readonly ZoneShapeSnapshot[];
  /** uniforms for the floor shader (vec4 arrays etc) — updated in place */
  readonly uniforms: Record<string, THREE.IUniform>;
  /** freeze shape motion (used by tests) */
  frozen: boolean;
  /** find a currently-lit / currently-dark spot inside the arena (tests/AI) */
  findSpot(lit: boolean): { x: number; z: number } | null;
}

/**
 * GLSL chunk contract: zoneField exports a constant string ZONE_GLSL that
 * defines `float zoneLight(vec2 p)` given the uniforms in ZoneFieldAPI.uniforms.
 * The arena floor shader includes it to render light/dark patterning.
 */

// ---------------------------------------------------------------------------
// Effects — implemented by src/fx/effects.ts
// ---------------------------------------------------------------------------

export const TEAM_COLORS = {
  light: {
    body: 0xf2ead9,
    accent: 0xd9c79a,
    eyes: 0x9fdcff,
    glow: 0xbfe9ff,
    fx: 0xfff3c4,
  },
  dark: {
    body: 0x16121d,
    accent: 0x2a2138,
    eyes: 0xff3030,
    glow: 0xb03cff,
    fx: 0x8a2be2,
  },
} as const;

export interface EffectsAPI {
  /** per-frame update of all live particles; camera for billboarding */
  update(dt: number, camera: THREE.Camera): void;
  /** small slash spark at a melee hit */
  hitSpark(pos: THREE.Vector3, dir: THREE.Vector3, team: Team, heavy: boolean): void;
  /** expanding ground shockwave ring (heavy hits, landings from height) */
  impactRing(pos: THREE.Vector3, team: Team): void;
  jumpPuff(pos: THREE.Vector3): void;
  landPuff(pos: THREE.Vector3, strength: number): void;
  /** call every frame while running on ground; throttles internally */
  runDust(pos: THREE.Vector3): void;
  /** light ninja double-jump: radiant ring + feather sparkles */
  doubleJumpFlash(pos: THREE.Vector3): void;
  /** dark ninja air dash: smoke ribbon; call each frame of the dash */
  dashTrail(pos: THREE.Vector3): void;
  /** Hikari special: light streak from A to B, then radiant burst at B */
  specialLightStreak(from: THREE.Vector3, to: THREE.Vector3): void;
  specialLightBurst(pos: THREE.Vector3): void;
  /** Kage special: smoke implosion at vanish point / burst at strike point */
  specialDarkVanish(pos: THREE.Vector3): void;
  specialDarkStrike(pos: THREE.Vector3): void;
  koBurst(pos: THREE.Vector3, team: Team): void;
  dispose(): void;
}

/** Factory — implemented in src/fx/effects.ts.
 *  Also owns ambient atmosphere: drifting motes inside lit areas, shadow
 *  wisps in darkness (sampled from the zone field). */
export type CreateEffects = (scene: THREE.Scene, zone: ZoneFieldAPI) => EffectsAPI;

// ---------------------------------------------------------------------------
// Arena — implemented by src/world/arena.ts
// ---------------------------------------------------------------------------

export interface ArenaAPI {
  /** animate environment + sync 3D light volumes to zone.getShapes() */
  update(dt: number): void;
  dispose(): void;
}

/** Factory — implemented in src/world/arena.ts. Builds the floor (shader-lit
 *  by the zone field), volumetric light shafts matching the moving shapes,
 *  surrounding props (torii gate, lanterns, rocks, floating geometric shards),
 *  night sky with moon and stars, fog. */
export type CreateArena = (scene: THREE.Scene, zone: ZoneFieldAPI) => ArenaAPI;

// ---------------------------------------------------------------------------
// HUD / UI — implemented by src/ui/hud.ts
// ---------------------------------------------------------------------------

export interface HudFighterStats {
  name: string;
  team: Team;
  hp: number;
  maxHp: number;
  stamina: number;
  maxStamina: number;
  /** true when standing in own element (shows a buff glyph) */
  inElement: boolean;
  specialReady: boolean;
}

export interface HUDAPI {
  /** character select screen; resolves when the player picks a side */
  showSelect(onPick: (team: Team) => void): void;
  hideSelect(): void;
  /** set up the in-fight HUD for both fighters (left = player) */
  setFighters(p1: { name: string; team: Team }, p2: { name: string; team: Team }): void;
  /** per-frame bar refresh */
  update(p1: HudFighterStats, p2: HudFighterStats): void;
  /** big center banner: '3','2','1','FIGHT!','K.O.' etc. Auto-fades unless sticky. */
  banner(text: string, opts?: { sub?: string; sticky?: boolean }): void;
  clearBanner(): void;
  /** end screen with winner + rematch / character-select buttons */
  showKO(winnerName: string, onRematch: () => void, onMenu: () => void): void;
  hideKO(): void;
  /** floating damage number at projected screen position (0..1 normalized) */
  damagePop(screenX: number, screenY: number, amount: number, heavy: boolean): void;
  /** small controls cheat-sheet overlay; team affects the special's name */
  showControls(team: Team): void;
  hideAll(): void;
}

/** Factory — implemented in src/ui/hud.ts; mounts into #ui-root. */
export type CreateHUD = () => HUDAPI;

// ---------------------------------------------------------------------------
// Character snapshot (read-only view used by AI / debug / tests)
// ---------------------------------------------------------------------------

export interface CharacterSnapshot {
  team: Team;
  name: string;
  hp: number;
  stamina: number;
  pos: { x: number; y: number; z: number };
  facing: number; // yaw radians
  grounded: boolean;
  inElement: boolean;
  invisible: boolean;
  attacking: boolean;
  alive: boolean;
  currentClip: ClipName;
  moveSpeedEffective: number;
}

export type GamePhase = 'select' | 'countdown' | 'fight' | 'ko';

/** Debug/testing surface exposed on window.__GAME__ */
export interface GameDebugAPI {
  getPhase(): GamePhase;
  /** null while no fighters are spawned (select phase) */
  getPlayer(): CharacterSnapshot | null;
  getEnemy(): CharacterSnapshot | null;
  selectCharacter(team: Team): void;
  /** skip countdown instantly into 'fight' */
  skipIntro(): void;
  setAIEnabled(on: boolean): void;
  teleport(who: 'player' | 'enemy', x: number, z: number): void;
  setHP(who: 'player' | 'enemy', hp: number): void;
  setStamina(who: 'player' | 'enemy', v: number): void;
  zoneSample(x: number, z: number): number;
  setZoneFrozen(frozen: boolean): void;
  findSpot(lit: boolean): { x: number; z: number } | null;
  rematch(): void;
  toMenu(): void;
}

declare global {
  interface Window {
    __GAME__: GameDebugAPI;
  }
}
