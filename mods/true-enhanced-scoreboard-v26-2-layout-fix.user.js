// ==UserScript==
// @name         Narrow One - True Enhanced Scoreboard (v26.2 Layout Fix)
// @version      27.0.1
// @description  Hold Tab for a cyber scoreboard: team score, both teams side by side, score, K/D, flags, ping bars and MVP.
// @author       shellne
// @match        *://narrow.one/*
// @grant        none
// @run-at       document-idle
// @downloadURL  https://raw.githubusercontent.com/4wmb9h9g77-jpg/narrow-one-mods/main/mods/true-enhanced-scoreboard-v26-2-layout-fix.user.js
// @updateURL    https://raw.githubusercontent.com/4wmb9h9g77-jpg/narrow-one-mods/main/mods/true-enhanced-scoreboard-v26-2-layout-fix.user.js
// ==/UserScript==

(function () {
  'use strict';

  const CFG = { toggleKey: 'Tab', holdToShow: true };
  let overlayVisible = false;
  let overlayEl = null;
  let updateInterval = null;

  // Avatar updates from AvatarHub
  window.addEventListener('AvatarHub:Update', (e) => {
      const { pid, url } = e.detail;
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

    .playersListContainer, .playersListTeam { display: none !important; visibility: hidden !important; opacity: 0 !important; pointer-events: none !important; }
  `;
  document.head.appendChild(style);

  function extractEngineData() {
    const mo = window.capturedMo || window.mo;
    const ag = mo?.gameManager?.activeGame;
    if (!ag || !ag.players) return null;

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

  function renderScoreboard() {
    const mo = window.capturedMo || window.mo;
    const ag = mo?.gameManager?.activeGame;
    if (ag && ag.gameEnded) { if (overlayVisible) hideOverlay(); return; }
    const data = extractEngineData();
    if (!data) return;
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
    const html = `
      <div class="sb-wrap" id="super-spectator-ui">
        <div class="sb-top">
          <div class="sb-team" style="--tc:${TEAMC[2]}"><i></i><span>BLUE</span><small>${data[2].players.length} PLAYERS</small></div>
          <div class="sb-mid"><div class="sb-score" style="--l:${TEAMC[2]};--r:${TEAMC[1]}"><b>${tScore(2)}</b><em>:</em><u>${tScore(1)}</u></div>
            <div class="sb-mode">${esc(modeName.toUpperCase())} · ${ctf ? 'FLAGS' : 'KILLS'}</div></div>
          <div class="sb-team right" style="--tc:${TEAMC[1]}"><small>${data[1].players.length} PLAYERS</small><span>RED</span><i></i></div>
        </div>
        <div class="sb-cols">${col(2, 'BLUE')}${col(1, 'RED')}</div>
      </div>`;
    // rebuild only when something changed: rebuilding every tick restarted the open animation (the board blinked)
    if (html !== lastHtml) { overlayEl.innerHTML = html; lastHtml = html; }
  }
  let lastHtml = '', inTimer = 0;

  function showOverlay() {
    renderScoreboard();
    if (overlayEl) {
      overlayEl.style.opacity = '1';
      overlayEl.classList.add('sb-in'); clearTimeout(inTimer); inTimer = setTimeout(() => overlayEl.classList.remove('sb-in'), 260);
      clearInterval(updateInterval);
      updateInterval = setInterval(renderScoreboard, 500);
    }
    overlayVisible = true;
    const mo = window.capturedMo || window.mo;
    const ag = mo?.gameManager?.activeGame;
    if (ag && ag.playersListDialog) ag.playersListDialog.visible = false;
  }

  function hideOverlay() {
    if (overlayEl) {
      overlayEl.style.opacity = '0';
      clearInterval(updateInterval);
    }
    overlayVisible = false;
  }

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