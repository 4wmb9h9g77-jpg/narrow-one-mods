// ==UserScript==
// @name         N1 Trophy Bow Switcher (Local Visual)
// @namespace    shellne.n1.trophy-bow
// @version      1.0.2
// @description  Switch your own bow's local visual appearance to Tournament Trophy Bows (or any official bow skin in shopConfig) on your own screen only. Never modifies server data or other players.
// @author       shellne
// @match        *://narrow.one/*
// @grant        none
// @run-at       document-start
// @inject-into  page
// @noframes
// @downloadURL  https://raw.githubusercontent.com/4wmb9h9g77-jpg/narrow-one-mods/main/mods/n1-trophy-bow.user.js
// @updateURL    https://raw.githubusercontent.com/4wmb9h9g77-jpg/narrow-one-mods/main/mods/n1-trophy-bow.user.js
// ==/UserScript==
// Local visual-only Narrow One mod by shellne. Never sends skin changes to the server.
// Open picker: bottom-left "🏆 BOW" button (draggable, resets on reload), Alt+B (Mac: Option+B), or Ctrl+Shift+B.
(function __n1BootTrophyBow() {
  'use strict';
  if (window.top !== window) return;

  // Stay / iOS Safari Isolated World auto-escape
  if (!window.__N1_TROPHYBOW_IN_PAGE__) {
    const injectPage = () => {
      const parent = document.head || document.documentElement;
      if (!parent) { document.addEventListener('DOMContentLoaded', injectPage, { once: true }); return; }
      const s = document.createElement('script');
      s.textContent = 'window.__N1_TROPHYBOW_IN_PAGE__=1;(' + __n1BootTrophyBow.toString() + ')();';
      parent.appendChild(s);
      s.remove();
    };
    let inPage = false;
    try {
      const parent = document.head || document.documentElement;
      if (parent) {
        const probe = document.createElement('script');
        probe.textContent = 'window.__N1_TROPHYBOW_PROBE__=1;';
        parent.appendChild(probe);
        probe.remove();
        inPage = !!window.__N1_TROPHYBOW_PROBE__;
        try { delete window.__N1_TROPHYBOW_PROBE__; } catch (e) {}
      }
    } catch (e) {}
    if (!inPage) { injectPage(); return; }
    window.__N1_TROPHYBOW_IN_PAGE__ = 1;
  }

  if (window.__N1_TROPHY_BOW__) return;

  // ------------------------------------------------------------------
  // Shared N1 engine capture base (coexists with all other N1 mods)
  // ------------------------------------------------------------------
  let H = window.__N1HUB__;
  if (!H) {
    const CAP_ID = 'n1_' + Math.random().toString(36).slice(2, 8);
    const NativeWS = window.WebSocket;
    const capBuf = () => {
      const bytes = new TextEncoder().encode(JSON.stringify({ id: CAP_ID, c: 'window.capturedMo = main;' }));
      const buf = new ArrayBuffer(8 + Math.ceil(bytes.length / 4) * 4);
      new Uint32Array(buf, 0, 2).set([55, bytes.length]);
      new Uint8Array(buf).set(bytes, 8);
      return buf;
    };
    const isCapReply = (d) => {
      try {
        const ab = d instanceof ArrayBuffer ? d : ArrayBuffer.isView(d) ? d.buffer : null;
        if (!ab || ab.byteLength < 8 || new Uint32Array(ab, 0, 1)[0] !== 32) return false;
        const n = new Uint32Array(ab, 4, 1)[0];
        return new TextDecoder().decode(new Uint8Array(ab, 8, Math.min(n, ab.byteLength - 8))).includes(CAP_ID);
      } catch (e) { return false; }
    };
    class N1WS extends NativeWS {
      constructor(...args) {
        super(...args);
        const tryCap = () => {
          if (window.capturedMo || this.readyState !== 1) return;
          const origParse = JSON.parse;
          try {
            JSON.parse = function (t) { return t instanceof ArrayBuffer || t === '[object ArrayBuffer]' ? {} : origParse.apply(this, arguments); };
            this.dispatchEvent(new MessageEvent('message', { data: capBuf() }));
          } catch (e) {} finally { JSON.parse = origParse; }
        };
        this.addEventListener('open', () => { setTimeout(tryCap, 1500); setTimeout(tryCap, 5000); setTimeout(tryCap, 10000); });
      }
      send(d) { return isCapReply(d) ? undefined : super.send(d); }
    }
    window.WebSocket = N1WS;
    H = window.__N1HUB__ = { version: 'standalone', mods: [], frame: new Set(), started: new Set() };
    H.mo = () => window.capturedMo || (typeof window.mo === 'object' ? window.mo : null);
    H.whenBody = (fn) => (document.body ? fn() : document.addEventListener('DOMContentLoaded', fn, { once: true }));
    H.style = (id, css) => {
      const put = () => {
        if (document.getElementById(id)) return;
        const el = document.createElement('style'); el.id = id; el.textContent = css;
        (document.head || document.documentElement).appendChild(el);
      };
      document.documentElement ? put() : document.addEventListener('DOMContentLoaded', put, { once: true });
    };
  }
  if (!H.whenBody) H.whenBody = (fn) => (document.body ? fn() : document.addEventListener('DOMContentLoaded', fn, { once: true }));
  if (!H.style) H.style = (id, css) => {
    if (typeof H.addStyle === 'function') return H.addStyle(id, css);
    const put = () => { if (document.getElementById(id)) return; const el = document.createElement('style'); el.id = id; el.textContent = css; (document.head || document.documentElement).appendChild(el); };
    document.documentElement ? put() : document.addEventListener('DOMContentLoaded', put, { once: true });
  };
  if (!H.addStyle) H.addStyle = H.style;

  // ------------------------------------------------------------------
  // Config & Presets
  // ------------------------------------------------------------------
  const STORE_KEY = 'n1_trophy_bow_v1';
  const DEFAULTS = {
    mode: 'off',       // 'off' | 'trophy1' | 'trophy2' | 'pelican' | 'golden' | 'custom'
    customHandle: '',  // skin id for custom handle
    customTip: '',     // skin id for custom tip
    forceAllClasses: true, // when using a mediumBow-only trophy skin, also show it on other bow classes
    keepTip: false,    // keep your equipped bow tip alongside trophy handle
  };
  let cfg;
  try { cfg = Object.assign({}, DEFAULTS, JSON.parse(localStorage.getItem(STORE_KEY) || '{}')); }
  catch (e) { cfg = Object.assign({}, DEFAULTS); }
  const saveCfg = () => { try { localStorage.setItem(STORE_KEY, JSON.stringify(cfg)); } catch (e) {} };

  const TB = (window.__N1_TROPHY_BOW__ = { version: '1.0.1', cfg, main: null, refresh: null });

  // Catch `main` and `BowAssetLoader` at startup (even in lobby before joining a match)
  function trapProp(name, cb) {
    try {
      Object.defineProperty(Object.prototype, name, {
        configurable: true,
        set(v) {
          Object.defineProperty(this, name, { value: v, writable: true, configurable: true, enumerable: true });
          try { cb(this); } catch (e) {}
        },
      });
    } catch (e) {}
  }
  const untrapProp = (name) => { try { delete Object.prototype[name]; } catch (e) {} };
  trapProp('mainInfoTextManager', (o) => {
    TB.main = o;
    if (!window.capturedMo) window.capturedMo = o;
    untrapProp('mainInfoTextManager');
  });
  setTimeout(() => untrapProp('mainInfoTextManager'), 60000);

  let protoPatched = false;
  function patchBowLoaderProto(proto) {
    if (!proto || protoPatched || typeof proto.setConfig !== 'function') return;
    protoPatched = true;
    const origSetConfig = proto.setConfig;
    proto.setConfig = function (opts) {
      if (opts && cfg.mode !== 'off') {
        const pl = getMyPlayer();
        const isMyBow = !!(pl && pl.bowWeapon && pl.bowWeapon.bowAssetLoader === this);
        if (isMyBow) {
          const ov = resolveOverride(opts.bowId, opts.skins);
          if (ov) {
            return origSetConfig.call(this, Object.assign({}, opts, { bowId: ov.bowId, skins: ov.skins }));
          }
        }
      }
      return origSetConfig.call(this, opts);
    };
  }
  trapProp('arrowObjectsConfig', (o) => {
    if (o && typeof o.setConfig === 'function' && typeof o.waitForLoad === 'function') {
      patchBowLoaderProto(Object.getPrototypeOf(o));
      untrapProp('arrowObjectsConfig');
    }
  });
  setTimeout(() => untrapProp('arrowObjectsConfig'), 60000);

  function getMain() { return TB.main || (H.mo ? H.mo() : null) || window.capturedMo || null; }
  function getMyPlayer() {
    const mo = getMain();
    const g = mo && mo.gameManager && mo.gameManager.activeGame;
    try { return g && g.getMyPlayer ? g.getMyPlayer() : null; } catch (e) { return null; }
  }

  // Discover all tournament / trophy & bow skins dynamically from live shopConfig
  function listAllBowSkins() {
    const mo = getMain();
    const map = mo && mo.skins && mo.skins.purchasableItems;
    const trophies = [];
    const byBow = {};
    if (map && typeof map.forEach === 'function') {
      map.forEach((it, id) => {
        if (!it || !it.bowSkin || !it.bowSkin.bowId) return;
        const bid = it.bowSkin.bowId;
        if (!byBow[bid]) byBow[bid] = { handles: [], tips: [] };
        const isTip = /Tip$/i.test(id) || (it.categories && it.categories.some((c) => /Tip$/i.test(c)));
        (isTip ? byBow[bid].tips : byBow[bid].handles).push({ id, skins: it.bowSkin.skins || [id], bowId: bid });
        if (/tournament|trophy|winner/i.test(id) || (it.price || 0) >= 999999) {
          trophies.push({ id, bowId: bid, skins: it.bowSkin.skins || [id] });
        }
      });
    }
    // Always guarantee known Tournament 1 & 2 entries even before shopConfig finishes loading
    for (const known of ['mediumBowTournament1WinnerHandle', 'mediumBowTournament2WinnerHandle']) {
      if (!trophies.some((t) => t.id === known)) {
        trophies.push({ id: known, bowId: 'mediumBow', skins: [known] });
      }
    }
    trophies.sort((a, b) => a.id.localeCompare(b.id));
    return { trophies, byBow };
  }

  function resolveOverride(bowId, origSkins) {
    if (cfg.mode === 'off') return null;
    const { trophies, byBow } = listAllBowSkins();

    // Dynamic tournament/trophy id selection (e.g. 'id:mediumBowTournament1WinnerHandle')
    if (cfg.mode.startsWith('id:')) {
      const targetId = cfg.mode.slice(3);
      const found = trophies.find((t) => t.id === targetId);
      const targetBowId = (found && found.bowId) || 'mediumBow';
      if (bowId !== targetBowId && !cfg.forceAllClasses) return null;
      const baseSkins = (found && found.skins) ? found.skins.slice() : [targetId];
      if (cfg.keepTip && bowId === targetBowId && Array.isArray(origSkins)) {
        for (const s of origSkins) if (/Tip$/i.test(s) && !baseSkins.includes(s)) baseSkins.push(s);
      }
      return { bowId: targetBowId, skins: baseSkins };
    }

    if (cfg.mode === 'pelican') {
      const list = byBow[bowId];
      const hit = list && [...list.handles, ...list.tips].find((x) => /PelicanWarrior/i.test(x.id));
      const fallback = `${bowId}PelicanWarriorHandle`;
      return { bowId, skins: hit ? hit.skins.slice() : [fallback] };
    }

    if (cfg.mode === 'golden') {
      const list = byBow[bowId];
      const skins = [];
      if (list) {
        const h = list.handles.find((x) => /Golden/i.test(x.id));
        const t = list.tips.find((x) => /Golden/i.test(x.id));
        if (h) skins.push(...h.skins);
        if (t) skins.push(...t.skins);
      }
      if (!skins.length) skins.push(`${bowId}GoldenHandle`, `${bowId}GoldenTip`);
      return { bowId, skins };
    }

    if (cfg.mode === 'custom') {
      const skins = [];
      if (cfg.customHandle) skins.push(cfg.customHandle);
      if (cfg.customTip) skins.push(cfg.customTip);
      if (!skins.length) return null;
      // Match bowId to customHandle/customTip prefix if forceAllClasses is on
      let outBowId = bowId;
      const sample = cfg.customHandle || cfg.customTip;
      const m = sample.match(/^(smallBow|mediumBow|largeBow|smallCrossbow|repeatingCrossbow|largeCrossbow)/);
      if (m && m[1] !== bowId) {
        if (!cfg.forceAllClasses) return null;
        outBowId = m[1];
      }
      return { bowId: outBowId, skins };
    }

    return null;
  }

  // ------------------------------------------------------------------
  // Hook ONLY our own player's bowAssetLoader.setConfig (100% local)
  // ------------------------------------------------------------------
  const patchedLoaders = new WeakSet();
  function ensurePlayerHook() {
    const pl = getMyPlayer();
    if (!pl || !pl.bowWeapon || !pl.bowWeapon.bowAssetLoader) return false;
    const loader = pl.bowWeapon.bowAssetLoader;
    if (!protoPatched) patchBowLoaderProto(Object.getPrototypeOf(loader));
    if (!protoPatched && !patchedLoaders.has(loader)) {
      patchedLoaders.add(loader);
      const origSetConfig = loader.setConfig.bind(loader);
      loader.setConfig = function (opts) {
        if (opts && cfg.mode !== 'off') {
          const ov = resolveOverride(opts.bowId, opts.skins);
          if (ov) return origSetConfig(Object.assign({}, opts, { bowId: ov.bowId, skins: ov.skins }));
        }
        return origSetConfig(opts);
      };
    }
    return true;
  }

  function applyNow() {
    const ok = ensurePlayerHook();
    const pl = getMyPlayer();
    if (pl && pl.bowWeapon && typeof pl.bowWeapon.updateBowAsset === 'function') {
      try {
        pl.bowWeapon.updateBowAsset();
        const mo = getMain();
        if (mo && mo.renderer && mo.renderer.renderWorthyEventHappened) mo.renderer.renderWorthyEventHappened();
        return true;
      } catch (e) { console.warn('[TrophyBow] apply error', e); }
    }
    return ok;
  }
  TB.refresh = applyNow;

  // Lightweight watcher: reapplies once when entering a match or changing weapon
  let lastAppliedLoader = null;
  setInterval(() => {
    const pl = getMyPlayer();
    const loader = pl && pl.bowWeapon && pl.bowWeapon.bowAssetLoader;
    if (loader && loader !== lastAppliedLoader) {
      lastAppliedLoader = loader;
      if (cfg.mode !== 'off') applyNow();
    }
  }, 500);

  // ------------------------------------------------------------------
  // Compact UI Picker (Desktop + Mobile Touch Friendly, Draggable FAB)
  // ------------------------------------------------------------------
  H.style('n1-tb-css', `
    #n1-tb-fab {
      position: fixed; left: 12px; bottom: 112px; z-index: 2147482650;
      padding: 6px 11px; border-radius: 999px; border: 1px solid rgba(250,204,21,.55);
      background: rgba(15,20,34,.85); color: #fef08a; font: 700 11px/1 system-ui,-apple-system,sans-serif;
      letter-spacing: .6px; cursor: grab; backdrop-filter: blur(8px);
      box-shadow: 0 4px 14px rgba(0,0,0,.45); user-select: none; touch-action: none;
    }
    #n1-tb-fab.off { border-color: rgba(148,163,184,.35); color: #cbd5e1; opacity: .75; }
    #n1-tb-panel {
      position: fixed; left: 12px; bottom: 152px; z-index: 2147482651;
      width: min(330px, calc(100vw - 24px)); max-height: min(74vh, 520px); overflow-y: auto;
      background: rgba(10,15,28,.95); color: #e2e8f0; border: 1px solid rgba(250,204,21,.4);
      border-radius: 13px; padding: 13px; font: 500 12px/1.4 system-ui,-apple-system,sans-serif;
      box-shadow: 0 18px 46px rgba(0,0,0,.7); backdrop-filter: blur(14px); display: none;
    }
    #n1-tb-panel.open { display: block; }
    #n1-tb-panel .hdr { display: flex; align-items: center; justify-content: space-between; margin-bottom: 8px; }
    #n1-tb-panel .title { font: 800 13px/1 system-ui,sans-serif; letter-spacing: .8px; color: #fde047; }
    #n1-tb-panel .sec { margin: 9px 0 5px; font: 700 10px/1 system-ui,sans-serif; letter-spacing: 1px; color: #94a3b8; text-transform: uppercase; }
    #n1-tb-panel .chips { display: flex; flex-wrap: wrap; gap: 5px; }
    #n1-tb-panel button.chip {
      background: rgba(30,41,59,.9); color: #f1f5f9; border: 1px solid rgba(148,163,184,.3);
      border-radius: 8px; padding: 6px 9px; font: 600 11px/1.2 system-ui,sans-serif; cursor: pointer;
    }
    #n1-tb-panel button.chip.act { background: rgba(250,204,21,.22); border-color: #facc15; color: #fef9c3; }
    #n1-tb-panel select {
      width: 100%; background: rgba(30,41,59,.9); color: #f1f5f9; border: 1px solid rgba(148,163,184,.3);
      border-radius: 8px; padding: 6px 8px; font: 600 11px/1.2 system-ui,sans-serif; margin-top: 4px;
    }
    #n1-tb-panel .row { display: flex; align-items: center; justify-content: space-between; gap: 8px; margin: 7px 0; }
    #n1-tb-panel .hint { margin-top: 8px; font-size: 10px; color: #64748b; }
  `);

  let fab = null, panel = null;
  function prettyName(id) {
    return id
      .replace(/^(smallBow|mediumBow|largeBow|smallCrossbow|repeatingCrossbow|largeCrossbow)/, '')
      .replace(/(Handle|Tip)$/, ' $1')
      .replace(/([a-z])([A-Z0-9])/g, '$1 $2')
      .replace(/([0-9])([A-Z])/g, '$1 $2')
      .trim() || id;
  }

  function renderPanel() {
    if (!panel) return;
    const { trophies, byBow } = listAllBowSkins();
    const pl = getMyPlayer();
    const curBowId = (pl && pl.bowWeapon && pl.bowWeapon.bowWeaponTypeId) || 'mediumBow';

    const allHandles = [];
    const allTips = [];
    for (const [bid, grp] of Object.entries(byBow)) {
      for (const h of grp.handles) allHandles.push({ id: h.id, label: `[${bid}] ${prettyName(h.id)}` });
      for (const t of grp.tips) allTips.push({ id: t.id, label: `[${bid}] ${prettyName(t.id)}` });
    }
    allHandles.sort((a, b) => a.label.localeCompare(b.label));
    allTips.sort((a, b) => a.label.localeCompare(b.label));

    panel.innerHTML = `
      <div class="hdr">
        <span class="title">🏆 TROPHY BOW SWITCHER</span>
        <button class="chip" id="tb-x">✕</button>
      </div>

      <div class="sec">Trophy &amp; Exclusive Bows</div>
      <div class="chips" id="tb-modes">
        <button class="chip ${cfg.mode === 'off' ? 'act' : ''}" data-m="off">Off (Original)</button>
        ${trophies.map((t) => `<button class="chip ${cfg.mode === 'id:' + t.id ? 'act' : ''}" data-m="id:${t.id}">🏆 ${prettyName(t.id)}</button>`).join('')}
        <button class="chip ${cfg.mode === 'pelican' ? 'act' : ''}" data-m="pelican">Pelican Warrior</button>
        <button class="chip ${cfg.mode === 'golden' ? 'act' : ''}" data-m="golden">Golden Bow</button>
        <button class="chip ${cfg.mode === 'custom' ? 'act' : ''}" data-m="custom">Custom Any Skin</button>
      </div>

      <div id="tb-custom-box" style="display:${cfg.mode === 'custom' ? 'block' : 'none'};margin-top:8px">
        <div class="sec">Custom Bow Skin (${curBowId})</div>
        <select id="tb-ch">
          <option value="">(None / Default Handle)</option>
          ${allHandles.map((x) => `<option value="${x.id}"${cfg.customHandle === x.id ? ' selected' : ''}>${x.label}</option>`).join('')}
        </select>
        <select id="tb-ct">
          <option value="">(None / Default Tip)</option>
          ${allTips.map((x) => `<option value="${x.id}"${cfg.customTip === x.id ? ' selected' : ''}>${x.label}</option>`).join('')}
        </select>
      </div>

      <div class="row" style="margin-top:10px">
        <span>Apply to all bow classes</span>
        <button class="chip ${cfg.forceAllClasses ? 'act' : ''}" id="tb-all">${cfg.forceAllClasses ? 'ON' : 'OFF'}</button>
      </div>
      <div class="row">
        <span>Keep my equipped bow tip</span>
        <button class="chip ${cfg.keepTip ? 'act' : ''}" id="tb-tip">${cfg.keepTip ? 'ON' : 'OFF'}</button>
      </div>
      <div class="hint" id="tb-status" style="color:#93c5fd">${getMyPlayer() && getMyPlayer().bowWeapon ? `Status: Live (${curBowId}) · ${cfg.mode === 'off' ? 'Original' : 'Override active'}` : (getMain() ? 'Status: Engine ready — spawn in a match to see your bow' : 'Status: Waiting for game engine...')}</div>
      <div class="hint">Local visual only (your screen only; never sent to server). Drag button to move (resets on reload). Hotkey: Alt+B / Ctrl+Shift+B.</div>
    `;

    panel.querySelector('#tb-x').onclick = () => togglePanel(false);
    panel.querySelectorAll('[data-m]').forEach((b) => {
      b.onclick = () => {
        cfg.mode = b.dataset.m;
        saveCfg();
        if (fab) fab.classList.toggle('off', cfg.mode === 'off');
        applyNow();
        renderPanel();
      };
    });
    const ch = panel.querySelector('#tb-ch'), ct = panel.querySelector('#tb-ct');
    if (ch) ch.onchange = (e) => { cfg.customHandle = e.target.value; saveCfg(); applyNow(); };
    if (ct) ct.onchange = (e) => { cfg.customTip = e.target.value; saveCfg(); applyNow(); };
    panel.querySelector('#tb-all').onclick = () => { cfg.forceAllClasses = !cfg.forceAllClasses; saveCfg(); applyNow(); renderPanel(); };
    panel.querySelector('#tb-tip').onclick = () => { cfg.keepTip = !cfg.keepTip; saveCfg(); applyNow(); renderPanel(); };
  }

  function togglePanel(force) {
    if (!panel) return;
    const open = typeof force === 'boolean' ? force : !panel.classList.contains('open');
    if (open && document.pointerLockElement) {
      try { document.exitPointerLock(); } catch (e) {}
    }
    panel.classList.toggle('open', open);
    if (open) renderPanel();
  }

  function buildUI() {
    if (document.getElementById('n1-tb-fab')) return;
    fab = document.createElement('button');
    fab.id = 'n1-tb-fab';
    fab.textContent = '🏆 BOW';
    fab.classList.toggle('off', cfg.mode === 'off');
    fab.title = 'Trophy Bow Switcher (Alt+B / Ctrl+Shift+B) — Drag to move (resets on reload)';

    let dragging = false, moved = false, sx = 0, sy = 0, ol = 0, ot = 0, pid = null;
    fab.addEventListener('pointerdown', (e) => {
      if (e.button !== 0 && e.pointerType === 'mouse') return;
      e.stopPropagation();
      dragging = true; moved = false; pid = e.pointerId;
      sx = e.clientX; sy = e.clientY;
      const r = fab.getBoundingClientRect(); ol = r.left; ot = r.top;
      try { fab.setPointerCapture(pid); } catch (err) {}
    });
    fab.addEventListener('pointermove', (e) => {
      if (!dragging || e.pointerId !== pid) return;
      const dx = e.clientX - sx, dy = e.clientY - sy;
      if (!moved) { if (Math.hypot(dx, dy) < 6) return; moved = true; }
      const r = fab.getBoundingClientRect();
      const nx = Math.max(4, Math.min((window.innerWidth || 1000) - r.width - 4, ol + dx));
      const ny = Math.max(4, Math.min((window.innerHeight || 700) - r.height - 4, ot + dy));
      fab.style.left = Math.round(nx) + 'px';
      fab.style.top = Math.round(ny) + 'px';
      fab.style.bottom = 'auto';
    });
    const endDrag = (e) => {
      if (!dragging || (pid !== null && e.pointerId !== pid)) return;
      dragging = false;
      try { fab.releasePointerCapture(pid); } catch (err) {}
      pid = null;
    };
    fab.addEventListener('pointerup', endDrag);
    fab.addEventListener('pointercancel', endDrag);
    fab.addEventListener('click', (e) => {
      e.stopPropagation();
      if (moved) { moved = false; return; }
      togglePanel();
    });
    document.body.appendChild(fab);

    panel = document.createElement('div');
    panel.id = 'n1-tb-panel';
    panel.addEventListener('pointerdown', (e) => e.stopPropagation());
    panel.addEventListener('keydown', (e) => e.stopPropagation());
    document.body.appendChild(panel);
  }

  window.addEventListener('keydown', (e) => {
    const tag = document.activeElement && document.activeElement.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
    if ((e.altKey && !e.ctrlKey && !e.metaKey && e.code === 'KeyB') || (e.ctrlKey && e.shiftKey && !e.altKey && e.code === 'KeyB')) {
      e.preventDefault(); togglePanel();
    } else if (e.code === 'Escape' && panel && panel.classList.contains('open')) {
      togglePanel(false);
    }
  }, true);

  H.whenBody(buildUI);
})();
