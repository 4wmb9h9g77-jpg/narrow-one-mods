// ==UserScript==
// @name         Narrow One - Always Third Person
// @namespace    n1.tpv
// @version      1.0.3
// @description  Keeps the camera in third person (behind you). Re-applies it when the game switches back to first person on respawn or round start. Shift+V cycles back / front / first person; on/off in the panel.
// @author       shellne
// @match        *://narrow.one/*
// @grant        none
// @run-at       document-start
// @inject-into  page
// @downloadURL  https://raw.githubusercontent.com/4wmb9h9g77-jpg/narrow-one-mods/main/mods/always-third-person.user.js
// @updateURL    https://raw.githubusercontent.com/4wmb9h9g77-jpg/narrow-one-mods/main/mods/always-third-person.user.js
// ==/UserScript==

(function __n1BootTpv() {
  'use strict';
  if (window.top !== window) return;
  if (!window.__N1_TPV_IN_PAGE__) {
    const injectPage = () => {
      const parent = document.head || document.documentElement;
      if (!parent) { document.addEventListener('DOMContentLoaded', injectPage, { once: true }); return; }
      const s = document.createElement('script');
      s.textContent = 'window.__N1_TPV_IN_PAGE__=1;(' + __n1BootTpv.toString() + ')();';
      parent.appendChild(s);
      s.remove();
    };
    let inPage = false;
    try {
      const parent = document.head || document.documentElement;
      if (parent) {
        const probe = document.createElement('script');
        probe.textContent = 'window.__N1_TPV_PROBE__=1;';
        parent.appendChild(probe);
        probe.remove();
        inPage = !!window.__N1_TPV_PROBE__;
        try { delete window.__N1_TPV_PROBE__; } catch (e) {}
      }
    } catch (e) {}
    if (!inPage) { injectPage(); return; }
    window.__N1_TPV_IN_PAGE__ = 1;
  }

  const CFG_KEY = 'N1_TPV_v1';
  const DEFAULTS = {
    enabled: true,     // keep third person on
    mode: 'back',      // 'back' (behind) | 'front' (facing you)
  };
  function loadCfg() {
    try { return Object.assign({}, DEFAULTS, JSON.parse(localStorage.getItem(CFG_KEY) || '{}')); }
    catch (e) { return { ...DEFAULTS }; }
  }
  function saveCfg() { try { localStorage.setItem(CFG_KEY, JSON.stringify(cfg)); } catch (e) {} }
  let cfg = loadCfg();

  function getEngine() { return window.capturedMo || window.mo || null; }
  function getGame(eng) {
    const gm = eng && eng.gameManager; if (!gm) return null;
    return gm.activeGame || (typeof gm.getOnlineGame === 'function' ? gm.getOnlineGame() : null);
  }
  function getMyPlayer(g) {
    if (!g) return null;
    return (typeof g.getMyPlayer === 'function' ? g.getMyPlayer() : null) || g.localPlayer || null;
  }

  // Keep third person: call setThirdPersonMode only while alive and only when the mode differs.
  //   The game sets 'dead' on death and 'none' on respawn, so we only step in while alive.
  //   setThirdPersonMode only acts when the mode changes, so calling it every tick is safe.
  function maintain() {
    if (!cfg.enabled) return;
    const eng = getEngine(); if (!eng || !eng.cam || typeof eng.cam.setThirdPersonMode !== 'function') return;
    const g = getGame(eng); const me = getMyPlayer(g);
    if (!me) return;
    // while dead, leave the game's 'dead' camera alone
    if (me.dead) return;
    // don't touch anything before the game starts or while spectating
    if (g && g.gameStarted === false) return;
    const want = cfg.mode === 'front' ? 'front' : 'back';
    try {
      if (eng.cam.thirdPersonMode !== want && eng.cam.thirdPersonMode !== 'dead') {
        eng.cam.setThirdPersonMode(want);
      }
    } catch (e) {}
  }

  // Manual cycle: back -> front -> first person (none).
  // Choosing first person turns the lock off so it doesn't snap back.
  function cycleMode() {
    const eng = getEngine(); if (!eng || !eng.cam || typeof eng.cam.setThirdPersonMode !== 'function') return;
    const cur = eng.cam.thirdPersonMode;
    let next;
    if (cur === 'back') next = 'front';
    else if (cur === 'front') next = 'none';
    else next = 'back';
    try { eng.cam.setThirdPersonMode(next); } catch (e) {}
    if (next === 'none') { cfg.enabled = false; }         // first person chosen: lock off
    else { cfg.enabled = true; cfg.mode = next; }
    saveCfg(); syncPanel();
  }

  // ---- small settings panel ----
  let panel = null, fab = null;
  function build() {
    if (panel) return;
    const style = document.createElement('style');
    style.textContent = `
      #n1tpv-panel{position:fixed;top:50%;left:50%;transform:translate(-50%,-50%);z-index:99999;width:240px;
        background:#20232a;color:#e8ecf1;border:1px solid #39404a;border-radius:10px;display:none;
        font-family:system-ui,-apple-system,'Segoe UI',sans-serif;box-shadow:0 12px 40px rgba(0,0,0,.6);}
      #n1tpv-panel h3{margin:0;padding:11px 14px;font-size:14px;background:#1a1d23;border-radius:10px 10px 0 0;}
      #n1tpv-panel .body{padding:8px 14px 12px;}
      #n1tpv-panel .row{display:flex;align-items:center;justify-content:space-between;gap:10px;margin:9px 0;font-size:13px;}
      #n1tpv-panel select{background:#171a1f;color:#e8ecf1;border:1px solid #39404a;border-radius:5px;padding:3px 6px;font-size:13px;}
      #n1tpv-panel .sw{position:relative;width:40px;height:20px;}
      #n1tpv-panel .sw input{display:none;}
      #n1tpv-panel .sw span{position:absolute;inset:0;background:#555;border-radius:10px;cursor:pointer;transition:.15s;}
      #n1tpv-panel .sw span:after{content:'';position:absolute;width:16px;height:16px;left:2px;top:2px;border-radius:50%;background:#ccc;transition:.15s;}
      #n1tpv-panel .sw input:checked+span{background:#2f8f5b;}
      #n1tpv-panel .sw input:checked+span:after{transform:translateX(20px);background:#fff;}
      #n1tpv-panel .note{font-size:11px;color:#8a929c;margin-top:6px;line-height:1.5;}
      #n1tpv-fab{position:fixed;right:12px;bottom:108px;z-index:99997;width:38px;height:38px;border-radius:50%;
        background:#20232a;border:1px solid #39404a;color:#8effc1;display:inline-flex;align-items:center;justify-content:center;padding:0;cursor:pointer;box-shadow:0 4px 14px rgba(0,0,0,.5);}
    `;
    document.head.appendChild(style);
    const CAM_SVG = '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M23 7l-7 5 7 5V7z"/><rect x="1" y="5" width="15" height="14" rx="2"/></svg>';
    panel = document.createElement('div');
    panel.id = 'n1tpv-panel';
    panel.innerHTML = `
      <h3 style="display:flex;align-items:center;gap:7px;">${CAM_SVG}<span>Third person</span></h3>
      <div class="body">
        <div class="row"><span>Always third person</span>
          <label class="sw"><input id="tpv-on" type="checkbox"><span></span></label></div>
        <div class="row"><span>Camera</span>
          <select id="tpv-mode"><option value="back">Behind (back)</option><option value="front">Facing you (front)</option></select></div>
        <div class="note">Shift+V: back → front → first person.<br>First person turns the lock off.</div>
      </div>`;
    document.body.appendChild(panel);
    fab = document.createElement('button');
    fab.id = 'n1tpv-fab'; fab.title = 'Third person (Shift+V)'; fab.innerHTML = CAM_SVG;
    fab.onclick = () => toggle();
    document.body.appendChild(fab);
    panel.querySelector('#tpv-on').onchange = (e) => { cfg.enabled = e.target.checked; saveCfg(); maintain(); };
    panel.querySelector('#tpv-mode').onchange = (e) => { cfg.mode = e.target.value; saveCfg(); maintain(); };
    syncPanel();
  }
  function syncPanel() {
    if (!panel) return;
    panel.querySelector('#tpv-on').checked = !!cfg.enabled;
    panel.querySelector('#tpv-mode').value = cfg.mode === 'front' ? 'front' : 'back';
  }
  function toggle() { build(); panel.style.display = panel.style.display === 'block' ? 'none' : 'block'; syncPanel(); }

  function boot() {
    build();
    setInterval(maintain, 250);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();

  // Shift+V so it doesn't clash with the game's own camera key
  window.addEventListener('keydown', (e) => {
    if (/^(INPUT|TEXTAREA)$/.test((document.activeElement || {}).tagName)) return;
    if ((e.key === 'v' || e.key === 'V') && e.shiftKey) { e.preventDefault(); cycleMode(); }
  }, true);

  console.log('%c[TPV] Always Third Person ready', 'color:#8effc1;font-weight:bold');
})();