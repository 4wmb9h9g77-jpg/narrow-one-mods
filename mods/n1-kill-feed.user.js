// ==UserScript==
// @name         N1 Kill Feed
// @namespace    shellne.n1.kill-feed
// @version      3.2.1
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

/* === N1_SUMI_UI_THEME_v1 === */
(function(){
  try {
    var FONT_ID = 'n1-rawbrush-font-css';
    var STYLE_ID = 'n1-sumi-theme-kill-feed';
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
        st.textContent = `#kf-wrapper > div, #jl-wrapper > div { background: rgba(14,16,21,.88) !important; border-radius: 2px !important; border: 1px solid rgba(255,255,255,.18) !important; border-left: 3px solid #c8a449 !important; box-shadow: 0 4px 12px rgba(0,0,0,.55) !important; font-family: 'N1RawBrush', system-ui, sans-serif !important; letter-spacing: .04em !important; } #kf-banner { background: url(data:image/webp;base64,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) center/100% 100% no-repeat !important; font-family: 'N1RawBrush', sans-serif !important; text-shadow: 1.5px 1.5px 0 #08090c !important; }`;
        head.appendChild(st);
      }
    };
    inject();
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', inject, { once: true });
  } catch (e) {}
})();
/* === /N1_SUMI_UI_THEME_v1 === */
