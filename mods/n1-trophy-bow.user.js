// ==UserScript==
// @name         N1 Trophy Bow Switcher (Local Visual)
// @namespace    shellne.n1.trophy-bow
// @version      1.1.0
// @description  Switch your own bow's local visual appearance to Tournament Trophy Bows (or any official bow skin in shopConfig) with free bow tip selection on your own screen only. Never modifies server data or other players.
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
    mode: 'off',       // 'off' | 'id:...' | 'pelican' | 'golden' | 'custom'
    customHandle: '',  // skin id for custom handle
    customTip: '',     // skin id for custom tip (legacy / custom mode)
    tipMode: 'keep',   // 'keep' (keep equipped tip, auto-mapped across classes) | 'default' (bare default tip) | '<exactTipSkinId>'
    forceAllClasses: true, // when using a mediumBow-only trophy skin, also show it on other bow classes
    keepTip: true,     // legacy flag kept in sync with tipMode
  };
  let cfg;
  try { cfg = Object.assign({}, DEFAULTS, JSON.parse(localStorage.getItem(STORE_KEY) || '{}')); }
  catch (e) { cfg = Object.assign({}, DEFAULTS); }
  // Migrate older configs smoothly: default to keeping the player's equipped tip instead of stripping it
  if (!cfg.tipMode) cfg.tipMode = 'keep';
  const saveCfg = () => { try { localStorage.setItem(STORE_KEY, JSON.stringify(cfg)); } catch (e) {} };

  const TB = (window.__N1_TROPHY_BOW__ = { version: '1.1.0', cfg, main: null, refresh: null });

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

  const BOW_PREFIX_RX = /^(smallBow|mediumBow|largeBow|smallCrossbow|repeatingCrossbow|largeCrossbow)/;

  // Map a tip skin ID from one bow class (e.g. smallBowDragonTip) to targetBowId (e.g. mediumBowDragonTip) if available
  function resolveTipForBow(tipSkinId, targetBowId, byBow) {
    if (!tipSkinId) return null;
    const tips = (byBow[targetBowId] && byBow[targetBowId].tips) || [];
    const exact = tips.find((t) => t.id === tipSkinId);
    if (exact) return exact.skins.slice();
    const suffix = tipSkinId.replace(BOW_PREFIX_RX, '');
    if (suffix && /Tip$/i.test(suffix)) {
      const mappedId = targetBowId + suffix;
      const mapped = tips.find((t) => t.id === mappedId);
      if (mapped) return mapped.skins.slice();
      if (tipSkinId.startsWith(targetBowId)) return [tipSkinId];
    }
    return null;
  }

  function appendChosenTip(baseSkins, targetBowId, origSkins, byBow, presetTipId) {
    const out = baseSkins.slice();
    const mode = cfg.tipMode || 'keep';
    // 1. Explicit bare default tip: strip any tip skins
    if (mode === 'default') {
      return out.filter((s) => !/Tip$/i.test(s));
    }
    // 2. Explicit user-chosen tip skin (works on ANY mode: Trophy 1, Trophy 2, Pelican, Golden, Custom!)
    if (mode !== 'keep') {
      const stripped = out.filter((s) => !/Tip$/i.test(s));
      const resolved = resolveTipForBow(mode, targetBowId, byBow) || (mode.startsWith(targetBowId) ? [mode] : null);
      if (resolved) {
        for (const s of resolved) if (!stripped.includes(s)) stripped.push(s);
        return stripped;
      }
      return stripped;
    }
    // 3. 'keep' mode: if the preset has an official Trophy/Tournament tip in shopConfig, prefer it; otherwise preserve player's equipped tip (mapped across bow classes if needed!)
    if (presetTipId) {
      const pt = resolveTipForBow(presetTipId, targetBowId, byBow);
      if (pt) {
        for (const s of pt) if (!out.includes(s)) out.push(s);
        return out;
      }
    }
    if (Array.isArray(origSkins)) {
      for (const s of origSkins) {
        if (/Tip$/i.test(s) && !/DefaultTip$/i.test(s)) {
          const mapped = resolveTipForBow(s, targetBowId, byBow);
          if (mapped) {
            for (const ms of mapped) if (!out.includes(ms)) out.push(ms);
            return out;
          }
        }
      }
    }
    return out;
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
      // Auto-check if Narrow One ever ships a matching Tournament*Tip in shopConfig
      const candidateTipId = /Handle$/i.test(targetId) ? targetId.replace(/Handle$/i, 'Tip') : null;
      const hasOfficialTip = candidateTipId && byBow[targetBowId] && byBow[targetBowId].tips.some((t) => t.id === candidateTipId);
      const finalSkins = appendChosenTip(baseSkins, targetBowId, origSkins, byBow, hasOfficialTip ? candidateTipId : null);
      return { bowId: targetBowId, skins: finalSkins };
    }

    if (cfg.mode === 'pelican') {
      const list = byBow[bowId];
      const hit = list && [...list.handles, ...list.tips].find((x) => /PelicanWarrior/i.test(x.id));
      const fallback = `${bowId}PelicanWarriorHandle`;
      const baseSkins = hit ? hit.skins.slice() : [fallback];
      // For bows (which only have PelicanWarriorHandle), allow free/kept tip; for crossbows (which have PelicanWarriorTip), keep user handle + allow override
      const isCrossbowTipOnly = hit && /Tip$/i.test(hit.id);
      if (isCrossbowTipOnly) {
        const out = [];
        if (Array.isArray(origSkins)) {
          for (const s of origSkins) if (!/Tip$/i.test(s)) out.push(s);
        }
        return { bowId, skins: appendChosenTip(out.concat(baseSkins), bowId, origSkins, byBow, hit.id) };
      }
      return { bowId, skins: appendChosenTip(baseSkins, bowId, origSkins, byBow, null) };
    }

    if (cfg.mode === 'golden') {
      const list = byBow[bowId];
      const h = list && list.handles.find((x) => /Golden/i.test(x.id));
      const t = list && list.tips.find((x) => /Golden/i.test(x.id));
      const baseSkins = h ? h.skins.slice() : [`${bowId}GoldenHandle`];
      const goldenTipId = t ? t.id : `${bowId}GoldenTip`;
      return { bowId, skins: appendChosenTip(baseSkins, bowId, origSkins, byBow, goldenTipId) };
    }

    if (cfg.mode === 'custom') {
      const baseSkins = [];
      if (cfg.customHandle) baseSkins.push(cfg.customHandle);
      let outBowId = bowId;
      const sample = cfg.customHandle || (cfg.tipMode !== 'keep' && cfg.tipMode !== 'default' ? cfg.tipMode : '') || cfg.customTip;
      const m = sample && sample.match(BOW_PREFIX_RX);
      if (m && m[1] !== bowId) {
        if (!cfg.forceAllClasses) return null;
        outBowId = m[1];
      }
      const skins = appendChosenTip(baseSkins, outBowId, origSkins, byBow, null);
      if (!skins.length) return null;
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
      letter-spacing: .6px; cursor: grab;
      box-shadow: 0 4px 14px rgba(0,0,0,.45); user-select: none; touch-action: none;
    }
    #n1-tb-fab.off { border-color: rgba(148,163,184,.35); color: #cbd5e1; opacity: .75; }
    #n1-tb-panel {
      position: fixed; left: 12px; bottom: 152px; z-index: 2147482651;
      width: min(330px, calc(100vw - 24px)); max-height: min(74vh, 520px); overflow-y: auto;
      background: rgba(10,15,28,.95); color: #e2e8f0; border: 1px solid rgba(250,204,21,.4);
      border-radius: 13px; padding: 13px; font: 500 12px/1.4 system-ui,-apple-system,sans-serif;
      box-shadow: 0 18px 46px rgba(0,0,0,.7); display: none;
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

  function getActiveTargetBowId(trophies, curBowId) {
    if (cfg.mode.startsWith('id:')) {
      const tid = cfg.mode.slice(3);
      const found = trophies.find((t) => t.id === tid);
      return (found && found.bowId) || 'mediumBow';
    }
    if (cfg.mode === 'custom' && cfg.customHandle) {
      const m = cfg.customHandle.match(BOW_PREFIX_RX);
      if (m) return m[1];
    }
    return curBowId || 'mediumBow';
  }

  function renderPanel() {
    if (!panel) return;
    const { trophies, byBow } = listAllBowSkins();
    const pl = getMyPlayer();
    const curBowId = (pl && pl.bowWeapon && pl.bowWeapon.bowWeaponTypeId) || 'mediumBow';
    const targetBowId = getActiveTargetBowId(trophies, curBowId);

    const allHandles = [];
    for (const [bid, grp] of Object.entries(byBow)) {
      for (const h of grp.handles) allHandles.push({ id: h.id, label: `[${bid}] ${prettyName(h.id)}` });
    }
    allHandles.sort((a, b) => a.label.localeCompare(b.label));

    // Tips for the active target bow model (e.g. all 24 mediumBow*Tip skins when using Tournament Trophy Bows)
    const targetTips = ((byBow[targetBowId] && byBow[targetBowId].tips) || [])
      .map((t) => ({ id: t.id, label: prettyName(t.id) }))
      .sort((a, b) => a.label.localeCompare(b.label));

    // Quick favorite tip presets for 1-click pairing with Trophy Bows
    const quickTipSuffixes = [
      { id: 'keep', label: 'My Equipped' },
      { suffix: 'GoldenTip', label: 'Golden' },
      { suffix: 'LostCrownTip', label: 'Lost Crown' },
      { suffix: 'DragonTip', label: 'Dragon' },
      { suffix: 'SamuraiTip', label: 'Samurai' },
      { id: 'default', label: 'Bare Default' },
    ];
    const quickTips = quickTipSuffixes.map((q) => {
      if (q.id) return q;
      const tid = targetBowId + q.suffix;
      return { id: tid, label: q.label };
    });

    const activeTipMode = cfg.tipMode || 'keep';

    panel.innerHTML = `
      <div class="hdr">
        <span class="title">TROPHY BOW SWITCHER</span>
        <button class="chip" id="tb-x">X</button>
      </div>

      <div class="sec">Trophy &amp; Exclusive Bows</div>
      <div class="chips" id="tb-modes">
        <button class="chip ${cfg.mode === 'off' ? 'act' : ''}" data-m="off">Off (Original)</button>
        ${trophies.map((t) => `<button class="chip ${cfg.mode === 'id:' + t.id ? 'act' : ''}" data-m="id:${t.id}">${prettyName(t.id)}</button>`).join('')}
        <button class="chip ${cfg.mode === 'pelican' ? 'act' : ''}" data-m="pelican">Pelican Warrior</button>
        <button class="chip ${cfg.mode === 'golden' ? 'act' : ''}" data-m="golden">Golden Bow</button>
        <button class="chip ${cfg.mode === 'custom' ? 'act' : ''}" data-m="custom">Custom Any Skin</button>
      </div>

      <div id="tb-custom-box" style="display:${cfg.mode === 'custom' ? 'block' : 'none'};margin-top:8px">
        <div class="sec">Custom Bow Handle (${curBowId})</div>
        <select id="tb-ch">
          <option value="">(None / Default Handle)</option>
          ${allHandles.map((x) => `<option value="${x.id}"${cfg.customHandle === x.id ? ' selected' : ''}>${x.label}</option>`).join('')}
        </select>
      </div>

      <div id="tb-tip-box" style="display:${cfg.mode === 'off' ? 'none' : 'block'};margin-top:10px">
        <div class="sec">Bow Tip (Free Choice · ${targetBowId})</div>
        <div class="chips" style="margin-bottom:6px">
          ${quickTips.map((q) => `<button class="chip ${activeTipMode === q.id ? 'act' : ''}" data-tip="${q.id}">${q.label}</button>`).join('')}
        </div>
        <select id="tb-ct">
          <option value="keep"${activeTipMode === 'keep' ? ' selected' : ''}>Keep My Equipped Tip (Auto-Match)</option>
          <option value="default"${activeTipMode === 'default' ? ' selected' : ''}>Bare Default Tip</option>
          ${targetTips.map((x) => `<option value="${x.id}"${activeTipMode === x.id ? ' selected' : ''}>${x.label}</option>`).join('')}
        </select>
      </div>

      <div class="row" style="margin-top:10px">
        <span>Apply to all bow classes</span>
        <button class="chip ${cfg.forceAllClasses ? 'act' : ''}" id="tb-all">${cfg.forceAllClasses ? 'ON' : 'OFF'}</button>
      </div>
      <div class="hint" id="tb-status" style="color:#52f0f0">${getMyPlayer() && getMyPlayer().bowWeapon ? `Status: Live (${curBowId}) · ${cfg.mode === 'off' ? 'Original' : 'Override active'}` : (getMain() ? 'Status: Engine ready — spawn in a match to see your bow' : 'Status: Waiting for game engine...')}</div>
      <div class="hint">Note: Official Narrow One has Trophy Handles only (no Trophy Tip exists), so you can freely keep your equipped tip or pick any tip above. Local visual only. Hotkey: Alt+B / Ctrl+Shift+B.</div>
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
    panel.querySelectorAll('[data-tip]').forEach((b) => {
      b.onclick = () => {
        cfg.tipMode = b.dataset.tip;
        cfg.keepTip = cfg.tipMode === 'keep';
        saveCfg();
        applyNow();
        renderPanel();
      };
    });
    const ch = panel.querySelector('#tb-ch'), ct = panel.querySelector('#tb-ct');
    if (ch) ch.onchange = (e) => { cfg.customHandle = e.target.value; saveCfg(); applyNow(); renderPanel(); };
    if (ct) ct.onchange = (e) => {
      cfg.tipMode = e.target.value || 'keep';
      cfg.keepTip = cfg.tipMode === 'keep';
      saveCfg();
      applyNow();
      renderPanel();
    };
    panel.querySelector('#tb-all').onclick = () => { cfg.forceAllClasses = !cfg.forceAllClasses; saveCfg(); applyNow(); renderPanel(); };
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
    fab.textContent = 'BOW';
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

/* === N1_SUMI_UI_THEME_v1 === */
(function(){
  try {
    var FONT_ID = 'n1-rawbrush-font-css';
    var STYLE_ID = 'n1-sumi-theme-trophy-bow';
    var inject = function() {
      var head = document.head || document.documentElement;
      if (!head) return;
      if (!document.getElementById(FONT_ID)) {
        var fu = (window.__N1_UI_KIT__ && window.__N1_UI_KIT__.fontUri) || "data:font/woff;base64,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";
        var fs = document.createElement('style');
        fs.id = FONT_ID;
        fs.textContent = "@font-face{font-family:'N1RawBrush';font-style:normal;font-weight:400;font-display:swap;src:url(" + fu + ") format('woff');}";
        head.appendChild(fs);
      }
      var st = document.getElementById(STYLE_ID);
      if (!st) {
        st = document.createElement('style');
        st.id = STYLE_ID;
        st.textContent = `#n1-tb-panel {
  background: rgba(14, 16, 21, 0.92) !important;
  color: #f4f2ec !important;
  border: 2px solid #c8a449 !important;
  border-radius: 2px !important;
  backdrop-filter: none !important;
  -webkit-backdrop-filter: none !important;
  box-shadow: inset 0 0 0 1px rgba(244, 226, 166, 0.22), 0 0 0 2px #08090c, 0 16px 42px rgba(0, 0, 0, 0.76) !important;
}
#n1-tb-panel h1, #n1-tb-panel h2, #n1-tb-panel h3, #n1-tb-panel .title, #n1-tb-panel .hdr {
  font-family: 'N1RawBrush', system-ui, sans-serif !important;
  letter-spacing: 0.05em !important;
  color: #ffffff !important;
  text-shadow: 1px 1px 0 #08090c !important;
}
#n1-tb-panel button {
  border-radius: 2px !important;
  border: 1px solid rgba(255, 255, 255, 0.26) !important;
  background: rgba(24, 27, 34, 0.92) !important;
  color: #f4f2ec !important;
  font-family: 'N1RawBrush', system-ui, sans-serif !important;
  letter-spacing: 0.04em !important;
  box-shadow: inset 0 0 0 1px rgba(0, 0, 0, 0.55) !important;
  transition: border-color .12s ease, background .12s ease, color .12s ease !important;
}
#n1-tb-panel button:hover {
  border-color: #f4e2a6 !important;
  background: rgba(200, 164, 73, 0.28) !important;
  color: #ffe370 !important;
}
#n1-tb-panel input[type='text'], #n1-tb-panel input[type='number'], #n1-tb-panel select {
  background: rgba(10, 12, 16, 0.94) !important;
  color: #52f0f0 !important;
  border: 1px solid rgba(200, 164, 73, 0.5) !important;
  border-radius: 2px !important;
}
#n1-tb-panel input[type='range'], #n1-tb-panel input[type='checkbox'] {
  accent-color: #c8a449 !important;
}
#n1-tb-fab {
  background: url(data:image/webp;base64,UklGRgwEAABXRUJQVlA4WAoAAAAQAAAAnwAAoQAAQUxQSCgCAAABkKRtb9s4vMqUJKcRQaVKXuWY3d1pJnCA2dUTzAGaBEhK+R/QziIiHLFt40jyIcB2z7XZmvwDPj17XcUnEVFKtVZ6Ut0NGaKUqPPWl2GtfhpK09Q5rW2zlAzvlmnSLinGGA0Xr09CeH+xz8yZxytzzpkz/waJMAtPVc66ASNakpWvbHnbX7wOof01X8LSfE8hzHi5hqWldAgyOOqwgYUOO1RUxgBGNjA0ngUMrWxaVqx2zBmCmLcrc5ZGsVnIPQzJoj9xKU+0JnfXtwB0fWfBHaLh+8uPi6//vOYfL+/ZDo3JzXy7+ee1nV8PwhbXXwH0X5uvwwg6WnzhoAe7kNZ3/7sQwwwa7D8qhKEt337LdQjhA2K/WraQ9xbj6D7K97wPQTyuBRe8N8AQmYGbBR3co2SvazA+Knz9avHiv+Oeg98AV/7DfecFugBvsXdlC5UwTfHS+i5EfBxD9kua8qVsz/tEeANHj/PK4sOB48Z5gfJdLP7vgpAHacEB775cBwLxvNlxY7+TEPLOdyR8wNuvcx9M7iMdHO8rwJBX8mZKv3X5cQ4gL+eHSxtUeU0HAJQXdizr1RZKXt0h1AtJXuIBkOV1lgQvL7sRNnjYGAMCLUADZ2j20Ooq1L26FDKu8MSkWhVi2BKWCWbzNP8iMq49PTNmXYomhBdviaIpMqSNRFJ2Un++fiEOMpSSns/2kpTDGJUR5dosD0LJkFFNRPmLsWvJ27MATwFWUDggvgEAABAPAJ0BKqAAogA+SSKNRKQiIRU0AEAEhLS3bq6YBMIj/Wa6zcFeKWtobGYk+yHM4AQELeCL6/k/mZmhdgCvF93d5fYUwRpcfz6puw9bvChZ4nXi+8gzqArxfd49rqYvXKYM/hXz31r1FCpY68g9VGJXTpSdkqqTidV4isZLrSzSOAD+/yrZWYHgKZR4IHLNxyz8BLOfB7xrzWRM6fOwrknWHW/kTz012JY1i1nKjvs3jRi18bwIjgXWnneLgIpnqj3/x56se7WCvXqRbQlF6pstW5C5wA+KsNt0VFcvBr6SMnSpz2xMNEdvfQTZR6EmemYT1Mffcys8bQCtAiBok66PjPyFAHoB9e4E0VZLT9ShtRlMxObyTeBi7fQC2OEqStfwGHJI5Q7AUrPlMuHWo02xcMAUeJKO14v3rH946mMve7QafEIJrpYJlVq2/R/OQIzsz54d7lxVes4mpxgQFfINWO831UMM473m0aTnX2fJSoJ59HER2adVd0oEsaECbQGzITFgbXyhuijVvw7Ta7Hx3FKNnhsQ2G2uFD21+ycLXzXiSfidO79KtKUFRYgrCSh+QRf0NWkjQowzkAAA) center/100% 100% no-repeat, rgba(14, 16, 21, 0.90) !important;
  color: #ffffff !important;
  border: 1.5px solid #c8a449 !important;
  border-radius: 2px !important;
  backdrop-filter: none !important;
  -webkit-backdrop-filter: none !important;
  font-family: 'N1RawBrush', system-ui, sans-serif !important;
  letter-spacing: 0.05em !important;
  text-shadow: 1px 1px 0 #08090c !important;
  box-shadow: inset 0 0 0 1px rgba(0, 0, 0, 0.65), 0 6px 16px rgba(0, 0, 0, 0.62) !important;
}
#n1-tb-fab:hover {
  background: url(data:image/webp;base64,UklGRpIDAABXRUJQVlA4WAoAAAAQAAAAnwAAoQAAQUxQSFgBAAABgBzbdtvm9+Psnky8B+Wc1bejAj7g3Z8PYhMRjNi2jSMDAdruUH+79xf78jBiZEwhGQcxVwBIEABTlI72K7lpkYFKLEeb/BulX1AuCqf5MVsuyQwHw2EyGsbxu8joYloOIt3P549Z+fyZi+DyczErP5eleSxEgnmF7iOax8B9xOqF/R4rEZgH3Qd8x/JO5W7If8V952UrE3Ffg+5rsHqB8/DfcUnzYGEhqF7YPBqsW+YmNnq/RdB2V1uKRP/hvm423+u2aLus7DuvaB/njfaV/u+5Kv+dd/uP/m+1Gn7un82DWLdlcaftPvew8OB3rdA+rpu13+ve/d53P5Z9IAPnrebB+y6s27IWof++S2deI/jvu5fO6zbvvwr3MruYlrPI05iRCCldSIGWgFIgUfrpBnOL7p4Q1HJILYBALgaErEVqCSCz09PK55AJqhDKqCDUpXzENzEvAlZQOCAUAgAAkBEAnQEqoACiAD5JHIlEoqEKmBQCQllbrpdiBO3bXTrAfwqKyOIHL1gxxflfoPjIHvpAmn2bSWTsvX2X3mxPl1zlEzI6uZP2RJfBZYmWnjQwMKHEC6qLtJZYPIUjlJLL32AmY5jeuWjO0yKok5Dpf/18AL03AwTAC54t1s4+cmYn1PIayt4mwZwx9ypsULy5gCngWgAA/v+E/0jitCaODNiWi1IwVsn2ax46A8llXYLGA/j8ofAQes/48ie5d9OmiopMT9tACxGztO5Gb1Gx0jyHnnT9THRlpHfRGhtd37QINyF28UJOhRKFJqfdRM/LJDVRRlNsrH6/6w0zp7joRbxa71mX9drFybV/cht15DP7AO0v46Wioq+xLbX3xfjjEar6EBRa3ANlh+8AKnGJRK3sB0a9m5Im2XEksfzFckVCS9VDfoAw3FteSkJfnAIAJ6ve6KIJ9l9aINf15GnhV1rFJmn+8S3mwlzTecO2zWaEJCEzcN9Mdx+IyGtcrS9rTsadPO0fP0eJBAFLNUEuyQB1zcAKBc4P0T9WIPbRWRwWpnCT819twWD+JJkCNzPq/5iX5XLgLGgPLOVsMotVMsz3/eq355RQEx4vIP54fvSVhvwDE8HxrDhZ2TEwKC9H6Hd/JfvQkWICIlK+A1MRosdmYBtfeH+68acAj0Lz5lDJho9CfgC0CCza6b68elwMGAAAAA==) center/100% 100% no-repeat, #c8a449 !important;
  color: #12110e !important;
  border-color: #f4e2a6 !important;
  text-shadow: none !important;
}`;
        head.appendChild(st);
      }
    };
    inject();
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', inject, { once: true });
  } catch (e) {}
})();
/* === /N1_SUMI_UI_THEME_v1 === */
