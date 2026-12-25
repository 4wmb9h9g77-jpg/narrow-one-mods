// ==UserScript==
// @name         N1 Squad Guard
// @namespace    shellne.n1.squad-guard
// @version      1.2.1
// @description  Prevents squad match splits, lets you request a new squad code in-match, and can force-show squad chat.
// @author       shellne
// @match        *://narrow.one/*
// @grant        none
// @run-at       document-start
// @inject-into  page
// @noframes
// @downloadURL  https://raw.githubusercontent.com/4wmb9h9g77-jpg/narrow-one-mods/main/mods/n1-squad-guard.user.js
// @updateURL    https://raw.githubusercontent.com/4wmb9h9g77-jpg/narrow-one-mods/main/mods/n1-squad-guard.user.js
// ==/UserScript==
// Standalone Narrow One mod by shellne. Works on its own; install as many N1 mods as you like (they share one engine hook).
// Everything runs locally in your browser.
(function __n1BootSquadGuard() {
  'use strict';
  if (window.top !== window) return;
  if (!window.__N1_SG_IN_PAGE__) {
    const injectPage = () => {
      const parent = document.head || document.documentElement;
      if (!parent) { document.addEventListener('DOMContentLoaded', injectPage, { once: true }); return; }
      const s = document.createElement('script');
      s.textContent = 'window.__N1_SG_IN_PAGE__=1;(' + __n1BootSquadGuard.toString() + ')();';
      parent.appendChild(s);
      s.remove();
    };
    let inPage = false;
    try {
      const parent = document.head || document.documentElement;
      if (parent) {
        const probe = document.createElement('script');
        probe.textContent = 'window.__N1_SG_PROBE__=1;';
        parent.appendChild(probe);
        probe.remove();
        inPage = !!window.__N1_SG_PROBE__;
        try { delete window.__N1_SG_PROBE__; } catch (e) {}
      }
    } catch (e) {}
    if (!inPage) { injectPage(); return; }
    window.__N1_SG_IN_PAGE__ = 1;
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

  // ===== Squad Guard =====
  reg({
    id: 'squad-guard',
    group: 'SQUAD',
    kind: 'reload',
    def: true,
    name: 'Squad Guard',
    desc: 'Fixes joinSquad/updateQueueState race, holds auto-start after matches, and lets you request a fresh squad code in the current match.',
    start() {
      const STORE_KEY = 'n1_squad_guard_cfg_v1';
      const QUEUE_HOLD_MS = 1800;

      const loadCfg = () => {
        try {
          const raw = localStorage.getItem(STORE_KEY);
          if (raw) return Object.assign({ holdAutoStart: true, queueOrderFix: true, forceChat: true }, JSON.parse(raw));
        } catch (e) { /* ignore */ }
        return { holdAutoStart: true, queueOrderFix: true, forceChat: true };
      };
      const saveCfg = () => {
        try { localStorage.setItem(STORE_KEY, JSON.stringify(cfg)); } catch (e) { /* ignore */ }
      };

      const cfg = loadCfg();
      const state = {
        lastStatus: '',
        statusUntil: 0,
        panelOpen: false,
        pendingNewCode: false,
        prevCodeBeforeReq: null,
        reqTimer: null,
        stats: { queueDelayed: 0, autoStartBlocked: 0, newCodeReqs: 0 },
      };

      const log = (...args) => console.log('%c[Squad Guard]', 'color:#38bdf8;font-weight:bold;', ...args);

      const setStatus = (msg, ttlMs = 4500) => {
        state.lastStatus = msg;
        state.statusUntil = Date.now() + ttlMs;
        updateUI();
      };

      const getCurrentSquadId = () => {
        const sm = H.mo()?.network?.squadManager;
        if (sm) {
          const id = sm.matchmakeServerSquadId || sm.gameServerSquadId || sm.userVisibleSquadId;
          if (id) return id;
        }
        const hash = window.location.hash;
        if (hash && hash.length > 1 && hash.length <= 9) return hash.slice(1);
        return null;
      };

      const copyText = (text) => {
        if (!text || !navigator.clipboard) return;
        navigator.clipboard.writeText(text).catch(() => {});
      };

      // Wrap current WebSocket (preserving N1WS / any other mod wrapper)
      const PrevWS = window.WebSocket;
      class SquadGuardWS extends PrevWS {
        constructor(url, protocols) {
          if (protocols !== undefined) super(url, protocols);
          else super(url);

          this._sgIsMM = typeof url === 'string' && url.includes('matchmaking');
          this._sgJoinSent = false;
          this._sgAwaitingAck = false;
          this._sgHeldQueuePayload = null;
          this._sgQueueTimer = null;

          if (!this._sgIsMM) {
            // Game server socket: listen for packet 27 (new squad id) and 28 (squad error)
            this.addEventListener('message', (ev) => {
              if (!state.pendingNewCode || !(ev.data instanceof ArrayBuffer) || ev.data.byteLength < 8) return;
              const view = new Uint32Array(ev.data, 0, 2);
              const op = view[0];
              if (op === 27 || op === 28) {
                const len = view[1];
                if (ev.data.byteLength < 8 + len) return;
                const text = new TextDecoder().decode(new Uint8Array(ev.data, 8, len));
                state.pendingNewCode = false;
                if (state.reqTimer) { clearTimeout(state.reqTimer); state.reqTimer = null; }
                if (op === 27) {
                  copyText(text);
                  const changed = state.prevCodeBeforeReq && state.prevCodeBeforeReq !== text;
                  log('Game server returned squad code:', text, changed ? '(changed from ' + state.prevCodeBeforeReq + ')' : '(same code)');
                  setStatus(changed ? `New: #${text} (copied)` : `Code: #${text} (copied)`, 5000);
                } else {
                  log('Game server squad error:', text);
                  setStatus('Error: ' + text, 5000);
                }
              }
            });
          }

          this.addEventListener('close', () => {
            if (this._sgQueueTimer) { clearTimeout(this._sgQueueTimer); this._sgQueueTimer = null; }
          });
        }

        _sgFlushHeldQueue(reason) {
          if (this._sgQueueTimer) { clearTimeout(this._sgQueueTimer); this._sgQueueTimer = null; }
          if (!this._sgHeldQueuePayload) return;
          const payload = this._sgHeldQueuePayload;
          this._sgHeldQueuePayload = null;
          if (this.readyState === PrevWS.OPEN) {
            log('Flushing held updateQueueState (' + reason + ')');
            super.send(payload);
          }
        }

        send(data) {
          if (!this._sgIsMM || typeof data !== 'string') {
            return super.send(data);
          }
          let msg;
          try { msg = JSON.parse(data); } catch (e) { return super.send(data); }
          if (!msg || typeof msg.op !== 'string') return super.send(data);

          // 1. Hold auto-start after match end so squadmates can regroup
          if (msg.op === 'allowAutoStartSquad' && cfg.holdAutoStart) {
            state.stats.autoStartBlocked++;
            log('Blocked allowAutoStartSquad so squadmates can regroup first.');
            setStatus('Auto-start held', 3500);
            return;
          }

          // 2. Track joinSquad requests
          if (msg.op === 'joinSquad') {
            this._sgJoinSent = true;
            this._sgAwaitingAck = true;
            log('joinSquad sent:', { squadId: msg.squadId, allowJoinExistingGame: !!msg.allowJoinExistingGame, allowCreate: !!msg.allowCreate });
            return super.send(data);
          }

          // 3. Fix race condition: hold updateQueueState until joinSquad completes
          if (msg.op === 'updateQueueState' && cfg.queueOrderFix) {
            const sm = H.mo()?.network?.squadManager;
            const inSquadContext = !!(
              this._sgAwaitingAck ||
              (sm && (sm.gameServerSquadId || sm.matchmakeServerSquadId || sm.isJoiningSquad))
            );
            if (inSquadContext && (!this._sgJoinSent || this._sgAwaitingAck)) {
              state.stats.queueDelayed++;
              this._sgHeldQueuePayload = data;
              if (this._sgQueueTimer) clearTimeout(this._sgQueueTimer);
              this._sgQueueTimer = setTimeout(() => {
                this._sgAwaitingAck = false;
                this._sgFlushHeldQueue('timeout');
              }, QUEUE_HOLD_MS);
              log('Held updateQueueState until joinSquad finishes.');
              setStatus('Syncing squad before queue...', 2500);
              return;
            }
          }

          return super.send(data);
        }

        addEventListener(type, listener, options) {
          if (!this._sgIsMM || type !== 'message' || typeof listener !== 'function') {
            return super.addEventListener(type, listener, options);
          }
          const self = this;
          const wrapped = function (ev) {
            if (typeof ev.data === 'string') {
              let msg = null;
              try { msg = JSON.parse(ev.data); } catch (e) { /* ignore */ }
              if (msg && msg.op === 'squadId') {
                self._sgAwaitingAck = false;
                if (self._sgHeldQueuePayload) {
                  setTimeout(() => self._sgFlushHeldQueue('squadId ack'), 50);
                }
              } else if (msg && msg.op === 'squadJoinError') {
                self._sgAwaitingAck = false;
                if (self._sgHeldQueuePayload) self._sgFlushHeldQueue('squadJoinError');
              }
            }
            return listener.call(this, ev);
          };
          return super.addEventListener(type, wrapped, options);
        }
      }
      window.WebSocket = SquadGuardWS;

      // Manually request a new squad code inside the current match (packet 18)
      const requestNewSquadInMatch = () => {
        const net = H.mo()?.network;
        if (!net) {
          setStatus('Engine not ready yet', 2500);
          return;
        }
        if (!net.hasGameServerConnection) {
          setStatus('Not in an online match', 3000);
          return;
        }
        if (state.pendingNewCode) return;

        state.prevCodeBeforeReq = getCurrentSquadId();
        state.pendingNewCode = true;
        state.stats.newCodeReqs++;
        log('Sending packet [18] sendRequestSquadId() in current match (prev:', state.prevCodeBeforeReq, ')');
        setStatus('Requesting new squad...', 5000);

        if (state.reqTimer) clearTimeout(state.reqTimer);
        state.reqTimer = setTimeout(() => {
          if (state.pendingNewCode) {
            state.pendingNewCode = false;
            log('No packet [27]/[28] reply to sendRequestSquadId() within 5s.');
            setStatus('No server reply (5s)', 3500);
          }
        }, 5000);

        try {
          net.sendRequestSquadId();
        } catch (e) {
          state.pendingNewCode = false;
          if (state.reqTimer) { clearTimeout(state.reqTimer); state.reqTimer = null; }
          log('sendRequestSquadId failed:', e);
          setStatus('Request failed', 3000);
        }
      };

      // Inject a compact "NEW" button next to the squad code inside the Squad dialog
      const ensureDialogButton = () => {
        const container = document.querySelector('.squad-id-container');
        if (!container || document.getElementById('n1-sg-new-btn')) return;
        const btn = document.createElement('button');
        btn.id = 'n1-sg-new-btn';
        btn.className = 'icon-button wrinkledPaper';
        btn.title = 'Request a new squad code inside the current match';
        btn.style.cssText = `
          margin-left: 8px;
          background-color: #0284c7;
          color: #fff;
          padding: 5px 10px;
          border-radius: 5px;
          font-size: 14px;
          cursor: pointer;
          border: none;
          display: flex;
          align-items: center;
          justify-content: center;
          z-index: 105;
          font-weight: bold;
        `;
        btn.textContent = 'NEW';
        btn.addEventListener('click', (e) => {
          e.preventDefault();
          e.stopPropagation();
          requestNewSquadInMatch();
        });
        container.appendChild(btn);
      };

      // Force-show squad chat container even when not in a squad or toggled off
      const applyForceChat = () => {
        const hideUi = !!H.mo()?.settingsManager?.getValue?.('hideUi');
        const active = !!cfg.forceChat && !hideUi;
        if (document.body) document.body.classList.toggle('n1-sg-force-chat', active);
        if (!active) return;
        const chatEl = document.querySelector('.chat-container');
        if (chatEl && chatEl.classList.contains('hidden')) {
          chatEl.classList.remove('hidden');
        }
      };

      // Allow pressing T to focus chat input even outside a squad when Force Chat is enabled
      window.addEventListener('keydown', (e) => {
        if (!cfg.forceChat) return;
        if (e.ctrlKey || e.metaKey || e.altKey) return;
        if (e.key !== 't' && e.key !== 'T') return;
        const ae = document.activeElement;
        if (ae && (ae.tagName === 'INPUT' || ae.tagName === 'TEXTAREA' || ae.isContentEditable)) return;
        const input = document.querySelector('.chat-input');
        if (!input) return;
        applyForceChat();
        e.preventDefault();
        input.focus();
      }, true);

      setInterval(() => {
        ensureDialogButton();
        applyForceChat();
        if (state.lastStatus && Date.now() > state.statusUntil) {
          state.lastStatus = '';
          updateUI();
        }
      }, 500);

      // Compact HUD pill & settings popover
      H.addStyle('squad-guard', `
        body.n1-sg-force-chat .chat-container.hidden {
          display: flex !important;
          visibility: visible !important;
          opacity: 1 !important;
          pointer-events: auto !important;
        }
        #n1-sg-wrap {
          position: fixed;
          top: 10px;
          right: 12px;
          z-index: 10020;
          font-family: system-ui, -apple-system, sans-serif;
          font-size: 12px;
          color: #f1f5f9;
          user-select: none;
        }
        #n1-sg-pill {
          display: flex;
          align-items: center;
          gap: 6px;
          background: rgba(15, 23, 42, 0.78);
          border: 1px solid rgba(148, 163, 184, 0.35);
          border-radius: 999px;
          padding: 4px 10px;
          cursor: pointer;
          backdrop-filter: blur(6px);
          transition: background 0.15s;
        }
        #n1-sg-pill:hover { background: rgba(30, 41, 59, 0.92); }
        #n1-sg-dot {
          width: 7px;
          height: 7px;
          border-radius: 50%;
          background: #38bdf8;
        }
        #n1-sg-panel {
          display: none;
          margin-top: 6px;
          width: 235px;
          background: rgba(15, 23, 42, 0.92);
          border: 1px solid rgba(148, 163, 184, 0.35);
          border-radius: 10px;
          padding: 10px;
          backdrop-filter: blur(8px);
          box-shadow: 0 8px 24px rgba(0, 0, 0, 0.45);
        }
        #n1-sg-panel.open { display: block; }
        .n1-sg-row {
          display: flex;
          align-items: center;
          justify-content: space-between;
          margin: 6px 0;
          gap: 8px;
        }
        .n1-sg-row label { cursor: pointer; display: flex; align-items: center; gap: 6px; width: 100%; }
        .n1-sg-btn {
          width: 100%;
          margin-top: 8px;
          padding: 6px 8px;
          border: none;
          border-radius: 6px;
          background: #0284c7;
          color: #fff;
          font-weight: 600;
          font-size: 12px;
          cursor: pointer;
        }
        .n1-sg-btn:hover { background: #0369a1; }
        .n1-sg-meta {
          margin-top: 6px;
          font-size: 11px;
          color: #94a3b8;
          line-height: 1.4;
        }
      `);

      let pillTextEl = null;
      let panelEl = null;
      let metaEl = null;

      function updateUI() {
        if (!pillTextEl) return;
        const code = getCurrentSquadId();
        if (state.lastStatus) {
          pillTextEl.textContent = state.lastStatus;
        } else {
          pillTextEl.textContent = code ? `SG #${code}` : 'SG Ready';
        }
        if (metaEl) {
          metaEl.textContent = `Queue fixed: ${state.stats.queueDelayed} | Held: ${state.stats.autoStartBlocked} | New req: ${state.stats.newCodeReqs}`;
        }
      }

      H.whenBody(() => {
        if (document.getElementById('n1-sg-wrap')) return;
        const wrap = document.createElement('div');
        wrap.id = 'n1-sg-wrap';

        const pill = document.createElement('div');
        pill.id = 'n1-sg-pill';
        const dot = document.createElement('span');
        dot.id = 'n1-sg-dot';
        pillTextEl = document.createElement('span');
        pill.appendChild(dot);
        pill.appendChild(pillTextEl);

        panelEl = document.createElement('div');
        panelEl.id = 'n1-sg-panel';

        const addToggle = (key, labelText) => {
          const row = document.createElement('div');
          row.className = 'n1-sg-row';
          const lbl = document.createElement('label');
          const cb = document.createElement('input');
          cb.type = 'checkbox';
          cb.checked = !!cfg[key];
          cb.addEventListener('change', () => {
            cfg[key] = cb.checked;
            saveCfg();
            applyForceChat();
            updateUI();
          });
          lbl.appendChild(cb);
          lbl.appendChild(document.createTextNode(labelText));
          row.appendChild(lbl);
          panelEl.appendChild(row);
        };

        addToggle('queueOrderFix', 'Fix queue race (stay in squad)');
        addToggle('holdAutoStart', 'Hold auto-start after match');
        addToggle('forceChat', 'Force show chat (always + T)');

        const newSquadBtn = document.createElement('button');
        newSquadBtn.className = 'n1-sg-btn';
        newSquadBtn.textContent = 'New Squad Code (In Match)';
        newSquadBtn.addEventListener('click', (e) => {
          e.stopPropagation();
          requestNewSquadInMatch();
        });
        panelEl.appendChild(newSquadBtn);

        metaEl = document.createElement('div');
        metaEl.className = 'n1-sg-meta';
        panelEl.appendChild(metaEl);

        pill.addEventListener('click', (e) => {
          e.stopPropagation();
          state.panelOpen = !state.panelOpen;
          panelEl.classList.toggle('open', state.panelOpen);
          updateUI();
        });

        wrap.appendChild(pill);
        wrap.appendChild(panelEl);
        document.body.appendChild(wrap);
        applyForceChat();
        updateUI();
      });

      log('Initialized v1.2.0 (queueOrderFix=' + cfg.queueOrderFix + ', holdAutoStart=' + cfg.holdAutoStart + ', forceChat=' + cfg.forceChat + ')');
    },
  });
})();
