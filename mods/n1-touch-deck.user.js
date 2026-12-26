// ==UserScript==
// @name         N1 Touch Deck (Mobile Virtual Hotkeys)
// @namespace    shellne.n1.touch-deck
// @version      1.0.0
// @description  Customizable on-screen virtual hotkey buttons (Tap, Hold, or Toggle) for Narrow One on mobile/touchscreens so desktop-only mod hotkeys (Tab, G, Alt+S, L, P, etc.) work on phones and tablets.
// @author       shellne
// @match        *://narrow.one/*
// @grant        none
// @run-at       document-start
// @inject-into  page
// @noframes
// @downloadURL  https://raw.githubusercontent.com/4wmb9h9g77-jpg/narrow-one-mods/main/mods/n1-touch-deck.user.js
// @updateURL    https://raw.githubusercontent.com/4wmb9h9g77-jpg/narrow-one-mods/main/mods/n1-touch-deck.user.js
// ==/UserScript==
// Standalone Narrow One mod by shellne. Visual/local input helper only; nothing is sent anywhere.
(function __n1BootTouchDeck() {
  'use strict';
  if (window.top !== window) return;

  // Stay / iOS Safari userscript managers often execute in an Isolated World.
  // Detect synchronously and re-inject once into the real page world so dispatched KeyboardEvents
  // reach Narrow One and every Page-World mod.
  if (!window.__N1_TDECK_IN_PAGE__) {
    const injectPage = () => {
      const parent = document.head || document.documentElement;
      if (!parent) { document.addEventListener('DOMContentLoaded', injectPage, { once: true }); return; }
      const s = document.createElement('script');
      s.textContent = 'window.__N1_TDECK_IN_PAGE__=1;(' + __n1BootTouchDeck.toString() + ')();';
      parent.appendChild(s);
      s.remove();
    };
    let inPage = false;
    try {
      const parent = document.head || document.documentElement;
      if (parent) {
        const probe = document.createElement('script');
        probe.textContent = 'window.__N1_TDECK_PROBE__=1;';
        parent.appendChild(probe);
        probe.remove();
        inPage = !!window.__N1_TDECK_PROBE__;
        try { delete window.__N1_TDECK_PROBE__; } catch (e) {}
      }
    } catch (e) {}
    if (!inPage) { injectPage(); return; }
    window.__N1_TDECK_IN_PAGE__ = 1;
  }

  if (window.__N1_TOUCH_DECK__) return;
  window.__N1_TOUCH_DECK__ = { version: '1.0.0' };

  const STORE_KEY = 'n1_touch_deck_v1';
  const IS_TOUCH = ('ontouchstart' in window) || (navigator.maxTouchPoints > 0) || /iPhone|iPad|iPod|Android/i.test(navigator.userAgent || '');

  const SVG_DECK = '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="5" width="20" height="14" rx="2.5"/><path d="M6 9h2M11 9h2M16 9h2M6 13h2M11 13h2M16 13h2M8 16h8"/></svg>';
  const SVG_LOCK = '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/></svg>';
  const SVG_UNLOCK = '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 7.4-2"/></svg>';
  const SVG_CLOSE = '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>';
  const SVG_TRASH = '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"/><path d="M8 6V4a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v2"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/></svg>';

  const PRESET_BUTTONS = [
    { label: 'TAB',   key: 'Tab', keyCode: 9,   code: 'Tab',       alt: false, ctrl: false, shift: false, mode: 'toggle' },
    { label: 'EMOTE', key: 'g',   keyCode: 71,  code: 'KeyG',      alt: false, ctrl: false, shift: false, mode: 'hold' },
    { label: '3P',    key: 'y',   keyCode: 89,  code: 'KeyY',      alt: false, ctrl: false, shift: false, mode: 'tap' },
    { label: 'SF ON', key: 's',   keyCode: 83,  code: 'KeyS',      alt: true,  ctrl: false, shift: false, mode: 'tap' },
    { label: 'SF SFX',key: 'm',   keyCode: 77,  code: 'KeyM',      alt: true,  ctrl: false, shift: false, mode: 'tap' },
    { label: 'TIER',  key: 't',   keyCode: 84,  code: 'KeyT',      alt: true,  ctrl: false, shift: false, mode: 'tap' },
    { label: 'PERF',  key: '`',   keyCode: 192, code: 'Backquote', alt: false, ctrl: false, shift: false, mode: 'tap' },
    { label: 'SHDW',  key: 'l',   keyCode: 76,  code: 'KeyL',      alt: false, ctrl: false, shift: false, mode: 'tap' },
    { label: 'POST',  key: 'p',   keyCode: 80,  code: 'KeyP',      alt: false, ctrl: false, shift: false, mode: 'tap' },
    { label: 'STUDIO',key: 'u',   keyCode: 85,  code: 'KeyU',      alt: true,  ctrl: false, shift: false, mode: 'tap' },
    { label: 'ARROW', key: 'e',   keyCode: 69,  code: 'KeyE',      alt: true,  ctrl: false, shift: false, mode: 'tap' },
  ];

  const DEFAULTS = {
    enabled: IS_TOUCH,
    showOnDesktop: false,
    locked: false,
    size: 46,       // button height/size px
    opacity: 0.82,
    buttons: [
      { id: 'b1', label: 'TAB',   key: 'Tab', keyCode: 9,  code: 'Tab',  alt: false, ctrl: false, shift: false, mode: 'toggle', x: 16, y: 120 },
      { id: 'b2', label: 'SF ON', key: 's',   keyCode: 83, code: 'KeyS', alt: true,  ctrl: false, shift: false, mode: 'tap',    x: 16, y: 176 },
    ],
  };

  function loadCfg() {
    try {
      const raw = JSON.parse(localStorage.getItem(STORE_KEY) || '{}');
      const out = Object.assign({}, DEFAULTS, raw);
      if (!Array.isArray(out.buttons)) out.buttons = DEFAULTS.buttons.slice();
      return out;
    } catch (e) { return JSON.parse(JSON.stringify(DEFAULTS)); }
  }
  const cfg = loadCfg();
  function saveCfg() { try { localStorage.setItem(STORE_KEY, JSON.stringify(cfg)); } catch (e) {} }

  function inferKeyMeta(k) {
    const s = String(k || '').trim();
    if (!s) return { key: 'Tab', code: 'Tab', keyCode: 9 };
    const low = s.toLowerCase();
    if (low === 'tab') return { key: 'Tab', code: 'Tab', keyCode: 9 };
    if (low === 'space' || s === ' ') return { key: ' ', code: 'Space', keyCode: 32 };
    if (low === 'esc' || low === 'escape') return { key: 'Escape', code: 'Escape', keyCode: 27 };
    if (low === 'enter') return { key: 'Enter', code: 'Enter', keyCode: 13 };
    if (s === '`') return { key: '`', code: 'Backquote', keyCode: 192 };
    if (s === '\\') return { key: '\\', code: 'Backslash', keyCode: 220 };
    if (/^[a-z]$/i.test(s)) {
      const up = s.toUpperCase();
      return { key: s.toLowerCase(), code: 'Key' + up, keyCode: up.charCodeAt(0) };
    }
    if (/^[0-9]$/.test(s)) {
      return { key: s, code: 'Digit' + s, keyCode: s.charCodeAt(0) };
    }
    return { key: s, code: s, keyCode: s.charCodeAt(0) || 0 };
  }

  function fireKey(type, b) {
    const opts = {
      key: b.key,
      code: b.code,
      keyCode: b.keyCode || 0,
      which: b.keyCode || 0,
      altKey: !!b.alt,
      ctrlKey: !!b.ctrl,
      shiftKey: !!b.shift,
      bubbles: true,
      cancelable: true,
    };
    const ev = new KeyboardEvent(type, opts);
    try { Object.defineProperty(ev, 'keyCode', { value: opts.keyCode }); } catch (e) {}
    try { Object.defineProperty(ev, 'which', { value: opts.which }); } catch (e) {}
    window.dispatchEvent(ev);
    document.dispatchEvent(new KeyboardEvent(type, opts));
  }

  const activeToggles = new Set();
  function releaseAll() {
    for (const id of Array.from(activeToggles)) {
      const b = cfg.buttons.find((x) => x.id === id);
      if (b) fireKey('keyup', b);
      activeToggles.delete(id);
    }
    refreshButtons();
  }
  window.addEventListener('blur', releaseAll);

  // ------------------------------------------------------------------
  // UI Styles & Elements
  // ------------------------------------------------------------------
  const CSS = `
    #n1-td-fab {
      position: fixed; left: 14px; top: 54px; z-index: 2147482650;
      display: inline-flex; align-items: center; gap: 6px;
      padding: 6px 11px; border-radius: 999px; border: 1px solid rgba(56,189,248,.5);
      background: rgba(10,16,30,.82); color: #e0f2fe; font: 700 11px/1 system-ui,-apple-system,sans-serif;
      letter-spacing: .7px; cursor: pointer; backdrop-filter: blur(8px);
      box-shadow: 0 4px 14px rgba(0,0,0,.45); user-select: none; -webkit-tap-highlight-color: transparent;
    }
    #n1-td-layer { position: fixed; inset: 0; z-index: 2147482640; pointer-events: none; }
    .n1-td-key {
      position: fixed; pointer-events: auto; touch-action: none; user-select: none;
      min-width: var(--td-sz, 46px); height: var(--td-sz, 46px); padding: 0 11px;
      border-radius: 12px; border: 1px solid rgba(125,211,252,.45);
      background: rgba(11,18,34,var(--td-op, .82)); color: #f0f9ff;
      font: 800 11px/1 system-ui,-apple-system,sans-serif; letter-spacing: .6px;
      display: inline-flex; flex-direction: column; align-items: center; justify-content: center; gap: 2px;
      box-shadow: 0 6px 18px rgba(0,0,0,.45); backdrop-filter: blur(6px);
      -webkit-tap-highlight-color: transparent; cursor: pointer; transition: transform .08s, border-color .1s, background .1s;
    }
    .n1-td-key small { font-size: 8px; font-weight: 600; opacity: .65; text-transform: uppercase; letter-spacing: .5px; }
    .n1-td-key.active { background: rgba(14,165,233,.48); border-color: #7dd3fc; transform: scale(.95); box-shadow: 0 0 16px rgba(56,189,248,.55); }
    .n1-td-key.editing { border-style: dashed; border-color: #fbbf24; }
    #n1-td-panel {
      position: fixed; left: 14px; top: 94px; z-index: 2147482660;
      width: min(340px, calc(100vw - 28px)); max-height: min(76vh, 560px); overflow-y: auto;
      background: rgba(10,15,28,.95); color: #e2e8f0; border: 1px solid rgba(56,189,248,.38);
      border-radius: 14px; padding: 14px; font: 500 12px/1.4 system-ui,-apple-system,sans-serif;
      box-shadow: 0 18px 48px rgba(0,0,0,.68); backdrop-filter: blur(14px); display: none;
    }
    #n1-td-panel.open { display: block; }
    #n1-td-panel .hdr { display: flex; align-items: center; justify-content: space-between; margin-bottom: 10px; }
    #n1-td-panel .title { display: inline-flex; align-items: center; gap: 6px; font: 800 13px/1 system-ui,sans-serif; letter-spacing: .8px; color: #7dd3fc; }
    #n1-td-panel .sec { margin: 10px 0 6px; font: 700 10px/1 system-ui,sans-serif; letter-spacing: 1.1px; color: #94a3b8; text-transform: uppercase; }
    #n1-td-panel .row { display: flex; align-items: center; justify-content: space-between; gap: 8px; margin: 6px 0; }
    #n1-td-panel .chips { display: flex; flex-wrap: wrap; gap: 5px; }
    #n1-td-panel button.chip {
      display: inline-flex; align-items: center; gap: 4px;
      background: rgba(30,41,59,.9); color: #f1f5f9; border: 1px solid rgba(148,163,184,.3);
      border-radius: 8px; padding: 5px 9px; font: 600 11px/1.2 system-ui,sans-serif; cursor: pointer;
    }
    #n1-td-panel button.chip.act { background: rgba(56,189,248,.24); border-color: #38bdf8; color: #e0f2fe; }
    #n1-td-panel input[type=text], #n1-td-panel select {
      background: rgba(30,41,59,.9); color: #f8fafc; border: 1px solid rgba(148,163,184,.3);
      border-radius: 7px; padding: 5px 8px; font: 600 11px/1.2 system-ui,sans-serif;
    }
    #n1-td-panel .list-item { display: flex; align-items: center; justify-content: space-between; gap: 6px; padding: 5px 8px; border-radius: 8px; background: rgba(15,23,42,.8); margin-bottom: 5px; }
    #n1-td-panel .hint { margin-top: 8px; font-size: 10px; color: #64748b; }
  `;

  let layer = null, panel = null, fab = null, editMode = false;

  function shouldShowDeck() {
    return cfg.enabled && (IS_TOUCH || cfg.showOnDesktop);
  }

  function refreshButtons() {
    if (!layer) return;
    layer.innerHTML = '';
    if (!shouldShowDeck()) return;
    const sz = Math.max(34, Math.min(72, Number(cfg.size) || 46));
    const op = Math.max(0.25, Math.min(1, Number(cfg.opacity) || 0.82));
    for (const b of cfg.buttons) {
      const el = document.createElement('button');
      el.className = 'n1-td-key' + (activeToggles.has(b.id) ? ' active' : '') + (editMode && !cfg.locked ? ' editing' : '');
      el.style.setProperty('--td-sz', sz + 'px');
      el.style.setProperty('--td-op', op);
      el.style.left = Math.max(4, Math.min(window.innerWidth - 52, b.x)) + 'px';
      el.style.top = Math.max(4, Math.min(window.innerHeight - 52, b.y)) + 'px';
      el.innerHTML = `<span>${String(b.label || b.key).slice(0, 8)}</span><small>${b.mode}</small>`;

      let dragState = null;
      el.addEventListener('pointerdown', (e) => {
        e.stopPropagation();
        e.preventDefault();
        if (editMode && !cfg.locked) {
          dragState = { pid: e.pointerId, sx: e.clientX, sy: e.clientY, bx: b.x, by: b.y };
          try { el.setPointerCapture(e.pointerId); } catch (err) {}
          return;
        }
        if (b.mode === 'tap') {
          el.classList.add('active');
          fireKey('keydown', b);
          setTimeout(() => { fireKey('keyup', b); el.classList.remove('active'); }, 65);
        } else if (b.mode === 'hold') {
          el.classList.add('active');
          fireKey('keydown', b);
          try { el.setPointerCapture(e.pointerId); } catch (err) {}
        } else if (b.mode === 'toggle') {
          if (activeToggles.has(b.id)) {
            activeToggles.delete(b.id);
            el.classList.remove('active');
            fireKey('keyup', b);
          } else {
            activeToggles.add(b.id);
            el.classList.add('active');
            fireKey('keydown', b);
          }
        }
      });

      el.addEventListener('pointermove', (e) => {
        if (!dragState || e.pointerId !== dragState.pid) return;
        e.stopPropagation();
        b.x = Math.round(Math.max(4, Math.min(window.innerWidth - 52, dragState.bx + (e.clientX - dragState.sx))));
        b.y = Math.round(Math.max(4, Math.min(window.innerHeight - 52, dragState.by + (e.clientY - dragState.sy))));
        el.style.left = b.x + 'px';
        el.style.top = b.y + 'px';
      });

      const endHoldOrDrag = (e) => {
        if (dragState && e.pointerId === dragState.pid) {
          dragState = null;
          saveCfg();
          return;
        }
        if (b.mode === 'hold' && el.classList.contains('active')) {
          el.classList.remove('active');
          fireKey('keyup', b);
        }
      };
      el.addEventListener('pointerup', endHoldOrDrag);
      el.addEventListener('pointercancel', endHoldOrDrag);
      layer.appendChild(el);
    }
  }

  function renderPanel() {
    if (!panel) return;
    panel.innerHTML = `
      <div class="hdr">
        <span class="title">${SVG_DECK}<span>TOUCH DECK</span></span>
        <div style="display:flex;gap:5px;align-items:center">
          <button class="chip ${cfg.enabled ? 'act' : ''}" id="td-on">${cfg.enabled ? 'ON' : 'OFF'}</button>
          <button class="chip ${editMode ? 'act' : ''}" id="td-edit">${editMode ? 'Done' : 'Move'}</button>
          <button class="chip ${cfg.locked ? 'act' : ''}" id="td-lock" title="Lock positions">${cfg.locked ? SVG_LOCK : SVG_UNLOCK}</button>
          <button class="chip" id="td-x">${SVG_CLOSE}</button>
        </div>
      </div>

      <div class="sec">Quick Add Preset Keys</div>
      <div class="chips" id="td-presets">
        ${PRESET_BUTTONS.map((p, i) => `<button class="chip" data-p="${i}">+ ${p.label}</button>`).join('')}
      </div>

      <div class="sec">Custom Key</div>
      <div class="row">
        <input type="text" id="td-ckey" placeholder="Key (e.g. Tab, g, f)" style="width:95px">
        <input type="text" id="td-clbl" placeholder="Label" style="width:74px">
        <select id="td-cmode"><option value="tap">Tap</option><option value="hold">Hold</option><option value="toggle">Toggle</option></select>
      </div>
      <div class="row">
        <div class="chips">
          <label style="display:inline-flex;align-items:center;gap:3px"><input type="checkbox" id="td-calt">Alt</label>
          <label style="display:inline-flex;align-items:center;gap:3px"><input type="checkbox" id="td-cctrl">Ctrl</label>
          <label style="display:inline-flex;align-items:center;gap:3px"><input type="checkbox" id="td-cshift">Shift</label>
        </div>
        <button class="chip act" id="td-cadd">+ Add</button>
      </div>

      <div class="sec">Active Buttons (${cfg.buttons.length})</div>
      <div id="td-list">
        ${cfg.buttons.map((b) => {
          const combo = `${b.ctrl ? 'Ctrl+' : ''}${b.alt ? 'Alt+' : ''}${b.shift ? 'Shift+' : ''}${b.key}`;
          return `<div class="list-item">
            <span><strong>${b.label}</strong> <span style="opacity:.6">(${combo} · ${b.mode})</span></span>
            <div style="display:flex;gap:4px">
              <button class="chip" data-mode="${b.id}" style="padding:3px 6px;font-size:10px">${b.mode}</button>
              <button class="chip" data-del="${b.id}" style="padding:3px 6px">${SVG_TRASH}</button>
            </div>
          </div>`;
        }).join('') || '<div style="opacity:.5;font-size:11px">No buttons yet.</div>'}
      </div>

      <div class="sec">Display</div>
      <div class="row">
        <span>Button Size (${cfg.size}px)</span>
        <input type="range" id="td-sz" min="36" max="68" step="2" value="${cfg.size}">
      </div>
      <div class="row">
        <span>Opacity (${Math.round(cfg.opacity * 100)}%)</span>
        <input type="range" id="td-op" min="30" max="100" step="5" value="${Math.round(cfg.opacity * 100)}">
      </div>
      <div class="row">
        <span>Show on Desktop (for testing)</span>
        <button class="chip ${cfg.showOnDesktop ? 'act' : ''}" id="td-desk">${cfg.showOnDesktop ? 'Shown' : 'Hidden'}</button>
      </div>
      <div class="hint">Tap "Move" to drag buttons anywhere with your finger. Works with desktop-only mods too.</div>
    `;

    const $ = (s) => panel.querySelector(s);
    $('#td-x').onclick = () => { editMode = false; panel.classList.remove('open'); refreshButtons(); };
    $('#td-on').onclick = () => { cfg.enabled = !cfg.enabled; if (!cfg.enabled) releaseAll(); saveCfg(); renderPanel(); refreshButtons(); };
    $('#td-edit').onclick = () => { editMode = !editMode; renderPanel(); refreshButtons(); };
    $('#td-lock').onclick = () => { cfg.locked = !cfg.locked; if (cfg.locked) editMode = false; saveCfg(); renderPanel(); refreshButtons(); };
    $('#td-desk').onclick = () => { cfg.showOnDesktop = !cfg.showOnDesktop; if (cfg.showOnDesktop) cfg.enabled = true; saveCfg(); renderPanel(); refreshButtons(); };
    $('#td-sz').oninput = (e) => { cfg.size = Number(e.target.value); saveCfg(); refreshButtons(); };
    $('#td-op').oninput = (e) => { cfg.opacity = Number(e.target.value) / 100; saveCfg(); refreshButtons(); };

    panel.querySelectorAll('[data-p]').forEach((btn) => {
      btn.onclick = () => {
        const p = PRESET_BUTTONS[Number(btn.dataset.p)];
        const n = cfg.buttons.length;
        cfg.buttons.push(Object.assign({}, p, { id: 'b' + Date.now() + n, x: 16 + (n % 3) * 64, y: 120 + Math.floor(n / 3) * 58 }));
        saveCfg(); renderPanel(); refreshButtons();
      };
    });

    $('#td-cadd').onclick = () => {
      const k = $('#td-ckey').value.trim();
      if (!k) return;
      const meta = inferKeyMeta(k);
      const lbl = $('#td-clbl').value.trim() || meta.key.toUpperCase().slice(0, 6);
      const n = cfg.buttons.length;
      cfg.buttons.push({
        id: 'b' + Date.now(),
        label: lbl,
        key: meta.key,
        code: meta.code,
        keyCode: meta.keyCode,
        alt: $('#td-calt').checked,
        ctrl: $('#td-cctrl').checked,
        shift: $('#td-cshift').checked,
        mode: $('#td-cmode').value,
        x: 16 + (n % 3) * 64,
        y: 120 + Math.floor(n / 3) * 58,
      });
      saveCfg(); renderPanel(); refreshButtons();
    };

    const modes = ['tap', 'hold', 'toggle'];
    panel.querySelectorAll('[data-mode]').forEach((btn) => {
      btn.onclick = () => {
        const b = cfg.buttons.find((x) => x.id === btn.dataset.mode);
        if (!b) return;
        b.mode = modes[(modes.indexOf(b.mode) + 1) % modes.length];
        saveCfg(); renderPanel(); refreshButtons();
      };
    });
    panel.querySelectorAll('[data-del]').forEach((btn) => {
      btn.onclick = () => {
        const id = btn.dataset.del;
        if (activeToggles.has(id)) {
          const b = cfg.buttons.find((x) => x.id === id);
          if (b) fireKey('keyup', b);
          activeToggles.delete(id);
        }
        cfg.buttons = cfg.buttons.filter((x) => x.id !== id);
        saveCfg(); renderPanel(); refreshButtons();
      };
    });
  }

  function mount() {
    if (document.getElementById('n1-td-fab')) return;
    const st = document.createElement('style'); st.id = 'n1-td-css'; st.textContent = CSS;
    (document.head || document.documentElement).appendChild(st);

    layer = document.createElement('div');
    layer.id = 'n1-td-layer';
    document.body.appendChild(layer);

    fab = document.createElement('button');
    fab.id = 'n1-td-fab';
    fab.innerHTML = `${SVG_DECK}<span>DECK</span>`;
    if (!IS_TOUCH && !cfg.showOnDesktop) fab.style.opacity = '0.55';
    fab.addEventListener('click', (e) => {
      e.stopPropagation();
      panel.classList.toggle('open');
      if (panel.classList.contains('open')) renderPanel();
      else { editMode = false; refreshButtons(); }
    });
    document.body.appendChild(fab);

    panel = document.createElement('div');
    panel.id = 'n1-td-panel';
    panel.addEventListener('pointerdown', (e) => e.stopPropagation());
    panel.addEventListener('keydown', (e) => e.stopPropagation());
    document.body.appendChild(panel);
    refreshButtons();
  }

  window.addEventListener('resize', refreshButtons);
  if (document.body) mount(); else document.addEventListener('DOMContentLoaded', mount, { once: true });
})();
