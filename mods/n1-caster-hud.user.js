// ==UserScript==
// @name         N1 Caster HUD (Tournament & Replay Broadcast)
// @namespace    shellne.n1.caster-hud
// @version      1.0.2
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
      border-radius: 10px; overflow: hidden;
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
      background: rgba(7,12,24,.86); border: 1px solid rgba(148,163,184,.25);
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
      border: 1px solid rgba(148,163,184,.22);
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
      color: #f1f5f9; box-shadow: 0 4px 12px rgba(0,0,0,.45);
    }

    /* Spectated Focus Card */
    .nc-focus {
      position: absolute; left: 50%; bottom: 88px; transform: translateX(-50%);
      display: flex; align-items: center; gap: 12px; padding: 9px 16px; border-radius: 12px;
      background: rgba(7,12,24,.90); border: 1px solid rgba(250,204,21,.45); box-shadow: 0 12px 32px rgba(0,0,0,.55); pointer-events: none;
    }
    .nc-focus .av { width: 40px; height: 40px; border-radius: 8px; background: #0f172a center/cover no-repeat; image-rendering: pixelated; }
    .nc-focus .fnm { font: 800 14px/1.1 system-ui,sans-serif; color: #fef08a; }
    .nc-focus .fsub { font: 600 11px/1.2 ui-monospace,Menlo,monospace; color: #cbd5e1; margin-top: 3px; }

    /* Settings Button & Panel */
    #n1-caster-btn {
      position: fixed; left: 12px; bottom: 112px; z-index: 2147482660;
      padding: 5px 10px; border-radius: 999px; background: rgba(10,16,28,.78); color: #bae6fd;
      border: 1px solid rgba(56,189,248,.4); font: 700 10px/1 system-ui,sans-serif; letter-spacing: .8px;
      cursor: pointer; user-select: none;
    }
    #n1-caster-cfg {
      position: fixed; left: 50%; top: 50%; transform: translate(-50%,-50%); z-index: 2147482670;
      width: min(350px, calc(100vw - 24px)); background: rgba(10,16,28,.96); color: #e2e8f0;
      border: 1px solid rgba(56,189,248,.4); border-radius: 14px; padding: 15px; display: none;
      font: 500 12px/1.4 system-ui,sans-serif; box-shadow: 0 22px 60px rgba(0,0,0,.75);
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

/* === N1_SUMI_UI_THEME_v1 === */
(function(){
  try {
    var FONT_ID = 'n1-rawbrush-font-css';
    var STYLE_ID = 'n1-sumi-theme-caster-hud';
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
        st.textContent = `#n1-caster-cfg {
  background: rgba(14, 16, 21, 0.92) !important;
  color: #f4f2ec !important;
  border: 2px solid #c8a449 !important;
  border-radius: 2px !important;
  backdrop-filter: none !important;
  -webkit-backdrop-filter: none !important;
  box-shadow: inset 0 0 0 1px rgba(244, 226, 166, 0.22), 0 0 0 2px #08090c, 0 16px 42px rgba(0, 0, 0, 0.76) !important;
}
#n1-caster-cfg h1, #n1-caster-cfg h2, #n1-caster-cfg h3, #n1-caster-cfg .title, #n1-caster-cfg .hdr {
  font-family: 'N1RawBrush', system-ui, sans-serif !important;
  letter-spacing: 0.05em !important;
  color: #ffffff !important;
  text-shadow: 1px 1px 0 #08090c !important;
}
#n1-caster-cfg button {
  border-radius: 2px !important;
  border: 1px solid rgba(255, 255, 255, 0.26) !important;
  background: rgba(24, 27, 34, 0.92) !important;
  color: #f4f2ec !important;
  font-family: 'N1RawBrush', system-ui, sans-serif !important;
  letter-spacing: 0.04em !important;
  box-shadow: inset 0 0 0 1px rgba(0, 0, 0, 0.55) !important;
  transition: border-color .12s ease, background .12s ease, color .12s ease !important;
}
#n1-caster-cfg button:hover {
  border-color: #f4e2a6 !important;
  background: rgba(200, 164, 73, 0.28) !important;
  color: #ffe370 !important;
}
#n1-caster-cfg input[type='text'], #n1-caster-cfg input[type='number'], #n1-caster-cfg select {
  background: rgba(10, 12, 16, 0.94) !important;
  color: #52f0f0 !important;
  border: 1px solid rgba(200, 164, 73, 0.5) !important;
  border-radius: 2px !important;
}
#n1-caster-cfg input[type='range'], #n1-caster-cfg input[type='checkbox'] {
  accent-color: #c8a449 !important;
}
#n1-caster-btn {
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
#n1-caster-btn:hover {
  background: url(data:image/webp;base64,UklGRpIDAABXRUJQVlA4WAoAAAAQAAAAnwAAoQAAQUxQSFgBAAABgBzbdtvm9+Psnky8B+Wc1bejAj7g3Z8PYhMRjNi2jSMDAdruUH+79xf78jBiZEwhGQcxVwBIEABTlI72K7lpkYFKLEeb/BulX1AuCqf5MVsuyQwHw2EyGsbxu8joYloOIt3P549Z+fyZi+DyczErP5eleSxEgnmF7iOax8B9xOqF/R4rEZgH3Qd8x/JO5W7If8V952UrE3Ffg+5rsHqB8/DfcUnzYGEhqF7YPBqsW+YmNnq/RdB2V1uKRP/hvm423+u2aLus7DuvaB/njfaV/u+5Kv+dd/uP/m+1Gn7un82DWLdlcaftPvew8OB3rdA+rpu13+ve/d53P5Z9IAPnrebB+y6s27IWof++S2deI/jvu5fO6zbvvwr3MruYlrPI05iRCCldSIGWgFIgUfrpBnOL7p4Q1HJILYBALgaErEVqCSCz09PK55AJqhDKqCDUpXzENzEvAlZQOCAUAgAAkBEAnQEqoACiAD5JHIlEoqEKmBQCQllbrpdiBO3bXTrAfwqKyOIHL1gxxflfoPjIHvpAmn2bSWTsvX2X3mxPl1zlEzI6uZP2RJfBZYmWnjQwMKHEC6qLtJZYPIUjlJLL32AmY5jeuWjO0yKok5Dpf/18AL03AwTAC54t1s4+cmYn1PIayt4mwZwx9ypsULy5gCngWgAA/v+E/0jitCaODNiWi1IwVsn2ax46A8llXYLGA/j8ofAQes/48ie5d9OmiopMT9tACxGztO5Gb1Gx0jyHnnT9THRlpHfRGhtd37QINyF28UJOhRKFJqfdRM/LJDVRRlNsrH6/6w0zp7joRbxa71mX9drFybV/cht15DP7AO0v46Wioq+xLbX3xfjjEar6EBRa3ANlh+8AKnGJRK3sB0a9m5Im2XEksfzFckVCS9VDfoAw3FteSkJfnAIAJ6ve6KIJ9l9aINf15GnhV1rFJmn+8S3mwlzTecO2zWaEJCEzcN9Mdx+IyGtcrS9rTsadPO0fP0eJBAFLNUEuyQB1zcAKBc4P0T9WIPbRWRwWpnCT819twWD+JJkCNzPq/5iX5XLgLGgPLOVsMotVMsz3/eq355RQEx4vIP54fvSVhvwDE8HxrDhZ2TEwKC9H6Hd/JfvQkWICIlK+A1MRosdmYBtfeH+68acAj0Lz5lDJho9CfgC0CCza6b68elwMGAAAAA==) center/100% 100% no-repeat, #c8a449 !important;
  color: #12110e !important;
  border-color: #f4e2a6 !important;
  text-shadow: none !important;
}
#n1-caster-root { font-family: 'N1RawBrush', system-ui, sans-serif !important; }`;
        head.appendChild(st);
      }
    };
    inject();
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', inject, { once: true });
  } catch (e) {}
})();
/* === /N1_SUMI_UI_THEME_v1 === */
