# Shadow & Light — A Ninja Duel

A 3D third-person fighting game inspired by the Samurai Jack light-vs-dark ninja duel,
built with Three.js + TypeScript + Vite. No external assets — every model, animation,
particle, sound and shader is procedural.

## Run it

```bash
npm install
npm run dev        # → http://localhost:5183
```

## The duel

The arena is swept by **moving geometric shapes of light** — rotating moonbeam slats,
gliding spotlights, a breathing ring, a lighthouse sweep — and everything else is darkness.

| | HIKARI · the light ninja | KAGE · the dark ninja |
|---|---|---|
| Invisible… | in **light** (only cyan eyes remain) | in **darkness** (only red eyes remain) |
| Element buff | +28% move speed, +75% stamina regen | +30% damage, +75% stamina regen |
| Air move | **double jump** | **air dash** (jump again mid-air) |
| Special (60 stamina) | **SOLAR REND** — dashing light strike that ignites a light pool on the ground | **VOID STEP** — vanish, reappear behind the foe for a 3-hit rend, trailing a pool of darkness |

Both fighters have a fast light-attack 3-hit combo, a heavy knockback chop, stamina that
refills over time, and 100 HP. The AI opponent loses track of you while you're invisible —
it hunts your last known position — and will slip into its own element when hurt.

## Controls

| Input | Action |
|---|---|
| `W A S D` / arrows | move (camera-relative) |
| `Space` | jump — press again in air: double jump (Hikari) / air dash (Kage) |
| `J` / left click | light attack (tap repeatedly for the combo) |
| `K` / right click | heavy attack |
| `L` / `E` | special attack |
| `M` | mute |

## Validation

```bash
npm run typecheck
npm run build
npm run test:e2e    # 11 Playwright scenarios: movement, double jump vs air dash,
                    # combat, stamina, invisibility, element buffs, KO/rematch, AI
node scripts/screens.mjs   # screenshot walkthrough into shots/ (dev server must be up)
```

Tests drive the real game through keyboard events plus a `window.__GAME__` debug API
(teleport, zone sampling, zone freeze, AI toggle) for deterministic assertions.
