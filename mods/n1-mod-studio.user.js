// ==UserScript==
// @name         N1 Mod Studio (HUD Layout & Keybind Remapper)
// @namespace    shellne.n1.mod-studio
// @version      1.1.1
// @description  Safely move & scale any Narrow One mod HUD (CSS translate/scale, 6px drag threshold, lock, undo, 3s capture for key-triggered UIs) and remap any mod's hotkeys at the DOM event layer. Open with Alt+U (Mac: Option+U) or Ctrl+Shift+U.
// @author       shellne
// @match        *://narrow.one/*
// @grant        none
// @run-at       document-start
// @noframes
// @downloadURL  https://raw.githubusercontent.com/4wmb9h9g77-jpg/narrow-one-mods/main/mods/n1-mod-studio.user.js
// @updateURL    https://raw.githubusercontent.com/4wmb9h9g77-jpg/narrow-one-mods/main/mods/n1-mod-studio.user.js
// ==/UserScript==
// Standalone Narrow One mod by shellne. Visual & local input remapping only; nothing is sent anywhere.
// Mac tip: Alt = Option (⌥). If Option+U acts as a dead key on your keyboard layout, use Ctrl+Shift+U or the corner button.
// Tip: place this script near the top of your Tampermonkey list so "Block old" intercepts capture-phase hotkeys cleanly.
(function () {
  'use strict';
  if (window.top !== window) return;
  if (window.__N1_MOD_STUDIO__) return;

  const STORAGE_KEY = 'n1_mod_studio_v1';
  const SYNTH_MARK = Symbol('n1StudioSynth');
  const DRAG_THRESHOLD_PX = 6; // prevents accidental movement from simple taps / clicks
  const IS_MAC = /Mac|iPhone|iPad|iPod/i.test(navigator.platform || navigator.userAgent || '');

  // Elements that must never be moved or picked (fullscreen overlays, 3D world projections, studio UI).
  const EXCLUDE_IDS = new Set([
    'n1-studio-root',
    'n1-studio-overlay',
    'n1-studio-fab',
    'n1-studio-pick-box',
    'n1-studio-banner',
    'n1-overlay',
  ]);

  // Friendly labels for well-known public HUD containers (other mods are added safely via Pick or 3s Capture).
  const KNOWN_LABELS = {
    '#no-enhanced-scoreboard': 'Enhanced Scoreboard',
    '#n1-sg-wrap': 'Squad Guard',
    '#n1h-info': 'Handy Info Panel',
    '#n1h-fab': 'Handy Button',
    '#n1h-panel': 'Handy Settings',
    '#n1tpv-fab': 'Always 3P Button',
    '#n1tpv-panel': 'Always 3P Settings',
  };

  const DEFAULT_STATE = {
    layouts: {},      // selector -> { dx, dy, scale, label, custom, locked }
    keybinds: [],     // [{ id, label, enabled, blockOriginal, from: KeySpec, to: KeySpec }]
    showFab: true,
    gridSnap: 8,
  };

  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return structuredClone(DEFAULT_STATE);
      const parsed = JSON.parse(raw);
      return {
        layouts: parsed && typeof parsed.layouts === 'object' && parsed.layouts ? parsed.layouts : {},
        keybinds: Array.isArray(parsed && parsed.keybinds) ? parsed.keybinds : [],
        showFab: parsed && typeof parsed.showFab === 'boolean' ? parsed.showFab : true,
        gridSnap: parsed && Number.isFinite(parsed.gridSnap) ? parsed.gridSnap : 8,
      };
    } catch (e) {
      return structuredClone(DEFAULT_STATE);
    }
  }

  let state = loadState();
  const undoStack = [];
  function pushUndo() {
    undoStack.push(JSON.stringify(state.layouts));
    if (undoStack.length > 25) undoStack.shift();
  }
  function popUndo() {
    if (!undoStack.length) return false;
    try {
      state.layouts = JSON.parse(undoStack.pop());
      applyLayouts();
      saveState();
      return true;
    } catch (e) {
      return false;
    }
  }

  function saveState() {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); } catch (e) {}
  }

  // =========================================================================
  // 1. DYNAMIC CSS LAYOUT ENGINE (Zero per-frame JS overhead, transform-safe)
  // =========================================================================
  let layoutStyleEl = null;
  function ensureLayoutStyle() {
    if (layoutStyleEl && layoutStyleEl.isConnected) return layoutStyleEl;
    layoutStyleEl = document.getElementById('n1-studio-layout-css');
    if (!layoutStyleEl) {
      layoutStyleEl = document.createElement('style');
      layoutStyleEl.id = 'n1-studio-layout-css';
      (document.head || document.documentElement).appendChild(layoutStyleEl);
    }
    return layoutStyleEl;
  }

  function applyLayouts() {
    const style = ensureLayoutStyle();
    const rules = [];
    for (const [sel, cfg] of Object.entries(state.layouts)) {
      if (!cfg) continue;
      const dx = Math.round(cfg.dx || 0);
      const dy = Math.round(cfg.dy || 0);
      const sc = Number.isFinite(cfg.scale) ? +Number(cfg.scale).toFixed(3) : 1;
      if (dx === 0 && dy === 0 && sc === 1) continue;
      try { document.querySelector(sel); } catch (e) { continue; }
      const decls = [];
      if (dx !== 0 || dy !== 0) decls.push(`translate: ${dx}px ${dy}px !important`);
      if (sc !== 1) decls.push(`scale: ${sc} !important; transform-origin: center center !important`);
      rules.push(`${sel} { ${decls.join('; ')}; }`);
    }
    style.textContent = rules.join('\n');
  }

  window.__N1_HUD_OFFSET__ = function (key) {
    const cfg = state.layouts[key] || state.layouts['#' + key];
    return cfg ? { dx: cfg.dx || 0, dy: cfg.dy || 0, scale: cfg.scale || 1 } : { dx: 0, dy: 0, scale: 1 };
  };

  // =========================================================================
  // 2. UNIVERSAL EVENT-LAYER KEYBIND REMAPPER (Runs at document-start)
  // =========================================================================
  function isTypingContext(target) {
    const el = target || document.activeElement;
    if (!el) return false;
    const tag = el.tagName;
    return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || !!el.isContentEditable;
  }

  function specFromEvent(e) {
    return {
      code: e.code || '',
      key: e.key || '',
      keyCode: e.keyCode || 0,
      alt: !!e.altKey,
      ctrl: !!e.ctrlKey,
      shift: !!e.shiftKey,
      meta: !!e.metaKey,
    };
  }

  function formatSpec(s) {
    if (!s || !s.code) return '(none)';
    const parts = [];
    if (s.ctrl) parts.push(IS_MAC ? 'Ctrl' : 'Ctrl');
    if (s.alt) parts.push(IS_MAC ? 'Option' : 'Alt');
    if (s.shift) parts.push('Shift');
    if (s.meta) parts.push(IS_MAC ? 'Cmd' : 'Meta');
    let main = s.code;
    if (main.startsWith('Key')) main = main.slice(3);
    else if (main.startsWith('Digit')) main = main.slice(5);
    parts.push(main);
    return parts.join('+');
  }

  function specSignature(s) {
    if (!s || !s.code) return '';
    return `${s.ctrl ? 1 : 0}${s.alt ? 1 : 0}${s.shift ? 1 : 0}${s.meta ? 1 : 0}:${s.code}`;
  }

  function matchesSpec(e, s) {
    if (!s || !s.code) return false;
    return (
      e.code === s.code &&
      !!e.altKey === !!s.alt &&
      !!e.ctrlKey === !!s.ctrl &&
      !!e.shiftKey === !!s.shift &&
      !!e.metaKey === !!s.meta
    );
  }

  function dispatchSyntheticKey(type, targetSpec, repeat) {
    const ev = new KeyboardEvent(type, {
      key: targetSpec.key || targetSpec.code,
      code: targetSpec.code,
      keyCode: targetSpec.keyCode || 0,
      which: targetSpec.keyCode || 0,
      altKey: !!targetSpec.alt,
      ctrlKey: !!targetSpec.ctrl,
      shiftKey: !!targetSpec.shift,
      metaKey: !!targetSpec.meta,
      bubbles: true,
      cancelable: true,
      composed: true,
      repeat: !!repeat,
    });
    if (targetSpec.keyCode) {
      try {
        Object.defineProperty(ev, 'keyCode', { value: targetSpec.keyCode });
        Object.defineProperty(ev, 'which', { value: targetSpec.keyCode });
      } catch (e) {}
    }
    ev[SYNTH_MARK] = true;
    const tgt = document.activeElement && document.activeElement !== document.body ? document.activeElement : window;
    tgt.dispatchEvent(ev);
  }

  const activeHeld = new Map(); // physicalCode -> Array<KeySpec>
  let recorderCallback = null;

  const MODIFIER_CODES = new Set([
    'ShiftLeft', 'ShiftRight', 'ControlLeft', 'ControlRight',
    'AltLeft', 'AltRight', 'MetaLeft', 'MetaRight',
  ]);

  function onGlobalKeyDown(e) {
    if (e[SYNTH_MARK]) return;

    if (recorderCallback) {
      e.preventDefault();
      e.stopImmediatePropagation();
      if (e.code === 'Escape') {
        const cb = recorderCallback;
        recorderCallback = null;
        cb(null);
        return;
      }
      if (MODIFIER_CODES.has(e.code)) return;
      const spec = specFromEvent(e);
      const cb = recorderCallback;
      recorderCallback = null;
      cb(spec);
      return;
    }

    // Studio toggle: Alt+U (Mac: Option+U) OR Ctrl+Shift+U (avoids Mac Option+U dead-key issue)
    const isStudioToggle =
      !isTypingContext(e.target) &&
      e.code === 'KeyU' &&
      ((e.altKey && !e.ctrlKey && !e.metaKey) || (e.ctrlKey && e.shiftKey && !e.altKey && !e.metaKey));
    if (isStudioToggle) {
      e.preventDefault();
      e.stopImmediatePropagation();
      toggleStudio();
      return;
    }

    if (e.code === 'Escape' && (pickingMode || captureTimer || studioOpen)) {
      e.preventDefault();
      e.stopImmediatePropagation();
      if (captureTimer) cancelCapture();
      else if (pickingMode) stopPicker();
      else closeStudio();
      return;
    }

    // While capturing key-triggered UIs, let all keys pass straight through to the game & mods!
    if (captureTimer) return;
    if (studioOpen || pickingMode || isTypingContext(e.target)) return;

    const rules = state.keybinds;
    if (!rules.length) return;

    const matchedTargets = [];
    for (const r of rules) {
      if (r.enabled && r.from && r.to && r.from.code && r.to.code && matchesSpec(e, r.from)) {
        matchedTargets.push(r.to);
      }
    }
    if (matchedTargets.length) {
      e.preventDefault();
      e.stopImmediatePropagation();
      if (!e.repeat) activeHeld.set(e.code, matchedTargets);
      for (const tgt of matchedTargets) dispatchSyntheticKey('keydown', tgt, e.repeat);
      return;
    }

    for (const r of rules) {
      if (r.enabled && r.blockOriginal && r.to && r.to.code && matchesSpec(e, r.to)) {
        e.preventDefault();
        e.stopImmediatePropagation();
        return;
      }
    }
  }

  function onGlobalKeyUp(e) {
    if (e[SYNTH_MARK]) return;
    if (recorderCallback) {
      e.preventDefault();
      e.stopImmediatePropagation();
      return;
    }

    const heldTargets = activeHeld.get(e.code);
    if (heldTargets) {
      activeHeld.delete(e.code);
      e.preventDefault();
      e.stopImmediatePropagation();
      for (const tgt of heldTargets) dispatchSyntheticKey('keyup', tgt, false);
      return;
    }

    if (captureTimer) return;
    if (studioOpen || pickingMode || isTypingContext(e.target)) return;

    for (const r of state.keybinds) {
      if (r.enabled && r.blockOriginal && r.to && r.to.code && matchesSpec(e, r.to)) {
        e.preventDefault();
        e.stopImmediatePropagation();
        return;
      }
    }
  }

  window.addEventListener('keydown', onGlobalKeyDown, true);
  window.addEventListener('keyup', onGlobalKeyUp, true);
  window.addEventListener('blur', () => {
    for (const targets of activeHeld.values()) {
      for (const tgt of targets) dispatchSyntheticKey('keyup', tgt, false);
    }
    activeHeld.clear();
  });

  // =========================================================================
  // 3. SAFE HUD REGISTRY, CLICK PICKER & 3-SECOND APPEARING-UI CAPTURE
  // =========================================================================
  function isStudioEl(el) {
    if (!el || el.nodeType !== 1) return false;
    return !!(
      el.closest &&
      (el.closest('#n1-studio-root') ||
        el.closest('#n1-studio-overlay') ||
        el.closest('#n1-studio-fab') ||
        el.closest('#n1-studio-banner') ||
        el.id === 'n1-studio-pick-box')
    );
  }

  function isExcludedEl(el) {
    if (!el || el.nodeType !== 1) return true;
    if (el === document.body || el === document.documentElement) return true;
    if (el.id && EXCLUDE_IDS.has(el.id)) return true;
    if (isStudioEl(el)) return true;
    if (el.tagName === 'SCRIPT' || el.tagName === 'STYLE' || el.tagName === 'LINK') return true;
    const rect = el.getBoundingClientRect();
    const vw = window.innerWidth || 1;
    const vh = window.innerHeight || 1;
    if (rect.width >= vw * 0.8 && rect.height >= vh * 0.8) return true;
    return false;
  }

  function buildStableSelector(el) {
    if (el.id && /^[A-Za-z_][A-Za-z0-9_-]*$/.test(el.id)) return '#' + el.id;
    const parts = [];
    let cur = el;
    while (cur && cur.nodeType === 1 && cur !== document.body && cur !== document.documentElement) {
      if (cur.id && /^[A-Za-z_][A-Za-z0-9_-]*$/.test(cur.id)) {
        parts.unshift('#' + cur.id);
        break;
      }
      const tag = cur.tagName.toLowerCase();
      const cls = [...cur.classList]
        .filter((c) => c && /^[A-Za-z_][A-Za-z0-9_-]*$/.test(c) && !c.startsWith('n1-studio'))
        .slice(0, 2);
      let seg = tag + (cls.length ? '.' + cls.join('.') : '');
      const parent = cur.parentElement;
      if (parent) {
        const same = [...parent.children].filter((ch) => ch.tagName === cur.tagName);
        if (same.length > 1) seg += `:nth-of-type(${same.indexOf(cur) + 1})`;
      }
      parts.unshift(seg);
      cur = parent;
    }
    if (!parts.length) return null;
    if (!parts[0].startsWith('#')) parts.unshift('body');
    return parts.join(' > ');
  }

  function guessLabel(el, sel) {
    if (KNOWN_LABELS[sel]) return KNOWN_LABELS[sel];
    if (state.layouts[sel] && state.layouts[sel].label) return state.layouts[sel].label;
    if (el) {
      const aria = el.getAttribute && (el.getAttribute('aria-label') || el.getAttribute('title'));
      if (aria && aria.trim().length <= 28) return aria.trim();
      if (el.id) return el.id.replace(/^(n1h?|no|sf)[-_]?/i, '').replace(/[-_]+/g, ' ').trim() || el.id;
      const txt = (el.textContent || '').trim().split(/\s+/).slice(0, 3).join(' ');
      if (txt && txt.length <= 24) return txt;
    }
    return sel;
  }

  function isElementVisible(el) {
    if (!el || !el.isConnected) return false;
    const cs = getComputedStyle(el);
    if (cs.display === 'none' || cs.visibility === 'hidden' || parseFloat(cs.opacity) === 0) return false;
    const r = el.getBoundingClientRect();
    return r.width >= 10 && r.height >= 10;
  }

  // Safe default: only list user-registered layouts + known safe HUDs (never blindly grab random game buttons).
  function listRegisteredWidgets() {
    const found = new Map();
    for (const [sel, cfg] of Object.entries(state.layouts)) {
      let el = null;
      try { el = document.querySelector(sel); } catch (e) {}
      if (el && isExcludedEl(el)) continue;
      found.set(sel, {
        el,
        sel,
        label: (cfg && cfg.label) || guessLabel(el, sel),
        visible: isElementVisible(el),
      });
    }
    for (const [sel, label] of Object.entries(KNOWN_LABELS)) {
      if (found.has(sel)) continue;
      let el = null;
      try { el = document.querySelector(sel); } catch (e) {}
      if (!el || isExcludedEl(el)) continue;
      found.set(sel, { el, sel, label, visible: isElementVisible(el) });
    }
    return [...found.values()];
  }

  // Snapshot all currently visible fixed/absolute top-level elements under body
  function snapshotVisibleFixed() {
    const vis = new Set();
    if (!document.body) return vis;
    for (const el of document.body.querySelectorAll('*')) {
      if (isExcludedEl(el)) continue;
      const cs = getComputedStyle(el);
      if (cs.position !== 'fixed') continue;
      if (isElementVisible(el)) vis.add(el);
    }
    return vis;
  }

  // 3-second "Capture Key-Triggered UI": hides Studio briefly so you can hold Tab/G/Shift+H/etc.,
  // then detects every fixed UI element that appeared during those 3 seconds!
  let captureTimer = null;
  let captureCandidates = []; // [{ sel, label }]
  let bannerEl = null;

  function showBanner(text) {
    if (!document.body) return;
    if (!bannerEl || !bannerEl.isConnected) {
      bannerEl = document.createElement('div');
      bannerEl.id = 'n1-studio-banner';
      document.body.appendChild(bannerEl);
    }
    bannerEl.textContent = text;
    bannerEl.style.display = 'block';
  }

  function hideBanner() {
    if (bannerEl) bannerEl.style.display = 'none';
  }

  function cancelCapture() {
    if (captureTimer) { clearInterval(captureTimer); captureTimer = null; }
    hideBanner();
    if (rootEl) rootEl.style.display = 'flex';
    renderPanelBody();
    renderDragHandles();
  }

  function startCaptureAppearingUI() {
    if (captureTimer) return;
    if (pickingMode) stopPicker();
    if (revealHidden) setRevealHidden(false);
    clearOverlay();
    captureCandidates = [];
    const baseline = snapshotVisibleFixed();
    const seenNew = new Map(); // sel -> label
    if (rootEl) rootEl.style.display = 'none';

    let ticksLeft = 15; // 15 * 200ms = 3.0 seconds
    showBanner('HOLD / PRESS your mod key now! Scanning appearing UI... 3.0s (Esc cancel)');

    captureTimer = setInterval(() => {
      ticksLeft--;
      const nowVis = snapshotVisibleFixed();
      for (const el of nowVis) {
        if (baseline.has(el)) continue;
        // Skip descendants of an already-captured fixed parent
        let skip = false;
        for (const other of nowVis) {
          if (other !== el && !baseline.has(other) && other.contains(el)) { skip = true; break; }
        }
        if (skip) continue;
        const sel = buildStableSelector(el);
        if (sel && !seenNew.has(sel)) {
          seenNew.set(sel, guessLabel(el, sel));
        }
      }
      if (ticksLeft > 0) {
        showBanner(`HOLD / PRESS your mod key now! Found: ${seenNew.size} | ${(ticksLeft * 0.2).toFixed(1)}s left`);
      } else {
        clearInterval(captureTimer);
        captureTimer = null;
        hideBanner();
        captureCandidates = [...seenNew.entries()].map(([sel, label]) => ({ sel, label }));
        if (rootEl) rootEl.style.display = 'flex';
        renderPanelBody();
        renderDragHandles();
      }
    }, 200);
  }

  // Temporarily reveal hidden registered DOM HUDs while editing
  let revealHidden = false;
  const savedInlineStyles = new Map();

  function setRevealHidden(on) {
    revealHidden = !!on;
    restoreRevealed();
    if (!revealHidden) return;
    for (const w of listRegisteredWidgets()) {
      const el = w.el;
      if (!el || isElementVisible(el)) continue;
      savedInlineStyles.set(el, {
        display: el.style.display,
        visibility: el.style.visibility,
        opacity: el.style.opacity,
        pointerEvents: el.style.pointerEvents,
      });
      if (getComputedStyle(el).display === 'none') el.style.setProperty('display', 'block', 'important');
      if (getComputedStyle(el).visibility === 'hidden') el.style.setProperty('visibility', 'visible', 'important');
      if (parseFloat(getComputedStyle(el).opacity) < 0.15) el.style.setProperty('opacity', '0.85', 'important');
      el.style.setProperty('pointer-events', 'none', 'important');
    }
  }

  function restoreRevealed() {
    for (const [el, prev] of savedInlineStyles.entries()) {
      if (!el) continue;
      el.style.display = prev.display;
      el.style.visibility = prev.visibility;
      el.style.opacity = prev.opacity;
      el.style.pointerEvents = prev.pointerEvents;
    }
    savedInlineStyles.clear();
  }

  // =========================================================================
  // 4. STUDIO UI & SAFE DRAG OVERLAY (6px threshold, lock, nudge, undo)
  // =========================================================================
  let studioOpen = false;
  let activeTab = 'layout'; // 'layout' | 'keys' | 'backup'
  let pickingMode = false;
  let rootEl = null;
  let overlayEl = null;
  let fabEl = null;
  let pickBoxEl = null;

  const STUDIO_CSS = `
#n1-studio-fab{
  position:fixed;left:12px;bottom:72px;z-index:2147483600;
  display:flex;align-items:center;gap:6px;padding:6px 11px;border-radius:999px;
  background:rgba(10,16,28,.86);color:#e2f1ff;border:1px solid rgba(56,189,248,.45);
  font:600 11px/1 ui-sans-serif,system-ui,-apple-system,sans-serif;letter-spacing:.4px;
  cursor:grab;box-shadow:0 4px 16px rgba(0,0,0,.4);backdrop-filter:blur(8px);
  user-select:none;touch-action:none;transition:border-color .15s;
}
#n1-studio-fab:hover{border-color:#38bdf8;}
#n1-studio-fab.dragging{cursor:grabbing;border-color:#facc15;box-shadow:0 6px 22px rgba(0,0,0,.55);}
#n1-studio-fab .dot{width:7px;height:7px;border-radius:50%;background:#38bdf8;box-shadow:0 0 8px #38bdf8;}

#n1-studio-banner{
  position:fixed;top:16px;left:50%;transform:translateX(-50%);z-index:2147483645;
  display:none;padding:9px 16px;border-radius:999px;pointer-events:none;
  background:rgba(15,23,42,.95);color:#fef08a;border:1px solid #facc15;
  font:700 12px/1.2 ui-sans-serif,system-ui,-apple-system,sans-serif;
  box-shadow:0 8px 32px rgba(0,0,0,.6);
}

#n1-studio-overlay{
  position:fixed;inset:0;z-index:2147483610;pointer-events:none;
  background:rgba(6,10,18,.22);
}
.n1s-handle{
  position:fixed;pointer-events:auto;cursor:grab;box-sizing:border-box;
  border:2px dashed #38bdf8;background:rgba(56,189,248,.14);border-radius:6px;
  box-shadow:0 0 0 1px rgba(0,0,0,.6) inset;user-select:none;
  transition:border-color .1s,background .1s;
}
.n1s-handle.locked{
  border:2px solid rgba(148,163,184,.55);background:rgba(148,163,184,.08);cursor:not-allowed;
}
.n1s-handle:not(.locked):hover,.n1s-handle.dragging{
  border-color:#facc15;background:rgba(250,204,21,.22);z-index:2;
}
.n1s-handle.dragging{cursor:grabbing;}
.n1s-badge{
  position:absolute;left:0;top:-20px;white-space:nowrap;pointer-events:none;
  background:rgba(9,14,26,.92);color:#e0f2fe;border:1px solid rgba(56,189,248,.5);
  border-radius:4px;padding:2px 6px;font:600 10px/1.2 ui-monospace,Menlo,monospace;
  box-shadow:0 2px 6px rgba(0,0,0,.45);
}

#n1-studio-pick-box{
  position:fixed;z-index:2147483640;pointer-events:none;box-sizing:border-box;
  border:2px solid #f472b6;background:rgba(244,114,182,.18);border-radius:5px;
  display:none;
}
#n1-studio-pick-box .tag{
  position:absolute;left:0;top:-22px;white-space:nowrap;
  background:#111827;color:#fbcfe8;border:1px solid #f472b6;border-radius:4px;
  padding:2px 6px;font:600 10px/1.2 ui-monospace,Menlo,monospace;
}

#n1-studio-root{
  position:fixed;top:16px;right:16px;z-index:2147483630;width:410px;max-height:calc(100vh - 32px);
  display:flex;flex-direction:column;border-radius:12px;overflow:hidden;
  background:rgba(10,15,26,.95);color:#e5eefc;border:1px solid rgba(56,189,248,.38);
  box-shadow:0 16px 48px rgba(0,0,0,.62);backdrop-filter:blur(12px);
  font:12px/1.45 ui-sans-serif,system-ui,-apple-system,sans-serif;user-select:none;
}
#n1-studio-root *{box-sizing:border-box;}
.n1s-hdr{
  display:flex;align-items:center;justify-content:space-between;padding:10px 12px;
  background:linear-gradient(90deg,rgba(14,116,144,.32),rgba(30,41,59,.4));
  border-bottom:1px solid rgba(148,163,184,.18);cursor:move;
}
.n1s-title{font-weight:700;font-size:13px;letter-spacing:.3px;color:#f0f9ff;}
.n1s-sub{font-size:10px;color:#94a3b8;font-family:ui-monospace,Menlo,monospace;}
.n1s-tabs{
  display:flex;gap:4px;padding:8px 10px 0;border-bottom:1px solid rgba(148,163,184,.16);
}
.n1s-tab{
  flex:1;padding:6px 8px;border:none;border-radius:6px 6px 0 0;cursor:pointer;
  background:transparent;color:#94a3b8;font:600 11px/1 ui-sans-serif,system-ui,sans-serif;
}
.n1s-tab.active{background:rgba(56,189,248,.16);color:#7dd3fc;border-bottom:2px solid #38bdf8;}
.n1s-body{padding:10px 12px;overflow-y:auto;flex:1;display:flex;flex-direction:column;gap:8px;}
.n1s-row{
  display:flex;align-items:center;justify-content:space-between;gap:6px;
  padding:7px 8px;border-radius:7px;background:rgba(30,41,59,.55);
  border:1px solid rgba(148,163,184,.14);
}
.n1s-row.conflict{border-color:rgba(250,204,21,.75);background:rgba(113,63,18,.28);}
.n1s-row.cand{border-color:rgba(244,114,182,.55);background:rgba(131,24,67,.22);}
.n1s-btn{
  padding:5px 8px;border-radius:6px;border:1px solid rgba(148,163,184,.28);
  background:rgba(30,41,59,.85);color:#e2e8f0;font:600 11px/1.2 ui-sans-serif,system-ui,sans-serif;
  cursor:pointer;white-space:nowrap;
}
.n1s-btn:hover{border-color:#38bdf8;color:#fff;}
.n1s-btn.primary{background:rgba(14,165,233,.24);border-color:#38bdf8;color:#e0f2fe;}
.n1s-btn.accent{background:rgba(244,114,182,.2);border-color:#f472b6;color:#fbcfe8;}
.n1s-btn.danger{background:rgba(220,38,38,.18);border-color:rgba(248,113,113,.5);color:#fecaca;}
.n1s-btn.recording{background:rgba(234,179,8,.28);border-color:#facc15;color:#fef08a;}
.n1s-kbd{
  display:inline-block;padding:2px 6px;border-radius:4px;font:600 10px/1.3 ui-monospace,Menlo,monospace;
  background:rgba(15,23,42,.9);border:1px solid rgba(148,163,184,.35);color:#bae6fd;
}
.n1s-muted{font-size:11px;color:#94a3b8;}
.n1s-bar{display:flex;flex-wrap:wrap;gap:6px;align-items:center;}
.n1s-input{
  width:100%;padding:5px 7px;border-radius:5px;border:1px solid rgba(148,163,184,.3);
  background:rgba(15,23,42,.85);color:#f1f5f9;font:11px ui-monospace,Menlo,monospace;
}
.n1s-num{
  width:56px;padding:3px 5px;border-radius:4px;border:1px solid rgba(148,163,184,.28);
  background:rgba(15,23,42,.85);color:#f1f5f9;font:11px ui-monospace,Menlo,monospace;text-align:right;
}
`;

  function ensureStudioStyle() {
    if (document.getElementById('n1-studio-ui-css')) return;
    const s = document.createElement('style');
    s.id = 'n1-studio-ui-css';
    s.textContent = STUDIO_CSS;
    (document.head || document.documentElement).appendChild(s);
  }

  function ensureFab() {
    if (!document.body) return;
    ensureStudioStyle();
    if (!fabEl || !fabEl.isConnected) {
      fabEl = document.createElement('button');
      fabEl.id = 'n1-studio-fab';
      fabEl.type = 'button';
      fabEl.innerHTML = '<span class="dot"></span><span>MOD STUDIO</span>';
      fabEl.title = (IS_MAC ? 'Open N1 Mod Studio (Option+U or Ctrl+Shift+U)' : 'Open N1 Mod Studio (Alt+U or Ctrl+Shift+U)') + ' — Drag to move (resets on reload)';

      // Session-only drag (never persisted, so a page reload always resets position cleanly)
      let dragging = false, moved = false, startX = 0, startY = 0, origLeft = 0, origTop = 0, pid = null;
      fabEl.addEventListener('pointerdown', (e) => {
        if (e.button !== 0 && e.pointerType === 'mouse') return;
        e.stopPropagation();
        dragging = true;
        moved = false;
        pid = e.pointerId;
        startX = e.clientX;
        startY = e.clientY;
        const r = fabEl.getBoundingClientRect();
        origLeft = r.left;
        origTop = r.top;
        try { fabEl.setPointerCapture(pid); } catch (err) {}
      });
      fabEl.addEventListener('pointermove', (e) => {
        if (!dragging || e.pointerId !== pid) return;
        const dx = e.clientX - startX, dy = e.clientY - startY;
        if (!moved) {
          if (Math.hypot(dx, dy) < DRAG_THRESHOLD_PX) return;
          moved = true;
          fabEl.classList.add('dragging');
        }
        const r = fabEl.getBoundingClientRect();
        const maxL = Math.max(4, (window.innerWidth || 1000) - r.width - 4);
        const maxT = Math.max(4, (window.innerHeight || 700) - r.height - 4);
        const nx = Math.max(4, Math.min(maxL, origLeft + dx));
        const ny = Math.max(4, Math.min(maxT, origTop + dy));
        fabEl.style.left = Math.round(nx) + 'px';
        fabEl.style.top = Math.round(ny) + 'px';
        fabEl.style.bottom = 'auto';
        fabEl.style.right = 'auto';
      });
      const endDrag = (e) => {
        if (!dragging || (pid !== null && e.pointerId !== pid)) return;
        dragging = false;
        fabEl.classList.remove('dragging');
        try { fabEl.releasePointerCapture(pid); } catch (err) {}
        pid = null;
      };
      fabEl.addEventListener('pointerup', endDrag);
      fabEl.addEventListener('pointercancel', endDrag);
      fabEl.addEventListener('click', (e) => {
        e.stopPropagation();
        if (moved) { moved = false; return; }
        toggleStudio();
      });
      document.body.appendChild(fabEl);
    }
    fabEl.style.display = state.showFab ? 'flex' : 'none';
  }

  function clearOverlay() {
    if (overlayEl && overlayEl.isConnected) overlayEl.remove();
    overlayEl = null;
  }

  function renderDragHandles() {
    clearOverlay();
    if (!studioOpen || activeTab !== 'layout' || pickingMode || captureTimer) return;
    overlayEl = document.createElement('div');
    overlayEl.id = 'n1-studio-overlay';
    document.body.appendChild(overlayEl);

    const widgets = listRegisteredWidgets();
    for (const w of widgets) {
      if (!w.el || !w.visible) continue;
      const rect = w.el.getBoundingClientRect();
      if (rect.width < 10 || rect.height < 10) continue;

      const cfgInit = state.layouts[w.sel] || { dx: 0, dy: 0, scale: 1, locked: false };
      const h = document.createElement('div');
      h.className = 'n1s-handle' + (cfgInit.locked ? ' locked' : '');
      const syncBox = () => {
        const r = w.el.getBoundingClientRect();
        h.style.left = r.left + 'px';
        h.style.top = r.top + 'px';
        h.style.width = Math.max(24, r.width) + 'px';
        h.style.height = Math.max(20, r.height) + 'px';
        const cfg = state.layouts[w.sel] || { dx: 0, dy: 0, scale: 1, locked: false };
        const lockTxt = cfg.locked ? '[LOCKED] ' : '';
        badge.textContent = `${lockTxt}${w.label} (${Math.round(cfg.dx || 0)}, ${Math.round(cfg.dy || 0)} | ${((cfg.scale || 1) * 100).toFixed(0)}%)`;
      };

      const badge = document.createElement('div');
      badge.className = 'n1s-badge';
      h.appendChild(badge);
      syncBox();

      // Safe drag: requires moving >= DRAG_THRESHOLD_PX before any change happens (prevents tap drift!)
      h.addEventListener('mousedown', (ev) => {
        if (ev.button !== 0) return;
        const cur = state.layouts[w.sel] || { dx: 0, dy: 0, scale: 1, label: w.label, locked: false };
        if (cur.locked) return;
        ev.preventDefault();
        ev.stopPropagation();
        const startX = ev.clientX;
        const startY = ev.clientY;
        const origDx = cur.dx || 0;
        const origDy = cur.dy || 0;
        let started = false;

        const onMove = (mv) => {
          const rawDx = mv.clientX - startX;
          const rawDy = mv.clientY - startY;
          if (!started) {
            if (Math.hypot(rawDx, rawDy) < DRAG_THRESHOLD_PX) return;
            started = true;
            pushUndo();
            h.classList.add('dragging');
          }
          let nx = origDx + rawDx;
          let ny = origDy + rawDy;
          if (mv.shiftKey && state.gridSnap > 1) {
            nx = Math.round(nx / state.gridSnap) * state.gridSnap;
            ny = Math.round(ny / state.gridSnap) * state.gridSnap;
          }
          state.layouts[w.sel] = {
            dx: Math.round(nx),
            dy: Math.round(ny),
            scale: cur.scale || 1,
            label: cur.label || w.label,
            custom: !!cur.custom,
            locked: false,
          };
          applyLayouts();
          syncBox();
        };
        const onUp = () => {
          h.classList.remove('dragging');
          window.removeEventListener('mousemove', onMove, true);
          window.removeEventListener('mouseup', onUp, true);
          if (started) {
            saveState();
            renderPanelBody();
          }
        };
        window.addEventListener('mousemove', onMove, true);
        window.addEventListener('mouseup', onUp, true);
      });

      // Mouse wheel to scale (ignored when locked)
      h.addEventListener('wheel', (ev) => {
        const cur = state.layouts[w.sel] || { dx: 0, dy: 0, scale: 1, label: w.label, locked: false };
        if (cur.locked) return;
        ev.preventDefault();
        ev.stopPropagation();
        pushUndo();
        const step = ev.deltaY < 0 ? 0.05 : -0.05;
        const nextScale = Math.min(2.0, Math.max(0.5, +((cur.scale || 1) + step).toFixed(2)));
        state.layouts[w.sel] = {
          dx: cur.dx || 0,
          dy: cur.dy || 0,
          scale: nextScale,
          label: cur.label || w.label,
          custom: !!cur.custom,
          locked: false,
        };
        applyLayouts();
        saveState();
        syncBox();
        renderPanelBody();
      }, { passive: false });

      // Right-click handle to reset single element (ignored when locked)
      h.addEventListener('contextmenu', (ev) => {
        ev.preventDefault();
        ev.stopPropagation();
        const cur = state.layouts[w.sel];
        if (cur && !cur.locked) {
          pushUndo();
          cur.dx = 0;
          cur.dy = 0;
          cur.scale = 1;
          applyLayouts();
          saveState();
          syncBox();
          renderPanelBody();
        }
      });

      overlayEl.appendChild(h);
    }
  }

  // Click-to-Pick: user explicitly picks a visible widget from any mod
  let hoveredPickEl = null;
  function findPickContainer(rawEl) {
    let cur = rawEl;
    let best = null;
    while (cur && cur.nodeType === 1 && cur !== document.body && cur !== document.documentElement) {
      if (!isExcludedEl(cur)) {
        const cs = getComputedStyle(cur);
        if (cs.position === 'fixed' || cs.position === 'absolute') best = cur;
      }
      cur = cur.parentElement;
    }
    if (best) return best;
    return !isExcludedEl(rawEl) ? rawEl : null;
  }

  function onPickMove(ev) {
    if (!pickingMode) return;
    const raw = document.elementFromPoint(ev.clientX, ev.clientY);
    const target = findPickContainer(raw);
    hoveredPickEl = target;
    if (!pickBoxEl) return;
    if (!target) {
      pickBoxEl.style.display = 'none';
      return;
    }
    const r = target.getBoundingClientRect();
    const sel = buildStableSelector(target) || target.tagName.toLowerCase();
    pickBoxEl.style.display = 'block';
    pickBoxEl.style.left = r.left + 'px';
    pickBoxEl.style.top = r.top + 'px';
    pickBoxEl.style.width = r.width + 'px';
    pickBoxEl.style.height = r.height + 'px';
    pickBoxEl.firstChild.textContent = `Click to register: ${sel}`;
  }

  function onPickClick(ev) {
    if (!pickingMode) return;
    if (isStudioEl(ev.target)) return;
    ev.preventDefault();
    ev.stopImmediatePropagation();
    const target = hoveredPickEl || findPickContainer(ev.target);
    if (target) {
      const sel = buildStableSelector(target);
      if (sel && !state.layouts[sel]) {
        pushUndo();
        state.layouts[sel] = { dx: 0, dy: 0, scale: 1, label: guessLabel(target, sel), custom: true, locked: false };
        saveState();
      }
    }
    stopPicker();
  }

  function startPicker() {
    pickingMode = true;
    clearOverlay();
    if (!pickBoxEl || !pickBoxEl.isConnected) {
      pickBoxEl = document.createElement('div');
      pickBoxEl.id = 'n1-studio-pick-box';
      pickBoxEl.innerHTML = '<div class="tag"></div>';
      document.body.appendChild(pickBoxEl);
    }
    window.addEventListener('mousemove', onPickMove, true);
    window.addEventListener('click', onPickClick, true);
    renderPanelBody();
  }

  function stopPicker() {
    pickingMode = false;
    hoveredPickEl = null;
    window.removeEventListener('mousemove', onPickMove, true);
    window.removeEventListener('click', onPickClick, true);
    if (pickBoxEl) pickBoxEl.style.display = 'none';
    renderPanelBody();
    renderDragHandles();
  }

  const KEYBIND_PRESETS = [
    { label: 'Scoreboard (Tab)', to: { code: 'Tab', key: 'Tab', keyCode: 9, alt: false, ctrl: false, shift: false, meta: false } },
    { label: 'Always 3P Cycle (Shift+V)', to: { code: 'KeyV', key: 'V', keyCode: 86, alt: false, ctrl: false, shift: true, meta: false } },
    { label: 'Handy Panel (Shift+H)', to: { code: 'KeyH', key: 'H', keyCode: 72, alt: false, ctrl: false, shift: true, meta: false } },
  ];

  function renderLayoutTab(body) {
    const bar = document.createElement('div');
    bar.className = 'n1s-bar';

    const pickBtn = document.createElement('button');
    pickBtn.className = 'n1s-btn ' + (pickingMode ? 'recording' : 'primary');
    pickBtn.textContent = pickingMode ? 'Picking... (Esc)' : '+ Pick UI';
    pickBtn.title = 'Click any visible widget on screen to register it safely';
    pickBtn.onclick = () => (pickingMode ? stopPicker() : startPicker());
    bar.appendChild(pickBtn);

    const capBtn = document.createElement('button');
    capBtn.className = 'n1s-btn accent';
    capBtn.textContent = 'Capture Key UI (3s)';
    capBtn.title = 'Hides Studio for 3s so you can hold/press a key (Tab, G, etc.) and auto-capture the UI that appears';
    capBtn.onclick = () => startCaptureAppearingUI();
    bar.appendChild(capBtn);

    const revBtn = document.createElement('button');
    revBtn.className = 'n1s-btn ' + (revealHidden ? 'primary' : '');
    revBtn.textContent = revealHidden ? 'Hidden: Shown' : 'Reveal Hidden';
    revBtn.onclick = () => {
      setRevealHidden(!revealHidden);
      renderPanelBody();
      renderDragHandles();
    };
    bar.appendChild(revBtn);

    const undoBtn = document.createElement('button');
    undoBtn.className = 'n1s-btn';
    undoBtn.textContent = 'Undo';
    undoBtn.disabled = undoStack.length === 0;
    undoBtn.style.opacity = undoStack.length ? '1' : '0.45';
    undoBtn.onclick = () => {
      if (popUndo()) { renderPanelBody(); renderDragHandles(); }
    };
    bar.appendChild(undoBtn);

    const resetAllBtn = document.createElement('button');
    resetAllBtn.className = 'n1s-btn danger';
    resetAllBtn.textContent = 'Reset All';
    resetAllBtn.onclick = () => {
      pushUndo();
      for (const cfg of Object.values(state.layouts)) {
        if (!cfg.locked) { cfg.dx = 0; cfg.dy = 0; cfg.scale = 1; }
      }
      applyLayouts();
      saveState();
      renderPanelBody();
      renderDragHandles();
    };
    bar.appendChild(resetAllBtn);
    body.appendChild(bar);

    const tip = document.createElement('div');
    tip.className = 'n1s-muted';
    tip.textContent = 'Safe drag (6px threshold, Shift=snap, Wheel=scale). Use "Capture Key UI (3s)" for Tab/hold-key panels or type X/Y below.';
    body.appendChild(tip);

    // Show newly captured key-triggered UI candidates if any
    if (captureCandidates.length) {
      const hdr = document.createElement('div');
      hdr.style.fontSize = '11px';
      hdr.style.color = '#fbcfe8';
      hdr.style.fontWeight = '700';
      hdr.textContent = `Captured appearing UI (${captureCandidates.length}) — click Add to register:`;
      body.appendChild(hdr);
      for (const c of captureCandidates) {
        const crow = document.createElement('div');
        crow.className = 'n1s-row cand';
        const cinfo = document.createElement('div');
        cinfo.style.flex = '1';
        cinfo.style.minWidth = '0';
        cinfo.innerHTML = `<div style="font-weight:600">${c.label}</div><div class="n1s-sub">${c.sel}</div>`;
        crow.appendChild(cinfo);
        const add = document.createElement('button');
        add.className = 'n1s-btn accent';
        add.textContent = state.layouts[c.sel] ? 'Added' : '+ Add';
        add.disabled = !!state.layouts[c.sel];
        add.onclick = () => {
          pushUndo();
          state.layouts[c.sel] = { dx: 0, dy: 0, scale: 1, label: c.label, custom: true, locked: false };
          saveState();
          renderPanelBody();
          renderDragHandles();
        };
        crow.appendChild(add);
        body.appendChild(crow);
      }
    }

    const widgets = listRegisteredWidgets();
    if (!widgets.length) {
      const empty = document.createElement('div');
      empty.className = 'n1s-muted';
      empty.textContent = 'No registered HUDs on this screen yet. Click "+ Pick UI" or "Capture Key UI (3s)" to add any mod HUD.';
      body.appendChild(empty);
      return;
    }

    for (const w of widgets) {
      const cfg = state.layouts[w.sel] || { dx: 0, dy: 0, scale: 1, locked: false };
      const card = document.createElement('div');
      card.className = 'n1s-row';
      card.style.flexDirection = 'column';
      card.style.alignItems = 'stretch';

      const top = document.createElement('div');
      top.style.display = 'flex';
      top.style.alignItems = 'center';
      top.style.gap = '6px';

      const info = document.createElement('div');
      info.style.minWidth = '0';
      info.style.flex = '1';
      const title = document.createElement('div');
      title.style.fontWeight = '600';
      title.style.overflow = 'hidden';
      title.style.textOverflow = 'ellipsis';
      title.style.whiteSpace = 'nowrap';
      title.textContent = `${w.label}${w.visible ? '' : ' (hidden)'}`;
      const sub = document.createElement('div');
      sub.className = 'n1s-sub';
      sub.textContent = w.sel;
      info.appendChild(title);
      info.appendChild(sub);
      top.appendChild(info);

      const lockBtn = document.createElement('button');
      lockBtn.className = 'n1s-btn ' + (cfg.locked ? 'primary' : '');
      lockBtn.textContent = cfg.locked ? 'Locked' : 'Lock';
      lockBtn.title = 'Prevent accidental dragging or resetting';
      lockBtn.onclick = () => {
        const cur = state.layouts[w.sel] || { dx: 0, dy: 0, scale: 1, label: w.label, custom: false, locked: false };
        cur.locked = !cur.locked;
        state.layouts[w.sel] = cur;
        saveState();
        renderPanelBody();
        renderDragHandles();
      };
      top.appendChild(lockBtn);

      const rst = document.createElement('button');
      rst.className = 'n1s-btn';
      rst.textContent = 'Reset';
      rst.disabled = !!cfg.locked;
      rst.onclick = () => {
        if (!state.layouts[w.sel] || state.layouts[w.sel].locked) return;
        pushUndo();
        state.layouts[w.sel].dx = 0;
        state.layouts[w.sel].dy = 0;
        state.layouts[w.sel].scale = 1;
        applyLayouts();
        saveState();
        renderPanelBody();
        renderDragHandles();
      };
      top.appendChild(rst);

      if (state.layouts[w.sel] && state.layouts[w.sel].custom) {
        const del = document.createElement('button');
        del.className = 'n1s-btn danger';
        del.textContent = 'x';
        del.title = 'Unregister element';
        del.onclick = () => {
          pushUndo();
          delete state.layouts[w.sel];
          applyLayouts();
          saveState();
          renderPanelBody();
          renderDragHandles();
        };
        top.appendChild(del);
      }
      card.appendChild(top);

      // Direct numeric X / Y / Scale controls (super handy for key-only UIs or exact alignment)
      const nums = document.createElement('div');
      nums.style.display = 'flex';
      nums.style.alignItems = 'center';
      nums.style.gap = '6px';
      nums.style.fontSize = '10px';
      nums.style.color = '#94a3b8';

      const makeNum = (lblText, val, onChange, step) => {
        const wrap = document.createElement('label');
        wrap.style.display = 'inline-flex';
        wrap.style.alignItems = 'center';
        wrap.style.gap = '3px';
        wrap.textContent = lblText;
        const inp = document.createElement('input');
        inp.type = 'number';
        inp.step = String(step);
        inp.className = 'n1s-num';
        inp.value = String(val);
        inp.disabled = !!cfg.locked;
        inp.onchange = () => {
          const v = parseFloat(inp.value);
          if (!Number.isFinite(v)) return;
          pushUndo();
          const cur = state.layouts[w.sel] || { dx: 0, dy: 0, scale: 1, label: w.label, custom: false, locked: false };
          onChange(cur, v);
          state.layouts[w.sel] = cur;
          applyLayouts();
          saveState();
          renderDragHandles();
        };
        wrap.appendChild(inp);
        return wrap;
      };

      nums.appendChild(makeNum('X', Math.round(cfg.dx || 0), (c, v) => { c.dx = Math.round(v); }, 4));
      nums.appendChild(makeNum('Y', Math.round(cfg.dy || 0), (c, v) => { c.dy = Math.round(v); }, 4));
      nums.appendChild(makeNum('Scale%', Math.round((cfg.scale || 1) * 100), (c, v) => { c.scale = Math.min(2, Math.max(0.5, +(v / 100).toFixed(2))); }, 5));
      card.appendChild(nums);

      body.appendChild(card);
    }
  }

  function renderKeysTab(body) {
    const bar = document.createElement('div');
    bar.className = 'n1s-bar';

    const addBtn = document.createElement('button');
    addBtn.className = 'n1s-btn primary';
    addBtn.textContent = '+ Custom Rule';
    addBtn.onclick = () => {
      state.keybinds.push({
        id: 'kb_' + Math.random().toString(36).slice(2, 8),
        label: 'Custom Keybind',
        enabled: true,
        blockOriginal: true,
        from: null,
        to: null,
      });
      saveState();
      renderPanelBody();
    };
    bar.appendChild(addBtn);

    const sel = document.createElement('select');
    sel.className = 'n1s-btn';
    sel.style.maxWidth = '210px';
    const opt0 = document.createElement('option');
    opt0.value = '';
    opt0.textContent = '+ Quick Preset...';
    sel.appendChild(opt0);
    KEYBIND_PRESETS.forEach((p, idx) => {
      const o = document.createElement('option');
      o.value = String(idx);
      o.textContent = p.label;
      sel.appendChild(o);
    });
    sel.onchange = () => {
      const idx = parseInt(sel.value, 10);
      if (!Number.isFinite(idx) || !KEYBIND_PRESETS[idx]) return;
      const p = KEYBIND_PRESETS[idx];
      state.keybinds.push({
        id: 'kb_' + Math.random().toString(36).slice(2, 8),
        label: p.label,
        enabled: true,
        blockOriginal: true,
        from: null,
        to: structuredClone(p.to),
      });
      saveState();
      renderPanelBody();
    };
    bar.appendChild(sel);
    body.appendChild(bar);

    const tip = document.createElement('div');
    tip.className = 'n1s-muted';
    tip.textContent = IS_MAC
      ? 'Mac: Alt = Option (⌥), Ctrl = Control (⌃). Maps [Your Key] -> [Original Mod Key] at the event layer (skipped while typing in chat).'
      : 'Maps [Your Key] -> [Original Mod Key] at the browser event layer (works on any mod, skipped while typing in chat).';
    body.appendChild(tip);

    const sigCounts = new Map();
    for (const r of state.keybinds) {
      if (!r.enabled || !r.from || !r.from.code) continue;
      const sg = specSignature(r.from);
      sigCounts.set(sg, (sigCounts.get(sg) || 0) + 1);
    }

    if (!state.keybinds.length) {
      const empty = document.createElement('div');
      empty.className = 'n1s-muted';
      empty.textContent = 'No keybind rules yet. Pick a preset or click "+ Custom Rule" to remap any mod hotkey.';
      body.appendChild(empty);
      return;
    }

    for (const r of state.keybinds) {
      const conflict = r.enabled && r.from && r.from.code && (sigCounts.get(specSignature(r.from)) || 0) > 1;
      const card = document.createElement('div');
      card.className = 'n1s-row' + (conflict ? ' conflict' : '');
      card.style.flexDirection = 'column';
      card.style.alignItems = 'stretch';

      const top = document.createElement('div');
      top.style.display = 'flex';
      top.style.alignItems = 'center';
      top.style.gap = '6px';

      const chk = document.createElement('input');
      chk.type = 'checkbox';
      chk.checked = !!r.enabled;
      chk.onchange = () => { r.enabled = chk.checked; saveState(); renderPanelBody(); };
      top.appendChild(chk);

      const lbl = document.createElement('input');
      lbl.className = 'n1s-input';
      lbl.value = r.label || '';
      lbl.placeholder = 'Rule name';
      lbl.onchange = () => { r.label = lbl.value.trim() || 'Custom Keybind'; saveState(); };
      top.appendChild(lbl);

      const del = document.createElement('button');
      del.className = 'n1s-btn danger';
      del.textContent = 'x';
      del.onclick = () => {
        state.keybinds = state.keybinds.filter((x) => x.id !== r.id);
        saveState();
        renderPanelBody();
      };
      top.appendChild(del);
      card.appendChild(top);

      const mid = document.createElement('div');
      mid.style.display = 'flex';
      mid.style.alignItems = 'center';
      mid.style.gap = '6px';
      mid.style.flexWrap = 'wrap';

      const makeRecorder = (field, prefix) => {
        const btn = document.createElement('button');
        btn.className = 'n1s-btn';
        btn.innerHTML = `${prefix}: <span class="n1s-kbd">${formatSpec(r[field])}</span>`;
        btn.onclick = () => {
          btn.className = 'n1s-btn recording';
          btn.textContent = 'Press key... (Esc cancel)';
          recorderCallback = (spec) => {
            if (spec) r[field] = spec;
            saveState();
            renderPanelBody();
          };
        };
        return btn;
      };

      mid.appendChild(makeRecorder('from', 'Press'));
      const arr = document.createElement('span');
      arr.className = 'n1s-muted';
      arr.textContent = '->';
      mid.appendChild(arr);
      mid.appendChild(makeRecorder('to', 'Sends'));

      const blk = document.createElement('label');
      blk.className = 'n1s-muted';
      blk.style.display = 'inline-flex';
      blk.style.alignItems = 'center';
      blk.style.gap = '4px';
      blk.style.marginLeft = 'auto';
      const bchk = document.createElement('input');
      bchk.type = 'checkbox';
      bchk.checked = !!r.blockOriginal;
      bchk.onchange = () => { r.blockOriginal = bchk.checked; saveState(); };
      blk.appendChild(bchk);
      blk.appendChild(document.createTextNode('Block old'));
      mid.appendChild(blk);

      card.appendChild(mid);

      if (conflict) {
        const warn = document.createElement('div');
        warn.style.color = '#fde047';
        warn.style.fontSize = '10px';
        warn.textContent = 'Warning: another active rule uses the same trigger key.';
        card.appendChild(warn);
      }

      body.appendChild(card);
    }
  }

  function renderBackupTab(body) {
    const fabRow = document.createElement('label');
    fabRow.className = 'n1s-row';
    fabRow.style.cursor = 'pointer';
    const fabChk = document.createElement('input');
    fabChk.type = 'checkbox';
    fabChk.checked = !!state.showFab;
    fabChk.onchange = () => { state.showFab = fabChk.checked; saveState(); ensureFab(); };
    fabRow.appendChild(document.createTextNode('Show corner "MOD STUDIO" button (Alt+U / Ctrl+Shift+U always works)'));
    fabRow.appendChild(fabChk);
    body.appendChild(fabRow);

    const ta = document.createElement('textarea');
    ta.className = 'n1s-input';
    ta.rows = 8;
    ta.value = JSON.stringify(state, null, 2);
    body.appendChild(ta);

    const bar = document.createElement('div');
    bar.className = 'n1s-bar';

    const copyBtn = document.createElement('button');
    copyBtn.className = 'n1s-btn primary';
    copyBtn.textContent = 'Copy JSON';
    copyBtn.onclick = () => {
      ta.select();
      try { navigator.clipboard.writeText(ta.value); copyBtn.textContent = 'Copied!'; } catch (e) {}
      setTimeout(() => { copyBtn.textContent = 'Copy JSON'; }, 1200);
    };
    bar.appendChild(copyBtn);

    const impBtn = document.createElement('button');
    impBtn.className = 'n1s-btn';
    impBtn.textContent = 'Import JSON';
    impBtn.onclick = () => {
      try {
        const parsed = JSON.parse(ta.value);
        if (!parsed || typeof parsed !== 'object') throw new Error('bad json');
        pushUndo();
        state = {
          layouts: parsed.layouts && typeof parsed.layouts === 'object' ? parsed.layouts : {},
          keybinds: Array.isArray(parsed.keybinds) ? parsed.keybinds : [],
          showFab: typeof parsed.showFab === 'boolean' ? parsed.showFab : true,
          gridSnap: Number.isFinite(parsed.gridSnap) ? parsed.gridSnap : 8,
        };
        saveState();
        applyLayouts();
        ensureFab();
        renderPanelBody();
        impBtn.textContent = 'Imported!';
        setTimeout(() => { impBtn.textContent = 'Import JSON'; }, 1200);
      } catch (e) {
        impBtn.textContent = 'Invalid JSON';
        setTimeout(() => { impBtn.textContent = 'Import JSON'; }, 1500);
      }
    };
    bar.appendChild(impBtn);

    const wipeBtn = document.createElement('button');
    wipeBtn.className = 'n1s-btn danger';
    wipeBtn.textContent = 'Factory Reset';
    wipeBtn.onclick = () => {
      pushUndo();
      state = structuredClone(DEFAULT_STATE);
      saveState();
      applyLayouts();
      ensureFab();
      renderPanelBody();
      renderDragHandles();
    };
    bar.appendChild(wipeBtn);

    body.appendChild(bar);
  }

  function renderPanelBody() {
    if (!rootEl) return;
    const body = rootEl.querySelector('.n1s-body');
    if (!body) return;
    body.innerHTML = '';
    for (const tabBtn of rootEl.querySelectorAll('.n1s-tab')) {
      tabBtn.classList.toggle('active', tabBtn.dataset.tab === activeTab);
    }
    if (activeTab === 'layout') renderLayoutTab(body);
    else if (activeTab === 'keys') renderKeysTab(body);
    else renderBackupTab(body);
  }

  function buildPanel() {
    ensureStudioStyle();
    rootEl = document.createElement('div');
    rootEl.id = 'n1-studio-root';
    const subHint = IS_MAC ? 'Option+U / Ctrl+Shift+U | HUD & Keybinds' : 'Alt+U / Ctrl+Shift+U | HUD & Keybinds';
    rootEl.innerHTML = `
      <div class="n1s-hdr">
        <div>
          <div class="n1s-title">N1 Mod Studio</div>
          <div class="n1s-sub">${subHint}</div>
        </div>
        <button class="n1s-btn" type="button" data-close="1">Close</button>
      </div>
      <div class="n1s-tabs">
        <button class="n1s-tab" type="button" data-tab="layout">HUD Layout</button>
        <button class="n1s-tab" type="button" data-tab="keys">Keybinds</button>
        <button class="n1s-tab" type="button" data-tab="backup">Settings / JSON</button>
      </div>
      <div class="n1s-body"></div>
    `;

    rootEl.querySelector('[data-close]').onclick = () => closeStudio();
    for (const btn of rootEl.querySelectorAll('.n1s-tab')) {
      btn.onclick = () => {
        if (pickingMode) stopPicker();
        activeTab = btn.dataset.tab;
        renderPanelBody();
        renderDragHandles();
      };
    }

    const hdr = rootEl.querySelector('.n1s-hdr');
    hdr.addEventListener('mousedown', (ev) => {
      if (ev.target.closest('button')) return;
      ev.preventDefault();
      const rect = rootEl.getBoundingClientRect();
      const ox = ev.clientX - rect.left;
      const oy = ev.clientY - rect.top;
      const onMove = (mv) => {
        rootEl.style.left = Math.max(0, Math.min(window.innerWidth - 120, mv.clientX - ox)) + 'px';
        rootEl.style.top = Math.max(0, Math.min(window.innerHeight - 60, mv.clientY - oy)) + 'px';
        rootEl.style.right = 'auto';
      };
      const onUp = () => {
        window.removeEventListener('mousemove', onMove, true);
        window.removeEventListener('mouseup', onUp, true);
      };
      window.addEventListener('mousemove', onMove, true);
      window.addEventListener('mouseup', onUp, true);
    });

    document.body.appendChild(rootEl);
  }

  function openStudio() {
    if (!document.body) return;
    studioOpen = true;
    if (document.pointerLockElement && document.exitPointerLock) {
      try { document.exitPointerLock(); } catch (e) {}
    }
    if (!rootEl || !rootEl.isConnected) buildPanel();
    rootEl.style.display = 'flex';
    renderPanelBody();
    renderDragHandles();
  }

  function closeStudio() {
    studioOpen = false;
    recorderCallback = null;
    if (captureTimer) cancelCapture();
    if (pickingMode) stopPicker();
    if (revealHidden) setRevealHidden(false);
    clearOverlay();
    if (rootEl) rootEl.style.display = 'none';
  }

  function toggleStudio() {
    if (studioOpen) closeStudio();
    else openStudio();
  }

  applyLayouts();
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => { applyLayouts(); ensureFab(); }, { once: true });
  } else {
    ensureFab();
  }
  window.addEventListener('resize', () => { if (studioOpen) renderDragHandles(); });

  window.__N1_MOD_STUDIO__ = {
    open: openStudio,
    close: closeStudio,
    toggle: toggleStudio,
    applyLayouts,
    get state() { return state; },
  };
})();
