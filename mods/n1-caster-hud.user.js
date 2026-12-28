// ==UserScript==
// @name         N1 Caster HUD (Tournament & Replay Broadcast)
// @namespace    shellne.n1.caster-hud
// @version      1.0.1
// @description  Esports broadcast overlay for Narrow One spectators and N1 Replay Studio playback: top scoreboard with custom team names & flag status, side team rosters with avatars, live HP bars, weapon classes, K/D/F, click-to-POV switching, and broadcast event feed. Strictly disabled during live play.
// @author       shellne
// @match        *://narrow.one/*
// @grant        none
// @run-at       document-start
// @inject-into  page
// @noframes
// @downloadURL  https://raw.githubusercontent.com/4wmb9h9g77-jpg/narrow-one-mods/main/mods/n1-caster-hud.user.js
// @updateURL    https://raw.githubusercontent.com/4wmb9h9g77-jpg/narrow-one-mods/main/mods/n1-caster-hud.user.js
// ==/UserScript==
// Standalone Narrow One mod by shellne.
// Fair-Play Hard Lock: This overlay ONLY renders while spectating, during N1 Replay Studio playback,
// or in offline menu Demo Mode (never while playing a live match).
// Open settings: Alt+C (Mac: Option+C), Ctrl+Shift+C, or the compact "CASTER" button.
(function __n1BootCasterHud() {
  'use strict';
  if (window.top !== window) return;

  // Stay / iOS Safari Isolated-World auto-escape
  if (!window.__N1_CASTER_IN_PAGE__) {
    const injectPage = () => {
      const parent = document.head || document.documentElement;
      if (!parent) { document.addEventListener('DOMContentLoaded', injectPage, { once: true }); return; }
      const s = document.createElement('script');
      s.textContent = 'window.__N1_CASTER_IN_PAGE__=1;(' + __n1BootCasterHud.toString() + ')();';
      parent.appendChild(s);
      s.remove();
    };
    let inPage = false;
    try {
      const parent = document.head || document.documentElement;
      if (parent) {
        const probe = document.createElement('script');
        probe.textContent = 'window.__N1_CASTER_PROBE__=1;';
        parent.appendChild(probe);
        probe.remove();
        inPage = !!window.__N1_CASTER_PROBE__;
        try { delete window.__N1_CASTER_PROBE__; } catch (e) {}
      }
    } catch (e) {}
    if (!inPage) { injectPage(); return; }
    window.__N1_CASTER_IN_PAGE__ = 1;
  }

  if (window.__N1_CASTER_HUD__) return;

  // ------------------------------------------------------------------
  // Shared N1 engine capture base (reuses __N1HUB__ if already present)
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
    let loopOn = false;
    H.onFrame = (fn) => {
      H.frame.add(fn);
      if (loopOn) return; loopOn = true;
      (function tick() { for (const f of H.frame) { try { f(); } catch (e) {} } requestAnimationFrame(tick); })();
    };
  }
  if (!H.whenBody) H.whenBody = (fn) => (document.body ? fn() : document.addEventListener('DOMContentLoaded', fn, { once: true }));
  if (!H.style) H.style = (id, css) => {
    if (typeof H.addStyle === 'function') return H.addStyle(id, css);
    const put = () => { if (document.getElementById(id)) return; const el = document.createElement('style'); el.id = id; el.textContent = css; (document.head || document.documentElement).appendChild(el); };
    document.documentElement ? put() : document.addEventListener('DOMContentLoaded', put, { once: true });
  };
  if (!H.addStyle) H.addStyle = H.style;
  if (!H.onFrame) H.onFrame = (fn) => {
    if (H.frame && typeof H.frame.add === 'function') { H.frame.add(fn); return; }
    (function tick() { try { fn(); } catch (e) {} requestAnimationFrame(tick); })();
  };

  // Built-in AvatarHub fallback (100% standalone, reuses existing window.AvatarHub if present)
  if (!window.AvatarHub) {
    const BLANK = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=';
    window.AvatarHub = {
      cache: new Map(),
      getUrl(pid) { const d = this.cache.get(pid); return d && d.url ? d.url : BLANK; },
      getAvatar(_p, pid) { const d = this.cache.get(pid); return d && d.url ? d.image : null; },
      _getDefaultImage() { return BLANK; },
      syncPlayers(ag) {
        if (!ag || !ag.players) {
          for (const d of this.cache.values()) if (d.ref && typeof d.ref.destructor === 'function') { try { d.ref.destructor(); } catch (e) {} }
          this.cache.clear();
          return;
        }
        const latest = new Set(ag.players.keys());
        for (const [pid, d] of this.cache.entries()) {
          if (!latest.has(pid)) {
            if (d.ref && typeof d.ref.destructor === 'function') { try { d.ref.destructor(); } catch (e) {} }
            this.cache.delete(pid);
          }
        }
        for (const [pid, p] of ag.players.entries()) {
          const cached = this.cache.get(pid);
          let hash = 'no-config';
          if (p && typeof p.getSmallAvatar === 'function') {
            try { const sm = p.getSmallAvatar(); if (sm && sm.config) hash = JSON.stringify(sm.config); } catch (e) {}
          }
          if (!cached) this._fetchNewAvatar(p, pid, hash);
          else if (cached.name !== p.playerName || cached.configHash !== hash) {
            if (cached.ref && typeof cached.ref.destructor === 'function') { try { cached.ref.destructor(); } catch (e) {} }
            this.cache.delete(pid);
            this._fetchNewAvatar(p, pid, hash);
          }
        }
      },
      _fetchNewAvatar(p, pid, configHash) {
        const data = { name: p && p.playerName, configHash, ref: null, url: null, image: new Image() };
        this.cache.set(pid, data);
        (async () => {
          if (!p || typeof p.getSmallAvatar !== 'function') return;
          const sm = p.getSmallAvatar();
          if (!sm || typeof sm.getBlobUrlReference !== 'function') return;
          const ref = sm.getBlobUrlReference();
          data.ref = ref;
          if (!ref) return;
          const url = typeof ref.getBlobUrl === 'function' ? await ref.getBlobUrl() : (typeof ref === 'string' ? ref : null);
          if (url && this.cache.get(pid) === data) { data.url = url; data.image.src = url; }
        })().catch(() => {});
      },
    };
  }

  // ------------------------------------------------------------------
  // Settings & Weapon Labels
  // ------------------------------------------------------------------
  const CFG_KEY = 'n1_caster_hud_v1';
  const DEFAULTS = {
    enabled: true,
    showTopBar: true,
    showRosters: true,
    showFlags: true,
    showFeed: true,
    showFocusCard: true,
    eventTitle: 'NARROW ONE BROADCAST',
    blueName: 'BLUE',
    redName: 'RED',
    demoMode: false, // Preview layout in menu only (auto-disabled in live play)
  };
  let cfg;
  try { cfg = Object.assign({}, DEFAULTS, JSON.parse(localStorage.getItem(CFG_KEY) || '{}')); }
  catch (e) { cfg = Object.assign({}, DEFAULTS); }
  const saveCfg = () => { try { localStorage.setItem(CFG_KEY, JSON.stringify(cfg)); } catch (e) {} };

  const BOW_SHORT = {
    smallBow: 'SCOUT',
    mediumBow: 'ASSAULT',
    largeBow: 'SNIPER',
    smallCrossbow: 'RUNNER',
    repeatingCrossbow: 'SUPPORT',
    largeCrossbow: 'HEAVY',
  };
  const esc = (s) => String(s || '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  const STATE = (window.__N1_CASTER_HUD__ = {
    version: '1.0.0',
    cfg,
    visible: false,
    hudHidden: false,
    feed: [],
    prevAlive: new Map(),
    prevFlagCarrier: new Map(),
  });

  // ------------------------------------------------------------------
  // Fair-Play Context Check: ONLY allow while spectating, replaying, or menu demo
  // ------------------------------------------------------------------
  function getBroadcastContext() {
    const replayApi = window.__N1_REPLAY_STUDIO__;
    const isReplay = !!(replayApi && replayApi.PLAY && replayApi.PLAY.active);
    const mo = H.mo ? H.mo() : (window.capturedMo || window.mo || null);
    const gm = mo && mo.gameManager;
    const ag = gm && (gm.activeGame || (gm.getOnlineGame && gm.getOnlineGame()));

    if (isReplay && ag && ag.players) {
      return { allowed: true, mode: 'REPLAY', ag, mo, replayApi };
    }

    // Check if playing as an active combatant on team 1 or 2 -> HARD BLOCK
    if (ag && ag.players && ag.players.size > 0 && !ag.gameEnded) {
      let me = null;
      try { me = ag.getMyPlayer ? ag.getMyPlayer() : null; } catch (e) {}
      const isLivePlayer = !!(me && (me.teamId === 1 || me.teamId === 2));
      if (isLivePlayer) {
        return { allowed: false, mode: 'LIVE_BLOCKED', ag, mo, replayApi };
      }
      // Spectator team (teamId === 0 or > 2) or camera-only spectator
      if (ag.gameStarted || ag.players.size >= 1) {
        return { allowed: true, mode: 'SPECTATOR', ag, mo, replayApi };
      }
    }

    // Menu / offline demo preview (never active during a live match)
    if (cfg.demoMode) {
      return { allowed: true, mode: 'DEMO', ag: null, mo, replayApi };
    }
    return { allowed: false, mode: 'IDLE', ag, mo, replayApi };
  }

  // ------------------------------------------------------------------
  // Demo Data (for configuring tournament titles & layout in the menu)
  // ------------------------------------------------------------------
  function makeDemoSnapshot() {
    const mk = (id, name, team, hp, cls, k, d, f, flag, dead) => ({
      pid: id, name, team, hp, cls, melee: false, k, d, f, score: k * 100 + f * 500,
      flag, dead, avatar: window.AvatarHub._getDefaultImage(),
    });
    return {
      modeName: 'CAPTURE THE FLAG',
      timerText: '04:32',
      ctf: true,
      blueScore: 2,
      redScore: 1,
      flags: [
        { team: 2, state: 'AT BASE', carrier: '' },
        { team: 1, state: 'CARRIED', carrier: 'shellne' },
      ],
      blue: [
        mk(1, 'shellne', 2, 0.88, 'SNIPER', 14, 3, 2, true, false),
        mk(2, 'Astra', 2, 0.62, 'ASSAULT', 9, 5, 0, false, false),
        mk(3, 'Kestrel', 2, 1.00, 'SCOUT', 7, 4, 0, false, false),
        mk(4, 'Valkyrie', 2, 0.00, 'HEAVY', 5, 6, 0, false, true),
      ],
      red: [
        mk(5, 'Orion', 1, 0.94, 'ASSAULT', 11, 5, 1, false, false),
        mk(6, 'Cipher', 1, 0.35, 'SUPPORT', 8, 7, 0, false, false),
        mk(7, 'Nova', 1, 0.77, 'RUNNER', 6, 8, 0, false, false),
        mk(8, 'Helios', 1, 0.00, 'SNIPER', 4, 9, 0, false, true),
      ],
      focusPid: 1,
      feed: [
        { text: 'shellne picked up RED FLAG', col: '#38bdf8' },
        { text: 'Orion eliminated Valkyrie', col: '#ff5268' },
      ],
    };
  }

  function extractSnapshot(ctx) {
    if (ctx.mode === 'DEMO') return makeDemoSnapshot();
    const { ag, replayApi } = ctx;
    if (window.AvatarHub && typeof window.AvatarHub.syncPlayers === 'function') {
      try { window.AvatarHub.syncPlayers(ag); } catch (e) {}
    }

    const blue = [], red = [];
    const aliveNow = new Map();
    const carriersByFlagTeam = new Map();

    ag.players.forEach((p, pid) => {
      if (!p || (p.teamId !== 1 && p.teamId !== 2)) return;
      const dead = !!p.dead;
      const hp = dead ? 0 : Math.max(0, Math.min(1, p.health == null ? 1 : p.health));
      const bowId = p.bowWeapon && p.bowWeapon.bowWeaponTypeId;
      const cls = BOW_SHORT[bowId] || 'ARCHER';
      const holding = !!p.holdingFlag;
      if (holding && p.holdingFlag && p.holdingFlag.teamId != null) {
        carriersByFlagTeam.set(p.holdingFlag.teamId, p.playerName || ('#' + pid));
      }
      const k = p.kills || p.scoreKills || 0;
      const d = p.deaths || p.scoreDeaths || 0;
      const f = p.flags || p.scoreFlags || 0;
      const sc = p.score || p.scoreTotal || (k * 100 + f * 500);
      const item = {
        pid,
        name: p.playerName || ('Player #' + pid),
        team: p.teamId,
        hp,
        cls,
        melee: !!p.hasActiveMeleeWeapon,
        k, d, f, score: sc,
        flag: holding,
        dead,
        avatar: window.AvatarHub ? window.AvatarHub.getUrl(pid) : '',
      };
      if (p.teamId === 2) blue.push(item); else red.push(item);

      // Feed: track eliminations
      aliveNow.set(pid, !dead);
      if (STATE.prevAlive.get(pid) === true && dead) {
        pushFeed(`${item.name} was eliminated`, p.teamId === 2 ? '#ff5268' : '#38bdf8');
      }
    });

    STATE.prevAlive = aliveNow;
    const sortFn = (a, b) => (b.flag - a.flag) || (b.score - a.score) || (b.k - a.k);
    blue.sort(sortFn);
    red.sort(sortFn);

    // Flags status
    const flags = [];
    for (const ft of [2, 1]) {
      const carrier = carriersByFlagTeam.get(ft) || '';
      const prev = STATE.prevFlagCarrier.get(ft) || '';
      if (carrier && carrier !== prev) {
        pushFeed(`${carrier} grabbed ${ft === 2 ? cfg.blueName : cfg.redName} FLAG`, ft === 2 ? '#ff5268' : '#38bdf8');
      } else if (!carrier && prev) {
        pushFeed(`${ft === 2 ? cfg.blueName : cfg.redName} FLAG dropped / returned`, '#ffd24a');
      }
      STATE.prevFlagCarrier.set(ft, carrier);
      flags.push({ team: ft, state: carrier ? 'CARRIED' : 'SAFE', carrier });
    }

    const ctf = ag.activeGamemode === 1 || (Array.isArray(ag.flags) && ag.flags.length > 0);
    const sum = (arr, key) => arr.reduce((a, x) => a + (x[key] || 0), 0);
    const blueScore = ctf ? sum(blue, 'f') : sum(blue, 'k');
    const redScore = ctf ? sum(red, 'f') : sum(red, 'k');
    const modeEl = document.querySelector('.active-gamemode-container span');
    const timerEl = document.querySelector('.game-timer-ui, .timer-text, [class*="timer"]');
    const modeName = ((modeEl && modeEl.textContent) || (ctf ? 'CAPTURE THE FLAG' : 'MATCH')).trim().toUpperCase();
    const timerText = ((timerEl && timerEl.textContent) || ctx.mode).trim().slice(0, 12);

    let focusPid = -1;
    if (replayApi && replayApi.PLAY && replayApi.PLAY.active) focusPid = replayApi.PLAY.targetId;

    const nowMs = performance.now();
    STATE.feed = STATE.feed.filter((x) => nowMs - x.at < 5500).slice(0, 4);

    return { modeName, timerText, ctf, blueScore, redScore, flags, blue, red, focusPid, feed: STATE.feed };
  }

  function pushFeed(text, col) {
    STATE.feed.unshift({ text, col, at: performance.now() });
    if (STATE.feed.length > 5) STATE.feed.length = 5;
  }

  // ------------------------------------------------------------------
  // Styles & UI
  // ------------------------------------------------------------------
  H.style('n1-caster-css', `
    #n1-caster-root {
      position: fixed; inset: 0; z-index: 2147482650; pointer-events: none;
      font-family: 'Segoe UI', system-ui, -apple-system, sans-serif; color: #eef7ff; display: none;
    }
    #n1-caster-root.on { display: block; }

    /* Top esports scoreboard */
    .nc-top {
      position: absolute; top: 10px; left: 50%; transform: translateX(-50%);
      display: flex; flex-direction: column; align-items: center; gap: 4px; pointer-events: none;
    }
    .nc-event {
      font: 800 9px/1 system-ui,sans-serif; letter-spacing: 2.2px; color: #94a3b8;
      background: rgba(6,11,22,.85); padding: 4px 14px; border-radius: 999px;
      border: 1px solid rgba(148,163,184,.25); text-transform: uppercase;
    }
    .nc-board {
      display: grid; grid-template-columns: 150px 56px 104px 56px 150px; align-items: stretch;
      background: rgba(7,12,24,.90); border: 1px solid rgba(125,211,252,.28);
      border-radius: 10px; overflow: hidden; backdrop-filter: blur(10px);
      box-shadow: 0 12px 34px rgba(0,0,0,.6);
    }
    .nc-tname { display: flex; align-items: center; padding: 8px 14px; font: 900 13px/1 system-ui,sans-serif; letter-spacing: 1.4px; text-transform: uppercase; }
    .nc-tname.blue { background: linear-gradient(90deg, rgba(56,189,248,.32), rgba(56,189,248,.06)); color: #bae6fd; justify-content: flex-start; border-left: 4px solid #38bdf8; }
    .nc-tname.red  { background: linear-gradient(270deg, rgba(255,82,104,.32), rgba(255,82,104,.06)); color: #fecdd3; justify-content: flex-end; border-right: 4px solid #ff5268; }
    .nc-sc { display: flex; align-items: center; justify-content: center; font: 900 22px/1 system-ui,sans-serif; }
    .nc-sc.blue { color: #38bdf8; background: rgba(56,189,248,.12); }
    .nc-sc.red  { color: #ff5268; background: rgba(255,82,104,.12); }
    .nc-mid { display: flex; flex-direction: column; align-items: center; justify-content: center; padding: 4px 6px; background: rgba(15,23,42,.95); }
    .nc-timer { font: 800 13px/1.1 ui-monospace,Menlo,monospace; color: #f8fafc; }
    .nc-mode  { font: 700 8px/1.2 system-ui,sans-serif; letter-spacing: 1px; color: #7dd3fc; opacity: .85; margin-top: 2px; white-space: nowrap; }

    .nc-flags { display: flex; gap: 8px; }
    .nc-fl {
      font: 700 10px/1 system-ui,sans-serif; padding: 4px 10px; border-radius: 999px;
      background: rgba(7,12,24,.86); border: 1px solid rgba(148,163,184,.25); backdrop-filter: blur(6px);
    }
    .nc-fl.blue { border-color: rgba(56,189,248,.5); color: #7dd3fc; }
    .nc-fl.red  { border-color: rgba(255,82,104,.5); color: #fda4af; }
    .nc-fl.hot  { background: rgba(250,204,21,.2); border-color: #facc15; color: #fef08a; }

    /* Side Team Rosters */
    .nc-side {
      position: absolute; top: 112px; width: 224px; display: flex; flex-direction: column; gap: 6px;
      pointer-events: auto;
    }
    .nc-side.left  { left: 12px; }
    .nc-side.right { right: 12px; }
    .nc-card {
      position: relative; display: grid; grid-template-columns: 32px 1fr; gap: 8px; align-items: center;
      padding: 7px 9px; border-radius: 9px; background: rgba(8,14,26,.86);
      border: 1px solid rgba(148,163,184,.22); backdrop-filter: blur(8px);
      cursor: pointer; transition: transform .12s, border-color .15s, opacity .15s;
      box-shadow: 0 6px 18px rgba(0,0,0,.45);
    }
    .nc-card:hover { transform: translateY(-1px); border-color: #7dd3fc; }
    .nc-card.blue { border-left: 3px solid #38bdf8; }
    .nc-card.red  { border-right: 3px solid #ff5268; }
    .nc-card.dead { opacity: .45; filter: grayscale(.65); }
    .nc-card.focus { border-color: #facc15; box-shadow: 0 0 0 1px #facc15, 0 8px 22px rgba(250,204,21,.25); }
    .nc-av {
      width: 32px; height: 32px; border-radius: 6px; background: #0f172a center/cover no-repeat;
      image-rendering: pixelated; border: 1px solid rgba(255,255,255,.15);
    }
    .nc-info { min-width: 0; display: flex; flex-direction: column; gap: 3px; }
    .nc-r1 { display: flex; align-items: center; justify-content: space-between; gap: 4px; }
    .nc-nm { font: 700 12px/1.1 system-ui,sans-serif; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; color: #f8fafc; }
    .nc-cls { font: 700 9px/1 system-ui,sans-serif; padding: 2px 5px; border-radius: 4px; background: rgba(148,163,184,.2); color: #cbd5e1; flex-shrink: 0; }
    .nc-cls.flag { background: rgba(250,204,21,.28); color: #fef08a; }
    .nc-hpbar { height: 5px; width: 100%; border-radius: 99px; background: rgba(255,255,255,.12); overflow: hidden; }
    .nc-hpfill { height: 100%; transition: width .15s linear; }
    .nc-r2 { display: flex; align-items: center; justify-content: space-between; font: 600 10px/1 ui-monospace,Menlo,monospace; color: #94a3b8; }

    /* Broadcast Event Feed */
    .nc-feed {
      position: absolute; right: 14px; top: 56px; display: flex; flex-direction: column; align-items: flex-end; gap: 4px;
      pointer-events: none;
    }
    .nc-fitem {
      font: 700 11px/1.2 system-ui,sans-serif; padding: 5px 10px; border-radius: 6px;
      background: rgba(7,12,24,.86); border-right: 3px solid var(--fc, #38bdf8);
      color: #f1f5f9; backdrop-filter: blur(6px); box-shadow: 0 4px 12px rgba(0,0,0,.45);
    }

    /* Spectated Focus Card */
    .nc-focus {
      position: absolute; left: 50%; bottom: 88px; transform: translateX(-50%);
      display: flex; align-items: center; gap: 12px; padding: 9px 16px; border-radius: 12px;
      background: rgba(7,12,24,.90); border: 1px solid rgba(250,204,21,.45);
      backdrop-filter: blur(10px); box-shadow: 0 12px 32px rgba(0,0,0,.55); pointer-events: none;
    }
    .nc-focus .av { width: 40px; height: 40px; border-radius: 8px; background: #0f172a center/cover no-repeat; image-rendering: pixelated; }
    .nc-focus .fnm { font: 800 14px/1.1 system-ui,sans-serif; color: #fef08a; }
    .nc-focus .fsub { font: 600 11px/1.2 ui-monospace,Menlo,monospace; color: #cbd5e1; margin-top: 3px; }

    /* Settings Button & Panel */
    #n1-caster-btn {
      position: fixed; left: 12px; bottom: 112px; z-index: 2147482660;
      padding: 5px 10px; border-radius: 999px; background: rgba(10,16,28,.78); color: #bae6fd;
      border: 1px solid rgba(56,189,248,.4); font: 700 10px/1 system-ui,sans-serif; letter-spacing: .8px;
      cursor: pointer; backdrop-filter: blur(6px); user-select: none;
    }
    #n1-caster-cfg {
      position: fixed; left: 50%; top: 50%; transform: translate(-50%,-50%); z-index: 2147482670;
      width: min(350px, calc(100vw - 24px)); background: rgba(10,16,28,.96); color: #e2e8f0;
      border: 1px solid rgba(56,189,248,.4); border-radius: 14px; padding: 15px; display: none;
      font: 500 12px/1.4 system-ui,sans-serif; box-shadow: 0 22px 60px rgba(0,0,0,.75); backdrop-filter: blur(12px);
    }
    #n1-caster-cfg.open { display: block; }
    #n1-caster-cfg .hdr { display: flex; justify-content: space-between; align-items: center; margin-bottom: 10px; }
    #n1-caster-cfg .row { display: flex; justify-content: space-between; align-items: center; gap: 8px; margin: 7px 0; }
    #n1-caster-cfg input[type=text] {
      width: 175px; padding: 5px 8px; border-radius: 7px; border: 1px solid rgba(148,163,184,.35);
      background: rgba(15,23,42,.9); color: #f8fafc; font: 600 11px system-ui,sans-serif;
    }
    .nc-pbtn {
      background: rgba(30,41,59,.9); color: #f1f5f9; border: 1px solid rgba(148,163,184,.32);
      border-radius: 7px; padding: 5px 10px; font: 600 11px/1.1 system-ui,sans-serif; cursor: pointer;
    }
    .nc-pbtn.on { background: rgba(56,189,248,.24); border-color: #38bdf8; color: #e0f2fe; }

    @media (max-width: 820px) {
      .nc-board { grid-template-columns: 82px 38px 78px 38px 82px; }
      .nc-tname { padding: 6px 8px; font-size: 10px; }
      .nc-sc { font-size: 16px; }
      .nc-side { width: 148px; top: 96px; }
      .nc-av { width: 24px; height: 24px; }
      .nc-card { grid-template-columns: 24px 1fr; padding: 5px 6px; gap: 5px; }
      .nc-focus { bottom: 108px; padding: 7px 12px; }
    }
  `);

  let rootEl = null, btnEl = null, cfgEl = null, lastHtml = '';

  function hpColor(hp) {
    return hp > 0.55 ? '#4ade80' : hp > 0.25 ? '#facc15' : '#ff5268';
  }

  function renderCard(p, sideClass, focusPid) {
    const clsTag = p.flag ? '<span class="nc-cls flag">FLAG</span>' : `<span class="nc-cls">${p.melee ? 'MELEE' : p.cls}</span>`;
    return `<div class="nc-card ${sideClass}${p.dead ? ' dead' : ''}${p.pid === focusPid ? ' focus' : ''}" data-pid="${p.pid}">
      <div class="nc-av" style="background-image:url('${p.avatar}')"></div>
      <div class="nc-info">
        <div class="nc-r1"><span class="nc-nm">${esc(p.name)}</span>${clsTag}</div>
        <div class="nc-hpbar"><div class="nc-hpfill" style="width:${Math.round(p.hp * 100)}%;background:${hpColor(p.hp)}"></div></div>
        <div class="nc-r2"><span>${p.dead ? 'DEAD' : Math.round(p.hp * 100) + ' HP'}</span><span>${p.k}/${p.d}${p.f ? ' · ⚑' + p.f : ''}</span></div>
      </div>
    </div>`;
  }

  function updateOverlay() {
    if (!rootEl) return;
    const ctx = getBroadcastContext();
    const shouldShow = cfg.enabled && !STATE.hudHidden && ctx.allowed;
    STATE.visible = shouldShow;
    rootEl.classList.toggle('on', shouldShow);
    if (btnEl) {
      // Hide settings pill while actively playing a live match so it never clutters gameplay
      btnEl.style.display = ctx.mode === 'LIVE_BLOCKED' ? 'none' : '';
    }
    if (!shouldShow) return;

    const snap = extractSnapshot(ctx);
    const focusP = snap.focusPid >= 0 ? [...snap.blue, ...snap.red].find((x) => x.pid === snap.focusPid) : null;

    const topHtml = cfg.showTopBar ? `
      <div class="nc-top">
        <div class="nc-event">${esc(cfg.eventTitle)}${ctx.mode === 'DEMO' ? ' · DEMO' : ''}</div>
        <div class="nc-board">
          <div class="nc-tname blue">${esc(cfg.blueName)}</div>
          <div class="nc-sc blue">${snap.blueScore}</div>
          <div class="nc-mid"><div class="nc-timer">${esc(snap.timerText)}</div><div class="nc-mode">${esc(snap.modeName)}</div></div>
          <div class="nc-sc red">${snap.redScore}</div>
          <div class="nc-tname red">${esc(cfg.redName)}</div>
        </div>
        ${cfg.showFlags && snap.ctf ? `<div class="nc-flags">${snap.flags.map((f) => {
          const tName = f.team === 2 ? cfg.blueName : cfg.redName;
          const hot = f.state === 'CARRIED';
          return `<span class="nc-fl ${f.team === 2 ? 'blue' : 'red'}${hot ? ' hot' : ''}">⚑ ${esc(tName)}: ${hot ? esc(f.carrier) : 'BASE'}</span>`;
        }).join('')}</div>` : ''}
      </div>` : '';

    const rostersHtml = cfg.showRosters ? `
      <div class="nc-side left">${snap.blue.map((p) => renderCard(p, 'blue', snap.focusPid)).join('')}</div>
      <div class="nc-side right">${snap.red.map((p) => renderCard(p, 'red', snap.focusPid)).join('')}</div>` : '';

    const feedHtml = cfg.showFeed && snap.feed.length ? `
      <div class="nc-feed">${snap.feed.map((f) => `<div class="nc-fitem" style="--fc:${f.col}">${esc(f.text)}</div>`).join('')}</div>` : '';

    const focusHtml = cfg.showFocusCard && focusP ? `
      <div class="nc-focus">
        <div class="av" style="background-image:url('${focusP.avatar}')"></div>
        <div>
          <div class="fnm">${esc(focusP.name)} · ${focusP.melee ? 'MELEE' : focusP.cls}</div>
          <div class="fsub">${focusP.dead ? 'ELIMINATED' : Math.round(focusP.hp * 100) + ' HP'} · K ${focusP.k} / D ${focusP.d}${focusP.f ? ' / ⚑ ' + focusP.f : ''}</div>
        </div>
      </div>` : '';

    const html = topHtml + rostersHtml + feedHtml + focusHtml;
    if (html !== lastHtml) {
      rootEl.innerHTML = html;
      lastHtml = html;
      rootEl.querySelectorAll('.nc-card[data-pid]').forEach((el) => {
        el.onclick = (e) => {
          e.stopPropagation();
          const pid = Number(el.dataset.pid);
          const rep = window.__N1_REPLAY_STUDIO__;
          if (rep && rep.PLAY && rep.PLAY.active) {
            rep.PLAY.targetId = pid;
            if (rep.PLAY.camMode === 'free') rep.PLAY.camMode = 'third';
            rep.PLAY.smoothPos = null;
          }
        };
      });
    }
  }

  function renderCfgPanel() {
    if (!cfgEl) return;
    cfgEl.innerHTML = `
      <div class="hdr">
        <strong style="color:#7dd3fc;letter-spacing:1px">N1 CASTER HUD</strong>
        <button class="nc-pbtn" id="nc-x">✕</button>
      </div>
      <div class="row"><span>Caster Overlay</span><button class="nc-pbtn ${cfg.enabled ? 'on' : ''}" id="nc-en">${cfg.enabled ? 'ON' : 'OFF'}</button></div>
      <div class="row"><span>Menu Demo Preview</span><button class="nc-pbtn ${cfg.demoMode ? 'on' : ''}" id="nc-demo">${cfg.demoMode ? 'ON' : 'OFF'}</button></div>
      <div class="row"><span>Event Title</span><input type="text" id="nc-ev" value="${esc(cfg.eventTitle)}"></div>
      <div class="row"><span>Blue Team Name</span><input type="text" id="nc-bn" value="${esc(cfg.blueName)}"></div>
      <div class="row"><span>Red Team Name</span><input type="text" id="nc-rn" value="${esc(cfg.redName)}"></div>
      <div class="row"><span>Top Scoreboard</span><button class="nc-pbtn ${cfg.showTopBar ? 'on' : ''}" data-t="showTopBar">${cfg.showTopBar ? 'Shown' : 'Hidden'}</button></div>
      <div class="row"><span>Side Player Rosters</span><button class="nc-pbtn ${cfg.showRosters ? 'on' : ''}" data-t="showRosters">${cfg.showRosters ? 'Shown' : 'Hidden'}</button></div>
      <div class="row"><span>Flag Status</span><button class="nc-pbtn ${cfg.showFlags ? 'on' : ''}" data-t="showFlags">${cfg.showFlags ? 'Shown' : 'Hidden'}</button></div>
      <div class="row"><span>Event Feed</span><button class="nc-pbtn ${cfg.showFeed ? 'on' : ''}" data-t="showFeed">${cfg.showFeed ? 'Shown' : 'Hidden'}</button></div>
      <div class="row"><span>Spectated Focus Card</span><button class="nc-pbtn ${cfg.showFocusCard ? 'on' : ''}" data-t="showFocusCard">${cfg.showFocusCard ? 'Shown' : 'Hidden'}</button></div>
      <div style="margin-top:8px;font-size:10px;color:#64748b">
        Auto-activates only in Spectator mode or N1 Replay Studio playback (hard-locked off during live play). Hotkeys: Alt+C / Ctrl+Shift+C settings · Shift+H hide overlay.
      </div>
    `;
    const $ = (s) => cfgEl.querySelector(s);
    $('#nc-x').onclick = () => cfgEl.classList.remove('open');
    $('#nc-en').onclick = () => { cfg.enabled = !cfg.enabled; saveCfg(); renderCfgPanel(); updateOverlay(); };
    $('#nc-demo').onclick = () => { cfg.demoMode = !cfg.demoMode; saveCfg(); renderCfgPanel(); updateOverlay(); };
    $('#nc-ev').oninput = (e) => { cfg.eventTitle = e.target.value; saveCfg(); };
    $('#nc-bn').oninput = (e) => { cfg.blueName = e.target.value; saveCfg(); };
    $('#nc-rn').oninput = (e) => { cfg.redName = e.target.value; saveCfg(); };
    cfgEl.querySelectorAll('[data-t]').forEach((b) => {
      b.onclick = () => { const k = b.dataset.t; cfg[k] = !cfg[k]; saveCfg(); renderCfgPanel(); updateOverlay(); };
    });
  }

  function buildUI() {
    if (document.getElementById('n1-caster-root')) return;
    rootEl = document.createElement('div');
    rootEl.id = 'n1-caster-root';
    document.body.appendChild(rootEl);

    btnEl = document.createElement('button');
    btnEl.id = 'n1-caster-btn';
    btnEl.textContent = 'CASTER';
    btnEl.title = 'N1 Caster HUD settings (Alt+C / Ctrl+Shift+C)';
    btnEl.onclick = (e) => { e.stopPropagation(); cfgEl.classList.toggle('open'); if (cfgEl.classList.contains('open')) renderCfgPanel(); };
    document.body.appendChild(btnEl);

    cfgEl = document.createElement('div');
    cfgEl.id = 'n1-caster-cfg';
    cfgEl.addEventListener('pointerdown', (e) => e.stopPropagation());
    cfgEl.addEventListener('keydown', (e) => e.stopPropagation());
    document.body.appendChild(cfgEl);

    setInterval(updateOverlay, 200);
  }

  window.addEventListener('keydown', (e) => {
    const tag = document.activeElement && document.activeElement.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA') return;
    if ((e.altKey && !e.ctrlKey && !e.metaKey && e.code === 'KeyC') || (e.ctrlKey && e.shiftKey && !e.altKey && e.code === 'KeyC')) {
      e.preventDefault();
      if (cfgEl) { cfgEl.classList.toggle('open'); if (cfgEl.classList.contains('open')) renderCfgPanel(); }
    } else if (e.shiftKey && !e.ctrlKey && !e.altKey && !e.metaKey && e.code === 'KeyH' && STATE.visible) {
      e.preventDefault();
      STATE.hudHidden = !STATE.hudHidden;
      updateOverlay();
    } else if (e.code === 'Escape' && cfgEl && cfgEl.classList.contains('open')) {
      cfgEl.classList.remove('open');
    }
  }, true);

  H.whenBody(buildUI);
})();
