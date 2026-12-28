// ==UserScript==
// @name         N1 Sound Studio (Custom SFX & Mixer)
// @namespace    shellne.n1.sound-studio
// @version      1.0.1
// @description  Custom synthesized sound packs & per-event volume/pitch mixer for Narrow One (Bow Shot, Hit, Headshot, Kill with streak pitch climb, Melee Hit, Flag Events). Ultra-lightweight WebAudio, zero external files, works on PC, Mac & Mobile.
// @author       shellne
// @match        *://narrow.one/*
// @grant        none
// @run-at       document-start
// @inject-into  page
// @noframes
// @downloadURL  https://raw.githubusercontent.com/4wmb9h9g77-jpg/narrow-one-mods/main/mods/n1-sound-studio.user.js
// @updateURL    https://raw.githubusercontent.com/4wmb9h9g77-jpg/narrow-one-mods/main/mods/n1-sound-studio.user.js
// ==/UserScript==
// Standalone Narrow One mod by shellne. Audio on your device only; nothing is sent anywhere.
// Open mixer with the bottom-right "SFX" button, Alt+K (Mac: Option+K), or Ctrl+Shift+K.
(function __n1BootSoundStudio() {
  'use strict';
  if (window.top !== window) return;

  // Stay / iOS Safari Isolated-World auto-escape
  if (!window.__N1_SFX_IN_PAGE__) {
    const injectPage = () => {
      const parent = document.head || document.documentElement;
      if (!parent) { document.addEventListener('DOMContentLoaded', injectPage, { once: true }); return; }
      const s = document.createElement('script');
      s.textContent = 'window.__N1_SFX_IN_PAGE__=1;(' + __n1BootSoundStudio.toString() + ')();';
      parent.appendChild(s);
      s.remove();
    };
    let inPage = false;
    try {
      const parent = document.head || document.documentElement;
      if (parent) {
        const probe = document.createElement('script');
        probe.textContent = 'window.__N1_SFX_PROBE__=1;';
        parent.appendChild(probe);
        probe.remove();
        inPage = !!window.__N1_SFX_PROBE__;
        try { delete window.__N1_SFX_PROBE__; } catch (e) {}
      }
    } catch (e) {}
    if (!inPage) { injectPage(); return; }
    window.__N1_SFX_IN_PAGE__ = 1;
  }

  if (window.__N1_SOUND_STUDIO__) return;

  // ------------------------------------------------------------------
  // Config & Themes
  // ------------------------------------------------------------------
  const STORE_KEY = 'n1_sound_studio_v1';
  const THEMES = [
    { id: 'cyber',    label: 'Cyber' },
    { id: 'tactical', label: 'Tactical' },
    { id: 'fantasy',  label: 'Fantasy' },
    { id: 'arcade',   label: 'Arcade' },
    { id: 'soft',     label: 'Soft' },
  ];
  const EVENTS = [
    { id: 'shot',     label: 'Bow Shot' },
    { id: 'hit',      label: 'Body Hit' },
    { id: 'headshot', label: 'Headshot' },
    { id: 'kill',     label: 'Kill (Streak Pitch)' },
    { id: 'melee',    label: 'Melee Hit' },
    { id: 'flag',     label: 'Flag Grab / Cap' },
  ];

  const DEFAULTS = {
    enabled: true,
    masterVol: 0.75,
    streakClimb: true,
    ev: {
      shot:     { on: true, theme: 'tactical', vol: 0.55, pitch: 1.0 },
      hit:      { on: true, theme: 'tactical', vol: 0.85, pitch: 1.0 },
      headshot: { on: true, theme: 'tactical', vol: 1.0,  pitch: 1.0 },
      kill:     { on: true, theme: 'tactical', vol: 1.0,  pitch: 1.0 },
      melee:    { on: true, theme: 'tactical', vol: 0.8,  pitch: 1.0 },
      flag:     { on: true, theme: 'fantasy',  vol: 0.85, pitch: 1.0 },
    },
  };

  function loadCfg() {
    try {
      const raw = JSON.parse(localStorage.getItem(STORE_KEY) || '{}');
      const out = Object.assign({}, DEFAULTS, raw);
      out.ev = Object.assign({}, DEFAULTS.ev);
      if (raw.ev) {
        for (const e of EVENTS) out.ev[e.id] = Object.assign({}, DEFAULTS.ev[e.id], raw.ev[e.id] || {});
      }
      return out;
    } catch (e) { return JSON.parse(JSON.stringify(DEFAULTS)); }
  }
  const cfg = loadCfg();
  function saveCfg() { try { localStorage.setItem(STORE_KEY, JSON.stringify(cfg)); } catch (e) {} }
  window.__N1_SOUND_STUDIO__ = { version: '1.0.0', cfg };

  // ------------------------------------------------------------------
  // WebAudio Synthesizer (zero external files, iOS Safari auto-unlock)
  // ------------------------------------------------------------------
  let actx = null, masterGain = null, noiseBuf = null;
  function getAudio() {
    try {
      if (!actx) {
        actx = new (window.AudioContext || window.webkitAudioContext)();
        const comp = actx.createDynamicsCompressor();
        comp.threshold.value = -16; comp.ratio.value = 5;
        masterGain = actx.createGain();
        masterGain.gain.value = cfg.masterVol;
        masterGain.connect(comp); comp.connect(actx.destination);
      }
      if (actx.state === 'suspended') actx.resume();
      if (masterGain) masterGain.gain.value = cfg.masterVol;
      return actx;
    } catch (e) { return null; }
  }
  function unlockAudio() { getAudio(); }
  window.addEventListener('touchstart', unlockAudio, { passive: true, capture: true });
  window.addEventListener('pointerdown', unlockAudio, { passive: true, capture: true });

  function getNoise(a) {
    if (!noiseBuf || noiseBuf.sampleRate !== a.sampleRate) {
      noiseBuf = a.createBuffer(1, Math.floor(a.sampleRate * 0.4), a.sampleRate);
      const d = noiseBuf.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    }
    const s = a.createBufferSource(); s.buffer = noiseBuf; return s;
  }

  function tone(a, t, type, f0, f1, dur, gainVal) {
    const o = a.createOscillator(), g = a.createGain();
    o.type = type;
    o.frequency.setValueAtTime(Math.max(30, f0), t);
    if (f1 && f1 !== f0) o.frequency.exponentialRampToValueAtTime(Math.max(30, f1), t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(gainVal, t + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(masterGain);
    o.start(t); o.stop(t + dur + 0.02);
  }
  function burst(a, t, filterType, freq, q, dur, gainVal) {
    const n = getNoise(a), f = a.createBiquadFilter(), g = a.createGain();
    f.type = filterType; f.frequency.setValueAtTime(freq, t); f.Q.value = q;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(gainVal, t + 0.003);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    n.connect(f); f.connect(g); g.connect(masterGain);
    n.start(t); n.stop(t + dur + 0.02);
  }

  function playEvent(evId, opts) {
    if (!cfg.enabled && !(opts && opts.preview)) return;
    const ec = cfg.ev[evId];
    if (!ec || (!ec.on && !(opts && opts.preview))) return;
    const a = getAudio(); if (!a) return;
    const t = a.currentTime + 0.002;
    const v = Math.max(0, Math.min(1.5, ec.vol));
    const streak = (opts && opts.streak) || 1;
    const climb = (evId === 'kill' && cfg.streakClimb) ? Math.pow(2, Math.min(6, streak - 1) / 12) : 1;
    const p = ec.pitch * climb;
    const th = ec.theme;

    if (evId === 'shot') {
      if (th === 'cyber') { tone(a, t, 'sawtooth', 980 * p, 240 * p, 0.09, 0.22 * v); burst(a, t, 'highpass', 2400, 1.5, 0.05, 0.14 * v); }
      else if (th === 'tactical') { burst(a, t, 'bandpass', 1800 * p, 1.2, 0.06, 0.26 * v); tone(a, t, 'triangle', 260 * p, 85 * p, 0.07, 0.24 * v); }
      else if (th === 'fantasy') { tone(a, t, 'sine', 660 * p, 990 * p, 0.11, 0.16 * v); burst(a, t, 'bandpass', 3200, 2.2, 0.09, 0.12 * v); }
      else if (th === 'arcade') { tone(a, t, 'square', 820 * p, 260 * p, 0.08, 0.16 * v); }
      else { tone(a, t, 'sine', 420 * p, 220 * p, 0.08, 0.15 * v); }
    } else if (evId === 'hit') {
      if (th === 'cyber') { tone(a, t, 'triangle', 1200 * p, 680 * p, 0.06, 0.3 * v); burst(a, t, 'highpass', 3200, 1.0, 0.03, 0.16 * v); }
      else if (th === 'tactical') { burst(a, t, 'bandpass', 2600 * p, 2.0, 0.035, 0.34 * v); tone(a, t, 'sine', 920 * p, 480 * p, 0.05, 0.28 * v); }
      else if (th === 'fantasy') { tone(a, t, 'sine', 1046 * p, 1318 * p, 0.09, 0.22 * v); }
      else if (th === 'arcade') { tone(a, t, 'square', 640 * p, 960 * p, 0.06, 0.2 * v); }
      else { tone(a, t, 'sine', 620 * p, 440 * p, 0.06, 0.22 * v); }
    } else if (evId === 'headshot') {
      if (th === 'cyber') { tone(a, t, 'triangle', 1560 * p, 2340 * p, 0.14, 0.32 * v); tone(a, t + 0.03, 'sine', 2600 * p, 2600 * p, 0.16, 0.24 * v); }
      else if (th === 'tactical') { tone(a, t, 'triangle', 1850 * p, 1780 * p, 0.15, 0.36 * v); tone(a, t, 'sine', 3120 * p, 2950 * p, 0.12, 0.25 * v); burst(a, t, 'highpass', 4200, 1.5, 0.04, 0.2 * v); }
      else if (th === 'fantasy') { tone(a, t, 'sine', 1318 * p, 1318 * p, 0.18, 0.24 * v); tone(a, t + 0.04, 'sine', 1975 * p, 1975 * p, 0.22, 0.24 * v); }
      else if (th === 'arcade') { tone(a, t, 'square', 980 * p, 980 * p, 0.05, 0.2 * v); tone(a, t + 0.05, 'square', 1480 * p, 1480 * p, 0.1, 0.22 * v); }
      else { tone(a, t, 'sine', 1174 * p, 1567 * p, 0.14, 0.25 * v); }
    } else if (evId === 'kill') {
      if (th === 'cyber') { tone(a, t, 'sawtooth', 523 * p, 784 * p, 0.18, 0.22 * v); tone(a, t + 0.06, 'triangle', 1046 * p, 1568 * p, 0.22, 0.28 * v); }
      else if (th === 'tactical') { tone(a, t, 'triangle', 587 * p, 587 * p, 0.22, 0.32 * v); tone(a, t + 0.045, 'sine', 880 * p, 880 * p, 0.26, 0.3 * v); tone(a, t + 0.09, 'sine', 1760 * p, 1760 * p, 0.22, 0.22 * v); }
      else if (th === 'fantasy') { tone(a, t, 'sine', 523 * p, 523 * p, 0.25, 0.22 * v); tone(a, t + 0.06, 'sine', 659 * p, 659 * p, 0.25, 0.22 * v); tone(a, t + 0.12, 'sine', 1046 * p, 1046 * p, 0.32, 0.26 * v); }
      else if (th === 'arcade') { tone(a, t, 'square', 523 * p, 523 * p, 0.06, 0.18 * v); tone(a, t + 0.06, 'square', 659 * p, 659 * p, 0.06, 0.18 * v); tone(a, t + 0.12, 'square', 1046 * p, 1046 * p, 0.14, 0.22 * v); }
      else { tone(a, t, 'sine', 523 * p, 784 * p, 0.22, 0.24 * v); }
    } else if (evId === 'melee') {
      if (th === 'cyber') { tone(a, t, 'sawtooth', 420 * p, 110 * p, 0.11, 0.28 * v); burst(a, t, 'bandpass', 1500, 1.4, 0.07, 0.24 * v); }
      else if (th === 'tactical') { burst(a, t, 'lowpass', 1200 * p, 1.0, 0.09, 0.36 * v); tone(a, t, 'triangle', 190 * p, 65 * p, 0.11, 0.34 * v); }
      else if (th === 'fantasy') { tone(a, t, 'triangle', 740 * p, 310 * p, 0.13, 0.26 * v); }
      else if (th === 'arcade') { tone(a, t, 'square', 320 * p, 110 * p, 0.1, 0.24 * v); }
      else { tone(a, t, 'sine', 240 * p, 95 * p, 0.1, 0.24 * v); }
    } else if (evId === 'flag') {
      if (th === 'cyber') { tone(a, t, 'triangle', 659 * p, 987 * p, 0.16, 0.24 * v); tone(a, t + 0.1, 'triangle', 987 * p, 1318 * p, 0.22, 0.26 * v); }
      else if (th === 'fantasy' || th === 'tactical') { tone(a, t, 'sine', 587 * p, 587 * p, 0.18, 0.22 * v); tone(a, t + 0.09, 'sine', 880 * p, 880 * p, 0.2, 0.24 * v); tone(a, t + 0.18, 'sine', 1174 * p, 1174 * p, 0.32, 0.26 * v); }
      else if (th === 'arcade') { tone(a, t, 'square', 587 * p, 587 * p, 0.07, 0.18 * v); tone(a, t + 0.08, 'square', 880 * p, 880 * p, 0.07, 0.18 * v); tone(a, t + 0.16, 'square', 1174 * p, 1174 * p, 0.16, 0.2 * v); }
      else { tone(a, t, 'sine', 587 * p, 880 * p, 0.24, 0.22 * v); }
    }
  }

  // ------------------------------------------------------------------
  // Hook ONLY our own outgoing shots/hits (WebSocket.send) & score popups
  // ------------------------------------------------------------------
  let myId = -1;
  const WSP = WebSocket.name === 'N1WS' ? Object.getPrototypeOf(WebSocket.prototype) : WebSocket.prototype;
  const origSend = WSP.send;
  WSP.send = function (data) {
    try {
      if (cfg.enabled) {
        let u32 = null, buf = null;
        if (data instanceof Uint32Array) { u32 = data; buf = data.buffer; }
        else if (data instanceof ArrayBuffer && data.byteLength >= 4) { buf = data; u32 = new Uint32Array(data, 0, Math.floor(data.byteLength / 4)); }
        if (u32 && u32.length) {
          const type = u32[0];
          if (type === 3 && buf.byteLength === 22) {
            myId = new Uint16Array(buf, 0, 11)[2];
            playEvent('shot');
          } else if (type === 7 && u32.length >= 6) {
            if (myId <= 0 || u32[3] === myId) playEvent(u32[5] === 2 ? 'headshot' : 'hit');
          } else if (type === 27) {
            playEvent('melee');
          }
        }
      }
    } catch (e) {}
    return origSend.call(this, data);
  };

  // Watch own score popups for kills & flag events
  let streak = 0, lastKillAt = 0;
  const obs = new MutationObserver((muts) => {
    if (!cfg.enabled) return;
    for (const m of muts) for (const n of m.addedNodes) {
      if (!(n instanceof HTMLElement) || !n.classList.contains('scoreOffsetNotification')) continue;
      setTimeout(() => {
        const txt = (n.textContent || '').trim();
        if (/^(Carrier )?Kill/.test(txt)) {
          const t = performance.now();
          streak = (t - lastKillAt < 5000) ? streak + 1 : 1;
          lastKillAt = t;
          playEvent('kill', { streak });
        } else if (/^(Capture|Flag Return|Grab)/.test(txt)) {
          playEvent('flag');
        }
      }, 20);
    }
  });

  // ------------------------------------------------------------------
  // UI (Custom Inline SVG Icons, Mobile & Desktop Friendly)
  // ------------------------------------------------------------------
  const SVG_SFX = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M15.5 8.5a5 5 0 0 1 0 7"/><path d="M19 5a10 10 0 0 1 0 14"/></svg>';
  const SVG_PLAY = '<svg width="11" height="11" viewBox="0 0 24 24" fill="currentColor"><polygon points="6 4 20 12 6 20 6 4"/></svg>';
  const SVG_CLOSE = '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>';

  const CSS = `
    #n1-sfx-fab {
      position: fixed; right: 14px; bottom: 152px; z-index: 2147482610;
      display: inline-flex; align-items: center; gap: 6px;
      padding: 7px 11px; border-radius: 999px; border: 1px solid rgba(167,139,250,.55);
      background: rgba(13,15,30,.84); color: #ede9fe; font: 700 11px/1 system-ui,-apple-system,sans-serif;
      letter-spacing: .8px; cursor: pointer;
      box-shadow: 0 4px 16px rgba(0,0,0,.45); user-select: none; -webkit-tap-highlight-color: transparent;
    }
    #n1-sfx-fab.off { opacity: .55; }
    #n1-sfx-panel {
      position: fixed; right: 14px; bottom: 192px; z-index: 2147482611;
      width: min(360px, calc(100vw - 24px)); max-height: min(76vh, 580px); overflow-y: auto;
      background: rgba(11,14,28,.95); color: #e2e8f0; border: 1px solid rgba(167,139,250,.38);
      border-radius: 14px; padding: 14px; font: 500 12px/1.4 system-ui,-apple-system,sans-serif;
      box-shadow: 0 18px 48px rgba(0,0,0,.68); display: none;
    }
    #n1-sfx-panel.open { display: block; }
    #n1-sfx-panel .hdr { display: flex; align-items: center; justify-content: space-between; margin-bottom: 10px; }
    #n1-sfx-panel .title { display: inline-flex; align-items: center; gap: 6px; font: 800 13px/1 system-ui,sans-serif; letter-spacing: .9px; color: #c4b5fd; }
    #n1-sfx-panel .sec { margin: 10px 0 6px; font: 700 10px/1 system-ui,sans-serif; letter-spacing: 1.1px; color: #94a3b8; text-transform: uppercase; }
    #n1-sfx-panel .row { display: flex; align-items: center; justify-content: space-between; gap: 8px; margin: 6px 0; }
    #n1-sfx-panel .chips { display: flex; flex-wrap: wrap; gap: 5px; }
    #n1-sfx-panel button.chip {
      display: inline-flex; align-items: center; gap: 4px;
      background: rgba(30,41,59,.9); color: #f1f5f9; border: 1px solid rgba(148,163,184,.3);
      border-radius: 8px; padding: 5px 9px; font: 600 11px/1.2 system-ui,sans-serif; cursor: pointer;
    }
    #n1-sfx-panel button.chip.act { background: rgba(167,139,250,.24); border-color: #a78bfa; color: #f5f3ff; }
    #n1-sfx-panel select {
      background: rgba(30,41,59,.92); color: #f8fafc; border: 1px solid rgba(148,163,184,.3);
      border-radius: 7px; padding: 4px 7px; font: 600 11px/1.2 system-ui,sans-serif;
    }
    #n1-sfx-panel .ev-card { padding: 8px 9px; border-radius: 9px; background: rgba(15,23,42,.82); border: 1px solid rgba(148,163,184,.16); margin-bottom: 6px; }
    #n1-sfx-panel .ev-top { display: flex; align-items: center; justify-content: space-between; gap: 6px; margin-bottom: 5px; }
    #n1-sfx-panel .ev-sliders { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; font-size: 10px; color: #94a3b8; }
    #n1-sfx-panel .ev-sliders input { width: 100%; }
    #n1-sfx-panel .hint { margin-top: 8px; font-size: 10px; color: #64748b; }
  `;

  let fab = null, panel = null;
  function togglePanel(force) {
    if (!panel) return;
    const open = typeof force === 'boolean' ? force : !panel.classList.contains('open');
    panel.classList.toggle('open', open);
    if (open) renderPanel();
  }

  function renderPanel() {
    if (!panel) return;
    panel.innerHTML = `
      <div class="hdr">
        <span class="title">${SVG_SFX}<span>SOUND STUDIO</span></span>
        <div style="display:flex;gap:5px;align-items:center">
          <button class="chip ${cfg.enabled ? 'act' : ''}" id="sfx-on">${cfg.enabled ? 'ON' : 'OFF'}</button>
          <button class="chip" id="sfx-x">${SVG_CLOSE}</button>
        </div>
      </div>

      <div class="sec">Apply Theme to All Events</div>
      <div class="chips" id="sfx-all">
        ${THEMES.map((t) => `<button class="chip" data-th="${t.id}">${t.label}</button>`).join('')}
      </div>

      <div class="row" style="margin-top:8px">
        <span>Master Volume (${Math.round(cfg.masterVol * 100)}%)</span>
        <input type="range" id="sfx-mvol" min="0" max="150" step="5" value="${Math.round(cfg.masterVol * 100)}">
      </div>
      <div class="row">
        <span>Kill Streak Pitch Climb</span>
        <button class="chip ${cfg.streakClimb ? 'act' : ''}" id="sfx-sc">${cfg.streakClimb ? 'ON' : 'OFF'}</button>
      </div>

      <div class="sec">Per-Event Mixer</div>
      ${EVENTS.map((e) => {
        const c = cfg.ev[e.id];
        return `<div class="ev-card">
          <div class="ev-top">
            <label style="display:inline-flex;align-items:center;gap:6px;font-weight:700"><input type="checkbox" data-on="${e.id}" ${c.on ? 'checked' : ''}>${e.label}</label>
            <div style="display:flex;gap:5px;align-items:center">
              <select data-sel="${e.id}">${THEMES.map((t) => `<option value="${t.id}"${t.id === c.theme ? ' selected' : ''}>${t.label}</option>`).join('')}</select>
              <button class="chip" data-play="${e.id}" title="Preview" style="padding:4px 7px">${SVG_PLAY}</button>
            </div>
          </div>
          <div class="ev-sliders">
            <label>Vol ${Math.round(c.vol * 100)}%<input type="range" data-vol="${e.id}" min="0" max="150" step="5" value="${Math.round(c.vol * 100)}"></label>
            <label>Pitch ${c.pitch.toFixed(2)}x<input type="range" data-pit="${e.id}" min="60" max="150" step="5" value="${Math.round(c.pitch * 100)}"></label>
          </div>
        </div>`;
      }).join('')}
      <div class="hint">Synthesized locally via WebAudio (no external audio files). Hotkey: Alt+K (Mac: Option+K) or Ctrl+Shift+K.</div>
    `;

    const $ = (s) => panel.querySelector(s);
    $('#sfx-x').onclick = () => togglePanel(false);
    $('#sfx-on').onclick = () => { cfg.enabled = !cfg.enabled; saveCfg(); if (fab) fab.classList.toggle('off', !cfg.enabled); renderPanel(); };
    $('#sfx-sc').onclick = () => { cfg.streakClimb = !cfg.streakClimb; saveCfg(); renderPanel(); };
    $('#sfx-mvol').oninput = (e) => { cfg.masterVol = Number(e.target.value) / 100; saveCfg(); };
    panel.querySelectorAll('[data-th]').forEach((b) => {
      b.onclick = () => {
        for (const e of EVENTS) cfg.ev[e.id].theme = b.dataset.th;
        saveCfg(); renderPanel(); playEvent('headshot', { preview: true });
      };
    });
    panel.querySelectorAll('[data-on]').forEach((el) => { el.onchange = () => { cfg.ev[el.dataset.on].on = el.checked; saveCfg(); }; });
    panel.querySelectorAll('[data-sel]').forEach((el) => { el.onchange = () => { cfg.ev[el.dataset.sel].theme = el.value; saveCfg(); playEvent(el.dataset.sel, { preview: true }); }; });
    panel.querySelectorAll('[data-play]').forEach((el) => { el.onclick = () => playEvent(el.dataset.play, { preview: true, streak: el.dataset.play === 'kill' ? 2 : 1 }); });
    panel.querySelectorAll('[data-vol]').forEach((el) => { el.oninput = () => { cfg.ev[el.dataset.vol].vol = Number(el.value) / 100; saveCfg(); }; });
    panel.querySelectorAll('[data-pit]').forEach((el) => { el.oninput = () => { cfg.ev[el.dataset.pit].pitch = Number(el.value) / 100; saveCfg(); }; });
  }

  function mount() {
    if (document.getElementById('n1-sfx-fab')) return;
    const st = document.createElement('style'); st.id = 'n1-sfx-css'; st.textContent = CSS;
    (document.head || document.documentElement).appendChild(st);

    fab = document.createElement('button');
    fab.id = 'n1-sfx-fab';
    fab.innerHTML = `${SVG_SFX}<span>SFX</span>`;
    fab.classList.toggle('off', !cfg.enabled);
    fab.addEventListener('click', (e) => { e.stopPropagation(); togglePanel(); });
    document.body.appendChild(fab);

    panel = document.createElement('div');
    panel.id = 'n1-sfx-panel';
    panel.addEventListener('pointerdown', (e) => e.stopPropagation());
    panel.addEventListener('keydown', (e) => e.stopPropagation());
    document.body.appendChild(panel);
    obs.observe(document.body, { childList: true, subtree: true });
  }

  window.addEventListener('keydown', (e) => {
    const tag = document.activeElement && document.activeElement.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
    if ((e.altKey && !e.ctrlKey && !e.metaKey && e.code === 'KeyK') || (e.ctrlKey && e.shiftKey && !e.altKey && e.code === 'KeyK')) {
      e.preventDefault(); togglePanel();
    } else if (e.code === 'Escape' && panel && panel.classList.contains('open')) {
      togglePanel(false);
    }
  }, true);

  if (document.body) mount(); else document.addEventListener('DOMContentLoaded', mount, { once: true });
})();

/* === N1_SUMI_UI_THEME_v1 === */
(function(){
  try {
    var FONT_ID = 'n1-rawbrush-font-css';
    var STYLE_ID = 'n1-sumi-theme-sound-studio';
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
        st.textContent = `#n1-sfx-panel {
  background: rgba(14, 16, 21, 0.92) !important;
  color: #f4f2ec !important;
  border: 2px solid #c8a449 !important;
  border-radius: 2px !important;
  backdrop-filter: none !important;
  -webkit-backdrop-filter: none !important;
  box-shadow: inset 0 0 0 1px rgba(244, 226, 166, 0.22), 0 0 0 2px #08090c, 0 16px 42px rgba(0, 0, 0, 0.76) !important;
}
#n1-sfx-panel h1, #n1-sfx-panel h2, #n1-sfx-panel h3, #n1-sfx-panel .title, #n1-sfx-panel .hdr {
  font-family: 'N1RawBrush', system-ui, sans-serif !important;
  letter-spacing: 0.05em !important;
  color: #ffffff !important;
  text-shadow: 1px 1px 0 #08090c !important;
}
#n1-sfx-panel button {
  border-radius: 2px !important;
  border: 1px solid rgba(255, 255, 255, 0.26) !important;
  background: rgba(24, 27, 34, 0.92) !important;
  color: #f4f2ec !important;
  font-family: 'N1RawBrush', system-ui, sans-serif !important;
  letter-spacing: 0.04em !important;
  box-shadow: inset 0 0 0 1px rgba(0, 0, 0, 0.55) !important;
  transition: border-color .12s ease, background .12s ease, color .12s ease !important;
}
#n1-sfx-panel button:hover {
  border-color: #f4e2a6 !important;
  background: rgba(200, 164, 73, 0.28) !important;
  color: #ffe370 !important;
}
#n1-sfx-panel input[type='text'], #n1-sfx-panel input[type='number'], #n1-sfx-panel select {
  background: rgba(10, 12, 16, 0.94) !important;
  color: #52f0f0 !important;
  border: 1px solid rgba(200, 164, 73, 0.5) !important;
  border-radius: 2px !important;
}
#n1-sfx-panel input[type='range'], #n1-sfx-panel input[type='checkbox'] {
  accent-color: #c8a449 !important;
}
#n1-sfx-fab {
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
#n1-sfx-fab:hover {
  background: url(data:image/webp;base64,UklGRpIDAABXRUJQVlA4WAoAAAAQAAAAnwAAoQAAQUxQSFgBAAABgBzbdtvm9+Psnky8B+Wc1bejAj7g3Z8PYhMRjNi2jSMDAdruUH+79xf78jBiZEwhGQcxVwBIEABTlI72K7lpkYFKLEeb/BulX1AuCqf5MVsuyQwHw2EyGsbxu8joYloOIt3P549Z+fyZi+DyczErP5eleSxEgnmF7iOax8B9xOqF/R4rEZgH3Qd8x/JO5W7If8V952UrE3Ffg+5rsHqB8/DfcUnzYGEhqF7YPBqsW+YmNnq/RdB2V1uKRP/hvm423+u2aLus7DuvaB/njfaV/u+5Kv+dd/uP/m+1Gn7un82DWLdlcaftPvew8OB3rdA+rpu13+ve/d53P5Z9IAPnrebB+y6s27IWof++S2deI/jvu5fO6zbvvwr3MruYlrPI05iRCCldSIGWgFIgUfrpBnOL7p4Q1HJILYBALgaErEVqCSCz09PK55AJqhDKqCDUpXzENzEvAlZQOCAUAgAAkBEAnQEqoACiAD5JHIlEoqEKmBQCQllbrpdiBO3bXTrAfwqKyOIHL1gxxflfoPjIHvpAmn2bSWTsvX2X3mxPl1zlEzI6uZP2RJfBZYmWnjQwMKHEC6qLtJZYPIUjlJLL32AmY5jeuWjO0yKok5Dpf/18AL03AwTAC54t1s4+cmYn1PIayt4mwZwx9ypsULy5gCngWgAA/v+E/0jitCaODNiWi1IwVsn2ax46A8llXYLGA/j8ofAQes/48ie5d9OmiopMT9tACxGztO5Gb1Gx0jyHnnT9THRlpHfRGhtd37QINyF28UJOhRKFJqfdRM/LJDVRRlNsrH6/6w0zp7joRbxa71mX9drFybV/cht15DP7AO0v46Wioq+xLbX3xfjjEar6EBRa3ANlh+8AKnGJRK3sB0a9m5Im2XEksfzFckVCS9VDfoAw3FteSkJfnAIAJ6ve6KIJ9l9aINf15GnhV1rFJmn+8S3mwlzTecO2zWaEJCEzcN9Mdx+IyGtcrS9rTsadPO0fP0eJBAFLNUEuyQB1zcAKBc4P0T9WIPbRWRwWpnCT819twWD+JJkCNzPq/5iX5XLgLGgPLOVsMotVMsz3/eq355RQEx4vIP54fvSVhvwDE8HxrDhZ2TEwKC9H6Hd/JfvQkWICIlK+A1MRosdmYBtfeH+68acAj0Lz5lDJho9CfgC0CCza6b68elwMGAAAAA==) center/100% 100% no-repeat, #c8a449 !important;
  color: #12110e !important;
  border-color: #f4e2a6 !important;
  text-shadow: none !important;
}`;
        head.appendChild(st);
      }
    };
    inject();
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', inject, { once: true });
  } catch (e) {}
})();
/* === /N1_SUMI_UI_THEME_v1 === */
