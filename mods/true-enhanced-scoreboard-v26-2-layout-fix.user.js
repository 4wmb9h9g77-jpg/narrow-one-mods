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