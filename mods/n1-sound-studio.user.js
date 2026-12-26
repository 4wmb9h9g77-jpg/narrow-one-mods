// ==UserScript==
// @name         N1 Sound Studio (Custom SFX & Mixer)
// @namespace    shellne.n1.sound-studio
// @version      1.0.0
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
      letter-spacing: .8px; cursor: pointer; backdrop-filter: blur(8px);
      box-shadow: 0 4px 16px rgba(0,0,0,.45); user-select: none; -webkit-tap-highlight-color: transparent;
    }
    #n1-sfx-fab.off { opacity: .55; }
    #n1-sfx-panel {
      position: fixed; right: 14px; bottom: 192px; z-index: 2147482611;
      width: min(360px, calc(100vw - 24px)); max-height: min(76vh, 580px); overflow-y: auto;
      background: rgba(11,14,28,.95); color: #e2e8f0; border: 1px solid rgba(167,139,250,.38);
      border-radius: 14px; padding: 14px; font: 500 12px/1.4 system-ui,-apple-system,sans-serif;
      box-shadow: 0 18px 48px rgba(0,0,0,.68); backdrop-filter: blur(14px); display: none;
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
