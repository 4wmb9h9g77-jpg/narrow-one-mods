// ==UserScript==
// @name         N1 Emotes Lite
// @namespace    shellne.n1.emotes.lite
// @version      1.0.1
// @description  Lightweight emote wheel for Narrow One: hold G for 10 clean emotes (BACKFLIP, SPIN, HYPE, GLITCH, ASCEND, GG, WAVE, VICTORY, AIRPLANE, ROBOT) with real hand poses, bone animation, front camera, gear hiding, and subtle holo rings. Visual only, your screen only.
// @author       shellne
// @match        *://narrow.one/*
// @grant        none
// @run-at       document-start
// @inject-into  page
// @noframes
// @downloadURL  https://raw.githubusercontent.com/4wmb9h9g77-jpg/narrow-one-mods/main/mods/n1-emotes-lite.user.js
// @updateURL    https://raw.githubusercontent.com/4wmb9h9g77-jpg/narrow-one-mods/main/mods/n1-emotes-lite.user.js
// ==/UserScript==
// Standalone Narrow One mod by shellne. Works on its own; install as many N1 mods as you like (they share one engine hook).
// Everything runs locally in your browser.
(function __n1BootEmotesLite() {
  'use strict';
  if (window.top !== window) return;
  if (!window.__N1_EMOTES_LITE_IN_PAGE__) {
    const injectPage = () => {
      const parent = document.head || document.documentElement;
      if (!parent) { document.addEventListener('DOMContentLoaded', injectPage, { once: true }); return; }
      const s = document.createElement('script');
      s.textContent = 'window.__N1_EMOTES_LITE_IN_PAGE__=1;(' + __n1BootEmotesLite.toString() + ')();';
      parent.appendChild(s);
      s.remove();
    };
    let inPage = false;
    try {
      const parent = document.head || document.documentElement;
      if (parent) {
        const probe = document.createElement('script');
        probe.textContent = 'window.__N1_EMOTES_LITE_PROBE__=1;';
        parent.appendChild(probe);
        probe.remove();
        inPage = !!window.__N1_EMOTES_LITE_PROBE__;
        try { delete window.__N1_EMOTES_LITE_PROBE__; } catch (e) {}
      }
    } catch (e) {}
    if (!inPage) { injectPage(); return; }
    window.__N1_EMOTES_LITE_IN_PAGE__ = 1;
  }

  // ------------------------------------------------------------------
  // Shared base (identical in every N1 standalone mod).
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
        begin() { const c = ensure(); if (c && dirty && frameNo !== H.frameNo) { c.clearRect(0, 0, innerWidth, innerHeight); dirty = false; } frameNo = H.frameNo; return c; },
        mark() { dirty = true; },
      };
    })();
    H.frameNo = 0;
    H.frame.add(() => { H.frameNo++; });
    H.V3 = () => H.mo()?.cam?.cam?.position?.constructor || null;
  }

  const reg = (m) => {
    if (H.started.has(m.id)) return;
    H.started.add(m.id); H.mods.push(m);
    try { m.start(); } catch (e) { console.error('[N1] ' + (m.name || m.id) + ' failed', e); }
  };

  // ===== Emotes Lite (10 normal emotes, single ring, zero heavy shaders/audio) =====
  reg({
    id: 'emotes',
    group: 'LOOKS',
    kind: 'reload',
    def: true,
    name: 'Emotes Lite',
    desc: 'Hold G for a single-ring emote wheel (10 normal emotes). Only you see it.',
    start() {
      const EMOTES = [
        { id: 'flip', name: 'BACKFLIP', dur: 1.5, col: 0x00f2ff },
        { id: 'spin', name: 'SPIN', dur: 1.6, col: 0xff2bd6 },
        { id: 'hype', name: 'HYPE', dur: 2.0, col: 0xfde047 },
        { id: 'glitch', name: 'GLITCH', dur: 1.8, col: 0x39ff88 },
        { id: 'ascend', name: 'ASCEND', dur: 2.6, col: 0x7c5cff },
        { id: 'bow', name: 'GG', dur: 1.6, col: 0xffffff },
        { id: 'wave', name: 'WAVE', dur: 1.8, col: 0x38bdf8 },
        { id: 'victory', name: 'VICTORY', dur: 2.0, col: 0xfacc15 },
        { id: 'plane', name: 'AIRPLANE', dur: 2.4, col: 0x22d3ee },
        { id: 'robot', name: 'ROBOT', dur: 2.4, col: 0xf43f5e },
      ];

      const ease = (x) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));
      const seg = (t, a, b) => ease((t - a) / (b - a));
      const hop = (t, a, b, h) => (t <= a || t >= b ? 0 : (h * 4 * (t - a) * (b - t)) / ((b - a) * (b - a)));

      function pose(id, t, rnd) {
        const P = { y: 0, pitch: 0, roll: 0, yaw: 0, sx: 1, sy: 1, sz: 1, jx: 0, jz: 0, armL: null, armR: null, twist: 0, nod: 0, hYaw: 0, hRoll: 0, legL: null, legR: null, gL: 'relax', gR: 'relax', pL: 'in', pR: 'in' };
        const arm = (e, w, f = 0) => ({ e, w, f });
        const inOut = seg(t, 0, 0.12) * (1 - seg(t, 0.88, 1));

        if (id === 'flip') {
          P.y = hop(t, 0.12, 0.82, 1.7);
          P.pitch = -Math.PI * 2 * seg(t, 0.18, 0.78);
          const crouch = Math.max(0, 1 - Math.abs(t - 0.08) / 0.08) * 0.18 + Math.max(0, 1 - Math.abs(t - 0.88) / 0.08) * 0.22;
          P.sy = 1 - crouch; P.sx = P.sz = 1 + crouch * 0.5;
        } else if (id === 'spin') {
          P.y = hop(t, 0.1, 0.9, 0.6);
          P.yaw = Math.PI * 4 * seg(t, 0.1, 0.9);
          P.roll = Math.sin(t * Math.PI) * 0.12;
        } else if (id === 'hype') {
          const k = (t * 3) % 1, n = Math.floor(t * 3);
          P.y = n < 3 ? hop(k, 0.15, 0.95, 0.55) : 0;
          const sq = k < 0.15 ? 1 - k / 0.15 : k > 0.95 ? (k - 0.95) / 0.05 : 0;
          P.sy = 1 - sq * 0.2 + (P.y > 0.05 ? 0.08 : 0); P.sx = P.sz = 1 + sq * 0.12;
          P.yaw = Math.sin(t * Math.PI * 6) * 0.35;
        } else if (id === 'glitch') {
          const step = Math.floor(t * 14);
          const r = (i) => { const x = Math.sin((step + 1) * 12.9898 + i * 78.233 + rnd) * 43758.5453; return x - Math.floor(x) - 0.5; };
          const on = t < 0.9 && step % 2 === 0;
          P.jx = on ? r(1) * 0.35 : 0; P.jz = on ? r(2) * 0.35 : 0; P.y = on ? Math.abs(r(3)) * 0.3 : 0;
          P.sx = on ? 1 + r(4) * 0.5 : 1; P.sy = on ? 1 + r(5) * 0.3 : 1;
          P.yaw = on ? r(6) * 0.8 : 0;
        } else if (id === 'ascend') {
          const up = seg(t, 0.05, 0.55), down = seg(t, 0.82, 0.92);
          P.y = 1.5 * up * (1 - down) + Math.sin(t * 9) * 0.05 * up * (1 - down);
          P.yaw = Math.PI * 2 * seg(t, 0.05, 0.85);
          P.pitch = 0.25 * up * (1 - down);
          const land = Math.max(0, 1 - Math.abs(t - 0.93) / 0.05) * 0.2;
          P.sy = 1 - land; P.sx = P.sz = 1 + land * 0.5;
        } else if (id === 'bow') {
          P.pitch = 0.75 * (seg(t, 0.1, 0.35) - seg(t, 0.65, 0.9));
          P.armR = arm(0.4, inOut, 0.6);
        } else if (id === 'wave') {
          P.armR = arm(2.55 + Math.sin(t * Math.PI * 7) * 0.35, inOut);
          P.roll = Math.sin(t * Math.PI * 3.5) * 0.05; P.nod = Math.sin(t * Math.PI * 7) * 0.08;
        } else if (id === 'victory') {
          P.y = hop(t, 0.15, 0.55, 0.8) + hop(t, 0.6, 0.9, 0.4);
          const up = 2.9 + Math.sin(t * Math.PI * 8) * 0.12;
          P.armL = arm(up, inOut); P.armR = arm(up, inOut);
          P.pitch = -0.15 * inOut;
        } else if (id === 'plane') {
          P.armL = arm(1.57, inOut); P.armR = arm(1.57, inOut);
          P.roll = Math.sin(t * Math.PI * 2) * 0.35 * inOut;
          P.yaw = Math.sin(t * Math.PI * 2 + 1.2) * 0.6 * inOut;
          P.pitch = 0.12 * inOut; P.y = 0.15 * inOut;
        } else if (id === 'robot') {
          const k = Math.floor(t * 8), ph = [0, 1, 2, 1, 3, 1, 0, 0][k] || 0;
          const L = [0.15, 1.57, 1.57, 3.0][ph], R = [0.15, 0.15, 1.57, 1.57][ph];
          P.armL = arm(L, inOut, ph === 3 ? 0.4 : 0); P.armR = arm(R, inOut, ph === 2 ? 0.6 : 0);
          P.twist = [0, 0.4, -0.4, 0][ph] * inOut; P.nod = [0, 0.15, -0.1, 0.2][ph] * inOut;
          P.y = (k % 2) * 0.03;
        }

        if (id === 'hype') { const a = Math.sin(t * Math.PI * 6); P.armL = arm(2.2 + a * 0.8, inOut); P.armR = arm(2.2 - a * 0.8, inOut); }
        if (id === 'ascend') { P.armL = arm(2.3, inOut, -0.1); P.armR = arm(2.3, inOut, -0.1); }
        if (id === 'spin') { P.armL = arm(1.3, inOut); P.armR = arm(1.3, inOut); }

        const both = (g, p) => { P.gL = P.gR = g; P.pL = P.pR = p; };
        if (id === 'flip') both('fist', 'in');
        else if (id === 'spin' || id === 'plane') both('open', 'down');
        else if (id === 'hype') both('fist', 'fwd');
        else if (id === 'glitch') both('claw', 'down');
        else if (id === 'ascend') both('open', 'up');
        else if (id === 'bow') { P.gR = 'thumb'; P.pR = 'in'; }
        else if (id === 'wave') { P.gR = 'open'; P.pR = 'fwd'; }
        else if (id === 'victory') both('peace', 'fwd');
        else if (id === 'robot') both('open', 'down');

        const hk = Math.sin;
        if (id === 'flip') P.nod += 0.35 * seg(t, 0.15, 0.3) * (1 - seg(t, 0.7, 0.85));
        else if (id === 'spin') { P.hYaw = 0.5 * hk(t * Math.PI * 8); P.hRoll = 0.15 * inOut; }
        else if (id === 'hype') { P.nod += 0.28 * hk(t * Math.PI * 12) * inOut; P.hRoll = 0.12 * hk(t * Math.PI * 6) * inOut; }
        else if (id === 'glitch') {
          const st = Math.floor(t * 14);
          const r = (i) => { const x = Math.sin((st + 1) * 91.7 + i * 13.1 + rnd) * 43758.5453; return x - Math.floor(x) - 0.5; };
          if (t < 0.9 && st % 2 === 0) { P.hYaw = r(1) * 1.4; P.hRoll = r(2) * 0.9; P.nod += r(3) * 0.8; }
        } else if (id === 'ascend') { P.nod += -0.45 * seg(t, 0.05, 0.4) * (1 - seg(t, 0.8, 0.92)); P.hRoll = 0.1 * hk(t * 9) * inOut; }
        else if (id === 'bow') P.nod += 0.35 * (seg(t, 0.12, 0.35) - seg(t, 0.65, 0.88));
        else if (id === 'wave') { P.hRoll += 0.22 * inOut; P.hYaw = 0.15 * inOut; }
        else if (id === 'victory') { P.nod += -0.4 * inOut + 0.12 * hk(t * Math.PI * 8) * inOut; P.hRoll = 0.15 * hk(t * Math.PI * 4) * inOut; }
        else if (id === 'plane') { P.hRoll = -P.roll * 0.8; P.hYaw = -P.yaw * 0.5; }
        else if (id === 'robot') { const k = Math.floor(t * 8); P.hYaw = [0, 0.6, -0.6, 0, 0.6, 0, -0.6, 0][k] * inOut || 0; }

        if (!P.armL) P.armL = arm(0.12, inOut, 0.1);
        if (!P.armR) P.armR = arm(0.12, inOut, 0.1);
        return P;
      }

      // Three.js from the game's own bundle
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
              T = {
                Mesh: own('isMesh'),
                BufferGeometry: own('isBufferGeometry'),
                BufferAttribute: fns.find((v) => Object.prototype.hasOwnProperty.call(v.prototype, 'isBufferAttribute')),
                MeshBasicMaterial: own('isMeshBasicMaterial'),
                Vector3: own('isVector3'),
                Group: own('isGroup'),
                Quaternion: own('isQuaternion'),
              };
              if (Object.values(T).some((v) => !v)) T = null;
            } catch (e) { /* retry */ }
          }
          if (!T) await new Promise((r) => setTimeout(r, 250));
        }
      })();

      // Hand reshaping (fingers unrolled cleanly for emote gestures, restored when finished)
      const HAND = { CX: -0.1354, CZ: 0.0389, R: 0.038, PHI0: -100 * Math.PI / 180, YB: [-0.037, -0.010, 0.024], KNUCKLE: -0.112, THUMB_Y: 0.07 };
      const GESTURE = {
        grip: { f: [0, 0, 0, 0], t: 0 }, open: { f: [0.9, 0.9, 0.9, 0.9], t: -0.9 }, relax: { f: [0.45, 0.45, 0.45, 0.45], t: -0.4 },
        fist: { f: [-0.4, -0.4, -0.4, -0.4], t: 0.15 }, point: { f: [-0.4, -0.4, -0.4, 0.95], t: 0.1 }, peace: { f: [-0.4, -0.4, 0.95, 0.95], t: -0.3 },
        claw: { f: [0.35, 0.35, 0.35, 0.35], t: -0.7 }, thumb: { f: [-0.45, -0.45, -0.45, -0.45], t: -1.35 },
      };
      function handRig(me) {
        const sk = me.skeleton; if (!sk || !sk.skeletonMatrixObjects) return null;
        let mesh = null; me.obj.traverse((o) => { if (!mesh && o.isMesh && o.geometry && o.geometry.attributes.skinIndex && o.geometry.attributes.position) mesh = o; });
        if (!mesh) return null;
        const g = mesh.geometry, A = g.attributes.skinIndex, P = g.attributes.position;
        const bi = (n) => sk.skeletonMatrixObjects.findIndex((b) => b && b.name === n);
        const hands = {};
        for (const [side, name, mir] of [['L', 'handArmL', -1], ['R', 'handArmR', 1]]) {
          const b = bi(name); if (b < 0) continue;
          const idx = [], orig = [], info = [];
          for (let i = 0; i < A.count; i++) {
            if (Math.round(A.getX(i)) !== b) continue;
            const x = P.getX(i) * mir, y = P.getY(i), z = P.getZ(i);
            idx.push(i); orig.push(P.getX(i), y, z);
            if (y > HAND.THUMB_Y) { info.push(x < -0.035 ? 5 : -1); continue; }
            if (x > HAND.KNUCKLE) { info.push(-1); continue; }
            info.push(y < HAND.YB[0] ? 0 : y < HAND.YB[1] ? 1 : y < HAND.YB[2] ? 2 : 3);
          }
          hands[side] = { idx, orig: new Float32Array(orig), info, mir, bone: sk.skeletonMatrixObjects[b], cur: { f: [0, 0, 0, 0], t: 0 } };
        }
        return { g, P, hands };
      }
      function shapeHand(rig, h, tgt, rate) {
        const c = h.cur; let moved = false;
        for (let i = 0; i < 4; i++) { const d = tgt.f[i] - c.f[i]; if (Math.abs(d) > 1e-3) { c.f[i] += d * rate; moved = true; } }
        { const d = tgt.t - c.t; if (Math.abs(d) > 1e-3) { c.t += d * rate; moved = true; } }
        if (!moved && h.shaped) return false;
        h.shaped = true;
        const { CX, CZ, R, PHI0 } = HAND, P = rig.P.array, o = h.orig, m = h.mir;
        const ux = (p) => -Math.cos(p), uz = (p) => Math.sin(p);
        const p0x = CX + R * ux(PHI0), p0z = CZ + R * uz(PHI0);
        for (let n = 0; n < h.idx.length; n++) {
          const vi = h.idx[n] * 3, f = h.info[n];
          let x = o[n * 3] * m, y = o[n * 3 + 1], z = o[n * 3 + 2];
          if (f === 5) {
            const a = c.t, dy = y - 0.075, dz = z;
            y = 0.075 + dy * Math.cos(a) - dz * Math.sin(a); z = dy * Math.sin(a) + dz * Math.cos(a);
          } else if (f >= 0) {
            const k = c.f[f];
            const r = Math.hypot(x - CX, z - CZ), ph = Math.atan2(z - CZ, -(x - CX)), D = ph - PHI0;
            if (D > 0 && Math.abs(k) > 1e-3) {
              const s = R * D * (1 - 0.2 * Math.max(0, k)), nn = r - R;
              if (Math.abs(1 - k) < 1e-3) { x = p0x + s * Math.sin(PHI0) + nn * ux(PHI0); z = p0z + s * Math.cos(PHI0) + nn * uz(PHI0); }
              else {
                const R2 = R / (1 - k), c2x = p0x - R2 * ux(PHI0), c2z = p0z - R2 * uz(PHI0), a2 = PHI0 + s / R2;
                x = c2x + (R2 + nn) * ux(a2); z = c2z + (R2 + nn) * uz(a2);
              }
            }
          }
          P[vi] = x * m; P[vi + 1] = y; P[vi + 2] = z;
        }
        return true;
      }
      function restoreHands(rig) {
        if (!rig) return;
        const P = rig.P.array;
        for (const h of Object.values(rig.hands)) for (let n = 0; n < h.idx.length; n++) { const vi = h.idx[n] * 3; P[vi] = h.orig[n * 3]; P[vi + 1] = h.orig[n * 3 + 1]; P[vi + 2] = h.orig[n * 3 + 2]; }
        rig.P.needsUpdate = true;
      }

      // Lightweight holo ring + sparks effect
      function ringGeo(r0, r1, n) {
        const pos = [], idx = [];
        for (let i = 0; i <= n; i++) { const a = (i / n) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a); pos.push(c * r0, 0, s * r0, c * r1, 0, s * r1); }
        for (let i = 0; i < n; i++) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
        const g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(new Float32Array(pos), 3)); g.setIndex(idx); return g;
      }
      function tubeGeo(r, h, n) {
        const pos = [], idx = [];
        for (let i = 0; i <= n; i++) { const a = (i / n) * Math.PI * 2; pos.push(Math.cos(a) * r, 0, Math.sin(a) * r, Math.cos(a) * r * 0.6, h, Math.sin(a) * r * 0.6); }
        for (let i = 0; i < n; i++) { const a = i * 2; idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
        const g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(new Float32Array(pos), 3)); g.setIndex(idx); return g;
      }
      let fx = null;
      function makeFx(col) {
        const grp = new T.Group(); grp.name = 'screenFlash';
        const mat = (o) => new T.MeshBasicMaterial({ color: col, transparent: true, opacity: o, blending: 2, depthWrite: false, side: 2, fog: false });
        const ring = new T.Mesh(ringGeo(0.55, 0.62, 40), mat(0.9)), ring2 = new T.Mesh(ringGeo(0.3, 0.33, 32), mat(0.7));
        const pillar = new T.Mesh(tubeGeo(0.5, 2.6, 24), mat(0.0));
        const sparks = [];
        for (let i = 0; i < 16; i++) {
          const m = new T.Mesh(ringGeo(0, 0.035, 6), mat(0.9));
          const a = Math.random() * Math.PI * 2, sp = 0.6 + Math.random() * 1.2;
          m.userData = { vx: Math.cos(a) * sp, vz: Math.sin(a) * sp, vy: 1.5 + Math.random() * 2.5 };
          sparks.push(m); grp.add(m);
        }
        for (const m of [ring, ring2, pillar, ...sparks]) { m.frustumCulled = false; m.renderOrder = 5; m.name = 'screenFlash'; }
        grp.add(ring, ring2, pillar);
        return { grp, ring, ring2, pillar, sparks };
      }
      function disposeFx() {
        if (!fx) return;
        fx.grp.parent && fx.grp.parent.remove(fx.grp);
        fx.grp.traverse((o) => { if (o.geometry) o.geometry.dispose(); if (o.material) o.material.dispose(); });
        fx = null;
      }
      function updateFx(id, t, P, base) {
        if (!fx) return;
        fx.grp.position.set(base.x, base.y + 0.03, base.z);
        fx.ring.scale.setScalar(1 + t * 1.4); fx.ring.material.opacity = 0.9 * (1 - t);
        fx.ring.rotation.y = t * 3;
        fx.ring2.scale.setScalar(1 + Math.sin(t * Math.PI) * 0.8); fx.ring2.material.opacity = 0.7 * Math.sin(t * Math.PI);
        const pil = id === 'ascend' ? Math.sin(Math.min(1, t * 1.2) * Math.PI) * 0.35 : id === 'glitch' ? (Math.floor(t * 14) % 2 ? 0.25 : 0) : Math.max(0, 0.22 - t * 0.5);
        fx.pillar.material.opacity = pil; fx.pillar.rotation.y = t * 2;
        for (const m of fx.sparks) {
          const u = m.userData;
          m.position.set(u.vx * t, P.y * 0.3 + 0.2 + u.vy * t - 4.5 * t * t, u.vz * t);
          m.rotation.set(t * 7, t * 5, 0);
          m.material.opacity = Math.max(0, 0.9 - t * 1.2);
        }
      }

      // Single-ring radial wheel (compact & clean)
      H.addStyle('emotes', `
        #n1-emote-wheel{position:fixed;left:50%;top:50%;width:400px;height:400px;margin:-200px 0 0 -200px;z-index:2147483600;pointer-events:none;display:none}
        #n1-emote-wheel.on{display:block;animation:n1eIn .14s ease-out}
        @keyframes n1eIn{from{opacity:0;transform:scale(.9)}}
        #n1-emote-wheel .ring{position:absolute;inset:18px;border-radius:50%;border:1px solid rgba(0,242,255,.55);
          background:radial-gradient(circle,rgba(0,10,20,.28) 28%,rgba(0,12,22,.82) 29%,rgba(0,12,22,.84) 98%,transparent 100%);
          box-shadow:0 0 28px rgba(0,242,255,.22),inset 0 0 26px rgba(0,242,255,.12);transition:border-color .1s,box-shadow .1s}
        #n1-emote-wheel.in-ring .ring{border-color:rgba(0,242,255,.95);box-shadow:0 0 36px rgba(0,242,255,.38),inset 0 0 30px rgba(0,242,255,.18)}
        #n1-emote-wheel .it{position:absolute;width:104px;margin-left:-52px;margin-top:-8px;text-align:center;font:700 10.5px CyOrbitron,Orbitron,sans-serif;letter-spacing:.08em;color:#7fb7c4;text-shadow:0 0 6px rgba(0,0,0,.95);transition:all .08s;white-space:nowrap}
        #n1-emote-wheel .it.sel{color:#fff;transform:scale(1.18);text-shadow:0 0 10px var(--c),0 0 22px var(--c)}
        #n1-emote-wheel .mid{position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);text-align:center;font:700 11px CyOrbitron,Orbitron,sans-serif;letter-spacing:.18em;color:#00f2ff;text-shadow:0 0 8px rgba(0,0,0,.9);line-height:1.35}
        #n1-emote-wheel .mid small{display:block;font-size:8px;letter-spacing:.24em;opacity:.75;margin-bottom:2px}
        #n1-emote-wheel .ptr{position:absolute;left:50%;top:50%;width:10px;height:10px;margin:-5px;background:#00f2ff;box-shadow:0 0 10px #00f2ff;transform:rotate(45deg)}
      `);

      let wheel = null;
      const hex = (c) => '#' + c.toString(16).padStart(6, '0');
      function ensureDom() {
        if (!document.body) return false;
        if (!wheel) {
          wheel = document.createElement('div'); wheel.id = 'n1-emote-wheel';
          let h = '<div class="ring"></div><div class="mid"><small>HOLD G</small>EMOTE</div><div class="ptr"></div>';
          EMOTES.forEach((e, k) => {
            const a = (k / EMOTES.length) * Math.PI * 2 - Math.PI / 2;
            h += `<div class="it" data-i="${k}" style="left:${(200 + Math.cos(a) * 136).toFixed(1)}px;top:${(200 + Math.sin(a) * 136).toFixed(1)}px;--c:${hex(e.col)}">${e.name}</div>`;
          });
          wheel.innerHTML = h;
        }
        if (!wheel.isConnected) document.body.append(wheel);
        return true;
      }

      let open = false, mx = 0, my = 0, sel = -1;
      const blockMouse = (e) => { if (open) { mx += e.movementX || 0; my += e.movementY || 0; updateSel(); e.stopImmediatePropagation(); } };
      function updateSel() {
        const len = Math.hypot(mx, my);
        if (len > 90) { const s = 90 / len; mx *= s; my *= s; }
        const r = Math.hypot(mx, my);
        if (r < 18) {
          sel = -1;
        } else {
          const ang = (Math.atan2(my, mx) + Math.PI / 2 + Math.PI * 2) % (Math.PI * 2);
          sel = Math.round(ang / (Math.PI * 2 / EMOTES.length)) % EMOTES.length;
        }
        if (!wheel) return;
        wheel.classList.toggle('in-ring', sel >= 0);
        wheel.querySelectorAll('.it').forEach((el) => el.classList.toggle('sel', +el.dataset.i === sel));
        const mid = wheel.querySelector('.mid');
        if (mid) mid.innerHTML = sel >= 0 ? `<small>EMOTE</small>${EMOTES[sel].name}` : '<small>HOLD G</small>EMOTE';
        wheel.querySelector('.ptr').style.transform = `translate(${mx * 1.3}px,${my * 1.3}px) rotate(45deg)`;
      }

      window.addEventListener('mousemove', blockMouse, true);
      window.addEventListener('keydown', (e) => {
        const ae = document.activeElement;
        if (ae && (ae.tagName === 'INPUT' || ae.tagName === 'TEXTAREA' || ae.isContentEditable)) return;
        if (e.code === 'Escape' && cur) { cur.cancel = true; return; }
        if (e.code !== 'KeyG' || e.repeat || e.altKey || e.ctrlKey || e.metaKey) return;
        if (!H.game() || !H.me() || !ensureDom()) return;
        open = true; mx = my = 0; sel = -1; updateSel(); wheel.classList.add('on');
      }, true);
      window.addEventListener('keyup', (e) => {
        if (e.code !== 'KeyG' || !open) return;
        open = false; wheel.classList.remove('on', 'in-ring');
        if (sel >= 0) play(EMOTES[sel]);
      }, true);
      window.addEventListener('mousedown', () => { if (cur) cur.cancel = true; }, true);

      let cur = null;
      const tmpV = () => new T.Vector3();
      function play(e) {
        const mo = H.mo(), me = H.me();
        if (!T || !mo || !me || me.dead || !me.obj) return;
        if (cur) finish();
        cur = {
          e, t0: performance.now(), mode: mo.cam.thirdPersonMode, rnd: Math.random() * 100, cancel: false,
          scale0: me.obj.scale.clone(), order0: me.obj.rotation.order, obj: me.obj, last: null,
        };
        mo.cam.setThirdPersonMode('front');
        disposeFx();
        fx = makeFx(e.col);
        mo.scene.add(fx.grp);
        hookObj(me.obj);
        hideGear(me);
        keepRendering();
      }
      function keepRendering() {
        const tick = () => {
          if (!cur) return;
          try { const r = H.mo() && H.mo().renderer; r && r.renderWorthyEventHappened && r.renderWorthyEventHappened(); } catch (e) { /* ignore */ }
          requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
      }
      function hideGear(me) {
        if (!cur) return;
        if (!cur.gear) cur.gear = new Set();
        me.obj.traverse((o) => { if ((o.name === 'Bow asset loader' || o.name === 'melee asset loader') && o.visible) { o.visible = false; cur.gear.add(o); } });
        const sc = H.mo() && H.mo().scene;
        if (sc) for (const c of sc.children) if (c.name === 'SF third person') c.visible = false;
      }
      function quiverBone(me) {
        const l = me.skeleton && me.skeleton.skeletonMatrixObjects;
        return l ? l.find((b) => b && b.name === 'quiver') : null;
      }
      function finish() {
        if (!cur) return;
        const o = cur.obj, mo = H.mo();
        o.rotation.x = 0; o.rotation.z = 0; o.rotation.order = cur.order0; o.scale.copy(cur.scale0);
        if (cur.last) { o.rotation.y = cur.last.baseYaw; o.position.copy(cur.last.basePos); }
        if (mo && mo.cam.thirdPersonMode === 'front') mo.cam.setThirdPersonMode(cur.mode || 'none');
        disposeFx();
        restoreHands(cur.hand);
        unhookObj(o);
        if (cur.gear) for (const g of cur.gear) g.visible = true;
        if (cur.quiver) { cur.quiver.b.scale.copy(cur.quiver.s); cur.quiver.b.updateMatrixWorld(true); }
        cur = null;
      }
      function hookObj(o) {
        if (o.__n1emote) return;
        const orig = o.onBeforeRender;
        o.__n1emote = orig;
        o.onBeforeRender = function (...a) { try { applyPose(); } catch (err) { console.warn('[N1 Emotes Lite]', err); finish(); } return orig.apply(this, a); };
      }
      function unhookObj(o) { if (o && o.__n1emote) { o.onBeforeRender = o.__n1emote; delete o.__n1emote; } }

      function solveBones(me, P) {
        const sk = me.skeleton;
        if (!sk || !sk.isInit || !sk.baseSkeletonObject || !sk.legObjectsL) return;
        const V = T.Vector3, Q = T.Quaternion;
        const wp = (o) => o.getWorldPosition(new V());
        const down = new V(0, -1, 0), up = down.clone().negate();
        const rotWorld = (bone, q) => {
          const bw = bone.getWorldQuaternion(new Q());
          const pw = bone.parent ? bone.parent.getWorldQuaternion(new Q()) : new Q();
          bone.quaternion.copy(pw.invert().multiply(q.multiply(bw)));
          bone.updateWorldMatrix(false, true);
        };
        if (sk.bodyObj && P.twist) rotWorld(sk.bodyObj, new Q().setFromAxisAngle(up, P.twist));
        const torso = sk.bodyObj ? wp(sk.bodyObj) : null;
        if (sk.headObj && (P.nod || P.hYaw || P.hRoll) && sk.armLObj && sk.armRObj) {
          const side = wp(sk.armLObj).sub(wp(sk.armRObj)); side.addScaledVector(up, -side.dot(up));
          if (side.lengthSq() > 1e-8) {
            side.normalize();
            const fwd = new V().crossVectors(side, up).normalize();
            const q = new Q().setFromAxisAngle(up, P.hYaw || 0)
              .multiply(new Q().setFromAxisAngle(fwd, P.hRoll || 0))
              .multiply(new Q().setFromAxisAngle(side, P.nod || 0));
            rotWorld(sk.headObj, q);
          }
        }
        for (const [bone, A, isR] of [[sk.armLObj, P.armL, false], [sk.armRObj, P.armR, true]]) {
          if (!bone || !A || !A.w || !torso) continue;
          const s = wp(bone);
          let child = null, best = 0;
          for (const c of bone.children) { const d = wp(c).distanceToSquared(s); if (d > best) { best = d; child = c; } }
          if (!child) continue;
          const curDir = wp(child).sub(s).normalize();
          const side = wp(sk.armRObj).sub(wp(sk.armLObj)); side.addScaledVector(up, -side.dot(up)); if (side.lengthSq() < 1e-8) continue; side.normalize();
          const out = isR ? side : side.clone().negate();
          const fwd = isR ? new V().crossVectors(up, out) : new V().crossVectors(out, up);
          const des = down.clone().multiplyScalar(Math.cos(A.e)).addScaledVector(out, Math.sin(A.e)).addScaledVector(fwd, A.f || 0).normalize();
          rotWorld(bone, new Q().slerp(new Q().setFromUnitVectors(curDir, des), Math.min(1, A.w)));
          let hand = null, hb = 0; const cs = wp(child);
          for (const c of child.children) { const d = wp(c).distanceToSquared(cs); if (d > hb) { hb = d; hand = c; } }
          if (hand) {
            const cur2 = wp(hand).sub(cs).normalize();
            const des2 = des.clone().addScaledVector(fwd, A.bend || 0).normalize();
            rotWorld(child, new Q().slerp(new Q().setFromUnitVectors(cur2, des2), Math.min(1, A.w)));
            const pName = isR ? P.pR : P.pL;
            if (pName) {
              const ho = wp(hand), fd = wp(hand).sub(wp(child)).normalize();
              const fingers = hand.localToWorld(new V(isR ? -1 : 1, 0, 0)).sub(ho).normalize();
              const palm = hand.localToWorld(new V(0, 0, 1)).sub(ho).normalize();
              const want = pName === 'down' ? down.clone() : pName === 'up' ? up.clone() : pName === 'fwd' ? fwd.clone() : pName === 'back' ? fwd.clone().negate() : pName === 'out' ? out.clone() : out.clone().negate();
              want.addScaledVector(fd, -want.dot(fd));
              if (want.lengthSq() > 1e-4) {
                want.normalize();
                const q1 = new Q().setFromUnitVectors(fingers, fd);
                const p1 = palm.clone().applyQuaternion(q1); p1.addScaledVector(fd, -p1.dot(fd)); p1.normalize();
                const q2 = new Q().setFromUnitVectors(p1, want);
                rotWorld(hand, new Q().slerp(q2.multiply(q1), Math.min(1, A.w)));
              }
            }
          }
        }
      }

      H.emotes = { play: (id) => ensureDom() && play(EMOTES.find((e) => e.id === id)), get cur() { return cur; }, list: EMOTES.map((e) => e.id), lite: true };

      function applyPose() {
        if (!cur) return;
        const me = H.me(), o = cur.obj;
        const t = (performance.now() - cur.t0) / 1000 / cur.e.dur;
        let stop = t >= 1 ? 'done' : cur.cancel ? 'click' : !me || me.dead ? 'dead' : me.obj !== o ? 'model' : '';
        if (!stop && t > 0.15 && me.rigidBody && me.rigidBody.velocity) {
          const v = me.rigidBody.velocity;
          if (Math.hypot(v.x, v.z) > 1.5) stop = 'moved';
        }
        if (stop) { finish(); return; }
        const L = cur.last;
        const gameWrote = !L || o.position.x !== L.wx || o.position.y !== L.wy || o.position.z !== L.wz || o.rotation.y !== L.wyaw;
        const basePos = gameWrote ? o.position.clone() : L.basePos, baseYaw = gameWrote ? o.rotation.y : L.baseYaw;
        const P = pose(cur.e.id, t, cur.rnd);
        o.rotation.order = 'YXZ';
        o.rotation.set(P.pitch, baseYaw + P.yaw, P.roll);
        o.scale.set(cur.scale0.x * P.sx, cur.scale0.y * P.sy, cur.scale0.z * P.sz);
        const hip = 0.95;
        const v = tmpV().set(0, hip * P.sy, 0).applyQuaternion(o.quaternion);
        o.position.set(basePos.x + P.jx - v.x, basePos.y + hip + P.y - v.y, basePos.z + P.jz - v.z);
        o.updateMatrixWorld(true);
        try { solveBones(me, P); } catch (err) { /* optional */ }
        hideGear(me);
        const qb = quiverBone(me);
        if (qb) {
          if (!cur.quiver) cur.quiver = { b: qb, s: qb.scale.clone() };
          qb.scale.setScalar(0.0001); qb.updateMatrixWorld(true);
        }
        cur.last = { basePos, baseYaw, wx: o.position.x, wy: o.position.y, wz: o.position.z, wyaw: o.rotation.y };
        if (cur.hand === undefined) { try { cur.hand = handRig(me) || null; } catch (err) { cur.hand = null; } }
        if (cur.hand) {
          let ch = false;
          for (const side of ['L', 'R']) { const h = cur.hand.hands[side]; if (h) ch = shapeHand(cur.hand, h, GESTURE[side === 'L' ? P.gL : P.gR] || GESTURE.relax, 0.22) || ch; }
          if (ch) cur.hand.P.needsUpdate = true;
        }
        updateFx(cur.e.id, t, P, basePos);
        if (fx) fx.grp.updateMatrixWorld(true);
      }
    },
  });
})();

/* === N1_SUMI_UI_THEME_v1 === */
(function(){
  try {
    var FONT_ID = 'n1-rawbrush-font-css';
    var STYLE_ID = 'n1-sumi-theme-emotes-lite';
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
        st.textContent = `#n1-emote-wheel {
  background: rgba(14, 16, 21, 0.92) !important;
  color: #f4f2ec !important;
  border: 2px solid #c8a449 !important;
  border-radius: 2px !important;
  backdrop-filter: none !important;
  -webkit-backdrop-filter: none !important;
  box-shadow: inset 0 0 0 1px rgba(244, 226, 166, 0.22), 0 0 0 2px #08090c, 0 16px 42px rgba(0, 0, 0, 0.76) !important;
}
#n1-emote-wheel h1, #n1-emote-wheel h2, #n1-emote-wheel h3, #n1-emote-wheel .title, #n1-emote-wheel .hdr {
  font-family: 'N1RawBrush', system-ui, sans-serif !important;
  letter-spacing: 0.05em !important;
  color: #ffffff !important;
  text-shadow: 1px 1px 0 #08090c !important;
}
#n1-emote-wheel button {
  border-radius: 2px !important;
  border: 1px solid rgba(255, 255, 255, 0.26) !important;
  background: rgba(24, 27, 34, 0.92) !important;
  color: #f4f2ec !important;
  font-family: 'N1RawBrush', system-ui, sans-serif !important;
  letter-spacing: 0.04em !important;
  box-shadow: inset 0 0 0 1px rgba(0, 0, 0, 0.55) !important;
  transition: border-color .12s ease, background .12s ease, color .12s ease !important;
}
#n1-emote-wheel button:hover {
  border-color: #f4e2a6 !important;
  background: rgba(200, 164, 73, 0.28) !important;
  color: #ffe370 !important;
}
#n1-emote-wheel input[type='text'], #n1-emote-wheel input[type='number'], #n1-emote-wheel select {
  background: rgba(10, 12, 16, 0.94) !important;
  color: #52f0f0 !important;
  border: 1px solid rgba(200, 164, 73, 0.5) !important;
  border-radius: 2px !important;
}
#n1-emote-wheel input[type='range'], #n1-emote-wheel input[type='checkbox'] {
  accent-color: #c8a449 !important;
}
#n1-emote-wheel { border-radius: 50% !important; border: 2px solid #c8a449 !important; box-shadow: inset 0 0 0 1px rgba(244,226,166,.28), 0 0 0 2px #08090c, 0 14px 36px rgba(0,0,0,.78) !important; font-family: 'N1RawBrush', sans-serif !important; }`;
        head.appendChild(st);
      }
    };
    inject();
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', inject, { once: true });
  } catch (e) {}
})();
/* === /N1_SUMI_UI_THEME_v1 === */
