// ==UserScript==
// @name         Narrow One - Sanctum Glass UI Overhaul (Light)
// @version      4.3.0
// @description  Zero-lag luminous frosted glass with celestial gold & iridescent sheen, frameless sculpted relic HP gauge with diamond crest and MutationObserver damage trail, open astrolabe lobby, and unified HUD.
// @author       shellne
// @match        *://narrow.one/*
// @grant        none
// @run-at       document-start
// @downloadURL  https://raw.githubusercontent.com/4wmb9h9g77-jpg/narrow-one-mods/main/mods/cyber-ui-overhaul-standalone-v1-0-5.user.js
// @updateURL    https://raw.githubusercontent.com/4wmb9h9g77-jpg/narrow-one-mods/main/mods/cyber-ui-overhaul-standalone-v1-0-5.user.js
// ==/UserScript==

(function () {
  'use strict';
  if (window.top !== window) return;

  const STYLE_ID = 'sanctum-glass-ui-v4';

  const CSS = `
/* ===== Sanctum Glass v4.2 (Zero-Lag Edition): Luminous Glass x Celestial Craft ===== */
:root, html.theme-dark, html {
  --sg-gold: #f5dda0;
  --sg-gold-bright: #fff6dc;
  --sg-gold-deep: #c59646;
  --sg-pearl: #faf8f2;
  --sg-frost-rim: rgba(255, 255, 255, 0.44);
  --sg-gold-rim: rgba(245, 221, 160, 0.42);
  --sg-gold-rim-hi: rgba(255, 240, 198, 0.84);
  --sg-prism-a: rgba(176, 230, 255, 0.34);
  --sg-prism-b: rgba(226, 196, 255, 0.28);
  --sg-glass-hud: rgba(16, 21, 36, 0.54);
  --sg-glass-dialog: rgba(14, 18, 32, 0.74);
  --sg-glass-sheen: linear-gradient(135deg, rgba(255, 255, 255, 0.20) 0%, rgba(196, 232, 255, 0.08) 38%, rgba(232, 202, 255, 0.07) 68%, rgba(245, 221, 160, 0.14) 100%);
  --sg-font-display: 'Didot', 'Palatino Linotype', 'Book Antiqua', Palatino, Georgia, serif;
  --sg-font-ui: 'Avenir Next', 'Optima', 'Segoe UI', system-ui, -apple-system, sans-serif;

  /* Native Narrow One theme hooks */
  --default-text-color: #faf7f0 !important;
  --default-ui-bg-color: rgba(16, 21, 36, 0.62) !important;
  --container-ui-bg-color: rgba(14, 18, 32, 0.68) !important;
  --secondary-ui-bg-color: rgba(24, 30, 48, 0.60) !important;
  --items-table-bg-color: rgba(14, 18, 32, 0.64) !important;
  --items-table-odd-row-color: rgba(255, 248, 228, 0.055) !important;
  --shop-item-background-color: rgba(20, 26, 44, 0.56) !important;
  --shop-item-background-color-hover: rgba(245, 221, 160, 0.22) !important;
  --shop-item-background-color-active: rgba(245, 221, 160, 0.32) !important;
  --item-highlight-color: rgba(245, 221, 160, 0.46) !important;
  --blue-highlight-color: var(--sg-gold) !important;
  --default-wrinkled-paper-border-color: var(--sg-gold-rim) !important;
  --button-on-clear-bg-wrinkled-paper-border-color: var(--sg-gold-rim) !important;
  --disabled-text-color: rgba(210, 210, 222, 0.46) !important;
  --icon-filter: brightness(0) invert(1) sepia(0.24) saturate(1.9) hue-rotate(8deg) brightness(1.06) !important;
  --default-drop-shadow: none !important;
}

/* ===== Typography ===== */
.blueNight, .whiteBigText, .dialogTitle, h2.dialogTitle, h3.dialogTitle, .main-menu-button-text,
.paged-view-page-header-title, .map-item-title, .settings-group-header, .timer-digit {
  font-family: var(--sg-font-display) !important;
  font-weight: 600 !important;
  letter-spacing: 0.13em !important;
  text-transform: uppercase;
}
body, .dialogText, .settings-item-text, .chat-message-content, .player-list-username,
.itemsTable, button, input, select {
  font-family: var(--sg-font-ui);
}
.whiteBigText, .blueNight.whiteBigText {
  color: var(--sg-pearl) !important;
  -webkit-text-stroke: 0 !important;
  text-shadow: 0 0 12px rgba(245, 221, 160, 0.46), 0 2px 6px rgba(6, 8, 18, 0.78) !important;
}
.whiteBigText a { -webkit-text-stroke: 0 !important; color: var(--sg-gold-bright) !important; }

/* ===== Lightweight Luminous Glass Panels (Zero In-Match Backdrop Blur) ===== */
.wrinkledPaper:not(.main-menu-promo-banner):not(.contains-art):not(.map-item-thumb-layer):not(.shopItem):not(.downloadable-skin-preview):not(.health-ui-container):not(.health-ui-bar):not(.king-of-the-hill-ui-container) {
  background: var(--sg-glass-sheen), var(--sg-glass-hud) !important;
  -webkit-mask-image: none !important;
  mask-image: none !important;
  border: 1px solid rgba(255, 255, 255, 0.24) !important;
  border-top-color: var(--sg-frost-rim) !important;
  border-radius: 14px !important;
  backdrop-filter: none !important;
  -webkit-backdrop-filter: none !important;
  box-shadow:
    0 10px 26px rgba(5, 8, 20, 0.34),
    inset 0 1px 0 rgba(255, 255, 255, 0.42),
    inset 0 -1px 0 rgba(180, 222, 255, 0.16) !important;
}

.dialog, .dialogWrapper, .dialog.wrinkledPaper, .gameoverStatsContainer, .playersListTeam, .playersListContainer {
  clip-path: none !important;
  overflow: visible;
}
.gameoverStatsContainer, .playersListContainer { overflow: auto !important; }

/* Light blur ONLY on modal dialogs (never during active combat HUD) */
.dialog, .dialogWrapper > .dialog {
  background:
    radial-gradient(110% 55% at 50% 0%, rgba(255, 246, 220, 0.22) 0%, rgba(190, 226, 255, 0.07) 46%, transparent 74%),
    linear-gradient(155deg, rgba(255, 255, 255, 0.13) 0%, rgba(210, 226, 255, 0.05) 50%, rgba(245, 221, 160, 0.09) 100%),
    var(--sg-glass-dialog) !important;
  border: 1px solid rgba(255, 248, 232, 0.34) !important;
  border-top-color: var(--sg-gold-rim-hi) !important;
  border-radius: 20px !important;
  backdrop-filter: blur(10px) saturate(140%) !important;
  -webkit-backdrop-filter: blur(10px) saturate(140%) !important;
  box-shadow:
    0 22px 54px rgba(4, 6, 18, 0.56),
    0 0 32px rgba(245, 221, 160, 0.14),
    inset 0 1px 1px rgba(255, 255, 255, 0.52) !important;
  filter: none !important;
  animation: sgDialogReveal 0.28s cubic-bezier(0.2, 0.9, 0.2, 1) !important;
}

.dialog::before {
  content: '';
  position: absolute;
  left: 16%;
  right: 16%;
  top: -1px;
  height: 2px;
  pointer-events: none;
  background: linear-gradient(90deg, transparent, var(--sg-prism-a), var(--sg-gold-bright), var(--sg-prism-b), transparent);
  border-radius: 999px;
}
.dialog::after {
  content: '\\2726';
  position: absolute;
  left: 50%;
  top: -10px;
  transform: translateX(-50%);
  font-size: 13px;
  line-height: 1;
  color: var(--sg-gold-bright);
  text-shadow: 0 0 10px rgba(245, 221, 160, 0.9);
  pointer-events: none;
}

@keyframes sgDialogReveal {
  0% { opacity: 0; }
  100% { opacity: 1; }
}
.dialogWrapper > .dialog { animation-name: sgDialogReveal !important; }
.dialogCurtain {
  background: radial-gradient(ellipse at 50% 35%, rgba(220, 232, 255, 0.06), rgba(8, 10, 22, 0.58)) !important;
  backdrop-filter: none !important;
}

/* ===== Buttons & Crystal Tiles ===== */
.dialog-button, .main-menu-button, .icon-button, .shopItem, .map-item,
.weaponSelectionItem, .shop-skin-selection-item, .shop-color-button {
  transition: transform 0.18s ease, box-shadow 0.2s ease, border-color 0.2s ease !important;
}
.dialog-button, .main-menu-button, .icon-button { position: relative; border-radius: 13px !important; }
.dialog-button:hover, .main-menu-button:hover, .icon-button:hover, .shopItem:hover, .map-item:hover {
  border-color: var(--sg-gold-rim-hi) !important;
  box-shadow:
    0 10px 24px rgba(5, 8, 20, 0.36),
    0 0 18px rgba(245, 221, 160, 0.30),
    inset 0 1px 0 rgba(255, 255, 255, 0.70),
    inset 0 0 22px rgba(255, 244, 210, 0.18) !important;
}
.dialog-button { color: var(--sg-pearl) !important; letter-spacing: 0.06em !important; font-size: 0.9em !important; white-space: nowrap; }
.main-menu-promo-banner, .contains-art, .map-item-thumb-layer {
  -webkit-mask-image: none !important;
  mask-image: none !important;
  border-radius: 14px !important;
  outline: 1px solid rgba(255, 250, 236, 0.34);
}
.shopItem {
  -webkit-mask-image: none !important;
  mask-image: none !important;
  background: var(--sg-glass-sheen), rgba(20, 26, 44, 0.56) !important;
  border: 1px solid rgba(255, 255, 255, 0.24) !important;
  border-top-color: rgba(255, 255, 255, 0.44) !important;
  border-radius: 13px !important;
}
.buttonImage, .dialog-button-icon, .profile-stat-icon, .stat-class-icon {
  filter: var(--icon-filter) !important;
}

/* ===== Lobby: Open Celestial Sky (Zero Boxy Borders, GPU-Only) ===== */
html.sg-lobby #mainMenu { isolation: isolate; }
html.sg-lobby #mainMenu::before {
  content: '';
  position: absolute;
  inset: 0;
  pointer-events: none;
  z-index: -1;
  background:
    radial-gradient(ellipse 64% 44% at 50% 10%, rgba(255, 244, 210, 0.20) 0%, rgba(194, 226, 255, 0.08) 42%, transparent 72%),
    radial-gradient(ellipse 118% 90% at 50% 52%, transparent 56%, rgba(10, 12, 26, 0.44) 100%);
}

.sg-astrolabe {
  position: absolute;
  left: 50%;
  top: 44%;
  width: min(62vmin, 560px);
  height: min(62vmin, 560px);
  transform: translate(-50%, -50%);
  pointer-events: none;
  z-index: -1;
  opacity: 0.40;
}
.sg-ring {
  position: absolute;
  inset: 0;
  border-radius: 50%;
  border: 1px solid rgba(255, 245, 218, 0.26);
  will-change: transform;
  animation: sgOrbitCW 68s linear infinite;
}
.sg-ring::before {
  content: '\\2726';
  position: absolute;
  top: -7px;
  left: 50%;
  transform: translateX(-50%);
  font-size: 11px;
  color: var(--sg-gold-bright);
  text-shadow: 0 0 10px var(--sg-gold);
}
.sg-ring.inner {
  inset: 15%;
  border-style: dashed;
  border-color: rgba(210, 234, 255, 0.24);
  animation: sgOrbitCCW 48s linear infinite;
}
.sg-ring.core {
  inset: 33%;
  border-color: rgba(245, 221, 160, 0.20);
  background: radial-gradient(circle, rgba(255, 246, 220, 0.10) 0%, transparent 68%);
  animation: none;
}
@keyframes sgOrbitCW { from { transform: rotate(0deg); } to { transform: rotate(360deg); } }
@keyframes sgOrbitCCW { from { transform: rotate(360deg); } to { transform: rotate(0deg); } }

.sg-motes { position: absolute; inset: 0; overflow: hidden; pointer-events: none; z-index: -1; }
.sg-mote {
  position: absolute;
  bottom: -12px;
  border-radius: 50%;
  background: radial-gradient(circle, rgba(255, 252, 240, 0.94) 0%, rgba(245, 221, 160, 0.48) 50%, transparent 74%);
  will-change: transform, opacity;
  animation: sgMoteRise var(--dur, 12s) linear var(--delay, 0s) infinite;
}
@keyframes sgMoteRise {
  0% { transform: translate3d(0, 0, 0); opacity: 0; }
  20% { opacity: var(--op, 0.72); }
  80% { opacity: var(--op, 0.54); }
  100% { transform: translate3d(var(--drift, 20px), -104vh, 0); opacity: 0; }
}

html:not(.sg-lobby) .sg-status,
html:not(.sg-lobby) .sg-astrolabe,
html:not(.sg-lobby) .sg-motes { display: none !important; }

.menu-buttons-container, .main-menu-button-container { animation: none !important; transform: none !important; }
@keyframes sgMenuRise {
  0% { opacity: 0; transform: translateY(14px); }
  100% { opacity: 1; transform: translateY(0); }
}
#mainMenu .main-menu-button, .menu-button {
  opacity: 0;
  animation: sgMenuRise 0.44s cubic-bezier(0.16, 1, 0.3, 1) forwards !important;
}
.menu-buttons-container > :nth-child(1) .main-menu-button { animation-delay: 0.00s !important; }
.menu-buttons-container > :nth-child(2) .main-menu-button { animation-delay: 0.04s !important; }
.menu-buttons-container > :nth-child(3) .main-menu-button { animation-delay: 0.08s !important; }
.menu-buttons-container > :nth-child(4) .main-menu-button { animation-delay: 0.12s !important; }
.menu-buttons-container > :nth-child(5) .main-menu-button { animation-delay: 0.16s !important; }
.menu-buttons-container > :nth-child(6) .main-menu-button { animation-delay: 0.20s !important; }
.menu-buttons-container > :nth-child(7) .main-menu-button { animation-delay: 0.24s !important; }
.menu-buttons-container > :nth-child(8) .main-menu-button { animation-delay: 0.28s !important; }

.main-menu-button-text { transition: color 0.18s, text-shadow 0.18s, transform 0.18s; }
.main-menu-button-container:hover .main-menu-button-text {
  color: var(--sg-gold-bright) !important;
  transform: translateX(4px);
  text-shadow: 0 0 14px rgba(245, 221, 160, 0.8), 0 2px 4px rgba(0, 0, 0, 0.72) !important;
}

html.sg-lobby #mainMenuLogo {
  filter: drop-shadow(0 0 18px rgba(255, 240, 198, 0.50));
  animation: sgLogoFloat 5.6s ease-in-out infinite;
}
@keyframes sgLogoFloat { 0%, 100% { translate: 0 0; } 50% { translate: 0 -6px; } }

html.sg-lobby #mainInfoText {
  color: var(--sg-pearl) !important;
  letter-spacing: 0.24em !important;
  -webkit-text-stroke: 0 !important;
  text-shadow: 0 0 14px rgba(245, 221, 160, 0.85), 0 0 30px rgba(196, 228, 255, 0.36) !important;
  animation: sgJoinBreathe 2.8s ease-in-out infinite !important;
}
html.sg-lobby #mainInfoText::before { content: '\\2726  '; color: var(--sg-gold); }
html.sg-lobby #mainInfoText::after  { content: '  \\2726'; color: var(--sg-gold); }
@keyframes sgJoinBreathe { 0%, 100% { opacity: 1; } 50% { opacity: 0.70; } }

.sg-status {
  position: absolute;
  z-index: 2;
  pointer-events: none;
  font: 600 10.5px var(--sg-font-display);
  letter-spacing: 0.28em;
  color: rgba(252, 248, 238, 0.88);
  text-shadow: 0 0 12px rgba(245, 221, 160, 0.6), 0 1px 4px rgba(0, 0, 0, 0.75);
  white-space: nowrap;
}
.sg-status.top { top: 18px; left: 50%; transform: translateX(-50%); }
.sg-status.top b { color: var(--sg-gold-bright); font-weight: 600; }
.sg-status .star { color: var(--sg-gold); margin: 0 8px; }

html.sg-lobby .main-menu-corner-profile {
  padding: 5px 14px 5px 6px !important;
  border-radius: 999px !important;
  background: var(--sg-glass-sheen), rgba(20, 25, 42, 0.52) !important;
  border: 1px solid rgba(255, 255, 255, 0.30) !important;
}
.main-menu-corner-profile .avatar {
  border: 1px solid var(--sg-gold-bright);
  border-radius: 50% !important;
  box-shadow: 0 0 10px rgba(245, 221, 160, 0.45);
}
#mainMenu > .bottom-texts { opacity: 0.62; }

/* ===== HERO FEATURE: Frameless Sculpted Relic HP Gauge (Zero-Lag) ===== */
.health-ui-container,
.health-ui-container.wrinkledPaper {
  position: relative !important;
  background: none !important;
  background-color: transparent !important;
  border: 0 !important;
  box-shadow: none !important;
  backdrop-filter: none !important;
  -webkit-backdrop-filter: none !important;
  clip-path: none !important;
  -webkit-mask-image: none !important;
  mask-image: none !important;
  filter: none !important;
  padding: 0 !important;
  margin-left: calc(env(safe-area-inset-left) + 64px) !important;
  margin-top: 14px !important;
  overflow: visible !important;
}

.health-ui-bar-container {
  position: relative !important;
  margin: 4px 0 0 0 !important;
  height: 15px !important;
  overflow: visible !important;
  filter: none !important;
}
.health-ui-bar.wrinkledPaper,
.health-ui-bar {
  height: 15px !important;
  border: 0 !important;
  box-shadow: none !important;
  backdrop-filter: none !important;
  -webkit-backdrop-filter: none !important;
  -webkit-mask-image: none !important;
  mask-image: none !important;
  border-radius: 0 !important;
}

/* Luminous glass track without GPU backdrop-filter */
.health-ui-bar.bg {
  background:
    linear-gradient(180deg, rgba(255, 255, 255, 0.24) 0%, rgba(196, 224, 255, 0.12) 48%, rgba(14, 20, 36, 0.56) 100%) !important;
  clip-path: polygon(0 0, 100% 0, calc(100% - 14px) 100%, 0 100%) !important;
  box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.45), inset 0 -1px 0 rgba(245, 221, 160, 0.25) !important;
}

/* Delayed luminous alabaster-gold damage trail */
.sg-hp-trail {
  position: absolute;
  left: 0;
  top: 0;
  bottom: 0;
  width: 100%;
  background: linear-gradient(90deg, rgba(255, 246, 218, 0.88), rgba(255, 255, 255, 0.96));
  clip-path: polygon(0 0, 100% 0, calc(100% - 14px) 100%, 0 100%);
  transition: width 0.44s cubic-bezier(0.22, 1, 0.36, 1);
  pointer-events: none;
  z-index: 1;
}

/* Main HP fill: opalescent champagne gold -> pearl -> celestial ice */
.health-ui-bar.clip {
  z-index: 2;
  position: relative;
  overflow: hidden !important;
  clip-path: polygon(0 0, 100% 0, calc(100% - 14px) 100%, 0 100%) !important;
}
.health-ui-bar.main {
  position: relative !important;
  overflow: hidden !important;
  background: linear-gradient(90deg, #d7ab56 0%, #f7e1a8 38%, #fffdf5 72%, #d2f0ff 100%) !important;
}
.health-ui-container[data-hp-state="mid"] .health-ui-bar.main {
  background: linear-gradient(90deg, #d88b54 0%, #f5c886 50%, #fff1d2 100%) !important;
}
.health-ui-container[data-hp-state="low"] .health-ui-bar.main {
  background: linear-gradient(90deg, #b82848 0%, #f25874 52%, #ffd0b8 100%) !important;
}
.health-ui-container[data-hp-state="regen"] .health-ui-bar.main {
  background: linear-gradient(90deg, #68d6ae 0%, #c8fae4 48%, #fff9e4 84%, #d2f0ff 100%) !important;
}

/* GPU-composited transform shimmer (zero CPU repaint) */
.health-ui-bar.main::after {
  content: '';
  position: absolute;
  top: 0;
  bottom: 0;
  left: -45%;
  width: 45%;
  background: linear-gradient(110deg, transparent 0%, rgba(255, 255, 255, 0.65) 50%, transparent 100%);
  will-change: transform;
  animation: sgGpuShimmer 3.2s ease-in-out infinite;
  pointer-events: none;
}
@keyframes sgGpuShimmer {
  0% { transform: translate3d(0, 0, 0); }
  100% { transform: translate3d(340%, 0, 0); }
}

/* Cut-crystal diagonal refraction facets */
.sg-hp-facets {
  position: absolute;
  inset: 0;
  z-index: 4;
  pointer-events: none;
  clip-path: polygon(0 0, 100% 0, calc(100% - 14px) 100%, 0 100%);
  background:
    repeating-linear-gradient(115deg, transparent 0, transparent 22px, rgba(255, 255, 255, 0.16) 22px, rgba(255, 255, 255, 0.16) 23px),
    linear-gradient(180deg, rgba(255, 255, 255, 0.44) 0%, rgba(255, 255, 255, 0.06) 44%, transparent 50%);
}

.health-ui-bar.damage-protection {
  background: linear-gradient(90deg, rgba(182, 234, 255, 0.78), rgba(232, 206, 255, 0.86), rgba(255, 248, 220, 0.94)) !important;
}
.health-ui-bar.border { display: none !important; }

/* Frameless gold filament + floating HP readout below the blade */
.sg-hp-sub {
  position: relative;
  display: flex;
  align-items: center;
  gap: 8px;
  margin-top: 5px;
  padding-top: 3px;
  pointer-events: none;
  line-height: 1;
}
.sg-hp-sub::before {
  content: '';
  position: absolute;
  left: 0;
  right: 12px;
  top: 0;
  height: 1px;
  background: linear-gradient(90deg, var(--sg-gold-bright) 0%, rgba(245, 221, 160, 0.42) 48%, transparent 100%);
}
.sg-hp-val {
  font: 700 12px var(--sg-font-ui);
  font-variant-numeric: tabular-nums;
  letter-spacing: 0.08em;
  color: var(--sg-pearl);
  text-shadow: 0 1px 4px rgba(0, 0, 0, 0.9);
}
.sg-hp-label {
  font: 600 8.5px var(--sg-font-display);
  letter-spacing: 0.28em;
  color: rgba(245, 221, 160, 0.92);
  text-shadow: 0 1px 4px rgba(0, 0, 0, 0.9);
}
.health-ui-container[data-hp-state="low"] .sg-hp-val,
.health-ui-container[data-hp-state="low"] .sg-hp-label { color: #ffbcc6; }
.health-ui-container[data-hp-state="regen"] .sg-hp-label { color: #c2fce0; }

/* Sculpted Floating Diamond Crystal Crest (zero backdrop-filter, zero SVG drop-shadow) */
.sg-hp-crest {
  position: absolute;
  left: -46px;
  top: -11px;
  width: 44px;
  height: 44px;
  pointer-events: none;
  z-index: 5;
  display: flex;
  align-items: center;
  justify-content: center;
}
.sg-hp-diamond {
  position: absolute;
  width: 28px;
  height: 28px;
  transform: rotate(45deg);
  border-radius: 5px;
  background:
    linear-gradient(135deg, rgba(255, 255, 255, 0.34) 0%, rgba(196, 232, 255, 0.14) 52%, rgba(245, 221, 160, 0.22) 100%),
    rgba(18, 24, 42, 0.62);
  border: 1px solid var(--sg-gold-rim-hi);
  box-shadow: 0 0 14px rgba(245, 221, 160, 0.30), inset 0 1px 0 rgba(255, 255, 255, 0.62);
}
.health-ui-container[data-hp-state="low"] .sg-hp-diamond {
  border-color: rgba(255, 114, 134, 0.92);
  box-shadow: 0 0 18px rgba(255, 82, 108, 0.65);
  animation: sgCrestPulse 1s ease-in-out infinite;
}
.health-ui-container[data-hp-state="regen"] .sg-hp-diamond {
  border-color: rgba(178, 252, 218, 0.88);
  box-shadow: 0 0 16px rgba(134, 248, 198, 0.50);
}
@keyframes sgCrestPulse {
  0%, 100% { transform: rotate(45deg) scale(1); }
  50% { transform: rotate(45deg) scale(1.08); }
}
.sg-hp-crest svg {
  position: absolute;
  inset: -3px;
  width: 50px;
  height: 50px;
  will-change: transform;
  animation: sgOrbitCW 24s linear infinite;
}
.health-ui-container[data-hp-state="low"] .sg-hp-crest svg { animation-duration: 7s; }
.health-ui-heart {
  width: 20px !important;
  height: 20px !important;
  left: -34px !important;
  top: 1px !important;
  z-index: 6 !important;
  filter: sepia(0.28) saturate(1.4) brightness(1.16) !important;
}

/* ===== Top-Center Objective: Airy Floating Crystal (Zero Blur Overhead) ===== */
.king-of-the-hill-ui-container, .flag-score-container, .elimination-score-container {
  position: fixed !important;
  right: auto !important;
  left: 50% !important;
  top: 26px !important;
  margin: 0 !important;
  translate: -50% 0;
  z-index: 120 !important;
  filter: none !important;
}
.flag-score-container { transform: scale(0.56) !important; transform-origin: top center !important; }
.active-gamemode-container {
  position: fixed !important;
  right: auto !important;
  left: 50% !important;
  top: 8px !important;
  margin: 0 !important;
  translate: -50% 0;
  font: 600 9.5px var(--sg-font-display) !important;
  letter-spacing: 0.36em !important;
  color: var(--sg-gold-bright) !important;
  text-shadow: 0 1px 4px rgba(0, 0, 0, 0.85) !important;
  -webkit-text-stroke: 0 !important;
  white-space: nowrap;
}
.active-gamemode-container span { color: var(--sg-pearl); }

.king-of-the-hill-ui-container {
  background: var(--sg-glass-sheen), var(--sg-glass-hud) !important;
  padding: 6px 14px !important;
  gap: 5px !important;
  border: 1px solid rgba(255, 255, 255, 0.26) !important;
  border-top-color: rgba(255, 255, 255, 0.48) !important;
  border-radius: 999px !important;
  backdrop-filter: none !important;
  box-shadow: 0 8px 20px rgba(4, 6, 18, 0.30), inset 0 1px 0 rgba(255, 255, 255, 0.42) !important;
}
.king-of-the-hill-progress.container, .king-of-the-hill-progress .bg, .king-of-the-hill-progress .value-color {
  width: 240px !important; height: 6px !important; border-radius: 999px !important;
}
.king-of-the-hill-progress .bg { background: rgba(255, 255, 255, 0.14) !important; clip-path: none !important; border: 0 !important; box-shadow: none !important; }
.king-of-the-hill-progress .value-color { clip-path: none !important; border: 0 !important; box-shadow: 0 0 10px var(--wrinkled-paper-color) !important; }

.flag-score-item {
  background: var(--sg-glass-sheen), var(--sg-glass-hud) !important;
  padding: 6px 15px 6px 10px !important;
  border: 1px solid rgba(255, 255, 255, 0.26) !important;
  border-left: 3px solid var(--team-color, var(--sg-gold)) !important;
  border-radius: 999px !important;
  backdrop-filter: none !important;
  box-shadow: 0 8px 20px rgba(4, 6, 18, 0.30), inset 0 1px 0 rgba(255, 255, 255, 0.42) !important;
}
.score-ui-dot .bg:not(.border), .score-ui-dot .shard { fill: rgba(16, 20, 36, 0.78) !important; }
.score-ui-dot .border { fill: transparent !important; }
.score-ui-dot.grabbed { animation: sgFlagPulse 0.85s ease-in-out infinite alternate; }
@keyframes sgFlagPulse { to { opacity: 0.65; } }
.score-ui-dot .border.bg { stroke: rgba(255, 250, 236, 0.30) !important; }
.score-ui-dot .border.fg { stroke: var(--sg-gold-bright) !important; }
.score-ui-dot .shadow { fill: transparent !important; }
.score-ui-dot { box-shadow: none !important; }
.elimination-score-container { font-family: var(--sg-font-display) !important; }

/* ===== Weapon Slots ===== */
.weaponSelectionItem {
  background: var(--sg-glass-sheen), var(--sg-glass-hud) !important;
  border: 1px solid rgba(255, 255, 255, 0.26) !important;
  border-top-color: rgba(255, 255, 255, 0.48) !important;
  border-radius: 14px !important;
  backdrop-filter: none !important;
  filter: none !important;
  box-shadow: 0 8px 20px rgba(4, 6, 18, 0.30), inset 0 1px 0 rgba(255, 255, 255, 0.42) !important;
}
.weaponSelectionItem.selected {
  transform: translateY(-3px);
  background: radial-gradient(circle at 50% 22%, rgba(255, 246, 214, 0.32), rgba(24, 30, 50, 0.68)) !important;
  border-color: var(--sg-gold-rim-hi) !important;
  box-shadow: 0 10px 24px rgba(4, 6, 18, 0.40), 0 0 18px rgba(245, 221, 160, 0.34), inset 0 1px 0 rgba(255, 255, 255, 0.70) !important;
}
.weaponSelectionItem:not(.selected) { opacity: 0.70; }
.weaponSelectionItemKeyNumber { color: var(--sg-gold-bright) !important; font-family: var(--sg-font-display) !important; }

/* Crosshair & Notifications */
.crosshair-container { --line-color: #fffdf6 !important; --outline-color: rgba(12, 16, 30, 0.84) !important; }
.notificationIconsUiContainer {
  position: fixed !important; left: 50% !important; top: 96px !important; right: auto !important; bottom: auto !important;
  width: 150px !important; height: 150px !important; translate: -50% 0; z-index: 110 !important;
}
.notificationIcon { filter: brightness(0) invert(1) sepia(0.28) saturate(2.1) hue-rotate(8deg) !important; }
.score-offset-notifications-list { top: 30% !important; font-size: 22px !important; }
.scoreOffsetNotification {
  font-family: var(--sg-font-display) !important; letter-spacing: 0.14em; color: var(--sg-pearl) !important;
  text-shadow: 0 2px 5px rgba(0, 0, 0, 0.82) !important; -webkit-text-stroke: 0 !important;
}
.scoreOffsetNotificationScore { color: var(--sg-gold-bright) !important; text-shadow: 0 2px 5px rgba(0, 0, 0, 0.82) !important; }
.timer-digit { color: var(--sg-pearl) !important; text-shadow: 0 2px 5px rgba(0, 0, 0, 0.78) !important; }
.mainInfoText { text-shadow: 0 0 16px rgba(245, 221, 160, 0.72), 0 2px 5px rgba(0, 0, 0, 0.85) !important; }
.screenFlash { mix-blend-mode: screen; }

/* Bottom-left stats & chat */
.corner-stats-container { display: flex !important; gap: 14px; margin: 0 !important; left: 18px !important; bottom: 10px !important; }
.corner-stat {
  font: 600 10px var(--sg-font-ui) !important; letter-spacing: 0.16em !important;
  color: rgba(248, 244, 234, 0.76) !important; text-shadow: 0 1px 4px rgba(0, 0, 0, 0.88) !important;
  -webkit-text-stroke: 0 !important; text-transform: uppercase; font-variant-numeric: tabular-nums;
}
.corner-stat span:last-child { color: var(--sg-gold-bright); }
#n1-liteperf-hud { display: none !important; }

/* Compact / mobile landscape HUD scaling so objectives & HP never crowd the view */
@media (max-width: 960px), (max-height: 540px) {
  .active-gamemode-container {
    top: 4px !important;
    font-size: 7.5px !important;
    letter-spacing: 0.22em !important;
  }
  .flag-score-container {
    top: 16px !important;
    transform: scale(0.38) !important;
    transform-origin: top center !important;
  }
  .king-of-the-hill-ui-container, .elimination-score-container {
    top: 16px !important;
    transform: scale(0.70) !important;
    transform-origin: top center !important;
  }
  .health-ui-container {
    transform: scale(0.72) !important;
    transform-origin: top left !important;
    margin-top: 8px !important;
  }
  .notificationIconsUiContainer {
    top: 52px !important;
    width: 86px !important;
    height: 86px !important;
  }
  .score-offset-notifications-list {
    top: 24% !important;
    font-size: 15px !important;
  }
  .corner-stats-container {
    gap: 8px !important;
    left: 10px !important;
    bottom: 6px !important;
  }
  .corner-stat {
    font-size: 8.5px !important;
    letter-spacing: 0.10em !important;
  }
}

.chat-container, .chat-log-container { font-family: var(--sg-font-ui) !important; }
.chat-message-container {
  background: linear-gradient(90deg, rgba(16, 21, 36, 0.56), rgba(16, 21, 36, 0.04)) !important;
  border-left: 2px solid var(--sg-gold) !important;
  border-radius: 0 10px 10px 0;
  padding: 2px 9px !important;
  backdrop-filter: none !important;
  text-shadow: 0 1px 3px rgba(0, 0, 0, 0.88);
}
.chat-message-name { color: var(--sg-gold-bright) !important; font-weight: 600; }

/* Companion Mods */
#n1-lb-hud {
  top: 78px !important; left: 18px !important; min-width: 192px !important; padding: 8px 12px 9px !important; border-radius: 14px !important;
  background: var(--sg-glass-sheen), var(--sg-glass-hud) !important;
  border: 1px solid rgba(255, 255, 255, 0.24) !important; border-left: 2px solid var(--sg-gold) !important;
  backdrop-filter: none !important;
  font: 500 12.5px/1.48 var(--sg-font-ui) !important; color: var(--sg-pearl) !important;
  text-shadow: 0 1px 3px rgba(0, 0, 0, 0.85) !important;
  box-shadow: 0 8px 20px rgba(4, 6, 18, 0.30), inset 0 1px 0 rgba(255, 255, 255, 0.40) !important;
  clip-path: none !important;
}
#n1-lb-hud > div:first-child { font: 600 9px var(--sg-font-display) !important; letter-spacing: 0.28em !important; color: var(--sg-gold-bright) !important; margin-bottom: 3px !important; }
#jl-wrapper { top: auto !important; bottom: 168px !important; left: 18px !important; right: auto !important; align-items: flex-start !important; }
#kf-wrapper { top: 14px !important; right: 16px !important; }
#n1-radar { bottom: 52px !important; }

#n1tpv-fab, #n1h-fab, #n1lp-fab {
  position: fixed !important; top: auto !important; left: auto !important; bottom: 12px !important;
  width: 30px !important; height: 30px !important; min-width: 0 !important; padding: 0 !important;
  font-size: 14px !important; line-height: 28px !important; opacity: 0.66; transition: opacity 0.2s, border-color 0.2s;
  border-radius: 10px !important; background: var(--sg-glass-sheen), var(--sg-glass-hud) !important;
  border: 1px solid rgba(255, 255, 255, 0.28) !important; backdrop-filter: none !important;
  box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.42) !important;
}
#n1tpv-fab:hover, #n1h-fab:hover, #n1lp-fab:hover { opacity: 1; border-color: var(--sg-gold-rim-hi) !important; }
#n1lp-fab { right: 18px !important; }
#n1h-fab { right: 54px !important; }
#n1tpv-fab { right: 90px !important; }

html:not(.sg-tab) #n1-ana-hud, html:not(.sg-tab) #n1h-info, html:not(.sg-tab) #n1-explorer { display: none !important; }
html.sg-tab #n1-ana-hud { top: 15vh !important; right: 18px !important; z-index: 2147483001 !important; }
html.sg-tab #n1h-info { top: 15vh !important; left: 18px !important; right: auto !important; text-align: left !important; z-index: 2147483001 !important; }
html.sg-tab #n1-explorer { top: 52vh !important; left: 18px !important; right: auto !important; width: 254px !important; max-height: 44vh !important; z-index: 2147483001 !important; }
#n1-ana-hud > div, #n1h-info, #n1-explorer {
  background: var(--sg-glass-sheen), rgba(14, 18, 32, 0.76) !important;
  border: 1px solid rgba(255, 255, 255, 0.28) !important; border-radius: 14px !important; backdrop-filter: none !important;
  font-family: var(--sg-font-ui) !important; font-size: 12.5px !important; color: var(--sg-pearl) !important;
  box-shadow: 0 12px 28px rgba(4, 6, 18, 0.42), inset 0 1px 0 rgba(255, 255, 255, 0.42) !important;
}
#n1-ana-hud > #n1-ana-ttk { font-family: ui-monospace, Menlo, Consolas, monospace !important; font-size: 11.5px !important; }
#n1-ana-hud > div:first-line, #n1h-info:first-line { color: var(--sg-gold-bright); }
html.sg-tab #n1-lb-hud, html.sg-tab #kf-wrapper, html.sg-tab #jl-wrapper { opacity: 0; }

.playersListHead { color: var(--sg-gold-bright) !important; font-family: var(--sg-font-display) !important; letter-spacing: 0.1em; }
.itemsTable > tbody > tr > td { border-bottom: 1px solid rgba(255, 248, 228, 0.12); }
input.dialog-range-input[type=range], .dialog-toggle-input, .dialog-checkbox-input { accent-color: var(--sg-gold); }
.dialog-select-input, .text-with-submit-form input {
  background: rgba(16, 21, 36, 0.66) !important; color: var(--sg-pearl) !important;
  border: 1px solid rgba(255, 255, 255, 0.28) !important; border-radius: 10px !important;
}
*::-webkit-scrollbar { width: 6px; height: 6px; }
*::-webkit-scrollbar-thumb { background: rgba(245, 221, 160, 0.44); border-radius: 999px; }

body.spec-mode-active .health-ui-container, body.spec-mode-active .crosshair { display: none !important; }
.skipDialogText {
  color: var(--sg-gold-bright) !important; font-family: var(--sg-font-display) !important; font-size: 13px !important;
  letter-spacing: 0.2em; text-transform: uppercase; text-shadow: 0 0 10px rgba(245, 221, 160, 0.74) !important;
  transform: translate(-50%, 34px) !important; z-index: 5; pointer-events: auto;
  animation: sgSoftBlink 2s ease-in-out infinite;
}
@keyframes sgSoftBlink { 50% { opacity: 0.54; } }
`;

  function injectStyle() {
    if (!document.documentElement || document.getElementById(STYLE_ID)) return;
    const st = document.createElement('style');
    st.id = STYLE_ID;
    st.textContent = CSS;
    (document.head || document.documentElement).appendChild(st);
    for (const legacyId of ['cyber-ui-v2', 'cyber-ui-style']) {
      const old = document.getElementById(legacyId);
      if (old) old.remove();
    }
  }
  injectStyle();
  let bootTicks = 0;
  const bootTimer = setInterval(() => {
    injectStyle();
    if (++bootTicks > 40) clearInterval(bootTimer);
  }, 250);
  document.addEventListener('DOMContentLoaded', injectStyle);

  // ----- Event-Driven Relic HP Gauge (MutationObserver: Zero 60fps Polling) -----
  let lastRatio = 1;
  let trailTimer = null;
  let regenTimer = null;
  let hpObserver = null;
  let observedClip = null;

  function parseRatio(clipEl) {
    const w = clipEl.style.width;
    if (w && w.endsWith('%')) {
      const v = parseFloat(w);
      if (!Number.isNaN(v)) return Math.max(0, Math.min(1, v / 100));
    }
    return 1;
  }

  function syncHealth(container, clipEl, trailEl, valEl, lblEl) {
    const ratio = parseRatio(clipEl);
    const pctStr = `${(ratio * 100).toFixed(1)}%`;

    if (ratio < lastRatio - 0.008) {
      // Hold trail briefly, then ease down to new HP
      if (trailTimer) clearTimeout(trailTimer);
      trailTimer = setTimeout(() => {
        if (trailEl) trailEl.style.width = pctStr;
      }, 220);
    } else if (ratio > lastRatio + 0.004) {
      if (trailTimer) clearTimeout(trailTimer);
      if (trailEl) trailEl.style.width = pctStr;
      container.dataset.hpState = 'regen';
      if (lblEl) lblEl.textContent = 'RESTORING';
      if (regenTimer) clearTimeout(regenTimer);
      regenTimer = setTimeout(() => {
        const cur = parseRatio(clipEl);
        const st = cur <= 0.35 ? 'low' : cur < 0.72 ? 'mid' : 'full';
        container.dataset.hpState = st;
        if (lblEl) lblEl.textContent = st === 'low' ? 'CRITICAL' : st === 'mid' ? 'VITAL' : 'AETHER';
      }, 750);
    } else if (trailEl && !trailTimer) {
      trailEl.style.width = pctStr;
    }
    lastRatio = ratio;

    if (valEl) valEl.textContent = String(Math.round(ratio * 100));
    if (container.dataset.hpState !== 'regen' || ratio <= 0.35 || ratio >= 0.995) {
      const st = ratio <= 0.35 ? 'low' : ratio < 0.72 ? 'mid' : 'full';
      if (container.dataset.hpState !== st) {
        container.dataset.hpState = st;
        if (lblEl) lblEl.textContent = st === 'low' ? 'CRITICAL' : st === 'mid' ? 'VITAL' : 'AETHER';
      }
    }
  }

  function attachHealthUi() {
    const container = document.querySelector('.health-ui-container');
    if (!container) return;
    const barWrap = container.querySelector('.health-ui-bar-container');
    const clipEl = barWrap && barWrap.querySelector(':scope > .health-ui-bar.clip');
    if (!barWrap || !clipEl) return;

    if (!container.dataset.sgEnhanced) {
      container.dataset.sgEnhanced = '1';

      const trail = document.createElement('div');
      trail.className = 'sg-hp-trail';
      barWrap.insertBefore(trail, clipEl);

      const facets = document.createElement('div');
      facets.className = 'sg-hp-facets';
      barWrap.appendChild(facets);

      const crest = document.createElement('div');
      crest.className = 'sg-hp-crest';
      crest.innerHTML =
        '<div class="sg-hp-diamond"></div>' +
        '<svg viewBox="0 0 64 64" fill="none" xmlns="http://www.w3.org/2000/svg">' +
        '<circle cx="32" cy="32" r="26" stroke="rgba(255,246,220,0.46)" stroke-width="0.9" stroke-dasharray="4 5"/>' +
        '<polygon points="32,1 33.8,7.2 32,9.2 30.2,7.2" fill="#fff6dc"/>' +
        '<polygon points="32,63 33.8,56.8 32,54.8 30.2,56.8" fill="#fff6dc"/>' +
        '<polygon points="1,32 7.2,30.2 9.2,32 7.2,33.8" fill="#f5dda0"/>' +
        '<polygon points="63,32 56.8,30.2 54.8,32 56.8,33.8" fill="#f5dda0"/>' +
        '</svg>';
      container.appendChild(crest);

      const sub = document.createElement('div');
      sub.className = 'sg-hp-sub';
      sub.innerHTML = '<span class="sg-hp-val">100</span><span class="sg-hp-label">AETHER</span>';
      container.appendChild(sub);
    }

    if (observedClip !== clipEl) {
      if (hpObserver) hpObserver.disconnect();
      observedClip = clipEl;
      const trailEl = barWrap.querySelector('.sg-hp-trail');
      const valEl = container.querySelector('.sg-hp-val');
      const lblEl = container.querySelector('.sg-hp-label');
      syncHealth(container, clipEl, trailEl, valEl, lblEl);
      hpObserver = new MutationObserver(() => syncHealth(container, clipEl, trailEl, valEl, lblEl));
      hpObserver.observe(clipEl, { attributes: true, attributeFilter: ['style'] });
    }
  }

  // Low-frequency check only to bind when a match spawns the HP bar (1 Hz)
  setInterval(attachHealthUi, 1000);

  // ----- Lobby: Open Celestial Astrolabe, Lightweight Motes & Frameless Top Text -----
  const pad = (n) => String(n).padStart(2, '0');
  let topStrip = null;
  let astrolabe = null;
  let motesWrap = null;

  function buildLobbyDecor(mm) {
    astrolabe = document.createElement('div');
    astrolabe.className = 'sg-astrolabe';
    astrolabe.innerHTML = '<div class="sg-ring"></div><div class="sg-ring inner"></div><div class="sg-ring core"></div>';

    motesWrap = document.createElement('div');
    motesWrap.className = 'sg-motes';
    for (let i = 0; i < 8; i++) {
      const m = document.createElement('span');
      m.className = 'sg-mote';
      const size = 2.6 + (i % 3) * 1.4;
      m.style.width = `${size}px`;
      m.style.height = `${size}px`;
      m.style.left = `${(i * 11.7 + 6) % 92}%`;
      m.style.setProperty('--dur', `${11 + (i % 4) * 3.0}s`);
      m.style.setProperty('--delay', `${-(i * 2.4).toFixed(1)}s`);
      m.style.setProperty('--drift', `${(i % 2 === 0 ? 1 : -1) * (16 + (i % 3) * 10)}px`);
      m.style.setProperty('--op', `${(0.42 + (i % 3) * 0.14).toFixed(2)}`);
      motesWrap.appendChild(m);
    }

    topStrip = document.createElement('div');
    topStrip.className = 'sg-status top';
    mm.append(astrolabe, motesWrap, topStrip);
  }

  setInterval(() => {
    const mm = document.getElementById('mainMenu');
    const on = !!mm && mm.offsetParent !== null && getComputedStyle(mm).visibility !== 'hidden';
    document.documentElement.classList.toggle('sg-lobby', on);
    if (!on) return;
    if (!topStrip || !topStrip.isConnected) buildLobbyDecor(mm);
    const d = new Date();
    const realm = window.__NIGHT_REALISM__ ? 'ECLIPSE' : 'SOLARIS';
    topStrip.innerHTML =
      `<span class="star">&#10022;</span>SANCTUM<span class="star">&middot;</span>` +
      `<b>${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}</b>` +
      `<span class="star">&middot;</span>${realm}<span class="star">&#10022;</span>`;
  }, 1000);

  // ----- Tab Held: Toggle Both sg-tab and cy-tab -----
  const setTab = (on) => {
    document.documentElement.classList.toggle('sg-tab', on);
    document.documentElement.classList.toggle('cy-tab', on);
  };
  window.addEventListener('keydown', (e) => {
    if (e.key === 'Tab' && !/INPUT|TEXTAREA/.test((document.activeElement || {}).tagName || '')) setTab(true);
  }, true);
  window.addEventListener('keyup', (e) => {
    if (e.key === 'Tab') setTab(false);
  }, true);
  window.addEventListener('blur', () => setTab(false));

  console.log('[SanctumGlassUI] v4.3.0 (Zero-Lag) ready');
})();
