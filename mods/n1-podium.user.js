// ==UserScript==
// @name         N1 Victory Podium
// @namespace    shellne.n1.podium
// @version      1.0.2
// @description  Match end ceremony: the top three appear on a podium as holograms, are revealed one by one and dance (visual only, your screen only).
// @author       shellne
// @match        *://narrow.one/*
// @grant        none
// @run-at       document-start
// @inject-into  page
// @noframes
// @downloadURL  https://raw.githubusercontent.com/4wmb9h9g77-jpg/narrow-one-mods/main/mods/n1-podium.user.js
// @updateURL    https://raw.githubusercontent.com/4wmb9h9g77-jpg/narrow-one-mods/main/mods/n1-podium.user.js
// ==/UserScript==
// Standalone Narrow One mod by shellne. Works on its own; install as many N1 mods as you like (they share one engine hook).
// Everything runs locally in your browser.
(function __n1BootPodium() {
  'use strict';
  if (window.top !== window) return;
  if (!window.__N1_PODIUM_IN_PAGE__) {
    const injectPage = () => {
      const parent = document.head || document.documentElement;
      if (!parent) { document.addEventListener('DOMContentLoaded', injectPage, { once: true }); return; }
      const s = document.createElement('script');
      s.textContent = 'window.__N1_PODIUM_IN_PAGE__=1;(' + __n1BootPodium.toString() + ')();';
      parent.appendChild(s);
      s.remove();
    };
    let inPage = false;
    try {
      const parent = document.head || document.documentElement;
      if (parent) {
        const probe = document.createElement('script');
        probe.textContent = 'window.__N1_PODIUM_PROBE__=1;';
        parent.appendChild(probe);
        probe.remove();
        inPage = !!window.__N1_PODIUM_PROBE__;
        try { delete window.__N1_PODIUM_PROBE__; } catch (e) {}
      }
    } catch (e) {}
    if (!inPage) { injectPage(); return; }
    window.__N1_PODIUM_IN_PAGE__ = 1;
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
  // start a mod once, even if the same mod is installed twice (or the old N1 Hub is still on)
  const reg = (m) => {
    if (H.started.has(m.id)) return;
    H.started.add(m.id); H.mods.push(m);
    try { m.start(); } catch (e) { console.error('[N1] ' + (m.name || m.id) + ' failed', e); }
  };

  // ===== Victory podium =====
  (function () {
    // ===================== Victory podium ceremony =====================
    // Built only from the game's own three.js classes (T: Mesh, BufferGeometry, BufferAttribute, Group, Vector3, Quaternion,
    // ShaderMaterial, Color, Points). Everything is procedural: no textures, no external files.
    // The top three stand on a podium far above the map, first as see-through holograms nobody can recognise,
    // then revealed one by one (3rd, 2nd, 1st) and they dance. Puppets are copies of each player's own avatar mesh.
    const POD = {
      // podium slots: x, z, top height
      slots: [{ x: 0, z: 0, h: 1.1 }, { x: -2.15, z: 0.35, h: 0.75 }, { x: 2.15, z: 0.35, h: 0.5 }],
      reveal: [5.0, 3.0, 1.4],          // reveal time of 1st, 2nd, 3rd (seconds from the start)
      palette: [0xffd34a, 0xc9d6e8, 0xe08a4a], // gold, silver, bronze
    };
    // ---- geometry helpers (the game's three has no Box/Cylinder geometry classes)
    function pGeo(T, pos, idx, extra) {
      const g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(new Float32Array(pos), 3));
      if (extra) for (const k in extra) g.setAttribute(k, new T.BufferAttribute(new Float32Array(extra[k].a), extra[k].n));
      if (idx) g.setIndex(idx); g.computeVertexNormals(); return g;
    }
    // prism with n sides (flat sides), from y0 to y1; aTop = 1 on the top face
    function prismGeo(T, n, r, y0, y1, rot = 0) {
      const pos = [], top = [], idx = [];
      const ang = (i) => rot + (i / n) * Math.PI * 2;
      for (let i = 0; i < n; i++) { // sides (separate verts per face for flat normals)
        const a0 = ang(i), a1 = ang(i + 1), b = pos.length / 3;
        pos.push(Math.cos(a0) * r, y0, Math.sin(a0) * r, Math.cos(a1) * r, y0, Math.sin(a1) * r, Math.cos(a1) * r, y1, Math.sin(a1) * r, Math.cos(a0) * r, y1, Math.sin(a0) * r);
        top.push(0, 0, 0, 0); idx.push(b, b + 2, b + 1, b, b + 3, b + 2);
      }
      const c = pos.length / 3; pos.push(0, y1, 0); top.push(1);
      for (let i = 0; i <= n; i++) { const a = ang(i); pos.push(Math.cos(a) * r, y1, Math.sin(a) * r); top.push(1); }
      for (let i = 0; i < n; i++) idx.push(c, c + 2 + i, c + 1 + i);
      return pGeo(T, pos, idx, { aTop: { a: top, n: 1 } });
    }
    function discGeo(T, r, seg = 64) {
      const pos = [0, 0, 0], idx = [];
      for (let i = 0; i <= seg; i++) { const a = (i / seg) * Math.PI * 2; pos.push(Math.cos(a) * r, 0, Math.sin(a) * r); }
      for (let i = 0; i < seg; i++) idx.push(0, i + 2, i + 1);
      return pGeo(T, pos, idx);
    }
    // open cone (a light beam): apex at y = h, radius r at y = 0; aV = 0 at the bottom .. 1 at the top
    function coneGeo(T, r0, r1, h, seg = 32) {
      const pos = [], v = [], idx = [];
      for (let i = 0; i <= seg; i++) { const a = (i / seg) * Math.PI * 2; pos.push(Math.cos(a) * r0, 0, Math.sin(a) * r0, Math.cos(a) * r1, h, Math.sin(a) * r1); v.push(0, 1); }
      for (let i = 0; i < seg; i++) { const b = i * 2; idx.push(b, b + 1, b + 2, b + 1, b + 3, b + 2); }
      return pGeo(T, pos, idx, { aV: { a: v, n: 1 } });
    }
    function sphereGeo(T, r, ws = 32, hs = 16) {
      const pos = [], idx = [];
      for (let y = 0; y <= hs; y++) for (let x = 0; x <= ws; x++) { const u = x / ws, v = y / hs; pos.push(-r * Math.cos(u * Math.PI * 2) * Math.sin(v * Math.PI), r * Math.cos(v * Math.PI), r * Math.sin(u * Math.PI * 2) * Math.sin(v * Math.PI)); }
      for (let y = 0; y < hs; y++) for (let x = 0; x < ws; x++) { const a = y * (ws + 1) + x, b = a + ws + 1; idx.push(a, b, a + 1, b, b + 1, a + 1); }
      return pGeo(T, pos, idx);
    }
    function ringGeo(T, r0, r1, seg = 96) {
      const pos = [], uv = [], idx = [];
      for (let i = 0; i <= seg; i++) { const a = (i / seg) * Math.PI * 2; pos.push(Math.cos(a) * r0, 0, Math.sin(a) * r0, Math.cos(a) * r1, 0, Math.sin(a) * r1); uv.push(i / seg, 0, i / seg, 1); }
      for (let i = 0; i < seg; i++) { const b = i * 2; idx.push(b, b + 2, b + 1, b + 1, b + 2, b + 3); }
      return pGeo(T, pos, idx, { uv: { a: uv, n: 2 } });
    }

    // ---- shaders
    const P_HASH = 'float ph(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }';
    const SKY_VS = 'varying vec3 vD; void main(){ vD = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }';
    const SKY_FS = `${P_HASH} uniform float uT, uFlash; varying vec3 vD;
      void main(){ vec3 d = normalize(vD); float h = d.y;
        vec3 col = mix(vec3(0.05, 0.03, 0.10), vec3(0.01, 0.015, 0.04), smoothstep(-0.1, 0.6, h));
        col += vec3(0.35, 0.12, 0.45) * exp(-abs(h - 0.02) * 9.0) * 0.55;            // horizon glow
        col += vec3(0.05, 0.25, 0.4) * exp(-abs(h + 0.15) * 6.0) * 0.25;
        vec2 sp = vec2(atan(d.z, d.x) * 60.0, h * 60.0); vec2 cell = floor(sp); float s = ph(cell);
        float star = step(0.985, s) * smoothstep(0.35, 0.0, length(fract(sp) - 0.5)) * (0.6 + 0.4 * sin(uT * (2.0 + s * 5.0) + s * 40.0));
        col += vec3(0.9, 0.95, 1.0) * star * smoothstep(-0.05, 0.2, h);
        col += vec3(1.0, 0.85, 0.5) * uFlash * 0.35;
        gl_FragColor = vec4(col, 1.0); }`;
    const FLOOR_VS = 'varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }';
    const FLOOR_FS = `uniform float uT, uPulse; uniform vec3 uC; varying vec3 vP;
      void main(){ float r = length(vP.xz); float a = atan(vP.z, vP.x);
        float rings = smoothstep(0.03, 0.0, abs(fract(r * 1.25 - uT * 0.25) - 0.5) - 0.47);
        float spokes = smoothstep(0.02, 0.0, abs(fract(a / 6.2832 * 24.0) - 0.5) - 0.48) * step(1.6, r);
        float edge = smoothstep(0.12, 0.0, abs(r - 6.6)) + smoothstep(0.06, 0.0, abs(r - 3.4)) * 0.7;
        float fade = smoothstep(7.2, 2.0, r);
        vec3 col = vec3(0.03, 0.035, 0.06) + uC * (rings * 0.25 + spokes * 0.12) * fade + uC * edge * (0.6 + 0.4 * sin(uT * 2.0));
        col += uC * exp(-r * 0.8) * (0.15 + uPulse * 0.8);
        gl_FragColor = vec4(col, 1.0); }`;
    const PODIUM_VS = 'attribute float aTop; varying vec3 vN; varying vec3 vP; varying float vTop; void main(){ vN = normalize(normalMatrix * normal); vP = position; vTop = aTop; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }';
    const PODIUM_FS = `uniform vec3 uC; uniform float uH, uOn, uT; varying vec3 vN; varying vec3 vP; varying float vTop;
      void main(){ vec3 N = normalize(vN); float l = 0.55 + 0.45 * max(dot(N, normalize(vec3(0.3, 0.9, 0.5))), 0.0);
        vec3 base = vec3(0.07, 0.075, 0.1) * l;
        float edgeTop = smoothstep(0.035, 0.0, uH - vP.y) * (1.0 - vTop);                          // rim under the top face
        float bands = smoothstep(0.02, 0.0, abs(fract(vP.y * 4.0 - uT * 0.6) - 0.5) - 0.46) * (1.0 - vTop) * 0.35;
        float top = vTop * (0.25 + 0.15 * sin(length(vP.xz) * 18.0 - uT * 3.0));
        vec3 col = base + uC * (edgeTop * 1.6 + bands + top) * (0.35 + 0.65 * uOn);
        gl_FragColor = vec4(col, 1.0); }`;
    const BEAM_VS = 'attribute float aV; varying float vV; varying vec3 vN; varying vec3 vVw; void main(){ vV = aV; vec4 mv = modelViewMatrix * vec4(position, 1.0); vVw = -mv.xyz; vN = normalize(normalMatrix * normal); gl_Position = projectionMatrix * mv; }';
    const BEAM_FS = `uniform vec3 uC; uniform float uA, uT; varying float vV; varying vec3 vN; varying vec3 vVw;
      void main(){ float f = abs(dot(normalize(vN), normalize(vVw))); float a = pow(f, 1.5) * (1.0 - vV) * (0.75 + 0.25 * sin(vV * 30.0 - uT * 4.0)) * uA;
        gl_FragColor = vec4(uC * a, a); }`;
    const RING_VS = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }';
    const RING_FS = `uniform vec3 uC; uniform float uA, uT; varying vec2 vUv;
      void main(){ float e = smoothstep(0.0, 0.25, vUv.y) * smoothstep(1.0, 0.6, vUv.y);
        float dash = step(0.35, fract(vUv.x * 36.0 - uT * 0.5)); float a = e * (0.4 + 0.6 * dash) * uA; gl_FragColor = vec4(uC * a, a); }`;
    // avatar puppet: revealed part = the player's own colours, the rest = hologram (see-through, rim-lit, scanlines)
    const PUP_VS = 'attribute vec3 color; varying vec3 vC; varying vec3 vN; varying vec3 vVw; varying float vH; uniform float uBaseY; void main(){ vC = color; vec4 w = modelMatrix * vec4(position, 1.0); vH = w.y - uBaseY; vec4 mv = viewMatrix * w; vVw = -mv.xyz; vN = normalize(normalMatrix * normal); gl_Position = projectionMatrix * mv; }';
    const PUP_FS = `uniform float uReveal, uT, uFlash; uniform vec3 uHolo, uGlow; varying vec3 vC; varying vec3 vN; varying vec3 vVw; varying float vH;
      void main(){ vec3 N = normalize(vN), V = normalize(vVw); if (!gl_FrontFacing) N = -N; float f = 1.0 - abs(dot(N, V));
        float rev = step(vH, uReveal);
        float l = 0.7 + 0.4 * max(dot(N, normalize(vec3(0.3, 0.8, 0.6))), 0.0);
        vec3 solid = vC * l + uGlow * pow(f, 3.0) * 0.6;
        float scan = 0.55 + 0.45 * sin(vH * 140.0 - uT * 6.0);
        vec3 holo = uHolo * (0.12 + pow(f, 2.0) * 1.2) * scan;
        float edge = smoothstep(0.07, 0.0, abs(vH - uReveal)) * step(0.001, uReveal) * step(uReveal, 2.4);
        vec3 col = mix(holo, solid, rev) + uGlow * edge * 2.2 + vec3(1.0) * uFlash * 0.6;
        float a = mix(0.18 + pow(f, 2.0) * 0.7, 1.0, rev); a = max(a, edge);
        gl_FragColor = vec4(col, a); }`;
    // particles: confetti (gravity + flutter, square flakes) and firework sparks (additive), all simulated in the shader
    const PT_VS = `attribute vec3 aVel; attribute vec4 aSeed; attribute vec3 color; uniform float uT, uG, uSize, uDrag, uLife; uniform float uScale;
      varying vec3 vC; varying float vA; varying float vS;
      void main(){ float t = max(0.0, uT - aSeed.w); float d = (1.0 - exp(-uDrag * t)) / uDrag;
        vec3 p = position + aVel * d + vec3(0.0, -uG * t * t * 0.5, 0.0);
        p.x += sin(t * (3.0 + aSeed.x * 4.0) + aSeed.y * 6.28) * 0.25 * aSeed.z; p.z += cos(t * (2.5 + aSeed.y * 3.0) + aSeed.x * 6.28) * 0.25 * aSeed.z;
        vec4 mv = modelViewMatrix * vec4(p, 1.0); gl_Position = projectionMatrix * mv;
        float life = clamp(t / uLife, 0.0, 1.0); vA = step(aSeed.w, uT) * (1.0 - life * life); vC = color; vS = aSeed.x;
        gl_PointSize = uSize * uScale * (0.6 + aSeed.y * 0.8) / max(0.1, -mv.z) * (0.5 + 0.5 * abs(sin(t * 6.0 + aSeed.x * 9.0))); }`;
    const PT_FS_CONF = `varying vec3 vC; varying float vA; varying float vS; void main(){ vec2 q = gl_PointCoord - 0.5; float c = cos(vS * 6.0), s = sin(vS * 6.0); q = mat2(c, -s, s, c) * q;
      if (abs(q.x) > 0.42 || abs(q.y) > 0.22) discard; if (vA < 0.01) discard; gl_FragColor = vec4(vC, vA); }`;
    const PT_FS_SPARK = `varying vec3 vC; varying float vA; varying float vS; void main(){ float d = length(gl_PointCoord - 0.5); float a = smoothstep(0.5, 0.0, d) * vA; gl_FragColor = vec4(vC * a * 1.6, a); }`;

    function createPodium(T, opt) {
      const o = Object.assign({ quality: 1 }, opt || {});
      const root = new T.Group(); root.name = 'N1 podium';
      const mats = [], geos = [], tick = [];
      const mat = (vs, fs, u, extra) => { const m = new T.ShaderMaterial(Object.assign({ vertexShader: vs, fragmentShader: fs, uniforms: u }, extra || {})); mats.push(m); return m; };
      const add = (g, m, parent = root, ro = 0) => { geos.push(g); const x = new T.Mesh(g, m); x.frustumCulled = false; x.renderOrder = ro; parent.add(x); return x; };
      const C = (h) => new T.Color(h);
      const uT = { value: 0 };
      // backdrop dome, floor
      const sky = mat(SKY_VS, SKY_FS, { uT, uFlash: { value: 0 } }, { side: 1 });
      const skyM = add(sphereGeo(T, 45), sky, root, -10);
      const floorM = mat(FLOOR_VS, FLOOR_FS, { uT, uPulse: { value: 0 }, uC: { value: C(0x6a5cff) } });
      add(discGeo(T, 7.5), floorM);
      // podium blocks
      const slots = POD.slots.map((s, i) => {
        const g = new T.Group(); g.position.set(s.x, 0, s.z); root.add(g);
        const pm = mat(PODIUM_VS, PODIUM_FS, { uC: { value: C(POD.palette[i]) }, uH: { value: s.h }, uOn: { value: 0 }, uT });
        add(prismGeo(T, 6, 0.86, 0, s.h, Math.PI / 6), pm, g);
        // spotlight beam (from above) and halo ring
        const bm = mat(BEAM_VS, BEAM_FS, { uC: { value: C(POD.palette[i]) }, uA: { value: 0 }, uT }, { transparent: true, depthWrite: false, blending: 2, side: 2 });
        const beam = add(coneGeo(T, 0.95, 0.12, 7.5), bm, g, 5); beam.position.y = s.h;
        const rm = mat(RING_VS, RING_FS, { uC: { value: C(POD.palette[i]) }, uA: { value: 0 }, uT }, { transparent: true, depthWrite: false, blending: 2, side: 2 });
        const ring = add(ringGeo(T, 0.95, 1.12), rm, g, 6); ring.position.y = s.h + 0.02;
        return { g, s, pm, bm, rm, ring, beam, pup: null, rev: 0, on: 0 };
      });
      // crown of light above the winner + a pillar
      const crownM = mat(RING_VS, RING_FS, { uC: { value: C(0xffe28a) }, uA: { value: 0 }, uT }, { transparent: true, depthWrite: false, blending: 2, side: 2 });
      const crown = add(ringGeo(T, 0.22, 0.3, 48), crownM, slots[0].g, 8);
      const pillarM = mat(BEAM_VS, BEAM_FS, { uC: { value: C(0xffe9a8) }, uA: { value: 0 }, uT }, { transparent: true, depthWrite: false, blending: 2, side: 2 });
      const pillar = add(coneGeo(T, 0.55, 0.55, 30, 24), pillarM, slots[0].g, 4); pillar.position.y = slots[0].s.h;
      // particle systems (Points, simulated in the shader). Each burst = one Points with its own start time.
      const bursts = [];
      function makeBurst({ n, spark, size, g, drag, life, at, origin, vel, colors }) {
        if (!T.Points) return null;
        const pos = new Float32Array(n * 3), v = new Float32Array(n * 3), sd = new Float32Array(n * 4), col = new Float32Array(n * 3);
        for (let i = 0; i < n; i++) {
          pos.set(origin(i), i * 3); v.set(vel(i), i * 3);
          sd.set([Math.random(), Math.random(), Math.random(), Math.random() * (spark ? 0.05 : 0.35)], i * 4);
          const c = C(colors[i % colors.length]); col.set([c.r, c.g, c.b], i * 3);
        }
        const geo = new T.BufferGeometry(); geo.setAttribute('position', new T.BufferAttribute(pos, 3)); geo.setAttribute('aVel', new T.BufferAttribute(v, 3));
        geo.setAttribute('aSeed', new T.BufferAttribute(sd, 4)); geo.setAttribute('color', new T.BufferAttribute(col, 3)); geos.push(geo);
        const m = mat(PT_VS, spark ? PT_FS_SPARK : PT_FS_CONF, { uT: { value: -1 }, uG: { value: g }, uSize: { value: size }, uDrag: { value: drag }, uLife: { value: life }, uScale: { value: 600 } },
          spark ? { transparent: true, depthWrite: false, blending: 2 } : { transparent: true });
        const p = new T.Points(geo, m); p.frustumCulled = false; p.renderOrder = spark ? 9 : 3; p.visible = false; root.add(p);
        const b = { p, m, at, life: life + 0.5 }; bursts.push(b); return b;
      }
      const rnd = (a, b) => a + Math.random() * (b - a);
      const confettiCols = [0xffd34a, 0xff5a8a, 0x5ad0ff, 0x8a5cff, 0x6dffa8, 0xffffff];
      const Q = o.quality;
      // winner: confetti cannons from both sides + rain from above, fireworks over the stage
      makeBurst({ n: Math.round(420 * Q), size: 0.09, g: 2.2, drag: 1.6, life: 6, at: POD.reveal[0], colors: confettiCols,
        origin: (i) => [i % 2 ? -4.5 : 4.5, 0.3, -1.5], vel: (i) => [(i % 2 ? 1 : -1) * rnd(3, 7), rnd(7, 12), rnd(-1, 2.5)] });
      makeBurst({ n: Math.round(300 * Q), size: 0.09, g: 1.2, drag: 2.5, life: 7, at: POD.reveal[0] + 0.3, colors: confettiCols,
        origin: () => [rnd(-4, 4), rnd(7, 9), rnd(-2, 2)], vel: () => [rnd(-0.5, 0.5), rnd(-1, 0), rnd(-0.5, 0.5)] });
      const fw = (at, x, y, z, c1, c2, n = 160) => makeBurst({ n: Math.round(n * Q), spark: true, size: 0.16, g: 1.4, drag: 2.2, life: 1.6, at, colors: [c1, c2, 0xffffff],
        origin: () => [x, y, z], vel: () => { const u = rnd(-1, 1), a = rnd(0, 6.283), s = Math.sqrt(1 - u * u), sp = rnd(5, 7); return [s * Math.cos(a) * sp, u * sp, s * Math.sin(a) * sp]; } });
      fw(POD.reveal[0] + 0.15, 0, 7.5, -4, 0xffd34a, 0xff9a2e, 220);
      fw(POD.reveal[0] + 0.7, -4.5, 6.5, -5, 0x5ad0ff, 0x8a5cff);
      fw(POD.reveal[0] + 1.1, 4.5, 7, -5, 0xff5a8a, 0xffd34a);
      fw(POD.reveal[0] + 1.8, -2, 8.5, -6, 0x6dffa8, 0x5ad0ff);
      fw(POD.reveal[0] + 2.3, 2.5, 8, -6, 0xffd34a, 0xffffff);
      // reveal sparkles for 2nd and 3rd
      for (const k of [1, 2]) { const s = POD.slots[k]; makeBurst({ n: Math.round(90 * Q), spark: true, size: 0.1, g: -0.3, drag: 1.5, life: 1.4, at: POD.reveal[k], colors: [POD.palette[k], 0xffffff],
        origin: () => [s.x + rnd(-0.4, 0.4), s.h + rnd(0, 1.8), s.z + rnd(-0.4, 0.4)], vel: () => [rnd(-1.5, 1.5), rnd(0, 2), rnd(-1.5, 1.5)] }); }
      // repeating fireworks after the reveal (while the result list is shown)
      for (let i = 0; i < 8; i++) fw(POD.reveal[0] + 3.2 + i * 1.35 + rnd(0, 0.4), rnd(-6, 6), rnd(6.5, 9), rnd(-8, -5), confettiCols[i % 6], confettiCols[(i + 2) % 6], 130);

      let tS = 0;
      const api = {
        group: root, slots, sky, floorM,
        setPuppet(k, pup) { const sl = slots[k]; if (sl.pup) { sl.g.remove(sl.pup.root); sl.pup.dispose(); } sl.pup = pup; if (pup) { pup.root.position.set(0, sl.s.h, 0); sl.g.add(pup.root); } },
        // s = seconds since the ceremony began
        update(s, dt) {
          tS = s; uT.value = s;
          const flashAt = (t0, d) => Math.max(0, 1 - Math.abs(s - t0) / d);
          sky.uniforms.uFlash.value = flashAt(POD.reveal[0], 0.35) + flashAt(0, 0.4) * 0.6;
          floorM.uniforms.uPulse.value = Math.exp(-Math.max(0, s - POD.reveal[0]) * 2) * (s > POD.reveal[0] ? 1 : 0) + 0.15 * Math.max(0, Math.sin(s * 4.2));
          slots.forEach((sl, k) => {
            const tr = POD.reveal[k], on = s > tr ? 1 : 0;
            sl.on += (on - sl.on) * (1 - Math.exp(-dt * 5));
            sl.pm.uniforms.uOn.value = sl.on;
            sl.bm.uniforms.uA.value = sl.on * (k === 0 ? 0.55 : 0.4) * (0.85 + 0.15 * Math.sin(s * 3 + k)) + flashAt(tr, 0.3) * 0.6;
            sl.rm.uniforms.uA.value = sl.on * 0.9; sl.ring.rotation.y = s * (k % 2 ? -0.4 : 0.4); sl.ring.scale.setScalar(1 + 0.25 * flashAt(tr, 0.5));
            // the reveal sweeps up the body (0.7 s), with a flash
            const rv = Math.max(0, Math.min(1, (s - tr) / 0.7));
            if (sl.pup) { sl.pup.setReveal(rv * 2.2, flashAt(tr + 0.05, 0.25)); sl.pup.dance(k, s, rv > 0, s - tr); }
          });
          crownM.uniforms.uA.value = slots[0].on; crown.position.y = 2.05 + 0.05 * Math.sin(s * 2); crown.rotation.y = s * 1.2;
          pillarM.uniforms.uA.value = Math.max(0, 1 - Math.abs(s - POD.reveal[0] - 0.4) / 1.4) * 0.9 + slots[0].on * 0.12;
          for (const b of bursts) { const t = s - b.at; b.p.visible = t > -0.05 && t < b.life; b.m.uniforms.uT.value = t; }
          root.updateMatrixWorld(true);
        },
        // camera path (stage space): returns [pos, look, fov]
        camAt(s) {
          const k = (t0, t1, x) => { const u = Math.max(0, Math.min(1, (x - t0) / (t1 - t0))); return u * u * (3 - 2 * u); };
          const L = (a, b, u) => a.map((v, i) => v + (b[i] - v) * u);
          let p = [0, 3.4, 10.5], l = [0, 1.5, 0], f = 50;
          p = L(p, [0, 2.6, 8.2], k(0, 1.4, s));
          const s3 = POD.slots[2], s2 = POD.slots[1], s1 = POD.slots[0];
          p = L(p, [s3.x + 1.7, s3.h + 1.35, 3.7], k(1.0, 1.6, s)); l = L(l, [s3.x, s3.h + 1.0, 0], k(1.0, 1.6, s));
          p = L(p, [s2.x - 1.7, s2.h + 1.4, 3.7], k(2.6, 3.2, s)); l = L(l, [s2.x, s2.h + 1.0, 0], k(2.6, 3.2, s));
          p = L(p, [0, 0.9, 6.0], k(4.0, 4.8, s)); l = L(l, [0, s1.h + 1.3, 0], k(4.0, 4.8, s)); f += -6 * k(4.0, 4.8, s);
          // winner: slow low orbit, then the wide loop that stays while the result list is shown
          const a = Math.max(0, s - 5.0) * 0.18;
          const orb = [Math.sin(a) * 4.4, s1.h + 0.9 + 0.3 * Math.sin(a * 0.7), Math.cos(a) * 4.4];
          p = L(p, orb, k(5.0, 5.8, s)); l = L(l, [0, s1.h + 1.1, 0], k(5.0, 5.8, s));
          const b = Math.max(0, s - 7.2) * 0.09;
          p = L(p, [Math.sin(b) * 7.6, 2.7, Math.cos(b) * 7.6], k(7.2, 8.6, s)); l = L(l, [0, 1.9, 0], k(7.2, 8.6, s)); f += 2 * k(7.2, 8.6, s);
          return [p, l, f];
        },
        dispose() { for (const m of mats) m.dispose(); for (const g of geos) g.dispose(); for (const sl of slots) if (sl.pup) sl.pup.dispose(); },
      };
      return api;
    }

    // ---- puppets: a rebuilt, posable copy of a player's avatar (data from puppetData())
    // data = { bones: [{ name, parent, pos }], parts: [{ bone, p: Float32Array, c: Float32Array }] }
    function buildPuppet(T, data, holo, glow) {
      const root = new T.Group(); root.name = 'N1 puppet';
      const m = new T.ShaderMaterial({ vertexShader: PUP_VS, fragmentShader: PUP_FS, transparent: true,
        uniforms: { uReveal: { value: 0 }, uT: { value: 0 }, uFlash: { value: 0 }, uHolo: { value: new T.Color(holo) }, uGlow: { value: new T.Color(glow) }, uBaseY: { value: 0 } } });
      const B = {}, geos = [];
      for (const b of data.bones) { const g = new T.Group(); g.position.fromArray(b.pos); g.name = b.name; B[b.name] = g; }
      for (const b of data.bones) (B[b.parent] || root).add(B[b.name]);
      for (const part of data.parts) {
        const g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(part.p, 3)); g.setAttribute('color', new T.BufferAttribute(part.c, 3)); g.computeVertexNormals(); geos.push(g);
        const x = new T.Mesh(g, m); x.frustumCulled = false; x.renderOrder = 2; (B[part.bone] || root).add(x);
      }
      const V = (x, y, z) => new T.Vector3(x, y, z).normalize(), q = () => new T.Quaternion();
      const REST_R = V(-1, 0, 0), REST_L = V(1, 0, 0);
      const tmpQ = q(), tmpQ2 = q();
      // arm: dU / dF = upper / fore arm directions in the torso frame (rig: +y up, +z = facing, right = -x)
      function arm(side, dU, dF) {
        const u = B['upperArm' + side], l = B['lowerArm' + side], rest = side === 'R' ? REST_R : REST_L; if (!u || !l) return;
        u.quaternion.setFromUnitVectors(rest, dU);
        tmpQ.setFromUnitVectors(rest, dF); tmpQ2.copy(u.quaternion).invert(); l.quaternion.copy(tmpQ2.multiply(tmpQ));
        if (B['handArm' + side]) B['handArm' + side].quaternion.set(0, 0, 0, 1);
      }
      const mirror = (v) => V(-v.x, v.y, v.z);
      const set2 = (dUR, dFR, dUL, dFL) => { arm('R', dUR, dFR); arm('L', dUL || mirror(dUR), dFL || mirror(dFR)); };
      const rot = (name, x, y, z) => { const b = B[name]; if (b) b.rotation.set(x, y, z); };
      let baseY = null;
      return {
        root,
        setReveal(h, flash) { m.uniforms.uReveal.value = h; m.uniforms.uFlash.value = flash; },
        // k = rank (0 first), s = time, on = revealed, tr = time since the reveal
        dance(k, s, on, tr) {
          m.uniforms.uT.value = s;
          root.updateMatrixWorld(true); const e = root.matrixWorld.elements; m.uniforms.uBaseY.value = e[13];
          const sn = Math.sin, pi = Math.PI;
          rot('torso', 0, 0, 0); rot('head', 0, 0, 0); root.rotation.set(0, 0, 0); root.position.y = root.position.y; rot('upperLegL', 0, 0, 0); rot('upperLegR', 0, 0, 0); rot('lowerLegL', 0, 0, 0); rot('lowerLegR', 0, 0, 0);
          if (!on) {          // unknown: idle hologram, arms down, slight sway
            const b = sn(s * 2.2 + k) * 0.04;
            set2(V(-0.22, -1, 0.05), V(-0.18, -1, 0.2 + b), V(0.22, -1, 0.05), V(0.18, -1, 0.2 - b));
            rot('torso', 0.02, sn(s * 0.8 + k) * 0.1, b); rot('head', 0.05, sn(s * 0.6 + k * 2) * 0.25, 0);
            return;
          }
          const beat = s * (k === 0 ? 2.2 : 2.0);
          if (k === 0) {      // champion: pumping V, bounce, a spin every few bars
            const pump = 0.5 + 0.5 * sn(beat * pi);
            const up = V(-0.55, 0.85, 0.12), bent = V(-0.95, 0.15, 0.1);
            const dU = up.clone().lerp(bent, 1 - pump).normalize(), dF = V(-0.25, 1, 0.15).lerp(V(-0.1, 1, 0.35), 1 - pump).normalize();
            set2(dU, dF);
            const bounce = Math.abs(sn(beat * pi)) * 0.06;
            rot('torso', -0.12 + 0.05 * pump, 0, sn(beat * pi * 0.5) * 0.1); rot('head', -0.25 + 0.1 * pump, sn(beat * 0.5) * 0.2, 0);
            rot('upperLegL', -bounce * 2, 0, 0.05); rot('upperLegR', -bounce * 2, 0, -0.05); rot('lowerLegL', bounce * 4, 0, 0); rot('lowerLegR', bounce * 4, 0, 0);
            const cyc = (tr % 6), spin = cyc > 4.6 && cyc < 5.6 ? (cyc - 4.6) : 0;
            root.rotation.y = spin * pi * 2;
            if (baseY == null) baseY = root.position.y; root.position.y = baseY + bounce * 0.5;
          } else if (k === 1) { // applause: clapping in front of the chest, nodding
            const c = 0.5 + 0.5 * sn(s * 11);
            set2(V(-0.32, -0.8, 0.5), V(0.55 + 0.35 * c, 0.3, 0.75), V(0.32, -0.8, 0.5), V(-0.55 - 0.35 * c, 0.3, 0.75));
            rot('torso', 0.05 + 0.04 * sn(beat * pi), sn(s * 0.9) * 0.15, 0); rot('head', 0.12 * sn(beat * pi), sn(s * 0.9) * 0.2, 0);
          } else {            // third: big wave with one hand, the other on the hip
            const w = sn(s * 7.5);
            arm('R', V(-0.65, 0.7, 0.2), V(-0.25 + 0.45 * w, 1, 0.2));
            arm('L', V(0.7, -0.7, -0.15), V(-0.55, -0.35, 0.65));
            rot('torso', 0, 0.2, -0.08 + 0.03 * w); rot('head', 0, -0.15, 0.1 * w);
          }
        },
        dispose() { m.dispose(); for (const g of geos) g.dispose(); },
      };
    }
    // ---- DOM layer: title, name cards over the heads (projected), your own rank
    const POD_CSS = `
    #n1pod{position:fixed;inset:0;pointer-events:none;z-index:9990;font-family:Rajdhani,Orbitron,"Segoe UI",system-ui,sans-serif;color:#fff;overflow:hidden}
    #n1pod .flash{position:absolute;inset:0;background:#fff;opacity:0}
    #n1pod .ttl{position:absolute;top:5.5%;left:0;right:0;text-align:center;letter-spacing:.5em;font-weight:700;font-size:clamp(14px,1.6vw,22px);color:#cfd8ff;text-shadow:0 0 12px #6a5cff;opacity:0;transition:opacity .6s}
    #n1pod .ttl b{display:block;letter-spacing:.18em;font-size:clamp(26px,3.4vw,48px);color:#fff;margin-top:.15em;text-shadow:0 0 18px rgba(255,211,74,.6)}
    #n1pod .card{position:absolute;transform:translate(-50%,-100%);min-width:150px;padding:6px 14px 7px;background:linear-gradient(180deg,rgba(14,16,30,.82),rgba(8,9,18,.7));border:1px solid rgba(255,255,255,.14);border-radius:10px;text-align:center;opacity:0;transition:opacity .35s, transform .35s}
    #n1pod .card.on{opacity:1}
    #n1pod .card .rk{font-weight:800;font-size:13px;letter-spacing:.3em;opacity:.9}
    #n1pod .card .nm{font-weight:700;font-size:clamp(15px,1.45vw,21px);white-space:nowrap;max-width:240px;overflow:hidden;text-overflow:ellipsis}
    #n1pod .card .sc{font-size:12px;letter-spacing:.12em;opacity:.8;margin-top:1px}
    #n1pod .card .bar{height:2px;margin:4px -14px -7px;border-radius:0 0 10px 10px}
    #n1pod .card.unk .nm{letter-spacing:.3em;color:#9fb2ff;animation:n1podglitch .18s steps(2) infinite}
    #n1pod .card.me{border-color:#ffd34a;box-shadow:0 0 18px rgba(255,211,74,.45)}
    #n1pod .card .you{display:inline-block;margin-left:6px;padding:0 6px;border-radius:4px;background:#ffd34a;color:#111;font-size:11px;font-weight:800;letter-spacing:.1em;vertical-align:middle}
    #n1pod .card.first{min-width:190px}
    #n1pod .card.first .nm{font-size:clamp(18px,1.9vw,28px)}
    #n1pod.dim .card,#n1pod.dim .mine{opacity:0!important}
    html.n1-podium .notificationIconsUiContainer{opacity:0!important;transition:opacity .4s}
    #n1pod .mine{position:absolute;bottom:6%;left:50%;transform:translateX(-50%);padding:8px 20px;border-radius:12px;background:rgba(10,12,24,.78);border:1px solid rgba(255,211,74,.5);font-weight:700;letter-spacing:.12em;opacity:0;transition:opacity .5s}
    @keyframes n1podglitch{0%{transform:translateX(0)}50%{transform:translateX(1px) skewX(-6deg)}100%{transform:translateX(-1px)}}
    `;
    function createPodiumOverlay(entries, mine, title, sub) {
      const el = document.createElement('div'); el.id = 'n1pod';
      const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
      const st = document.createElement('style'); st.textContent = POD_CSS; el.appendChild(st);
      el.insertAdjacentHTML('beforeend', `<div class="ttl">${esc(sub || 'MATCH RESULTS')}<b>${esc(title || '')}</b></div><div class="flash"></div>`);
      const RK = ['1ST', '2ND', '3RD'], COL = ['#ffd34a', '#c9d6e8', '#e08a4a'];
      const cards = entries.map((e, k) => {
        if (!e) return null;
        const c = document.createElement('div'); c.className = 'card unk' + (k === 0 ? ' first' : '') + (e.isMe ? ' me' : '');
        c.innerHTML = `<div class="rk" style="color:${COL[k]}">${RK[k]}</div><div class="nm">? ? ?</div><div class="sc">&nbsp;</div><div class="bar" style="background:${e.color || COL[k]}"></div>`;
        el.appendChild(c); return { c, e, shown: false };
      });
      let mineEl = null;
      if (mine) { mineEl = document.createElement('div'); mineEl.className = 'mine'; mineEl.innerHTML = `YOUR RANK <span style="color:#ffd34a">#${mine.rank}</span> &nbsp;·&nbsp; ${mine.score} PTS &nbsp;·&nbsp; ${mine.k} / ${mine.d}`; el.appendChild(mineEl); }
      (document.body || document.documentElement).appendChild(el);
      const flash = el.querySelector('.flash'), ttl = el.querySelector('.ttl');
      return {
        // s: time, proj(k) -> [x%, y%, visible] for slot k, reveal times
        update(s, proj, reveal, dim) {
          el.classList.toggle('dim', !!dim);
          flash.style.opacity = String(Math.max(0, 1 - s / 0.35) * 0.9 + Math.max(0, 1 - Math.abs(s - reveal[0]) / 0.25) * 0.55);
          ttl.style.opacity = s > 0.3 && s < 1.25 ? '1' : '0';
          cards.forEach((it, k) => {
            if (!it) return;
            const p = proj(k); it.c.style.left = p[0] + '%'; it.c.style.top = p[1] + '%';
            it.c.classList.toggle('on', p[2] && ((s > 0.5 && s < 1.15) || s > reveal[k]));
            if (!it.shown && s > reveal[k]) {
              it.shown = true; it.c.classList.remove('unk');
              it.c.querySelector('.nm').innerHTML = esc(it.e.name) + (it.e.isMe ? '<span class="you">YOU</span>' : '');
              it.c.querySelector('.sc').textContent = `${it.e.score} PTS · ${it.e.k} / ${it.e.d}`;
            }
          });
          if (mineEl) mineEl.style.opacity = s > reveal[0] + 1.2 ? '1' : '0';
        },
        destroy() { el.remove(); },
      };
    }
    // ---- sound: drum roll, reveal hits, fanfare (WebAudio, synthesized)
    function podiumAudio() {
      let ac = null; try { ac = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { return { stop() {} }; }
      const out = ac.createDynamicsCompressor(); out.threshold.value = -16; out.ratio.value = 5; const mg = ac.createGain(); mg.gain.value = 0.5; mg.connect(out); out.connect(ac.destination);
      const len = ac.sampleRate * 2.4, ir = ac.createBuffer(2, len, ac.sampleRate);
      for (let c = 0; c < 2; c++) { const d = ir.getChannelData(c); for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3); }
      const rev = ac.createConvolver(); rev.buffer = ir; const rg = ac.createGain(); rg.gain.value = 0.35; rev.connect(rg); rg.connect(mg);
      const nb = ac.createBuffer(1, ac.sampleRate, ac.sampleRate); { const d = nb.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; }
      const T0 = ac.currentTime + 0.05;
      const env = (g, t, pk, a, d) => { g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(pk, t + a); g.gain.exponentialRampToValueAtTime(0.0001, t + a + d); };
      const send = (n, wet) => { n.connect(mg); if (wet) { const s = ac.createGain(); s.gain.value = wet; n.connect(s); s.connect(rev); } };
      const hit = (t, f0, f1, pk, d, wet = 0.4) => { const o = ac.createOscillator(), g = ac.createGain(); o.frequency.setValueAtTime(f0, T0 + t); o.frequency.exponentialRampToValueAtTime(f1, T0 + t + d); env(g, T0 + t, pk, 0.004, d); o.connect(g); send(g, wet); o.start(T0 + t); o.stop(T0 + t + d + 0.05); };
      const nz = (t, type, f, q, pk, a, d, wet = 0.3) => { const n = ac.createBufferSource(); n.buffer = nb; n.loop = true; const b = ac.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = q; const g = ac.createGain(); env(g, T0 + t, pk, a, d); n.connect(b); b.connect(g); send(g, wet); n.start(T0 + t, Math.random()); n.stop(T0 + t + a + d + 0.05); };
      const tone = (t, f, type, pk, a, h, d, wet = 0.5) => { const o = ac.createOscillator(), g = ac.createGain(), lp = ac.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = Math.min(9000, f * 6); o.type = type; o.frequency.value = f; g.gain.setValueAtTime(0.0001, T0 + t); g.gain.exponentialRampToValueAtTime(pk, T0 + t + a); g.gain.setValueAtTime(pk, T0 + t + a + h); g.gain.exponentialRampToValueAtTime(0.0001, T0 + t + a + h + d); o.connect(lp); lp.connect(g); send(g, wet); o.start(T0 + t); o.stop(T0 + t + a + h + d + 0.05); };
      // opening whoosh
      nz(0, 'bandpass', 900, 0.6, 0.25, 0.25, 0.6); hit(0.02, 120, 40, 0.5, 0.6);
      // reveals 3rd/2nd: hit + chime
      for (const [t, f] of [[1.4, 523], [3.0, 659]]) { hit(t, 150, 45, 0.55, 0.5); nz(t, 'highpass', 5000, 0.7, 0.12, 0.002, 0.25); for (const r of [1, 1.5, 2]) tone(t + 0.01, f * r, 'triangle', 0.06, 0.005, 0, 1.0, 0.8); }
      // drum roll before the winner (accelerating, crescendo)
      for (let t = 3.7; t < 4.95; ) { const u = (t - 3.7) / 1.25; nz(t, 'bandpass', 220 + u * 120, 1.2, 0.08 + u * 0.3, 0.002, 0.06, 0.2); hit(t, 180, 90, 0.08 + u * 0.18, 0.05, 0.1); t += 0.07 - u * 0.04; }
      // winner: big boom, cymbal, fanfare (bright saw chord with an arpeggio on top)
      const W = 5.0;
      hit(W, 110, 30, 0.9, 1.1, 0.3); nz(W, 'highpass', 4000, 0.5, 0.3, 0.005, 1.6, 0.6);
      const chord = [261.6, 329.6, 392, 523.3];
      for (const f of chord) { tone(W + 0.02, f, 'sawtooth', 0.045, 0.03, 0.9, 1.4, 0.6); tone(W + 0.02, f * 1.005, 'sawtooth', 0.03, 0.03, 0.9, 1.4, 0.6); }
      [523.3, 659.3, 784, 1046.5, 1318.5].forEach((f, i) => tone(W + 0.15 + i * 0.09, f, 'square', 0.03, 0.005, 0.05, 0.4, 0.7));
      tone(W + 0.75, 784, 'triangle', 0.06, 0.01, 0.3, 1.2, 0.8); tone(W + 0.75, 1046.5, 'triangle', 0.05, 0.01, 0.3, 1.2, 0.8);
      // crowd-ish cheer: many short filtered noise grains swelling then fading
      for (let i = 0; i < 70; i++) { const t = W + 0.1 + Math.random() * 3.5, u = (t - W) / 3.6; nz(t, 'bandpass', 600 + Math.random() * 1800, 2.5, 0.05 * (1 - u * 0.8), 0.03, 0.12 + Math.random() * 0.2, 0.5); }
      // fireworks pops
      for (const t of [0.15, 0.7, 1.1, 1.8, 2.3]) { nz(W + t, 'lowpass', 900, 0.7, 0.3, 0.002, 0.4, 0.6); for (let i = 0; i < 6; i++) nz(W + t + 0.25 + Math.random() * 0.5, 'highpass', 3500, 1, 0.05, 0.001, 0.03, 0.4); }
      return { stop() { try { mg.gain.setTargetAtTime(0.0001, ac.currentTime, 0.3); setTimeout(() => ac.close(), 1500); } catch (e) { /* closed */ } } };
    }
    // split a rigid-skinned avatar mesh into one part per bone (vertices stay in the bone's own space)
    function puppetDataRaw(pos, col, cs, skin, index, bones) {
      const parts = new Map(); const n = index ? index.length : pos.length / 3;
      for (let t = 0; t < n; t += 3) {
        const a = index ? index[t] : t, b = index ? index[t + 1] : t + 1, c = index ? index[t + 2] : t + 2;
        const bi = Math.round(skin[a]); if (Math.round(skin[b]) !== bi || Math.round(skin[c]) !== bi) continue;
        let P = parts.get(bi); if (!P) { P = { p: [], c: [] }; parts.set(bi, P); }
        for (const v of [a, b, c]) { P.p.push(pos[v * 3], pos[v * 3 + 1], pos[v * 3 + 2]); P.c.push(col[v * cs], col[v * cs + 1], col[v * cs + 2]); }
      }
      const out = { bones: [], parts: [] };
      bones.forEach((b) => { if (b) out.bones.push({ name: b.name, parent: b.parent, pos: b.pos }); });
      for (const [bi, P] of parts) { const b = bones[bi]; if (!b) continue; out.parts.push({ bone: b.name, p: new Float32Array(P.p), c: new Float32Array(P.c) }); }
      return out;
    }
    // from a live game player
    function puppetData(pl) {
      try {
        const sk = pl && pl.skeleton, bones = sk && sk.skeletonMatrixObjects; if (!bones || !pl.obj) return null;
        let mesh = null; pl.obj.traverse((o) => { if (!mesh && o.isMesh && o.geometry && o.geometry.attributes.skinIndex && o.geometry.attributes.color) mesh = o; });
        if (!mesh) return null;
        const g = mesh.geometry, A = g.attributes;
        const bl = bones.map((b) => b && { name: b.name, parent: b.parent && b.parent.name, pos: b.position.toArray() });
        let col = A.color.array;
        // colours may be stored as normalized integers on some models
        if (!(col instanceof Float32Array)) { const k = col instanceof Uint8Array || col instanceof Uint8ClampedArray ? 255 : col instanceof Uint16Array ? 65535 : col instanceof Int8Array ? 127 : col instanceof Int16Array ? 32767 : 1; const f = new Float32Array(col.length); for (let i = 0; i < col.length; i++) f[i] = col[i] / k; col = f; }
        const d = puppetDataRaw(A.position.array, col, A.color.itemSize, A.skinIndex.array, g.index ? g.index.array : null, bl);
        return d.parts.length ? d : null;
      } catch (e) { return null; }
    }


    // three.js from the game's own module
    let T = null;
    (async () => {
      for (let i = 0; i < 600 && !T; i++) {
        let pe = null;
        for (const s of document.querySelectorAll('script[type="module"][src]')) {
          const attr = s.getAttribute('src') || '';
          if (!/(?:^|\/)js\/index-/.test(attr) && !/\/js\/index-/.test(s.src || '')) continue;
          try {
            const src = await (await fetch(s.src)).text();
            const m = src.match(/from\s*["']\.\/([\w.-]+\.js)["']/);
            if (m) { pe = new URL(m[1], s.src).href; break; }
          } catch (e) {}
        }
        if (!pe) pe = performance.getEntriesByType('resource').map((e) => e.name).find((n) => /\/js\/colors-[\w-]+\.js(\?|$)/.test(n));
        if (pe) {
          try {
            const ns = await import(pe);
            const fns = Object.values(ns).filter((v) => typeof v === 'function' && v.prototype);
            const own = (f) => fns.find((v) => Object.prototype.hasOwnProperty.call(v.prototype, f) && v.prototype[f] === true);
            T = { Mesh: own('isMesh'), BufferGeometry: own('isBufferGeometry'), BufferAttribute: fns.find((v) => Object.prototype.hasOwnProperty.call(v.prototype, 'isBufferAttribute')),
              Vector3: own('isVector3'), Group: own('isGroup'), Quaternion: own('isQuaternion'), ShaderMaterial: own('isShaderMaterial'), Color: own('isColor') };
            if (Object.values(T).some((v) => !v)) T = null; else T.Points = own('isPoints') || null;
          } catch (e) { /* retry */ }
        }
        if (!T) await new Promise((r) => setTimeout(r, 200));
      }
    })();

    const TEAM_NAME = { 1: 'RED', 2: 'BLUE', 3: 'GREEN' };
    const HOLO = 0x7fb2ff, GLOW = [0xffd34a, 0xc9d6e8, 0xe08a4a];
    let cur = null;          // running ceremony
    let seenGame = null, endAt = 0;
    function winningTeam(g) {
      for (const ui of [g.flagScoreUi, g.eliminationScoreUi, g.kingOfTheHillUi]) {
        try { if (ui && ui.getWinningTeam) { const t = ui.getWinningTeam(); if (t != null) return t; } } catch (e) { /* not this mode */ }
      }
      return null;
    }
    function start(g) {
      const mo = H.mo(); if (!T || !mo || !mo.scene || !mo.cam || !g || !g.players) return false;
      const all = [...g.players.values()].filter((p) => p && p.playerName != null);
      if (!all.length) return false;
      all.sort((a, b) => (b.scoreTotal - a.scoreTotal) || (b.scoreKills - a.scoreKills));
      const me = H.me();
      const top = all.slice(0, 3);
      const entries = [0, 1, 2].map((k) => { const p = top[k]; return p ? { name: p.playerName || 'Player', score: p.scoreTotal | 0, k: p.scoreKills | 0, d: p.scoreDeaths | 0, isMe: p === me, color: H.teamColor(p.teamId), pl: p } : null; });
      const myRank = me ? all.indexOf(me) : -1;
      const mine = me && myRank >= 3 ? { rank: myRank + 1, score: me.scoreTotal | 0, k: me.scoreKills | 0, d: me.scoreDeaths | 0 } : null;
      const wt = winningTeam(g);
      const title = wt != null && TEAM_NAME[wt] ? TEAM_NAME[wt] + ' TEAM WINS' : (entries[0] ? entries[0].name.toUpperCase() + ' WINS' : '');
      // stage high above the battlefield
      let cx = 0, cy = -1e9, cz = 0, n = 0;
      for (const p of all) { const o = p.obj; if (!o) continue; cx += o.position.x; cz += o.position.z; cy = Math.max(cy, o.position.y); n++; }
      if (!n) cy = 0;
      const pod = createPodium(T, { quality: 1 });
      pod.group.position.set(n ? cx / n : 0, cy + 140, n ? cz / n : 0);
      // puppets: copies of each player's own avatar (fallback: any avatar we could read)
      const datas = entries.map((e) => (e ? puppetData(e.pl) : null));
      const any = datas.find((d) => d);
      entries.forEach((e, k) => { if (e && (datas[k] || any)) pod.setPuppet(k, buildPuppet(T, datas[k] || any, HOLO, GLOW[k])); });
      mo.scene.add(pod.group); pod.group.updateMatrixWorld(true);
      const ov = createPodiumOverlay(entries, mine, title, 'MATCH RESULTS');
      let audio = null; try { audio = podiumAudio(); } catch (e) { /* no audio */ }
      cur = { g, pod, ov, audio, t0: performance.now(), cp: null, cl: null, fov: 50, V: new T.Vector3(), lastS: 0 };
      installCam(mo);
      document.documentElement.classList.add('n1-podium');
      return true;
    }
    function stop() {
      if (!cur) return;
      const c = cur; cur = null;
      try { if (c.pod.group.parent) c.pod.group.parent.remove(c.pod.group); c.pod.dispose(); } catch (e) { /* gone */ }
      c.ov.destroy(); if (c.audio) c.audio.stop();
      document.documentElement.classList.remove('n1-podium');
    }
    function installCam(mo) {
      const cm = mo.cam; if (cm.__n1pod) return;
      const orig = cm.loop; cm.__n1pod = orig;
      cm.loop = function (...a) { const r = orig.apply(this, a); try { podCam(this); } catch (err) { console.warn('[N1 Podium] cam', err); } return r; };
    }
    function podCam(cm) {
      if (!cur) return;
      const cam = cm.cam, s = (performance.now() - cur.t0) / 1000, dt = Math.min(0.1, Math.max(0.001, s - cur.lastS)); cur.lastS = s;
      const [p, l, f] = cur.pod.camAt(s);
      const M = cur.pod.group.matrixWorld;
      const tp = new T.Vector3(p[0], p[1], p[2]).applyMatrix4(M), tl = new T.Vector3(l[0], l[1], l[2]).applyMatrix4(M);
      if (!cur.cp) { cur.cp = tp.clone(); cur.cl = tl.clone(); cur.fov = f; }
      const k = 1 - Math.exp(-dt * 4); cur.cp.lerp(tp, k); cur.cl.lerp(tl, k); cur.fov += (f - cur.fov) * k;
      cam.position.copy(cur.cp); cam.lookAt(cur.cl); cam.fov = cur.fov; cam.updateProjectionMatrix(); cam.updateMatrixWorld();
    }
    function frame(t, dt) {
      const g = H.game();
      if (cur) {
        const s = (performance.now() - cur.t0) / 1000;
        const done = !g || g !== cur.g || g.destructed || g.finishedGameEndFlow || s > 75 || (!cur.debug && H.me() && !H.me().dead && !g.isDoingGameEndSteps && s > 3);
        if (done) { stop(); return; }
        const mo = H.mo();
        try { mo.renderer && mo.renderer.renderWorthyEventHappened && mo.renderer.renderWorthyEventHappened(); } catch (e) { /* optional */ }
        cur.pod.update(s, dt);
        const cam = mo.cam.cam, V = cur.V;
        cur.ov.update(s, (k) => { const sl = cur.pod.slots[k]; V.set(0, sl.s.h + 2.25, 0).applyMatrix4(sl.g.matrixWorld).project(cam); return [(V.x + 1) * 50, (1 - V.y) * 50, V.z < 1 && Math.abs(V.x) < 1.2]; }, POD.reveal,
          (g.playersListDialog && g.playersListDialog.visible) || !!g.gameOverStatsDialog);
        return;
      }
      // match end: wait a moment (the game shows victory / defeat), then begin
      if (g && !g.isDoingGameEndSteps && seenGame === g) seenGame = null;   // the same game object can run another round
      if (g && g.isDoingGameEndSteps && !g.finishedGameEndFlow) {
        if (seenGame !== g) { seenGame = g; endAt = t; }
        else if (endAt && t - endAt > 1200) { endAt = 0; if (!start(g)) endAt = 0; }
      }
    }
    window.__N1PODIUM__ = { play() { const g = H.game(); const ok = start(g); if (ok) cur.debug = true; return ok; }, stop, get cur() { return cur; } };
    reg({ id: 'podium', group: 'FX', kind: 'live', def: true, name: 'Victory podium', desc: 'Match end ceremony with the top three.', start() { H.frame.add(frame); } });
  })();

})();

/* === N1_SUMI_UI_THEME_v1 === */
(function(){
  try {
    var FONT_ID = 'n1-rawbrush-font-css';
    var STYLE_ID = 'n1-sumi-theme-podium';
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
        st.textContent = `#n1pod {
  background: rgba(14, 16, 21, 0.92) !important;
  color: #f4f2ec !important;
  border: 2px solid #c8a449 !important;
  border-radius: 2px !important;
  backdrop-filter: none !important;
  -webkit-backdrop-filter: none !important;
  box-shadow: inset 0 0 0 1px rgba(244, 226, 166, 0.22), 0 0 0 2px #08090c, 0 16px 42px rgba(0, 0, 0, 0.76) !important;
}
#n1pod h1, #n1pod h2, #n1pod h3, #n1pod .title, #n1pod .hdr {
  font-family: 'N1RawBrush', system-ui, sans-serif !important;
  letter-spacing: 0.05em !important;
  color: #ffffff !important;
  text-shadow: 1px 1px 0 #08090c !important;
}
#n1pod button {
  border-radius: 2px !important;
  border: 1px solid rgba(255, 255, 255, 0.26) !important;
  background: rgba(24, 27, 34, 0.92) !important;
  color: #f4f2ec !important;
  font-family: 'N1RawBrush', system-ui, sans-serif !important;
  letter-spacing: 0.04em !important;
  box-shadow: inset 0 0 0 1px rgba(0, 0, 0, 0.55) !important;
  transition: border-color .12s ease, background .12s ease, color .12s ease !important;
}
#n1pod button:hover {
  border-color: #f4e2a6 !important;
  background: rgba(200, 164, 73, 0.28) !important;
  color: #ffe370 !important;
}
#n1pod input[type='text'], #n1pod input[type='number'], #n1pod select {
  background: rgba(10, 12, 16, 0.94) !important;
  color: #52f0f0 !important;
  border: 1px solid rgba(200, 164, 73, 0.5) !important;
  border-radius: 2px !important;
}
#n1pod input[type='range'], #n1pod input[type='checkbox'] {
  accent-color: #c8a449 !important;
}
#n1pod h1, #n1pod h2, #n1pod .title { font-family: 'N1RawBrush', sans-serif !important; color: #ffe370 !important; }`;
        head.appendChild(st);
      }
    };
    inject();
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', inject, { once: true });
  } catch (e) {}
})();
/* === /N1_SUMI_UI_THEME_v1 === */
