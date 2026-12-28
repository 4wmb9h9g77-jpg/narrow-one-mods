// ==UserScript==
// @name         Narrow One - True Enhanced Scoreboard (v26.2 Layout Fix)
// @version      27.4.0
// @description  Hold Tab (or tap the mobile scoreboard button) for a cyber scoreboard: team score, both teams side by side, score, K/D, flags, ping bars, MVP, and automatic match-end results with winner banner.
// @author       shellne
// @match        *://narrow.one/*
// @grant        none
// @run-at       document-start
// @inject-into  page
// @noframes
// @downloadURL  https://raw.githubusercontent.com/4wmb9h9g77-jpg/narrow-one-mods/main/mods/true-enhanced-scoreboard-v26-2-layout-fix.user.js
// @updateURL    https://raw.githubusercontent.com/4wmb9h9g77-jpg/narrow-one-mods/main/mods/true-enhanced-scoreboard-v26-2-layout-fix.user.js
// ==/UserScript==

(function __n1BootScoreboard() {
  'use strict';
  if (window.top !== window) return;
  if (!window.__N1_SB_IN_PAGE__) {
    const injectPage = () => {
      const parent = document.head || document.documentElement;
      if (!parent) { document.addEventListener('DOMContentLoaded', injectPage, { once: true }); return; }
      const s = document.createElement('script');
      s.textContent = 'window.__N1_SB_IN_PAGE__=1;(' + __n1BootScoreboard.toString() + ')();';
      parent.appendChild(s);
      s.remove();
    };
    let inPage = false;
    try {
      const parent = document.head || document.documentElement;
      if (parent) {
        const probe = document.createElement('script');
        probe.textContent = 'window.__N1_SB_PROBE__=1;';
        parent.appendChild(probe);
        probe.remove();
        inPage = !!window.__N1_SB_PROBE__;
        try { delete window.__N1_SB_PROBE__; } catch (e) {}
      }
    } catch (e) {}
    if (!inPage) { injectPage(); return; }
    window.__N1_SB_IN_PAGE__ = 1;
  }

  // Standalone engine capture fallback (reuses __N1HUB__ if another N1 mod already set it up)
  if (!window.__N1HUB__) {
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
    const H = window.__N1HUB__ = { version: 'standalone', mods: [], frame: new Set(), started: new Set() };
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
    H.addStyle = H.style;
    H.removeStyle = (id) => { const el = document.getElementById(id); if (el) el.remove(); };
    let loopOn = false;
    H.onFrame = (fn) => {
      H.frame.add(fn);
      if (loopOn) return; loopOn = true;
      (function tick() { for (const f of H.frame) { try { f(); } catch (e) {} } requestAnimationFrame(tick); })();
    };
  }

  const CFG = { toggleKey: 'Tab', holdToShow: true };
  let overlayVisible = false;
  let mobileOpened = false;
  let overlayEl = null;
  let updateInterval = null;

  // Built-in AvatarHub fallback so scoreboard avatars always render standalone
  // (reuses an existing window.AvatarHub if another N1 mod already initialized it)
  if (!window.AvatarHub) {
    const DEFAULT_AVATAR = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=";
    window.AvatarHub = {
      cache: new Map(),
      getUrl(pid) {
        const d = this.cache.get(pid);
        return d && d.url ? d.url : DEFAULT_AVATAR;
      },
      getAvatar(_player, pid) {
        const d = this.cache.get(pid);
        return d && d.url ? d.image : null;
      },
      _getDefaultImage() { return DEFAULT_AVATAR; },
      syncPlayers(ag) {
        if (!ag || !ag.players || !ag.gameStarted) {
          for (const d of this.cache.values()) {
            if (d.ref && typeof d.ref.destructor === 'function') { try { d.ref.destructor(); } catch (e) {} }
          }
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
        for (const [pid, player] of ag.players.entries()) {
          const cached = this.cache.get(pid);
          let hash = 'no-config';
          if (player && typeof player.getSmallAvatar === 'function') {
            try {
              const sm = player.getSmallAvatar();
              if (sm && sm.config) hash = JSON.stringify(sm.config);
            } catch (e) {}
          }
          if (!cached) {
            this._fetchNewAvatar(player, pid, hash);
          } else if (cached.name !== player.playerName || cached.configHash !== hash) {
            if (cached.ref && typeof cached.ref.destructor === 'function') { try { cached.ref.destructor(); } catch (e) {} }
            this.cache.delete(pid);
            this._fetchNewAvatar(player, pid, hash);
          }
        }
      },
      _fetchNewAvatar(player, pid, configHash) {
        const data = { name: player && player.playerName, configHash, ref: null, url: null, image: new Image() };
        this.cache.set(pid, data);
        (async () => {
          if (!player || typeof player.getSmallAvatar !== 'function') return;
          const sm = player.getSmallAvatar();
          if (!sm || typeof sm.getBlobUrlReference !== 'function') return;
          const ref = sm.getBlobUrlReference();
          data.ref = ref;
          if (!ref) return;
          const url = typeof ref.getBlobUrl === 'function' ? await ref.getBlobUrl() : (typeof ref === 'string' ? ref : null);
          if (url && this.cache.get(pid) === data) {
            data.url = url;
            data.image.src = url;
            window.dispatchEvent(new CustomEvent('AvatarHub:Update', { detail: { pid, url } }));
          }
        })().catch(() => {});
      },
    };
    setInterval(() => {
      const mo = window.capturedMo || window.mo;
      const ag = mo?.gameManager?.activeGame;
      if (window.AvatarHub && typeof window.AvatarHub.syncPlayers === 'function') window.AvatarHub.syncPlayers(ag);
    }, 1000);
  }

  // Avatar updates from AvatarHub
  window.addEventListener('AvatarHub:Update', (e) => {
      const { pid, url } = e.detail;
      if (frozenEndData) {
          for (const t of [1, 2]) for (const p of frozenEndData[t].players) if (p.pid === pid) p.avatarUrl = url;
      }
      if (overlayVisible && overlayEl) {
          const avatarEl = overlayEl.querySelector(`[data-pid="${pid}"] .sb-avatar`);
          if (avatarEl) {
              avatarEl.style.backgroundImage = `url('${url}')`;
          }
      }
  });

  const style = document.createElement('style');
  style.innerHTML = `
    #no-enhanced-scoreboard {
      position: fixed; inset: 0; z-index: 2147483000; pointer-events: none; opacity: 0; transition: opacity .12s ease;
      background: radial-gradient(ellipse 70% 60% at 50% 45%, rgba(2,6,14,.55), rgba(2,6,14,.25) 70%, transparent);
      color: #d8fbff; font-family: CyRajdhani, Rajdhani, 'Segoe UI', sans-serif;
    }
    .sb-wrap { position: absolute; left: 50%; top: 50%; transform: translate(-50%, -52%); width: min(880px, 84%); max-height: 78vh; overflow: hidden;
      background: linear-gradient(180deg, rgba(10,20,36,.92), rgba(4,9,18,.94)); border: 1px solid rgba(0,242,255,.28);
      box-shadow: 0 0 0 1px rgba(0,0,0,.6), 0 18px 60px rgba(0,0,0,.6), inset 0 0 40px rgba(0,242,255,.05);
      clip-path: polygon(16px 0, 100% 0, 100% calc(100% - 16px), calc(100% - 16px) 100%, 0 100%, 0 16px); }
    #no-enhanced-scoreboard.sb-in .sb-wrap { animation: sbIn .18s cubic-bezier(.2,.9,.2,1); }
    @keyframes sbIn { from { opacity: 0; transform: translate(-50%, -50%) scale(.985); } }
    .sb-wrap::before { content: ''; position: absolute; left: 0; right: 0; top: 0; height: 1px; background: linear-gradient(90deg, transparent, #00f2ff, #ff3dd8, transparent); opacity: .8; }

    .sb-top { display: grid; grid-template-columns: 1fr auto 1fr; align-items: center; padding: 14px 22px 12px; border-bottom: 1px solid rgba(0,242,255,.12); }
    .sb-team { display: flex; align-items: center; gap: 10px; font: 800 13px CyOrbitron, Orbitron, sans-serif; letter-spacing: .28em; }
    .sb-team.right { justify-content: flex-end; }
    .sb-team i { width: 8px; height: 22px; background: var(--tc); box-shadow: 0 0 12px var(--tc); clip-path: polygon(0 0, 100% 3px, 100% calc(100% - 3px), 0 100%); }
    .sb-team span { color: var(--tc); text-shadow: 0 0 10px color-mix(in srgb, var(--tc) 55%, transparent); }
    .sb-team small { font: 600 11px CyRajdhani, sans-serif; letter-spacing: .1em; color: rgba(216,251,255,.45); }
    .sb-mid { text-align: center; }
    .sb-score { font: 900 30px/1 CyOrbitron, Orbitron, sans-serif; letter-spacing: .06em; color: #e6feff; }
    .sb-score b { color: var(--l); text-shadow: 0 0 14px var(--l); font-weight: 900; } .sb-score u { text-decoration: none; color: var(--r); text-shadow: 0 0 14px var(--r); }
    .sb-score em { font-style: normal; color: rgba(216,251,255,.3); margin: 0 12px; font-size: 20px; vertical-align: 4px; }
    .sb-mode { font: 700 9px CyOrbitron, sans-serif; letter-spacing: .34em; color: rgba(0,242,255,.7); margin-top: 6px; }

    .sb-cols { display: grid; grid-template-columns: 1fr 1fr; }
    .sb-col + .sb-col { border-left: 1px solid rgba(0,242,255,.10); }
    .sb-col { --tc: #3cc4ff; position: relative; }
    .sb-col::before { content: ''; position: absolute; left: 0; right: 0; top: 0; height: 2px; background: linear-gradient(90deg, transparent, var(--tc), transparent); opacity: .9; }
    .sb-head, .sb-row { display: grid; grid-template-columns: 22px 1fr 54px 26px 26px 42px var(--fw, 0px) 46px; align-items: center; gap: 6px; padding: 0 14px; }
    .sb-head { height: 26px; font: 700 8.5px CyOrbitron, sans-serif; letter-spacing: .18em; color: rgba(216,251,255,.38); }
    .sb-head > :nth-child(n+3), .sb-row > :nth-child(n+3) { text-align: right; }
    .sb-row { height: 34px; position: relative; font-size: 14px; font-weight: 700; border-top: 1px solid rgba(255,255,255,.035); }
    .sb-row:nth-child(odd) { background: rgba(255,255,255,.018); }
    .sb-row.me { background: linear-gradient(90deg, rgba(0,242,255,.16), rgba(0,242,255,.03)); }
    .sb-row.me::before { content: ''; position: absolute; left: 0; top: 4px; bottom: 4px; width: 3px; background: #00f2ff; box-shadow: 0 0 10px #00f2ff; }
    .sb-row.dead { opacity: .5; }
    .sb-rank { font: 700 10px CyOrbitron, sans-serif; color: rgba(216,251,255,.35); }
    .sb-who { display: flex; align-items: center; gap: 8px; min-width: 0; }
    .sb-av { width: 24px; height: 24px; flex: 0 0 auto; background: #0c1828 center / cover no-repeat; image-rendering: pixelated; border: 1px solid color-mix(in srgb, var(--tc) 55%, transparent); }
    .sb-nm { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: #e6feff; }
    .sb-row.me .sb-nm { color: #00f2ff; text-shadow: 0 0 8px rgba(0,242,255,.6); }
    .sb-mvp { font: 800 7.5px CyOrbitron, sans-serif; letter-spacing: .14em; color: #06101c; background: #ffd23d; padding: 2px 4px 1px; box-shadow: 0 0 8px #ffd23d; }
    .sb-sc { font: 800 13px CyOrbitron, sans-serif; color: #fff; }
    .sb-k { color: #e6feff; } .sb-d { color: rgba(216,251,255,.55); }
    .sb-kd { font: 700 11px CyOrbitron, sans-serif; color: var(--kdc); }
    .sb-fl { color: #ffd23d; }
    .sb-ping { display: flex; justify-content: flex-end; align-items: flex-end; gap: 2px; height: 14px; }
    .sb-ping i { width: 3px; background: rgba(255,255,255,.14); }
    .sb-ping i:nth-child(1) { height: 5px; } .sb-ping i:nth-child(2) { height: 9px; } .sb-ping i:nth-child(3) { height: 13px; }
    .sb-ping i.on { background: var(--pc); box-shadow: 0 0 5px var(--pc); }
    .sb-ping span { font: 600 10px CyRajdhani, sans-serif; color: rgba(216,251,255,.45); margin-right: 4px; align-self: center; }
    .sb-empty { padding: 18px; text-align: center; font: 700 9px CyOrbitron, sans-serif; letter-spacing: .3em; color: rgba(216,251,255,.25); }
    .sb-winner {
      text-align: center; padding: 10px 18px 8px;
      font: 900 18px/1.1 CyOrbitron, Orbitron, system-ui, sans-serif; letter-spacing: .24em; text-transform: uppercase;
      color: var(--wc, #ffd23d);
      text-shadow: 0 0 18px color-mix(in srgb, var(--wc, #ffd23d) 65%, transparent), 0 2px 6px rgba(0,0,0,.7);
      background: linear-gradient(90deg, transparent, color-mix(in srgb, var(--wc, #ffd23d) 16%, transparent) 50%, transparent);
      border-bottom: 1px solid color-mix(in srgb, var(--wc, #ffd23d) 35%, transparent);
    }
    .sb-skip {
      text-align: center; padding: 8px 14px 10px; border-top: 1px solid rgba(0,242,255,.12);
      font: 700 11px CyOrbitron, Orbitron, system-ui, sans-serif; letter-spacing: .16em;
      color: rgba(216,251,255,.72); cursor: pointer; user-select: none;
      background: rgba(0,242,255,.04); transition: color .15s, background .15s;
    }
    .sb-skip:hover { color: #00f2ff; background: rgba(0,242,255,.10); }

    html.n1-sb-hide-vanilla .n1-sb-vanilla-dialog,
    html.n1-sb-hide-vanilla .dialog:has(> .playersListContainer),
    html.n1-sb-hide-vanilla .playersListTeamWonTitle,
    html.n1-sb-hide-vanilla .playersListContainer,
    html.n1-sb-hide-vanilla .playersListTeam { display: none !important; visibility: hidden !important; opacity: 0 !important; pointer-events: none !important; }
    #no-enhanced-scoreboard.sb-touch { pointer-events: auto; }
    .sb-close-btn { position: absolute; top: 10px; right: 12px; width: 28px; height: 28px; border-radius: 6px; border: 1px solid rgba(0,242,255,.35); background: rgba(6,16,28,.85); color: #d8fbff; display: none; align-items: center; justify-content: center; cursor: pointer; padding: 0; }
    #no-enhanced-scoreboard.sb-touch .sb-close-btn { display: inline-flex; }
    @media (max-width: 760px) {
      .sb-wrap { width: 94%; max-height: 84vh; overflow-y: auto; }
      .sb-cols { grid-template-columns: 1fr; }
      .sb-col + .sb-col { border-left: none; border-top: 1px solid rgba(0,242,255,.12); }
    }
  `;
  const mountStyle = () => (document.head || document.documentElement).appendChild(style);
  if (document.head || document.documentElement) mountStyle(); else document.addEventListener('DOMContentLoaded', mountStyle, { once: true });

  function extractEngineData() {
    const mo = window.capturedMo || window.mo;
    const ag = mo?.gameManager?.activeGame;
    if (!ag || !ag.players) return null;

    if (window.AvatarHub && typeof window.AvatarHub.syncPlayers === 'function') {
      try { window.AvatarHub.syncPlayers(ag); } catch (e) {}
    }

    const myPlayer = ag.getMyPlayer ? ag.getMyPlayer() : null;
    const myPid = myPlayer ? myPlayer.playerId : null;

    const teams = { 1: { score: 0, players: [] }, 2: { score: 0, players: [] } };
    ag.players.forEach((p, pid) => {
        if (p.teamId !== 1 && p.teamId !== 2) return;

        const kills = p.kills || p.scoreKills || 0;
        const deaths = p.deaths || p.scoreDeaths || 0;
        const flags = p.flags || p.scoreFlags || 0;
        const score = p.score || p.scoreTotal || (kills * 100 + flags * 500);
        const kd = deaths === 0 ? kills.toFixed(1) : (kills / deaths).toFixed(2);

        const avatarUrl = window.AvatarHub ? window.AvatarHub.getUrl(pid) : "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=";

        teams[p.teamId].players.push({
            pid: pid,
            name: p.playerName || "Unknown",
            kills, deaths, flags, score, kd, avatarUrl,
            isMe: pid === myPid, dead: !!p.dead,
            ping: p.ping || '-'
        });
        teams[p.teamId].score += flags;
    });
    const sortFn = (a, b) => b.score - a.score || b.kills - a.kills;
    teams[1].players.sort(sortFn);
    teams[2].players.sort(sortFn);

    return teams;
  }

  const esc = (v) => String(v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const TEAMC = { 1: '#ff4d5e', 2: '#3cc4ff' };
  function pingBars(ping) {
    if (ping === '-' || ping == null) return '<span>-</span><i></i><i></i><i></i>';
    const n = ping < 80 ? 3 : ping < 160 ? 2 : 1, c = n === 3 ? '#4dff9a' : n === 2 ? '#ffd23d' : '#ff4d5e';
    return `<span>${ping}</span>` + [1, 2, 3].map((k) => `<i class="${k <= n ? 'on' : ''}" style="--pc:${c}"></i>`).join('');
  }
  function renderTableRows(players, showFlags, mvpPid) {
    if (!players || players.length === 0) return `<div class="sb-empty">NO PLAYERS</div>`;
    return players.map((p, i) => {
      const kd = +p.kd, kdc = kd >= 2 ? '#4dff9a' : kd >= 1 ? '#e6feff' : 'rgba(216,251,255,.5)';
      return `<div class="sb-row${p.isMe ? ' me' : ''}${p.dead ? ' dead' : ''}" data-pid="${p.pid}">
        <span class="sb-rank">${i + 1}</span>
        <span class="sb-who"><span class="sb-av sb-avatar" style="background-image:url('${p.avatarUrl}')"></span><span class="sb-nm">${esc(p.name)}</span>${p.pid === mvpPid ? '<span class="sb-mvp">MVP</span>' : ''}</span>
        <span class="sb-sc">${p.score}</span><span class="sb-k">${p.kills}</span><span class="sb-d">${p.deaths}</span>
        <span class="sb-kd" style="--kdc:${kdc}">${p.kd}</span>
        <span class="sb-fl">${showFlags ? p.flags : ''}</span>
        <span class="sb-ping">${pingBars(p.ping)}</span>
      </div>`;
    }).join('');
  }

  function renderScoreboard(endBannerText) {
    const mo = window.capturedMo || window.mo;
    const ag = mo?.gameManager?.activeGame;
    const isEndMode = !!endBannerText;
    if (ag && ag.gameEnded && !isEndMode) { if (overlayVisible) hideOverlay(); return; }
    const data = isEndMode ? (frozenEndData || (frozenEndData = extractEngineData())) : extractEngineData();
    if (!data) return false;
    if (!overlayEl) {
      overlayEl = document.createElement('div');
      overlayEl.id = 'no-enhanced-scoreboard';
      document.body.appendChild(overlayEl);
    }
    const ctf = ag && ag.activeGamemode === 1;
    const modeName = (document.querySelector('.active-gamemode-container span') || {}).textContent || (ctf ? 'Capture the Flag' : '');
    const sum = (t, k) => data[t].players.reduce((a, p) => a + (+p[k] || 0), 0);
    const tScore = (t) => ctf ? sum(t, 'flags') : sum(t, 'kills');
    let mvp = null; for (const t of [1, 2]) for (const p of data[t].players) if (p.score > 0 && (!mvp || p.score > mvp.score)) mvp = p;
    const col = (t, name) => `
      <div class="sb-col" style="--tc:${TEAMC[t]};${ctf ? '--fw:30px' : ''}">
        <div class="sb-head"><span>#</span><span>${name}</span><span>SCORE</span><span>K</span><span>D</span><span>K/D</span><span>${ctf ? 'FLG' : ''}</span><span>PING</span></div>
        ${renderTableRows(data[t].players, ctf, mvp && mvp.pid)}
      </div>`;
    let winBannerHtml = '';
    let skipFooterHtml = '';
    if (isEndMode) {
      const low = endBannerText.toLowerCase();
      const wc = low.includes('blue') ? TEAMC[2] : low.includes('red') ? TEAMC[1] : '#ffd23d';
      winBannerHtml = `<div class="sb-winner" style="--wc:${wc}">${esc(endBannerText)}</div>`;
      const skipTxt = ((ag?.playersListDialog?.skipText?.el?.textContent) || 'Press space to skip...').trim();
      skipFooterHtml = `<div class="sb-skip" id="sb-skip-btn">${esc(skipTxt)}</div>`;
    }
    const html = `
      <div class="sb-wrap" id="super-spectator-ui">
        <button class="sb-close-btn" id="sb-close-btn" aria-label="Close"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg></button>
        ${winBannerHtml}
        <div class="sb-top">
          <div class="sb-team" style="--tc:${TEAMC[2]}"><i></i><span>BLUE</span><small>${data[2].players.length} PLAYERS</small></div>
          <div class="sb-mid"><div class="sb-score" style="--l:${TEAMC[2]};--r:${TEAMC[1]}"><b>${tScore(2)}</b><em>:</em><u>${tScore(1)}</u></div>
            <div class="sb-mode">${esc(modeName.toUpperCase())} · ${ctf ? 'FLAGS' : 'KILLS'}</div></div>
          <div class="sb-team right" style="--tc:${TEAMC[1]}"><small>${data[1].players.length} PLAYERS</small><span>RED</span><i></i></div>
        </div>
        <div class="sb-cols">${col(2, 'BLUE')}${col(1, 'RED')}</div>
        ${skipFooterHtml}
      </div>`;
    // rebuild only when something changed: rebuilding every tick restarted the open animation (the board blinked)
    if (html !== lastHtml) {
      overlayEl.innerHTML = html;
      lastHtml = html;
      const closeBtn = overlayEl.querySelector('#sb-close-btn');
      if (closeBtn) closeBtn.onclick = (e) => { e.stopPropagation(); if (isEndMode) skipEndScoreboard(); else hideOverlay(); };
      const skipBtn = overlayEl.querySelector('#sb-skip-btn');
      if (skipBtn) skipBtn.onclick = (e) => { e.stopPropagation(); skipEndScoreboard(); };
    }
    return true;
  }
  let lastHtml = '', inTimer = 0, endOverlayActive = false, endDismissed = false, frozenEndData = null;

  function skipEndScoreboard() {
    endDismissed = true;
    const mo = window.capturedMo || window.mo;
    const ag = mo?.gameManager?.activeGame;
    try { ag?.playersListDialog?.skipText?.fireSkipAction?.(); } catch (e) {}
    hideOverlay();
  }

  function readWinnerBannerText(ag) {
    const el = ag?.playersListDialog?.teamWonTitle || document.querySelector('.playersListTeamWonTitle');
    const txt = el && (el.textContent || '').trim();
    if (txt) return txt;
    const data = frozenEndData || extractEngineData();
    if (!data) return 'MATCH ENDED';
    const ctf = ag && ag.activeGamemode === 1;
    const sum = (t, k) => data[t].players.reduce((a, p) => a + (+p[k] || 0), 0);
    const b = ctf ? sum(2, 'flags') : sum(2, 'kills');
    const r = ctf ? sum(1, 'flags') : sum(1, 'kills');
    if (b > r) return 'BLUE TEAM WON';
    if (r > b) return 'RED TEAM WON';
    return 'DRAW';
  }

  function showOverlay(fromTouch, endBannerText) {
    const ok = renderScoreboard(endBannerText);
    if (!ok) return false;
    endOverlayActive = !!endBannerText;
    if (overlayEl) {
      mobileOpened = !!fromTouch || endOverlayActive;
      overlayEl.classList.toggle('sb-touch', mobileOpened);
      overlayEl.onclick = mobileOpened ? (e) => { if (e.target === overlayEl) { if (endOverlayActive) skipEndScoreboard(); else hideOverlay(); } } : null;
      overlayEl.style.opacity = '1';
      overlayEl.classList.add('sb-in'); clearTimeout(inTimer); inTimer = setTimeout(() => overlayEl.classList.remove('sb-in'), 260);
      clearInterval(updateInterval);
      updateInterval = setInterval(() => renderScoreboard(endOverlayActive ? readWinnerBannerText((window.capturedMo || window.mo)?.gameManager?.activeGame) : ''), 250);
    }
    overlayVisible = true;
    const mo = window.capturedMo || window.mo;
    const ag = mo?.gameManager?.activeGame;
    if (!endOverlayActive && ag && ag.playersListDialog) ag.playersListDialog.visible = false;
    return true;
  }

  function hideOverlay() {
    if (overlayEl) {
      overlayEl.style.opacity = '0';
      overlayEl.classList.remove('sb-touch');
      clearInterval(updateInterval);
    }
    overlayVisible = false;
    mobileOpened = false;
    endOverlayActive = false;
  }

  // Sync with Narrow One's native mobile scoreboard button AND match-end results screen
  setInterval(() => {
    const mo = window.capturedMo || window.mo;
    const ag = mo?.gameManager?.activeGame;
    if (!ag) {
      document.documentElement.classList.remove('n1-sb-hide-vanilla');
      if (endOverlayActive) hideOverlay();
      endDismissed = false;
      frozenEndData = null;
      return;
    }

    if (ag.playersListDialog && ag.playersListDialog.el && !ag.playersListDialog.el.classList.contains('n1-sb-vanilla-dialog')) {
      ag.playersListDialog.el.classList.add('n1-sb-vanilla-dialog');
    }

    if (!ag.gameEnded) {
      // Active match: hide vanilla scoreboard dialog & intercept mobile scoreboard button
      document.documentElement.classList.add('n1-sb-hide-vanilla');
      endDismissed = false;
      frozenEndData = null;
      if (endOverlayActive) hideOverlay();
      if (ag.playersListDialog && ag.playersListDialog.visible) {
        ag.playersListDialog.visible = false;
        if (overlayVisible && mobileOpened) hideOverlay();
        else showOverlay(true);
      }
      return;
    }

    // Match ended: freeze player snapshot once so players who disconnect post-match keep their row & score.
    if (!frozenEndData) frozenEndData = extractEngineData();

    // Keep vanilla playersListDialog hidden the entire time so vanilla never flashes or stacks behind the Mod board.
    // While the game's match-end scoreboard is active (and coin/stats dialog is not), show Enhanced Scoreboard only.
    const wantsEndBoard = !!(ag.playersListDialog && ag.playersListDialog.visible && !ag.gameOverStatsDialog);
    if (wantsEndBoard && !endDismissed) {
      const banner = readWinnerBannerText(ag);
      if (!endOverlayActive) {
        const shown = showOverlay(true, banner);
        document.documentElement.classList.toggle('n1-sb-hide-vanilla', !!shown);
      } else {
        document.documentElement.classList.add('n1-sb-hide-vanilla');
        renderScoreboard(banner);
      }
    } else {
      document.documentElement.classList.add('n1-sb-hide-vanilla');
      if (endOverlayActive) hideOverlay();
    }
  }, 60);

  let initInterval = setInterval(() => {
      const mo = window.capturedMo || window.mo;
      if (mo && mo.gameManager && mo.gameManager.activeGame) {
          clearInterval(initInterval);

          window.addEventListener('keydown', (e) => {
            if (document.activeElement?.tagName === 'INPUT' || document.activeElement?.tagName === 'TEXTAREA') return;

            const ag = (window.capturedMo || window.mo)?.gameManager?.activeGame;
            if (ag && ag.gameEnded) return;

            if (e.key === CFG.toggleKey) {
              e.preventDefault(); e.stopImmediatePropagation(); e.stopPropagation();
              if (CFG.holdToShow) { if (!overlayVisible) showOverlay(); }
              else { overlayVisible ? hideOverlay() : showOverlay(); }
            }
          }, true);

          window.addEventListener('keyup', (e) => {
            if (document.activeElement?.tagName === 'INPUT' || document.activeElement?.tagName === 'TEXTAREA') return;

            const ag = (window.capturedMo || window.mo)?.gameManager?.activeGame;
            if (ag && ag.gameEnded) return;

            if (e.key === CFG.toggleKey) {
              e.preventDefault(); e.stopImmediatePropagation(); e.stopPropagation();
              if (CFG.holdToShow) hideOverlay();
            }
          }, true);
      }
  }, 500);

})();

/* === N1_SUMI_UI_THEME_v1 === */
(function(){
  try {
    var FONT_ID = 'n1-rawbrush-font-css';
    var STYLE_ID = 'n1-sumi-theme-scoreboard';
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
        st.textContent = `#no-enhanced-scoreboard, #super-spectator-ui {
  background: rgba(14, 16, 21, 0.92) !important;
  color: #f4f2ec !important;
  border: 2px solid #c8a449 !important;
  border-radius: 2px !important;
  backdrop-filter: none !important;
  -webkit-backdrop-filter: none !important;
  box-shadow: inset 0 0 0 1px rgba(244, 226, 166, 0.22), 0 0 0 2px #08090c, 0 16px 42px rgba(0, 0, 0, 0.76) !important;
}
#no-enhanced-scoreboard h1, #no-enhanced-scoreboard h2, #no-enhanced-scoreboard h3, #no-enhanced-scoreboard .title, #no-enhanced-scoreboard .hdr, #super-spectator-ui h1, #super-spectator-ui h2, #super-spectator-ui h3, #super-spectator-ui .title, #super-spectator-ui .hdr {
  font-family: 'N1RawBrush', system-ui, sans-serif !important;
  letter-spacing: 0.05em !important;
  color: #ffffff !important;
  text-shadow: 1px 1px 0 #08090c !important;
}
#no-enhanced-scoreboard button, #super-spectator-ui button {
  border-radius: 2px !important;
  border: 1px solid rgba(255, 255, 255, 0.26) !important;
  background: rgba(24, 27, 34, 0.92) !important;
  color: #f4f2ec !important;
  font-family: 'N1RawBrush', system-ui, sans-serif !important;
  letter-spacing: 0.04em !important;
  box-shadow: inset 0 0 0 1px rgba(0, 0, 0, 0.55) !important;
  transition: border-color .12s ease, background .12s ease, color .12s ease !important;
}
#no-enhanced-scoreboard button:hover, #super-spectator-ui button:hover {
  border-color: #f4e2a6 !important;
  background: rgba(200, 164, 73, 0.28) !important;
  color: #ffe370 !important;
}
#no-enhanced-scoreboard input[type='text'], #no-enhanced-scoreboard input[type='number'], #no-enhanced-scoreboard select, #super-spectator-ui input[type='text'], #super-spectator-ui input[type='number'], #super-spectator-ui select {
  background: rgba(10, 12, 16, 0.94) !important;
  color: #52f0f0 !important;
  border: 1px solid rgba(200, 164, 73, 0.5) !important;
  border-radius: 2px !important;
}
#no-enhanced-scoreboard input[type='range'], #no-enhanced-scoreboard input[type='checkbox'], #super-spectator-ui input[type='range'], #super-spectator-ui input[type='checkbox'] {
  accent-color: #c8a449 !important;
}
#no-enhanced-scoreboard th, #no-enhanced-scoreboard h2, #super-spectator-ui { font-family: 'N1RawBrush', system-ui, sans-serif !important; letter-spacing: .04em !important; } #sb-close-btn, #sb-skip-btn { border-radius: 2px !important; border: 1px solid #c8a449 !important; background: rgba(18,20,26,.92) !important; color: #ffe370 !important; font-family: 'N1RawBrush', sans-serif !important; }`;
        head.appendChild(st);
      }
    };
    inject();
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', inject, { once: true });
  } catch (e) {}
})();
/* === /N1_SUMI_UI_THEME_v1 === */
