// ==UserScript==
// @name         N1 Arrow FX Studio
// @namespace    shellne.n1.arrow-fx
// @version      1.0.4
// @description  Mix-and-match custom 3D arrow core, flight trail, wall impact, and player hit/headshot effects (Flame, Sakura, Frost, Lightning, Rainbow, Starlight, Void) with custom colors and saved combo slots. Visual only, your own arrows on your own screen.
// @author       shellne
// @match        *://narrow.one/*
// @grant        none
// @run-at       document-start
// @inject-into  page
// @noframes
// @downloadURL  https://raw.githubusercontent.com/4wmb9h9g77-jpg/narrow-one-mods/main/mods/n1-arrow-fx.user.js
// @updateURL    https://raw.githubusercontent.com/4wmb9h9g77-jpg/narrow-one-mods/main/mods/n1-arrow-fx.user.js
// ==/UserScript==
// Standalone Narrow One mod by shellne. Visual only (your own arrows, your own screen only).
// Open studio with the bottom-right "ARROW FX" button, Alt+E (Mac: Option+E), or Ctrl+Shift+E.
(function __n1BootArrowFx() {
  'use strict';
  if (window.top !== window) return;

  // Stay / iOS Safari userscript managers often execute in an Isolated World.
  // Detect synchronously and re-inject once into the real page world.
  if (!window.__N1_ARROWFX_IN_PAGE__) {
    const injectPage = () => {
      const parent = document.head || document.documentElement;
      if (!parent) { document.addEventListener('DOMContentLoaded', injectPage, { once: true }); return; }
      const s = document.createElement('script');
      s.textContent = 'window.__N1_ARROWFX_IN_PAGE__=1;(' + __n1BootArrowFx.toString() + ')();';
      parent.appendChild(s);
      s.remove();
    };
    let inPage = false;
    try {
      const parent = document.head || document.documentElement;
      if (parent) {
        const probe = document.createElement('script');
        probe.textContent = 'window.__N1_ARROWFX_PROBE__=1;';
        parent.appendChild(probe);
        probe.remove();
        inPage = !!window.__N1_ARROWFX_PROBE__;
        try { delete window.__N1_ARROWFX_PROBE__; } catch (e) {}
      }
    } catch (e) {}
    if (!inPage) { injectPage(); return; }
    window.__N1_ARROWFX_IN_PAGE__ = 1;
  }

  if (window.__N1_ARROW_FX__) return;

  // ------------------------------------------------------------------
  // Shared base (reuses window.__N1HUB__ if another N1 mod already initialized it)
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
  // Config & Presets
  // ------------------------------------------------------------------
  const STORE_KEY = 'n1_arrow_fx_studio_v1';
  const IS_MOBILE = /iPhone|iPad|iPod|Android/i.test(navigator.userAgent || '');

  const CORES = [
    { id: 'vanilla', label: 'Vanilla Arrow' },
    { id: 'glow',    label: 'Plasma Glow' },
    { id: 'orb',     label: 'Starlight Orb' },
    { id: 'lance',   label: 'Crystal Lance' },
    { id: 'void',    label: 'Void Shard' },
    { id: 'bolt',    label: 'Lightning Arc' },
  ];
  const TRAILS = [
    { id: 'flame',     label: 'Flame Embers',    c1: '#ff6a1a', c2: '#ffd34a' },
    { id: 'sakura',    label: 'Sakura Petals',   c1: '#ff8ec7', c2: '#ffd9ec' },
    { id: 'frost',     label: 'Frost Crystals',  c1: '#56e8ff', c2: '#dffaff' },
    { id: 'lightning', label: 'Storm Sparks',    c1: '#55d8ff', c2: '#fff08a' },
    { id: 'rainbow',   label: 'Prism Rainbow',   c1: '#ff4d94', c2: '#38f8ff' },
    { id: 'starfall',  label: 'Starlight Spiral',c1: '#ffd452', c2: '#ffffff' },
    { id: 'void',      label: 'Shadow Vortex',   c1: '#a84cff', c2: '#ff38b8' },
    { id: 'none',      label: 'None',            c1: '#64d8ff', c2: '#ffffff' },
  ];
  const WALLS = [
    { id: 'shockwave', label: 'Shockwave Ring' },
    { id: 'flame',     label: 'Flame Burst' },
    { id: 'sakura',    label: 'Sakura Bloom' },
    { id: 'frost',     label: 'Ice Shatter' },
    { id: 'lightning', label: 'Lightning Strike' },
    { id: 'seal',      label: 'Magic Seal' },
    { id: 'void',      label: 'Void Nova' },
    { id: 'none',      label: 'None' },
  ];
  const HITS = [
    { id: 'sparks',  label: 'Classic Sparks' },
    { id: 'crown',   label: 'Solar Crown' },
    { id: 'sakura',  label: 'Sakura Scatter' },
    { id: 'frost',   label: 'Frost Nova' },
    { id: 'thunder', label: 'Sky Thunder' },
    { id: 'prism',   label: 'Prism Star' },
    { id: 'none',    label: 'None' },
  ];
  const PRESETS = [
    { name: 'Inferno',        core: 'glow',    trail: 'flame',     wall: 'flame',     hit: 'crown',   colorMode: 'auto',    c1: '#ff5511', c2: '#ffd24c' },
    { name: 'Sakura Storm',   core: 'orb',     trail: 'sakura',    wall: 'sakura',    hit: 'sakura',  colorMode: 'auto',    c1: '#ff7ec4', c2: '#ffe4f2' },
    { name: 'Cryo Frost',     core: 'lance',   trail: 'frost',     wall: 'frost',     hit: 'frost',   colorMode: 'auto',    c1: '#4ce8ff', c2: '#e8fbff' },
    { name: 'Thunder God',    core: 'bolt',    trail: 'lightning', wall: 'lightning', hit: 'thunder', colorMode: 'auto',    c1: '#56dcff', c2: '#fff082' },
    { name: 'Prism Rainbow',  core: 'orb',     trail: 'rainbow',   wall: 'shockwave', hit: 'prism',   colorMode: 'rainbow', c1: '#ff4da6', c2: '#3cf4ff' },
    { name: 'Void Eclipse',   core: 'void',    trail: 'void',      wall: 'void',      hit: 'crown',   colorMode: 'auto',    c1: '#9c4dff', c2: '#ff36b8' },
    { name: 'Celestial Gold', core: 'lance',   trail: 'starfall',  wall: 'seal',      hit: 'crown',   colorMode: 'custom',  c1: '#ffca42', c2: '#fff7d6' },
  ];

  const DEFAULTS = {
    enabled: true,
    core: 'glow',
    trail: 'sakura',
    wall: 'sakura',
    hit: 'sakura',
    colorMode: 'auto', // 'auto' | 'custom' | 'rainbow'
    c1: '#ff8ec7',
    c2: '#ffd9ec',
    intensity: IS_MOBILE ? 1 : 2, // 1=Low, 2=Med, 3=High
    hideVanillaTrail: true,
    showFab: true,
    slots: [null, null, null],
  };

  function loadCfg() {
    try {
      const raw = JSON.parse(localStorage.getItem(STORE_KEY) || '{}');
      const out = Object.assign({}, DEFAULTS, raw);
      if (!Array.isArray(out.slots) || out.slots.length !== 3) out.slots = [null, null, null];
      return out;
    } catch (e) { return Object.assign({}, DEFAULTS, { slots: [null, null, null] }); }
  }
  const cfg = loadCfg();
  function saveCfg() { try { localStorage.setItem(STORE_KEY, JSON.stringify(cfg)); } catch (e) {} }

  const AFX = (window.__N1_ARROW_FX__ = { version: '1.0.0', cfg, ready: false });
  const now = () => performance.now();
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const PI = Math.PI;

  function hexToInt(hex) {
    const m = /^#?([0-9a-f]{6})$/i.exec(String(hex || '').trim());
    return m ? parseInt(m[1], 16) : 0x64d8ff;
  }
  function hslToHex(h, s, l) {
    h = ((h % 1) + 1) % 1;
    const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
    const p = 2 * l - q;
    const hue = (t) => {
      if (t < 0) t += 1; if (t > 1) t -= 1;
      if (t < 1 / 6) return p + (q - p) * 6 * t;
      if (t < 1 / 2) return q;
      if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
      return p;
    };
    const r = Math.round(hue(h + 1 / 3) * 255);
    const g = Math.round(hue(h) * 255);
    const b = Math.round(hue(h - 1 / 3) * 255);
    return (r << 16) | (g << 8) | b;
  }
  function activeColors(timeSec) {
    if (cfg.colorMode === 'rainbow' || (cfg.colorMode === 'auto' && cfg.trail === 'rainbow')) {
      const h = (timeSec * 0.42) % 1;
      return [hslToHex(h, 0.95, 0.62), hslToHex((h + 0.18) % 1, 0.95, 0.72), true];
    }
    if (cfg.colorMode === 'custom') {
      return [hexToInt(cfg.c1), hexToInt(cfg.c2), false];
    }
    const tr = TRAILS.find((x) => x.id === cfg.trail) || TRAILS[0];
    return [hexToInt(tr.c1), hexToInt(tr.c2), false];
  }

  // ------------------------------------------------------------------
  // 1. Track ONLY our own outgoing arrow shots (type 3) and own hits (type 7)
  // ------------------------------------------------------------------
  const net = { myId: -1, ownArrow: null, ownArrowAt: 0 };
  const WSP = WebSocket.name === 'N1WS' ? Object.getPrototypeOf(WebSocket.prototype) : WebSocket.prototype;
  const origSend = WSP.send;
  WSP.send = function (data) {
    try { if (cfg.enabled) readOutgoing(data); } catch (e) {}
    return origSend.call(this, data);
  };
  function readOutgoing(data) {
    let u32 = null, buf = null;
    if (data instanceof Uint32Array) { u32 = data; buf = data.buffer; }
    else if (data instanceof ArrayBuffer) { buf = data; if (data.byteLength >= 4) u32 = new Uint32Array(data, 0, Math.floor(data.byteLength / 4)); }
    else return;
    if (!u32 || !u32.length) return;
    const type = u32[0], t = now();
    if (type === 3 && buf.byteLength === 22) {
      const u16 = new Uint16Array(buf, 0, 11);
      net.myId = u16[2];
      net.ownArrow = 'Arrow container ' + u16[3];
      net.ownArrowAt = t;
    } else if (type === 7 && u32.length >= 6) {
      if (net.myId > 0 && u32[3] !== net.myId) return;
      if (AFX.onOwnHit) AFX.onOwnHit(u32[4], u32[1], u32[5] === 2);
    }
  }

  // ------------------------------------------------------------------
  // 2. Find and load the game's bundled Three.js module
  // ------------------------------------------------------------------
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
    throw new Error('three chunk not found');
  }

  function pickThree(ns) {
    const fns = Object.values(ns).filter((v) => typeof v === 'function' && v.prototype);
    const own = (f) => fns.find((v) => Object.prototype.hasOwnProperty.call(v.prototype, f) && v.prototype[f] === true);
    const T = {
      Object3D: fns.find((v) => v.prototype.isObject3D && !Object.getPrototypeOf(v.prototype).isObject3D),
      Group: own('isGroup'),
      Mesh: own('isMesh'),
      BufferGeometry: own('isBufferGeometry'),
      BufferAttribute: fns.find((v) => Object.prototype.hasOwnProperty.call(v.prototype, 'isBufferAttribute')),
      ShaderMaterial: own('isShaderMaterial'),
      MeshBasicMaterial: own('isMeshBasicMaterial'),
      Color: own('isColor'),
      Vector3: own('isVector3'),
      Quaternion: own('isQuaternion'),
      Points: own('isPoints'),
    };
    for (const [k, v] of Object.entries(T)) if (!v) throw new Error('three class missing: ' + k);
    return T;
  }

  // ------------------------------------------------------------------
  // 3. Three.js Lightweight Particle Pool & FX Engine
  // ------------------------------------------------------------------
  function start(T) {
    const intensityScale = () => (cfg.intensity === 1 ? 0.55 : cfg.intensity === 3 ? 1.45 : 1.0);

    // Geometry builders (tiny, created once & shared)
    function sphereGeo(r, ws, hs) {
      const pos = [], idx = [];
      for (let y = 0; y <= hs; y++) {
        for (let x = 0; x <= ws; x++) {
          const u = x / ws, v = y / hs;
          pos.push(-r * Math.cos(u * PI * 2) * Math.sin(v * PI), r * Math.cos(v * PI), r * Math.sin(u * PI * 2) * Math.sin(v * PI));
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
      g.setIndex(idx); g.computeVertexNormals();
      return g;
    }
    function quadGeo() {
      const g = new T.BufferGeometry();
      g.setAttribute('position', new T.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3));
      g.setAttribute('uv', new T.BufferAttribute(new Float32Array([0, 0, 1, 0, 1, 1, 0, 1]), 2));
      g.setIndex([0, 1, 2, 0, 2, 3]);
      return g;
    }
    function crystalGeo(r, len) {
      const pos = [
        0, 0, -len,  r, 0, -len * 0.25,  0, r, -len * 0.25,  -r, 0, -len * 0.25,  0, -r, -len * 0.25,  0, 0, 0.08,
      ];
      const idx = [
        0, 1, 2, 0, 2, 3, 0, 3, 4, 0, 4, 1,
        5, 2, 1, 5, 3, 2, 5, 4, 3, 5, 1, 4,
      ];
      const g = new T.BufferGeometry();
      g.setAttribute('position', new T.BufferAttribute(new Float32Array(pos), 3));
      g.setIndex(idx); g.computeVertexNormals();
      return g;
    }
    function spikeGeo(r, h) {
      const pos = [0, h, 0, r, 0, 0, 0, 0, r, -r, 0, 0, 0, 0, -r];
      const idx = [0, 1, 2, 0, 2, 3, 0, 3, 4, 0, 4, 1];
      const g = new T.BufferGeometry();
      g.setAttribute('position', new T.BufferAttribute(new Float32Array(pos), 3));
      g.setIndex(idx); g.computeVertexNormals();
      return g;
    }
    function beamGeo() {
      const g = new T.BufferGeometry();
      const pos = [-0.5, 0, 0, 0.5, 0, 0, 0.5, 1, 0, -0.5, 1, 0, 0, 0, -0.5, 0, 0, 0.5, 0, 1, 0.5, 0, 1, -0.5];
      const uv = [0, 0, 1, 0, 1, 1, 0, 1, 0, 0, 1, 0, 1, 1, 0, 1];
      g.setAttribute('position', new T.BufferAttribute(new Float32Array(pos), 3));
      g.setAttribute('uv', new T.BufferAttribute(new Float32Array(uv), 2));
      g.setIndex([0, 1, 2, 0, 2, 3, 4, 5, 6, 4, 6, 7]);
      return g;
    }

    const G_ORB = sphereGeo(1, 12, 8);
    const G_QUAD = quadGeo();
    const G_CRYSTAL = crystalGeo(0.055, 1.05);
    const G_SPIKE = spikeGeo(0.11, 0.72);
    const G_BEAM = beamGeo();

    // Shaders
    const ORB_VS = 'varying vec3 vN; varying vec3 vV; void main(){ vec4 mv = modelViewMatrix * vec4(position, 1.0); vV = -mv.xyz; vN = normalize(normalMatrix * normal); gl_Position = projectionMatrix * mv; }';
    const ORB_FS = 'uniform vec3 uC1, uC2; uniform float uA, uDark; varying vec3 vN; varying vec3 vV; void main(){ float f = 1.0 - abs(dot(normalize(vN), normalize(vV))); vec3 bright = mix(vec3(1.0), mix(uC1, uC2, smoothstep(0.25, 0.95, f)), smoothstep(0.0, 0.45, f)) * 1.35; vec3 dark = mix(vec3(0.03, 0.0, 0.06), uC1 * 1.5, pow(f, 1.5)) + uC2 * pow(f, 3.5) * 1.6; gl_FragColor = vec4(mix(bright, dark, uDark), uA); }';
    const UV_VS = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }';
    const RING_FS = 'uniform vec3 uC1, uC2; uniform float uA, uT, uStyle; varying vec2 vUv; void main(){ vec2 p = vUv * 2.0 - 1.0; float r = length(p); if (r > 1.0) discard; float ang = atan(p.y, p.x); float a = 0.0; if (uStyle < 0.5) { float ring = exp(-pow((r - 0.82) * 14.0, 2.0)); float inner = exp(-pow((r - 0.56) * 18.0, 2.0)) * 0.45; a = ring + inner; } else { float r1 = exp(-pow((r - 0.90) * 24.0, 2.0)); float r2 = exp(-pow((r - 0.68) * 24.0, 2.0)); float petals = 0.5 + 0.5 * cos(ang * 6.0 + uT * 5.0); float star = exp(-pow((r - (0.45 + 0.22 * petals)) * 22.0, 2.0)); float spokes = pow(abs(cos(ang * 3.0 - uT * 3.0)), 18.0) * step(r, 0.90) * 0.55; a = r1 + r2 * 0.8 + star * 0.9 + spokes; } vec3 col = mix(uC1, uC2, clamp(r, 0.0, 1.0)) * 1.45; gl_FragColor = vec4(col, clamp(a, 0.0, 1.0) * uA); }';
    const BEAM_FS = 'uniform vec3 uC; uniform float uA; varying vec2 vUv; void main(){ float x = abs(vUv.x - 0.5) * 2.0; float core = exp(-x * x * 18.0); float halo = exp(-x * x * 3.0) * 0.45; float fade = smoothstep(0.0, 0.12, vUv.y) * smoothstep(1.0, 0.18, vUv.y); gl_FragColor = vec4(mix(uC, vec3(1.0), core) * 1.5, (core + halo) * fade * uA); }';

    // Shared Points particle pool (one draw call; shapes: 0=soft dot, 1=petal/diamond, 2=star/spark)
    const PT_VS = 'attribute vec4 aCol; attribute float aSize; attribute float aShape; uniform float uScale; varying vec4 vCol; varying float vShape; void main(){ vCol = aCol; vShape = aShape; vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * mv; gl_PointSize = clamp(aSize * uScale / max(0.08, -mv.z), 2.0 * step(0.01, aCol.a), 26.0); }';
    const PT_FS = 'varying vec4 vCol; varying float vShape; void main(){ vec2 p = gl_PointCoord - 0.5; float a = 0.0; if (vShape < 0.5) { float d = length(p); a = smoothstep(0.5, 0.12, d); } else if (vShape < 1.5) { vec2 q = vec2(p.x * 1.35, p.y); float d = length(q) + 0.12 * sin(atan(q.y, q.x) * 2.0); a = smoothstep(0.46, 0.16, d); } else { float crossS = max(exp(-abs(p.x) * 18.0) * exp(-abs(p.y) * 5.0), exp(-abs(p.y) * 18.0) * exp(-abs(p.x) * 5.0)); float d = smoothstep(0.45, 0.0, length(p)); a = clamp(crossS + d * 0.7, 0.0, 1.0); } a *= vCol.a; if (a < 0.01) discard; gl_FragColor = vec4(vCol.rgb * (1.2 + 0.5 * a), a); }';

    let POOL = null;
    function getPool(scene) {
      if (POOL) { if (POOL.pts.parent !== scene) scene.add(POOL.pts); return POOL; }
      const N = IS_MOBILE ? 480 : 760;
      const pos = new Float32Array(N * 3), col = new Float32Array(N * 4), size = new Float32Array(N), shape = new Float32Array(N);
      const vel = new Float32Array(N * 3), life = new Float32Array(N), age = new Float32Array(N), grav = new Float32Array(N), drag = new Float32Array(N), base = new Float32Array(N * 4), sz0 = new Float32Array(N);
      const g = new T.BufferGeometry();
      g.setAttribute('position', new T.BufferAttribute(pos, 3));
      g.setAttribute('aCol', new T.BufferAttribute(col, 4));
      g.setAttribute('aSize', new T.BufferAttribute(size, 1));
      g.setAttribute('aShape', new T.BufferAttribute(shape, 1));
      const m = new T.ShaderMaterial({ vertexShader: PT_VS, fragmentShader: PT_FS, uniforms: { uScale: { value: 980 } }, transparent: true, depthWrite: false, blending: 2 });
      const pts = new T.Points(g, m);
      pts.frustumCulled = false; pts.name = 'AFX particle pool'; pts.renderOrder = 11;
      scene.add(pts);
      let head = 0, alive = false;
      POOL = {
        pts,
        emit(x, y, z, vx, vy, vz, c, a, s, l, sh, gr, dr) {
          const i = head; head = (head + 1) % N;
          pos[i * 3] = x; pos[i * 3 + 1] = y; pos[i * 3 + 2] = z;
          vel[i * 3] = vx; vel[i * 3 + 1] = vy; vel[i * 3 + 2] = vz;
          base[i * 4] = c.r; base[i * 4 + 1] = c.g; base[i * 4 + 2] = c.b; base[i * 4 + 3] = a;
          sz0[i] = s; life[i] = l; age[i] = 0; shape[i] = sh || 0; grav[i] = gr || 0; drag[i] = dr || 1.2;
          alive = true;
        },
        update(dt) {
          if (!alive) return;
          let any = 0;
          for (let i = 0; i < N; i++) {
            const L = life[i]; if (!L) continue;
            age[i] += dt;
            if (age[i] >= L) { life[i] = 0; col[i * 4 + 3] = 0; size[i] = 0; continue; }
            any = 1;
            const k = age[i] / L, fade = 1 - k;
            const d = Math.max(0, 1 - drag[i] * dt);
            vel[i * 3] *= d; vel[i * 3 + 1] = vel[i * 3 + 1] * d + grav[i] * dt; vel[i * 3 + 2] *= d;
            if (shape[i] > 0.5 && shape[i] < 1.5) {
              // Gentle petal flutter
              pos[i * 3] += Math.sin(age[i] * 7 + i) * 0.45 * dt;
              pos[i * 3 + 2] += Math.cos(age[i] * 6 + i) * 0.45 * dt;
            }
            pos[i * 3] += vel[i * 3] * dt;
            pos[i * 3 + 1] += vel[i * 3 + 1] * dt;
            pos[i * 3 + 2] += vel[i * 3 + 2] * dt;
            col[i * 4] = base[i * 4]; col[i * 4 + 1] = base[i * 4 + 1]; col[i * 4 + 2] = base[i * 4 + 2];
            col[i * 4 + 3] = base[i * 4 + 3] * fade * fade;
            size[i] = sz0[i] * (0.45 + 0.55 * fade);
          }
          g.attributes.position.needsUpdate = true;
          g.attributes.aCol.needsUpdate = true;
          g.attributes.aSize.needsUpdate = true;
          g.attributes.aShape.needsUpdate = true;
          alive = !!any;
        },
      };
      return POOL;
    }

    // Active temporary impact/hit effects
    const FX_LIST = new Set();
    const tmpC1 = new T.Color(), tmpC2 = new T.Color(), tmpCW = new T.Color(0xffffff);
    const UP = new T.Vector3(0, 1, 0), FWD = new T.Vector3(0, 0, 1);

    function makeBoltStrip(scene, colInt, width, segs) {
      const S = segs || 10;
      const pos = new Float32Array((S + 1) * 4 * 3), uv = new Float32Array((S + 1) * 4 * 2), idx = [];
      for (let s = 0; s <= S; s++) {
        const t = s / S;
        uv.set([0, t, 1, t, 0, t, 1, t], s * 8);
        if (s < S) {
          const b = s * 4;
          idx.push(b, b + 1, b + 5, b, b + 5, b + 4, b + 2, b + 3, b + 7, b + 2, b + 7, b + 6);
        }
      }
      const g = new T.BufferGeometry();
      g.setAttribute('position', new T.BufferAttribute(pos, 3));
      g.setAttribute('uv', new T.BufferAttribute(uv, 2));
      g.setIndex(idx);
      const m = new T.ShaderMaterial({ vertexShader: UV_VS, fragmentShader: BEAM_FS, uniforms: { uC: { value: new T.Color(colInt) }, uA: { value: 1 } }, transparent: true, depthWrite: false, blending: 2, side: 2 });
      const o = new T.Mesh(g, m); o.frustumCulled = false; o.renderOrder = 13; o.name = 'AFX bolt';
      scene.add(o);
      const pts = []; for (let s = 0; s <= S; s++) pts.push(new T.Vector3());
      return {
        o, m,
        set(a, b, jag) {
          for (let s = 0; s <= S; s++) {
            const t = s / S, env = Math.sin(t * PI);
            pts[s].lerpVectors(a, b, t);
            if (s && s < S) {
              pts[s].x += (Math.random() - 0.5) * jag * env;
              pts[s].y += (Math.random() - 0.5) * jag * 0.4 * env;
              pts[s].z += (Math.random() - 0.5) * jag * env;
            }
            const p = pts[s];
            pos.set([p.x - width, p.y, p.z, p.x + width, p.y, p.z, p.x, p.y, p.z - width, p.x, p.y, p.z + width], s * 12);
          }
          g.attributes.position.needsUpdate = true;
          o.updateMatrixWorld(true);
        },
        dispose() { if (o.parent) o.parent.remove(o); g.dispose(); m.dispose(); },
      };
    }

    function spawnWallImpact(scene, pos, dir) {
      const style = cfg.wall;
      if (!style || style === 'none') return;
      const tSec = now() / 1000;
      const [c1i, c2i, isRainbow] = activeColors(tSec);
      const C1 = new T.Color(c1i), C2 = new T.Color(c2i);
      const pool = getPool(scene);
      const scale = intensityScale();
      const root = new T.Group(); root.name = 'AFX wall'; root.position.copy(pos);
      const nrm = dir.clone().negate().normalize();
      const qFace = new T.Quaternion().setFromUnitVectors(FWD, nrm);
      scene.add(root);

      const mats = [], extras = [];
      const addM = (m) => { mats.push(m); return m; };
      const T0 = now();
      let dur = 0.65;

      // Particle burst tailored to wall style
      const burstCount = Math.round((style === 'sakura' ? 32 : style === 'flame' ? 28 : 22) * scale);
      if (pool) {
        for (let i = 0; i < burstCount; i++) {
          const rx = (Math.random() - 0.5) * 2, ry = (Math.random() - 0.5) * 2, rz = (Math.random() - 0.5) * 2;
          const v = (1.5 + Math.random() * 4.2) * (style === 'sakura' ? 0.75 : 1);
          const col = isRainbow ? tmpC1.setHex(hslToHex((tSec * 0.4 + i / burstCount) % 1, 0.95, 0.62)) : (i % 2 ? C1 : C2);
          const sh = style === 'sakura' ? 1 : (style === 'lightning' || style === 'frost') ? 2 : 0;
          const gr = style === 'flame' ? 3.5 : style === 'sakura' ? -1.4 : style === 'void' ? 0 : -4.8;
          pool.emit(pos.x, pos.y, pos.z, nrm.x * v * 0.5 + rx * v, nrm.y * v * 0.5 + ry * v + (style === 'flame' ? 1.8 : 0.6), nrm.z * v * 0.5 + rz * v, col, 0.95, (style === 'sakura' ? 0.085 : 0.07) * scale, 0.45 + Math.random() * 0.45, sh, gr, style === 'sakura' ? 2.4 : 1.5);
        }
      }

      if (style === 'shockwave' || style === 'seal' || style === 'sakura' || style === 'void') {
        dur = style === 'seal' ? 1.05 : style === 'void' ? 0.85 : 0.65;
        const rm = addM(new T.ShaderMaterial({ vertexShader: UV_VS, fragmentShader: RING_FS, uniforms: { uC1: { value: C1 }, uC2: { value: C2 }, uA: { value: 1 }, uT: { value: 0 }, uStyle: { value: style === 'seal' ? 1 : 0 } }, transparent: true, depthWrite: false, blending: 2, side: 2 }));
        const ring = new T.Mesh(G_QUAD, rm);
        ring.quaternion.copy(qFace);
        ring.position.addScaledVector(nrm, 0.06);
        ring.frustumCulled = false; ring.renderOrder = 12;
        root.add(ring);

        let coreOrb = null, coreM = null;
        if (style === 'void') {
          coreM = addM(new T.ShaderMaterial({ vertexShader: ORB_VS, fragmentShader: ORB_FS, uniforms: { uC1: { value: C1 }, uC2: { value: C2 }, uA: { value: 1 }, uDark: { value: 1 } }, transparent: true, depthWrite: false }));
          coreOrb = new T.Mesh(G_ORB, coreM); coreOrb.frustumCulled = false; coreOrb.renderOrder = 13;
          root.add(coreOrb);
        }
        FX_LIST.add({
          update(dt) {
            const el = (now() - T0) / 1000, k = el / dur;
            if (k >= 1) return false;
            rm.uniforms.uT.value = el;
            rm.uniforms.uA.value = Math.pow(1 - k, 1.35);
            const r = (style === 'seal' ? 0.45 + Math.min(1, el / 0.18) * 0.95 : 0.2 + k * 1.45) * (0.8 + 0.25 * scale);
            ring.scale.setScalar(r);
            if (style === 'seal') ring.rotateZ(dt * 2.2);
            if (coreOrb) {
              const s = k < 0.45 ? (1 - k / 0.45) * 0.48 + 0.06 : (k - 0.45) * 1.5;
              coreOrb.scale.setScalar(s);
              coreM.uniforms.uA.value = 1 - k;
            }
            root.updateMatrixWorld(true);
            return true;
          },
          dispose() { if (root.parent) root.parent.remove(root); mats.forEach((m) => m.dispose()); },
        });
      } else if (style === 'flame') {
        dur = 0.7;
        const fm = addM(new T.ShaderMaterial({ vertexShader: ORB_VS, fragmentShader: ORB_FS, uniforms: { uC1: { value: C1 }, uC2: { value: C2 }, uA: { value: 0.95 }, uDark: { value: 0 } }, transparent: true, depthWrite: false, blending: 2 }));
        const orb = new T.Mesh(G_ORB, fm); orb.frustumCulled = false; orb.renderOrder = 12;
        const bm = addM(new T.ShaderMaterial({ vertexShader: UV_VS, fragmentShader: BEAM_FS, uniforms: { uC: { value: C1 }, uA: { value: 0.85 } }, transparent: true, depthWrite: false, blending: 2, side: 2 }));
        const pillar = new T.Mesh(G_BEAM, bm); pillar.frustumCulled = false; pillar.renderOrder = 12;
        root.add(orb, pillar);
        FX_LIST.add({
          update() {
            const el = (now() - T0) / 1000, k = el / dur;
            if (k >= 1) return false;
            const s = (0.18 + Math.sin(Math.min(1, k * 1.5) * PI * 0.5) * 0.65) * (0.85 + 0.2 * scale);
            orb.scale.set(s, s * 1.15, s);
            fm.uniforms.uA.value = Math.pow(1 - k, 1.5);
            pillar.scale.set(0.45 * (1 - k * 0.5), 1.85 * Math.sin(k * PI) * scale, 0.45 * (1 - k * 0.5));
            bm.uniforms.uA.value = (1 - k) * 0.85;
            root.updateMatrixWorld(true);
            return true;
          },
          dispose() { if (root.parent) root.parent.remove(root); mats.forEach((m) => m.dispose()); },
        });
      } else if (style === 'frost') {
        dur = 0.9;
        const sm = addM(new T.ShaderMaterial({ vertexShader: ORB_VS, fragmentShader: ORB_FS, uniforms: { uC1: { value: C1 }, uC2: { value: C2 }, uA: { value: 0.95 }, uDark: { value: 0 } }, transparent: true, depthWrite: false, blending: 2 }));
        const spikes = [];
        for (let i = 0; i < 6; i++) {
          const sp = new T.Mesh(G_SPIKE, sm);
          const a = (i / 6) * PI * 2 + Math.random() * 0.3;
          sp.rotation.set(Math.cos(a) * 0.65, a, Math.sin(a) * 0.65);
          sp.frustumCulled = false; sp.renderOrder = 12;
          root.add(sp); spikes.push(sp);
        }
        FX_LIST.add({
          update() {
            const el = (now() - T0) / 1000, k = el / dur;
            if (k >= 1) return false;
            const pop = Math.min(1, el / 0.08);
            const fade = k > 0.6 ? 1 - (k - 0.6) / 0.4 : 1;
            sm.uniforms.uA.value = fade * 0.92;
            for (let i = 0; i < spikes.length; i++) spikes[i].scale.setScalar(pop * (0.75 + 0.3 * (i % 2)) * (0.85 + 0.2 * scale));
            root.updateMatrixWorld(true);
            return true;
          },
          dispose() { if (root.parent) root.parent.remove(root); mats.forEach((m) => m.dispose()); },
        });
      } else if (style === 'lightning') {
        dur = 0.55;
        const b1 = makeBoltStrip(scene, c1i, 0.032, 10);
        const b2 = makeBoltStrip(scene, c2i, 0.02, 8);
        extras.push(b1, b2);
        const top = pos.clone().add(new T.Vector3((Math.random() - 0.5) * 1.4, 3.6 + Math.random() * 1.8, (Math.random() - 0.5) * 1.4));
        const side = pos.clone().add(new T.Vector3((Math.random() - 0.5) * 2.2, 1.5, (Math.random() - 0.5) * 2.2));
        let nextStrike = 0;
        FX_LIST.add({
          update() {
            const el = (now() - T0) / 1000, k = el / dur;
            if (k >= 1) return false;
            if (el >= nextStrike) { nextStrike = el + 0.055; b1.set(pos, top, 0.75); b2.set(pos, side, 0.5); }
            const a = (1 - k) * (0.65 + 0.35 * Math.random());
            b1.m.uniforms.uA.value = a; b2.m.uniforms.uA.value = a * 0.85;
            return true;
          },
          dispose() { if (root.parent) root.parent.remove(root); extras.forEach((x) => x.dispose()); },
        });
      }
    }

    function spawnHitBurst(scene, pos, head) {
      const style = cfg.hit;
      if (!style || style === 'none') return;
      const tSec = now() / 1000;
      const [c1i, c2i, isRainbow] = activeColors(tSec);
      const C1 = new T.Color(head ? 0xffd84d : c1i);
      const C2 = new T.Color(head ? 0xffffff : c2i);
      const pool = getPool(scene);
      const scale = intensityScale() * (head ? 1.3 : 1.0);
      const root = new T.Group(); root.name = 'AFX hit'; root.position.copy(pos);
      scene.add(root);

      const mats = [], extras = [];
      const addM = (m) => { mats.push(m); return m; };
      const T0 = now();
      const dur = head ? 0.78 : 0.58;

      if (pool) {
        const cnt = Math.round((style === 'sakura' ? 36 : 26) * scale);
        for (let i = 0; i < cnt; i++) {
          const u = Math.random() * 2 - 1, a = Math.random() * PI * 2, q = Math.sqrt(1 - u * u);
          const v = (2.2 + Math.random() * 5.2) * (style === 'sakura' ? 0.75 : 1);
          const col = (style === 'prism' || isRainbow) ? tmpC1.setHex(hslToHex((tSec * 0.5 + i / cnt) % 1, 0.96, 0.64)) : (i % 3 ? C1 : C2);
          const sh = style === 'sakura' ? 1 : (style === 'prism' || style === 'thunder' || style === 'frost') ? 2 : 0;
          pool.emit(pos.x, pos.y, pos.z, q * Math.cos(a) * v, u * v + 0.6, q * Math.sin(a) * v, col, 1, 0.085 * scale, 0.42 + Math.random() * 0.35, sh, style === 'sakura' ? -1.2 : -3.5, 1.8);
        }
      }

      if (style === 'crown' || style === 'frost' || style === 'prism' || style === 'sparks' || style === 'sakura') {
        const rm = addM(new T.ShaderMaterial({ vertexShader: UV_VS, fragmentShader: RING_FS, uniforms: { uC1: { value: C1 }, uC2: { value: C2 }, uA: { value: 1 }, uT: { value: 0 }, uStyle: { value: (style === 'crown' || style === 'prism') ? 1 : 0 } }, transparent: true, depthWrite: false, blending: 2, side: 2 }));
        const ring = new T.Mesh(G_QUAD, rm); ring.frustumCulled = false; ring.renderOrder = 14;
        root.add(ring);

        let beam = null, bm = null;
        if (style === 'crown' || head) {
          bm = addM(new T.ShaderMaterial({ vertexShader: UV_VS, fragmentShader: BEAM_FS, uniforms: { uC: { value: C1 }, uA: { value: 0.9 } }, transparent: true, depthWrite: false, blending: 2, side: 2 }));
          beam = new T.Mesh(G_BEAM, bm); beam.frustumCulled = false; beam.renderOrder = 13;
          beam.position.y = -0.6;
          root.add(beam);
        }
        FX_LIST.add({
          update(dt) {
            const el = (now() - T0) / 1000, k = el / dur;
            if (k >= 1) return false;
            const cam = window.capturedMo && window.capturedMo.cam && window.capturedMo.cam.cam;
            if (cam) ring.quaternion.copy(cam.quaternion);
            rm.uniforms.uT.value = el;
            rm.uniforms.uA.value = Math.pow(1 - k, 1.25);
            ring.scale.setScalar((0.35 + k * 1.4) * scale);
            if (beam) {
              beam.scale.set(0.32 * (1 - k * 0.5) * scale, (head ? 5.5 : 3.0) * Math.min(1, el / 0.1), 0.32 * (1 - k * 0.5) * scale);
              bm.uniforms.uA.value = Math.pow(1 - k, 1.4) * (head ? 1.0 : 0.7);
            }
            root.updateMatrixWorld(true);
            return true;
          },
          dispose() { if (root.parent) root.parent.remove(root); mats.forEach((m) => m.dispose()); },
        });
      } else if (style === 'thunder') {
        const b1 = makeBoltStrip(scene, head ? 0xffdf60 : c1i, 0.042, 12);
        extras.push(b1);
        const b2 = head ? makeBoltStrip(scene, 0xffffff, 0.025, 10) : null;
        if (b2) extras.push(b2);
        const sky = pos.clone().add(new T.Vector3(0, 9.0, 0));
        const sky2 = pos.clone().add(new T.Vector3((Math.random() - 0.5) * 2.5, 7.5, (Math.random() - 0.5) * 2.5));
        let nextStrike = 0;
        FX_LIST.add({
          update() {
            const el = (now() - T0) / 1000, k = el / dur;
            if (k >= 1) return false;
            if (el >= nextStrike) {
              nextStrike = el + 0.05;
              b1.set(pos, sky, 0.9);
              if (b2) b2.set(pos, sky2, 0.7);
            }
            const a = (1 - k) * (0.7 + 0.3 * Math.random());
            b1.m.uniforms.uA.value = a;
            if (b2) b2.m.uniforms.uA.value = a * 0.9;
            return true;
          },
          dispose() { if (root.parent) root.parent.remove(root); extras.forEach((x) => x.dispose()); },
        });
      }
    }

    // Track live own arrows
    const LIVE = new Map();
    const ownIds = new Set();
    const hitAtMap = new Map();

    function gameArrow(aid, o) {
      try {
        const g = window.capturedMo && window.capturedMo.gameManager && window.capturedMo.gameManager.activeGame;
        const am = g && g.arrowManager, me = g && g.getMyPlayer && g.getMyPlayer();
        if (!am || !me || !am.getArrowById) return null;
        const a = am.getArrowById(me.id, Number(aid)) || am.getArrowById(me.id, aid);
        return a && (!o || a.obj === o) ? a : null;
      } catch (e) { return null; }
    }

    AFX.onOwnHit = (arrowId, _targetId, head) => {
      if (!cfg.enabled) return;
      const rec = LIVE.get(String(arrowId));
      if (!rec || rec.done || !rec.scene) return;
      rec.done = true;
      hitAtMap.set(String(arrowId), now());
      try { spawnHitBurst(rec.scene, rec.cur.clone(), head); } catch (e) {}
    };

    function decorateArrow(o, aid) {
      if (o.__afxDone || !cfg.enabled) return;
      // Avoid fighting SF Arsenal's own projectile replacement if SF Arsenal already decorated this arrow
      if (o.__sfOwn) return;
      o.__afxDone = true;

      const coreStyle = cfg.core;
      const trailStyle = cfg.trail;
      const tSec = now() / 1000;
      const [c1i, c2i, isRainbow] = activeColors(tSec);
      const C1 = new T.Color(c1i), C2 = new T.Color(c2i);

      const coreMats = [];
      let coreMesh = null, boltZap = null, zapPos = null, zapGeo = null, zapM = null;
      const hideOrig = coreStyle !== 'vanilla' && coreStyle !== 'bolt';
      if (hideOrig) {
        for (const c of o.children) if (!(c.name || '').startsWith('AFX ')) c.visible = false;
      }

      // Build lightweight arrow core
      const anchor = new T.Group(); anchor.name = 'AFX anchor';
      o.add(anchor);
      if (coreStyle === 'glow' || coreStyle === 'orb' || coreStyle === 'void') {
        const om = new T.ShaderMaterial({ vertexShader: ORB_VS, fragmentShader: ORB_FS, uniforms: { uC1: { value: C1.clone() }, uC2: { value: C2.clone() }, uA: { value: 1 }, uDark: { value: coreStyle === 'void' ? 1 : 0 } }, transparent: true, depthWrite: false, blending: coreStyle === 'void' ? 1 : 2 });
        coreMats.push(om);
        coreMesh = new T.Mesh(G_ORB, om); coreMesh.name = 'AFX core';
        if (coreStyle === 'glow') { coreMesh.scale.set(0.055, 0.055, 0.45); coreMesh.position.z = -0.62; }
        else { coreMesh.scale.setScalar(0.1); coreMesh.position.z = -0.82; }
        coreMesh.frustumCulled = false; coreMesh.renderOrder = 11;
        anchor.add(coreMesh);
      } else if (coreStyle === 'lance') {
        const lm = new T.ShaderMaterial({ vertexShader: ORB_VS, fragmentShader: ORB_FS, uniforms: { uC1: { value: C1.clone() }, uC2: { value: C2.clone() }, uA: { value: 0.96 }, uDark: { value: 0 } }, transparent: true, depthWrite: false, blending: 2 });
        coreMats.push(lm);
        coreMesh = new T.Mesh(G_CRYSTAL, lm); coreMesh.name = 'AFX lance';
        coreMesh.frustumCulled = false; coreMesh.renderOrder = 11;
        anchor.add(coreMesh);
      } else if (coreStyle === 'bolt') {
        const S = 8;
        zapPos = new Float32Array((S + 1) * 4 * 3);
        const uv = new Float32Array((S + 1) * 4 * 2), idx = [];
        for (let s = 0; s <= S; s++) {
          const t = s / S; uv.set([0, t, 1, t, 0, t, 1, t], s * 8);
          if (s < S) { const b = s * 4; idx.push(b, b + 1, b + 5, b, b + 5, b + 4, b + 2, b + 3, b + 7, b + 2, b + 7, b + 6); }
        }
        zapGeo = new T.BufferGeometry();
        zapGeo.setAttribute('position', new T.BufferAttribute(zapPos, 3));
        zapGeo.setAttribute('uv', new T.BufferAttribute(uv, 2));
        zapGeo.setIndex(idx);
        zapM = new T.ShaderMaterial({ vertexShader: UV_VS, fragmentShader: BEAM_FS, uniforms: { uC: { value: C1.clone() }, uA: { value: 1 } }, transparent: true, depthWrite: false, blending: 2, side: 2 });
        coreMats.push(zapM);
        boltZap = new T.Mesh(zapGeo, zapM); boltZap.name = 'AFX boltcore'; boltZap.frustumCulled = false; boltZap.renderOrder = 11;
        anchor.add(boltZap);
      }

      // Probe mesh so onBeforeRender always fires even if coreStyle === 'vanilla'
      if (!coreMesh && !boltZap) {
        const pm = new T.MeshBasicMaterial({ visible: false });
        coreMats.push(pm);
        coreMesh = new T.Mesh(G_QUAD, pm); coreMesh.name = 'AFX probe'; coreMesh.scale.setScalar(0.01); coreMesh.position.z = -0.85;
        coreMesh.frustumCulled = false;
        anchor.add(coreMesh);
      }
      const driver = coreMesh || boltZap;

      const last = new T.Vector3(), cur = new T.Vector3(), dir = new T.Vector3(0, 0, -1);
      const rec = { aid, o, cur, dir, scene: null, done: false, arrow: null, hitAt: 0 };
      LIVE.set(aid, rec);
      setTimeout(() => { if (LIVE.get(aid) === rec) LIVE.delete(aid); }, 9000);

      let first = true, still = 0, acc = 0, lastT = now(), bornAt = lastT, zapTick = 0;
      const scale = intensityScale();

      driver.onBeforeRender = function (_rr, sc) {
        if (!rec.scene && sc && sc.isScene) rec.scene = sc;
        const tN = now(), dt = Math.min(0.05, (tN - lastT) / 1000); lastT = tN;
        if (rec.hitAt) {
          const fade = Math.max(0, 1 - (tN - rec.hitAt) / 140);
          for (const m of coreMats) if (m.uniforms && m.uniforms.uA) m.uniforms.uA.value = fade;
          if (fade <= 0.01) anchor.visible = false;
          return;
        }
        anchor.getWorldPosition(cur);
        const d2 = cur.distanceToSquared(last);
        if (!first && d2 > 1e-8) dir.subVectors(cur, last).normalize();
        still = !first && d2 < 1e-6 ? still + 1 : 0;

        // Live rainbow shift on core
        if (isRainbow) {
          const [rc1, rc2] = activeColors(tN / 1000);
          for (const m of coreMats) {
            if (m.uniforms && m.uniforms.uC1) m.uniforms.uC1.value.setHex(rc1);
            if (m.uniforms && m.uniforms.uC2) m.uniforms.uC2.value.setHex(rc2);
            if (m.uniforms && m.uniforms.uC) m.uniforms.uC.value.setHex(rc1);
          }
        }
        if (boltZap && tN - zapTick > 42) {
          zapTick = tN;
          const S = 8, w = 0.024;
          for (let s = 0; s <= S; s++) {
            const u = s / S, j = (s && s < S) ? 0.065 * Math.sin(u * PI) : 0;
            const x = (Math.random() - 0.5) * j * 2, y = (Math.random() - 0.5) * j * 2, z = -1.0 + u * 1.15;
            zapPos.set([x - w, y, z, x + w, y, z, x, y - w, z, x, y + w, z], s * 12);
          }
          zapGeo.attributes.position.needsUpdate = true;
        }

        // Emit flight trail particles
        if (!first && d2 > 1e-6 && rec.scene && trailStyle !== 'none') {
          const pool = getPool(rec.scene);
          if (pool) {
            const baseRate = trailStyle === 'sakura' ? 0.55 : trailStyle === 'lightning' ? 0.75 : 0.65;
            acc += baseRate * scale * (1 + Math.min(4, Math.sqrt(d2) * 2.2));
            const n = Math.floor(acc); acc -= n;
            const [tc1, tc2] = activeColors(tN / 1000);
            tmpC1.setHex(tc1); tmpC2.setHex(tc2);
            for (let i = 0; i < n; i++) {
              const u = Math.random();
              const x = last.x + (cur.x - last.x) * u;
              const y = last.y + (cur.y - last.y) * u;
              const z = last.z + (cur.z - last.z) * u;
              const col = isRainbow ? tmpC1.setHex(hslToHex(((tN / 1000) * 0.55 + u * 0.25) % 1, 0.96, 0.64)) : (Math.random() < 0.55 ? tmpC1 : tmpC2);
              if (trailStyle === 'flame') {
                pool.emit(x, y, z, (Math.random() - 0.5) * 0.7, 0.6 + Math.random() * 1.1, (Math.random() - 0.5) * 0.7, col, 0.92, 0.065 * scale, 0.34 + Math.random() * 0.24, 0, 1.8, 1.4);
              } else if (trailStyle === 'sakura') {
                pool.emit(x + (Math.random() - 0.5) * 0.14, y + (Math.random() - 0.5) * 0.14, z + (Math.random() - 0.5) * 0.14, (Math.random() - 0.5) * 0.9, -0.3 + Math.random() * 0.5, (Math.random() - 0.5) * 0.9, col, 0.95, 0.08 * scale, 0.65 + Math.random() * 0.4, 1, -0.9, 2.2);
              } else if (trailStyle === 'frost') {
                pool.emit(x + (Math.random() - 0.5) * 0.1, y + (Math.random() - 0.5) * 0.1, z + (Math.random() - 0.5) * 0.1, (Math.random() - 0.5) * 0.5, -0.45, (Math.random() - 0.5) * 0.5, i % 3 ? col : tmpCW, 0.88, 0.065 * scale, 0.48 + Math.random() * 0.28, 2, -0.6, 1.6);
              } else if (trailStyle === 'lightning') {
                pool.emit(x + (Math.random() - 0.5) * 0.22, y + (Math.random() - 0.5) * 0.22, z + (Math.random() - 0.5) * 0.22, (Math.random() - 0.5) * 3.0, (Math.random() - 0.5) * 3.0, (Math.random() - 0.5) * 3.0, i % 2 ? col : tmpCW, 1.0, 0.055 * scale, 0.18 + Math.random() * 0.14, 2, 0, 3.0);
              } else if (trailStyle === 'rainbow') {
                pool.emit(x, y, z, (Math.random() - 0.5) * 0.6, (Math.random() - 0.5) * 0.6, (Math.random() - 0.5) * 0.6, col, 0.92, 0.072 * scale, 0.42 + Math.random() * 0.24, 0, 0, 1.5);
              } else if (trailStyle === 'starfall') {
                const ang = (tN / 1000) * 18 + i * 3.14;
                const rad = 0.13;
                pool.emit(x + Math.cos(ang) * rad, y + Math.sin(ang) * rad, z + Math.cos(ang) * rad * 0.5, 0, 0.15, 0, i % 2 ? col : tmpCW, 0.94, 0.068 * scale, 0.44 + Math.random() * 0.22, 2, -0.2, 1.0);
              } else if (trailStyle === 'void') {
                const ang = (tN / 1000) * 14 + i * 2.1;
                pool.emit(x + Math.cos(ang) * 0.12, y + Math.sin(ang) * 0.12, z, -Math.cos(ang) * 0.8, -Math.sin(ang) * 0.8, 0, col, 0.9, 0.07 * scale, 0.42 + Math.random() * 0.2, 0, 0, 1.2);
              }
            }
          }
        }
        last.copy(cur);
        first = false;

        // Fallback wall hit detection if engine arrow object isn't captured yet
        if (!rec.done && still >= 2 && tN - bornAt > 80) {
          rec.done = true; rec.hitAt = tN; hitAtMap.set(aid, tN);
          if (rec.scene) try { spawnWallImpact(rec.scene, cur.clone(), dir.clone()); } catch (e) {}
        }
      };
    }

    // Hook Object3D.prototype.add to catch our own arrows & trails
    const O = T.Object3D.prototype;
    const origAdd = O.add;
    O.add = function (...objs) {
      const r = origAdd.apply(this, objs);
      if (!cfg.enabled) return r;
      for (const o of objs) {
        if (!o || typeof o.name !== 'string') continue;
        if (o.name.startsWith('Arrow trail ') && ownIds.has(o.name.slice(12))) {
          if (cfg.hideVanillaTrail) {
            o.visible = false;
            o.onBeforeRender = function () { if (cfg.enabled && cfg.hideVanillaTrail) this.visible = false; };
          }
          continue;
        }
        if (o.name.startsWith('Arrow container ')) {
          const aid = o.name.slice(16);
          if (net.ownArrow === o.name && now() - net.ownArrowAt < 250) {
            net.ownArrow = null;
            ownIds.add(aid);
            if (ownIds.size > 64) ownIds.delete(ownIds.values().next().value);
            try { decorateArrow(o, aid); } catch (e) {}
          } else {
            Promise.resolve().then(() => {
              if (o.__afxDone || !cfg.enabled) return;
              const ga = gameArrow(aid, o);
              if (ga && ga.shotBy && ga.shotBy.hasOwnership) {
                ownIds.add(aid);
                if (ownIds.size > 64) ownIds.delete(ownIds.values().next().value);
                try { decorateArrow(o, aid); } catch (e) {}
              }
            });
          }
        }
      }
      return r;
    };

    // Per-frame update for particles, wall impacts, and exact engine hit detection
    let lastFrame = now();
    H.onFrame(() => {
      const tN = now(), dt = Math.min(0.05, (tN - lastFrame) / 1000); lastFrame = tN;
      if (POOL) POOL.update(dt);
      for (const [aid, rec] of LIVE) {
        if (rec.done) continue;
        const a = rec.arrow || (rec.arrow = gameArrow(aid, rec.o));
        if (!a || !a.didHitWorld) continue;
        rec.done = true; rec.hitAt = tN; hitAtMap.set(aid, tN);
        const d = (a.lookDirection ? a.lookDirection.clone() : rec.dir.clone()).normalize();
        const p = a.obj.position.clone().addScaledVector(d, -0.15);
        const sc = rec.scene || (window.capturedMo && window.capturedMo.scene);
        if (sc) try { spawnWallImpact(sc, p, d); } catch (e) {}
      }
      for (const fx of FX_LIST) {
        let keep = false;
        try { keep = fx.update(dt); } catch (e) {}
        if (!keep) { try { fx.dispose(); } catch (e) {} FX_LIST.delete(fx); }
      }
      if ((FX_LIST.size || (POOL && POOL.pts.parent)) && window.capturedMo && window.capturedMo.renderer && window.capturedMo.renderer.renderWorthyEventHappened) {
        if (FX_LIST.size) window.capturedMo.renderer.renderWorthyEventHappened();
      }
    });

    AFX.ready = true;
    console.log('[ArrowFX] ready v' + AFX.version);
  }

  // ------------------------------------------------------------------
  // 4. Mix & Match Studio UI (Desktop + Mobile Touch Friendly)
  // ------------------------------------------------------------------
  H.style('n1-afx-css', `
    #n1-afx-fab {
      position: fixed; right: 14px; bottom: 196px; z-index: 2147482600;
      display: inline-flex; align-items: center; gap: 6px;
      padding: 7px 12px; border-radius: 999px; border: 1px solid rgba(125,211,252,.55);
      background: rgba(11,16,30,.82); color: #e0f2fe; font: 700 11px/1 system-ui,-apple-system,sans-serif;
      letter-spacing: .8px; cursor: pointer;
      box-shadow: 0 4px 16px rgba(0,0,0,.45); user-select: none; -webkit-tap-highlight-color: transparent;
    }
    #n1-afx-fab.off { opacity: .55; border-color: rgba(148,163,184,.35); }
    #n1-afx-panel {
      position: fixed; right: 14px; bottom: 96px; z-index: 2147482601;
      width: min(340px, calc(100vw - 24px)); max-height: min(76vh, 580px); overflow-y: auto;
      background: rgba(10,15,28,.94); color: #e2e8f0; border: 1px solid rgba(125,211,252,.35);
      border-radius: 14px; padding: 14px; font: 500 12px/1.4 system-ui,-apple-system,sans-serif;
      box-shadow: 0 18px 48px rgba(0,0,0,.65); display: none;
    }
    #n1-afx-panel.open { display: block; }
    #n1-afx-panel .hdr { display: flex; align-items: center; justify-content: space-between; margin-bottom: 10px; }
    #n1-afx-panel .title { font: 800 13px/1 system-ui,sans-serif; letter-spacing: 1px; color: #7dd3fc; }
    #n1-afx-panel .xbtn { background: none; border: 1px solid rgba(148,163,184,.35); color: #cbd5e1; border-radius: 7px; padding: 3px 9px; cursor: pointer; }
    #n1-afx-panel .sec { margin: 10px 0 6px; font: 700 10px/1 system-ui,sans-serif; letter-spacing: 1.1px; color: #94a3b8; text-transform: uppercase; }
    #n1-afx-panel .grid2 { display: grid; grid-template-columns: 1fr 1fr; gap: 7px; }
    #n1-afx-panel .row { display: flex; align-items: center; justify-content: space-between; gap: 8px; margin: 6px 0; }
    #n1-afx-panel select, #n1-afx-panel button.chip {
      background: rgba(30,41,59,.88); color: #f1f5f9; border: 1px solid rgba(148,163,184,.3);
      border-radius: 8px; padding: 6px 8px; font: 600 11px/1.2 system-ui,sans-serif; cursor: pointer;
    }
    #n1-afx-panel select { width: 100%; }
    #n1-afx-panel label.fld { display: flex; flex-direction: column; gap: 4px; font-size: 10px; color: #94a3b8; }
    #n1-afx-panel .chips { display: flex; flex-wrap: wrap; gap: 5px; }
    #n1-afx-panel button.chip:hover { border-color: #38bdf8; }
    #n1-afx-panel button.chip.act { background: rgba(56,189,248,.22); border-color: #38bdf8; color: #e0f2fe; }
    #n1-afx-panel .colors { display: flex; gap: 8px; align-items: center; margin-top: 6px; }
    #n1-afx-panel input[type=color] { width: 34px; height: 26px; border: none; background: none; padding: 0; cursor: pointer; }
    #n1-afx-panel .slots { display: grid; grid-template-columns: repeat(3, 1fr); gap: 6px; }
    #n1-afx-panel .slot-box { display: flex; flex-direction: column; gap: 4px; }
    #n1-afx-panel .hint { margin-top: 8px; font-size: 10px; color: #64748b; }
  `);

  const AFX_ICON = '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 2l2.4 7.2L22 12l-7.6 2.8L12 22l-2.4-7.2L2 12l7.6-2.8z"/></svg>';
  const DICE_ICON = '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="3"/><circle cx="8.5" cy="8.5" r="1.2" fill="currentColor"/><circle cx="15.5" cy="8.5" r="1.2" fill="currentColor"/><circle cx="12" cy="12" r="1.2" fill="currentColor"/><circle cx="8.5" cy="15.5" r="1.2" fill="currentColor"/><circle cx="15.5" cy="15.5" r="1.2" fill="currentColor"/></svg>';
  const CLOSE_ICON = '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>';

  let panel = null, fab = null;
  function buildUI() {
    if (document.getElementById('n1-afx-fab')) return;
    fab = document.createElement('button');
    fab.id = 'n1-afx-fab';
    fab.innerHTML = `${AFX_ICON}<span>ARROW FX</span>`;
    fab.classList.toggle('off', !cfg.enabled);
    if (!cfg.showFab) fab.style.display = 'none';
    fab.addEventListener('click', (e) => { e.stopPropagation(); togglePanel(); });
    document.body.appendChild(fab);

    panel = document.createElement('div');
    panel.id = 'n1-afx-panel';
    panel.addEventListener('pointerdown', (e) => e.stopPropagation());
    panel.addEventListener('keydown', (e) => e.stopPropagation());
    document.body.appendChild(panel);
    renderPanel();
  }

  function togglePanel(force) {
    if (!panel) return;
    const open = typeof force === 'boolean' ? force : !panel.classList.contains('open');
    panel.classList.toggle('open', open);
    if (open) renderPanel();
  }

  function optsHtml(list, cur) {
    return list.map((x) => `<option value="${x.id}"${x.id === cur ? ' selected' : ''}>${x.label}</option>`).join('');
  }

  function renderPanel() {
    if (!panel) return;
    const customVis = cfg.colorMode === 'custom' ? 'flex' : 'none';
    panel.innerHTML = `
      <div class="hdr">
        <span class="title" style="display:inline-flex;align-items:center;gap:6px">${AFX_ICON}<span>ARROW FX STUDIO</span></span>
        <div style="display:flex;gap:6px;align-items:center">
          <button class="chip ${cfg.enabled ? 'act' : ''}" id="afx-on">${cfg.enabled ? 'ON' : 'OFF'}</button>
          <button class="chip" id="afx-rand" title="Random Mix" style="display:inline-flex;align-items:center;gap:4px">${DICE_ICON}<span>Mix</span></button>
          <button class="xbtn" id="afx-x" style="display:inline-flex;align-items:center;justify-content:center">${CLOSE_ICON}</button>
        </div>
      </div>

      <div class="sec">Quick Presets</div>
      <div class="chips" id="afx-presets">
        ${PRESETS.map((p, i) => `<button class="chip" data-p="${i}">${p.name}</button>`).join('')}
      </div>

      <div class="sec">Mix &amp; Match Components</div>
      <div class="grid2">
        <label class="fld">Arrow Core
          <select id="afx-core">${optsHtml(CORES, cfg.core)}</select>
        </label>
        <label class="fld">Flight Trail
          <select id="afx-trail">${optsHtml(TRAILS, cfg.trail)}</select>
        </label>
        <label class="fld">Wall Impact
          <select id="afx-wall">${optsHtml(WALLS, cfg.wall)}</select>
        </label>
        <label class="fld">Hit / Headshot
          <select id="afx-hit">${optsHtml(HITS, cfg.hit)}</select>
        </label>
      </div>

      <div class="sec">Color &amp; Performance</div>
      <div class="chips" id="afx-cmode">
        <button class="chip ${cfg.colorMode === 'auto' ? 'act' : ''}" data-m="auto">Auto Theme</button>
        <button class="chip ${cfg.colorMode === 'custom' ? 'act' : ''}" data-m="custom">Custom Colors</button>
        <button class="chip ${cfg.colorMode === 'rainbow' ? 'act' : ''}" data-m="rainbow">Rainbow</button>
      </div>
      <div class="colors" style="display:${customVis}">
        <label style="display:flex;align-items:center;gap:5px">Primary <input type="color" id="afx-c1" value="${cfg.c1}"></label>
        <label style="display:flex;align-items:center;gap:5px">Secondary <input type="color" id="afx-c2" value="${cfg.c2}"></label>
      </div>

      <div class="row" style="margin-top:8px">
        <span>Intensity</span>
        <div class="chips" id="afx-int">
          <button class="chip ${cfg.intensity === 1 ? 'act' : ''}" data-i="1">Low</button>
          <button class="chip ${cfg.intensity === 2 ? 'act' : ''}" data-i="2">Med</button>
          <button class="chip ${cfg.intensity === 3 ? 'act' : ''}" data-i="3">High</button>
        </div>
      </div>
      <div class="row">
        <span>Hide Vanilla White Trail</span>
        <button class="chip ${cfg.hideVanillaTrail ? 'act' : ''}" id="afx-ht">${cfg.hideVanillaTrail ? 'Hidden' : 'Shown'}</button>
      </div>

      <div class="sec">Saved Combos</div>
      <div class="slots">
        ${[0, 1, 2].map((i) => {
          const s = cfg.slots[i];
          const label = s ? `${s.trail}/${s.wall}` : 'Empty';
          return `<div class="slot-box">
            <button class="chip" data-load="${i}" ${s ? '' : 'disabled style="opacity:.45"'}>Slot ${i + 1}: ${label}</button>
            <button class="chip" data-save="${i}" style="font-size:10px;padding:4px">Save</button>
          </div>`;
        }).join('')}
      </div>
      <div class="hint">Visual only (your own arrows on your screen). Hotkey: Alt+E (Mac: Option+E) or Ctrl+Shift+E.</div>
    `;

    const $ = (s) => panel.querySelector(s);
    $('#afx-x').onclick = () => togglePanel(false);
    $('#afx-on').onclick = () => { cfg.enabled = !cfg.enabled; saveCfg(); if (fab) fab.classList.toggle('off', !cfg.enabled); renderPanel(); };
    $('#afx-rand').onclick = () => {
      const pick = (arr) => arr[Math.floor(Math.random() * arr.length)].id;
      cfg.core = pick(CORES);
      cfg.trail = pick(TRAILS.filter((x) => x.id !== 'none'));
      cfg.wall = pick(WALLS.filter((x) => x.id !== 'none'));
      cfg.hit = pick(HITS.filter((x) => x.id !== 'none'));
      cfg.colorMode = Math.random() < 0.2 ? 'rainbow' : 'auto';
      saveCfg(); renderPanel();
    };
    panel.querySelectorAll('[data-p]').forEach((b) => {
      b.onclick = () => {
        const p = PRESETS[Number(b.dataset.p)];
        Object.assign(cfg, { core: p.core, trail: p.trail, wall: p.wall, hit: p.hit, colorMode: p.colorMode, c1: p.c1, c2: p.c2 });
        saveCfg(); renderPanel();
      };
    });
    $('#afx-core').onchange = (e) => { cfg.core = e.target.value; saveCfg(); };
    $('#afx-trail').onchange = (e) => { cfg.trail = e.target.value; saveCfg(); };
    $('#afx-wall').onchange = (e) => { cfg.wall = e.target.value; saveCfg(); };
    $('#afx-hit').onchange = (e) => { cfg.hit = e.target.value; saveCfg(); };
    panel.querySelectorAll('[data-m]').forEach((b) => { b.onclick = () => { cfg.colorMode = b.dataset.m; saveCfg(); renderPanel(); }; });
    const c1El = $('#afx-c1'), c2El = $('#afx-c2');
    if (c1El) c1El.oninput = (e) => { cfg.c1 = e.target.value; saveCfg(); };
    if (c2El) c2El.oninput = (e) => { cfg.c2 = e.target.value; saveCfg(); };
    panel.querySelectorAll('[data-i]').forEach((b) => { b.onclick = () => { cfg.intensity = Number(b.dataset.i); saveCfg(); renderPanel(); }; });
    $('#afx-ht').onclick = () => { cfg.hideVanillaTrail = !cfg.hideVanillaTrail; saveCfg(); renderPanel(); };
    panel.querySelectorAll('[data-save]').forEach((b) => {
      b.onclick = () => {
        const i = Number(b.dataset.save);
        cfg.slots[i] = { core: cfg.core, trail: cfg.trail, wall: cfg.wall, hit: cfg.hit, colorMode: cfg.colorMode, c1: cfg.c1, c2: cfg.c2 };
        saveCfg(); renderPanel();
      };
    });
    panel.querySelectorAll('[data-load]').forEach((b) => {
      b.onclick = () => {
        const s = cfg.slots[Number(b.dataset.load)];
        if (!s) return;
        Object.assign(cfg, s);
        saveCfg(); renderPanel();
      };
    });
  }

  // Hotkeys: Alt+E (Mac Option+E) or Ctrl+Shift+E (safe against Mac dead keys)
  window.addEventListener('keydown', (e) => {
    const tag = document.activeElement && document.activeElement.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
    if ((e.altKey && !e.ctrlKey && !e.metaKey && e.code === 'KeyE') || (e.ctrlKey && e.shiftKey && !e.altKey && e.code === 'KeyE')) {
      e.preventDefault();
      togglePanel();
    } else if (e.code === 'Escape' && panel && panel.classList.contains('open')) {
      togglePanel(false);
    }
  }, true);

  H.whenBody(buildUI);

  (async () => {
    try {
      const url = await findThreeChunkUrl();
      const ns = await import(url);
      start(pickThree(ns));
    } catch (err) {
      console.warn('[ArrowFX] failed to start', err);
    }
  })();
})();

/* === N1_SUMI_UI_THEME_v1 === */
(function(){
  try {
    var FONT_ID = 'n1-rawbrush-font-css';
    var STYLE_ID = 'n1-sumi-theme-arrow-fx';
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
        st.textContent = `#n1-afx-panel {
  background: rgba(14, 16, 21, 0.92) !important;
  color: #f4f2ec !important;
  border: 2px solid #c8a449 !important;
  border-radius: 2px !important;
  backdrop-filter: none !important;
  -webkit-backdrop-filter: none !important;
  box-shadow: inset 0 0 0 1px rgba(244, 226, 166, 0.22), 0 0 0 2px #08090c, 0 16px 42px rgba(0, 0, 0, 0.76) !important;
}
#n1-afx-panel h1, #n1-afx-panel h2, #n1-afx-panel h3, #n1-afx-panel .title, #n1-afx-panel .hdr {
  font-family: 'N1RawBrush', system-ui, sans-serif !important;
  letter-spacing: 0.05em !important;
  color: #ffffff !important;
  text-shadow: 1px 1px 0 #08090c !important;
}
#n1-afx-panel button {
  border-radius: 2px !important;
  border: 1px solid rgba(255, 255, 255, 0.26) !important;
  background: rgba(24, 27, 34, 0.92) !important;
  color: #f4f2ec !important;
  font-family: 'N1RawBrush', system-ui, sans-serif !important;
  letter-spacing: 0.04em !important;
  box-shadow: inset 0 0 0 1px rgba(0, 0, 0, 0.55) !important;
  transition: border-color .12s ease, background .12s ease, color .12s ease !important;
}
#n1-afx-panel button:hover {
  border-color: #f4e2a6 !important;
  background: rgba(200, 164, 73, 0.28) !important;
  color: #ffe370 !important;
}
#n1-afx-panel input[type='text'], #n1-afx-panel input[type='number'], #n1-afx-panel select {
  background: rgba(10, 12, 16, 0.94) !important;
  color: #52f0f0 !important;
  border: 1px solid rgba(200, 164, 73, 0.5) !important;
  border-radius: 2px !important;
}
#n1-afx-panel input[type='range'], #n1-afx-panel input[type='checkbox'] {
  accent-color: #c8a449 !important;
}
#n1-afx-fab {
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
#n1-afx-fab:hover {
  background: url(data:image/webp;base64,UklGRpIDAABXRUJQVlA4WAoAAAAQAAAAnwAAoQAAQUxQSFgBAAABgBzbdtvm9+Psnky8B+Wc1bejAj7g3Z8PYhMRjNi2jSMDAdruUH+79xf78jBiZEwhGQcxVwBIEABTlI72K7lpkYFKLEeb/BulX1AuCqf5MVsuyQwHw2EyGsbxu8joYloOIt3P549Z+fyZi+DyczErP5eleSxEgnmF7iOax8B9xOqF/R4rEZgH3Qd8x/JO5W7If8V952UrE3Ffg+5rsHqB8/DfcUnzYGEhqF7YPBqsW+YmNnq/RdB2V1uKRP/hvm423+u2aLus7DuvaB/njfaV/u+5Kv+dd/uP/m+1Gn7un82DWLdlcaftPvew8OB3rdA+rpu13+ve/d53P5Z9IAPnrebB+y6s27IWof++S2deI/jvu5fO6zbvvwr3MruYlrPI05iRCCldSIGWgFIgUfrpBnOL7p4Q1HJILYBALgaErEVqCSCz09PK55AJqhDKqCDUpXzENzEvAlZQOCAUAgAAkBEAnQEqoACiAD5JHIlEoqEKmBQCQllbrpdiBO3bXTrAfwqKyOIHL1gxxflfoPjIHvpAmn2bSWTsvX2X3mxPl1zlEzI6uZP2RJfBZYmWnjQwMKHEC6qLtJZYPIUjlJLL32AmY5jeuWjO0yKok5Dpf/18AL03AwTAC54t1s4+cmYn1PIayt4mwZwx9ypsULy5gCngWgAA/v+E/0jitCaODNiWi1IwVsn2ax46A8llXYLGA/j8ofAQes/48ie5d9OmiopMT9tACxGztO5Gb1Gx0jyHnnT9THRlpHfRGhtd37QINyF28UJOhRKFJqfdRM/LJDVRRlNsrH6/6w0zp7joRbxa71mX9drFybV/cht15DP7AO0v46Wioq+xLbX3xfjjEar6EBRa3ANlh+8AKnGJRK3sB0a9m5Im2XEksfzFckVCS9VDfoAw3FteSkJfnAIAJ6ve6KIJ9l9aINf15GnhV1rFJmn+8S3mwlzTecO2zWaEJCEzcN9Mdx+IyGtcrS9rTsadPO0fP0eJBAFLNUEuyQB1zcAKBc4P0T9WIPbRWRwWpnCT819twWD+JJkCNzPq/5iX5XLgLGgPLOVsMotVMsz3/eq355RQEx4vIP54fvSVhvwDE8HxrDhZ2TEwKC9H6Hd/JfvQkWICIlK+A1MRosdmYBtfeH+68acAj0Lz5lDJho9CfgC0CCza6b68elwMGAAAAA==) center/100% 100% no-repeat, #c8a449 !important;
  color: #12110e !important;
  border-color: #f4e2a6 !important;
  text-shadow: none !important;
}
#n1-afx-panel .afx-hdr, #n1-afx-panel > div:first-child { background: url(data:image/webp;base64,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) left center/cover no-repeat, rgba(12,14,19,.95) !important; border-bottom: 1px solid rgba(200,164,73,.5) !important; }`;
        head.appendChild(st);
      }
    };
    inject();
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', inject, { once: true });
  } catch (e) {}
})();
/* === /N1_SUMI_UI_THEME_v1 === */
