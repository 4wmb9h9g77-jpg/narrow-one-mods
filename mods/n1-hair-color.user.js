// ==UserScript==
// @name         N1 Hair Color
// @namespace    shellne.n1.hair-color
// @version      2.1.0
// @description  HAIR COLOR button in the Looks menu: pick custom hair, eyebrow, and beard colours per class or preset with live in-match application.
// @author       shellne
// @match        *://narrow.one/*
// @grant        none
// @run-at       document-start
// @inject-into  page
// @noframes
// @downloadURL  https://raw.githubusercontent.com/4wmb9h9g77-jpg/narrow-one-mods/main/mods/n1-hair-color.user.js
// @updateURL    https://raw.githubusercontent.com/4wmb9h9g77-jpg/narrow-one-mods/main/mods/n1-hair-color.user.js
// ==/UserScript==
// Standalone Narrow One mod by shellne. Works on its own; install as many N1 mods as you like (they share one engine hook).
// Everything runs locally in your browser.
(function __n1BootHairColor() {
  'use strict';
  if (window.top !== window) return;
  if (!window.__N1_HAIR_IN_PAGE__) {
    const injectPage = () => {
      const parent = document.head || document.documentElement;
      if (!parent) { document.addEventListener('DOMContentLoaded', injectPage, { once: true }); return; }
      const s = document.createElement('script');
      s.textContent = 'window.__N1_HAIR_IN_PAGE__=1;(' + __n1BootHairColor.toString() + ')();';
      parent.appendChild(s);
      s.remove();
    };
    let inPage = false;
    try {
      const parent = document.head || document.documentElement;
      if (parent) {
        const probe = document.createElement('script');
        probe.textContent = 'window.__N1_HAIR_PROBE__=1;';
        parent.appendChild(probe);
        probe.remove();
        inPage = !!window.__N1_HAIR_PROBE__;
        try { delete window.__N1_HAIR_PROBE__; } catch (e) {}
      }
    } catch (e) {}
    if (!inPage) { injectPage(); return; }
    window.__N1_HAIR_IN_PAGE__ = 1;
  }

  if (window.__N1_HAIR_LOADED__) return;
  window.__N1_HAIR_LOADED__ = true;

  // Early main & Looks-page capture so live skin updates work even in the main menu before joining a match
  let capturedMain = null;
  let activeLooksPage = null;
  (function setupEarlyTraps() {
    const trap = (prop, cb, oneshot) => {
      try {
        if (Object.prototype.hasOwnProperty.call(Object.prototype, prop)) return;
        Object.defineProperty(Object.prototype, prop, {
          configurable: true,
          set(v) {
            Object.defineProperty(this, prop, { value: v, writable: true, configurable: true, enumerable: true });
            try { cb(this, v); } catch (e) {}
            if (oneshot) { try { delete Object.prototype[prop]; } catch (e) {} }
          },
        });
      } catch (e) {}
    };
    trap('mainInfoTextManager', (o) => {
      capturedMain = o;
      if (!window.capturedMo) window.capturedMo = o;
    }, true);
    trap('customizationId', (o, v) => {
      if (v && typeof v === 'object' && (v.type === 'preset' || v.type === 'class')) {
        activeLooksPage = o;
      }
    }, false);
    setTimeout(() => { try { delete Object.prototype.mainInfoTextManager; } catch (e) {} }, 60000);
  })();
  const getMain = () => capturedMain || window.capturedMo || (window.__N1HUB__ && window.__N1HUB__.mo && window.__N1HUB__.mo()) || (typeof window.mo === 'object' ? window.mo : null);

  // ------------------------------------------------------------------
  // Shared base (identical in every N1 standalone mod).
  // The first N1 script that loads sets it up; the others reuse it, so the engine is captured once,
  // there is one frame loop and one overlay canvas no matter how many N1 mods are installed.
  // ------------------------------------------------------------------
  let H = window.__N1HUB__;
  if (!H) {
    // Engine capture: the game runs code sent with network message 55 and passes it the engine (`main`).
    // We feed one such message to the socket locally, then drop the game's reply (message 32) so nothing reaches the server.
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
          } catch (e) { /* ignore */ } finally { JSON.parse = origParse; }
        };
        this.addEventListener('open', () => { setTimeout(tryCap, 1500); setTimeout(tryCap, 5000); setTimeout(tryCap, 10000); });
      }
      send(d) { if (isCapReply(d)) return; return super.send(d); }
    }
    window.WebSocket = N1WS;

    H = window.__N1HUB__ = { version: 'standalone', mods: [], frame: new Set(), started: new Set() };
    H.mo = () => window.capturedMo || (typeof window.mo === 'object' ? window.mo : null);
    H.game = () => H.mo()?.gameManager?.activeGame || null;
    H.me = () => { const g = H.game(); return g && g.getMyPlayer ? g.getMyPlayer() : null; };
    H.TEAM = ['#cccccc', '#e5302c', '#24a3dd', '#2d702f'];
    H.teamColor = (id) => H.mo()?.hc?.teamColors?.[id] || H.TEAM[id] || '#ffffff';
    H.whenBody = (fn) => (document.body ? fn() : document.addEventListener('DOMContentLoaded', fn, { once: true }));
    const styles = new Map();
    H.addStyle = (id, css) => {
      let el = styles.get(id);
      if (!el) { el = document.createElement('style'); el.id = 'n1-css-' + id; styles.set(id, el); }
      el.textContent = css;
      const put = () => { if (!el.isConnected) (document.head || document.documentElement).appendChild(el); };
      document.documentElement ? put() : document.addEventListener('DOMContentLoaded', put, { once: true });
      return el;
    };
    H.removeStyle = (id) => { const el = styles.get(id); if (el) el.remove(); };
    H.esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    H.isOn = () => true;
    let lastFrame = performance.now();
    const loop = (t) => {
      requestAnimationFrame(loop);
      const dt = Math.min(0.1, (t - lastFrame) / 1000); lastFrame = t;
      for (const f of H.frame) { try { f(t, dt); } catch (e) { console.warn('[N1] frame', e); H.frame.delete(f); } }
    };
    requestAnimationFrame(loop);
    H.overlay = (() => {
      let cv = null, cx = null, dirty = false;
      const ensure = () => {
        if (!document.body) return null;
        if (!cv) {
          cv = document.createElement('canvas');
          cv.id = 'n1-overlay';
          cv.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;pointer-events:none;z-index:9998;';
          cx = cv.getContext('2d');
        }
        if (!cv.isConnected) document.body.appendChild(cv);
        const dpr = Math.min(2, window.devicePixelRatio || 1), w = Math.round(innerWidth * dpr), h = Math.round(innerHeight * dpr);
        if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
        cx.setTransform(dpr, 0, 0, dpr, 0, 0);
        return cx;
      };
      let frameNo = -1;
      return {
        // cleared once per frame (several mods may draw on it in the same frame)
        begin() { const c = ensure(); if (c && dirty && frameNo !== H.frameNo) { c.clearRect(0, 0, innerWidth, innerHeight); dirty = false; } frameNo = H.frameNo; return c; },
        mark() { dirty = true; },
      };
    })();
    H.frameNo = 0;
    H.frame.add(() => { H.frameNo++; });
    H.V3 = () => H.mo()?.cam?.cam?.position?.constructor || null;
  }
  // start a mod once, even if the same mod is installed twice (or the old N1 Hub is still on)
  const reg = (m) => {
    if (H.started.has(m.id)) return;
    H.started.add(m.id); H.mods.push(m);
    try { m.start(); } catch (e) { console.error('[N1] ' + (m.name || m.id) + ' failed', e); }
  };

  // ===== Looks =====
  reg({ id: 'haircolor', oldName: 'HairColor.js', group: 'LOOKS', kind: 'reload', def: true, name: 'Hair color',
    desc: 'HAIR COLOR button in the Looks menu: pick hair colours per class or preset.',
    start() { H.whenBody(() => {
        (function() {
            'use strict';

            // --- BlueNight Font ---
            (function() { const s = document.createElement('style'); s.textContent = "@font-face { font-family: 'NOHairFont'; src: url('data:font/truetype;base64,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') format('truetype'); }"; document.head.appendChild(s); })();

            // --- colour conversion ---
            const hexToFloat = (hex) => {
                const r = (parseInt(hex.substring(1, 3), 16) / 255).toFixed(4);
                const g = (parseInt(hex.substring(3, 5), 16) / 255).toFixed(4);
                const b = (parseInt(hex.substring(5, 7), 16) / 255).toFixed(4);
                return [parseFloat(r), parseFloat(g), parseFloat(b)];
            };
            const floatToHex = (arr) => {
                if (!Array.isArray(arr) || arr.length < 3) return '#ffffff';
                const c = (v) => Math.max(0, Math.min(255, Math.round((Number(v) || 0) * 255))).toString(16).padStart(2, '0');
                return '#' + c(arr[0]) + c(arr[1]) + c(arr[2]);
            };

            // --- IndexedDB wrapper ---
            const openDB = () => new Promise((res, rej) => { const req = indexedDB.open("keyValuesDb"); req.onsuccess = e => res(e.target.result); req.onerror = () => rej("DB Error"); });
            const readData = (db, store, key) => new Promise((res, rej) => { const req = db.transaction(store, "readonly").objectStore(store).get(key); req.onsuccess = e => res(e.target.result); req.onerror = () => rej("Read Error"); });
            const writeData = (db, store, key, data) => new Promise((res, rej) => { const req = db.transaction(store, "readwrite").objectStore(store).put(data, key); req.onsuccess = () => res(); req.onerror = () => rej("Write Error"); });

            // =====================================================================
            //  Target Detection (engine customizationId first, visible DOM fallback)
            // =====================================================================
            const CLASS_NAMES = ["scout", "assault", "sharpshooter", "runner", "support", "defender"];
            function getTargetFromTitle() {
                // 1. Prefer visible PagedView header title (avoid stale/hidden off-screen pages)
                const titles = Array.from(document.querySelectorAll('.paged-view-page-header-title'));
                const visibleTitles = titles.filter((el) => {
                    const r = el.getBoundingClientRect();
                    return el.offsetParent !== null && r.width > 0 && r.height > 0;
                });
                const candidates = visibleTitles.length ? visibleTitles.reverse() : titles.reverse();
                for (const titleEl of candidates) {
                    const titleText = (titleEl.innerText || titleEl.textContent || '').trim().toLowerCase();
                    if (titleText.startsWith('preset')) {
                        const match = titleText.match(/\d+/);
                        if (match) {
                            const presetNumber = parseInt(match[0], 10);
                            const index = presetNumber - 1;
                            if (index >= 0) return { type: 'preset', id: index, displayName: `PRESET ${presetNumber}` };
                        }
                    }
                    for (const c of CLASS_NAMES) {
                        if (titleText.includes(c)) return { type: 'class', id: c, displayName: `CLASS ${c.toUpperCase()}` };
                    }
                }
                // 2. Fallback to captured Looks page customizationId
                if (activeLooksPage && activeLooksPage.customizationId) {
                    const cid = activeLooksPage.customizationId;
                    if (cid.type === 'preset' && typeof cid.presetId === 'number') {
                        return { type: 'preset', id: cid.presetId, displayName: `PRESET ${cid.presetId + 1}` };
                    }
                    if (cid.type === 'class' && cid.classId) {
                        return { type: 'class', id: cid.classId, displayName: `CLASS ${String(cid.classId).toUpperCase()}` };
                    }
                }
                return null;
            }

            // =====================================================================
            //  Narrow One Style Panel UI
            // =====================================================================
            function toggleHairPanel() {
                // If there is an existing overlay + panel, close it.
                const existingOverlay = document.getElementById('no-hair-overlay');
                if (existingOverlay) { existingOverlay.remove(); return; }

                // ── OverRay(Click to close) ──
                const overlay = document.createElement('div');
                overlay.id = 'no-hair-overlay';
                overlay.style.cssText = `
                    position: fixed; inset: 0; z-index: 9999990;
                    background: rgba(0,0,0,0.55);
                    display: flex; align-items: center; justify-content: center;
                    animation: noFadeIn 0.15s ease-out;
                `;
                overlay.addEventListener('click', (e) => {
                    if (e.target === overlay) overlay.remove();
                });

                // ── Main Panel ──
                const panel = document.createElement('div');
                panel.id = 'no-hair-panel';
                panel.style.cssText = `
                    position: relative;
                    background: #3d3d3d;
                    border-radius: 4px;
                    padding: 0;
                    width: 340px;
                    color: #fff;
                    font-family: 'NOHairFont', 'Segoe UI Black', 'Arial Black', Impact, sans-serif;
                    overflow: hidden;
                    box-shadow: 0 8px 40px rgba(0,0,0,0.7);
                    animation: noSlideIn 0.18s ease-out;
                `;
                // Don't affect click in panel to background
                panel.addEventListener('click', e => e.stopPropagation());

                panel.innerHTML = `
                    <style>
                        @keyframes noFadeIn  { from { opacity:0 } to { opacity:1 } }
                        @keyframes noSlideIn { from { opacity:0; transform:scale(0.94) } to { opacity:1; transform:scale(1) } }

                        /* ── Title ── */
                        #no-hair-titlebar {
                            background: #2a2a2a;
                            padding: 14px 20px;
                            text-align: center;
                            font-size: 20px;
                            letter-spacing: 3px;
                            text-transform: uppercase;
                            border-bottom: 3px solid #1a1a1a;
                            position: relative;
                            text-shadow: 2px 2px 0 #000;
                        }
                        #no-hair-titlebar::before,
                        #no-hair-titlebar::after {
                            content: '✂';
                            position: absolute;
                            top: 50%; transform: translateY(-50%);
                            font-size: 16px; opacity: 0.5;
                        }
                        #no-hair-titlebar::before { left: 16px; }
                        #no-hair-titlebar::after  { right: 16px; transform: translateY(-50%) scaleX(-1); }

                        /* ── Target Box ── */
                        #no-target-box {
                            margin: 16px 16px 0;
                            background: #2a2a2a;
                            border: 3px solid #555;
                            border-radius: 4px;
                            padding: 10px 14px;
                            text-align: center;
                            font-size: 11px;
                            letter-spacing: 1px;
                            color: #aaa;
                            transition: border-color 0.2s, color 0.2s;
                        }
                        #no-target-box.locked {
                            border-color: #fff;
                            color: #fff;
                        }
                        #no-target-box.error {
                            border-color: #c0392b;
                            color: #e74c3c;
                        }
                        #no-target-name {
                            display: block;
                            font-size: 17px;
                            letter-spacing: 2px;
                            margin-top: 3px;
                            text-shadow: 1px 1px 0 #000;
                        }

                        /* ── ColorSection ── */
                        .no-color-section {
                            padding: 16px 16px 0;
                        }
                        .no-color-row {
                            display: flex;
                            align-items: center;
                            justify-content: space-between;
                            margin-bottom: 12px;
                        }
                        .no-color-label {
                            font-size: 13px;
                            letter-spacing: 1.5px;
                            text-transform: uppercase;
                            text-shadow: 1px 1px 0 #000;
                            flex: 1;
                        }
                        .no-color-wrap {
                            position: relative;
                            width: 56px; height: 34px;
                            border: 3px solid #555;
                            border-radius: 4px;
                            overflow: hidden;
                            cursor: pointer;
                            flex-shrink: 0;
                            transition: border-color 0.15s;
                        }
                        .no-color-wrap:hover { border-color: #fff; }
                        .no-color-wrap input[type=color] {
                            position: absolute;
                            inset: -6px;
                            width: calc(100% + 12px);
                            height: calc(100% + 12px);
                            border: none;
                            padding: 0;
                            cursor: pointer;
                            background: none;
                        }

                        /* ── Partition line ── */
                        .no-divider {
                            height: 2px;
                            background: #2a2a2a;
                            margin: 16px 0 0;
                        }

                        /* ── Button ── */
                        .no-btn {
                            display: block;
                            width: calc(100% - 32px);
                            margin: 14px 16px;
                            padding: 13px 10px;
                            background: #555;
                            color: #fff;
                            border: none;
                            border-radius: 4px;
                            font-family: 'NOHairFont', 'Segoe UI Black', 'Arial Black', sans-serif;
                            font-size: 14px;
                            letter-spacing: 2px;
                            text-transform: uppercase;
                            cursor: pointer;
                            text-shadow: 1px 1px 0 #000;
                            box-shadow: 0 4px 0 #333, 0 5px 8px rgba(0,0,0,0.4);
                            transition: background 0.1s, transform 0.1s, box-shadow 0.1s;
                            text-align: center;
                        }
                        .no-btn:hover:not(:disabled) {
                            background: #6a6a6a;
                        }
                        .no-btn:active:not(:disabled) {
                            transform: translateY(3px);
                            box-shadow: 0 1px 0 #333, 0 2px 4px rgba(0,0,0,0.4);
                        }
                        .no-btn:disabled {
                            background: #444;
                            color: #666;
                            cursor: not-allowed;
                            box-shadow: none;
                        }
                        .no-btn.success {
                            background: #27ae60;
                            box-shadow: 0 4px 0 #1a7a40, 0 5px 8px rgba(0,0,0,0.4);
                        }
                        .no-btn.fail {
                            background: #c0392b;
                            box-shadow: 0 4px 0 #8e1c11, 0 5px 8px rgba(0,0,0,0.4);
                        }

                        /* ── Close Link ── */
                        #no-close-link {
                            display: block;
                            text-align: center;
                            padding: 0 0 14px;
                            font-size: 11px;
                            letter-spacing: 1px;
                            color: #777;
                            cursor: pointer;
                            text-transform: uppercase;
                            transition: color 0.15s;
                        }
                        #no-close-link:hover { color: #bbb; }
                    </style>

                    <div id="no-hair-titlebar">HAIR COLOR</div>

                    <div id="no-target-box" class="error">
                        TARGET
                        <span id="no-target-name">SCANNING...</span>
                    </div>

                    <div class="no-color-section">
                        <div class="no-color-row">
                            <span class="no-color-label">Hair</span>
                            <div class="no-color-wrap"><input type="color" id="no-h-color" value="#ffffff"></div>
                        </div>
                        <div class="no-color-row">
                            <span class="no-color-label">Eyebrows</span>
                            <div class="no-color-wrap"><input type="color" id="no-e-color" value="#ffffff"></div>
                        </div>
                        <div class="no-color-row">
                            <span class="no-color-label">Beard</span>
                            <div class="no-color-wrap"><input type="color" id="no-b-color" value="#ffffff"></div>
                        </div>
                    </div>

                    <div class="no-divider"></div>

                    <button id="no-apply-btn" class="no-btn" disabled>Apply</button>
                    <span id="no-close-link">Close</span>
                `;

                overlay.appendChild(panel);
                document.body.appendChild(overlay);

                document.getElementById('no-close-link').onclick = () => overlay.remove();

                // ── Track the target & load existing colors into pickers ──
                let currentTarget = null;
                let lastLoadedKey = '';

                async function loadCurrentColors(target) {
                    const key = `${target.type}:${target.id}`;
                    if (key === lastLoadedKey) return;
                    lastLoadedKey = key;
                    try {
                        let data = null;
                        const mo = getMain();
                        if (mo && mo.skins) {
                            if (target.type === 'preset') {
                                data = mo.skins.getPreset ? mo.skins.getPreset(target.id, false) : (mo.skins.skinPresets && mo.skins.skinPresets[target.id]);
                            } else {
                                data = mo.skins.getClassSkinDataWithAppliedPreset
                                    ? mo.skins.getClassSkinDataWithAppliedPreset(target.id)
                                    : (mo.skins.classSkins && mo.skins.classSkins[target.id]);
                            }
                        }
                        if (!data) {
                            const db = await openDB();
                            if (target.type === 'preset') {
                                const presets = await readData(db, "keyValues", "skinPresets") || [];
                                data = presets[target.id];
                            } else {
                                const cs = await readData(db, "keyValues", "classSkins") || {};
                                data = cs[target.id];
                            }
                        }
                        if (data) {
                            const hEl = document.getElementById('no-h-color');
                            const eEl = document.getElementById('no-e-color');
                            const bEl = document.getElementById('no-b-color');
                            if (hEl && data.hairColorMultiplier) hEl.value = floatToHex(data.hairColorMultiplier);
                            if (eEl && data.eyebrowColorMultiplier) eEl.value = floatToHex(data.eyebrowColorMultiplier);
                            if (bEl && data.beardColorMultiplier) bEl.value = floatToHex(data.beardColorMultiplier);
                        }
                    } catch (e) {}
                }

                const updateTargetUi = () => {
                    if (!document.getElementById('no-hair-overlay')) {
                        clearInterval(trackerInterval); return;
                    }
                    const newTarget = getTargetFromTitle();
                    const targetBox  = document.getElementById('no-target-box');
                    const targetName = document.getElementById('no-target-name');
                    const applyBtn   = document.getElementById('no-apply-btn');

                    if (!newTarget) {
                        targetBox.className = 'error';
                        targetName.textContent = 'NOT DETECTED';
                        applyBtn.disabled = true;
                        currentTarget = null;
                    } else if (!currentTarget || currentTarget.type !== newTarget.type || currentTarget.id !== newTarget.id) {
                        currentTarget = newTarget;
                        targetBox.className = 'locked';
                        targetName.textContent = newTarget.displayName;
                        applyBtn.disabled = false;
                        loadCurrentColors(newTarget);
                    }
                };
                const trackerInterval = setInterval(updateTargetUi, 300);
                updateTargetUi();

                // ── Apply Button ──
                document.getElementById('no-apply-btn').onclick = async () => {
                    if (!currentTarget) return;
                    const btn = document.getElementById('no-apply-btn');
                    btn.textContent = 'Saving...';
                    btn.disabled = true;

                    try {
                        const hColor = hexToFloat(document.getElementById('no-h-color').value);
                        const eColor = hexToFloat(document.getElementById('no-e-color').value);
                        const bColor = hexToFloat(document.getElementById('no-b-color').value);

                        const isPreset = currentTarget.type === 'preset';
                        const presetIndex = isPreset ? currentTarget.id : -1;
                        const classId = isPreset ? null : currentTarget.id;
                        const mo = getMain();
                        let liveUpdated = false;

                        if (mo && mo.skins) {
                            const skins = mo.skins;
                            if (isPreset) {
                                // Ensure preset exists in memory
                                while (skins.skinPresets.length <= presetIndex) {
                                    if (typeof skins.addPreset === 'function') skins.addPreset({ fireConfigChanged: false });
                                    else skins.skinPresets.push({ gender: 'male', equippedSkinIds: ['baseSkinToneLight'] });
                                }
                                const pData = skins.getPreset ? skins.getPreset(presetIndex, false) : skins.skinPresets[presetIndex];
                                const equipped = (pData && pData.equippedSkinIds) || [];
                                const isSkeleton = equipped.includes('baseSkinToneSkeleton');
                                const isFemale = pData && (pData.isBoy === false || pData.gender === 'female');

                                if (typeof skins.setPresetSkinItemColor === 'function') {
                                    skins.setPresetSkinItemColor(presetIndex, 'hair', hColor);
                                    if (!isSkeleton) {
                                        skins.setPresetSkinItemColor(presetIndex, 'eyebrows', eColor);
                                        if (!isFemale) skins.setPresetSkinItemColor(presetIndex, 'beard', bColor);
                                    }
                                } else if (pData) {
                                    pData.hairColorMultiplier = hColor;
                                    if (!isSkeleton) {
                                        pData.eyebrowColorMultiplier = eColor;
                                        if (!isFemale) pData.beardColorMultiplier = bColor;
                                    }
                                    if (typeof skins.savePresets === 'function') await skins.savePresets();
                                }
                            } else {
                                const resolved = skins.getClassSkinDataWithAppliedPreset
                                    ? skins.getClassSkinDataWithAppliedPreset(classId)
                                    : (skins.classSkins && skins.classSkins[classId]) || {};
                                const equipped = resolved.equippedSkinIds || [];
                                const isSkeleton = equipped.includes('baseSkinToneSkeleton');
                                const isFemale = resolved.isBoy === false || resolved.gender === 'female';

                                if (typeof skins.setClassSkinItemColor === 'function') {
                                    skins.setClassSkinItemColor(classId, 'hair', hColor);
                                    if (!isSkeleton) {
                                        skins.setClassSkinItemColor(classId, 'eyebrows', eColor);
                                        if (!isFemale) skins.setClassSkinItemColor(classId, 'beard', bColor);
                                    }
                                } else {
                                    if (!skins.classSkins[classId]) skins.classSkins[classId] = { presetId: 0 };
                                    skins.classSkins[classId].hairColorMultiplier = hColor;
                                    if (!isSkeleton) {
                                        skins.classSkins[classId].eyebrowColorMultiplier = eColor;
                                        if (!isFemale) skins.classSkins[classId].beardColorMultiplier = bColor;
                                    }
                                    if (typeof skins.saveClassSkins === 'function') skins.saveClassSkins();
                                }
                            }

                            // Notify all game listeners cleanly (Set, not Array!)
                            if (typeof skins.fireConfigChanged === 'function') {
                                try { skins.fireConfigChanged(); } catch (e) {
                                    if (skins.onSkinConfigChangeCbs) {
                                        for (const cb of skins.onSkinConfigChangeCbs) { if (typeof cb === 'function') try { cb(); } catch (err) {} }
                                    }
                                }
                            }
                            if (mo.classSelectionImageManager && typeof mo.classSelectionImageManager.markAllAvatarsDirty === 'function') {
                                mo.classSelectionImageManager.markAllAvatarsDirty();
                            }
                            // Refresh active 3D Looks preview immediately
                            if (activeLooksPage && typeof activeLooksPage.updateSkinPreviewConfig === 'function') {
                                try { activeLooksPage.updateSkinPreviewConfig(); } catch (e) {}
                            }
                            // Also force-sync active in-match player immediately (works for BOTH presets & classes)
                            const ag = mo.gameManager && mo.gameManager.activeGame;
                            if (ag && typeof ag.getMyPlayer === 'function') {
                                const myPlayer = ag.getMyPlayer();
                                if (myPlayer) {
                                    if (typeof myPlayer.sendMyEquippedSkinData === 'function') {
                                        myPlayer.sendMyEquippedSkinData();
                                    } else if (typeof skins.getClassSkinDataWithAppliedPreset === 'function') {
                                        const bowToClass = { smallBow: 'scout', mediumBow: 'assault', largeBow: 'sharpshooter', smallCrossbow: 'runner', repeatingCrossbow: 'support', largeCrossbow: 'defender' };
                                        const curClass = (myPlayer.bowWeapon && bowToClass[myPlayer.bowWeapon.bowWeaponTypeId]) || classId || 'assault';
                                        const resolved = skins.getClassSkinDataWithAppliedPreset(curClass);
                                        if (typeof myPlayer.setPlayerEquippedSkinData === 'function') myPlayer.setPlayerEquippedSkinData(resolved);
                                        if (mo.network && typeof mo.network.sendMySkinData === 'function') mo.network.sendMySkinData(resolved);
                                    }
                                }
                            }
                            liveUpdated = true;
                        } else {
                            // Fallback if engine handle wasn't captured yet: persist directly to IndexedDB
                            const db = await openDB();
                            if (isPreset) {
                                const skinPresets = await readData(db, "keyValues", "skinPresets") || [];
                                if (!skinPresets[presetIndex]) skinPresets[presetIndex] = { gender: "male", equippedSkinIds: ["baseSkinToneLight"] };
                                const targetData = skinPresets[presetIndex];
                                const equipped = targetData.equippedSkinIds || [];
                                const isSkeleton = equipped.includes("baseSkinToneSkeleton");
                                const isFemale = targetData.isBoy === false || targetData.gender === "female";
                                targetData.hairColorMultiplier = hColor;
                                if (!isSkeleton) {
                                    targetData.eyebrowColorMultiplier = eColor;
                                    if (!isFemale) targetData.beardColorMultiplier = bColor;
                                }
                                skinPresets[presetIndex] = targetData;
                                await writeData(db, "keyValues", "skinPresets", skinPresets);
                            } else {
                                const classSkins = await readData(db, "keyValues", "classSkins") || {};
                                if (!classSkins[classId]) classSkins[classId] = { presetId: 0 };
                                const targetData = classSkins[classId];
                                targetData.hairColorMultiplier = hColor;
                                targetData.eyebrowColorMultiplier = eColor;
                                targetData.beardColorMultiplier = bColor;
                                classSkins[classId] = targetData;
                                await writeData(db, "keyValues", "classSkins", classSkins);
                            }
                        }

                        btn.textContent = liveUpdated ? 'Applied!' : 'Saved (Reload)';
                        btn.classList.add('success');

                    } catch (err) {
                        console.error("[N1 Hair Color Error]", err);
                        btn.textContent = 'Error';
                        btn.classList.add('fail');
                    }

                    setTimeout(() => {
                        const b = document.getElementById('no-apply-btn');
                        if (!b) return;
                        b.textContent = 'Apply';
                        b.classList.remove('success', 'fail');
                        b.disabled = false;
                    }, 2000);
                };
            }

            // =====================================================================
            // Add button in visible LooksMenu
            // =====================================================================
            setInterval(() => {
                const menus = Array.from(document.querySelectorAll('.paged-view-page-items-list, .looks-dialog-menu'));
                const looksMenu = menus.find((el) => el.offsetParent !== null && el.getBoundingClientRect().height > 0) || menus[0];
                if (!looksMenu) return;
                let looksBtn = document.getElementById('no-hair-color-btn');
                if (!looksBtn) {
                    looksBtn = document.createElement('button');
                    looksBtn.id = 'no-hair-color-btn';
                    looksBtn.className = 'btn dialog-button wrinkledPaper';
                    looksBtn.style.display = 'flex';
                    looksBtn.style.alignItems = 'center';
                    looksBtn.style.justifyContent = 'center';
                    looksBtn.style.gap = '8px';
                    looksBtn.innerHTML = `
                        <svg xmlns="http://www.w3.org/2000/svg" height="24px" viewBox="0 -960 960 960" width="24px" fill="currentColor" style="flex-shrink:0;"><path d="M346-140 100-386q-10-10-15-22t-5-25q0-13 5-25t15-22l230-229-106-106 62-65 400 400q10 10 14.5 22t4.5 25q0 13-4.5 25T686-386L440-140q-10 10-22 15t-25 5q-13 0-25-5t-22-15Zm47-506L179-432h428L393-646Zm399 526q-36 0-61-25.5T706-208q0-27 13.5-51t30.5-47l42-54 44 54q16 23 30 47t14 51q0 37-26 62.5T792-120Z"/></svg>
                        <span style="font-family:'NOHairFont','Segoe UI Black','Arial Black',sans-serif;font-size:16px;">HAIR COLOR</span>
                    `;
                    looksBtn.onclick = (e) => { e.preventDefault(); e.stopPropagation(); toggleHairPanel(); };
                }
                if (looksBtn.parentElement !== looksMenu) {
                    looksMenu.appendChild(looksBtn);
                }
            }, 500);

        })();
    }); } });


})();
