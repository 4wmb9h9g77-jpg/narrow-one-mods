// ==UserScript==
// @name         N1 Replay Studio
// @namespace    shellne.n1.replay-studio
// @version      1.0.1
// @description  Serverless in-browser match recorder & spectator replay studio for Narrow One (IndexedDB + .n1replay import/export, 0.25x-4x speed, timeline seek, smooth 1st/3rd-person POV & free-cam, plus replay-only hitbox & arrow trail debug overlays).
// @author       shellne
// @match        *://narrow.one/*
// @grant        none
// @run-at       document-start
// @inject-into  page
// @noframes
// @downloadURL  https://raw.githubusercontent.com/4wmb9h9g77-jpg/narrow-one-mods/main/mods/n1-replay-studio.user.js
// @updateURL    https://raw.githubusercontent.com/4wmb9h9g77-jpg/narrow-one-mods/main/mods/n1-replay-studio.user.js
// ==/UserScript==
// Standalone Narrow One mod by shellne. Fully offline playback (no Node.js server required).
// Replay-only debug overlays (hitboxes & arrow trails) are hard-locked so they NEVER render during live matches.
// Open library: top-right "REPLAYS" pill, Alt+R (Mac: Option+R), or Ctrl+Shift+R.
(function __n1BootReplayStudio() {
  'use strict';
  if (window.top !== window) return;

  // Stay / iOS Safari userscript managers often execute in an Isolated World.
  // Detect synchronously and re-inject once into the real page world.
  if (!window.__N1_REPLAY_IN_PAGE__) {
    const injectPage = () => {
      const parent = document.head || document.documentElement;
      if (!parent) { document.addEventListener('DOMContentLoaded', injectPage, { once: true }); return; }
      const s = document.createElement('script');
      s.textContent = 'window.__N1_REPLAY_IN_PAGE__=1;(' + __n1BootReplayStudio.toString() + ')();';
      parent.appendChild(s);
      s.remove();
    };
    let inPage = false;
    try {
      const parent = document.head || document.documentElement;
      if (parent) {
        const probe = document.createElement('script');
        probe.textContent = 'window.__N1_REPLAY_PROBE__=1;';
        parent.appendChild(probe);
        probe.remove();
        inPage = !!window.__N1_REPLAY_PROBE__;
        try { delete window.__N1_REPLAY_PROBE__; } catch (e) {}
      }
    } catch (e) {}
    if (!inPage) { injectPage(); return; }
    window.__N1_REPLAY_IN_PAGE__ = 1;
  }

  if (window.__N1_REPLAY_STUDIO__) return;

  // ------------------------------------------------------------------
  // Shared N1 engine capture base (coexists with all other N1 mods)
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
      (function tick() {
        for (const f of H.frame) { try { f(); } catch (e) {} }
        requestAnimationFrame(tick);
      })();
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

  // ------------------------------------------------------------------
  // Constants & Settings
  // ------------------------------------------------------------------
  const DB_NAME = 'n1_replay_studio_db_v1';
  const STORE_NAME = 'replays';
  const CFG_KEY = 'n1_replay_studio_cfg_v1';
  const MAX_SAVED = 30;
  const MIN_SAVE_MS = 12000;

  // Never record or feed account, token, keepalive, coin, squad, or server-eval opcodes
  const SKIP_RECORD = new Set([9, 13, 20, 23, 24, 27, 28, 29, 55, 61]);
  const SKIP_PLAY   = new Set([9, 13, 20, 23, 24, 27, 28, 29, 55, 61]);

  // Exact Narrow One player collider specs (feet / body / head)
  const COLLIDER_SPECS = [
    { name: 'feet', r: 0.4, y: 0.4, color: 0x38f29b },
    { name: 'body', r: 0.5, y: 1.1, color: 0xffd24a },
    { name: 'head', r: 0.3, y: 1.7, color: 0xff4560 },
  ];

  const DEFAULTS = {
    autoRecord: true,
    showPill: true,
    hidePillInMatch: false,
    showHitboxes: false,
    showArrowTrails: false,
  };
  let cfg;
  try { cfg = Object.assign({}, DEFAULTS, JSON.parse(localStorage.getItem(CFG_KEY) || '{}')); }
  catch (e) { cfg = Object.assign({}, DEFAULTS); }
  const saveCfg = () => { try { localStorage.setItem(CFG_KEY, JSON.stringify(cfg)); } catch (e) {} };

  const now = () => performance.now();
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
  const td = new TextDecoder();

  function readStr(ab, offset) {
    try {
      if (ab.byteLength <= offset + 4) return '';
      const dv = new DataView(ab);
      const len = dv.getUint32(offset, true);
      if (len <= 0 || offset + 4 + len > ab.byteLength) return '';
      return td.decode(new Uint8Array(ab, offset + 4, len));
    } catch (e) { return ''; }
  }
  function fmtTime(ms) {
    const s = Math.max(0, Math.floor(ms / 1000));
    const m = Math.floor(s / 60), r = s % 60;
    return `${m}:${r < 10 ? '0' : ''}${r}`;
  }
  function fmtBytes(n) {
    if (n < 1024) return n + ' B';
    if (n < 1048576) return (n / 1024).toFixed(1) + ' KB';
    return (n / 1048576).toFixed(2) + ' MB';
  }

  // ------------------------------------------------------------------
  // 1. IndexedDB Storage (Replays + Metadata)
  // ------------------------------------------------------------------
  let dbPromise = null;
  function openDB() {
    if (dbPromise) return dbPromise;
    dbPromise = new Promise((res, rej) => {
      const req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          const st = db.createObjectStore(STORE_NAME, { keyPath: 'id' });
          st.createIndex('createdAt', 'createdAt');
        }
      };
      req.onsuccess = () => res(req.result);
      req.onerror = () => rej(req.error);
    });
    return dbPromise;
  }

  async function dbPut(rec) {
    const db = await openDB();
    await new Promise((res, rej) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put(rec);
      tx.oncomplete = res; tx.onerror = () => rej(tx.error);
    });
    // Trim oldest beyond MAX_SAVED
    const list = await dbListMeta();
    if (list.length > MAX_SAVED) {
      const toDel = list.slice(MAX_SAVED);
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const st = tx.objectStore(STORE_NAME);
      for (const item of toDel) st.delete(item.id);
    }
  }

  async function dbGet(id) {
    const db = await openDB();
    return new Promise((res, rej) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(id);
      req.onsuccess = () => res(req.result || null);
      req.onerror = () => rej(req.error);
    });
  }

  async function dbDelete(id) {
    const db = await openDB();
    return new Promise((res, rej) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(id);
      tx.oncomplete = res; tx.onerror = () => rej(tx.error);
    });
  }

  async function dbListMeta() {
    const db = await openDB();
    return new Promise((res, rej) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).getAll();
      req.onsuccess = () => {
        const rows = (req.result || []).map((r) => ({
          id: r.id,
          name: r.name,
          map: r.map,
          createdAt: r.createdAt,
          durationMs: r.durationMs,
          frameCount: r.frameCount,
          byteSize: r.byteSize,
          myId: r.myId,
          playerCount: r.playerCount || 0,
        }));
        rows.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
        res(rows);
      };
      req.onerror = () => rej(req.error);
    });
  }

  // Binary packing for compact IndexedDB & .n1replay files:
  // Header: 'N1R1' (4B) + metaLen (u32) + UTF-8 JSON meta + repeated [dtMs(u32), len(u32), bytes(len)]
  function packReplayBlob(meta, frames) {
    const metaBytes = new TextEncoder().encode(JSON.stringify(meta));
    let total = 8 + metaBytes.byteLength;
    for (const f of frames) total += 8 + f.b.byteLength;
    const out = new Uint8Array(total);
    const dv = new DataView(out.buffer);
    out[0] = 0x4e; out[1] = 0x31; out[2] = 0x52; out[3] = 0x31; // 'N1R1'
    dv.setUint32(4, metaBytes.byteLength, true);
    out.set(metaBytes, 8);
    let o = 8 + metaBytes.byteLength;
    for (const f of frames) {
      dv.setUint32(o, f.t >>> 0, true);
      dv.setUint32(o + 4, f.b.byteLength >>> 0, true);
      out.set(new Uint8Array(f.b), o + 8);
      o += 8 + f.b.byteLength;
    }
    return out.buffer;
  }

  function unpackReplayBlob(ab) {
    const dv = new DataView(ab);
    const magic = String.fromCharCode(dv.getUint8(0), dv.getUint8(1), dv.getUint8(2), dv.getUint8(3));
    if (magic !== 'N1R1') throw new Error('Unsupported replay file format');
    const metaLen = dv.getUint32(4, true);
    const meta = JSON.parse(td.decode(new Uint8Array(ab, 8, metaLen)));
    const frames = [];
    let o = 8 + metaLen;
    while (o + 8 <= ab.byteLength) {
      const t = dv.getUint32(o, true);
      const len = dv.getUint32(o + 4, true);
      o += 8;
      if (o + len > ab.byteLength) break;
      const copy = ab.slice(o, o + len);
      frames.push({ t, b: copy });
      o += len;
    }
    return { meta, frames };
  }

  // ------------------------------------------------------------------
  // 2. Match Recorder (Passive WebSocket tap, zero server impact)
  // ------------------------------------------------------------------
  const REC = {
    active: false,
    startAt: 0,
    frames: [],
    bytes: 0,
    map: 'Unknown',
    myId: -1,
    players: new Set(),
    serverSendsSelfPos: false,
    serverSendsSelfArrow: false,
    lastFlushCheck: 0,
  };

  function resetRec() {
    REC.active = false;
    REC.startAt = 0;
    REC.frames = [];
    REC.bytes = 0;
    REC.map = 'Unknown';
    REC.myId = -1;
    REC.players.clear();
    REC.serverSendsSelfPos = false;
    REC.serverSendsSelfArrow = false;
  }

  async function finalizeRecording(forceSave) {
    if (!REC.active || REC.frames.length < 10) { resetRec(); updatePill(); return false; }
    const durationMs = REC.frames[REC.frames.length - 1].t;
    if (!forceSave && durationMs < MIN_SAVE_MS) { resetRec(); updatePill(); return false; }
    const frames = REC.frames;
    const createdAt = Date.now();
    const id = 'rep_' + createdAt + '_' + Math.random().toString(36).slice(2, 6);
    const mapLabel = (REC.map || 'Match').replace(/\.json$/i, '');
    const meta = {
      id,
      name: `${mapLabel} (${new Date(createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })})`,
      map: mapLabel,
      createdAt,
      durationMs,
      frameCount: frames.length,
      byteSize: REC.bytes,
      myId: REC.myId,
      playerCount: REC.players.size,
    };
    const blob = packReplayBlob(meta, frames);
    resetRec();
    updatePill();
    try {
      await dbPut(Object.assign({}, meta, { byteSize: blob.byteLength, blob }));
      toast('REPLAY SAVED', `${meta.name} · ${fmtTime(meta.durationMs)}`);
      if (uiOpen) refreshList();
      return true;
    } catch (e) {
      console.warn('[ReplayStudio] save failed', e);
      return false;
    }
  }

  function pushFrame(ab) {
    if (!REC.active) return;
    const t = Math.max(0, Math.round(now() - REC.startAt));
    REC.frames.push({ t, b: ab });
    REC.bytes += ab.byteLength;
    // Cap memory at ~24 MB per match (~25+ minutes)
    if (REC.bytes > 24 * 1024 * 1024) finalizeRecording(true);
  }

  function onWsIncoming(ab) {
    if (PLAY.active || !cfg.autoRecord) return;
    if (!(ab instanceof ArrayBuffer) || ab.byteLength < 4) return;
    const u32 = new Uint32Array(ab, 0, Math.floor(ab.byteLength / 4));
    const op = u32[0];
    if (SKIP_RECORD.has(op)) return;

    if (op === 0) {
      // Joined a new match: save previous match if long enough, start fresh recording
      if (REC.active) finalizeRecording(false);
      resetRec();
      REC.active = true;
      REC.startAt = now();
      updatePill();
    }
    if (!REC.active) return;

    if (op === 1 && u32.length >= 2) {
      REC.players.add(u32[1]);
    } else if (op === 3 && u32.length >= 3) {
      if (u32[2]) REC.myId = u32[1];
    } else if (op === 4 && REC.myId >= 0) {
      // Check if server already echoes our own position in op 4
      if (!REC.serverSendsSelfPos) {
        const dv = new DataView(ab);
        for (let off = 6; off + 12 <= ab.byteLength; off += 12) {
          if (dv.getUint16(off, true) === REC.myId) { REC.serverSendsSelfPos = true; break; }
        }
      }
    } else if (op === 5 && REC.myId >= 0 && ab.byteLength >= 6) {
      const dv = new DataView(ab);
      if (dv.getUint16(4, true) === REC.myId) REC.serverSendsSelfArrow = true;
    } else if (op === 14) {
      const m = readStr(ab, 4);
      if (m) REC.map = m;
    }

    pushFrame(ab.slice(0));

    if (op === 11) {
      // Match ended: save after short grace window so end-of-match stats & scoreboard arrive
      setTimeout(() => { if (REC.active) finalizeRecording(false); }, 3500);
    }
  }

  function onWsOutgoing(data) {
    if (PLAY.active || !REC.active || !cfg.autoRecord) return;
    let ab = null;
    if (data instanceof ArrayBuffer) ab = data;
    else if (ArrayBuffer.isView(data)) ab = data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength);
    else return;
    if (ab.byteLength < 4) return;
    const u32 = new Uint32Array(ab, 0, Math.floor(ab.byteLength / 4));
    const op = u32[0];

    // Convert client sendPlayerData (op 2, 16B) -> server op 4 (18B) so our own avatar moves smoothly in replays
    if (op === 2 && ab.byteLength === 16 && !REC.serverSendsSelfPos) {
      const src16 = new Uint16Array(ab);
      const out = new ArrayBuffer(18);
      new Uint32Array(out, 0, 1)[0] = 4;
      const dst16 = new Uint16Array(out);
      dst16[2] = 0;       // teleport flag = false
      dst16[3] = src16[2]; // playerId
      dst16[4] = src16[3]; // x
      dst16[5] = src16[4]; // y
      dst16[6] = src16[5]; // z
      dst16[7] = src16[6]; // rotX
      dst16[8] = src16[7]; // rotY
      pushFrame(out);
    } else if (op === 3 && ab.byteLength === 22 && !REC.serverSendsSelfArrow) {
      // Client sendCreateArrow (op 3, 22B) -> server createServerArrow (op 5, 22B)
      const out = ab.slice(0);
      new Uint32Array(out, 0, 1)[0] = 5;
      pushFrame(out);
    } else if (op === 10 && u32.length >= 3) {
      // Class change -> server op 18
      const out = new ArrayBuffer(12);
      new Uint32Array(out).set([18, u32[1], u32[2]]);
      pushFrame(out);
    } else if (op === 26 && u32.length >= 3) {
      // Weapon switch -> server op 37
      const out = new ArrayBuffer(12);
      new Uint32Array(out).set([37, u32[1], u32[2]]);
      pushFrame(out);
    }
  }

  // Hook WebSocket send & message (under N1WS if present, without breaking N1WS capture)
  const WSP = WebSocket.name === 'N1WS' ? Object.getPrototypeOf(WebSocket.prototype) : WebSocket.prototype;
  const origWsSend = WSP.send;
  const origAddEv = WSP.addEventListener;
  const hookedSockets = new WeakSet();
  function hookSocket(ws) {
    if (!ws || hookedSockets.has(ws)) return;
    hookedSockets.add(ws);
    origAddEv.call(ws, 'message', (ev) => {
      if (ev && ev.data instanceof ArrayBuffer) {
        try { onWsIncoming(ev.data); } catch (e) {}
      }
    });
    origAddEv.call(ws, 'close', () => {
      if (REC.active && !PLAY.active) finalizeRecording(false);
    });
  }
  WSP.send = function (data) {
    hookSocket(this);
    if (PLAY.active) return undefined; // Hard block outgoing packets during offline replay
    try { onWsOutgoing(data); } catch (e) {}
    return origWsSend.call(this, data);
  };
  WSP.addEventListener = function (type, fn, opts) {
    hookSocket(this);
    return origAddEv.call(this, type, fn, opts);
  };

  window.addEventListener('beforeunload', () => {
    if (REC.active && !PLAY.active) finalizeRecording(false);
  });

  // ------------------------------------------------------------------
  // 3. Offline Replay Playback Engine + Smooth Camera
  // ------------------------------------------------------------------
  const PLAY = {
    active: false,
    paused: false,
    speed: 1,
    meta: null,
    frames: [],
    idx: 0,
    timeMs: 0,
    durationMs: 0,
    lastTick: 0,
    camMode: 'third', // 'first' | 'third' | 'free'
    targetId: -1,
    orbitYaw: 0,
    orbitPitch: 0.25,
    orbitDist: 4.2,
    freePos: null,
    freeYaw: 0,
    freePitch: 0,
    freeSpeed: 14,
    keys: new Set(),
    dragging: false,
    lastMx: 0,
    lastMy: 0,
    origOnMessage: null,
    origNetSend: null,
    origCamLoop: null,
    smoothPos: null,
    smoothTarget: null,
    seeking: false,
  };

  const AF = (window.__N1_REPLAY_STUDIO__ = { version: '1.0.0', REC, PLAY, cfg });

  function getMain() { return H.mo ? H.mo() : (window.capturedMo || null); }
  function getGame() { const mo = getMain(); return mo && mo.gameManager ? (mo.gameManager.getOnlineGame ? mo.gameManager.getOnlineGame() : mo.gameManager.activeGame) : null; }

  function getPlayerList() {
    const g = getGame();
    if (!g || !g.players) return [];
    const arr = [];
    try { g.players.forEach((p) => { if (p) arr.push(p); }); } catch (e) {}
    arr.sort((a, b) => (a.teamId - b.teamId) || (a.id - b.id));
    return arr;
  }

  function getTargetPlayer() {
    const g = getGame();
    if (!g || !g.players) return null;
    if (PLAY.targetId >= 0 && g.players.has(PLAY.targetId)) return g.players.get(PLAY.targetId);
    if (PLAY.meta && PLAY.meta.myId >= 0 && g.players.has(PLAY.meta.myId)) {
      PLAY.targetId = PLAY.meta.myId;
      return g.players.get(PLAY.meta.myId);
    }
    const list = getPlayerList();
    if (list.length) { PLAY.targetId = list[0].id; return list[0]; }
    return null;
  }

  function cycleTarget(dir) {
    const list = getPlayerList();
    if (!list.length) return;
    const cur = list.findIndex((p) => p.id === PLAY.targetId);
    const next = list[(cur + dir + list.length) % list.length];
    PLAY.targetId = next.id;
    PLAY.smoothPos = null;
    toast('SPECTATING', next.playerName || `Player #${next.id}`);
    updateHud();
  }

  function feedPacket(mo, ab) {
    if (!ab || ab.byteLength < 4) return;
    const op = new Uint32Array(ab, 0, 1)[0];
    if (SKIP_PLAY.has(op)) return;
    try {
      PLAY.origOnMessage.call(mo.network, new Uint8Array(ab));
    } catch (e) {}

    // Keep all players in remote-interpolated mode (hasOwnership = false) so self-playback
    // never fights local rigidBody physics / input locks (eliminates 3rd-person jitter!).
    if (op === 3) {
      const g = getGame();
      if (g && g.players) {
        const pid = new Uint32Array(ab, 0, 2)[1];
        const p = g.players.get(pid);
        if (p && p.hasOwnership && typeof p.setHasOwnership === 'function') {
          try { p.setHasOwnership(false); } catch (e) {}
        }
        if (PLAY.targetId < 0) PLAY.targetId = pid;
        if (mo.mainMenu && mo.mainMenu.setVisible) { try { mo.mainMenu.setVisible(false); } catch (e) {} }
      }
    }
  }

  function patchNetworkAndCam(mo) {
    if (!PLAY.origOnMessage) {
      PLAY.origOnMessage = mo.network.onMessage;
      // Mute live server packets while offline replay is playing
      mo.network.onMessage = function () { if (!PLAY.active) return PLAY.origOnMessage.apply(this, arguments); };
    }
    if (!PLAY.origNetSend) {
      PLAY.origNetSend = mo.network.send;
      mo.network.send = function () { if (!PLAY.active) return PLAY.origNetSend.apply(this, arguments); };
    }
    if (!PLAY.origCamLoop && mo.cam && mo.cam.loop) {
      PLAY.origCamLoop = mo.cam.loop;
      mo.cam.loop = function (dt, nowMs) {
        if (!PLAY.active) return PLAY.origCamLoop.apply(this, arguments);
        updateReplayCamera(mo, dt);
      };
    }
  }

  function unpatchNetworkAndCam(mo) {
    if (mo && mo.network) {
      if (PLAY.origOnMessage) { mo.network.onMessage = PLAY.origOnMessage; PLAY.origOnMessage = null; }
      if (PLAY.origNetSend) { mo.network.send = PLAY.origNetSend; PLAY.origNetSend = null; }
    }
    if (mo && mo.cam && PLAY.origCamLoop) {
      mo.cam.loop = PLAY.origCamLoop;
      PLAY.origCamLoop = null;
    }
  }

  function updateReplayCamera(mo, dtSec) {
    const cam = mo.cam && mo.cam.cam;
    if (!cam) return;
    const dt = Math.min(0.05, Math.max(0.001, (dtSec || 16) / 1000));
    const T = THREE_MOD;

    if (PLAY.camMode === 'free') {
      if (!PLAY.freePos) PLAY.freePos = cam.position.clone();
      const q = cam.quaternion;
      if (T) {
        const eul = new T.Euler(PLAY.freePitch, PLAY.freeYaw, 0, 'YXZ');
        q.setFromEuler(eul);
        const fwd = new T.Vector3(0, 0, -1).applyQuaternion(q);
        const right = new T.Vector3(1, 0, 0).applyQuaternion(q);
        const spd = PLAY.freeSpeed * (PLAY.keys.has('ShiftLeft') || PLAY.keys.has('ShiftRight') ? 2.2 : 1) * dt;
        if (PLAY.keys.has('KeyW') || PLAY.keys.has('ArrowUp'))    PLAY.freePos.addScaledVector(fwd, spd);
        if (PLAY.keys.has('KeyS') || PLAY.keys.has('ArrowDown'))  PLAY.freePos.addScaledVector(fwd, -spd);
        if (PLAY.keys.has('KeyD') || PLAY.keys.has('ArrowRight')) PLAY.freePos.addScaledVector(right, spd);
        if (PLAY.keys.has('KeyA') || PLAY.keys.has('ArrowLeft'))  PLAY.freePos.addScaledVector(right, -spd);
        if (PLAY.keys.has('Space') || PLAY.keys.has('KeyE'))      PLAY.freePos.y += spd;
        if (PLAY.keys.has('KeyQ') || PLAY.keys.has('ControlLeft')) PLAY.freePos.y -= spd;
      }
      cam.position.copy(PLAY.freePos);
      cam.updateMatrixWorld(true);
      if (mo.renderer && mo.renderer.renderWorthyEventHappened) mo.renderer.renderWorthyEventHappened();
      return;
    }

    const p = getTargetPlayer();
    if (!p || !p.pos) return;
    const eye = p.getCamPos ? p.getCamPos() : p.pos.clone();
    if (!p.getCamPos) eye.y += 1.6;

    if (PLAY.camMode === 'first') {
      // Hide watched player's own head mesh slightly by nudging forward along look dir
      if (!PLAY.smoothPos) PLAY.smoothPos = eye.clone();
      PLAY.smoothPos.lerp(eye, 1 - Math.exp(-22 * dt));
      const rot = p.getCamRot ? p.getCamRot() : null;
      if (rot) cam.quaternion.slerp(rot, 1 - Math.exp(-20 * dt));
      cam.position.copy(PLAY.smoothPos);
      if (T) {
        const fwd = new T.Vector3(0, 0, -0.35).applyQuaternion(cam.quaternion);
        cam.position.add(fwd);
      }
    } else {
      // Smooth 3rd-person orbit camera (zero jitter!)
      if (!PLAY.smoothTarget) PLAY.smoothTarget = eye.clone();
      PLAY.smoothTarget.lerp(eye, 1 - Math.exp(-16 * dt));
      const yaw = PLAY.orbitYaw;
      const pitch = clamp(PLAY.orbitPitch, -1.25, 1.35);
      const dist = PLAY.orbitDist;
      const cx = PLAY.smoothTarget.x + Math.sin(yaw) * Math.cos(pitch) * dist;
      const cy = PLAY.smoothTarget.y + Math.sin(pitch) * dist;
      const cz = PLAY.smoothTarget.z + Math.cos(yaw) * Math.cos(pitch) * dist;
      if (!PLAY.smoothPos) PLAY.smoothPos = cam.position.clone().set(cx, cy, cz);
      PLAY.smoothPos.x += (cx - PLAY.smoothPos.x) * (1 - Math.exp(-14 * dt));
      PLAY.smoothPos.y += (cy - PLAY.smoothPos.y) * (1 - Math.exp(-14 * dt));
      PLAY.smoothPos.z += (cz - PLAY.smoothPos.z) * (1 - Math.exp(-14 * dt));
      cam.position.copy(PLAY.smoothPos);
      cam.lookAt(PLAY.smoothTarget);
    }
    cam.updateMatrixWorld(true);
    if (mo.renderer && mo.renderer.renderWorthyEventHappened) mo.renderer.renderWorthyEventHappened();
  }

  async function startReplayById(id) {
    const mo = getMain();
    if (!mo || !mo.network || !mo.gameManager) {
      toast('WAIT FOR GAME', 'Open narrow.one fully first (engine loading)');
      return;
    }
    const row = await dbGet(id);
    if (!row || !row.blob) { toast('REPLAY ERROR', 'Replay data missing'); return; }
    const { meta, frames } = unpackReplayBlob(row.blob);
    startReplayData(meta, frames);
  }

  function startReplayData(meta, frames) {
    const mo = getMain();
    if (!mo || !mo.network || !mo.gameManager) {
      toast('WAIT FOR GAME', 'Game engine not ready yet');
      return;
    }
    if (REC.active) finalizeRecording(false);
    if (PLAY.active) stopReplay(false);

    // Close live socket cleanly if connected so server doesn't time out noisily
    try { if (mo.network.ws && mo.network.ws.readyState <= 1) mo.network.ws.close(); } catch (e) {}

    patchNetworkAndCam(mo);
    PLAY.active = true;
    PLAY.paused = false;
    PLAY.speed = 1;
    PLAY.meta = meta;
    PLAY.frames = frames;
    PLAY.idx = 0;
    PLAY.timeMs = 0;
    PLAY.durationMs = meta.durationMs || (frames.length ? frames[frames.length - 1].t : 0);
    PLAY.lastTick = now();
    PLAY.targetId = meta.myId >= 0 ? meta.myId : -1;
    PLAY.camMode = 'third';
    PLAY.smoothPos = null;
    PLAY.smoothTarget = null;
    PLAY.freePos = null;
    clearDebugOverlays();

    // Feed initial burst (t <= 200ms) right away so map & players spawn immediately
    while (PLAY.idx < PLAY.frames.length && PLAY.frames[PLAY.idx].t <= 200) {
      feedPacket(mo, PLAY.frames[PLAY.idx++].b);
    }
    toggleLibrary(false);
    showPlayerBar(true);
    updateHud();
    toast('REPLAY STARTED', meta.name);
  }

  function seekTo(targetMs) {
    if (!PLAY.active) return;
    const mo = getMain(); if (!mo) return;
    targetMs = clamp(targetMs, 0, PLAY.durationMs);
    PLAY.seeking = true;
    clearDebugOverlays();

    // If seeking backwards, restart from packet 0 and fast-forward silently
    if (targetMs < PLAY.timeMs) {
      PLAY.idx = 0;
      PLAY.timeMs = 0;
      PLAY.smoothPos = null;
      PLAY.smoothTarget = null;
    }
    const maxFast = 20000;
    let fed = 0;
    while (PLAY.idx < PLAY.frames.length && PLAY.frames[PLAY.idx].t <= targetMs && fed < maxFast) {
      const f = PLAY.frames[PLAY.idx++];
      // Skip arrow spawns far behind seek target to avoid giant arrow explosion on scrub
      const op = new Uint32Array(f.b, 0, 1)[0];
      if (op === 5 && targetMs - f.t > 2500) continue;
      feedPacket(mo, f.b);
      fed++;
    }
    PLAY.timeMs = targetMs;
    PLAY.lastTick = now();
    PLAY.seeking = false;
    updateHud();
  }

  function stopReplay(reloadToMenu) {
    if (!PLAY.active) return;
    const mo = getMain();
    PLAY.active = false;
    PLAY.paused = false;
    PLAY.frames = [];
    PLAY.keys.clear();
    clearDebugOverlays();
    unpatchNetworkAndCam(mo);
    showPlayerBar(false);
    if (reloadToMenu && mo) {
      try {
        if (mo.gameManager && mo.gameManager.loadOfflineRoamingGame) mo.gameManager.loadOfflineRoamingGame();
        if (mo.mainMenu && mo.mainMenu.setVisible) mo.mainMenu.setVisible(true);
      } catch (e) {}
    }
    toast('REPLAY ENDED', 'Returned to menu');
  }

  // ------------------------------------------------------------------
  // 4. Replay-Only 3D Debug Overlays (Hitboxes & Arrow Trails)
  //    HARD-LOCKED: only renders when PLAY.active === true
  // ------------------------------------------------------------------
  let THREE_MOD = null;
  let dbgGroup = null;
  const hbPool = new Map();       // playerId -> { group, spheres[] }
  const trailMap = new Map();     // arrowObj -> { line, pts[], count }
  let hbSphereGeo = null;

  async function findThreeChunkUrl() {
    for (let i = 0; i < 600; i++) {
      for (const s of document.querySelectorAll('script[type="module"][src]')) {
        const attr = s.getAttribute('src') || '';
        if (!/(?:^|\/)js\/index-/.test(attr) && !/\/js\/index-/.test(s.src || '')) continue;
        try {
          const src = await (await fetch(s.src)).text();
          const m = src.match(/from\s*["']\.\/([\w.-]+\.js)["']/);
          if (m) return new URL(m[1], s.src).href;
        } catch (e) {}
      }
      const pe = performance.getEntriesByType('resource').map((e) => e.name).find((n) => /\/js\/colors-[\w-]+\.js(\?|$)/.test(n));
      if (pe) return pe;
      await sleep(100);
    }
    return null;
  }

  function pickThree(ns) {
    const fns = Object.values(ns).filter((v) => typeof v === 'function' && v.prototype);
    const own = (f) => fns.find((v) => Object.prototype.hasOwnProperty.call(v.prototype, f) && v.prototype[f] === true);
    return {
      Group: own('isGroup'),
      Mesh: own('isMesh'),
      Line: own('isLine'),
      BufferGeometry: own('isBufferGeometry'),
      BufferAttribute: fns.find((v) => Object.prototype.hasOwnProperty.call(v.prototype, 'isBufferAttribute')),
      MeshBasicMaterial: own('isMeshBasicMaterial'),
      LineBasicMaterial: own('isLineBasicMaterial'),
      Vector3: own('isVector3'),
      Euler: own('isEuler'),
      Color: own('isColor'),
    };
  }

  function makeUnitSphereGeo(T) {
    const pos = [], idx = [];
    const ws = 12, hs = 8;
    for (let y = 0; y <= hs; y++) {
      for (let x = 0; x <= ws; x++) {
        const u = x / ws, v = y / hs;
        pos.push(-Math.cos(u * Math.PI * 2) * Math.sin(v * Math.PI), Math.cos(v * Math.PI), Math.sin(u * Math.PI * 2) * Math.sin(v * Math.PI));
      }
    }
    for (let y = 0; y < hs; y++) {
      for (let x = 0; x < ws; x++) {
        const a = y * (ws + 1) + x, b = a + ws + 1;
        idx.push(a, b, a + 1, b, b + 1, a + 1);
      }
    }
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.BufferAttribute(new Float32Array(pos), 3));
    g.setIndex(idx);
    return g;
  }

  function clearDebugOverlays() {
    if (dbgGroup && dbgGroup.parent) dbgGroup.parent.remove(dbgGroup);
    for (const entry of hbPool.values()) {
      for (const m of entry.spheres) { try { m.material.dispose(); } catch (e) {} }
    }
    hbPool.clear();
    for (const tr of trailMap.values()) {
      try { tr.line.geometry.dispose(); tr.line.material.dispose(); } catch (e) {}
    }
    trailMap.clear();
    dbgGroup = null;
  }

  function updateDebugOverlays() {
    // HARD FAIR-PLAY GUARD: never render during live matches
    if (!PLAY.active) {
      if (dbgGroup) clearDebugOverlays();
      return;
    }
    const T = THREE_MOD;
    const mo = getMain(), g = getGame();
    const scene = (g && g.scene) || (mo && mo.scene);
    if (!T || !scene || (!cfg.showHitboxes && !cfg.showArrowTrails)) {
      if (dbgGroup) dbgGroup.visible = false;
      return;
    }
    if (!dbgGroup) {
      dbgGroup = new T.Group();
      dbgGroup.name = 'N1ReplayDebug';
      scene.add(dbgGroup);
    } else if (dbgGroup.parent !== scene) {
      scene.add(dbgGroup);
    }
    dbgGroup.visible = true;

    // A) Player Hitboxes (exact game colliders: feet 0.4, body 0.5, head 0.3)
    const seenIds = new Set();
    if (cfg.showHitboxes && g && g.players) {
      if (!hbSphereGeo) hbSphereGeo = makeUnitSphereGeo(T);
      g.players.forEach((p, pid) => {
        if (!p || !p.pos || p.dead) return;
        seenIds.add(pid);
        let entry = hbPool.get(pid);
        if (!entry) {
          const grp = new T.Group();
          const spheres = COLLIDER_SPECS.map((sp) => {
            const mat = new T.MeshBasicMaterial({ color: sp.color, wireframe: true, transparent: true, opacity: 0.65, depthTest: true });
            const mesh = new T.Mesh(hbSphereGeo, mat);
            mesh.scale.setScalar(sp.r);
            mesh.position.y = sp.y;
            mesh.frustumCulled = false;
            grp.add(mesh);
            return mesh;
          });
          dbgGroup.add(grp);
          entry = { group: grp, spheres };
          hbPool.set(pid, entry);
        }
        entry.group.visible = true;
        entry.group.position.copy(p.pos);
      });
    }
    for (const [pid, entry] of hbPool) {
      if (!seenIds.has(pid)) entry.group.visible = false;
    }

    // B) Arrow Trails (all arrows in replay)
    const seenArrows = new Set();
    if (cfg.showArrowTrails && g && g.arrowManager && g.arrowManager.arrows && T.Line && T.LineBasicMaterial) {
      const teamCols = { 1: 0xff5268, 2: 0x38bdf8, 3: 0x4ade80 };
      const iter = (a) => {
        if (!a || !a.obj) return;
        seenArrows.add(a);
        let tr = trailMap.get(a);
        if (!tr) {
          const MAX_PTS = 48;
          const arr = new Float32Array(MAX_PTS * 3);
          const geo = new T.BufferGeometry();
          geo.setAttribute('position', new T.BufferAttribute(arr, 3));
          geo.setDrawRange(0, 0);
          const col = (a.shotBy && teamCols[a.shotBy.teamId]) || 0xffe066;
          const mat = new T.LineBasicMaterial({ color: col, transparent: true, opacity: 0.85 });
          const line = new T.Line(geo, mat);
          line.frustumCulled = false;
          dbgGroup.add(line);
          tr = { line, arr, count: 0, max: MAX_PTS, lastX: 1e9, lastY: 1e9, lastZ: 1e9, deadAt: 0 };
          trailMap.set(a, tr);
        }
        const pos = a.obj.position;
        if (!a.didHitWorld && tr.count < tr.max) {
          const dx = pos.x - tr.lastX, dy = pos.y - tr.lastY, dz = pos.z - tr.lastZ;
          if (dx * dx + dy * dy + dz * dz > 0.04) {
            tr.arr[tr.count * 3] = pos.x;
            tr.arr[tr.count * 3 + 1] = pos.y;
            tr.arr[tr.count * 3 + 2] = pos.z;
            tr.count++;
            tr.lastX = pos.x; tr.lastY = pos.y; tr.lastZ = pos.z;
            tr.line.geometry.attributes.position.needsUpdate = true;
            tr.line.geometry.setDrawRange(0, tr.count);
          }
        }
      };
      try {
        g.arrowManager.arrows.forEach((v) => {
          if (v && typeof v.forEach === 'function') v.forEach(iter);
          else iter(v);
        });
      } catch (e) {}
    }
    const tNow = now();
    for (const [a, tr] of trailMap) {
      if (!seenArrows.has(a)) {
        if (!tr.deadAt) tr.deadAt = tNow;
        if (tNow - tr.deadAt > 2500 || !cfg.showArrowTrails) {
          if (tr.line.parent) tr.line.parent.remove(tr.line);
          try { tr.line.geometry.dispose(); tr.line.material.dispose(); } catch (e) {}
          trailMap.delete(a);
        }
      }
    }
  }

  // Main playback frame loop
  let hudTick = 0;
  H.onFrame(() => {
    if (!PLAY.active) return;
    const mo = getMain();
    if (!mo) return;
    const tN = now();
    const dtMs = Math.min(100, tN - PLAY.lastTick);
    PLAY.lastTick = tN;

    if (!PLAY.paused && !PLAY.seeking) {
      PLAY.timeMs = Math.min(PLAY.durationMs, PLAY.timeMs + dtMs * PLAY.speed);
      let safety = 0;
      while (PLAY.idx < PLAY.frames.length && PLAY.frames[PLAY.idx].t <= PLAY.timeMs && safety < 600) {
        feedPacket(mo, PLAY.frames[PLAY.idx++].b);
        safety++;
      }
      if (PLAY.timeMs >= PLAY.durationMs && PLAY.idx >= PLAY.frames.length) {
        PLAY.paused = true;
        updateHud();
      }
    }
    updateDebugOverlays();
    if (tN - hudTick > 180) { hudTick = tN; updateHud(); }
  });

  // ------------------------------------------------------------------
  // 5. UI: Library Modal + Compact Playback Bar + Toast
  // ------------------------------------------------------------------
  H.style('n1-rep-css', `
    #n1-rep-pill {
      position: fixed; top: 12px; right: 14px; z-index: 2147482700;
      display: flex; align-items: center; gap: 6px; padding: 6px 11px; border-radius: 999px;
      background: rgba(10,15,28,.82); color: #e2e8f0; border: 1px solid rgba(148,163,184,.35);
      font: 700 11px/1 system-ui,-apple-system,sans-serif; letter-spacing: .7px; cursor: pointer;
      backdrop-filter: blur(8px); box-shadow: 0 4px 14px rgba(0,0,0,.4); user-select: none;
      transition: opacity .2s, padding .2s;
    }
    #n1-rep-pill.dim { opacity: .45; padding: 5px 8px; }
    #n1-rep-pill.dim:hover { opacity: 1; }
    #n1-rep-pill .dot { width: 8px; height: 8px; border-radius: 50%; background: #64748b; }
    #n1-rep-pill.rec .dot { background: #ef4444; box-shadow: 0 0 8px #ef4444; animation: n1RepBlink 1.3s infinite; }
    @keyframes n1RepBlink { 0%,100%{opacity:1} 50%{opacity:.3} }
    #n1-rep-unhide {
      position: fixed; right: 12px; bottom: 12px; z-index: 2147482765; display: none;
      padding: 6px 10px; border-radius: 999px; background: rgba(10,15,28,.65); color: #bae6fd;
      border: 1px solid rgba(56,189,248,.45); font: 700 11px/1 system-ui,sans-serif; cursor: pointer;
      backdrop-filter: blur(6px);
    }
    #n1-rep-unhide.open { display: block; }

    #n1-rep-lib {
      position: fixed; inset: 0; z-index: 2147482750; display: none;
      align-items: center; justify-content: center; background: rgba(4,8,18,.68); backdrop-filter: blur(6px);
    }
    #n1-rep-lib.open { display: flex; }
    #n1-rep-box {
      width: min(560px, calc(100vw - 24px)); max-height: min(82vh, 640px); display: flex; flex-direction: column;
      background: rgba(11,17,32,.96); color: #e2e8f0; border: 1px solid rgba(125,211,252,.35);
      border-radius: 14px; padding: 16px; font: 500 12px/1.4 system-ui,-apple-system,sans-serif;
      box-shadow: 0 24px 64px rgba(0,0,0,.75);
    }
    #n1-rep-box .hdr { display: flex; align-items: center; justify-content: space-between; margin-bottom: 10px; gap: 8px; }
    #n1-rep-box .title { font: 800 14px/1 system-ui,sans-serif; letter-spacing: 1px; color: #7dd3fc; }
    #n1-rep-box .bar { display: flex; flex-wrap: wrap; gap: 6px; margin-bottom: 10px; }
    #n1-rep-box .list { overflow-y: auto; flex: 1; display: flex; flex-direction: column; gap: 6px; padding-right: 2px; }
    #n1-rep-box .item {
      display: flex; align-items: center; justify-content: space-between; gap: 8px;
      padding: 9px 11px; border-radius: 10px; background: rgba(30,41,59,.62); border: 1px solid rgba(148,163,184,.2);
    }
    #n1-rep-box .meta { font-size: 11px; color: #94a3b8; }
    #n1-rep-box .acts { display: flex; gap: 5px; flex-wrap: wrap; }
    .n1-rbtn {
      background: rgba(30,41,59,.92); color: #f1f5f9; border: 1px solid rgba(148,163,184,.32);
      border-radius: 8px; padding: 5px 9px; font: 600 11px/1.2 system-ui,sans-serif; cursor: pointer;
    }
    .n1-rbtn:hover { border-color: #38bdf8; }
    .n1-rbtn.pri { background: rgba(14,165,233,.25); border-color: #38bdf8; color: #e0f2fe; }
    .n1-rbtn.dan { background: rgba(239,68,68,.18); border-color: rgba(239,68,68,.5); color: #fecaca; }

    #n1-rep-bar {
      position: fixed; left: 50%; bottom: 14px; transform: translateX(-50%); z-index: 2147482760;
      width: min(760px, calc(100vw - 20px)); display: none; flex-direction: column; gap: 7px;
      background: rgba(9,14,26,.92); color: #e2e8f0; border: 1px solid rgba(125,211,252,.38);
      border-radius: 13px; padding: 10px 13px; font: 600 11px/1.3 system-ui,-apple-system,sans-serif;
      backdrop-filter: blur(12px); box-shadow: 0 14px 40px rgba(0,0,0,.65); user-select: none;
    }
    #n1-rep-bar.open { display: flex; }
    #n1-rep-bar .row { display: flex; align-items: center; justify-content: space-between; gap: 6px; flex-wrap: wrap; }
    #n1-rep-bar input[type=range] { flex: 1; accent-color: #38bdf8; cursor: pointer; min-width: 120px; }
    #n1-rep-roster {
      position: fixed; left: 12px; top: 58px; z-index: 2147482755; display: none; flex-direction: column; gap: 4px;
      width: 185px; max-height: 55vh; overflow-y: auto; padding: 8px; border-radius: 10px;
      background: rgba(9,14,26,.82); border: 1px solid rgba(148,163,184,.28); backdrop-filter: blur(8px);
      font: 600 11px/1.25 system-ui,sans-serif; color: #e2e8f0;
    }
    #n1-rep-roster.open { display: flex; }
    #n1-rep-roster .pl {
      display: flex; align-items: center; justify-content: space-between; gap: 6px; padding: 5px 7px;
      border-radius: 6px; cursor: pointer; background: rgba(30,41,59,.55); border: 1px solid transparent;
    }
    #n1-rep-roster .pl.cur { border-color: #38bdf8; background: rgba(56,189,248,.22); }
    #n1-rep-toast {
      position: fixed; top: 54px; left: 50%; transform: translateX(-50%); z-index: 2147482800;
      padding: 8px 16px; border-radius: 10px; background: rgba(10,16,30,.92); color: #e0f2fe;
      border: 1px solid rgba(56,189,248,.5); font: 700 12px/1.3 system-ui,sans-serif; text-align: center;
      pointer-events: none; opacity: 0; transition: opacity .2s; box-shadow: 0 8px 24px rgba(0,0,0,.5);
    }
  `);

  const IS_MOBILE = /iPhone|iPad|iPod|Android/i.test(navigator.userAgent || '');
  let pillEl = null, libEl = null, barEl = null, rosterEl = null, unhideEl = null, toastEl = null, toastTimer = 0, uiOpen = false;
  let hudHidden = false, rosterOpen = !IS_MOBILE;

  function toast(title, sub) {
    if (!document.body) return;
    if (!toastEl) { toastEl = document.createElement('div'); toastEl.id = 'n1-rep-toast'; document.body.appendChild(toastEl); }
    toastEl.innerHTML = `${title}${sub ? `<div style="font-weight:500;font-size:11px;opacity:.8">${sub}</div>` : ''}`;
    toastEl.style.opacity = '1';
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { if (toastEl) toastEl.style.opacity = '0'; }, 2000);
  }

  function updatePill() {
    if (!pillEl) return;
    const inMatch = REC.active && !PLAY.active;
    pillEl.classList.toggle('rec', inMatch);
    pillEl.classList.toggle('dim', inMatch);
    pillEl.style.display = (!cfg.showPill || (cfg.hidePillInMatch && inMatch) || (PLAY.active && hudHidden)) ? 'none' : '';
    pillEl.querySelector('.lbl').textContent = PLAY.active ? 'REPLAY' : inMatch ? 'REC' : 'REPLAYS';
  }

  function toggleLibrary(force) {
    if (!libEl) return;
    uiOpen = typeof force === 'boolean' ? force : !libEl.classList.contains('open');
    libEl.classList.toggle('open', uiOpen);
    if (uiOpen) refreshList();
  }

  function applyPlaybackHudVis() {
    const show = PLAY.active && !hudHidden;
    if (barEl) barEl.classList.toggle('open', show);
    if (rosterEl) rosterEl.classList.toggle('open', show && rosterOpen);
    if (unhideEl) unhideEl.classList.toggle('open', PLAY.active && hudHidden);
    updatePill();
  }

  function showPlayerBar(on) {
    if (on) { hudHidden = false; rosterOpen = !IS_MOBILE; }
    applyPlaybackHudVis();
  }

  async function refreshList() {
    if (!libEl) return;
    const listEl = libEl.querySelector('.list');
    const items = await dbListMeta();
    const recBtn = libEl.querySelector('#rep-save-now');
    if (recBtn) recBtn.style.display = REC.active && !PLAY.active ? '' : 'none';
    const autoBtn = libEl.querySelector('#rep-auto');
    if (autoBtn) { autoBtn.textContent = `Auto-Record: ${cfg.autoRecord ? 'ON' : 'OFF'}`; autoBtn.classList.toggle('pri', cfg.autoRecord); }
    const pillBtn = libEl.querySelector('#rep-hpill');
    if (pillBtn) { pillBtn.textContent = `In-Match Pill: ${cfg.hidePillInMatch ? 'Hidden' : 'Compact'}`; pillBtn.classList.toggle('pri', cfg.hidePillInMatch); }

    if (!items.length) {
      listEl.innerHTML = `<div style="padding:24px;text-align:center;color:#94a3b8;">No replays saved yet.<br>Play a match (12s+) and it will auto-save here, or import a <code>.n1replay</code> file.</div>`;
      return;
    }
    listEl.innerHTML = items.map((r) => `
      <div class="item">
        <div style="min-width:0;flex:1">
          <div style="font-weight:700;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${escapeHtml(r.name)}</div>
          <div class="meta">${escapeHtml(r.map)} · ${fmtTime(r.durationMs)} · ${r.playerCount}p · ${fmtBytes(r.byteSize)}</div>
        </div>
        <div class="acts">
          <button class="n1-rbtn pri" data-play="${r.id}">▶ Watch</button>
          <button class="n1-rbtn" data-ren="${r.id}">✎</button>
          <button class="n1-rbtn" data-exp="${r.id}">⬇</button>
          <button class="n1-rbtn dan" data-del="${r.id}">✕</button>
        </div>
      </div>
    `).join('');

    listEl.querySelectorAll('[data-play]').forEach((b) => { b.onclick = () => startReplayById(b.dataset.play); });
    listEl.querySelectorAll('[data-del]').forEach((b) => {
      b.onclick = async () => { await dbDelete(b.dataset.del); refreshList(); };
    });
    listEl.querySelectorAll('[data-ren]').forEach((b) => {
      b.onclick = async () => {
        const row = await dbGet(b.dataset.ren); if (!row) return;
        const nn = prompt('Rename replay:', row.name);
        if (nn && nn.trim()) { row.name = nn.trim(); await dbPut(row); refreshList(); }
      };
    });
    listEl.querySelectorAll('[data-exp]').forEach((b) => {
      b.onclick = async () => {
        const row = await dbGet(b.dataset.exp); if (!row || !row.blob) return;
        const url = URL.createObjectURL(new Blob([row.blob], { type: 'application/octet-stream' }));
        const a = document.createElement('a');
        a.href = url; a.download = (row.name || 'match').replace(/[^a-z0-9_-]+/gi, '_') + '.n1replay';
        a.click(); setTimeout(() => URL.revokeObjectURL(url), 5000);
      };
    });
  }

  function escapeHtml(s) {
    return String(s || '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }

  function updateHud() {
    if (!barEl || !PLAY.active) return;
    const seek = barEl.querySelector('#rb-seek');
    const timeLbl = barEl.querySelector('#rb-time');
    const ppBtn = barEl.querySelector('#rb-pp');
    const spdBtn = barEl.querySelector('#rb-spd');
    const camBtn = barEl.querySelector('#rb-cam');
    const hbBtn = barEl.querySelector('#rb-hb');
    const trBtn = barEl.querySelector('#rb-tr');
    const tgtLbl = barEl.querySelector('#rb-tgt');

    if (seek && !PLAY.seeking) {
      seek.max = Math.max(1000, PLAY.durationMs);
      seek.value = Math.round(PLAY.timeMs);
    }
    if (timeLbl) timeLbl.textContent = `${fmtTime(PLAY.timeMs)} / ${fmtTime(PLAY.durationMs)}`;
    if (ppBtn) ppBtn.textContent = PLAY.paused ? '▶ Play' : '⏸ Pause';
    if (spdBtn) spdBtn.textContent = PLAY.speed + 'x';
    if (camBtn) camBtn.textContent = PLAY.camMode === 'free' ? 'Cam: Free' : PLAY.camMode === 'first' ? 'Cam: 1st POV' : 'Cam: 3rd Orbit';
    if (hbBtn) hbBtn.classList.toggle('pri', cfg.showHitboxes);
    if (trBtn) trBtn.classList.toggle('pri', cfg.showArrowTrails);

    const p = getTargetPlayer();
    if (tgtLbl) tgtLbl.textContent = PLAY.camMode === 'free' ? 'Free Cam (WASD + Drag)' : (p ? (p.playerName || `Player #${p.id}`) : 'No Player');

    if (rosterEl) {
      const list = getPlayerList();
      const teamDot = { 1: '#ff5268', 2: '#38bdf8', 3: '#4ade80' };
      rosterEl.innerHTML = `<div style="font-size:10px;color:#94a3b8;letter-spacing:.8px;margin-bottom:2px">PLAYERS (${list.length})</div>` +
        list.map((pl) => `
          <div class="pl ${pl.id === PLAY.targetId ? 'cur' : ''}" data-pid="${pl.id}">
            <span style="display:flex;align-items:center;gap:5px;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">
              <span style="width:7px;height:7px;border-radius:50%;flex-shrink:0;background:${teamDot[pl.teamId] || '#cbd5e1'}"></span>
              ${escapeHtml(pl.playerName || ('#' + pl.id))}
            </span>
            <span style="font-size:10px;opacity:.75">${pl.dead ? '✕' : Math.round((pl.health ?? 1) * 100) + '%'}</span>
          </div>
        `).join('');
      rosterEl.querySelectorAll('[data-pid]').forEach((el) => {
        el.onclick = () => {
          PLAY.targetId = Number(el.dataset.pid);
          if (PLAY.camMode === 'free') PLAY.camMode = 'third';
          PLAY.smoothPos = null;
          updateHud();
        };
      });
    }
  }

  function buildUI() {
    if (document.getElementById('n1-rep-pill')) return;
    pillEl = document.createElement('button');
    pillEl.id = 'n1-rep-pill';
    pillEl.innerHTML = `<span class="dot"></span><span class="lbl">REPLAYS</span>`;
    if (!cfg.showPill) pillEl.style.display = 'none';
    pillEl.onclick = (e) => { e.stopPropagation(); toggleLibrary(); };
    document.body.appendChild(pillEl);

    libEl = document.createElement('div');
    libEl.id = 'n1-rep-lib';
    libEl.innerHTML = `
      <div id="n1-rep-box">
        <div class="hdr">
          <span class="title">◉ N1 REPLAY STUDIO</span>
          <button class="n1-rbtn" id="rep-close">✕</button>
        </div>
        <div class="bar">
          <button class="n1-rbtn" id="rep-auto">Auto-Record: ON</button>
          <button class="n1-rbtn" id="rep-hpill">In-Match Pill: Compact</button>
          <button class="n1-rbtn pri" id="rep-save-now" style="display:none">💾 Save Current Match</button>
          <button class="n1-rbtn" id="rep-import">⬆ Import .n1replay</button>
          <input type="file" id="rep-file" accept=".n1replay,application/octet-stream" style="display:none">
        </div>
        <div class="list"></div>
        <div style="margin-top:8px;font-size:10px;color:#64748b">
          Offline browser playback (no server needed). Hotkeys: Alt+R / Ctrl+Shift+R library · Space pause · F free-cam · V 1st/3rd · ,/. POV · H hitboxes · T trails · U hide HUD.
        </div>
      </div>
    `;
    libEl.onclick = (e) => { if (e.target === libEl) toggleLibrary(false); };
    libEl.querySelector('#rep-close').onclick = () => toggleLibrary(false);
    libEl.querySelector('#rep-auto').onclick = () => { cfg.autoRecord = !cfg.autoRecord; saveCfg(); refreshList(); };
    libEl.querySelector('#rep-hpill').onclick = () => { cfg.hidePillInMatch = !cfg.hidePillInMatch; saveCfg(); updatePill(); refreshList(); };
    libEl.querySelector('#rep-save-now').onclick = () => finalizeRecording(true);
    const fileInput = libEl.querySelector('#rep-file');
    libEl.querySelector('#rep-import').onclick = () => fileInput.click();
    fileInput.onchange = async () => {
      const f = fileInput.files && fileInput.files[0]; if (!f) return;
      try {
        const ab = await f.arrayBuffer();
        const { meta, frames } = unpackReplayBlob(ab);
        const rec = Object.assign({}, meta, { id: 'imp_' + Date.now(), createdAt: Date.now(), byteSize: ab.byteLength, blob: ab });
        await dbPut(rec);
        toast('IMPORTED', rec.name);
        refreshList();
      } catch (e) { toast('IMPORT FAILED', String(e.message || e)); }
      fileInput.value = '';
    };
    document.body.appendChild(libEl);

    barEl = document.createElement('div');
    barEl.id = 'n1-rep-bar';
    barEl.innerHTML = `
      <div class="row">
        <span id="rb-tgt" style="color:#7dd3fc">Spectating</span>
        <input type="range" id="rb-seek" min="0" max="1000" value="0">
        <span id="rb-time">0:00 / 0:00</span>
      </div>
      <div class="row">
        <div style="display:flex;gap:5px;flex-wrap:wrap">
          <button class="n1-rbtn pri" id="rb-pp">⏸ Pause</button>
          <button class="n1-rbtn" id="rb-spd">1x</button>
          <button class="n1-rbtn" id="rb-prev">◀ POV</button>
          <button class="n1-rbtn" id="rb-next">POV ▶</button>
          <button class="n1-rbtn" id="rb-cam">Cam: 3rd Orbit</button>
        </div>
        <div style="display:flex;gap:5px;flex-wrap:wrap">
          <button class="n1-rbtn" id="rb-roster" title="Toggle player list">Players</button>
          <button class="n1-rbtn" id="rb-hb" title="Replay-only hitboxes (H)">Hitboxes</button>
          <button class="n1-rbtn" id="rb-tr" title="Replay-only arrow trails (T)">Trails</button>
          <button class="n1-rbtn" id="rb-hide" title="Hide replay HUD (U)">Hide UI</button>
          <button class="n1-rbtn" id="rb-lib">Library</button>
          <button class="n1-rbtn dan" id="rb-exit">Exit</button>
        </div>
      </div>
    `;
    barEl.addEventListener('pointerdown', (e) => e.stopPropagation());
    barEl.querySelector('#rb-pp').onclick = () => { PLAY.paused = !PLAY.paused; PLAY.lastTick = now(); updateHud(); };
    const SPEEDS = [0.25, 0.5, 1, 2, 4];
    barEl.querySelector('#rb-spd').onclick = () => {
      PLAY.speed = SPEEDS[(SPEEDS.indexOf(PLAY.speed) + 1) % SPEEDS.length];
      updateHud();
    };
    barEl.querySelector('#rb-prev').onclick = () => cycleTarget(-1);
    barEl.querySelector('#rb-next').onclick = () => cycleTarget(1);
    barEl.querySelector('#rb-cam').onclick = () => {
      PLAY.camMode = PLAY.camMode === 'third' ? 'first' : PLAY.camMode === 'first' ? 'free' : 'third';
      if (PLAY.camMode === 'free') {
        const mo = getMain();
        if (mo && mo.cam && mo.cam.cam) PLAY.freePos = mo.cam.cam.position.clone();
      }
      updateHud();
    };
    barEl.querySelector('#rb-roster').onclick = () => { rosterOpen = !rosterOpen; applyPlaybackHudVis(); };
    barEl.querySelector('#rb-hb').onclick = () => { cfg.showHitboxes = !cfg.showHitboxes; saveCfg(); updateHud(); };
    barEl.querySelector('#rb-tr').onclick = () => { cfg.showArrowTrails = !cfg.showArrowTrails; saveCfg(); updateHud(); };
    barEl.querySelector('#rb-hide').onclick = () => { hudHidden = true; applyPlaybackHudVis(); };
    barEl.querySelector('#rb-lib').onclick = () => toggleLibrary(true);
    barEl.querySelector('#rb-exit').onclick = () => stopReplay(true);
    const seekEl = barEl.querySelector('#rb-seek');
    seekEl.addEventListener('change', () => seekTo(Number(seekEl.value)));
    document.body.appendChild(barEl);

    unhideEl = document.createElement('button');
    unhideEl.id = 'n1-rep-unhide';
    unhideEl.textContent = '◉ Show UI';
    unhideEl.onclick = (e) => { e.stopPropagation(); hudHidden = false; applyPlaybackHudVis(); };
    document.body.appendChild(unhideEl);

    rosterEl = document.createElement('div');
    rosterEl.id = 'n1-rep-roster';
    rosterEl.addEventListener('pointerdown', (e) => e.stopPropagation());
    document.body.appendChild(rosterEl);
    updatePill();
  }

  // Camera drag / zoom / hotkeys during replay
  window.addEventListener('pointerdown', (e) => {
    if (!PLAY.active) return;
    if (e.target && e.target.closest && (e.target.closest('#n1-rep-bar') || e.target.closest('#n1-rep-lib') || e.target.closest('#n1-rep-roster') || e.target.closest('#n1-rep-pill') || e.target.closest('#n1-rep-unhide'))) return;
    PLAY.dragging = true; PLAY.lastMx = e.clientX; PLAY.lastMy = e.clientY;
  }, true);
  window.addEventListener('pointermove', (e) => {
    if (!PLAY.active || !PLAY.dragging) return;
    const dx = e.clientX - PLAY.lastMx, dy = e.clientY - PLAY.lastMy;
    PLAY.lastMx = e.clientX; PLAY.lastMy = e.clientY;
    if (PLAY.camMode === 'free') {
      PLAY.freeYaw -= dx * 0.005;
      PLAY.freePitch = clamp(PLAY.freePitch - dy * 0.005, -1.5, 1.5);
    } else if (PLAY.camMode === 'third') {
      PLAY.orbitYaw -= dx * 0.006;
      PLAY.orbitPitch = clamp(PLAY.orbitPitch + dy * 0.006, -1.2, 1.3);
    }
  }, true);
  window.addEventListener('pointerup', () => { PLAY.dragging = false; }, true);
  window.addEventListener('wheel', (e) => {
    if (!PLAY.active) return;
    if (e.target && e.target.closest && (e.target.closest('#n1-rep-lib') || e.target.closest('#n1-rep-roster'))) return;
    if (PLAY.camMode === 'third') PLAY.orbitDist = clamp(PLAY.orbitDist + e.deltaY * 0.004, 1.5, 16);
    else if (PLAY.camMode === 'free') PLAY.freeSpeed = clamp(PLAY.freeSpeed - e.deltaY * 0.015, 3, 45);
  }, { passive: true });

  window.addEventListener('keydown', (e) => {
    const tag = document.activeElement && document.activeElement.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA') return;
    if ((e.altKey && !e.ctrlKey && !e.metaKey && e.code === 'KeyR') || (e.ctrlKey && e.shiftKey && !e.altKey && e.code === 'KeyR')) {
      e.preventDefault(); toggleLibrary(); return;
    }
    if (!PLAY.active) return;
    PLAY.keys.add(e.code);
    if (PLAY.camMode === 'free' && /^(Key[WASDQE]|Space|Arrow(Up|Down|Left|Right))$/.test(e.code)) {
      e.preventDefault();
      e.stopPropagation();
    }
    if (e.code === 'Space' || e.code === 'KeyP') {
      if (PLAY.camMode !== 'free' || e.code === 'KeyP') {
        e.preventDefault(); PLAY.paused = !PLAY.paused; PLAY.lastTick = now(); updateHud();
      }
    } else if (e.code === 'KeyF') {
      e.preventDefault();
      PLAY.camMode = PLAY.camMode === 'free' ? 'third' : 'free';
      if (PLAY.camMode === 'free') { const mo = getMain(); if (mo && mo.cam && mo.cam.cam) PLAY.freePos = mo.cam.cam.position.clone(); }
      updateHud();
    } else if (e.code === 'KeyV') {
      e.preventDefault();
      PLAY.camMode = PLAY.camMode === 'first' ? 'third' : 'first';
      updateHud();
    } else if (e.code === 'Comma') { e.preventDefault(); cycleTarget(-1); }
    else if (e.code === 'Period') { e.preventDefault(); cycleTarget(1); }
    else if (e.code === 'KeyH') { e.preventDefault(); cfg.showHitboxes = !cfg.showHitboxes; saveCfg(); updateHud(); }
    else if (e.code === 'KeyT') { e.preventDefault(); cfg.showArrowTrails = !cfg.showArrowTrails; saveCfg(); updateHud(); }
    else if (e.code === 'KeyU') { e.preventDefault(); hudHidden = !hudHidden; applyPlaybackHudVis(); }
    else if (e.code === 'Escape') { e.preventDefault(); if (uiOpen) toggleLibrary(false); }
  }, true);
  window.addEventListener('keyup', (e) => { PLAY.keys.delete(e.code); }, true);

  H.whenBody(buildUI);

  (async () => {
    try {
      const url = await findThreeChunkUrl();
      if (url) THREE_MOD = pickThree(await import(url));
    } catch (e) {}
  })();
})();
