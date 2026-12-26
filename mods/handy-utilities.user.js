// ==UserScript==
// @name         Narrow One - Handy Utilities
// @namespace    n1.handy
// @version      1.4.2
// @description  Handy pack: 1. info panel (position, facing, FPS, ping, HP, session K/D; shown while Tab is held) 2. hit marker and sounds (separate effects for headshots and kills). Every feature can be toggled. Works on its own.
// @author       shellne
// @match        *://narrow.one/*
// @grant        none
// @run-at       document-start
// @inject-into  page
// @noframes
// @downloadURL  https://raw.githubusercontent.com/4wmb9h9g77-jpg/narrow-one-mods/main/mods/handy-utilities.user.js
// @updateURL    https://raw.githubusercontent.com/4wmb9h9g77-jpg/narrow-one-mods/main/mods/handy-utilities.user.js
// ==/UserScript==

(function __n1BootHandy() {
  'use strict';
  if (window.top !== window) return;
  if (!window.__N1_HANDY_IN_PAGE__) {
    const injectPage = () => {
      const parent = document.head || document.documentElement;
      if (!parent) { document.addEventListener('DOMContentLoaded', injectPage, { once: true }); return; }
      const s = document.createElement('script');
      s.textContent = 'window.__N1_HANDY_IN_PAGE__=1;(' + __n1BootHandy.toString() + ')();';
      parent.appendChild(s);
      s.remove();
    };
    let inPage = false;
    try {
      const parent = document.head || document.documentElement;
      if (parent) {
        const probe = document.createElement('script');
        probe.textContent = 'window.__N1_HANDY_PROBE__=1;';
        parent.appendChild(probe);
        probe.remove();
        inPage = !!window.__N1_HANDY_PROBE__;
        try { delete window.__N1_HANDY_PROBE__; } catch (e) {}
      }
    } catch (e) {}
    if (!inPage) { injectPage(); return; }
    window.__N1_HANDY_IN_PAGE__ = 1;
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


  // =====================================================================
  // settings
  // =====================================================================
  const CFG_KEY = 'N1_Handy_v1';
  const DEFAULTS = {
    info: true,            // info panel
    infoPos: 'right',      // 'right' | 'left'
    hitmarker: true,       // hit marker
    hitsound: true,        // hit sound
    volume: 0.5,           // sound volume 0-1
  };
  function loadCfg() {
    try { return Object.assign({}, DEFAULTS, JSON.parse(localStorage.getItem(CFG_KEY) || '{}')); }
    catch (e) { return { ...DEFAULTS }; }
  }
  function saveCfg() { try { localStorage.setItem(CFG_KEY, JSON.stringify(cfg)); } catch (e) {} }
  let cfg = loadCfg();
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

  // =====================================================================
  // engine (window.capturedMo, set by the shared base above)
  // =====================================================================
  function getEngine() { return window.capturedMo || window.mo || null; }
  function getGame(eng) {
    const gm = eng && eng.gameManager; if (!gm) return null;
    return gm.activeGame || (typeof gm.getOnlineGame === 'function' ? gm.getOnlineGame() : null);
  }
  function getMyPlayer(g) {
    if (!g) return null;
    return (typeof g.getMyPlayer === 'function' ? g.getMyPlayer() : null) || g.localPlayer || null;
  }
  function getCamera(eng, g) {
    return (eng && eng.cam && eng.cam.cam) || (g && g.cam && g.cam.cam) || (eng && eng.camera) || (g && g.camera) || null;
  }

  // =====================================================================
  // sounds (synthesised with WebAudio, no game assets)
  // =====================================================================
  let actx = null;
  function audio() {
    if (actx) return actx;
    try { actx = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { actx = null; }
    return actx;
  }
  function beep(freq, dur, when, type, gainMul) {
    const ac = audio(); if (!ac) return;
    const t0 = ac.currentTime + (when || 0);
    const osc = ac.createOscillator(), gain = ac.createGain();
    osc.type = type || 'square';
    osc.frequency.setValueAtTime(freq, t0);
    const vol = clamp(cfg.volume, 0, 1) * (gainMul == null ? 1 : gainMul) * 0.35;
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.exponentialRampToValueAtTime(Math.max(0.0002, vol), t0 + 0.005);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(gain); gain.connect(ac.destination);
    osc.start(t0); osc.stop(t0 + dur + 0.02);
  }
  function playHit(kind) {
    if (!cfg.hitsound) return;
    try { if (audio() && actx.state === 'suspended') actx.resume(); } catch (e) {}
    if (kind === 'kill') { beep(880, 0.08, 0, 'square', 1); beep(1320, 0.10, 0.07, 'square', 1); beep(1760, 0.12, 0.15, 'square', 0.9); }
    else if (kind === 'head') { beep(1400, 0.06, 0, 'square', 1); beep(1000, 0.09, 0.05, 'square', 0.9); }
    else { beep(1050, 0.06, 0, 'square', 0.9); }
  }

  // =====================================================================
  // 1. info panel
  // =====================================================================
  let infoEl = null;
  function ensureInfoEl() {
    if (infoEl) return;
    infoEl = document.createElement('div');
    infoEl.id = 'n1h-info';
    infoEl.style.cssText =
      'position:fixed;top:96px;z-index:99990;min-width:150px;padding:7px 9px;border-radius:6px;' +
      'background:rgba(10,12,15,.62);color:#e6ffe6;font:600 12px/1.5 ui-monospace,Menlo,Consolas,monospace;' +
      'pointer-events:none;text-shadow:0 1px 2px #000;white-space:pre;letter-spacing:.3px;';
    (document.body || document.documentElement).appendChild(infoEl);
  }
  function positionInfo() {
    if (!infoEl) return;
    infoEl.style.left = cfg.infoPos === 'left' ? '8px' : '';
    infoEl.style.right = cfg.infoPos === 'left' ? '' : '8px';
    infoEl.style.textAlign = cfg.infoPos === 'left' ? 'left' : 'right';
  }
  const COMPASS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
  // FPS counter
  let fps = 0, _frames = 0, _last = performance.now(), fpsRAF = 0;
  function fpsLoop() {
    fpsRAF = requestAnimationFrame(fpsLoop);
    _frames++;
    const now = performance.now(), dt = now - _last;
    if (dt >= 500) { fps = Math.round(_frames / dt * 1000); _frames = 0; _last = now; }
  }
  // session stats (counted by this mod)
  const stats = { kills: 0, heads: 0, deaths: 0, hits: 0, start: Date.now() };
  let _wasDead = false;

  function fmt(n, d) { return (typeof n === 'number' && isFinite(n)) ? n.toFixed(d == null ? 0 : d) : '-'; }
  function updateInfo() {
    if (!cfg.info) { if (infoEl) infoEl.style.display = 'none'; return; }
    const eng = getEngine(); const g = getGame(eng); const me = getMyPlayer(g);
    if (!me || !me.pos) { if (infoEl) infoEl.style.display = 'none'; return; }
    ensureInfoEl(); positionInfo(); infoEl.style.display = '';

    // count a death on the alive -> dead transition
    const dead = !!me.dead;
    if (dead && !_wasDead) stats.deaths++;
    _wasDead = dead;

    // facing
    let yaw = 0, pitch = 0;
    try { const d = me.getLookDirection(); if (d) { yaw = Math.atan2(d.x, d.z); pitch = Math.asin(clamp(d.y, -1, 1)); } } catch (e) {}
    let deg = yaw * 180 / Math.PI; if (deg < 0) deg += 360;
    const comp = COMPASS[Math.round(deg / 45) % 8];

    // HP (0-1 for your own player, otherwise / maxHealth)
    const maxHp = me.maxHealth || 100;
    let hpPct = (me.health <= 1 && me.health >= 0 && maxHp === 100) ? me.health * 100 : (me.health / maxHp * 100);
    hpPct = clamp(Math.round(hpPct), 0, 100);

    // players alive
    let allies = 0, enemies = 0;
    const myTeam = typeof g.getMyTeamId === 'function' ? g.getMyTeamId() : me.teamId;
    if (g.players && typeof g.players.forEach === 'function') {
      g.players.forEach((p) => {
        if (!p || p.hasOwnership || p.teamId === 4 || p.dead) return;
        if (p.teamId === myTeam) allies++; else enemies++;
      });
    }

    const secs = Math.floor((Date.now() - stats.start) / 1000);
    const mmss = `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}`;
    const kd = stats.deaths ? (stats.kills / stats.deaths).toFixed(2) : stats.kills.toFixed(2);
    const ping = (typeof me.ping === 'number' && me.ping > 0) ? `${Math.round(me.ping)}ms` : '-';

    const rows = [
      `N1 Handy`,
      `FPS ${fps}   Ping ${ping}`,
      `XYZ ${fmt(me.pos.x, 1)} / ${fmt(me.pos.y, 1)} / ${fmt(me.pos.z, 1)}`,
      `Facing ${comp} ${fmt(deg)}°  Pitch ${fmt(pitch * 180 / Math.PI)}°`,
      `HP ${hpPct}%`,
      `Alive: team ${allies}  enemy ${enemies}`,
      `Kills ${stats.kills} (HS ${stats.heads})  Deaths ${stats.deaths}`,
      `K/D ${kd}   Hits ${stats.hits}`,
      `Time ${mmss}`,
    ];
    infoEl.textContent = rows.join('\n');
  }

  // =====================================================================
  // 2. hit marker + sound (prototype hook)
  // =====================================================================
  let hookDone = false;
  const hitMarks = []; // {t, kind}
  function tryHookHit() {
    if (hookDone) return;
    const eng = getEngine(); const g = getGame(eng); const me = getMyPlayer(g);
    if (!me) return;
    const proto = Object.getPrototypeOf(me);
    if (!proto || typeof proto.markValidArrowHit !== 'function') return;
    const orig = proto.markValidArrowHit;
    proto.markValidArrowHit = function (shooter, arrow, hit) {
      let ret;
      try { ret = orig.apply(this, arguments); }
      finally {
        try {
          // only when the shooter is you (this = the player who was hit)
          if (shooter && shooter.hasOwnership) {
            const head = !!(hit && hit.bodyPart === 'head');
            onMyHit(this, head);
          }
        } catch (e) {}
      }
      return ret;
    };
    hookDone = true;
    console.log('%c[Handy] hit hook ready', 'color:#8effc1');
  }
  function onMyHit(target, head) {
    stats.hits++;
    if (head) stats.heads++;
    // kill: if the target dies right after the hit, upgrade to the kill effect
    let kind = head ? 'head' : 'hit';
    hitMarks.push({ t: performance.now(), kind });
    if (hitMarks.length > 8) hitMarks.shift();
    playHit(kind);
    const targetRef = target;
    setTimeout(() => {
      try {
        if (targetRef && (targetRef.dead || targetRef.health <= 0.001)) {
          stats.kills++;
          hitMarks.push({ t: performance.now(), kind: 'kill' });
          if (hitMarks.length > 8) hitMarks.shift();
          playHit('kill');
        }
      } catch (e) {}
    }, 90);
  }

  // draw the hit marker at the crosshair (screen centre)
  let hmCanvas = null, hmCtx = null;
  function ensureHmCanvas() {
    if (hmCanvas) return;
    hmCanvas = document.createElement('canvas');
    hmCanvas.id = 'n1h-hit';
    hmCanvas.style.cssText = 'position:fixed;top:0;left:0;width:100%;height:100%;pointer-events:none;z-index:99991;';
    (document.body || document.documentElement).appendChild(hmCanvas);
    hmCtx = hmCanvas.getContext('2d');
    const rz = () => { hmCanvas.width = window.innerWidth; hmCanvas.height = window.innerHeight; };
    window.addEventListener('resize', rz); rz();
  }
  function drawHitmarkers() {
    if (!cfg.hitmarker) { if (hmCtx) hmCtx.clearRect(0, 0, hmCanvas.width, hmCanvas.height); return; }
    ensureHmCanvas();
    const ctx = hmCtx, W = hmCanvas.width, H = hmCanvas.height;
    ctx.clearRect(0, 0, W, H);
    if (!hitMarks.length) return;
    const cx = W / 2, cy = H / 2, now = performance.now();
    for (let i = hitMarks.length - 1; i >= 0; i--) {
      const m = hitMarks[i];
      const age = now - m.t, life = m.kind === 'kill' ? 650 : 420;
      if (age > life) { hitMarks.splice(i, 1); continue; }
      const k = 1 - age / life;
      const col = m.kind === 'kill' ? '#ff5252' : m.kind === 'head' ? '#ffd54a' : '#ffffff';
      const spread = (m.kind === 'kill' ? 16 : 10) + (1 - k) * 6;
      const len = m.kind === 'kill' ? 12 : 8;
      ctx.save();
      ctx.globalAlpha = clamp(k + 0.1, 0, 1);
      ctx.strokeStyle = col; ctx.lineWidth = m.kind === 'kill' ? 3.5 : 2.5; ctx.lineCap = 'round';
      for (const a of [45, 135, 225, 315]) {
        const rad = a * Math.PI / 180, dx = Math.cos(rad), dy = Math.sin(rad);
        ctx.beginPath();
        ctx.moveTo(cx + dx * spread, cy + dy * spread);
        ctx.lineTo(cx + dx * (spread + len), cy + dy * (spread + len));
        ctx.stroke();
      }
      if (m.kind === 'kill') {
        ctx.globalAlpha = clamp(k, 0, 1);
        ctx.beginPath(); ctx.arc(cx, cy, spread + len + 4, 0, Math.PI * 2);
        ctx.lineWidth = 2; ctx.strokeStyle = 'rgba(255,82,82,.6)'; ctx.stroke();
      }
      ctx.restore();
    }
  }

  // =====================================================================
  // main loop and timers
  // =====================================================================
  function raf() {
    requestAnimationFrame(raf);
    try { drawHitmarkers(); } catch (e) {}
  }

  // =====================================================================
  // settings panel (\ key or the 🛠 button)
  // =====================================================================
  let panel = null, fab = null;
  function buildPanel() {
    if (panel) return;
    const style = document.createElement('style');
    style.textContent = `
      #n1h-panel{position:fixed;top:50%;left:50%;transform:translate(-50%,-50%);z-index:99999;width:290px;
        background:#20232a;color:#e8ecf1;border:1px solid #39404a;border-radius:10px;display:none;
        font-family:system-ui,-apple-system,'Segoe UI',sans-serif;box-shadow:0 12px 40px rgba(0,0,0,.6);}
      #n1h-panel h3{margin:0;padding:11px 15px;font-size:14px;letter-spacing:1px;background:#1a1d23;border-radius:10px 10px 0 0;}
      #n1h-panel .body{padding:6px 15px 12px;}
      #n1h-panel .row{display:flex;align-items:center;justify-content:space-between;gap:10px;margin:9px 0;font-size:13px;}
      #n1h-panel .lbl{flex:1;} #n1h-panel .note{font-size:11px;color:#8a929c;margin-top:2px;}
      #n1h-panel input[type=range]{width:110px;}
      #n1h-panel .val{width:40px;text-align:right;color:#8effc1;font:600 12px ui-monospace,monospace;}
      #n1h-panel select{background:#171a1f;color:#e8ecf1;border:1px solid #39404a;border-radius:5px;padding:3px 6px;font-size:13px;}
      #n1h-panel .sw{position:relative;width:40px;height:20px;flex:0 0 auto;}
      #n1h-panel .sw input{display:none;}
      #n1h-panel .sw span{position:absolute;inset:0;background:#555;border-radius:10px;transition:.15s;cursor:pointer;}
      #n1h-panel .sw span:after{content:'';position:absolute;width:16px;height:16px;left:2px;top:2px;border-radius:50%;background:#ccc;transition:.15s;}
      #n1h-panel .sw input:checked+span{background:#2f8f5b;}
      #n1h-panel .sw input:checked+span:after{transform:translateX(20px);background:#fff;}
      #n1h-panel .foot{padding:0 15px 13px;} #n1h-panel .foot button{width:100%;padding:8px;border:none;border-radius:6px;background:#3a6df0;color:#fff;font-weight:600;cursor:pointer;}
      #n1h-fab{position:fixed;right:12px;bottom:60px;z-index:99997;width:38px;height:38px;border-radius:50%;
        background:#20232a;border:1px solid #39404a;color:#8effc1;display:inline-flex;align-items:center;justify-content:center;padding:0;cursor:pointer;box-shadow:0 4px 14px rgba(0,0,0,.5);}
    `;
    document.head.appendChild(style);
    const TOOL_SVG = '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z"/></svg>';
    panel = document.createElement('div');
    panel.id = 'n1h-panel';
    panel.innerHTML = `
      <h3 style="display:flex;align-items:center;gap:7px;">${TOOL_SVG}<span>HANDY UTILITIES</span></h3>
      <div class="body">
        <div class="row"><span class="lbl">Info panel (Tab)<div class="note">Position / facing / FPS / ping / K-D</div></span>
          <label class="sw"><input id="h-info" type="checkbox"><span></span></label></div>
        <div class="row"><span class="lbl">Panel side</span>
          <select id="h-infopos"><option value="right">Right</option><option value="left">Left</option></select></div>
        <div class="row"><span class="lbl">Hit marker</span>
          <label class="sw"><input id="h-hm" type="checkbox"><span></span></label></div>
        <div class="row"><span class="lbl">Hit sound</span>
          <label class="sw"><input id="h-hs" type="checkbox"><span></span></label></div>
        <div class="row"><span class="lbl">Volume</span>
          <input id="h-vol" type="range" min="0" max="100" step="5"><span class="val" id="h-vol-v"></span></div>
      </div>
      <div class="foot"><button id="h-reset">Reset session stats</button></div>`;
    document.body.appendChild(panel);
    fab = document.createElement('button');
    fab.id = 'n1h-fab'; fab.title = 'Handy (Shift+H)'; fab.innerHTML = TOOL_SVG;
    fab.onclick = () => togglePanel();
    document.body.appendChild(fab);

    const $ = (s) => panel.querySelector(s);
    const info = $('#h-info'), infopos = $('#h-infopos'), hm = $('#h-hm'), hs = $('#h-hs');
    const vol = $('#h-vol'), volV = $('#h-vol-v');
    function sync() {
      info.checked = cfg.info; infopos.value = cfg.infoPos; hm.checked = cfg.hitmarker; hs.checked = cfg.hitsound;
      vol.value = Math.round(cfg.volume * 100); volV.textContent = vol.value + '%';
    }
    sync();
    info.onchange = () => { cfg.info = info.checked; saveCfg(); };
    infopos.onchange = () => { cfg.infoPos = infopos.value; saveCfg(); positionInfo(); };
    hm.onchange = () => { cfg.hitmarker = hm.checked; saveCfg(); };
    hs.onchange = () => { cfg.hitsound = hs.checked; saveCfg(); if (cfg.hitsound) playHit('hit'); };
    vol.oninput = () => { volV.textContent = vol.value + '%'; cfg.volume = vol.value / 100; saveCfg(); };
    $('#h-reset').onclick = () => { stats.kills = stats.heads = stats.deaths = stats.hits = 0; stats.start = Date.now(); };
  }
  function togglePanel(force) {
    buildPanel();
    const show = typeof force === 'boolean' ? force : panel.style.display !== 'block';
    panel.style.display = show ? 'block' : 'none';
  }

  // =====================================================================
  // start
  // =====================================================================
  function boot() {
    buildPanel();
    fpsLoop();
    raf();
    setInterval(tryHookHit, 800);   // set the hit hook once the engine is captured
    setInterval(updateInfo, 200);   // refresh the info panel
    // start the AudioContext on the first input (autoplay policy)
    const unlock = () => { try { if (audio() && actx.state === 'suspended') actx.resume(); } catch (e) {} };
    window.addEventListener('pointerdown', unlock, { once: false });
    window.addEventListener('keydown', unlock, { once: false });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();

  // open the panel with the 🛠 button, Shift+H (Mac), \ or ¥
  window.addEventListener('keydown', (e) => {
    if (/^(INPUT|TEXTAREA)$/.test((document.activeElement || {}).tagName)) return;
    if ((e.shiftKey && (e.key === 'H' || e.key === 'h')) || e.key === '\\' || e.key === '¥') {
      e.preventDefault(); togglePanel();
    }
  }, true);

  console.log('%c[Handy] Narrow One Handy Utilities ready', 'color:#8effc1;font-weight:bold');
})();