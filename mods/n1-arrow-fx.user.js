// ==UserScript==
// @name         N1 Arrow FX Studio
// @namespace    shellne.n1.arrow-fx
// @version      1.0.3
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
      letter-spacing: .8px; cursor: pointer; backdrop-filter: blur(8px);
      box-shadow: 0 4px 16px rgba(0,0,0,.45); user-select: none; -webkit-tap-highlight-color: transparent;
    }
    #n1-afx-fab.off { opacity: .55; border-color: rgba(148,163,184,.35); }
    #n1-afx-panel {
      position: fixed; right: 14px; bottom: 96px; z-index: 2147482601;
      width: min(340px, calc(100vw - 24px)); max-height: min(76vh, 580px); overflow-y: auto;
      background: rgba(10,15,28,.94); color: #e2e8f0; border: 1px solid rgba(125,211,252,.35);
      border-radius: 14px; padding: 14px; font: 500 12px/1.4 system-ui,-apple-system,sans-serif;
      box-shadow: 0 18px 48px rgba(0,0,0,.65); backdrop-filter: blur(14px); display: none;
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
