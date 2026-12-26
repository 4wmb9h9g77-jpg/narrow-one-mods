// ==UserScript==
// @name         N1 Kill Feed
// @namespace    shellne.n1.kill-feed
// @version      3.2.0
// @description  Compact kill feed: weapon and headshot icons, distance, streak tags, assists, flag events, optional center kill/death banner (Alt+K, off by default), and players joining and leaving.
// @author       shellne
// @match        *://narrow.one/*
// @grant        none
// @run-at       document-start
// @inject-into  page
// @noframes
// @downloadURL  https://raw.githubusercontent.com/4wmb9h9g77-jpg/narrow-one-mods/main/mods/n1-kill-feed.user.js
// @updateURL    https://raw.githubusercontent.com/4wmb9h9g77-jpg/narrow-one-mods/main/mods/n1-kill-feed.user.js
// ==/UserScript==
// Standalone Narrow One mod by shellne. Works on its own; install as many N1 mods as you like (they share one engine hook).
// Everything runs locally in your browser.
(function __n1BootKillFeed() {
  'use strict';
  if (window.top !== window) return;
  if (!window.__N1_KF_IN_PAGE__) {
    const injectPage = () => {
      const parent = document.head || document.documentElement;
      if (!parent) { document.addEventListener('DOMContentLoaded', injectPage, { once: true }); return; }
      const s = document.createElement('script');
      s.textContent = 'window.__N1_KF_IN_PAGE__=1;(' + __n1BootKillFeed.toString() + ')();';
      parent.appendChild(s);
      s.remove();
    };
    let inPage = false;
    try {
      const parent = document.head || document.documentElement;
      if (parent) {
        const probe = document.createElement('script');
        probe.textContent = 'window.__N1_KF_PROBE__=1;';
        parent.appendChild(probe);
        probe.remove();
        inPage = !!window.__N1_KF_PROBE__;
        try { delete window.__N1_KF_PROBE__; } catch (e) {}
      }
    } catch (e) {}
    if (!inPage) { injectPage(); return; }
    window.__N1_KF_IN_PAGE__ = 1;
  }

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

  // ===== Core: AvatarHub (used by the HUD, name tags and kill log) =====
  if (!window.AvatarHub) reg({ id: 'avatarhub', name: 'AvatarHub', always: true, start() {
        (function() {
            'use strict';

            console.log("[AvatarHub v19.0] Booting Differential Sync Core...");

            window.AvatarHub = {
                // Current containers (ID -> { ref, url, image, name, configHash })
                cache: new Map(),

                getUrl: function(pid) {
                    const data = this.cache.get(pid);
                    return data && data.url ? data.url : this._getDefaultImage();
                },

                getAvatar: function(player, pid) {
                    const data = this.cache.get(pid);
                    return data && data.url ? data.image : null;
                },

                _getDefaultImage: function() {
                    return "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=";
                },

                // "Diff detection" logic
                syncPlayers: function(ag) {
                    if (!ag || !ag.players || !ag.gameStarted) {
                        // If outside the game, delete everything (cleanup)
                        for (const data of this.cache.values()) {
                            if (data.ref && typeof data.ref.destructor === 'function') data.ref.destructor();
                        }
                        this.cache.clear();
                        return;
                    }

                    // "Latest ID list from the engine" used in place of temporary containers
                    const latestPids = new Set(ag.players.keys());

                    // 1. Deletion process (remove items that exist in current containers but not in the latest list)
                    for (const [pid, cachedData] of this.cache.entries()) {
                        if (!latestPids.has(pid)) {
                            if (cachedData.ref && typeof cachedData.ref.destructor === 'function') cachedData.ref.destructor();
                            this.cache.delete(pid);
                            // console.log(`[AvatarHub] Player left, removed PID: ${pid}`);
                        }
                    }

                    // 2. Add/update process (compare the latest data with current containers)
                    for (const [pid, player] of ag.players.entries()) {
                        const cachedData = this.cache.get(pid);

                        // Retrieve the string data representing the avatar configuration (equipment)
                        let currentConfigHash = "no-config";
                        if (player.getSmallAvatar && typeof player.getSmallAvatar === 'function') {
                            const small = player.getSmallAvatar();
                            if (small && small.config) currentConfigHash = JSON.stringify(small.config);
                        }

                        if (!cachedData) {
                            // 1. Add new (a player not in the current containers has joined)
                            this._fetchNewAvatar(player, pid, currentConfigHash);
                            // console.log(`[AvatarHub] Player joined, added PID: ${pid}`);
                        } else {
                            // 2. Change detection (if the name or equipment differs, update only that part)
                            if (cachedData.name !== player.playerName || cachedData.configHash !== currentConfigHash) {
                                // Destroy the old reference and recreate only this entry (incremental update)
                                if (cachedData.ref && typeof cachedData.ref.destructor === 'function') cachedData.ref.destructor();
                                this.cache.delete(pid);
                                this._fetchNewAvatar(player, pid, currentConfigHash);
                                // console.log(`[AvatarHub] Player changed, updated PID: ${pid}`);
                            }
                        }
                    }
                },

                // Process to asynchronously fetch the URL on add or update (reusing v18 official logic)
                _fetchNewAvatar: function(player, pid, configHash) {
                    const data = {
                        name: player.playerName,
                        configHash: configHash, // Equipment data for change detection
                        ref: null,
                        url: null,
                        image: new Image()
                    };
                    this.cache.set(pid, data);

                    // Asynchronously generate the URL from the official engine
                    (async () => {
                        if (player.getSmallAvatar && typeof player.getSmallAvatar === 'function') {
                            const smallAvatar = player.getSmallAvatar();
                            if (smallAvatar && typeof smallAvatar.getBlobUrlReference === 'function') {
                                const ref = smallAvatar.getBlobUrlReference();
                                data.ref = ref;

                                if (ref) {
                                    if (typeof ref.getBlobUrl === 'function') {
                                        const url = await ref.getBlobUrl();
                                        // Before setting the image, check that the player has not left while waiting for the fetch to complete
                                        if (url && this.cache.has(pid)) {
                                            data.url = url;
                                            data.image.src = url;
                                        }
                                    } else if (typeof ref === 'string') {
                                        data.url = ref;
                                        data.image.src = ref;
                                    }
                                }
                            }
                        }
                    })().catch(e => console.warn("[AvatarHub] Async Fetch Error:", e));
                }
            };

            // Run "diff detection (comparison)" every 1000 ms
            setInterval(() => {
                const mo = window.capturedMo || window.mo;
                const ag = mo?.gameManager?.activeGame;
                if (window.AvatarHub) window.AvatarHub.syncPlayers(ag);
            }, 1000);

        })();
  } });


  // ===== Kill feed / join-leave log (v2.1: redesigned) =====
  reg({ id: 'killlog', oldName: 'KillLog.js', group: 'HUD', kind: 'reload', def: true, name: 'Kill feed',
    desc: 'Modern kill feed (weapon, headshot, distance, streak tags, flag events), a big banner for your own kills and deaths, and players joining and leaving.',
    start() { H.whenBody(() => {
      // brighter team colours for a dark HUD (red, blue, green)
      const TEAM = { 1: '#ff4d5e', 2: '#3cc4ff', 3: '#4dff9a' };
      const ICON = {
        bow: '<svg viewBox="0 0 24 24"><path d="M6 3c7 1.5 13.5 8 15 15" stroke="currentColor" stroke-width="2.2" fill="none" stroke-linecap="round"/><path d="M6 3 21 18" stroke="currentColor" stroke-width="1" stroke-dasharray="1.6 2" fill="none"/><path d="M2.5 21.5 19 5" stroke="currentColor" stroke-width="1.8" fill="none" stroke-linecap="round"/><path d="M19 5l-4.2.4M19 5l-.4 4.2" stroke="currentColor" stroke-width="1.8" fill="none" stroke-linecap="round"/><path d="M2.5 21.5l1-3.2 2.2 2.2Z" fill="currentColor"/></svg>',
        melee: '<svg viewBox="0 0 24 24"><path d="M21 3 10.5 13.5" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"/><path d="M21 3h-3.5L9 11.5M21 3v3.5L12.5 15" stroke="currentColor" stroke-width="1.4" fill="none" stroke-linejoin="round"/><path d="M7 11.5l5.5 5.5M4 20l4-4" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/></svg>',
        head: '<svg viewBox="0 0 24 24"><circle cx="12" cy="10" r="6.2" stroke="currentColor" stroke-width="2" fill="none"/><path d="M12 1.5v4M12 14.5v4M3.5 10h4M16.5 10h4" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><circle cx="12" cy="10" r="1.8" fill="currentColor"/><path d="M7 22c1-2.4 2.8-3.4 5-3.4s4 1 5 3.4" stroke="currentColor" stroke-width="2" fill="none" stroke-linecap="round"/></svg>',
        flag: '<svg viewBox="0 0 24 24"><path d="M6 21V4M6 4h11l-2 4 2 4H6" stroke="currentColor" stroke-width="2" fill="none" stroke-linejoin="round" stroke-linecap="round"/></svg>',
        skull: '<svg viewBox="0 0 24 24"><path d="M12 2.5a8 8 0 0 0-8 8c0 3 1.5 4.6 2.8 5.5V20h10.4v-4c1.3-.9 2.8-2.5 2.8-5.5a8 8 0 0 0-8-8Z" fill="currentColor"/><circle cx="9" cy="11" r="2" fill="#0b1220"/><circle cx="15" cy="11" r="2" fill="#0b1220"/><path d="M10 20v-2.5M12 20v-2.5M14 20v-2.5" stroke="#0b1220" stroke-width="1.2"/></svg>',
      };
      const css = `
        #kf-wrapper { position: fixed; top: 44px; right: 10px; display: flex; flex-direction: column; align-items: flex-end; gap: 4px; z-index: 10010; pointer-events: none; }
        #jl-wrapper { position: fixed; bottom: 152px; left: 14px; display: flex; flex-direction: column; align-items: flex-start; gap: 3px; z-index: 10010; pointer-events: none; }
        .kf-e { position: relative; display: flex; align-items: center; gap: 7px; height: 28px; padding: 0 10px 0 9px; border-radius: 6px; overflow: hidden;
          font: 700 13.5px/1 CyRajdhani, Rajdhani, 'Segoe UI', sans-serif; letter-spacing: .01em; color: #f2fbff; white-space: nowrap;
          background: linear-gradient(90deg, rgba(10,16,30,.58), rgba(10,16,30,.78)); border: 1px solid rgba(255,255,255,.07);
          box-shadow: 0 6px 16px rgba(0,0,0,.30), inset 0 1px 0 rgba(255,255,255,.06);
          -webkit-backdrop-filter: blur(8px) saturate(1.4); backdrop-filter: blur(8px) saturate(1.4);
          animation: kfIn .36s cubic-bezier(.16,1.25,.3,1) both; transition: opacity .35s, transform .35s, max-height .35s .1s, margin .35s .1s, padding .35s .1s; max-height: 28px; }
        .kf-e::before { content: ''; position: absolute; left: 0; top: 0; bottom: 0; width: 2.5px; background: var(--kc, rgba(255,255,255,.25)); box-shadow: 0 0 10px var(--kc, transparent); }
        .kf-e::after { content: ''; position: absolute; inset: 0; background: linear-gradient(100deg, transparent 30%, rgba(255,255,255,.20) 50%, transparent 70%);
          animation: kfShine .65s .08s ease-out both; pointer-events: none; }
        .kf-e.out { opacity: 0; transform: translateX(24px); max-height: 0; margin-top: -4px; }
        @keyframes kfIn { from { opacity: 0; transform: translateX(48px) scale(.96); filter: blur(3px); } }
        @keyframes kfShine { from { transform: translateX(-100%); } to { transform: translateX(100%); } }
        .kf-n { display: inline-flex; align-items: center; gap: 5px; color: var(--c); max-width: 136px; overflow: hidden; text-overflow: ellipsis; text-shadow: 0 1px 2px rgba(0,0,0,.6); }
        .kf-n span { overflow: hidden; text-overflow: ellipsis; }
        .kf-av { width: 18px; height: 18px; border-radius: 4px; background: center / cover no-repeat rgba(255,255,255,.06); flex-shrink: 0; box-shadow: 0 0 0 1px var(--c); }
        .kf-w { display: inline-flex; align-items: center; gap: 4px; padding: 0 1px; color: #eaf6ff; }
        .kf-w svg { width: 18px; height: 18px; filter: drop-shadow(0 0 4px rgba(160,230,255,.55)); }
        .kf-w svg.hs { width: 16px; height: 16px; color: #ff4d5e; filter: drop-shadow(0 0 5px rgba(255,77,94,.8)); animation: kfTag .35s cubic-bezier(.2,1.6,.4,1) both; }
        .kf-d { font: 600 10.5px/1 ui-monospace, Menlo, Consolas, monospace; padding: 3px 5px; border-radius: 4px; color: rgba(225,245,255,.82); background: rgba(255,255,255,.08); }
        .kf-t { font: 800 9.5px/1 CyRajdhani, Rajdhani, sans-serif; letter-spacing: .1em; padding: 3.5px 5.5px 3px; border-radius: 4px; color: #0a0f1a;
          background: linear-gradient(135deg, color-mix(in srgb, var(--tc) 70%, white), var(--tc)); box-shadow: 0 0 10px color-mix(in srgb, var(--tc) 50%, transparent);
          animation: kfTag .35s cubic-bezier(.2,1.6,.4,1) both; }
        @keyframes kfTag { from { transform: scale(1.7); opacity: 0; } }
        .kf-sub { font: 600 11.5px CyRajdhani, sans-serif; color: rgba(230,245,255,.55); }
        .kf-e.mine { --kc: #00f2ff; background: linear-gradient(90deg, rgba(0,95,125,.55), rgba(8,30,48,.85) 45%); border-color: rgba(0,242,255,.35); }
        .kf-e.mine-death { --kc: #ff3d5a; background: linear-gradient(90deg, rgba(120,10,30,.55), rgba(40,8,16,.85) 45%); border-color: rgba(255,61,90,.35); }
        .kf-e.event { --kc: #ffd23d; }
        .kf-e.event .kf-d { color: #ffd23d; background: rgba(255,210,61,.12); font: 800 10px/1 CyRajdhani, sans-serif; letter-spacing: .1em; }
        .jl-e { font: 600 11.5px CyRajdhani, Rajdhani, sans-serif; color: rgba(216,251,255,.75); padding: 2px 7px; border-left: 2px solid var(--c); border-radius: 0 4px 4px 0;
          background: linear-gradient(90deg, rgba(8,14,26,.7), transparent); animation: jlIn .25s ease-out both; transition: opacity .5s; }
        .jl-e b { color: var(--c); font-weight: 700; } .jl-e i { font: 700 8.5px CyOrbitron, sans-serif; font-style: normal; letter-spacing: .12em; margin-left: 4px; color: var(--a); }
        @keyframes jlIn { from { opacity: 0; transform: translateX(-20px); } }
        /* compact banner for your own kills and deaths, below the crosshair */
        #kf-banner { position: fixed; left: 50%; bottom: 15vh; transform: translateX(-50%); z-index: 10011; pointer-events: none; display: flex; flex-direction: column; align-items: center; gap: 4px; }
        .kb { display: flex; flex-direction: column; align-items: center; gap: 3px; animation: kbIn .45s cubic-bezier(.16,1.3,.3,1) both; transition: opacity .35s, transform .35s; }
        .kb.out { opacity: 0; transform: translateY(8px) scale(.96); }
        @keyframes kbIn { from { opacity: 0; transform: scale(1.25); filter: blur(5px); } }
        .kb-medal { position: relative; width: 44px; height: 44px; display: grid; place-items: center; color: var(--mc); }
        .kb-medal svg.hex { position: absolute; inset: 0; width: 100%; height: 100%; filter: drop-shadow(0 0 8px var(--mc)); }
        .kb-medal svg.ring { position: absolute; inset: -8px; width: calc(100% + 16px); height: calc(100% + 16px); animation: kbSpin 2.4s linear infinite; opacity: .8; }
        .kb-medal .ic { position: relative; width: 20px; height: 20px; color: #fff; }
        .kb-medal .ic svg { width: 100%; height: 100%; }
        .kb-medal b { position: relative; font: 900 18px/1 CyOrbitron, Orbitron, sans-serif; color: #fff; text-shadow: 0 0 8px var(--mc); }
        .kb-medal::after { content: ''; position: absolute; inset: -14px; border-radius: 50%; border: 1.5px solid var(--mc); animation: kbPing .65s ease-out both; }
        @keyframes kbSpin { to { transform: rotate(360deg); } }
        @keyframes kbPing { from { transform: scale(.4); opacity: 1; } to { transform: scale(1.35); opacity: 0; } }
        .kb-cap { font: 800 10px/1 CyOrbitron, Orbitron, sans-serif; letter-spacing: .34em; padding-left: .34em; color: var(--mc); text-shadow: 0 0 7px var(--mc); }
        .kb-name { font: 800 20px/1 CyRajdhani, Rajdhani, 'Segoe UI', sans-serif; letter-spacing: .04em; color: #fff; text-shadow: 0 2px 8px rgba(0,0,0,.7), 0 0 14px color-mix(in srgb, var(--vc) 60%, transparent); }
        .kb-name i { font-style: normal; color: var(--vc); }
        .kb-tags { display: flex; gap: 5px; align-items: center; min-height: 16px; }
        .kb-tags span { font: 800 9.5px/1 CyRajdhani, sans-serif; letter-spacing: .12em; padding: 3px 6px 2.5px; border-radius: 4px; color: #0a0f1a; background: var(--tc); box-shadow: 0 0 10px color-mix(in srgb, var(--tc) 50%, transparent); animation: kfTag .35s cubic-bezier(.2,1.6,.4,1) both; }
        .kb-tags span.plain { background: rgba(10,16,30,.7); color: rgba(230,245,255,.85); box-shadow: none; font-family: ui-monospace, Menlo, Consolas, monospace; letter-spacing: 0; }
        /* when you die the loadout picker fills the bottom, so the death banner sits in the middle */
        #kf-banner.death { bottom: auto; top: 30vh; }
        html.cy-tab #kf-banner, html.n1-nova #kf-banner { opacity: 0; }
        @media (max-width: 960px), (max-height: 540px) {
          #kf-wrapper { top: 36px; right: 8px; gap: 3px; }
          .kf-e { height: 22px; max-height: 22px; padding: 0 7px 0 6px; gap: 5px; border-radius: 5px; font-size: 11px; }
          .kf-e.out { margin-top: -3px; }
          .kf-n { max-width: 96px; gap: 4px; }
          .kf-av { width: 14px; height: 14px; border-radius: 3px; }
          .kf-w svg { width: 14px; height: 14px; }
          .kf-w svg.hs { width: 13px; height: 13px; }
          .kf-d { font-size: 9px; padding: 2px 4px; }
          .kf-t { font-size: 8.5px; padding: 2.5px 4.5px 2px; letter-spacing: .08em; }
          .kf-sub { font-size: 9.5px; }
          #jl-wrapper { bottom: 110px; left: 10px; gap: 2px; }
          .jl-e { font-size: 10px; padding: 2px 6px; }
          #kf-banner { bottom: 10vh; transform: translateX(-50%) scale(0.74); transform-origin: bottom center; }
          #kf-banner.death { top: 22vh; transform: translateX(-50%) scale(0.74); transform-origin: top center; }
        }
      `;
      let kf, jl, kb;
      function initUI() {
        if (kf && kf.isConnected) return;
        const st = document.createElement('style'); st.textContent = css; document.head.appendChild(st);
        kf = document.createElement('div'); kf.id = 'kf-wrapper';
        jl = document.createElement('div'); jl.id = 'jl-wrapper';
        kb = document.createElement('div'); kb.id = 'kf-banner';
        document.body.append(kf, jl, kb);
      }
      const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
      const realUrl = (u) => u && (u.startsWith('blob:') || u.startsWith('http'));
      function pdata(ag, pid) {
        const p = ag && ag.players && ag.players.get(pid);
        if (!p) return { name: 'Unknown', color: '#aaaaaa', url: '', p: null };
        let name = p.playerName || 'Unknown', url = '';
        if (window.AvatarHub) { const u = window.AvatarHub.getUrl(pid); if (realUrl(u)) url = u; const c = window.AvatarHub.cache.get(pid); if (c && c.name) name = c.name; }
        return { name, color: TEAM[p.teamId] || '#cfd8dc', url, p };
      }
      const nameEl = (d) => `<span class="kf-n" style="--c:${d.color}">${d.url ? `<span class="kf-av" style="background-image:url('${d.url}')"></span>` : ''}<span>${esc(d.name)}</span></span>`;
      const posOf = (p) => p && (p.pos || (p.obj && p.obj.position));
      function addEntry(html, cls, life) {
        initUI();
        const el = document.createElement('div'); el.className = 'kf-e ' + cls; el.innerHTML = html;
        kf.appendChild(el);
        const maxRows = (window.innerHeight <= 540 || window.innerWidth <= 960) ? 4 : 5;
        while (kf.children.length > maxRows) kf.firstChild.remove();
        setTimeout(() => { el.classList.add('out'); setTimeout(() => el.remove(), 480); }, life);
        return el;
      }
      function tag(el, text, color) {
        if (!el || !el.isConnected || el.querySelector(`[data-t="${text}"]`)) return;
        if (text === 'HEADSHOT') { // an icon next to the weapon instead of a word
          const w = el.querySelector('.kf-w'); if (w && !w.querySelector('.hs')) { w.insertAdjacentHTML('afterbegin', ICON.head.replace('<svg ', '<svg class="hs" ')); }
          bannerTag(el, 'HEADSHOT', '#ff4d5e');
          return;
        }
        const t = document.createElement('span'); t.className = 'kf-t'; t.dataset.t = text; t.style.setProperty('--tc', color); t.textContent = text;
        el.appendChild(t);
        bannerTag(el, text, color);
      }

      // ---- banner (own kills / own death)
      const MEDAL_HEX = (c) => `<svg class="hex" viewBox="0 0 60 60"><defs><linearGradient id="kbg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${c}" stop-opacity=".55"/><stop offset="1" stop-color="#0a1222" stop-opacity=".92"/></linearGradient></defs><path d="M30 3 53 16v28L30 57 7 44V16Z" fill="url(#kbg)" stroke="${c}" stroke-width="2"/></svg>`;
      const MEDAL_RING = (c) => `<svg class="ring" viewBox="0 0 80 80"><circle cx="40" cy="40" r="37" fill="none" stroke="${c}" stroke-width="1.5" stroke-dasharray="6 10" /></svg>`;
      const MULTI = { 2: ['DOUBLE KILL', '#ffd23d'], 3: ['TRIPLE KILL', '#ff9b3d'], 4: ['QUAD KILL', '#ff4d5e'] };
      let showCenterBanner = (() => { try { return localStorage.getItem('n1_kf_banner') === '1'; } catch (e) { return false; } })();
      window.addEventListener('keydown', (ev) => {
        if (!ev.altKey || ev.ctrlKey || ev.metaKey || ev.code !== 'KeyK') return;
        showCenterBanner = !showCenterBanner;
        try { localStorage.setItem('n1_kf_banner', showCenterBanner ? '1' : '0'); } catch (e) {}
        if (!showCenterBanner && banner) { banner.el.remove(); clearTimeout(banner.timer); banner = null; }
      });
      let banner = null;
      function showBanner(kind, d, n, dist, srcEl) {
        if (!showCenterBanner) return;
        initUI();
        if (banner) { const old = banner.el; old.classList.add('out'); setTimeout(() => old.remove(), 360); clearTimeout(banner.timer); }
        const mc = kind === 'death' ? '#ff3d5a' : n >= 2 ? (MULTI[Math.min(n, 4)] || MULTI[4])[1] : '#00f2ff';
        const cap = kind === 'death' ? 'KILLED BY' : n >= 5 ? 'RAMPAGE' : n >= 2 ? MULTI[n][0] : 'ELIMINATED';
        const inner = kind === 'death' ? `<span class="ic">${ICON.skull}</span>` : n >= 2 ? `<b>${n}</b>` : `<span class="ic">${ICON.skull}</span>`;
        kb.classList.toggle('death', kind === 'death');
        const el = document.createElement('div'); el.className = 'kb';
        el.style.setProperty('--mc', mc); el.style.setProperty('--vc', d.color);
        el.innerHTML = `<div class="kb-medal">${MEDAL_RING(mc)}${MEDAL_HEX(mc)}${inner}</div><div class="kb-cap">${cap}</div>` +
          `<div class="kb-name"><i>${esc(d.name)}</i></div><div class="kb-tags">${dist ? `<span class="plain">${dist}</span>` : ''}</div>`;
        kb.appendChild(el);
        banner = { el, src: srcEl, timer: setTimeout(() => { el.classList.add('out'); setTimeout(() => el.remove(), 360); if (banner && banner.el === el) banner = null; }, kind === 'death' ? 3200 : 2600) };
      }
      function bannerTag(srcEl, text, color) {
        if (!banner || banner.src !== srcEl || !banner.el.isConnected) return;
        if (/^(DOUBLE|TRIPLE|RAMPAGE)$/.test(text)) return; // the caption already says it
        const box = banner.el.querySelector('.kb-tags'); if (!box || box.querySelector(`[data-t="${text}"]`)) return;
        const s = document.createElement('span'); s.dataset.t = text; s.style.setProperty('--tc', color); s.textContent = text; box.prepend(s);
      }

      // per-killer state for tags that arrive as separate score messages around the kill
      const lastKillEl = new Map();   // pid -> { el, t }
      const lastScore = new Map();    // pid -> Map(type -> time)
      const streak = new Map();       // pid -> { n, t }
      let firstBlood = true;
      const myPid = (ag) => { try { const me = ag.getMyPlayer && ag.getMyPlayer(); if (me) for (const [id, p] of ag.players) if (p === me) return id; } catch (e) {} return null; };
      const recent = (pid, type, ms) => { const m = lastScore.get(pid); return !!(m && m.has(type) && performance.now() - m.get(type) < ms); };

      function onKill(ag, victimId, killerId) {
        const k = pdata(ag, killerId), v = pdata(ag, victimId), me = myPid(ag);
        let dist = '';
        const a = posOf(k.p), b = posOf(v.p);
        if (a && b) { const d = Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z); if (isFinite(d)) dist = Math.round(d) + 'm'; }
        const weapon = k.p && k.p.hasActiveMeleeWeapon ? 'melee' : 'bow';
        const cls = killerId === me ? 'mine' : victimId === me ? 'mine-death' : '';
        const el = addEntry(`${nameEl(k)}<span class="kf-w">${ICON[weapon]}${dist ? `<span class="kf-d">${dist}</span>` : ''}</span>${nameEl(v)}`, cls, cls ? 8000 : 6000);
        el.style.setProperty('--kc', k.color);
        const now = performance.now();
        lastKillEl.set(killerId, { el, t: now });
        const s = streak.get(killerId); const n = s && now - s.t < 6000 ? s.n + 1 : 1; streak.set(killerId, { n, t: now });
        if (killerId === me && victimId !== me) showBanner('kill', v, n, dist, el);
        else if (victimId === me && killerId !== me) showBanner('death', k, 0, dist, el);
        if (firstBlood) { tag(el, 'FIRST BLOOD', '#ff3dd8'); firstBlood = false; }
        if (n === 2) tag(el, 'DOUBLE', '#ffd23d'); else if (n === 3) tag(el, 'TRIPLE', '#ff9b3d'); else if (n >= 4) tag(el, 'RAMPAGE', '#ff4d5e');
        if (recent(killerId, 10, 600)) tag(el, 'HEADSHOT', '#ff4d5e');
        if (recent(killerId, 11, 600)) tag(el, 'LONG SHOT', '#3cc4ff');
        if (recent(killerId, 3, 600)) tag(el, 'CARRIER', '#ffd23d');
      }
      const FLAG_EVENTS = { 4: 'GRABBED THE FLAG', 6: 'CAPTURED THE FLAG', 9: 'RETURNED THE FLAG' };
      function onScore(ag, pid, amount, type) {
        if (!(amount > 0)) return;
        let m = lastScore.get(pid); if (!m) lastScore.set(pid, m = new Map());
        m.set(type, performance.now());
        const lk = lastKillEl.get(pid), fresh = lk && performance.now() - lk.t < 600;
        if (type === 10 && fresh) tag(lk.el, 'HEADSHOT', '#ff4d5e');
        else if (type === 11 && fresh) tag(lk.el, 'LONG SHOT', '#3cc4ff');
        else if (type === 3 && fresh) tag(lk.el, 'CARRIER', '#ffd23d');
        else if (type === 2) {
          // assist: add the name under the newest kill instead of a separate line
          let best = null; for (const v of lastKillEl.values()) if (performance.now() - v.t < 1500 && (!best || v.t > best.t)) best = v;
          if (best && best.el.isConnected && !best.el.querySelector('.kf-sub')) { const d = pdata(ag, pid); best.el.insertAdjacentHTML('beforeend', `<span class="kf-sub">+ <span style="color:${d.color}">${esc(d.name)}</span></span>`); }
        } else if (FLAG_EVENTS[type]) {
          const d = pdata(ag, pid);
          const el = addEntry(`${nameEl(d)}<span class="kf-w" style="color:#ffd23d">${ICON.flag}</span><span class="kf-d">${FLAG_EVENTS[type]}</span>`, 'event' + (pid === myPid(ag) ? ' mine' : ''), 6000);
          el.style.setProperty('--kc', '#ffd23d');
        }
      }
      function joinLeave(ag, pid, joined, d) {
        initUI();
        d = d || pdata(ag, pid);
        const el = document.createElement('div'); el.className = 'jl-e';
        el.style.setProperty('--c', d.color); el.style.setProperty('--a', joined ? '#4dff9a' : '#ff4d5e');
        el.innerHTML = `<b>${esc(d.name)}</b><i>${joined ? 'JOINED' : 'LEFT'}</i>`;
        jl.appendChild(el); while (jl.children.length > 4) jl.firstChild.remove();
        setTimeout(() => { el.style.opacity = '0'; setTimeout(() => el.remove(), 500); }, 3500);
      }

      let cur = null; const known = new Map(); let first = true;
      setInterval(() => {
        const ag = H.mo()?.gameManager?.activeGame;
        if (!ag || !ag.gameStarted) { cur = null; return; }
        if (!ag._kfHook2) {
          const oldKill = ag.verifiedKillByServer;
          ag.verifiedKillByServer = function (victimId, killerId) { try { onKill(ag, victimId, killerId); } catch (e) {} return oldKill.apply(this, arguments); };
          const oldScore = ag.offsetPlayerScore;
          ag.offsetPlayerScore = function (pid, amt, type) { try { onScore(ag, pid, amt, type); } catch (e) {} return oldScore.apply(this, arguments); };
          ag._kfHook2 = true; ag._logHook = true;
        }
        // FIRST BLOOD only when we were there from the start of the match
        if (ag !== cur) { known.clear(); first = true; streak.clear(); cur = ag; firstBlood = ![...ag.players.values()].some((p) => (p.scoreTotal || 0) > 0); }
        if (first) { for (const pid of ag.players.keys()) known.set(pid, pdata(ag, pid)); first = false; return; }
        for (const pid of ag.players.keys()) if (!known.has(pid)) { const d = pdata(ag, pid); known.set(pid, d); joinLeave(ag, pid, true, d); }
        for (const [pid, d] of known) if (!ag.players.has(pid)) { joinLeave(ag, pid, false, d); known.delete(pid); }
      }, 1000);
    }); } });

})();
