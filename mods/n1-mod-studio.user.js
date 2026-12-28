// ==UserScript==
// @name         N1 Mod Studio (HUD Layout & Keybind Remapper)
// @namespace    shellne.n1.mod-studio
// @version      1.2.0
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
@font-face{
  font-family:'N1RawBrush';font-style:normal;font-weight:400;font-display:swap;
  src:url(data:font/woff;base64,d09GRgABAAAAAC/8AAoAAAAAQcAAAQAAAAAAAAAAAAAAAAAAAAAAAAAAAABPUy8yAAABZAAAAC0AAABgRSBE4GNtYXAAAAJQAAAAXwAAAHYDPAKKZ2x5ZgAAA0AAACshAAA7BI4DsXJoZWFkAAAA9AAAADYAAAA2MInL3WhoZWEAAAEsAAAAIAAAACQGGQKfaG10eAAAAZQAAAC8AAABHJEEBxxsb2NhAAACsAAAAJAAAACQJvY2CG1heHAAAAFMAAAAGAAAACAAUgB1bmFtZQAALmQAAAC6AAABZbUVZStwb3N0AAAvIAAAANwAAAGo9zU6LwABAAAAAQAAwmSWDF8PPPUAAQPoAAAAAOdXxCIAAAAA51fEIgAW/9MCrwLmAAAAAwACAAAAAAAAeJxjYGRgYA76n8XAwHSRQYxBhmk9A1AEBbgDAFrZA754nGNgZGBgcGcoZuBiAAEmBjQAABP/AMh4nGNgZuJmnMDAysDCQBgwI3PsgQBIKTBsZw76nwWULGDYgqZegYEBAL5nBYYAAAB4nC3PIWtCURiH8f970TUXj3dwtRywyK0iGIZhcFfMBothGDQsWkT8FH6GwWDDuGywCloUhJUhhpvEpvjATvjxvOflHC7XzpLFUvSiJOqggim66IfzUImt6AxZ2C3QQgNFPGOAAuZo4hU/eOP9la6RMn/Sd5SRhO+U8Ija/87+5CzHUo57zi64hfMDndCYHsOuTQ/Y4Ru/7CL6Ret0jxNzBmP+oD05bVVVrtS8vG3ko7Ge+AdvI/k7f1gnknicTYwxDkBgGEPfj8EoYjIxi7AyEeIQNo7hCC5kNriNO3waMWjSNnlNCniALydK93bAqo6JRDxyCioaWmY2DjNtmVhJLdazfCwFuwnttMt2PcXvx1+OiYGO8QFduhG8AAAAAAAAAAB6ARIBlwIFAmsC3QNtBB0EdgUBBWYFswZUBr8HTgetCGII6wlfCcwKKQqiCxwLgwvrDI8M8Q1GDbEOFw5mDssPUA+tEEQQpBEUEacSKBKUEvITVRPhFIgU2hVfFcAWChamFwwXlRfxGJ8ZJRmTGfsaUxrHGz4bmhwBHJ8cuxzWHQcdFh0oHVUdgniclXsJlBxXdXbXq3pL7dVVXUtXL9Vr9Tbd0+rpZRbNaDQz2keStdmyLFuWZRnvxjbe8JJgjA0GTPgNCQRIDGHxCfyB+EAgwG8IIUDCkoBDDiGcsISEQBIICSEhHLf/+3pGNhhDyNH0OtU9dd+997vf9+pTgiSyT/0QldGXE/3EbGJrYjmxltiTSAh5ZPsj6vqEUM+nKZ/Gcc3zaLlG45ohlvjDKI7hpzYc2iN/5DmjGqFwq/HHIb/BnXCnlbEMaVd1zu5hC1ezWPYptpGaVY3arakVxVLTst/JqsiSbXz7I8S3tAhThEWMbjumVc4biT1d7YgN9EVTy4y/jkVKqSpTrGr1z4rundLCpYtdw/+XvPqYqhPduA/rBrV0WhLuJnqGPvn3JJ3WKyj3qPWmtfydyrWydo18OMES2UQCTaFvJmYSo8RCYhvEvDdxfuL0JO6UwWOgEEltVKoNRwRu8XDY5w+E1Aa1/hLKiykieKN4xhuVRhQWyoPjRjxiMrMkjjrIQA6s1hKCBSLCW/ZOpfTk6o6jB5cVHWdFvUNpSp8qr+szoau4erbB8nbkz959YnZXrVgcP+7vd10lbVdsZv+7X7vogUWmYIW58ew1SymxtXe4wiIX+dnTs0r20EHhvXF3rlUMF1uNyBQRphSZaaJgU1Gw6l11jZu3PynaomtjbarLRL+4bWp5XMRFhExbx3qElLgyy3bo9goNlwcRDRVsU6FnF69Xds9nddFOEL5ewo9hvUaJ+cRS4mDiSOICeIfW+hCyIXmev4RmCF8Hf0RScGegUkfqL+EeX05UgtqowtqMaI3OwO88AsfDS6iU0XBAhFc7mRjhem/nwBFVa/aFt5BMXe8qOOe6LHdm9wX5we6CpTvLBxdmC72lAjOCgKlVNH5pgByVYJWJ2FJFhlk1hzI5R1TsTEb4Anaty1o46F1x99kTBUc972yrKbYDFOasQPSumy3rcbO6NH/za2+fr6rlajizYyYcf7aMb9mnN8+KRkbNK/nuNOnePK83247CjJJa2Kyci2El8olSIk40E51ELzGE+knMjEaEQskMoHpiZ9IXeSllYOiN2rkb7Y1KvDdGcHNSCJZB6ohvqaJRFdu53PxpvJbr4W1X3HZNuxTp0eCe8++6AEM4YgldjxzxVv0q5asmUiFe9WDfErddslIycbSy3VZdbIsmw1F1m/AJcStftq3N6cu2jeYWr5nfdjnTGcKBUmc2Hp1wplVVtZ1A2Ncb/+gKt7q+azQ9Xa+5CTSJbQix8Y5IQHlTOpz0/9Cn1KczBoKn8A71vZFPfQN1xMFwGC8hgILaEvKGPZ8IsArC58srF4gZ51/VInno6FAsrq2lP5b3jLPvmNsui6MMfvnF7J/WVzKe52QcsdgqiEzP9DPrrz5T9sZdLKroA0xMQ5Bb2Z0kqRoqq7j95MtxxmIqJoyQBmO7ijiv9nTja2WW+q2tlhwYasA85jz5RXEtTiTESSyLEMtSYjWxE6JxZ6jX812IBtIEMRB/OAOvNt7hUSJaK0OEMSDbELJVG21g24iHLPDOdqgnfL2BqFE4g3EjiZX37Y/QrdsK2kxUgaZBr2l3MGLIwRRrmql4BSW3M+dUneiA23nskvT4xTLG8ncKGfQExpJJkxhjhHEcvNhyKMAa9jSMFanhjX8gh44X4hLF0Q2/mjGiwmtpqZtMRWaB0ic/4E0FivBNhDZinHTlOnTkKXjOQTmGhsQ+nPSAlCAKSFCP50qkozKh8PsacXmEcBTqSByfliTepISIkDgO27AYlHoU8IwIvxMaVEMujvrrcRE57q4Tbdeh2fU7shWWpO7IoJJEsQLHaFTDoixtbTcH9YojY1/RxG57V7/rrHmGYWSwPH5CRpphiYojS6g/CivCjxysYe1IYLZPr19xbA53r6CaY7hO4IaGY2hPnKJDezdK0mzgKBRf3VYWAlFzGu3l5ZMONU8s7ypqFT/ubonGJ+tF4TaHJtsOlpdF2nztqez2DdRCe2B9UEJOXJo4m7gmcUMiUe2PRrAANTpyRh4gkc+roezzEuDji/owyyjPPyUpjmUw8WDR+MrFffgUHEthNpRr5RhgHsreHnl8/Hl0BKvpCXzdoHTOQdt75STmaySuaEmti+LyniGsVjgN+caYahQpyMBYo9RSYAkl/q5ERU0K8cM51aQ0STXZwUFQVgz3EO4bjmJoIW48nCsaNBo/LokK+qiMYCjKinJkR2TFmqtoSeEHYjL3t/CFDlVkyE8PuWKAAae1HhRhFi30tEOW4kRiHx/Aliif+JQc3XuqhQKmzb0Jh0UXPig0ZE1Momzyy8mX/WqFJp/8slg2HI06mua4QbOckCb193b0xUQt0UpMA3+AicC5AuDaDIyEEryAdSMdBOgg2jWyARPicAP5Nyrs16em9euWXLbKfJyK4uAVU3bfrWCshwssmEGlbIFY4dsvfoOCmaKKyj7dNC30uKXrxdr4c/frOmMms6OA2WLRZq5pKR8QAph7NTO0IvzkU7ZuN7HrxNnbGscTCQxc55voFPp6YgXm/YHE4QS8KfDMw+Tide9BdgfEH6UMsSMNRy6coj+EoQYwQPKoB5M9nvCeCdr58AqQAtINyF7jNw+OHKHmQGxXcT7TExeXRcAsRVRK3faO2d1VB8aUkguxW4appQNoW65qD+LQ0e9uMWKJ1Y8UCod3f9XFzGKWWhZ1kYkWO09UMRPRX+mYmES0MNOD/Z/cb4cqMa67oFvA5Wb3vL2uSwb7nW6zhE1iXbq7HVjHrr77oyhX11Vdd5qAnOKTf1xSAysc6DfoKtNVi7lWyFhvE/dj6JNBYjGRcKo+xEGH0BvU4XDo+XDn88eOWOMjzkTQEsAHOSWyR3nE14EznycEBGdsY0/B6W/9EPl70FXZG+bw5S2UYelthcGNMIGQblL4AT6TT2a2KyuefgMTFYxNLHzpv8SkTW0gLvVvjr+IzXX8gvbaHLosi/2kOWp271S+i2yxhwrIxLT4aT+ZF66y0356LDIl08Xd9k8gYnkymROjybiCWpx099A3pBLPHjDW4ajn9TxPHMb8zGvQqh989ZF0hNk+Wzyuj9DqHAuVh96cWmOmWLF2u8yM7Bq7SYdc6GxV0R8NMZw1QZANRWUMMVGvLA1dxS5dJxy53/VLtfHxmmnZYd8Oa7WEMlnjX0PfgHm0AvOIVx/nUBcBbp/hszYFCzsisPAjF6CFcsDpA1OKoWkQIXwolWN+1v4oLwF5gvsUL9shrzsCdwN/QrlHG9yiOrlNmCtBF1GFU0KAG50qhLYAa+ytu618cnqwL60rwEQ1RVvvGYruVzN6Xrl+m6fUFS9UivRSIqEytF6TSQOKWB9ohKJQiY2vUBATXmBJyVYHdYWTzM68Ce2059IstTq4dmsZd3/vu9c/CvMs/+XxQ1ksGsjULxFOfphSxVJS1S8UP315MiQaTqe8x0/8BSNBgW0t1suowzQ/SUhPSoVa1jo/oyht2/Pyq8ndmxM9PWEnfA0TArQsnRnGI89A0HYeLAcvS8BkaGIYdvxlDATVHnB0hhkHB6Wgt2cAgDCsi/AdQ3NhVCMVtyxHUihyA1kxIq14sEfrDpWxa2iaoTj1JY86rhcVl2nUMwCDpy1p/BJNMdFn8JHeoGU49EvODjPC+Lp/pmIga9qfv57+9asuu0MJQ0D2xlioZ7EiWsErPi2988+cXfTx8e4FZ0e4NUps1kUK/UUigprdwFGuSbZBjZyY4CnlfTjiURKY1yLEkZxIjRqZ4ZmHR4hvUgUYOLWBqv4I+hUmGCUkBbxc6nO9Jvy7nCQyY4YD48bJtttL0+1bB2mVlBavbBqr2YW0mApVUfUMpqZUrIkqS4sEjy+RvaxY84jwRuBdYsn/gSFnLSvsLfXaSb/YjnoqWlezSdxM3olSe7L3rB8Y9jzQSDPNO1/1oudnvSg1PlnKZvOppG+kvJ3FZGnWwalaG9c+c8vRJfXAevcjRHV63dlrDLS27+Ceore05+zOA0uVbPFYjeM1rMHfQc4riUaineiCPk04hPYhxXAHhA2ahMuymIsyMS8BzZm0ACgz6BTRS9ElsYPIe+oaxcBhuSLKlKb6eScT1C+bmtuxmNe06u6LHmBAYqY1D1jblgWzevFSQ9SD6RXB+5tkThcPoryGU3TLe3PekyI/JvBzGKemtqz0F3csvAFP4fQNIhdeBSEXZH5/YXE5ldQUDJwj+9QTKISz5wphDqp2e2IHcLVjiZsmmSWTkuU6ebQhsiEggNmaGwMiQa4Jr1pRnGR7UONxQY/zlsejIUCDAJTD84cADfAlkGp4PooHgBCDIZdjcVyCY36sZggDYYSI7jomrm1bs4iNSmFoYHZo6+ianmsp2IoKtfVexbUdpZ0TQVj29B5jRMlhMYuZOr4Go0Ep0IVXA+RYWFQKX2dmJuT8odezSWS5US9kTk0vNafRaTZt28FpVxV7Vu3gjbefvmYa+3q0PRAVXbwwh6tTpek9p3Ye2ja/p8R03VbN8WVRoT3vWpWQ6JZFKgz5zrfEm980v3SB4JVC5ubCfvtNojV17aFdKYtFF+pM0V1RrVx49Mih6VR9fWOu/wDtQF+C+bWxxnyuT1Z0c3b58WRsTxY8RWvwalADjjaYiWs9Lus3qAkUkMTlGRdxox5fZGgkb0mscRE/c/2tuIevPjuLDsY4Sq7KaPfdgUN5aSAKIrcYN5gl5xp0NqC40rj/6OKhjpNEZnLu7G8DzR0w5Wta2zGSwUVyrPQu7Cmo0xgJJ3/tftzFt8/38KEijeh2hHf+2iX3SjmcaiOHIUUufCaghuZ9UswBK9da2ygKKrlBqxYOtr5nijoRCoybc57oKN+Kf1NML42cpEfRJjf7BtQe38/ZBSsC6mAA/BYUTh4bOJ5gYxzDgBxNiBigBt+3IEvShhiA98RRzeX0RnjASZVod/+MlX3ZvpwDInDu2ktLOWCWNVehXiCjVs6pANKF5+3oesbUr3RrGjK27z/biTpGOPNEu+TdnENzqOII36MOukR2BzNRctCrtBql4uz2CgLBlPSswJvRYuq0nOzJCNgxUKaG6XZzjbjQOjjfpbQbmLtXxzXZE4X/zOLiCOe8xCZ3uQXi5HlPCGV/oujgVuJsjhN7WoYZAe1DOQWIATUGNY4d8dCJOavvQ12MJjJvhqsAKBkP3QJ8Oc5pURS9siRux0CtM5KLgEgjGiDIA4UMw4tgTr60nTQ1IDO9PwjCN16GcujClyaphT5mYIlvVWE5MKMfD0L2+pcFjqw0xIsHj4haN3lRgKmDlbNvE0IcIJeppqxlkpGrJWFVZ0QqJjYyiDyITNzcpQLMABCALnc9HzTszHA0Y9CO1Ocn7wNdMxDfh5FGoj8cjPjgZ0x0LrQsFXizksGGBa+9wnBnbu6imXJa14dWWXWcjFh2mGHVi6sLMUgBnRnMEp5C9eES2aIUWFl8zY3l3Vb39FU3HnAsK1+f233hjX9uwZFqvnvXA3eWWaH1so99VRyr8CUZdSFIbKA2qk101xA6ciWxm2dmG/LozKTY4OwRoS6fzySOxSGfzw4nNXxrYTjiMUKgcKQ43ODXwM74lhw8F95Hc0UHzSnZWBspYvmGNymGQuWunKE3JbNaI78D9y6rY+ryTUQFMqDMYUOrfESDmqfW8aLmLllIYQ66oREm6W3tvfiYQ9vfGN9scEGmuChpoAWqmclg/Br0gk8sWVJuGWMLxjeNLqXJoD1+vRGCaivKI02pOwCeWoVHnIeIXwcRT0PE8zC993F+koJ4uZDm8fLtU0JKHcTDHeYlZ8S3h3yb99lkuwE00YCLDYgUJAiFVeBzAV1sVaFnskYsO8fu7O8x6yfy3qKhJZUQU0POyVBip5WykQNZftOFSfqQzNm0G8raUkgV1ZMw6HCmzKE+er9hXD0trxsHcPSP4+vL5dLXvlfNuvcI7xSBFFBD0drjv0dfAY2O7a9owsxH3eT4kRDorjtcxKHT7wINv9rA06D0xbvdM5t8bHWiGvieYILPI38YIUPaFAxQjTxourGhwveGISIg35BumFDwXOB55clFRBPhRE3428bSr6AX1cslqm1BVXz+ceWtppTGGoyuNAYG/9DxXLKkpbX0rtdNaeMPTuWSw6SGvkgVvkuWxEFm5S3aE0ecAqrVtHZw6AHpnwwpR4cZcQrkdfnUZ95+SNEcRTRf9vEp/OSfDJV8Zq8pyxMceeq7wt+gf4BnK1w3jBxIG9Rjj29q8akBxByqE/gYaIUyEPVyn+9m8riAhpYhGiCeQz57+RyeIW+X1H+RiUxFkyZlFR1cw1UkqzrV0RqOQBLXJWqoBEkwO0RLl8O1YnlFMiM6t6q+dKTLjaKHzoCoR8CgZP3uW9lOAlQ8BTjxkHRMvk590MuakhqIVg054c7nvbt78AM5eI3Kn1S/sRtwcWOf8t2gdDd07obSuCxxBde7PaBCHo8K1BEFmAQdBIBJSpS/D8jickVE+S5/DHjJi3NYm3RiBw2BYQDcpECviECyqhNSwrc8Nzko3PnwKHyWuLHYUnP1i+77yJsN8QDGqxkvNww7hC2K1q0zSlJxYjVHjt91rZuJ2bs90RIN4/7fEL+XtzKic+DdfxlbhVtnsTK+oSBal6T18gGxLB6qosxR0TqtWqLwVgAqphNdfaMjilBBoJlFhlUCZEcUMWGAegR0s5KJ9bm88llHkZWikv49skVUY9ezvYw+Y+Xd1ngrHLyzzFg5JzqFMiuzRlFxc8wRmcPOobAK/LwKinILTBlAYdBqsHgzQLc9A3cw30DDGMgCHgIbS3nikgR1b0gpDwFpZny/1jJUEdenWp1Wv741rqcDlpmbW9+XDmAKWePDjaTLhNsdhD35+/Xt2zMGCKJ4bphJJoX/RCc93NBHI3vKyrz26EInY4iWU28878FTLzyw3ciwglf/49ucLa3G2nBLt+WMTzm7XnD01Opc2lu6bP3CPXs2YxAeRF8EFl0HFr2FY5PnewgEMd+jmezSAD7xITl0uPIsQbp7MEdGg9E5dSwsyKYpLrUuqCfrShObD+1M7m6DVG+v6kNcS+nJ1tpNqdQcwtCFJpo3k+iPxBRLjX/8r2LapFjH5bqSKfianU6fFmxUp1px+0Pak//hi+nkoDTMro7KS4ApUUJEByaMeY7v2lZ5hcK4g2nON+ZKvCSBtXBGBlQfnuA8aEvsc14zIrxBN/faBfHUq9T6pSEesFn9JrFef+Oxe4O2gw6+73AT5xZKKxm9XcfdevuCxfJypGJvevwYugnr1fIHV60aC5mFV8Xg/SD3EbF1XlQqMy1vumoVon2fv+WUBUmYn1fdVmlHNR+JrDtd2DfY+1V8GyHT+Yt2MDItuqKF15ixyVGE/4CoFie6NY8MUqvFnNFDgwHlH/ZgagPFJBxC+DWmCVkdLCEfuBiQGNEbjkrC8cNbQlGp1G4/MYzElI5DMcraGMZAtP/y4TBkYe3ggpXK4btOWMu3goDBWuueFyzovq7gfe9Qr7AV4W8rw/1TxbnGiYoCA01hjOqWqejUnW0OG3mXMR9ZxekrjiOzFpqWbip2pIu+mbX18PA4EJdScPKAk98R/ht9blJFfI+I0CWJXyAA6gQwwiEk5uI7RQeUlgfwosTDgjkn7JNBkXwouEppUej+TmmnZOCc0WrdP8AeA0ZFqZaRstF9MTaN/3AC9FHkFZX/bpj03QqSUeU+g0lM0kwj85/OQ/exItXEVkx3PpbLuUpFOFlRJmc32fX/emJ14/oFB/DJ1o8/5Ny+FPPqgNOBEpkBdbUk9kEdAocaxoBqQ2+yI/nDwBZV8fytjL3reBVfMd2YDrBbWl05s6dTQj2UDV1Ww6COgu0X7Zk2adge3hzaxGSHCHGp0//UrW4JfRCmMMEhwyV2lmHdH/XXV0fb2xUlADGmB5VeFedy9tS2pVrGtIm6FepNif6upOsuNrPYZptX3L4NNXPuGtMO0I0JYeMSDF9oj/gzw5qXAgSSgLnDSHUmygUKql/zMN++ziOu/mPeO5MLmMCwCOGyU3jP0tpqiSxPbTluMR2DPERMbUTbO6XjOyuhbi8dP1OhuWFJx2pIRLPj6uN/17GNLTs73Y9dndnRsP8IRa4CZaKYTTEUHfRble0n1lAF476N3akpe5sz7B+Pt/qMVWr9y5//unsvtjGaGm9p2lOrOPCbQbTlSpzD58+F2J8eNodTth71s1g5pNt+X6npx9SauWej4v5N+Gf0VxMGzOuMj2GfX9HgFzFEvmUL/6DagNbzIRVv7PBNRB2Mq0peFE7t1qfFnmbm20i5LH2wmt4rJssZDTmmoigakxS9PI3zZgE6wrzjBfZ7t1SxKbyyjpNYeC3oGgalqYiYmtqjZy95B7P3HjKVmXTKmxaBNTavvgFj3FBET/G+gAriVDJtDqupZJLrf6hGCaqR7+vMTnTYvsQhyOOlHIH5pJxcXgc8kDpkwiBglPA9yVGpBqqTDxGxVuOXVCfTle8zT641T1jiyJ8oNy7zRU/4fz5WdEXBgxeuVUzcOLC7PrvFc5UsjldarbJKzOzshWtT+QuBFH68M6g0FMWa1WY7LK9EopJCFaZfOMtQ+m/34r0PknW0oqyLsfjg3Skl3+gWG6KCXlRWcBZFKNz1/F2Dzt4d82mRpey0OLPt6NFGa77TKVZa5WT2ybuYXhT11Ja4HM6QxfX5t7EpjFvKsoKvbKVw9ro1cUdWWTMX0Qou6jffUrRNM7WlnDqHkv8NFd/auPpo8CvHtM8vqvKr8RT0+WhCoaXJZWVhUs18az6ulQws/GWsp5TDu8o7io0yS6GYFfH6/raLh8WZVrFhYjMqN1or8Gp2/PlKd3kx1JN4kWI7Hzdm8iZBL1res9e03//8xqLegiXM4rRusYNXHpoRK4rptuLB8nKvEaWVaH783zia37uFZsUVa71oZofdxq4EdKz31H8Jf4auAGTsP+0qALbwLAvFzzooNg0UeUz5RanaT/sn/jDqmk1JlyIfCAlxkOwravFMcpbpsked2FeQ7ktn7yeObgPUa1IH6AySzu5SotUOaqpyDZWF7YRghRJJkcvvQvbzpHv7ddX5ZFp5rawSTb1BUjWSxjlhG1F9yZD970tvxW4hj27R75tLP4+doPIJtgMYJdBK4QvomkT3aafITmCWF/8izwS/p7VBDWYZ31Z4tmOitmmYkCZ+CXrOMCFcslRNqubs/M7VgaxiH6lwVFKp5JfVlpuUk2pQIo3Qmb7qhVsL2ez431LLySTzTMii+WmnsH+JMkkmycL0iX4SVZfasySLksjxD0/LwQ7hhmK9W8m6/Uop1BE3S4i6J8mSLsuS7By/JjTfgZJJ4NaVhuRkB9XB+Dqoe6SbqqSGSC4kyTycGXWH7TR1ZcmkAgHIPilv3RIo4qQKYD0eRdeDKuJrtG/ilYAqiDk2TZwSXNb9lFPiuYwS3CeRIvx6ALDMp30SBy0vEnGxNd82kaxPP+8yu6jWZRwkbZI+snXvjsXQUK3Bam86bM1kqJpyiRyh8cdd0ZRgRURbRjBlowAhC8mW5wkPSLZ+pCKlWkevPrYeWvLqsUoFxSnkBUYK2Senc2pUKcxsufSey7cU5FzBa803/fFTOXzZNrVyRPVkIxU06lL90i2qaMpUy8mZxGad/BhW4KcdEjCRZ4b/W4cEJxcd8f4IdSLJSqe7h/Fc0JQG5585EWczambqqj1X7pEsxMQsuhiZ6Ix6XP6QjmSQXWxlSu2fN8oBTxqNTDmJLaRTnIn6wj1oJmnTdK9SOzzobOld1B0cpSpFkiMXiYmn95k1WZYtMyV4za9cGS0vTNfqxaIN+MTj+vIks3NPuyPo0+YIzjK4VYC/OGeNqHFw4lX+jDXiJfnRXuRbT2Sk23Z3xOzcnPs7aVs99oruSNpzywH6J8sj37Et38pXMohqq/7yHUfyzviFGBjQHopSFMlzV0qGoso0b08Zt0i+ThSZlihdAMSSG5r64bz/khngdCkgI9Qad9B8YfPcvwbnPsuv8AnujLfhe3jaCPG0D4JuuCBq8c9zQQgPl6TaEUkq2ex120N0ZlBthRHxyV1xCxFkSURSYaQ6GRYsBFZkZZad+NcPpsYfZZLE0CmJacSQJDiqmLrOsEAfYVuRJK3kfNu3HE/KEilz8TWeHob3kGzDsEItQ8jYsyspBurgXG/tTexPnNzwOzxjd6D/W7cD/PyU2eGUp1nIlsKp5SiLLHthfdYiwfIVQY4YJNnRCD9r4H1IIYqEmNSLK61S3mJSiimoHi9M1a15W9M0T2JPEkUzEIPfoamOlxcetSBlO1NafHjb+bu7Uv18oliabaVs+Iua8vvnkY61FURBkLIYkU5U2ZYUUqwinPYBi6jrw61ZJZ8q1Jvh+JFSVpj3jKolsSEilbvPC4bnMOc7sC7c53BJ4jSo/Kv+Z5+D91w+h2fZHPhVx4nLQfxpkwNnJKAXAZSE69hGPtFIMZQ6KuSXOrBGXh0T/rZCEEOaJCmEGIwvHLzLCFIkT7orUFR412KWlErlmWavSS3NYpriSaW7gizMpPH3Cf1thgh8x875tFFQbKYYwtuQEXwIvgqKBwQBaSIbpSTJtpUmlFiAek15zWBWiKZAXyC2/g4WXn+wAilXui+WvKwNn/sRJMxAgfF+4+Zr88QYbylohFiKglIVrpb5ap5GpwG7GokpmHbnXA3PmBrIpqlB4mxzyD0NvFH4jiURjlZr6skdZI6kpGRYSN1aNVt2XpJUr0dSLZQNQkn3Xn7gXpl39G5V19F+XVFzhfFDqkqoTqzQISbKWqA6dfaGf4IQizq0gzQ+ZCkpye4Gl5f5fqP31D8CV7omsbR5Lfko58YTZjzyf76L4RkTw3N7GPgGzsTDIPxFLMVRzmuiq0Rfp7Io5xrxfGcxsvigTPvYzskSTtmSYctmO/Is9SogKWLhkUxmx9YP2RgCMeQciGesE3keyZiI6DIqQ0J0iUbb37Hd8mRJvWhvPSPlKvXVbbYttbeb9XJO0u3ztsYpfdeJK9+MgilZU80KfIU4zufklOFNaZcA8gGSqznDA+69iWyfgdrvJ+YTCWf0jHfBf5Z3Af20d2G46V2YRP+ev1YQMSWHSe7H/hw5i+i4f3KLdLSCfOoOMi+XSwSpGlV0QmRJcg2/kxw5ysVUAWImvOLzyATmAdK09NEfS/o26XQ810WHfckx9U7lVexTMJgg8dAFJNt82EwLbOQ63vgY2S3VJ061c6hWTNSh3n6uZ8H+GcfCG+7Y6WUkus1Ee9U2mu0CIbn9fnuW6Ch/kuihVaCXqgBUKpmT1VcCLGFJEiWiyjJ0FBGVqN9JymZW+LadyhbHbyzouuVNWW6xmFD4OaEquhYYzDaY3Fy3nAc1trGL+D+4Ffiy10rnzAriM2aFiYx5xqsw2pzy1dHTVgXhRzAQKMcLogKJAwgiutlb1NNmrb0tAk6nqExZbmpMdSJfLZ0c2HJRdlyWAclCyjJ8gEhTEBvcJAZQSsaPAq7P6pJRiVFdqBDTvw/NG1tckpybOtHLSfWHP3nylTB/0u8f/2lW1JCunCdU3kSprLNk4dO/e9TwsCK5SeeRfe9LO4zMZEs5FFPVAT7VlJKu6uu7IxYbjhPOmovncvkxyOVoc0/8WR4FY6P6xA2HwqZBYfi0QcEe/aQ/4Tc1xQbSDmBZMSyOmnaKMS1UsjeVAPskI4Q5a5X6NrFsO8wOyRLRpCmtbkjjjylMQyeknc2pimaRP7DmtVCSTn6CIBhVitD/g9sPn6x7gMmlv/qvAKaykbr1dyVhylgnj4wf6lnzXi9MbNSA8Di6OJGDyqxuXn/vQ0WsTnYizjkTJsYE8TmNCZMrOT/jS/gJWwIS3kwNiVKqWQpO+nE8U4/PtPM427+grM35PRdZrowUR6Nykm9ZydQVMR6/hdoBKjpYOIEpFrPOpwLfMNxmvwmZyMbplvBdOTBw2bhS3O9fvby93XRwsb3/ytuvvSRwQmv821nfDy3DVpPOQtbI5nGyWMXFd53Z1ZdXttUfwbLVrE9fQGeXVxazzszS0YWVft7P7uKoC3G/BrJbnnTqNEec0TNuBMjlBl96TjNCbWJGiGPyf4oKlWxKNKb7uepUOumlikeq0/P9tKJEW/ffSIBl1BQHktvsadHBfhmpC7Pffr+ZVtAKSiuSRRu/kba/iGxVY64TYGxVm6OpmfnevVIsuRcjDSEp86+u/5ot/UHScCTgBN5TXxb+GF03yd9o0z+zJ3Eocd0v5UPAk+J82ofwLBtCdeJBAGawmdnnMCE8KnuQZIkirNqmgYuDeR2bKOd5qkTXetMnGrYOoyFcWG5GSSuoBnyiN9WmLskBFgNM5PG7gEhlU6pwmS6JcsaSPk90z9ODsNm0pIyezDRdahbVXLmOErRumqnDSVls6MWVU2cPnahLKTUcpRBTxb2BFFWz9aWDC2tnl7JEzTBj/LZMWO3aej6j6gaOgGKbf4Quva872P0eO/CmqkVvP9KrJ9a2RjTcp1JZTSIW7du5c61uF7dtTOIfCv+ALp/o/dXJ/yL4Rc6DaTSIJ76DX9p2kLj4jNSSLjzWQatFKTRmGVq8KmUBkwIMSGooVyy7LF0i0yki5Us37urtiJMG0szusZcokjJF2IeUmqUZ7jorys19TYbickeo3nGjVJfOdlvSjiwJyQhJ83ccuE4KJKuGfMRY+E6XePajKE2Io1QGBLn5YKpa8Nq9hyvAUFBKOx3YyGIfK9yLXJgihk3QOeb0MPQHd2GsTa76Pu05kJ72HEwsB7/QcSDsspI50lhuGS/fFliI2N2LDmUDoHvFkAAGokUrD+Dlrc7XHa16Tb2gIn24/WgtjDWv+Vgta58OUBd1hEeIhQ4yu90MF5pRpZTLdmDeAwE1bKPWVIokOQj2h9Bt2XqtpNmNoFQMK6vdBiGNlLY4O76J2Uh4e4Bz01Jrg2fAIL9+03s28RlsiKZfbDIYPafJALgiMoG5FkrhO7NoBMOKeZINsxrYbgoFBDqJE2WU6rJDsaEpAPfN16e8Fx9BabTvDtAj6BAMSZgJUlYLn2h75EU3g3ZgZXRw6gGk1I31lERgZBx78LsSCHlQI0zxjNBRDMLkLgzIzVx9BOIRNx1nz7gLIsSNhDN8Y/lZ3gJxJALt4N4C4b0UWfsMXZGRqvqWQTKZ9kJ6en8r56pqR8/JluWLOYuqRikz26uoqp5SqS78X1Rq96W6kgUievup/OJLj59aMQ0jKHUX9576PQODdk/Xr7zxyjzNVm7+ncfHRzXdbsg9dxN7PzfROL2Jl2rtGU8BED5eUYg8y1Jg/zKGgutJkLVQl6WkgtIh+UvuSzHC6swjlxqBUgqX7oqJHUpcxhDCupKm5B9RJOByxt6sYvdBYUCVaSUYgpdX0Ly024sfHz9m8+TZyNCEr3ElmBp/RmArUjCUoNHhe8LziJGKx1/QPJBHWdZRWMkymKTkOZ4Ek/+ZdD3MF56VrZMu+vlOAgjT/+WcBMKP9QhONdAiZu26srWkFddDe0ZTDKg8MgMz5zDLaYFtkVPrBrkd2AaTbI8pfY8wxYZwgCCzLpzZbk07UWfbtO2S95Hxu/P57Ic/VQjsq4TnIVDP5fh76A8ZMBbrA4qA3mwb4y958CrZnpE8q1ULpNQJTaqDgkZX2UfP8aW/h2inJ5MJanDk+z/XQDC5SrNhIOBeznP2AeFxKYI/ovWvQdcVczmiNlEk7d7LHtQkV1J0qehKhLRv35s2curM1l/pjr9bTRttEx1JQjpcb/alyu/vTIaoWFSq7tqN+BOalCZtH1WZkrTPe+cr1uDRufmtTX3cboP0WdJkjgZPfV94JboBnm3/5dwCz2kWGG2aBR6U5E8wzDDSsElltDInFhCMGqKiOSkkNVTkrB04LUZY0FXmzWVzI0kPcbeTuqmj0nLGQQLGFNlhkmpXXs4WuFnAgq6/TdxNT8ovaOmi7Ap6UbC8hfNfU195QyDKKZR7qPz4Vntzxw4tg5rcAaxgf+IwzLATiYsn/xvO+xmrwE84BSZGgZgAvj/bKAD66pcxCoDQvFfqoYqcLu2/4c0PaOJ2jGcb6bYfY9pH+uV9Q7YiJcCPXWT7EX3YRjrStBvvQX+ariBr5eHHCkb2TFeSx+/OIOO8lJpbEXNoLUL+TmQckikWTlOVUhWr8osthGDxJBdRScaciiCZyjLCoBmigtpNy++04I2M7D4sNcS67Zi2r7b0tF0Z3wfLvpCjNBeIZiZPc7SUke00tRClFr86BU2beCxxb8JMJIZ5ZIjQmEviPZ4LmtmOynYaHp38vbITFExHI97kgX+uLZQSfyS8NWEkEva5z6FX8s+ZkVZ2HU2068Jb+efStggyrZDle5Bl0Ps/RjH8tfzk7/E94w7qLyF7YwMZng+Hvx6ZKS0qVyNfg4fyVMHUgmiWu71Sf6dqtXSU0TQ/ky5kVGHVMv18MyVJmSBXM/l5lYWS8C7htdCbCQGPqsKbx/eqwj3C3vryDPw2/dS30An0VcApaNehnyBp4ePWdeNFTUOfw5kn65h/Q+LVwlfQIJGGb4AxP+zxsci3KKE2+jHovlFvNBIuCUQxH0gnjavErBucb1DxMeNVYtqIUOcNkklF9XxFoq83TrqW6B5MSvTDk+gTwjb0TViz8CdWG41Kcc3xkSG9vuEBkYyiuOLrUiZzNoXnz/vV3TKTsfwuO+NNexlZ96Ppin2BhIWv2ON/sbfYkZ34/yceF/wAAAB4nI2MOwrCQBQAJ+YjolgoimUKCxESsngDwTZFinQWKYIGQ4QNMSfRS3hJn2ZB0cZtdnbevAVG3LB4HksYwz368urYZsbUsPPRuAxZGfaYsJHScgZiFuwM9xizN2yz5mTY+Whc5lwNeyy5x8pPstbf6qY+JvmhKTMdKzEvERgTXFSa67o4V74Ko985MQqfhIxW7i2ahpqjmJyDcCmTruqadxF8NQEXqVJxWuYFZyr5URES/bP/AFm4NjgAAHicfcNjUgVgAEDR7/YyX7ZtW5Nt96fJttteG+uuoDNzQkz435wjxBAhljjiSSCRJJJJIZU00skgSiZZZJNDLnnkU0AhRRRTQilllFNBJVVUU0MtddTTQCNNNNNCK22000EnXXTTQy999DPAIEMMM8IoY4yHzPAbSkM0ZIX0EBu5PJrwpKc87RnPes7zXvCil7zsFa96zeve8Ka3vO0d73rP+z7woTvc6S53u8e97nO/BzzoY5/41Gc+94UvfeVr3/jWd773gx/95Ge/+NVvfveHP/3lb//8AftUT0g=) format('woff');
}
#n1-studio-fab{
  position:fixed;left:12px;bottom:72px;z-index:2147483600;
  width:52px;height:52px;padding:0;border:0;border-radius:50%;
  background:url(data:image/webp;base64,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) center/contain no-repeat transparent;
  color:#ffffff;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:1px;
  font:400 12px/1 'N1RawBrush',sans-serif;letter-spacing:.05em;
  text-shadow:1px 1px 0 #08090c,-1px -1px 0 #08090c,0 2px 4px rgba(0,0,0,.9);
  cursor:grab;filter:drop-shadow(0 4px 12px rgba(0,0,0,.7));
  user-select:none;touch-action:none;transition:transform .14s ease,filter .14s ease;
}
#n1-studio-fab:hover{transform:scale(1.06);}
#n1-studio-fab.dragging{cursor:grabbing;transform:scale(0.96);filter:drop-shadow(0 0 10px rgba(216,181,92,.75));}
#n1-studio-fab .dot{display:none;}

#n1-studio-banner{
  position:fixed;top:16px;left:50%;transform:translateX(-50%);z-index:2147483645;
  display:none;padding:10px 24px;border-radius:2px;pointer-events:none;
  background:rgba(12,14,18,.94);color:#ffe370;border:1px solid #d4b259;
  box-shadow:inset 0 0 0 1px rgba(0,0,0,.7),0 8px 28px rgba(0,0,0,.75);
  font:400 14px/1.2 'N1RawBrush',sans-serif;letter-spacing:.06em;
  text-shadow:1px 1px 0 #08080a;
}

#n1-studio-overlay{
  position:fixed;inset:0;z-index:2147483610;pointer-events:none;
  background:rgba(6,8,12,.26);
}
.n1s-handle{
  position:fixed;pointer-events:auto;cursor:grab;box-sizing:border-box;
  border:2px dashed #52f0f0;background:rgba(82,240,240,.10);border-radius:2px;
  box-shadow:0 0 0 1px rgba(0,0,0,.75) inset;user-select:none;
  transition:border-color .1s,background .1s;
}
.n1s-handle.locked{
  border:2px solid rgba(180,176,164,.45);background:rgba(180,176,164,.06);cursor:not-allowed;
}
.n1s-handle:not(.locked):hover,.n1s-handle.dragging{
  border-color:#d8b55c;background:rgba(216,181,92,.20);z-index:2;
}
.n1s-handle.dragging{cursor:grabbing;}
.n1s-badge{
  position:absolute;left:0;top:-22px;white-space:nowrap;pointer-events:none;
  background:rgba(12,14,18,.94);color:#52f0f0;border:1px solid #c8a449;
  border-radius:1px;padding:2px 7px;font:400 11px/1.2 'N1RawBrush',sans-serif;letter-spacing:.04em;
  box-shadow:0 2px 8px rgba(0,0,0,.65);
}

#n1-studio-pick-box{
  position:fixed;z-index:2147483640;pointer-events:none;box-sizing:border-box;
  border:2px solid #e0483e;background:rgba(224,72,62,.16);border-radius:2px;
  display:none;
}
#n1-studio-pick-box .tag{
  position:absolute;left:0;top:-24px;white-space:nowrap;
  background:#121318;color:#ffe370;border:1px solid #e0483e;border-radius:1px;
  padding:2px 7px;font:400 11px/1.2 'N1RawBrush',sans-serif;
}

#n1-studio-root{
  position:fixed;top:16px;right:16px;z-index:2147483630;width:420px;max-height:calc(100vh - 32px);
  display:flex;flex-direction:column;border-radius:2px;overflow:hidden;
  background:rgba(14,16,21,.92);color:#f2efe8;
  border:2px solid #c8a449;
  box-shadow:inset 0 0 0 1px rgba(255,244,210,.22),0 0 0 2px #090a0d,0 20px 52px rgba(0,0,0,.78);
  font:500 12px/1.45 system-ui,-apple-system,sans-serif;user-select:none;
}
#n1-studio-root::before{
  content:'';position:absolute;right:-36px;bottom:-36px;width:240px;height:240px;pointer-events:none;
  -webkit-mask-image:url(data:image/webp;base64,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);mask-image:url(data:image/webp;base64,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);
  -webkit-mask-size:contain;mask-size:contain;-webkit-mask-repeat:no-repeat;mask-repeat:no-repeat;
  background:linear-gradient(135deg,rgba(82,240,240,.22),rgba(200,164,73,.28));opacity:.42;
}
#n1-studio-root *{box-sizing:border-box;}
.n1s-hdr{
  position:relative;display:flex;align-items:center;justify-content:space-between;padding:12px 14px;
  background:url(data:image/webp;base64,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) left center/cover no-repeat,linear-gradient(90deg,rgba(12,13,17,.96),rgba(24,26,33,.9));
  border-bottom:1px solid rgba(200,164,73,.55);cursor:move;
}
.n1s-title{
  font:400 17px/1.1 'N1RawBrush',sans-serif;letter-spacing:.06em;color:#ffffff;
  text-shadow:1px 1px 0 #08090c,-1px -1px 0 #08090c,0 2px 4px rgba(0,0,0,.9);
}
.n1s-sub{font:600 10px/1.2 system-ui,sans-serif;color:#d8c48e;letter-spacing:.04em;margin-top:2px;}
.n1s-tabs{
  display:flex;gap:4px;padding:8px 10px 6px;border-bottom:1px solid rgba(200,164,73,.28);
  background:rgba(10,12,16,.6);
}
.n1s-tab{
  flex:1;padding:6px 8px;border:1px solid rgba(255,255,255,.16);border-radius:1px;cursor:pointer;
  background:rgba(22,25,32,.85);color:#b8bcc8;
  font:400 13px/1 'N1RawBrush',sans-serif;letter-spacing:.05em;
  transition:border-color .13s,background .13s,color .13s;
}
.n1s-tab:hover{border-color:#c8a449;color:#ffffff;}
.n1s-tab.active{
  background:#c8a449;color:#12110e;border-color:#f4e2a6;
  box-shadow:inset 0 0 0 1px rgba(18,17,14,.55);
}
.n1s-body{position:relative;z-index:1;padding:10px 12px;overflow-y:auto;flex:1;display:flex;flex-direction:column;gap:8px;}
.n1s-row{
  display:flex;align-items:center;justify-content:space-between;gap:6px;
  padding:8px 10px;border-radius:1px;background:rgba(24,27,34,.82);
  border:1px solid rgba(255,255,255,.14);border-left:3px solid #c8a449;
  box-shadow:inset 0 0 0 1px rgba(0,0,0,.45);
}
.n1s-row.conflict{border-color:rgba(255,227,112,.85);border-left-color:#ffe370;background:rgba(92,68,18,.35);}
.n1s-row.cand{border-color:rgba(224,72,62,.75);border-left-color:#e0483e;background:rgba(110,24,22,.28);}
.n1s-btn{
  padding:5px 9px;border-radius:1px;border:1px solid rgba(255,255,255,.26);
  background:rgba(26,29,36,.92);color:#f2efe8;
  font:400 12px/1.15 'N1RawBrush',sans-serif;letter-spacing:.04em;
  cursor:pointer;white-space:nowrap;box-shadow:inset 0 0 0 1px rgba(0,0,0,.55);
  transition:border-color .12s,background .12s,color .12s;
}
.n1s-btn:hover{border-color:#d8b55c;color:#ffe370;}
.n1s-btn.primary{background:#c8a449;border-color:#f4e2a6;color:#12110e;}
.n1s-btn.primary:hover{background:#dfb959;color:#0a0907;}
.n1s-btn.accent{background:rgba(201,48,38,.32);border-color:#e0483e;color:#ffd8d4;}
.n1s-btn.danger{background:rgba(180,32,28,.28);border-color:#e0483e;color:#ffc4be;}
.n1s-btn.recording{background:rgba(200,164,73,.36);border-color:#ffe370;color:#ffe370;}
.n1s-kbd{
  display:inline-block;padding:2px 7px;border-radius:1px;
  font:400 12px/1.2 'N1RawBrush',sans-serif;letter-spacing:.04em;
  background:rgba(10,12,16,.95);border:1px solid rgba(82,240,240,.55);color:#52f0f0;
  text-shadow:0 0 6px rgba(56,232,232,.45);
}
.n1s-muted{font-size:11px;color:#b2b6c2;}
.n1s-bar{display:flex;flex-wrap:wrap;gap:6px;align-items:center;}
.n1s-input{
  width:100%;padding:6px 8px;border-radius:1px;border:1px solid rgba(200,164,73,.42);
  background:rgba(10,12,16,.92);color:#ffffff;font:11px ui-monospace,Menlo,monospace;
}
.n1s-num{
  width:56px;padding:3px 5px;border-radius:1px;border:1px solid rgba(200,164,73,.42);
  background:rgba(10,12,16,.92);color:#52f0f0;font:700 11px ui-monospace,Menlo,monospace;text-align:right;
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
      fabEl.innerHTML = '<span style="font-size:15px;color:#ffe370;">N1</span><span style="font-size:10px;color:#52f0f0;">HUD</span>';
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
