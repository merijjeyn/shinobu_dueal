/**
 * SHADOW & LIGHT — HUD / UI layer.
 *
 * Pure DOM (no Three.js). Mounts everything into #ui-root and exposes the
 * HUDAPI contract from src/types.ts:
 *  - character select screen (HIKARI vs KAGE cards)
 *  - classic-fighter top bars (HP + damage-ghost trail, stamina, element glyph)
 *  - center banner ("3","2","1","FIGHT!","K.O.")
 *  - KO end screen with rematch / character-select
 *  - floating damage numbers
 *  - controls cheat-sheet overlay
 *
 * Aesthetic: stark high-contrast Samurai-Jack-style fighting-game UI.
 * Angular slashed shapes via clip-path, white/gold for light, violet/red for
 * dark, on smoky translucent black panels.
 */

import type { CreateHUD, HUDAPI, HudFighterStats, Team } from '../types';
import { FIGHTER_NAMES, TEAM_COLORS } from '../types';

// ---------------------------------------------------------------------------
// Palette (derived from the contract's TEAM_COLORS)
// ---------------------------------------------------------------------------

const hex = (n: number): string => '#' + n.toString(16).padStart(6, '0');

const C = {
  lBody: hex(TEAM_COLORS.light.body), // ivory
  lAccent: hex(TEAM_COLORS.light.accent), // muted gold
  lEyes: hex(TEAM_COLORS.light.eyes), // cyan
  lGlow: hex(TEAM_COLORS.light.glow), // pale cyan
  lFx: hex(TEAM_COLORS.light.fx), // pale gold
  dBody: hex(TEAM_COLORS.dark.body), // near-black
  dAccent: hex(TEAM_COLORS.dark.accent), // deep violet
  dEyes: hex(TEAM_COLORS.dark.eyes), // red
  dGlow: hex(TEAM_COLORS.dark.glow), // violet
  dFx: hex(TEAM_COLORS.dark.fx), // blueviolet
} as const;

const STYLE_ID = 'sl-hud-style';

// ---------------------------------------------------------------------------
// Stylesheet (injected once)
// ---------------------------------------------------------------------------

const CSS = `
#ui-root {
  --sl-font: Impact, 'Franklin Gothic Bold', 'Arial Narrow', 'Helvetica Neue', sans-serif;
  --sl-body: 'Avenir Next Condensed', 'Arial Narrow', 'Helvetica Neue', Arial, sans-serif;
  --sl-gold: ${C.lFx};
  --sl-cyan: ${C.lEyes};
  --sl-violet: ${C.dGlow};
  --sl-red: ${C.dEyes};
  font-family: var(--sl-body);
  -webkit-font-smoothing: antialiased;
  user-select: none;
  -webkit-user-select: none;
}
#ui-root *, #ui-root *::before, #ui-root *::after {
  box-sizing: border-box; margin: 0; padding: 0;
}

/* ====================== SELECT SCREEN ====================== */
.sl-select {
  position: absolute; inset: 0; z-index: 40;
  pointer-events: auto;
  display: flex; align-items: center; justify-content: center;
  /* translucent so the cinematic arena orbit drifts behind the cards */
  background:
    radial-gradient(ellipse at 50% 120%, rgba(40,30,60,.45), transparent 60%),
    linear-gradient(180deg, rgba(0,0,0,.88) 0%, rgba(7,7,15,.66) 45%, rgba(11,10,20,.62) 70%, rgba(0,0,0,.9) 100%);
  animation: slFadeIn .5s ease both;
}
.sl-select-inner {
  width: 100%; max-width: 1080px; padding: 24px 32px;
  display: flex; flex-direction: column; align-items: center; gap: 34px;
}
.sl-title {
  font-family: var(--sl-font); font-weight: 900;
  font-size: clamp(40px, 7.5vw, 92px); line-height: 1;
  letter-spacing: .32em; text-indent: .32em; text-transform: uppercase;
  color: #f5efdf; text-align: center;
  text-shadow: 0 3px 0 #000, 0 0 28px rgba(255,243,196,.45), 0 0 70px rgba(159,220,255,.25);
  animation: slRiseIn .7s cubic-bezier(.2,1.2,.3,1) both;
}
.sl-title .sl-amp { color: var(--sl-gold); text-shadow: 0 3px 0 #000, 0 0 26px rgba(255,243,196,.85); }
.sl-subtitle {
  font-family: var(--sl-font);
  font-size: clamp(13px, 1.6vw, 19px); letter-spacing: .62em; text-indent: .62em;
  text-transform: uppercase; color: rgba(220,210,185,.78);
  margin-top: 12px; text-align: center;
  animation: slRiseIn .7s .12s cubic-bezier(.2,1.2,.3,1) both;
}
.sl-title-rule {
  width: min(560px, 70vw); height: 2px; margin: 18px auto 0;
  background: linear-gradient(90deg, transparent, ${C.lAccent} 25%, #fff 50%, ${C.lAccent} 75%, transparent);
  opacity: .65;
}
.sl-cards { display: flex; gap: clamp(20px, 4vw, 56px); justify-content: center; flex-wrap: wrap; }
.sl-card {
  pointer-events: auto; cursor: pointer;
  width: min(360px, 41vw); min-width: 270px;
  padding: 26px 24px 22px; text-align: center;
  clip-path: polygon(0 0, 100% 0, 100% calc(100% - 28px), calc(100% - 28px) 100%, 0 100%);
  transition: transform .25s cubic-bezier(.2,1.2,.4,1), filter .25s ease;
  outline: none;
}
.sl-card:hover, .sl-card:focus-visible { transform: translateY(-10px) scale(1.02); }
.sl-card:active { transform: translateY(-5px) scale(.99); }
.sl-card-light {
  background: linear-gradient(168deg, rgba(250,244,229,.97) 0%, rgba(232,219,184,.95) 55%, rgba(206,186,138,.94) 100%);
  border: 1px solid rgba(255,248,220,.9);
  color: #181410;
  animation: slCardL .6s .2s cubic-bezier(.2,1.2,.35,1) both;
}
.sl-card-light:hover, .sl-card-light:focus-visible {
  filter: drop-shadow(0 18px 34px rgba(0,0,0,.6))
          drop-shadow(0 0 26px rgba(255,243,196,.55))
          drop-shadow(0 0 60px rgba(159,220,255,.3));
}
.sl-card-dark {
  background: linear-gradient(168deg, rgba(28,20,42,.97) 0%, rgba(16,11,24,.97) 55%, rgba(7,5,11,.98) 100%);
  border: 1px solid rgba(176,60,255,.55);
  box-shadow: inset 0 0 34px rgba(176,60,255,.14);
  color: #cfc3e6;
  animation: slCardR .6s .28s cubic-bezier(.2,1.2,.35,1) both;
}
.sl-card-dark:hover, .sl-card-dark:focus-visible {
  filter: drop-shadow(0 18px 34px rgba(0,0,0,.75))
          drop-shadow(0 0 26px rgba(176,60,255,.6))
          drop-shadow(0 0 60px rgba(255,48,48,.28));
}
.sl-card-name {
  display: block; font-family: var(--sl-font);
  font-size: 38px; line-height: 1; letter-spacing: .22em; text-indent: .22em;
  text-transform: uppercase; margin-top: 4px;
}
.sl-card-light .sl-card-name { color: #1c1709; text-shadow: 0 1px 0 rgba(255,255,255,.6); }
.sl-card-dark .sl-card-name { color: #efe6ff; text-shadow: 0 2px 0 #000, 0 0 18px rgba(176,60,255,.7); }
.sl-card-role {
  display: block; font-family: var(--sl-font);
  font-size: 13px; letter-spacing: .5em; text-indent: .5em; text-transform: uppercase;
  margin: 8px 0 16px; opacity: .82;
}
.sl-card-light .sl-card-role { color: #5d4c22; }
.sl-card-dark .sl-card-role { color: ${C.dGlow}; }
.sl-card-rule { height: 1px; margin: 0 8px 14px; opacity: .5; }
.sl-card-light .sl-card-rule { background: linear-gradient(90deg, transparent, #6b5a2c, transparent); }
.sl-card-dark .sl-card-rule { background: linear-gradient(90deg, transparent, ${C.dGlow}, transparent); }
.sl-abilities { list-style: none; text-align: left; }
.sl-abilities li {
  position: relative; padding: 5px 2px 5px 20px;
  font-size: 14px; line-height: 1.35; letter-spacing: .06em;
  text-transform: uppercase; font-weight: 600;
}
.sl-abilities li::before {
  content: '\\25C6'; position: absolute; left: 2px; top: 5px; font-size: 9px;
}
.sl-card-light .sl-abilities li { color: #33290f; }
.sl-card-light .sl-abilities li::before { color: #8a6d22; }
.sl-card-dark .sl-abilities li { color: #b7a8d6; }
.sl-card-dark .sl-abilities li::before { color: var(--sl-red); }
.sl-card-light .sl-special { color: #7c5500; font-weight: 800; }
.sl-card-dark .sl-special { color: #e889ff; font-weight: 800; text-shadow: 0 0 10px rgba(176,60,255,.65); }

/* ninja mask motif */
.sl-mask {
  display: block; width: 118px; height: 96px; margin: 0 auto 16px;
  position: relative;
  border-radius: 48% 48% 44% 44% / 58% 58% 40% 40%;
}
.sl-mask-light {
  background: linear-gradient(180deg, #fdf8ea 0%, ${C.lBody} 55%, ${C.lAccent} 100%);
  box-shadow: 0 8px 18px rgba(0,0,0,.5), inset 0 -12px 16px rgba(110,90,48,.35), inset 0 4px 6px rgba(255,255,255,.7);
}
.sl-mask-dark {
  background: linear-gradient(180deg, ${C.dAccent} 0%, ${C.dBody} 60%, #070510 100%);
  box-shadow: 0 8px 18px rgba(0,0,0,.7), inset 0 -12px 16px rgba(176,60,255,.16), 0 0 26px rgba(176,60,255,.3);
}
.sl-visor {
  position: absolute; left: 9%; right: 9%; top: 33%; height: 27%;
  border-radius: 12px;
  display: flex; align-items: center; justify-content: space-evenly;
}
.sl-mask-light .sl-visor { background: #14121c; box-shadow: inset 0 2px 5px #000; }
.sl-mask-dark .sl-visor { background: #000; box-shadow: inset 0 0 10px rgba(176,60,255,.35); }
.sl-eye { width: 19px; height: 8px; border-radius: 70% 70% 55% 55%; }
.sl-eye:first-child { transform: rotate(8deg); }
.sl-eye:last-child { transform: rotate(-8deg); }
.sl-eye-light {
  background: #d9f2ff;
  box-shadow: 0 0 9px 3px ${C.lEyes}, 0 0 24px 7px rgba(159,220,255,.65);
  animation: slEyeFlicker 2.7s ease-in-out infinite;
}
.sl-eye-dark {
  background: #ff7a64;
  box-shadow: 0 0 9px 3px ${C.dEyes}, 0 0 26px 8px rgba(255,48,48,.6);
  animation: slEyeFlicker 2.2s .45s ease-in-out infinite;
}
.sl-select-foot {
  font-family: var(--sl-font);
  font-size: 14px; letter-spacing: .56em; text-indent: .56em;
  text-transform: uppercase; color: rgba(225,215,190,.7);
  animation: slHintPulse 2.4s ease-in-out infinite;
}

/* ====================== FIGHT HUD ====================== */
.sl-hud {
  position: absolute; top: 16px; left: 0; right: 0; z-index: 10;
  display: flex; align-items: flex-start; justify-content: space-between;
  gap: 14px; padding: 0 26px;
}
.sl-side { flex: 1 1 0; max-width: 44%; min-width: 0; }
.sl-namerow { display: flex; align-items: center; gap: 10px; margin-bottom: 6px; }
.sl-p2 .sl-namerow { flex-direction: row-reverse; }
.sl-name {
  font-family: var(--sl-font); font-size: 21px; line-height: 1;
  letter-spacing: .2em; text-transform: uppercase; color: #fff;
  text-shadow: 0 2px 0 #000, 0 0 12px rgba(0,0,0,.9);
  background: linear-gradient(180deg, rgba(20,20,28,.7), rgba(5,5,9,.78));
  padding: 6px 16px 5px;
  clip-path: polygon(0 0, 100% 0, calc(100% - 12px) 100%, 0 100%);
}
.sl-p2 .sl-name { clip-path: polygon(12px 0, 100% 0, 100% 100%, 0 100%); }
.sl-vs {
  flex: 0 0 auto; margin-top: 4px;
  font-family: var(--sl-font); font-style: italic; font-size: 26px; line-height: 1;
  letter-spacing: .06em; color: #f3ecd8;
  text-shadow: 0 2px 0 #000, 0 0 16px rgba(255,243,196,.55);
}
.sl-bars { will-change: transform; }
.sl-p1 .sl-bars { transform: rotate(1.3deg) skewX(-16deg); transform-origin: 0 0; }
.sl-p2 .sl-bars { transform: rotate(-1.3deg) skewX(16deg); transform-origin: 100% 0; }
.sl-hpbar {
  position: relative; height: 22px; overflow: hidden;
  background: linear-gradient(180deg, rgba(14,14,20,.78), rgba(4,4,8,.85));
  border: 1px solid rgba(255,255,255,.3);
  box-shadow: 0 3px 12px rgba(0,0,0,.65), inset 0 0 10px rgba(0,0,0,.8);
}
.sl-hp-ghost, .sl-hp-fill, .sl-st-fill {
  position: absolute; inset: 0; transform-origin: left center;
}
.sl-p2 .sl-hp-ghost, .sl-p2 .sl-hp-fill, .sl-p2 .sl-st-fill { transform-origin: right center; }
.sl-hp-ghost { background: rgba(255,255,255,.92); }
.sl-hp-fill { transition: transform 90ms linear; }
.sl-team-light .sl-hp-fill {
  background: linear-gradient(180deg, #fffef6 0%, #ffeebc 45%, ${C.lFx} 62%, #cf9f33 100%);
  box-shadow: inset 0 -7px 10px rgba(150,105,20,.55), inset 0 2px 3px rgba(255,255,255,.85);
}
.sl-team-dark .sl-hp-fill {
  background: linear-gradient(180deg, #e9c9ff 0%, ${C.dGlow} 48%, #6c1bb0 72%, #b3173a 100%);
  box-shadow: inset 0 -7px 10px rgba(120,10,40,.6), inset 0 2px 3px rgba(255,220,255,.55);
}
.sl-stbar {
  position: relative; height: 8px; margin-top: 4px; overflow: hidden;
  background: linear-gradient(180deg, rgba(12,12,18,.78), rgba(4,4,8,.85));
  border: 1px solid rgba(255,255,255,.2);
  box-shadow: 0 2px 8px rgba(0,0,0,.6);
}
.sl-st-fill { transition: transform 90ms linear; }
.sl-team-light .sl-st-fill {
  background: linear-gradient(180deg, #fffdf0, ${C.lFx} 60%, #d8b256);
}
.sl-team-dark .sl-st-fill {
  background: linear-gradient(180deg, #e3c0ff, ${C.dGlow} 60%, #5d18a0);
}
.sl-stbar.sl-ready .sl-st-fill { animation: slStPulse .85s ease-in-out infinite; }
.sl-team-light .sl-stbar.sl-ready { border-color: rgba(255,243,196,.85); }
.sl-team-dark .sl-stbar.sl-ready { border-color: rgba(216,138,255,.85); }

/* element glyph */
.sl-glyph {
  flex: 0 0 auto; width: 34px; height: 34px;
  display: flex; align-items: center; justify-content: center;
  opacity: .26; filter: saturate(.4);
  transition: opacity .22s ease, filter .22s ease;
}
.sl-glyph.sl-on { opacity: 1; filter: saturate(1); animation: slGlyphPulse 1.15s ease-in-out infinite; }
.sl-diamond {
  display: block; width: 17px; height: 17px; transform: rotate(45deg);
  background: linear-gradient(135deg, #fffef4 0%, ${C.lFx} 55%, #e0b04e 100%);
  box-shadow: 0 0 5px rgba(255,243,196,.5);
  position: relative;
}
.sl-diamond::after {
  content: ''; position: absolute; inset: 4px;
  background: rgba(255,255,255,.9);
}
.sl-glyph-light.sl-on .sl-diamond {
  box-shadow: 0 0 13px 4px rgba(255,243,196,.95), 0 0 30px 10px rgba(159,220,255,.5);
}
.sl-crescent {
  display: block; width: 23px; height: 23px; border-radius: 50%;
  box-shadow: inset 8px -3px 0 0 ${C.dGlow};
  transform: rotate(-24deg);
}
.sl-glyph-dark.sl-on .sl-crescent {
  box-shadow: inset 8px -3px 0 0 #e2a4ff;
  filter: drop-shadow(0 0 8px ${C.dGlow}) drop-shadow(0 0 20px rgba(255,48,48,.55));
}

/* ====================== BANNER ====================== */
.sl-banner {
  position: absolute; inset: 0; z-index: 30;
  display: flex; flex-direction: column; align-items: center; justify-content: center;
  gap: 14px; opacity: 1; transition: opacity .32s ease;
}
.sl-banner.sl-banner-out { opacity: 0; }
.sl-banner-main {
  font-family: var(--sl-font); font-weight: 900;
  font-size: clamp(84px, 17vw, 210px); line-height: .92;
  letter-spacing: .06em; text-indent: .06em; text-transform: uppercase;
  color: #fff;
  -webkit-text-stroke: 4px rgba(0,0,0,.92);
  paint-order: stroke fill;
  text-shadow:
    0 7px 0 rgba(0,0,0,.85),
    0 0 36px rgba(255,243,196,.85),
    0 0 90px rgba(255,243,196,.45);
}
.sl-banner-main.sl-banner-ko {
  color: #ffe9e2;
  text-shadow:
    0 7px 0 rgba(0,0,0,.9),
    0 0 36px rgba(255,48,48,.95),
    0 0 100px rgba(176,60,255,.6);
}
.sl-banner-pop { animation: slBannerPop .42s cubic-bezier(.22,1.45,.36,1) both; }
.sl-banner-sub {
  font-family: var(--sl-font);
  font-size: clamp(16px, 2.6vw, 28px); letter-spacing: .5em; text-indent: .5em;
  text-transform: uppercase; color: var(--sl-gold);
  text-shadow: 0 2px 0 #000, 0 0 18px rgba(255,243,196,.7);
}
.sl-banner-subin { animation: slSubIn .5s .1s ease both; }

/* ====================== KO SCREEN ====================== */
.sl-ko {
  position: absolute; inset: 0; z-index: 50;
  pointer-events: auto;
  display: flex; align-items: center; justify-content: center;
  animation: slFadeIn .45s ease both;
}
.sl-ko-vignette {
  position: absolute; inset: 0;
  background: radial-gradient(ellipse at 50% 46%, rgba(0,0,0,.42) 0%, rgba(0,0,0,.78) 58%, rgba(0,0,0,.95) 100%);
}
.sl-ko-inner {
  position: relative; display: flex; flex-direction: column;
  align-items: center; gap: 10px; padding: 20px;
}
.sl-ko-text {
  font-family: var(--sl-font); font-weight: 900;
  font-size: clamp(110px, 21vw, 260px); line-height: .9;
  letter-spacing: .04em; text-indent: .04em;
  color: #fff0ea;
  -webkit-text-stroke: 5px rgba(0,0,0,.95);
  paint-order: stroke fill;
  text-shadow:
    0 9px 0 rgba(0,0,0,.9),
    0 0 44px rgba(255,48,48,.9),
    0 0 120px rgba(176,60,255,.55);
  animation: slBannerPop .5s cubic-bezier(.22,1.45,.36,1) both;
}
.sl-ko-winner {
  font-family: var(--sl-font);
  font-size: clamp(22px, 3.6vw, 40px); letter-spacing: .42em; text-indent: .42em;
  text-transform: uppercase; color: var(--sl-gold);
  text-shadow: 0 3px 0 #000, 0 0 22px rgba(255,243,196,.75);
  animation: slRiseIn .55s .25s cubic-bezier(.2,1.2,.3,1) both;
}
.sl-ko-btns {
  display: flex; gap: 22px; margin-top: 34px; flex-wrap: wrap; justify-content: center;
  animation: slRiseIn .55s .4s cubic-bezier(.2,1.2,.3,1) both;
}
.sl-btn {
  pointer-events: auto; cursor: pointer;
  font-family: var(--sl-font); font-size: 17px; line-height: 1;
  letter-spacing: .26em; text-indent: .26em; text-transform: uppercase;
  color: #f2ebd6;
  background: linear-gradient(180deg, rgba(46,42,32,.92), rgba(12,11,8,.95));
  border: 1px solid rgba(217,199,154,.6);
  padding: 17px 40px 15px;
  clip-path: polygon(15px 0, 100% 0, calc(100% - 15px) 100%, 0 100%);
  transition: transform .18s ease, filter .18s ease, color .18s ease, border-color .18s ease;
  outline: none;
}
.sl-btn:hover, .sl-btn:focus-visible {
  color: #fff; border-color: var(--sl-gold);
  transform: translateY(-3px);
  filter: drop-shadow(0 0 18px rgba(255,243,196,.55)) drop-shadow(0 6px 14px rgba(0,0,0,.7));
}
.sl-btn:active { transform: translateY(-1px); }

/* ====================== DAMAGE POPS ====================== */
.sl-pops { position: absolute; inset: 0; z-index: 25; overflow: hidden; }
.sl-dmg {
  position: absolute;
  font-family: var(--sl-font); font-weight: 900;
  font-size: 30px; line-height: 1; letter-spacing: .04em;
  color: #fff;
  -webkit-text-stroke: 1.5px rgba(0,0,0,.95);
  paint-order: stroke fill;
  text-shadow: 0 2px 0 #000, 0 0 12px rgba(255,255,255,.55);
  transform: translate(-50%, -50%);
  animation: slDmgFloat .8s ease-out forwards;
  will-change: transform, opacity;
}
.sl-dmg-heavy {
  font-size: 48px;
  color: #ffd76a;
  -webkit-text-stroke: 2px rgba(0,0,0,.95);
  text-shadow: 0 3px 0 #000, 0 0 22px rgba(255,215,106,.95), 0 0 50px rgba(255,160,40,.5);
}

/* ====================== CONTROLS OVERLAY ====================== */
.sl-controls {
  position: absolute; right: 18px; bottom: 16px; z-index: 15;
  padding: 12px 18px 12px 16px;
  background: rgba(6,6,11,.6);
  border: 1px solid rgba(255,255,255,.13);
  clip-path: polygon(0 0, 100% 0, 100% 100%, 16px 100%, 0 calc(100% - 16px));
  backdrop-filter: blur(3px);
  animation: slFadeIn .5s ease both;
}
.sl-controls-title {
  font-family: var(--sl-font); font-size: 11px;
  letter-spacing: .42em; text-indent: .42em; text-transform: uppercase;
  color: rgba(235,228,205,.6); margin-bottom: 7px;
}
.sl-controls .sl-row {
  display: flex; align-items: baseline; gap: 7px;
  margin: 4px 0; white-space: nowrap;
  font-size: 12px; letter-spacing: .1em; text-transform: uppercase;
  color: rgba(228,222,205,.85); font-weight: 600;
}
.sl-key {
  font-family: var(--sl-body); font-size: 11px; font-weight: 800;
  letter-spacing: .08em; color: #0d0c08;
  background: linear-gradient(180deg, #f4eed9, #c9bb92);
  border-radius: 3px; padding: 2px 7px 1px;
  box-shadow: 0 2px 0 rgba(0,0,0,.7);
  min-width: 30px; text-align: center;
}
.sl-dash { opacity: .5; }
.sl-act b { color: var(--sl-gold); }

/* ====================== KEYFRAMES ====================== */
@keyframes slFadeIn { from { opacity: 0; } to { opacity: 1; } }
@keyframes slRiseIn {
  from { opacity: 0; transform: translateY(26px); }
  to { opacity: 1; transform: translateY(0); }
}
@keyframes slCardL {
  from { opacity: 0; transform: translateX(-70px) translateY(8px); }
  to { opacity: 1; transform: translateX(0) translateY(0); }
}
@keyframes slCardR {
  from { opacity: 0; transform: translateX(70px) translateY(8px); }
  to { opacity: 1; transform: translateX(0) translateY(0); }
}
@keyframes slEyeFlicker {
  0%, 100% { opacity: 1; }
  6% { opacity: .5; }
  9% { opacity: 1; }
  48% { opacity: .85; }
  52% { opacity: 1; }
}
@keyframes slHintPulse {
  0%, 100% { opacity: .45; }
  50% { opacity: 1; }
}
@keyframes slBannerPop {
  0% { transform: scale(2.6); opacity: 0; }
  55% { transform: scale(.92); opacity: 1; }
  75% { transform: scale(1.06); }
  100% { transform: scale(1); opacity: 1; }
}
@keyframes slSubIn {
  from { opacity: 0; transform: translateY(14px); }
  to { opacity: 1; transform: translateY(0); }
}
@keyframes slStPulse {
  0%, 100% { filter: brightness(1); }
  50% { filter: brightness(2.1); }
}
@keyframes slGlyphPulse {
  0%, 100% { transform: scale(1); }
  50% { transform: scale(1.18); }
}
@keyframes slDmgFloat {
  0% { transform: translate(calc(-50% + var(--jx, 0px)), -50%) rotate(var(--rot, 0deg)) scale(.55); opacity: 0; }
  14% { transform: translate(calc(-50% + var(--jx, 0px)), -58%) rotate(var(--rot, 0deg)) scale(1.18); opacity: 1; }
  30% { transform: translate(calc(-50% + var(--jx, 0px)), -64%) rotate(var(--rot, 0deg)) scale(1); opacity: 1; }
  100% { transform: translate(calc(-50% + var(--jx, 0px)), calc(-50% - 72px)) rotate(var(--rot, 0deg)) scale(.92); opacity: 0; }
}
`;

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className: string,
  parent?: HTMLElement,
): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (className) e.className = className;
  if (parent) parent.appendChild(e);
  return e;
}

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

const clamp01 = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v);
/** round to 0.1 — display granularity for bar percentages */
const round1 = (v: number): number => Math.round(v * 10) / 10;

/** Per-side cached state so update() only touches the DOM on real changes. */
interface SideState {
  side: HTMLElement;
  nameEl: HTMLElement;
  glyph: HTMLElement;
  hpBar: HTMLElement;
  hpGhost: HTMLElement;
  hpFill: HTMLElement;
  stBar: HTMLElement;
  stFill: HTMLElement;
  team: Team;
  hpPct: number; // last applied fill %, rounded to 0.1
  ghostPct: number; // simulated ghost %, raw
  appliedGhost: number; // last applied ghost %, rounded to 0.1
  stPct: number; // last applied stamina %, rounded to 0.1
  dataHp: number; // last applied data-hp attribute
  dataSt: number; // last applied data-stamina attribute
  hold: number; // seconds before the ghost starts catching up
  inElement: boolean;
  ready: boolean;
}

const GHOST_HOLD = 0.32; // s the white trail lingers before draining
const GHOST_MIN_SPEED = 16; // %/s minimum catch-up speed

// ---------------------------------------------------------------------------
// Factory
// ---------------------------------------------------------------------------

export const createHUD: CreateHUD = (): HUDAPI => {
  let rootEl = document.getElementById('ui-root') as HTMLElement | null;
  if (!rootEl) {
    rootEl = document.createElement('div');
    rootEl.id = 'ui-root';
    rootEl.style.cssText =
      'position:fixed;inset:0;pointer-events:none;z-index:10;';
    document.body.appendChild(rootEl);
  }
  const root: HTMLElement = rootEl;

  if (!document.getElementById(STYLE_ID)) {
    const style = document.createElement('style');
    style.id = STYLE_ID;
    style.textContent = CSS;
    document.head.appendChild(style);
  }

  // ------------------------------------------------------------- fight HUD
  const hud = el('div', 'sl-hud', root);
  hud.setAttribute('data-testid', 'hud-root');
  hud.style.display = 'none';

  function buildSide(which: 'p1' | 'p2'): SideState {
    const side = el('div', `sl-side sl-${which} sl-team-light`, hud);
    const namerow = el('div', 'sl-namerow', side);
    const nameEl = el('div', 'sl-name', namerow);
    const glyph = el('div', 'sl-glyph sl-glyph-light', namerow);
    const bars = el('div', 'sl-bars', side);
    const hpBar = el('div', 'sl-hpbar', bars);
    hpBar.setAttribute('data-testid', `hp-${which}`);
    const hpGhost = el('div', 'sl-hp-ghost', hpBar);
    const hpFill = el('div', 'sl-hp-fill', hpBar);
    const stBar = el('div', 'sl-stbar', bars);
    stBar.setAttribute('data-testid', `stamina-${which}`);
    const stFill = el('div', 'sl-st-fill', stBar);
    return {
      side, nameEl, glyph, hpBar, hpGhost, hpFill, stBar, stFill,
      team: 'light',
      hpPct: NaN, ghostPct: NaN, appliedGhost: NaN, stPct: NaN,
      dataHp: NaN, dataSt: NaN,
      hold: 0, inElement: false, ready: false,
    };
  }

  const s1 = buildSide('p1');
  const vs = el('div', 'sl-vs', hud);
  vs.textContent = 'VS';
  const s2 = buildSide('p2');

  let lastT = performance.now();

  function applyFighter(s: SideState, f: { name: string; team: Team }): void {
    s.team = f.team;
    s.nameEl.textContent = f.name;
    s.side.classList.remove('sl-team-light', 'sl-team-dark');
    s.side.classList.add(`sl-team-${f.team}`);
    s.glyph.className = `sl-glyph sl-glyph-${f.team}`;
    s.glyph.innerHTML =
      f.team === 'light'
        ? '<span class="sl-diamond"></span>'
        : '<span class="sl-crescent"></span>';
    s.stBar.classList.remove('sl-ready');
    // force a full refresh on the next update()
    s.hpPct = NaN;
    s.ghostPct = NaN;
    s.appliedGhost = NaN;
    s.stPct = NaN;
    s.dataHp = NaN;
    s.dataSt = NaN;
    s.hold = 0;
    s.inElement = false;
    s.ready = false;
  }

  function updateSide(s: SideState, f: HudFighterStats, dt: number): void {
    // --- HP fill (rounded to 0.1% so we skip redundant DOM writes)
    const pct = round1(clamp01(f.hp / f.maxHp) * 100);
    if (pct !== s.hpPct) {
      if (!Number.isNaN(s.hpPct) && pct < s.hpPct) s.hold = GHOST_HOLD;
      s.hpPct = pct;
      s.hpFill.style.transform = `scaleX(${(pct / 100).toFixed(4)})`;
    }
    const dHp = Math.round(f.hp);
    if (dHp !== s.dataHp) {
      s.dataHp = dHp;
      s.hpBar.setAttribute('data-hp', String(dHp));
    }

    // --- damage ghost: white trail that lingers then drains down to the HP
    if (Number.isNaN(s.ghostPct) || s.ghostPct < pct) {
      s.ghostPct = pct; // heals / resets snap instantly
    } else if (s.ghostPct > pct) {
      if (s.hold > 0) {
        s.hold -= dt;
      } else {
        const speed = Math.max((s.ghostPct - pct) * 3.0, GHOST_MIN_SPEED);
        s.ghostPct = Math.max(pct, s.ghostPct - speed * dt);
      }
    }
    const g = round1(s.ghostPct);
    if (g !== s.appliedGhost) {
      s.appliedGhost = g;
      s.hpGhost.style.transform = `scaleX(${(g / 100).toFixed(4)})`;
    }

    // --- stamina
    const sp = round1(clamp01(f.stamina / f.maxStamina) * 100);
    if (sp !== s.stPct) {
      s.stPct = sp;
      s.stFill.style.transform = `scaleX(${(sp / 100).toFixed(4)})`;
    }
    const dSt = Math.round(f.stamina);
    if (dSt !== s.dataSt) {
      s.dataSt = dSt;
      s.stBar.setAttribute('data-stamina', String(dSt));
    }

    // --- element glyph / special-ready pulse (class toggles only on change)
    if (f.inElement !== s.inElement) {
      s.inElement = f.inElement;
      s.glyph.classList.toggle('sl-on', f.inElement);
    }
    if (f.specialReady !== s.ready) {
      s.ready = f.specialReady;
      s.stBar.classList.toggle('sl-ready', f.specialReady);
    }
  }

  // ------------------------------------------------------------- banner
  const bannerEl = el('div', 'sl-banner', root);
  bannerEl.setAttribute('data-testid', 'banner');
  bannerEl.style.display = 'none';
  const bannerMain = el('div', 'sl-banner-main', bannerEl);
  const bannerSub = el('div', 'sl-banner-sub', bannerEl);
  let bannerT1 = 0;
  let bannerT2 = 0;

  function clearBannerTimers(): void {
    window.clearTimeout(bannerT1);
    window.clearTimeout(bannerT2);
  }

  // ------------------------------------------------------------- pops
  const popLayer = el('div', 'sl-pops', root);

  // ------------------------------------------------------------- overlays
  let selectEl: HTMLElement | null = null;
  let koEl: HTMLElement | null = null;
  let controlsEl: HTMLElement | null = null;

  function buildCard(team: Team): string {
    const isLight = team === 'light';
    const name = escapeHtml(FIGHTER_NAMES[team]);
    const role = isLight ? 'THE LIGHT NINJA' : 'THE DARK NINJA';
    const abilities = isLight
      ? [
          'Invisible in light',
          '+Speed &amp; stamina regen in light',
          'Double jump',
          'Special: <span class="sl-special">SOLAR REND</span> &mdash; a dashing light strike that ignites the ground',
        ]
      : [
          'Invisible in darkness',
          '+Damage &amp; stamina regen in dark',
          'Air dash',
          'Special: <span class="sl-special">VOID STEP</span> &mdash; vanish and rend from behind, trailing darkness',
        ];
    return `
      <div class="sl-card sl-card-${team}" data-testid="select-${team}" role="button" tabindex="0" aria-label="Choose ${name}">
        <span class="sl-mask sl-mask-${team}">
          <span class="sl-visor">
            <span class="sl-eye sl-eye-${team}"></span>
            <span class="sl-eye sl-eye-${team}"></span>
          </span>
        </span>
        <span class="sl-card-name">${name}</span>
        <span class="sl-card-role">${role}</span>
        <div class="sl-card-rule"></div>
        <ul class="sl-abilities">
          ${abilities.map((a) => `<li>${a}</li>`).join('')}
        </ul>
      </div>`;
  }

  // ------------------------------------------------------------- API
  const api: HUDAPI = {
    showSelect(onPick: (team: Team) => void): void {
      if (selectEl) selectEl.remove();
      const overlay = el('div', 'sl-select', root);
      overlay.innerHTML = `
        <div class="sl-select-inner">
          <header class="sl-select-head">
            <h1 class="sl-title">SHADOW <span class="sl-amp">&amp;</span> LIGHT</h1>
            <div class="sl-subtitle">A NINJA DUEL</div>
            <div class="sl-title-rule"></div>
          </header>
          <div class="sl-cards">
            ${buildCard('light')}
            ${buildCard('dark')}
          </div>
          <footer class="sl-select-foot">choose your side</footer>
        </div>`;
      selectEl = overlay;

      let picked = false;
      const bind = (team: Team): void => {
        const card = overlay.querySelector<HTMLElement>(
          `[data-testid="select-${team}"]`,
        );
        if (!card) return;
        const pick = (): void => {
          if (picked) return;
          picked = true;
          onPick(team);
        };
        card.addEventListener('click', pick);
        card.addEventListener('keydown', (ev: KeyboardEvent) => {
          if (ev.key === 'Enter' || ev.key === ' ') {
            ev.preventDefault();
            pick();
          }
        });
      };
      bind('light');
      bind('dark');
    },

    hideSelect(): void {
      if (selectEl) {
        selectEl.remove();
        selectEl = null;
      }
    },

    setFighters(
      p1: { name: string; team: Team },
      p2: { name: string; team: Team },
    ): void {
      applyFighter(s1, p1);
      applyFighter(s2, p2);
      hud.style.display = '';
      lastT = performance.now();
    },

    update(p1: HudFighterStats, p2: HudFighterStats): void {
      const now = performance.now();
      let dt = (now - lastT) / 1000;
      lastT = now;
      if (!(dt > 0)) dt = 0;
      else if (dt > 0.1) dt = 0.1;
      updateSide(s1, p1, dt);
      updateSide(s2, p2, dt);
    },

    banner(text: string, opts?: { sub?: string; sticky?: boolean }): void {
      clearBannerTimers();
      const isKO = /^k\.?\s?o/i.test(text);
      bannerMain.className = `sl-banner-main${isKO ? ' sl-banner-ko' : ''}`;
      bannerMain.textContent = text;
      const sub = opts?.sub ?? '';
      bannerSub.textContent = sub;
      bannerSub.style.display = sub ? '' : 'none';
      bannerSub.classList.remove('sl-banner-subin');
      bannerEl.classList.remove('sl-banner-out');
      bannerEl.style.display = '';
      // restart the pop animation even when re-using the same element
      void bannerMain.offsetWidth;
      bannerMain.classList.add('sl-banner-pop');
      if (sub) bannerSub.classList.add('sl-banner-subin');
      if (!opts?.sticky) {
        bannerT1 = window.setTimeout(() => {
          bannerEl.classList.add('sl-banner-out');
          bannerT2 = window.setTimeout(() => {
            bannerEl.style.display = 'none';
            bannerEl.classList.remove('sl-banner-out');
          }, 360);
        }, 1000);
      }
    },

    clearBanner(): void {
      clearBannerTimers();
      bannerEl.style.display = 'none';
      bannerEl.classList.remove('sl-banner-out');
      bannerMain.classList.remove('sl-banner-pop');
    },

    showKO(winnerName: string, onRematch: () => void, onMenu: () => void): void {
      if (koEl) koEl.remove();
      const overlay = el('div', 'sl-ko', root);
      overlay.setAttribute('data-testid', 'ko-screen');
      overlay.innerHTML = `
        <div class="sl-ko-vignette"></div>
        <div class="sl-ko-inner">
          <div class="sl-ko-text">K.O.</div>
          <div class="sl-ko-winner">${escapeHtml(winnerName)} WINS</div>
          <div class="sl-ko-btns">
            <button class="sl-btn" data-testid="rematch" type="button">REMATCH</button>
            <button class="sl-btn" data-testid="to-menu" type="button">CHARACTER SELECT</button>
          </div>
        </div>`;
      koEl = overlay;
      overlay
        .querySelector<HTMLButtonElement>('[data-testid="rematch"]')
        ?.addEventListener('click', () => onRematch());
      overlay
        .querySelector<HTMLButtonElement>('[data-testid="to-menu"]')
        ?.addEventListener('click', () => onMenu());
    },

    hideKO(): void {
      if (koEl) {
        koEl.remove();
        koEl = null;
      }
    },

    damagePop(screenX: number, screenY: number, amount: number, heavy: boolean): void {
      const pop = document.createElement('div');
      pop.className = `sl-dmg${heavy ? ' sl-dmg-heavy' : ''}`;
      pop.textContent = String(Math.max(0, Math.round(amount)));
      pop.style.left = `${(screenX * window.innerWidth).toFixed(1)}px`;
      pop.style.top = `${(screenY * window.innerHeight).toFixed(1)}px`;
      const jx = (Math.random() * 2 - 1) * 16;
      const rot = (Math.random() * 2 - 1) * (heavy ? 9 : 5);
      pop.style.setProperty('--jx', `${jx.toFixed(1)}px`);
      pop.style.setProperty('--rot', `${rot.toFixed(1)}deg`);
      popLayer.appendChild(pop);
      window.setTimeout(() => pop.remove(), 850);
    },

    showControls(team: Team): void {
      if (controlsEl) controlsEl.remove();
      const airMove = team === 'light' ? 'Double Jump' : 'Air Dash';
      const special = team === 'light' ? 'SOLAR REND' : 'VOID STEP';
      const rows: ReadonlyArray<readonly [string, string]> = [
        ['WASD', 'move'],
        ['SPACE', `jump / (in air) ${airMove}`],
        ['J / LMB', 'light attack'],
        ['K / RMB', 'heavy attack'],
        ['L / E', `special: <b>${special}</b>`],
      ];
      const panel = el('div', 'sl-controls', root);
      panel.innerHTML =
        '<div class="sl-controls-title">CONTROLS</div>' +
        rows
          .map(
            ([key, act]) =>
              `<div class="sl-row"><kbd class="sl-key">${key}</kbd>` +
              `<span class="sl-dash">&mdash;</span>` +
              `<span class="sl-act">${act}</span></div>`,
          )
          .join('');
      controlsEl = panel;
    },

    hideAll(): void {
      api.hideSelect();
      api.hideKO();
      api.clearBanner();
      if (controlsEl) {
        controlsEl.remove();
        controlsEl = null;
      }
      hud.style.display = 'none';
      popLayer.replaceChildren();
    },
  };

  return api;
};
