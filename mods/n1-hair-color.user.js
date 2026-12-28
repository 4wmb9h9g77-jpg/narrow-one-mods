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

/* === N1_SUMI_UI_THEME_v1 === */
(function(){
  try {
    var FONT_ID = 'n1-rawbrush-font-css';
    var STYLE_ID = 'n1-sumi-theme-hair-color';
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
        st.textContent = `#no-hair-panel {
  background: rgba(14, 16, 21, 0.92) !important;
  color: #f4f2ec !important;
  border: 2px solid #c8a449 !important;
  border-radius: 2px !important;
  backdrop-filter: none !important;
  -webkit-backdrop-filter: none !important;
  box-shadow: inset 0 0 0 1px rgba(244, 226, 166, 0.22), 0 0 0 2px #08090c, 0 16px 42px rgba(0, 0, 0, 0.76) !important;
}
#no-hair-panel h1, #no-hair-panel h2, #no-hair-panel h3, #no-hair-panel .title, #no-hair-panel .hdr {
  font-family: 'N1RawBrush', system-ui, sans-serif !important;
  letter-spacing: 0.05em !important;
  color: #ffffff !important;
  text-shadow: 1px 1px 0 #08090c !important;
}
#no-hair-panel button {
  border-radius: 2px !important;
  border: 1px solid rgba(255, 255, 255, 0.26) !important;
  background: rgba(24, 27, 34, 0.92) !important;
  color: #f4f2ec !important;
  font-family: 'N1RawBrush', system-ui, sans-serif !important;
  letter-spacing: 0.04em !important;
  box-shadow: inset 0 0 0 1px rgba(0, 0, 0, 0.55) !important;
  transition: border-color .12s ease, background .12s ease, color .12s ease !important;
}
#no-hair-panel button:hover {
  border-color: #f4e2a6 !important;
  background: rgba(200, 164, 73, 0.28) !important;
  color: #ffe370 !important;
}
#no-hair-panel input[type='text'], #no-hair-panel input[type='number'], #no-hair-panel select {
  background: rgba(10, 12, 16, 0.94) !important;
  color: #52f0f0 !important;
  border: 1px solid rgba(200, 164, 73, 0.5) !important;
  border-radius: 2px !important;
}
#no-hair-panel input[type='range'], #no-hair-panel input[type='checkbox'] {
  accent-color: #c8a449 !important;
}
#no-hair-color-btn {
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
#no-hair-color-btn:hover {
  background: url(data:image/webp;base64,UklGRpIDAABXRUJQVlA4WAoAAAAQAAAAnwAAoQAAQUxQSFgBAAABgBzbdtvm9+Psnky8B+Wc1bejAj7g3Z8PYhMRjNi2jSMDAdruUH+79xf78jBiZEwhGQcxVwBIEABTlI72K7lpkYFKLEeb/BulX1AuCqf5MVsuyQwHw2EyGsbxu8joYloOIt3P549Z+fyZi+DyczErP5eleSxEgnmF7iOax8B9xOqF/R4rEZgH3Qd8x/JO5W7If8V952UrE3Ffg+5rsHqB8/DfcUnzYGEhqF7YPBqsW+YmNnq/RdB2V1uKRP/hvm423+u2aLus7DuvaB/njfaV/u+5Kv+dd/uP/m+1Gn7un82DWLdlcaftPvew8OB3rdA+rpu13+ve/d53P5Z9IAPnrebB+y6s27IWof++S2deI/jvu5fO6zbvvwr3MruYlrPI05iRCCldSIGWgFIgUfrpBnOL7p4Q1HJILYBALgaErEVqCSCz09PK55AJqhDKqCDUpXzENzEvAlZQOCAUAgAAkBEAnQEqoACiAD5JHIlEoqEKmBQCQllbrpdiBO3bXTrAfwqKyOIHL1gxxflfoPjIHvpAmn2bSWTsvX2X3mxPl1zlEzI6uZP2RJfBZYmWnjQwMKHEC6qLtJZYPIUjlJLL32AmY5jeuWjO0yKok5Dpf/18AL03AwTAC54t1s4+cmYn1PIayt4mwZwx9ypsULy5gCngWgAA/v+E/0jitCaODNiWi1IwVsn2ax46A8llXYLGA/j8ofAQes/48ie5d9OmiopMT9tACxGztO5Gb1Gx0jyHnnT9THRlpHfRGhtd37QINyF28UJOhRKFJqfdRM/LJDVRRlNsrH6/6w0zp7joRbxa71mX9drFybV/cht15DP7AO0v46Wioq+xLbX3xfjjEar6EBRa3ANlh+8AKnGJRK3sB0a9m5Im2XEksfzFckVCS9VDfoAw3FteSkJfnAIAJ6ve6KIJ9l9aINf15GnhV1rFJmn+8S3mwlzTecO2zWaEJCEzcN9Mdx+IyGtcrS9rTsadPO0fP0eJBAFLNUEuyQB1zcAKBc4P0T9WIPbRWRwWpnCT819twWD+JJkCNzPq/5iX5XLgLGgPLOVsMotVMsz3/eq355RQEx4vIP54fvSVhvwDE8HxrDhZ2TEwKC9H6Hd/JfvQkWICIlK+A1MRosdmYBtfeH+68acAj0Lz5lDJho9CfgC0CCza6b68elwMGAAAAA==) center/100% 100% no-repeat, #c8a449 !important;
  color: #12110e !important;
  border-color: #f4e2a6 !important;
  text-shadow: none !important;
}
#no-hair-titlebar { background: url(data:image/webp;base64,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) left center/cover no-repeat, rgba(12,14,19,.96) !important; border-bottom: 1px solid rgba(200,164,73,.55) !important; font-family: 'N1RawBrush', sans-serif !important; } #no-apply-btn { background: #c8a449 !important; color: #12110e !important; border: 1px solid #f4e2a6 !important; font-family: 'N1RawBrush', sans-serif !important; }`;
        head.appendChild(st);
      }
    };
    inject();
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', inject, { once: true });
  } catch (e) {}
})();
/* === /N1_SUMI_UI_THEME_v1 === */
