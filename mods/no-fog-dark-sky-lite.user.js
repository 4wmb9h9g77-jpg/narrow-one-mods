// ==UserScript==
// @name         Narrow One - No Fog & Dark Sky (Lite)
// @namespace    narrow.one/so.lite
// @version      1.1.1
// @description  Lightweight moonlit night shader pack for mobile & low-end devices: night sky, stars, moon, light clouds, waves & fake sky reflections, dynamic map lamps, material tagging & wind sway, inline ACES grading, player readability, and ultra-light dynamic-only moon shadows for players & bows (512px, zero map shadow; Alt+L to toggle). Visual only.
// @author       shellne
// @match        *://narrow.one/*
// @grant        none
// @run-at       document-start
// @inject-into  page
// @noframes
// @downloadURL  https://raw.githubusercontent.com/4wmb9h9g77-jpg/narrow-one-mods/main/mods/no-fog-dark-sky-lite.user.js
// @updateURL    https://raw.githubusercontent.com/4wmb9h9g77-jpg/narrow-one-mods/main/mods/no-fog-dark-sky-lite.user.js
// ==/UserScript==

(function __n1BootNightLite() {
  'use strict';
  if (window.top !== window) return;
  if (!window.__N1_NIGHT_LITE_IN_PAGE__) {
    const injectPage = () => {
      const parent = document.head || document.documentElement;
      if (!parent) { document.addEventListener('DOMContentLoaded', injectPage, { once: true }); return; }
      const s = document.createElement('script');
      s.textContent = 'window.__N1_NIGHT_LITE_IN_PAGE__=1;(' + __n1BootNightLite.toString() + ')();';
      parent.appendChild(s);
      s.remove();
    };
    let inPage = false;
    try {
      const parent = document.head || document.documentElement;
      if (parent) {
        const probe = document.createElement('script');
        probe.textContent = 'window.__N1_NIGHT_LITE_PROBE__=1;';
        parent.appendChild(probe);
        probe.remove();
        inPage = !!window.__N1_NIGHT_LITE_PROBE__;
        try { delete window.__N1_NIGHT_LITE_PROBE__; } catch (e) {}
      }
    } catch (e) {}
    if (!inPage) { injectPage(); return; }
    window.__N1_NIGHT_LITE_IN_PAGE__ = 1;
  }
  // Mutual-exclusion guard with No Fog & Dark Sky (Full) so both never double-hook shaders/renderer
  if (window.__N1_NIGHT_OWNER__) {
    console.log('[NightRealism Lite] skipped: another NightRealism (' + window.__N1_NIGHT_OWNER__ + ') is already active');
    return;
  }
  window.__N1_NIGHT_OWNER__ = 'lite';

  // =====================================================================
  // Settings (Single-pass mobile-friendly NightRealism: 0 FBOs, 0 extra passes)
  // World colours are linear (the game applies LinearTosRGB at the end).
  // =====================================================================
  const CFG = {
    NIGHT_LIGHT: true,   // keep true so start() runs and sets nsOn = 1 for sky & world
    DYN_SHADOWS: (() => { try { return localStorage.getItem('n1_night_lite_shadows') !== '0'; } catch (e) { return true; } })(),
    DYN_SHADOW_SIZE: 512,  // tiny dynamic-only shadow map (players, bows, arrows, flags; map skipped)
    DYN_SHADOW_RANGE: 24,  // half-width (m) around camera
    SHADOW_SOFT: 1.25,     // 4-tap PCF radius in texels
    LAMPS: true,         // map glow meshes act as real point lights (diffuse only)
    STARS: true,
    MOON: true,

    // Direction TOWARDS the moon (world space, y up)
    MOON_DIR: [-0.45, 0.55, -0.70],
    MOON_COLOR: [0.70, 0.80, 1.00],
    MOON_POWER: 0.64,
    AMBIENT: [0.072, 0.088, 0.155],  // sky light reaching shadowed / back-facing surfaces
    EXPOSURE: 1.05,
    NIGHT_SAT: 0.56,                 // colour left under moonlight (lamps keep full colour)

    SKY_HIGH: [0.0030, 0.0055, 0.0190], // zenith
    SKY_MID:  [0.0360, 0.0300, 0.0850], // horizon glow (violet night glow)
    SKY_LOW:  [0.0090, 0.0110, 0.0200], // below the horizon
    HAZE: 0.0060,                       // distance haze density
    MOON_SCATTER: 0.08,                 // haze glows brighter towards the moon

    LAMP_COLOR: [1.00, 0.62, 0.30],  // warm lamp light (multiplied by the lamp's own colour)
    LAMP_POWER: 1.75,
    LAMP_RADIUS: 11,     // metres
    LAMP_MAX: 6,         // nearest lamps lit per frame (diffuse only)

    // Inline Filmic / ACES grading & CSS vignette (replaces multi-pass POST)
    SATURATION: 0.92,
    CONTRAST: 0.14,
    VIGNETTE: 0.38,

    // Cyber look & player readability (depth-tested: never shows through walls)
    CYBER: true,
    NEON_LAMPS: [[0.25, 0.85, 1.0], [1.0, 0.30, 0.85], [0.55, 0.45, 1.0]],
    RIM: 0.045,
    PLAYER_GLOW: true,
    PLAYER_KEEP: 0.75,
    PLAYER_RIM: 0.60,
    PLAYER_EMIT: 0.10,

    // Single-pass procedural water (wave normals + analytic night sky/moon reflection, 0 FBO)
    WATER: true,
    WATER_DARK: [0.010, 0.016, 0.030],
    WAVES: 1.0,
    FOAM: 0.85,

    // Single-pass specular (moon highlight + analytic sky reflection, no lamp specular loop)
    SPECULAR: true,
    SPEC_STRENGTH: 1.0,
    ENV_REFL: 1.0,

    // Per-object materials & wind-swaying foliage (no 3D noise bump)
    MATERIALS: true,
    SWAY: 0.07,

    // Light clouds (3-octave fBM) & stars
    CLOUDS: 0.72,
    CLOUD_OCTAVES: 3,
    STAR_CELLS: 256,
    STAR_AMOUNT: 0.05,
    STAR_SIZE: 0.07,
    STAR_BRIGHTNESS: 1.0,
  };

  const len = Math.hypot(...CFG.MOON_DIR);
  const L = CFG.MOON_DIR.map((v) => v / len);
  const v3 = (a) => `vec3(${a.map((n) => n.toFixed(6)).join(', ')})`;
  const mul = (a, k) => a.map((v) => v * k);
  const f = (n, d = 5) => Number(n).toFixed(d);
  const NL = CFG.LAMP_MAX;

  // =====================================================================
  // CSS Vignette (single lightweight overlay, zero extra WebGL cost)
  // =====================================================================
  function installVignette() {
    if (CFG.VIGNETTE <= 0) return;
    const put = () => {
      if (document.getElementById('ns-lite-vignette')) return;
      const el = document.createElement('div');
      el.id = 'ns-lite-vignette';
      const alpha = Math.min(0.85, Math.max(0, CFG.VIGNETTE * 1.15)).toFixed(3);
      el.style.cssText =
        'position:fixed;inset:0;pointer-events:none;z-index:10;' +
        `background:radial-gradient(ellipse at center,rgba(0,0,0,0) 52%,rgba(0,2,10,${alpha}) 100%);`;
      document.body.appendChild(el);
    };
    if (document.body) put();
    else document.addEventListener('DOMContentLoaded', put, { once: true });
  }
  installVignette();

  // =====================================================================
  // World shader patches (1 pass, 0 extra textures)
  // =====================================================================
  const SKY_CONSTS = `
    const vec3 NS_HIGH = ${v3(CFG.SKY_HIGH)};
    const vec3 NS_MID  = ${v3(CFG.SKY_MID)};
    const vec3 NS_LOW  = ${v3(CFG.SKY_LOW)};
    const vec3 NS_LM   = ${v3(L)};
    uniform float emRealm;
    uniform float emRealmMix;
    uniform vec3 emSkyHigh;
    uniform vec3 emSkyMid;
    uniform vec3 emSkyLow;
    vec3 nsScatter(){
      vec3 d = normalize(vec3(worldPos) - cameraPosition);
      float m = max(dot(d, NS_LM), 0.0);
      vec3 scCol = mix(vec3(0.55, 0.65, 0.95), emSkyMid * 2.2 + vec3(0.15), emRealmMix);
      return scCol * (pow(m, 6.0) * ${f(CFG.MOON_SCATTER)} + pow(m, 40.0) * ${f(CFG.MOON_SCATTER * 1.5)});
    }
    vec3 nsToneGrade(vec3 c){
      vec3 x = max(c, vec3(0.0));
      c = (x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14);
      float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
      c = mix(vec3(l), c, ${f(CFG.SATURATION, 3)});
      ${CFG.CYBER
        ? 'c += vec3(-0.004, 0.006, 0.012) * (1.0 - smoothstep(0.0, 0.32, l)) + vec3(0.012, -0.002, 0.010) * smoothstep(0.45, 1.0, l);'
        : 'c += vec3(-0.003, 0.002, 0.009) * (1.0 - smoothstep(0.0, 0.32, l)) + vec3(0.010, 0.005, -0.004) * smoothstep(0.48, 1.0, l);'}
      c = clamp(c, 0.0, 1.0);
      vec3 s = c * c * (3.0 - 2.0 * c);
      return mix(c, s, ${f(CFG.CONTRAST, 3)});
    }
  `;

  const LIGHT_GLSL = `
    uniform sampler2D nsShadowMap;
    uniform mat4 nsShadowMat;
    uniform float nsShadowOn;
    uniform vec2 nsShadowTexel;
    uniform vec3 nsLP[${NL}];
    uniform vec3 nsLC[${NL}];
    uniform float nsLN;
    uniform vec4 nsWB[8];       // water rectangles: minX, minZ, maxX, maxZ
    uniform float nsWH[8];      // water heights
    uniform float nsWN;
    uniform float nsTime;
    uniform vec3 emWorldTint;
    uniform float emWorldMix;
    uniform vec3 emWorldRim;
    uniform float emWorldRimAmt;
    uniform vec3 emWorldOrigin;
    uniform float emDomainRad;
    const vec3 NS_L = ${v3(L)};
    const vec3 NS_AMB = ${v3(CFG.AMBIENT)};
    const vec3 NS_MOONC = ${v3(mul(CFG.MOON_COLOR, CFG.MOON_POWER))};
    float nsShadow(vec3 wp, float ndl) {
      if (nsShadowOn < 0.5) return 1.0;
      vec4 sc = nsShadowMat * vec4(wp, 1.0);
      vec3 q = sc.xyz / sc.w;
      if (q.x <= 0.0 || q.x >= 1.0 || q.y <= 0.0 || q.y >= 1.0 || q.z >= 1.0) return 1.0;
      float bias = 0.0008 + 0.0022 * (1.0 - ndl);
      vec2 o = nsShadowTexel * ${f(CFG.SHADOW_SOFT, 2)};
      float s = step(q.z - bias, unpackRGBAToDepth(texture2D(nsShadowMap, q.xy + vec2(-o.x, -o.y))))
              + step(q.z - bias, unpackRGBAToDepth(texture2D(nsShadowMap, q.xy + vec2( o.x, -o.y))))
              + step(q.z - bias, unpackRGBAToDepth(texture2D(nsShadowMap, q.xy + vec2(-o.x,  o.y))))
              + step(q.z - bias, unpackRGBAToDepth(texture2D(nsShadowMap, q.xy + vec2( o.x,  o.y))));
      s *= 0.25;
      vec2 e = min(q.xy, 1.0 - q.xy);
      return mix(1.0, s, smoothstep(0.0, 0.12, min(e.x, e.y)));
    }
    float nsH3(vec3 p){ p = fract(p * 0.1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
    float nsVN(vec3 p){
      vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
      return mix(mix(mix(nsH3(i), nsH3(i + vec3(1,0,0)), f.x), mix(nsH3(i + vec3(0,1,0)), nsH3(i + vec3(1,1,0)), f.x), f.y),
                 mix(mix(nsH3(i + vec3(0,0,1)), nsH3(i + vec3(1,0,1)), f.x), mix(nsH3(i + vec3(0,1,1)), nsH3(i + vec3(1,1,1)), f.x), f.y), f.z);
    }
    // Analytic night sky + moon reflection (water, metal, ice, glazed tiles, wet shore)
    vec3 nsEnv(vec3 R){
      float y = max(R.y, 0.0);
      vec3 s = mix(${v3(CFG.SKY_MID)}, ${v3(CFG.SKY_HIGH)}, sqrt(y)) * 1.65;
      if (R.y < 0.0) s = mix(${v3(CFG.SKY_MID)}, ${v3(CFG.SKY_LOW)}, smoothstep(0.0, 0.3, -R.y));
      float m = max(dot(R, NS_L), 0.0);
      return s + NS_MOONC * (pow(m, 900.0) * 10.0 + pow(m, 40.0) * 0.25 + pow(m, 6.0) * 0.03);
    }
    float nsWater(vec3 wp, vec3 N) {
      if (abs(N.y) < 0.9) return -1.0;
      for (int i = 0; i < 8; i++) {
        if (float(i) >= nsWN) break;
        vec4 b = nsWB[i];
        if (abs(wp.y - nsWH[i]) < 0.08 && wp.x > b.x - 0.5 && wp.z > b.y - 0.5 && wp.x < b.z + 0.5 && wp.z < b.w + 0.5) return float(i);
      }
      return -1.0;
    }
    vec2 nsShore(vec3 wp){
      for (int i = 0; i < 8; i++) {
        if (float(i) >= nsWN) break;
        vec4 b = nsWB[i];
        float h = wp.y - nsWH[i];
        if (h > -0.6 && h < 0.9 && wp.x > b.x - 1.5 && wp.z > b.y - 1.5 && wp.x < b.z + 1.5 && wp.z < b.w + 1.5) return vec2(h, 1.0);
      }
      return vec2(0.0);
    }
    // Water surface wave slope: four travelling swells + light ripple
    vec2 nsWaveG(vec2 q, float t){
      vec2 g = vec2(0.0);
      vec2 d1 = vec2(0.94, 0.33), d2 = vec2(-0.51, 0.86), d3 = vec2(0.20, -0.98), d4 = vec2(-0.93, -0.37);
      g += d1 * cos(dot(d1, q) * 0.45 + t * 1.0) * 0.30;
      g += d2 * cos(dot(d2, q) * 0.85 + t * 1.45) * 0.26;
      g += d3 * cos(dot(d3, q) * 1.7 + t * 2.05) * 0.20;
      g += d4 * cos(dot(d4, q) * 3.4 + t * 2.9) * 0.14;
      vec3 p = vec3(q * 1.5 + g * 0.5, t * 0.52);
      float n0 = nsVN(p);
      g += vec2(nsVN(p + vec3(0.2, 0.0, 0.0)) - n0, nsVN(p + vec3(0.0, 0.2, 0.0)) - n0) * 0.9;
      return g;
    }
    // Single-pass procedural water (no reflection FBO, no lamp specular loop)
    vec3 nsWaterCol(vec3 wp) {
      vec3 V = normalize(cameraPosition - wp);
      float d = length(cameraPosition - wp);
      float t = nsTime;
      vec2 g = nsWaveG(wp.xz, t) * ${f(CFG.WAVES * 0.32, 4)} * (1.0 - smoothstep(30.0, 150.0, d) * 0.7);
      vec3 Nw = normalize(vec3(-g.x, 1.0, -g.y));
      float nv = max(dot(Nw, V), 0.0);
      float fres = 0.02 + 0.98 * pow(1.0 - nv, 5.0);
      vec3 R = reflect(-V, Nw);
      vec3 refl = nsEnv(R);
      vec2 cq = R.xz / (abs(R.y) + 0.18) * 1.6 + vec2(t * 0.006, t * 0.0025);
      float cl = smoothstep(0.46, 0.80, nsVN(vec3(cq, 0.0)) * 0.65 + nsVN(vec3(cq * 2.1, 3.0)) * 0.35);
      refl = mix(refl, vec3(0.05, 0.055, 0.085) + NS_MOONC * pow(max(dot(R, NS_L), 0.0), 8.0) * 0.25, cl * 0.65);
      float m = max(dot(R, NS_L), 0.0);
      vec3 spec = NS_MOONC * (pow(m, 1200.0) * 14.0 + pow(m, 220.0) * 0.35 + pow(m, 24.0) * 0.06);
      float crestH = dot(g, vec2(0.7, 0.7)) * 2.0 + 0.5;
      vec3 body = ${v3(CFG.WATER_DARK)} + NS_AMB * 0.14 + vec3(0.0, 0.035, 0.045) * NS_MOONC * clamp(crestH, 0.0, 1.0);
      body += NS_MOONC * max(dot(Nw, NS_L), 0.0) * 0.035;
      vec3 col = mix(body, refl, clamp(fres * 1.25 + 0.16, 0.0, 1.0)) + spec;
      float slope = length(g);
      float cap = nsVN(vec3(wp.xz * 1.4 + g * 3.5, t * 0.35));
      float foam = smoothstep(0.72, 0.90, cap + slope * 0.55) * ${f(CFG.FOAM * 0.32, 3)} * (1.0 - smoothstep(20.0, 85.0, d));
      col = mix(col, NS_AMB * 1.8 + NS_MOONC * 0.28, foam);
      return col;
    }
    ${CFG.MATERIALS ? 'varying float vNsMat;' : 'const float vNsMat = 0.0;'}
    // per material: x gloss, y sharpness, z metal
    vec3 nsMatSpec(float mat, vec3 c){
      if (mat < 0.5) {
        float mx = max(c.r, max(c.g, c.b)), mn = min(c.r, min(c.g, c.b));
        float g = mix(0.30, 0.07, smoothstep(0.1, 0.6, (mx - mn) / max(mx, 1e-3)));
        if (c.g > c.r * 1.15 && c.g >= c.b) g *= 0.3;
        return vec3(g, 40.0, 0.0);
      }
      if (mat < 1.5) return vec3(0.22, 28.0, 0.0);   // worked stone
      if (mat < 2.5) return vec3(0.10, 14.0, 0.0);   // raw rock
      if (mat < 3.5) return vec3(0.16, 36.0, 0.0);   // wood
      if (mat < 4.5) return vec3(1.30, 110.0, 1.0);  // metal
      if (mat < 5.5) return vec3(0.07, 14.0, 0.0);   // foliage
      if (mat < 6.5) return vec3(0.05, 10.0, 0.0);   // bark
      if (mat < 7.5) return vec3(0.04, 10.0, 0.0);   // sand / soil
      if (mat < 8.5) return vec3(0.02, 6.0, 0.0);    // cloth
      if (mat < 9.5) return vec3(0.0, 1.0, 0.0);     // lights
      if (mat < 10.5) return vec3(0.25, 24.0, 0.0);  // snow
      if (mat < 11.5) return vec3(0.55, 70.0, 0.0);  // glazed ceramic / roof tiles
      if (mat < 12.5) return vec3(0.30, 40.0, 0.0);  // fruit
      if (mat < 13.5) return vec3(1.10, 160.0, 0.0); // wet ground
      if (mat < 14.5) return vec3(0.12, 20.0, 0.0);  // bone
      return vec3(0.9, 140.0, 0.0);                  // ice
    }
    // Moon specular + analytic sky reflection only (no per-lamp specular loop)
    vec3 nsSpec(vec3 c, vec3 wp, vec3 N, float ndl, float sh, float mat) {
      vec3 V = normalize(cameraPosition - wp);
      vec3 Nf = dot(N, V) < 0.0 ? -N : N;
      vec3 ms = nsMatSpec(mat, c);
      vec3 tint = mix(vec3(1.0), c / max(max(c.r, max(c.g, c.b)), 1e-3), ms.z);
      float fres = 0.04 + 0.96 * pow(1.0 - max(dot(Nf, V), 0.0), 5.0);
      vec3 H = normalize(NS_L + V);
      vec3 s = NS_MOONC * pow(max(dot(Nf, H), 0.0), ms.y) * ndl * sh * 1.6;
      vec3 o = s * tint * ms.x * (0.6 + fres * 2.0);
      if (ms.z > 0.5) o += NS_AMB * tint * (0.6 + fres * 3.0);
      if ((mat > 6.5 && mat < 7.5) || (mat > 9.5 && mat < 10.5) || mat > 14.5) {
        float sp = step(${f(1 - 0.012, 4)}, nsH3(floor(wp * 30.0)));
        o += NS_MOONC * sp * pow(max(dot(reflect(-V, Nf), NS_L), 0.0), 6.0) * sh * (mat > 9.5 ? 2.4 : 1.1) * (1.0 - smoothstep(6.0, 22.0, length(cameraPosition - wp)));
      }
      if (mat > 4.5 && mat < 5.5) o += c * NS_MOONC * max(dot(-Nf, NS_L), 0.0) * 0.45;
      ${CFG.ENV_REFL ? `{
        float k = mat > 3.5 && mat < 4.5 ? 0.9 : mat > 10.5 && mat < 11.5 ? 0.45 : mat > 12.5 && mat < 13.5 ? 0.9 : mat > 14.5 ? 1.0 : 0.0;
        if (k > 0.0) o += nsEnv(reflect(-V, Nf)) * (mat > 3.5 && mat < 4.5 ? tint * (0.5 + fres) : vec3(fres * 1.6 + 0.04)) * k * ${f(CFG.ENV_REFL * 1.8, 3)} * mix(0.4, 1.0, sh);
      }` : ''}
      if (mat > 7.5 && mat < 8.5) o += c * (NS_MOONC * sh * ndl + NS_AMB * 2.0) * pow(1.0 - max(dot(Nf, V), 0.0), 2.5) * 0.6;
      return o * ${f(CFG.SPEC_STRENGTH, 3)};
    }
    vec3 nsLight(vec3 c) {
      if (nsOn < 0.5) return c;
      vec3 wp = worldPos.xyz;
      vec3 N = normalize(cross(dFdx(wp), dFdy(wp)));
      float mat = floor(vNsMat + 0.5);
      float camDist = length(cameraPosition - wp);
      float ndl = max(dot(N, NS_L), 0.0);
      float sh = ndl > 0.0 ? nsShadow(wp, ndl) : 1.0;
      ${CFG.WATER ? `if (nsWN > 0.5) { float wi = nsWater(wp, N); if (wi >= 0.0) return nsWaterCol(wp) * ${f(CFG.EXPOSURE, 3)}; }` : ''}
      vec3 cn = mix(vec3(dot(c, vec3(0.2126, 0.7152, 0.0722))), c, ${f(CFG.NIGHT_SAT, 3)});
      if (mat > 8.5 && mat < 9.5) return c * 1.05;   // windows, candles, lanterns keep their own glow
      if (mat > 9.5 && mat < 10.5) cn *= vec3(0.95, 1.0, 1.12);   // snow takes the blue of the night
      vec3 extra = vec3(0.0);
      if (mat > 14.5) {
        // ice: cold blue body + subtle fresnel sheen
        vec3 Vi = normalize(cameraPosition - wp);
        float lum = dot(cn, vec3(0.333));
        cn = mix(cn, vec3(0.45, 0.70, 1.0) * max(lum, 0.25) * 1.2, 0.65);
        extra += vec3(0.02, 0.07, 0.11) * pow(1.0 - abs(dot(N, Vi)), 2.0);
      }
      ${CFG.FOAM && CFG.WATER ? `if (nsWN > 0.5) {
        vec2 sh2 = nsShore(wp);
        if (sh2.y > 0.5) {
          float tide = 0.08 * sin(nsTime * 0.9 + wp.x * 0.15 + wp.z * 0.11);
          float h = sh2.x - tide;
          float wet = 1.0 - smoothstep(0.0, 0.55, h);
          cn *= mix(1.0, 0.55, wet);
          if (wet > 0.4 && mat < 9.5) mat = 13.0;
          float band = 1.0 - smoothstep(0.0, 0.22, abs(h - 0.05));
          float fn = nsVN(vec3(wp.xz * 2.0, nsTime * 0.6));
          extra += (NS_AMB * 2.2 + NS_MOONC * 0.32) * band * smoothstep(0.42, 0.65, fn) * ${f(CFG.FOAM, 3)} * (1.0 - smoothstep(25.0, 65.0, camDist));
        }
      }` : ''}
      // Stronger hemisphere ambient N.y contrast compensates for shadowless map depth
      float hemi = clamp(0.60 + 0.48 * N.y, 0.18, 1.12);
      vec3 light = NS_AMB * hemi + NS_MOONC * (ndl * sh);
      vec3 lamp = vec3(0.0);
      for (int i = 0; i < ${NL}; i++) {
        if (float(i) >= nsLN) break;
        vec3 d = nsLP[i] - wp;
        float dist = length(d);
        float r = dist / ${f(CFG.LAMP_RADIUS, 2)};
        float att = clamp(1.0 - r * r, 0.0, 1.0); att *= att / (1.0 + dist * dist * 0.08);
        float wrap = max(dot(N, d / max(dist, 1e-3)) * 0.7 + 0.3, 0.0);
        lamp += nsLC[i] * att * wrap;
      }
      vec3 rim = vec3(0.0);
      ${CFG.CYBER ? `vec3 V = normalize(cameraPosition - wp);
      float fr = pow(1.0 - clamp(abs(dot(N, V)), 0.0, 1.0), 3.0);
      rim = vec3(0.25, 0.85, 1.0) * fr * ${f(CFG.RIM, 4)} * (1.0 - smoothstep(15.0, 45.0, camDist));` : ''}
      vec3 spec = ${CFG.SPECULAR ? 'nsSpec(c, wp, N, ndl, sh, mat)' : 'vec3(0.0)'};
      vec3 outCol = (cn * light + c * lamp + rim + spec + extra) * ${f(CFG.EXPOSURE, 3)};
      if (emRealm > 0.5 && emRealmMix > 0.001) {
        float dEm = length(wp - emWorldOrigin);
        float inside = emDomainRad > 500.0 ? 1.0 : (1.0 - smoothstep(emDomainRad - 2.5, emDomainRad + 0.5, dEm));
        float wave = (emDomainRad > 0.2 && emDomainRad < 500.0) ? exp(-pow((dEm - emDomainRad) * 0.65, 2.0)) : 0.0;
        float k = inside * emRealmMix;
        vec3 Vem = normalize(cameraPosition - wp);
        float fem = pow(1.0 - clamp(abs(dot(N, Vem)), 0.0, 1.0), 2.3);
        float lumaE = dot(outCol, vec3(0.299, 0.587, 0.114));
        vec3 rCol = outCol;
        if (emRealm < 1.5) {
          float mist = exp(-max(wp.y + 2.0, 0.0) * 0.18) * 0.14;
          rCol = mix(outCol * vec3(0.55, 0.36, 0.42), vec3(lumaE) * vec3(0.55, 0.16, 0.18), 0.55)
               + vec3(1.0, 0.14, 0.12) * fem * 0.42 + vec3(0.65, 0.05, 0.06) * mist;
        } else if (emRealm < 2.5) {
          vec3 marble = mix(c * vec3(1.05, 0.98, 0.88), vec3(0.88, 0.85, 0.78), 0.42) * (0.42 + 0.75 * ndl + 0.18 * max(N.y, 0.0));
          float goldEdge = fem * 0.32 + pow(max(dot(reflect(-NS_L, N), Vem), 0.0), 18.0) * 0.45;
          rCol = marble + vec3(1.1, 0.82, 0.32) * goldEdge;
        } else if (emRealm < 3.5) {
          vec3 g = abs(fract(wp * 0.5 - 0.5) - 0.5);
          float gx = 1.0 - smoothstep(0.0, 0.032, g.x);
          float gy = 1.0 - smoothstep(0.0, 0.032, g.y);
          float gz = 1.0 - smoothstep(0.0, 0.032, g.z);
          float grid = max(max(gx * (1.0 - abs(N.x)), gy * (1.0 - abs(N.y))), gz * (1.0 - abs(N.z)));
          float scan = exp(-pow(fract(dEm * 0.035 - nsTime * 0.25) - 0.5, 2.0) * 140.0);
          rCol = outCol * vec3(0.32, 0.48, 0.75) + vec3(0.0, 0.92, 1.0) * (grid * 0.55 + fem * 0.28)
               + vec3(0.95, 0.14, 0.88) * scan * 0.38;
        } else if (emRealm < 4.5) {
          float spark = step(0.965, nsH3(floor(wp * 4.5))) * (0.5 + 0.5 * sin(nsTime * 4.0 + wp.x * 7.0 + wp.z * 5.0));
          rCol = mix(outCol, vec3(lumaE) * vec3(0.45, 0.28, 0.85), 0.58)
               + vec3(0.65, 0.30, 1.0) * fem * 0.36 + vec3(0.65, 0.92, 1.2) * spark * 0.75;
        } else if (emRealm < 5.5) {
          float frost = smoothstep(0.45, 0.9, N.y);
          float caust = pow(abs(sin(wp.x * 0.65 + nsTime * 0.9) * cos(wp.z * 0.65 - nsTime * 0.75)), 2.5);
          rCol = mix(outCol * vec3(0.55, 0.88, 1.08), vec3(0.72, 0.88, 1.02) * (0.45 + 0.45 * ndl), frost * 0.58)
               + vec3(0.08, 0.95, 0.72) * (caust * 0.16 + fem * 0.28);
        } else {
          float vn = nsVN(wp * 0.65);
          float crack = smoothstep(0.47, 0.50, vn) * (1.0 - smoothstep(0.50, 0.53, vn)) * (0.55 + 0.45 * max(N.y, 0.0));
          rCol = outCol * vec3(0.75, 0.42, 0.30) + vec3(1.5, 0.42, 0.06) * crack * 1.65
               + vec3(1.0, 0.55, 0.18) * fem * 0.35;
        }
        outCol = mix(outCol, rCol, k) + emWorldRim * wave * 1.85;
      }
      return outCol;
    }
    vec3 nsPlayer(vec3 c) {
      if (nsOn < 0.5) return c;
      vec3 base = nsLight(c);
      vec3 wp = worldPos.xyz;
      vec3 N = normalize(cross(dFdx(wp), dFdy(wp)));
      vec3 V = normalize(cameraPosition - wp);
      float fr = pow(1.0 - clamp(abs(dot(N, V)), 0.0, 1.0), 1.6);
      vec3 keep = c * ${f(CFG.PLAYER_KEEP, 3)};
      vec3 glow = vec3(0.30, 0.85, 1.0) * (fr * ${f(CFG.PLAYER_RIM, 3)} + ${f(CFG.PLAYER_EMIT, 3)});
      return max(base, keep) + glow;
    }
  `;

  const NAZ = CFG.STAR_CELLS.toFixed(1);
  const NDEN = (CFG.STAR_CELLS / (2 * Math.PI)).toFixed(6);
  const SKY_GLSL = `
    const vec3 NS_LS = ${v3(L)};
    float ns_hash(vec2 p){
      vec3 p3 = fract(vec3(p.x, p.y, p.x) * 0.1031);
      p3 += dot(p3, p3.yzx + 33.33);
      return fract((p3.x + p3.y) * p3.z);
    }
    vec3 ns_stars(vec3 dir){
      if (dir.y <= -0.05) return vec3(0.0);
      float el = asin(clamp(dir.y, -1.0, 1.0));
      float az = atan(dir.z, dir.x);
      float cosel = max(cos(el), 0.05);
      vec2 g = vec2(az, el) * ${NDEN};
      vec2 base = floor(g);
      vec3 total = vec3(0.0);
      for (int i = -1; i <= 1; i++) {
        for (int j = -1; j <= 1; j++) {
          vec2 c  = base + vec2(float(i), float(j));
          vec2 cw = vec2(mod(c.x, ${NAZ}), c.y);
          float h = ns_hash(cw);
          if (h > ${f(CFG.STAR_AMOUNT, 4)} * cosel) continue;
          vec2 sp = c + vec2(ns_hash(cw + 17.31), ns_hash(cw + 41.77));
          vec2 d  = g - sp;
          d.x *= cosel;
          float r    = length(d);
          float core = 1.0 - smoothstep(0.0, ${f(CFG.STAR_SIZE)}, r);
          float glow = (1.0 - smoothstep(0.0, ${f(CFG.STAR_SIZE * 4)}, r)) * 0.16;
          float mag  = 0.25 + 0.75 * ns_hash(cw + 63.19);
          vec3  tint = mix(vec3(0.72, 0.82, 1.0), vec3(1.0, 0.90, 0.75), ns_hash(cw + 91.70));
          total += tint * (core * core + glow) * mag;
        }
      }
      // faint milky band across the sky
      float band = exp(-pow(dot(dir, normalize(vec3(0.3, 0.2, 1.0))) * 4.0, 2.0)) * smoothstep(0.0, 0.3, dir.y);
      total += vec3(0.010, 0.012, 0.020) * band * (0.6 + 0.4 * ns_hash(floor(g * 0.5)));
      return total * smoothstep(-0.02, 0.14, dir.y) * ${f(CFG.STAR_BRIGHTNESS, 3)};
    }
    uniform float nsTime;
    float ns_n2(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
      return mix(mix(ns_hash(i), ns_hash(i + vec2(1.0, 0.0)), f.x), mix(ns_hash(i + vec2(0.0, 1.0)), ns_hash(i + vec2(1.0, 1.0)), f.x), f.y); }
    float ns_fbm(vec2 p){ float s = 0.0, a = 0.5; for (int i = 0; i < ${CFG.CLOUD_OCTAVES}; i++) { s += a * ns_n2(p); p = p * 2.03 + vec2(1.7, 9.2); a *= 0.5; } return s; }
    vec4 ns_clouds(vec3 dir){
      if (dir.y < 0.0) return vec4(0.0);
      vec2 uv = dir.xz / (dir.y + 0.18) * 1.6 + vec2(nsTime * 0.006, nsTime * 0.0025);
      float n = ns_fbm(uv);
      float cov = smoothstep(0.46, 0.76, n);
      float toward = ns_fbm(uv + NS_LS.xz * 0.12);
      float lit = clamp(0.45 + (n - toward) * 5.0, 0.0, 1.0);
      float mg = pow(max(dot(dir, NS_LS), 0.0), 8.0);
      vec3 col = vec3(0.012, 0.014, 0.026) + vec3(0.10, 0.11, 0.15) * lit * 0.4 + vec3(0.55, 0.62, 0.85) * mg * (0.15 + 0.6 * (1.0 - cov)) * lit;
      return vec4(col, cov * smoothstep(0.0, 0.18, dir.y) * ${f(CFG.CLOUDS, 3)});
    }
    vec3 ns_moon(vec3 dir){
      float m = dot(dir, NS_LS);
      float disc = smoothstep(0.99955, 0.99975, m);
      vec3 q = dir - NS_LS * m;
      float spots = 0.82 + 0.18 * sin(q.x * 2400.0) * sin(q.z * 2100.0 + q.y * 900.0);
      vec3 col = vec3(1.6, 1.6, 1.5) * disc * spots;
      col += vec3(0.55, 0.62, 0.85) * (pow(max(m, 0.0), 900.0) * 0.45 + pow(max(m, 0.0), 30.0) * 0.04);
      return col;
    }
    vec3 ns_realm_sky(vec3 dir, vec3 baseCol){
      if (emRealm < 0.5 || emRealmMix < 0.001) return baseCol;
      vec3 c = baseCol;
      float y = clamp(dir.y, 0.0, 1.0);
      float az = atan(dir.z, dir.x);
      float m = dot(dir, NS_LS);
      if (emRealm < 1.5) {
        float ring = exp(-pow((m - 0.9968) * 340.0, 2.0));
        float flare = pow(max(m, 0.0), 18.0) * 0.65 + pow(max(m, 0.0), 180.0) * 1.4;
        float core = smoothstep(0.9970, 0.9978, m);
        vec3 ecl = vec3(1.5, 0.14, 0.08) * ring * 2.2 + vec3(0.9, 0.08, 0.05) * flare;
        c = mix(c + ecl, vec3(0.01, 0.002, 0.004), core);
        c += vec3(0.45, 0.04, 0.03) * exp(-y * 5.0);
      } else if (emRealm < 2.5) {
        float sun = smoothstep(0.9980, 0.9992, m);
        c += vec3(2.2, 1.85, 1.0) * sun + vec3(1.1, 0.78, 0.28) * pow(max(m, 0.0), 12.0) * 0.65;
        if (dir.y > 0.12) {
          vec2 p = dir.xz / (dir.y + 0.25);
          float r = length(p);
          float a = atan(p.y, p.x);
          float r1 = exp(-pow((r - 0.55) * 36.0, 2.0)) * (0.55 + 0.45 * step(0.3, fract(a * 3.82 + nsTime * 0.08)));
          float r2 = exp(-pow((r - 0.92) * 32.0, 2.0)) * (0.55 + 0.45 * step(0.25, fract(a * 5.73 - nsTime * 0.06)));
          float spokes = exp(-abs(sin(a * 6.0 + nsTime * 0.12)) * 28.0) * smoothstep(0.25, 0.55, r) * smoothstep(1.15, 0.90, r);
          c += vec3(1.4, 1.05, 0.42) * (r1 + r2 + spokes * 0.55) * smoothstep(0.12, 0.35, dir.y);
        }
      } else if (emRealm < 3.5) {
        float wave = sin(az * 6.0 + nsTime * 1.1) * 0.12 + sin(az * 13.0 - nsTime * 1.7) * 0.06;
        float band = exp(-pow((y - 0.26 - wave) * 9.0, 2.0));
        float scan = 0.6 + 0.4 * step(0.5, fract(y * 55.0 - nsTime * 1.5));
        c += mix(vec3(0.0, 0.95, 1.0), vec3(0.95, 0.12, 0.85), 0.5 + 0.5 * sin(az * 3.0 + nsTime * 0.5)) * band * scan * 0.72;
        if (dir.y > 0.02) {
          vec2 gp = dir.xz / (dir.y + 0.28) * 3.0;
          vec2 gf = abs(fract(gp - 0.5) - 0.5);
          float gl = (1.0 - smoothstep(0.0, 0.035, min(gf.x, gf.y))) * smoothstep(0.02, 0.28, dir.y) * 0.42;
          c += vec3(0.05, 0.85, 1.0) * gl;
        }
      } else if (emRealm < 4.5) {
        vec2 nuv = dir.xz / (abs(dir.y) + 0.45) * 1.4;
        float n1 = ns_fbm(nuv + vec2(nsTime * 0.01, -nsTime * 0.008));
        float n2 = ns_fbm(nuv * 2.1 - vec2(nsTime * 0.015, 1.7));
        vec3 neb = mix(vec3(0.45, 0.08, 0.85), vec3(0.06, 0.72, 0.98), n2) * smoothstep(0.32, 0.82, n1) * smoothstep(0.0, 0.25, y);
        c += neb * 0.65;
        float bhCore = smoothstep(0.9966, 0.9976, m);
        float bhRing = exp(-pow((m - 0.9960) * 260.0, 2.0));
        c = mix(c + vec3(0.85, 0.45, 1.4) * bhRing * 1.9 + vec3(0.25, 0.85, 1.2) * pow(max(m, 0.0), 40.0) * 0.5, vec3(0.005, 0.0, 0.015), bhCore);
      } else if (emRealm < 5.5) {
        float a1 = sin(az * 4.0 + nsTime * 0.45) * 0.14 + sin(az * 9.0 - nsTime * 0.8) * 0.06;
        float a2 = cos(az * 5.0 - nsTime * 0.35) * 0.12 + sin(az * 11.0 + nsTime * 0.6) * 0.05;
        float cur1 = exp(-pow((y - 0.32 - a1) * 7.5, 2.0)) * (0.55 + 0.45 * ns_fbm(vec2(az * 4.0, y * 6.0 - nsTime * 0.4)));
        float cur2 = exp(-pow((y - 0.48 - a2) * 8.5, 2.0)) * (0.55 + 0.45 * ns_fbm(vec2(az * 5.5 + 3.0, y * 7.0 - nsTime * 0.3)));
        c += vec3(0.08, 1.0, 0.68) * cur1 * 0.85 + vec3(0.18, 0.62, 1.1) * cur2 * 0.65;
      } else {
        float sun = smoothstep(0.9960, 0.9985, m);
        c += vec3(2.4, 1.6, 0.6) * sun + vec3(1.3, 0.45, 0.08) * pow(max(m, 0.0), 8.0) * 0.85;
        float emb = ns_fbm(vec2(az * 3.5, y * 5.0 - nsTime * 0.35));
        c += vec3(1.1, 0.28, 0.05) * smoothstep(0.45, 0.82, emb) * exp(-y * 2.8) * 0.7;
      }
      return mix(baseCol, c, emRealmMix);
    }
  `;

  // =====================================================================
  // Surface materials, decided per object from map GLB node names
  // =====================================================================
  const MAT = { AUTO: 0, STONE: 1, ROCK: 2, WOOD: 3, METAL: 4, FOLIAGE: 5, BARK: 6, SOIL: 7, CLOTH: 8, LIGHT: 9, SNOW: 10, CERAMIC: 11, ORGANIC: 12, WET: 13, BONE: 14, ICE: 15 };
  const MAT_RULES = [
    [/^(water|ocean|sea|lake|river|pond|bucketwater|waterBucket)/i, MAT.AUTO],
    [/windowLight|^lights?$|glowDisk|holyLight|lightRay|light Particle|lightbox|candle|cndle|^torch$|hangingLight|stoneLantern/i, MAT.LIGHT],
    [/mudPuddle|oasis/i, MAT.WET],
    [/iceRoad|^Ice_|icicle/i, MAT.ICE],
    [/bark|cutTree|bambooStick|bambooLadder/i, MAT.BARK],
    [/flagtower|holderWalls/i, MAT.STONE],
    [/roofing|roofTiling(?!Bamboo)/i, MAT.CERAMIC],
    [/bookShelf|ropeBridgeBoards|ropeBridgePole|Oud$/i, MAT.WOOD],
    [/snow/i, MAT.SNOW],
    [/bone|skeleton|skull|^Head$|right_hand|^Foot$/i, MAT.BONE],
    [/spear|sword|katana$|jian|axe|pickaxe|saw$|scimitar|armor|shield|coin|gold|chain|nail|gear|gong|chandelier|scythe|shovel|hammer|crown|cupRoyale|spoon|birdCage|spikes|arrowGuard|^holder$|torchHolder|spearHolder|^Gear|bladed|blunt/i, MAT.METAL],
    [/[gG]rass|[lL]eaf|[lL]eave|^ivy|[fF]ern|monstera|[fF]lower|[pP]lant|liana|[vV]ine|[bB]ush|treeDistant|[cC]act|prickly|BambooTreeBranch|cherryBlossomBranch|strawBatch/, MAT.FOLIAGE],
    [/apple|carrot(?!Mud)|banana|grape|kiwi|pumpkin(?!Leaf)|fruit|food|drumstick|orange/i, MAT.ORGANIC],
    [/sand|mud|soil|dune|road|dirt|carrotMudHill|graveSoil/i, MAT.SOIL],
    [/banner|^flag$|flagDecor|teamFlag|carpet|^tent|^bag|^ropes?$|ropeBridgeRope|laternRope|clothRail|scroll|^book|feather|decorPanels|spiderWeb/i, MAT.CLOTH],
    [/roofTiling(?!Bamboo)|^roof_|roofGuard|greekRoof|roofOrnament|^pot|brokenPot|vase|bowl|teapot|bottle|mugs|^cup/i, MAT.CERAMIC],
    [/wood|crate|create|barrel|bench|chair|table|shelf|door|gate(?!Block)|ladder|ropeBridgeBoards|ropeBridgePole|fence|chest|coffin|chariot|cabin|farm|bucket|beam|roofHolders|polesMain|pointypole|clothRail|hanger|warDrum|windmill|^stairs?$|floorBoards|bamboo|katanaHolder|arrowBox|arrowBundle|^arrow|lid|plate|shopBox|firePit|aimingDummy|mediumBow|koto|oud/i, MAT.WOOD],
    [/rock|cliff|mountain|bigStones|smallStones|tinyStones|mainRocks|brokenWallStones/i, MAT.ROCK],
    [/stone|pillar|column|wall|statue|tomb|grave|obelisk|tile|tiling|brick|museum|hieroglyph|greek|centreTower|guardTower|tower|arch|stair|lantern|^well|tunnel|throne|floorDisk|floor_Disk|floorLines|flooring|letsJump|stencil|blockP|gateBlock|crossStone|squarePillar|wallDetails|statueCarry|flagStone|flagpPedestal|pedestal|curch|mainGate|main_|middleBuilding|spawnBuilding|doubleWall|foldableWall|viewBlock|sittingStatue/i, MAT.STONE],
  ];
  const GENERIC = /^(Cube|Plane|Cylinder|Sphere|Torus|BezierCircle|Circle|Icosphere|Cone|Mball|floor|Text|landscape|landscapeOuterRing|hills|hillMainArea|surroundings|surroudingsDecor|outerDecoration|treeNormal|thisIsNothing|hint|HD)$/i;
  function matOfName(name) {
    const n = String(name || '').replace(/(\.\d+|_\d+|\d+)+$/, '').replace(/_+$/, '');
    if (!n || GENERIC.test(n)) return MAT.AUTO;
    for (const [re, m] of MAT_RULES) if (re.test(n)) return m;
    return MAT.AUTO;
  }

  const SKIP_LIGHT = /\/\/fragment shader for\s+(skydome|lights|screenFlash|arrowTrail)\b/;
  const stats = { mode: 'lite', seen: 0, lit: 0, haze: 0, sky: 0, starsMoon: 0, lamps: 0, graded: 0 };

  function patchSource(src, webgl2) {
    if (typeof src !== 'string' || src.length < 32) return src;
    if (CFG.MATERIALS && src.indexOf('//vertex shader for') !== -1 && src.indexOf('vNsMat') === -1 && /vColor\s*=\s*col\s*;/.test(src)) {
      src = src.replace(/varying\s+vec3\s+vColor\s*;/, 'varying vec3 vColor;\n\t\t\tattribute float nsMat;\n\t\t\tvarying float vNsMat;')
               .replace(/vColor\s*=\s*col\s*;/, 'vColor = col; vNsMat = nsMat;');
      if (CFG.SWAY > 0 && /worldPos\s*=\s*modifyWorldPos\s*\(\s*worldPos\s*\)\s*;/.test(src)) {
        src = src.replace(/varying\s+float\s+vNsMat\s*;/, 'varying float vNsMat;\n\t\t\tuniform float nsTime;')
                 .replace(/worldPos\s*=\s*modifyWorldPos\s*\(\s*worldPos\s*\)\s*;/, `worldPos = modifyWorldPos(worldPos);
\t\t\t\tif (nsMat > 4.5 && nsMat < 5.5) {
\t\t\t\t\tfloat ph = dot(worldPos.xyz, vec3(0.37, 0.21, 0.29));
\t\t\t\t\tfloat gust = 0.6 + 0.4 * sin(nsTime * 0.35 + worldPos.x * 0.05);
\t\t\t\t\tworldPos.xz += vec2(sin(nsTime * 1.7 + ph * 3.0) + 0.35 * sin(nsTime * 4.1 + ph * 9.0), 0.6 * cos(nsTime * 1.3 + ph * 2.6)) * ${f(CFG.SWAY, 3)} * gust;
\t\t\t\t\tworldPos.y += sin(nsTime * 2.3 + ph * 5.0) * ${f(CFG.SWAY * 0.25, 4)};
\t\t\t\t}`);
      }
      stats.vtx = (stats.vtx || 0) + 1;
    }
    if (src.indexOf('getFogcolor') === -1 && src.indexOf('computeFog') === -1) return src;
    let out = src;

    // 1. Night haze through the game's own fog code
    const b1 = out;
    out = out.replace(/return\s*1\.0\s*-\s*exp\s*\(\s*-\s*dist\s*\*\s*fogAmount\s*\)\s*;/g, `return 1.0 - exp(-dist * ${f(CFG.HAZE, 6)} * nsOn);`);
    out = out.replace(/return\s*clamp\s*\(\s*fog\s*,\s*0\.0\s*,\s*1\.0\s*\)\s*;/g, `return 1.0 - exp(-dist * ${f(CFG.HAZE, 6)} * nsOn);`);
    if (out !== b1 && out.indexOf('uniform float nsOn;') === -1) out = out.replace(/varying\s+vec4\s+worldPos\s*;/, 'varying vec4 worldPos;\n\t\t\tuniform float nsOn;');
    if (out !== b1) stats.haze++;

    // 2. Night sky colours + moon scatter + inline ACES grading helper
    if (out.indexOf('getFogcolor') !== -1 && out.indexOf('uniform float nsOn;') !== -1) {
      const b2 = out;
      out = out
        .replace(/return\s*mix\s*\(\s*skyMidCol\s*,\s*skyLowCol\s*,\s*lerpValue\s*\)\s*;/g, 'return mix(mix(skyMidCol, skyLowCol, lerpValue), mix(mix(NS_MID, emSkyMid, emRealmMix), mix(NS_LOW, emSkyLow, emRealmMix), lerpValue), nsOn);')
        .replace(/return\s*mix\s*\(\s*skyMidCol\s*,\s*skyHighCol\s*,\s*lerpValue\s*\)\s*;/g, 'return mix(mix(skyMidCol, skyHighCol, lerpValue), mix(mix(NS_MID, emSkyMid, emRealmMix), mix(NS_HIGH, emSkyHigh, emRealmMix), lerpValue), nsOn);');
      if (out !== b2) {
        out = out.replace(/vec3\s+getFogcolor\s*\(\s*\)\s*\{/, SKY_CONSTS + '\n\t\t\tvec3 getFogcolor(){');
        out = out.replace(/col\s*=\s*mix\s*\(\s*col\s*,\s*getFogcolor\s*\(\s*\)\s*,\s*fogLerpValue\s*\)\s*;/, 'col = mix(col, getFogcolor() + nsScatter() * nsOn, fogLerpValue);');
        stats.sky++;
      }
    }

    // 3. Single-pass moon shading, diffuse lamps, fake water & player readability
    if (CFG.NIGHT_LIGHT && webgl2 && out.indexOf('uniform float nsOn;') !== -1 && /\/\/fragment shader for/.test(out) && /#define FOG/.test(out) && !SKIP_LIGHT.test(out) && out.indexOf('nsLight') === -1) {
      const b3 = out;
      out = out.replace(/vec3\s+modifyCol\s*\(\s*vec3\s+col\s*\)\s*\{/, LIGHT_GLSL + '\n\t\t\tvec3 modifyCol(vec3 col){');
      const fn = CFG.PLAYER_GLOW && /\/\/fragment shader for\s+\w*Skinned\b/.test(out) ? 'nsPlayer' : 'nsLight';
      out = out.replace(/vec3\s+col\s*=\s*modifyCol\s*\(\s*vColor\s*\)\s*;/, `vec3 col = modifyCol(${fn}(vColor));`);
      if (out.indexOf(`modifyCol(${fn}(vColor))`) !== -1) { stats.lit++; if (fn === 'nsPlayer') stats.players = (stats.players || 0) + 1; }
      else out = b3;
    }

    // 4. Lamp glow meshes stay vivid
    if (/\/\/fragment shader for\s+lights\b/.test(out) && out.indexOf('nsLampBoost') === -1) {
      out = out.replace(/vec3\s+col\s*=\s*modifyCol\s*\(\s*vColor\s*\)\s*;/, 'vec3 col = modifyCol(vColor) * 1.8; // nsLampBoost');
    }

    // 5. Stars, moon, light clouds & World Realm skies on the sky dome
    if (/\/\/fragment shader for\s+skydome/.test(out) && out.indexOf('ns_stars') === -1) {
      const b4 = out;
      out = out.replace(/vec3\s+modifyCol\s*\(\s*vec3\s+col\s*\)\s*\{/, SKY_GLSL + '\n\t\t\tvec3 modifyCol(vec3 col){');
      const add = [CFG.STARS ? 'col += ns_stars(nsDir) * (1.0 - smoothstep(0.97, 0.995, dot(nsDir, NS_LS))) * (1.0 + emRealmMix * 0.8);' : '',
        CFG.CLOUDS > 0 ? 'vec4 nsCl = ns_clouds(nsDir); col = mix(col, nsCl.rgb, nsCl.a);' : 'vec4 nsCl = vec4(0.0);',
        CFG.MOON ? 'col += ns_moon(nsDir) * (1.0 - nsCl.a * 0.8) * (1.0 - emRealmMix * 0.85);' : '',
        'col = ns_realm_sky(nsDir, col);'].join(' ');
      out = out.replace(/col\s*=\s*getFogcolor\s*\(\s*\)\s*;/, `col = getFogcolor();\n\t\t\t\tvec3 nsDir = normalize(vec3(worldPos) - cameraPosition);\n\t\t\t\t${add}`);
      if (out !== b4) stats.starsMoon++;
    }

    // 6. Inline Filmic/ACES tone map & saturation/contrast grade right before LinearTosRGB
    if (out.indexOf('nsToneGrade') !== -1 && out.indexOf('uniform float nsOn;') !== -1 && /gl_FragColor\s*=\s*LinearTosRGB\s*\(\s*vec4\s*\(\s*col\s*,\s*alpha\s*\)\s*\)\s*;/.test(out)) {
      const b5 = out;
      out = out.replace(
        /gl_FragColor\s*=\s*LinearTosRGB\s*\(\s*vec4\s*\(\s*col\s*,\s*alpha\s*\)\s*\)\s*;/,
        'if (nsOn > 0.5) col = nsToneGrade(col);\n\t\t\t\tgl_FragColor = LinearTosRGB(vec4(col, alpha));'
      );
      if (out !== b5) stats.graded++;
    }
    return out;
  }

  function hook(ctxProto, webgl2) {
    if (!ctxProto || ctxProto.__nsPatched) return;
    const orig = ctxProto.shaderSource;
    ctxProto.shaderSource = function (shader, source) {
      let out = source;
      try { stats.seen++; out = patchSource(source, webgl2); }
      catch (err) { console.warn('[NightRealism Lite] patch failed, using original:', err); out = source; }
      return orig.call(this, shader, out);
    };
    ctxProto.__nsPatched = true;
  }
  hook(window.WebGL2RenderingContext && WebGL2RenderingContext.prototype, true);

  // Watch asset worker map loads for water rectangles & material tagging
  const mapWatch = { asset: null, hash: null, base: 'https://narrow-one.com/config/', gameBase: location.origin + '/', loading: false, epoch: 0 };
  const onMapMsg = (m, via) => {
    try {
      if (m && typeof m.type === 'string') { mapWatch.msgs = (mapWatch.msgs || 0) + 1; mapWatch.via = via; }
      if (m && m.type === 'setConfigBasePath' && m.args && typeof m.args[0] === 'string') mapWatch.base = m.args[0];
      else if (m && m.type === 'setBasePath' && m.args && typeof m.args[0] === 'string') mapWatch.gameBase = m.args[0];
      else if (m && m.type === 'loadMap' && m.args && m.args[0]) {
        const rq = m.args[0].request || {};
        const c = rq.type === 'config' && rq.config;
        mapWatch.asset = c && c.assetName && !c.isNasset ? c.assetName : null;
        mapWatch.hash = c ? c.hash : null;
        mapWatch.loading = rq.type === 'loading';
        mapWatch.url = null;
        mapWatch.epoch++;
        mapWatch.state = 'msg ' + (mapWatch.asset || (mapWatch.loading ? 'menu' : 'none'));
      }
    } catch (e) {}
  };
  try {
    const wpm = Worker.prototype.postMessage;
    Worker.prototype.postMessage = function (m) { onMapMsg(m, 'worker'); return wpm.apply(this, arguments); };
  } catch (e) {}
  try {
    const ppm = MessagePort.prototype.postMessage;
    MessagePort.prototype.postMessage = function (m) { if (m && m.type === 'loadMap') onMapMsg(m, 'port'); return ppm.apply(this, arguments); };
  } catch (e) {}
  hook(window.WebGLRenderingContext && WebGLRenderingContext.prototype, false);

  // =====================================================================
  // Engine side, sharing the game's bundled Three.js module
  // =====================================================================
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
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
    const own = (k) => fns.find((v) => Object.prototype.hasOwnProperty.call(v.prototype, k) && v.prototype[k] === true);
    const T = {
      Object3D: fns.find((v) => v.prototype.isObject3D && !Object.getPrototypeOf(v.prototype).isObject3D),
      BufferAttribute: fns.find((v) => Object.prototype.hasOwnProperty.call(v.prototype, 'isBufferAttribute')),
      ShaderMaterial: own('isShaderMaterial'),
      PerspectiveCamera: own('isPerspectiveCamera'),
      Texture: own('isTexture'),
      Matrix4: own('isMatrix4'),
      Vector2: own('isVector2'),
      Vector3: own('isVector3'),
      Color: own('isColor'),
    };
    for (const [k, v] of Object.entries(T)) if (!v) throw new Error('three class missing: ' + k);
    return T;
  }

  class V4 {
    constructor(x = 0, y = 0, z = 0, w = 0) { this.x = x; this.y = y; this.z = z; this.w = w; }
    set(x, y, z, w) { this.x = x; this.y = y; this.z = z; this.w = w; return this; }
    copy(v) { return this.set(v.x, v.y, v.z, v.w); }
    clone() { return new V4().copy(this); }
    multiplyScalar(k) { this.x *= k; this.y *= k; this.z *= k; this.w *= k; return this; }
    floor() { this.x = Math.floor(this.x); this.y = Math.floor(this.y); this.z = Math.floor(this.z); this.w = Math.floor(this.w); return this; }
    equals(v) { return v.x === this.x && v.y === this.y && v.z === this.z && v.w === this.w; }
    toArray(a = [], o = 0) { a[o] = this.x; a[o + 1] = this.y; a[o + 2] = this.z; a[o + 3] = this.w; return a; }
  }
  function makeRT(T, w, h) {
    const tex = new T.Texture();
    tex.image = { width: w, height: h, depth: 1 };
    tex.generateMipmaps = false; tex.minFilter = 1003; tex.magFilter = 1003; // NearestFilter (packed depth)
    return {
      isWebGLRenderTarget: true, width: w, height: h, depth: 1,
      scissor: new V4(0, 0, w, h), scissorTest: false, viewport: new V4(0, 0, w, h),
      texture: tex, depthBuffer: true, stencilBuffer: false, depthTexture: null, _l: {},
      addEventListener(t, fn) { (this._l[t] || (this._l[t] = [])).push(fn); },
      hasEventListener(t, fn) { return !!(this._l[t] && this._l[t].includes(fn)); },
      removeEventListener(t, fn) { const a = this._l[t]; if (a) { const i = a.indexOf(fn); if (i >= 0) a.splice(i, 1); } },
      dispatchEvent(e) { e.target = this; for (const fn of (this._l[e.type] || []).slice()) fn.call(this, e); },
      dispose() { this.dispatchEvent({ type: 'dispose' }); },
    };
  }
  function orthoCam(T, l, r, t, b, n, fa) {
    const c = new T.PerspectiveCamera();
    c.projectionMatrix.makeOrthographic(l, r, t, b, n, fa);
    c.projectionMatrixInverse.copy(c.projectionMatrix).invert();
    c.updateProjectionMatrix = () => {};
    return c;
  }

  function start(T) {
    const isGame = (m) => m && m.isShaderMaterial && typeof m.fragmentShader === 'string' && m.fragmentShader.indexOf('//fragment shader for') !== -1;
    const lampPos = [], lampCol = [];
    for (let i = 0; i < NL; i++) { lampPos.push(new T.Vector3()); lampCol.push(new T.Vector3()); }
    const S2 = CFG.DYN_SHADOW_SIZE, R2 = CFG.DYN_SHADOW_RANGE;
    const rtShadow = makeRT(T, S2, S2);
    const shared = {
      nsShadowMap: { value: rtShadow.texture },
      nsShadowMat: { value: new T.Matrix4() },
      nsShadowOn: { value: 0 },
      nsShadowTexel: { value: new T.Vector2(1 / S2, 1 / S2) },
      nsLP: { value: lampPos },
      nsLC: { value: lampCol },
      nsLN: { value: 0 },
      nsOn: { value: 0 },
      nsWB: { value: Array.from({ length: 8 }, () => new V4()) },
      nsWH: { value: new Array(8).fill(-1e4) },
      nsWN: { value: 0 },
      nsTime: { value: 0 },
      emRealm: { value: 0 },
      emRealmMix: { value: 0 },
      emSkyHigh: { value: new T.Vector3(...CFG.SKY_HIGH) },
      emSkyMid: { value: new T.Vector3(...CFG.SKY_MID) },
      emSkyLow: { value: new T.Vector3(...CFG.SKY_LOW) },
      emWorldTint: { value: new T.Vector3(1, 1, 1) },
      emWorldMix: { value: 0 },
      emWorldRim: { value: new T.Vector3(0.4, 0.8, 1) },
      emWorldRimAmt: { value: 0 },
      emWorldOrigin: { value: new T.Vector3(0, 0, 0) },
      emDomainRad: { value: 0 },
    };

    const Mat = Object.getPrototypeOf(T.ShaderMaterial.prototype);
    const origOBC = Mat.onBeforeCompile;
    Mat.onBeforeCompile = function () {
      try {
        if (isGame(this) && this.uniforms && !this.uniforms.nsShadowMap) Object.assign(this.uniforms, shared);
        if (isGame(this) && (!this.defaultAttributeValues || !this.defaultAttributeValues.nsMat)) this.defaultAttributeValues = Object.assign({}, this.defaultAttributeValues, { nsMat: [0] });
      } catch (e) {}
      return origOBC.apply(this, arguments);
    };
    const ensureUniforms = (m) => {
      if (!m.defaultAttributeValues || !m.defaultAttributeValues.nsMat) m.defaultAttributeValues = Object.assign({}, m.defaultAttributeValues, { nsMat: [0] });
      if (!m.uniforms.nsShadowMap) { Object.assign(m.uniforms, shared); m.customProgramCacheKey = () => 'nsNightLite11'; m.needsUpdate = true; }
    };

    // ---------------- lamps: cluster glow meshes into nearest NL point lights ----------------
    const lampCache = new WeakMap();
    const allLamps = new Set();
    function lampsOf(mesh) {
      let list = lampCache.get(mesh);
      if (list) return list;
      list = [];
      const g = mesh.geometry, pos = g && g.attributes.position, col = g && g.attributes.color;
      if (pos && pos.count < 200000) {
        mesh.updateWorldMatrix(true, false);
        const cells = new Map(), v = new T.Vector3(), CS = 1.5;
        for (let i = 0; i < pos.count; i++) {
          v.fromBufferAttribute(pos, i).applyMatrix4(mesh.matrixWorld);
          const k = `${Math.floor(v.x / CS)},${Math.floor(v.y / CS)},${Math.floor(v.z / CS)}`;
          let c = cells.get(k);
          if (!c) cells.set(k, (c = { x: 0, y: 0, z: 0, r: 0, g: 0, b: 0, n: 0 }));
          c.x += v.x; c.y += v.y; c.z += v.z; c.n++;
          if (col) { c.r += col.getX(i); c.g += col.getY(i); c.b += col.getZ(i); }
        }
        const pts = [...cells.values()].map((c) => ({ p: new T.Vector3(c.x / c.n, c.y / c.n, c.z / c.n), c: col ? [c.r / c.n, c.g / c.n, c.b / c.n] : [1, 1, 1], n: c.n }));
        for (const q of pts) {
          const near = list.find((l) => l.p.distanceTo(q.p) < 2.5);
          if (near) { const t = q.n / (near.n + q.n); near.p.lerp(q.p, t); near.n += q.n; }
          else list.push(q);
          if (list.length > 300) break;
        }
        for (const l of list) {
          const m = Math.max(l.c[0], l.c[1], l.c[2], 1e-3);
          if (CFG.CYBER) {
            const k = Math.abs(Math.floor(l.p.x * 7.13 + l.p.z * 3.71 + l.p.y * 1.3)) % CFG.NEON_LAMPS.length;
            l.c = CFG.NEON_LAMPS[k].map((x) => x * CFG.LAMP_POWER);
          } else l.c = l.c.map((x, i) => (x / m) * CFG.LAMP_COLOR[i] * CFG.LAMP_POWER);
        }
      }
      lampCache.set(mesh, list);
      stats.lamps += list.length;
      return list;
    }
    const camPos = new T.Vector3();
    function updateLamps(cam) {
      cam.getWorldPosition(camPos);
      const cand = [];
      for (const mesh of allLamps) for (const l of lampsOf(mesh)) cand.push(l);
      cand.sort((a, b) => a.p.distanceToSquared(camPos) - b.p.distanceToSquared(camPos));
      const n = Math.min(NL, cand.length);
      for (let i = 0; i < n; i++) { lampPos[i].copy(cand[i].p); lampCol[i].set(cand[i].c[0], cand[i].c[1], cand[i].c[2]); }
      shared.nsLN.value = CFG.LAMPS ? n : 0;
      allLamps.clear();
    }

    // ---------------- lightweight dynamic-only shadows (players, bows, arrows, flags) ----------------
    const lightCam = orthoCam(T, -R2, R2, R2, -R2, 1, 600);
    const bias = new T.Matrix4().set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1);
    const Ld = new T.Vector3(...L);
    const focus = new T.Vector3(), tmp = new T.Vector3(), camPos2 = new T.Vector3();
    const lightRot = new T.Matrix4().lookAt(new T.Vector3(0, 0, 0), Ld.clone().negate(), new T.Vector3(0, 1, 0));
    const lightRotInv = lightRot.clone().invert();
    const DEPTH_FRAG = '#include <packing>\nvoid main(){ gl_FragColor = packDepthToRGBA(gl_FragCoord.z); }';
    const twins = new WeakMap();
    const NO_CAST = /^(skydome|lights|screenFlash|arrowTrail|snow)$/;
    const clearCol = new T.Color();
    const hidden = [], swapped = [];
    let busy = false, shadowErrors = 0;
    const isMapMesh = (o) => o.name === 'map_merged' || (o.isMesh && Array.isArray(o.material) && o.geometry && o.geometry.attributes && o.geometry.attributes.position && o.geometry.attributes.position.count > 5000);
    function twinOf(m) {
      let t = twins.get(m);
      if (!t) {
        t = new T.ShaderMaterial({ vertexShader: m.vertexShader, fragmentShader: DEPTH_FRAG, uniforms: m.uniforms, side: m.side, vertexColors: true });
        t.defaultAttributeValues = { ...t.defaultAttributeValues, ...(m.defaultAttributeValues || {}) };
        twins.set(m, t);
      }
      return t;
    }
    function placeLight(lc, center, range, size) {
      const texel = (2 * range) / size;
      tmp.copy(center).applyMatrix4(lightRotInv);
      tmp.x = Math.round(tmp.x / texel) * texel; tmp.y = Math.round(tmp.y / texel) * texel;
      focus.copy(tmp).applyMatrix4(lightRot);
      lc.position.copy(focus).addScaledVector(Ld, 300);
      lc.lookAt(focus);
      lc.updateMatrixWorld(true);
    }

    function prepareScene(scene, cam, doShadow) {
      scene.traverseVisible((o) => {
        if (!o.isMesh && !o.isPoints && !o.isLine && !o.isSprite) return;
        const m = o.material;
        if (o.isMesh && Array.isArray(m)) {
          if (!m.every(isGame)) { if (doShadow) hidden.push(o); return; }
          m.forEach(ensureUniforms);
          if (!doShadow) return;
          // Skip the static map geometry completely so Lite stays fast on mobile
          if (isMapMesh(o) || m.some((x) => NO_CAST.test(x.name || '') || x.transparent || !x.depthWrite)) { hidden.push(o); return; }
          swapped.push(o, m);
          o.material = m.map(twinOf);
          return;
        }
        if (!o.isMesh || !isGame(m)) { if (doShadow) hidden.push(o); return; }
        ensureUniforms(m);
        if (m.name === 'lights') {
          let p = o, koth = false;
          while (p) { if (/king of the hill/.test(p.name || '')) { koth = true; break; } p = p.parent; }
          if (!koth) allLamps.add(o);
        }
        if (!doShadow) return;
        if (isMapMesh(o) || NO_CAST.test(m.name || '') || m.transparent || !m.depthWrite) { hidden.push(o); return; }
        swapped.push(o, m);
        o.material = twinOf(m);
      });
      updateLamps(cam);
    }

    function shadowPass(scene, cam) {
      cam.getWorldPosition(camPos2);
      prepareScene(scene, cam, true);
      if (swapped.length === 0) {
        hidden.length = 0;
        shared.nsShadowOn.value = 0;
        return;
      }
      const prevTarget = renderer.getRenderTarget();
      renderer.getClearColor(clearCol); const prevAlpha = renderer.getClearAlpha();
      busy = true;
      for (const o of hidden) o.visible = false;
      try {
        placeLight(lightCam, camPos2, R2, S2);
        shared.nsShadowMat.value.multiplyMatrices(bias, lightCam.projectionMatrix).multiply(lightCam.matrixWorldInverse);
        renderer.setRenderTarget(rtShadow);
        renderer.setClearColor(0xffffff, 1);
        renderer.clear(true, true, false);
        renderer.render(scene, lightCam);
        shared.nsShadowOn.value = 1;
        stats.dynShadows = true;
      } finally {
        busy = false;
        for (const o of hidden) o.visible = true;
        for (let i = 0; i < swapped.length; i += 2) swapped[i].material = swapped[i + 1];
        hidden.length = 0; swapped.length = 0;
        renderer.setRenderTarget(prevTarget);
        renderer.setClearColor(clearCol, prevAlpha);
      }
    }

    // ---------------- map GLB parsing for water bounds & material tagging ----------------
    async function readGlbJson(url) {
      let res = null;
      try { res = await caches.match(url); } catch (e) {}
      if (!res) res = await fetch(url);
      if (!res.ok) throw new Error('HTTP ' + res.status);
      const rd = res.body.getReader();
      let buf = new Uint8Array(0);
      const need = (n) => buf.length >= n;
      while (true) {
        const { value, done } = await rd.read();
        if (value) { const nb = new Uint8Array(buf.length + value.length); nb.set(buf); nb.set(value, buf.length); buf = nb; }
        if (need(20)) {
          const dv = new DataView(buf.buffer);
          if (dv.getUint32(0, true) !== 0x46546c67) { rd.cancel(); return null; }
          const L = dv.getUint32(12, true);
          if (need(20 + L)) { rd.cancel(); return JSON.parse(new TextDecoder().decode(buf.subarray(20, 20 + L))); }
        }
        if (done) return null;
      }
    }
    function nodeMat(n) {
      const m = new T.Matrix4();
      if (n.matrix) return m.fromArray(n.matrix);
      const t = n.translation || [0, 0, 0], r = n.rotation || [0, 0, 0, 1], sc = n.scale || [1, 1, 1];
      const x = r[0], y = r[1], z = r[2], w = r[3];
      m.set(
        (1 - 2 * (y * y + z * z)) * sc[0], 2 * (x * y - z * w) * sc[1], 2 * (x * z + y * w) * sc[2], t[0],
        2 * (x * y + z * w) * sc[0], (1 - 2 * (x * x + z * z)) * sc[1], 2 * (y * z - x * w) * sc[2], t[1],
        2 * (x * z - y * w) * sc[0], 2 * (y * z + x * w) * sc[1], (1 - 2 * (x * x + y * y)) * sc[2], t[2],
        0, 0, 0, 1);
      return m;
    }
    function mapInfoFromGltf(j) {
      const nodes = j.nodes || [], parent = new Map();
      nodes.forEach((n, i) => (n.children || []).forEach((c) => parent.set(c, i)));
      const water = [], parts = [], v = new T.Vector3();
      const all = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
      nodes.forEach((n, i) => {
        if (n.mesh == null || /collider/i.test(n.name || '')) return;
        const M = nodeMat(n); let k = i;
        while (parent.has(k)) { k = parent.get(k); M.premultiply(nodeMat(nodes[k])); }
        const isWater = /^(water|ocean|sea|lake|river|pond)/i.test(n.name || '');
        const mat = matOfName(n.name);
        for (const pr of j.meshes[n.mesh].primitives || []) {
          const acc = j.accessors[pr.attributes.POSITION];
          if (!acc || !acc.min || !acc.max) continue;
          const b = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
          for (let c = 0; c < 8; c++) {
            v.set(c & 1 ? acc.max[0] : acc.min[0], c & 2 ? acc.max[1] : acc.min[1], c & 4 ? acc.max[2] : acc.min[2]).applyMatrix4(M);
            b[0] = Math.min(b[0], v.x); b[1] = Math.min(b[1], v.y); b[2] = Math.min(b[2], v.z);
            b[3] = Math.max(b[3], v.x); b[4] = Math.max(b[4], v.y); b[5] = Math.max(b[5], v.z);
          }
          for (let q = 0; q < 3; q++) { all[q] = Math.min(all[q], b[q]); all[q + 3] = Math.max(all[q + 3], b[q + 3]); }
          if (mat) {
            const inv = M.clone().invert().elements;
            const sx = Math.hypot(M.elements[0], M.elements[1], M.elements[2]) || 1;
            parts.push({ name: n.name, mat, b, inv: Float64Array.from(inv), lo: acc.min.slice(0, 3), hi: acc.max.slice(0, 3), eps: 0.04 / sx,
              vol: Math.max(1e-6, (acc.max[0] - acc.min[0] + 0.02) * (acc.max[1] - acc.min[1] + 0.02) * (acc.max[2] - acc.min[2] + 0.02)) * Math.abs(M.determinant()) });
          }
          if (isWater && b[4] - b[1] <= 0.05) water.push({ h: (b[1] + b[4]) / 2, box: [b[0], b[2], b[3], b[5]], area: (b[3] - b[0]) * (b[5] - b[2]) });
        }
      });
      return { bbox: all, water, parts };
    }

    let mapEpochSeen = -1, curInfo = null, curInfoFor = null;
    async function loadCurrentMapInfo() {
      const ep = mapWatch.epoch, asset = mapWatch.asset || (mapWatch.loading ? 'narrowLoadingMap' : null);
      if (!asset) { curInfo = null; curInfoFor = ep; stats.map = 'no map message (' + (mapWatch.msgs || 0) + ' msgs)'; return; }
      const url = mapWatch.url ? new URL(mapWatch.url) : mapWatch.asset ? new URL('maps/' + asset + '.glb', mapWatch.base) : new URL('static/narrowLoadingMap.glb', mapWatch.gameBase);
      if (!mapWatch.url && mapWatch.asset && mapWatch.hash) url.searchParams.set('hash', mapWatch.hash);
      try {
        const j = await readGlbJson(url.href);
        if (ep !== mapWatch.epoch) return;
        curInfo = j ? mapInfoFromGltf(j) : null;
        if (curInfo) { curInfo.url = url.href; curInfo.asset = asset; }
        stats.map = curInfo ? 'read ' + asset + ' water ' + curInfo.water.length : 'no glb json ' + asset;
      } catch (e) { stats.map = 'read failed ' + asset + ': ' + (e && e.message || e); console.warn('[NightRealism Lite] map read failed', url.href, e); curInfo = null; }
      curInfoFor = ep;
    }
    setInterval(() => {
      stats.mapMsgs = (mapWatch.msgs || 0) + (mapWatch.via ? ' ' + mapWatch.via : '');
      if (!stats.map) stats.map = 'waiting for the map message';
      if ((CFG.WATER || CFG.MATERIALS) && mapWatch.epoch !== mapEpochSeen) { mapEpochSeen = mapWatch.epoch; loadCurrentMapInfo(); }
    }, 500);

    let tagJob = 0;
    function tagMaterials(mesh, info) {
      const g = mesh.geometry, pos = g && g.attributes.position;
      if (!pos || !info || !info.parts.length) { if (g && g.attributes.nsMat) g.deleteAttribute('nsMat'); return null; }
      mesh.updateWorldMatrix(true, false);
      const M = mesh.matrixWorld, v = new T.Vector3();
      const inObb = (p, x, y, z) => {
        const e = p.inv;
        const lx = e[0] * x + e[4] * y + e[8] * z + e[12];
        if (lx < p.lo[0] - p.eps || lx > p.hi[0] + p.eps) return false;
        const ly = e[1] * x + e[5] * y + e[9] * z + e[13];
        if (ly < p.lo[1] - p.eps || ly > p.hi[1] + p.eps) return false;
        const lz = e[2] * x + e[6] * y + e[10] * z + e[14];
        return lz >= p.lo[2] - p.eps && lz <= p.hi[2] + p.eps;
      };
      const sgn = { id: [1, 1], fx: [-1, 1], fz: [1, -1] }, score = { id: 0, fx: 0, fz: 0 }, step = Math.max(1, Math.floor(pos.count / 3000));
      const small = info.parts.filter((p) => p.vol < 300).slice(0, 2500);
      for (const fl in score) {
        const [kx, kz] = sgn[fl];
        for (let i = 0; i < pos.count; i += step) { v.fromBufferAttribute(pos, i).applyMatrix4(M); for (const p of small) if (inObb(p, v.x * kx, v.y, v.z * kz)) { score[fl]++; break; } }
      }
      const top = Math.max(score.id, score.fx, score.fz);
      const flips = top > 0 ? Object.keys(score).filter((fl) => score[fl] >= top * 0.6) : ['id'];
      const flip = flips.join('+');
      const vk = flips.map((fl) => sgn[fl]);
      const CS = 6, grid = new Map(), big = [];
      for (const p of info.parts) {
        const b = p.b;
        if (b[3] - b[0] > 60 || b[5] - b[2] > 60) { big.push(p); continue; }
        for (let x = Math.floor(b[0] / CS); x <= Math.floor(b[3] / CS); x++) for (let z = Math.floor(b[2] / CS); z <= Math.floor(b[5] / CS); z++) {
          const k = x * 65536 + z; let a = grid.get(k); if (!a) grid.set(k, (a = [])); a.push(p);
        }
      }
      const out = new Float32Array(pos.count), count = new Array(16).fill(0);
      let i0 = 0;
      const job = ++tagJob;
      const slice = () => {
        if (job !== tagJob) return;
        const end = Math.min(pos.count, i0 + 120000);
        for (let i = i0; i < end; i++) {
          v.fromBufferAttribute(pos, i).applyMatrix4(M);
          let best = null;
          for (const [kx, kz] of vk) {
            const x = v.x * kx, y = v.y, z = v.z * kz;
            const a = grid.get(Math.floor(x / CS) * 65536 + Math.floor(z / CS));
            if (a) for (const p of a) if ((!best || p.vol < best.vol) && inObb(p, x, y, z)) best = p;
            for (const p of big) if ((!best || p.vol < best.vol) && inObb(p, x, y, z)) best = p;
          }
          out[i] = best ? best.mat : 0;
          count[out[i]]++;
        }
        i0 = end;
        if (i0 < pos.count) { setTimeout(slice, 0); return; }
        g.setAttribute('nsMat', new T.BufferAttribute(out, 1));
        stats.materials = `${info.asset} ${flip} [${score.id}/${score.fx}/${score.fz}] ` + count.map((n, m) => n ? m + ':' + Math.round(100 * n / pos.count) + '%' : '').filter(Boolean).join(' ');
      };
      setTimeout(slice, 0);
      return flips;
    }

    function placeWater(mesh, info, knownFlips) {
      if (!info || !info.water.length) return [];
      const pos = mesh.geometry && mesh.geometry.attributes.position;
      const flipBox = (box, fl) => { const [x0, z0, x1, z1] = box; return fl === 'fx' ? [-x1, z0, -x0, z1] : fl === 'fz' ? [x0, -z1, x1, -z0] : [x0, z0, x1, z1]; };
      let flips = knownFlips;
      if (pos) {
        const big = info.water.reduce((a, b) => (b.area > a.area ? b : a));
        mesh.updateWorldMatrix(true, false);
        const v = new T.Vector3(), score = { id: 0, fx: 0, fz: 0 };
        const boxes = { id: flipBox(big.box, 'id'), fx: flipBox(big.box, 'fx'), fz: flipBox(big.box, 'fz') };
        for (let i = 0; i < pos.count; i++) {
          const y = pos.getY(i);
          if (Math.abs(y + mesh.matrixWorld.elements[13] - big.h) > 0.03) continue;
          v.fromBufferAttribute(pos, i).applyMatrix4(mesh.matrixWorld);
          for (const fl in boxes) { const b = boxes[fl]; if (v.x >= b[0] - 0.1 && v.x <= b[2] + 0.1 && v.z >= b[1] - 0.1 && v.z <= b[3] + 0.1) score[fl]++; }
        }
        const top = Math.max(score.id, score.fx, score.fz);
        if (top > 0) flips = Object.keys(score).filter((fl) => score[fl] >= top * 0.6);
        stats.waterFit = `${info.asset} ${(flips || ['id']).join('+')} ${score.id}/${score.fx}/${score.fz}`;
      }
      flips = flips && flips.length ? flips : ['id'];
      const out = [], seen = new Set();
      for (const w of info.water) for (const fl of flips) {
        const box = flipBox(w.box, fl), k = box.map((n) => n.toFixed(1)).join();
        if (!seen.has(k)) { seen.add(k); out.push({ h: w.h, box, area: w.area }); }
      }
      return out.sort((a, b) => b.area - a.area).slice(0, 8);
    }

    const mapWater = new WeakMap();
    let waterList = [], waterMesh = null, waterCandsLen = null, waterGeo = null, forcedWater = null;
    function applyWaterUniforms() {
      stats.water = waterList.length;
      for (let i = 0; i < 8; i++) {
        const w = waterList[i];
        if (w) { shared.nsWB.value[i].set(w.box[0], w.box[1], w.box[2], w.box[3]); shared.nsWH.value[i] = w.h; }
        else { shared.nsWB.value[i].set(0, 0, 0, 0); shared.nsWH.value[i] = -1e4; }
      }
      shared.nsWN.value = CFG.WATER ? waterList.length : 0;
    }
    function updateWater(scene) {
      let map = scene.children.find((o) => o.name === 'map_merged' && o.isMesh) || null;
      if (!map) for (const o of scene.children) if (o.isMesh && Array.isArray(o.material) && o.geometry && o.geometry.attributes.position && o.geometry.attributes.position.count > 5000) { map = o; break; }
      if (!map) { scene.traverse((o) => { if (!map && o.isMesh && Array.isArray(o.material) && /map/i.test(o.name || '')) map = o; }); }
      if (map && !mapWatch.msgs && map.geometry !== idGeo && !idBusy && map.geometry.attributes.position && map.geometry.attributes.position.count > 5000 && window.caches) {
        idGeo = map.geometry; map.updateWorldMatrix(true, false); identifyFromCache(map);
      }
      if (forcedWater) { if (waterList !== forcedWater) { waterList = forcedWater; waterMesh = null; waterCandsLen = null; applyWaterUniforms(); } return; }
      const key = curInfoFor === mapWatch.epoch ? curInfo : undefined;
      if (key === undefined) { if (waterList.length) { waterList = []; applyWaterUniforms(); } return; }
      const geo = map && map.geometry;
      if (map !== waterMesh || key !== waterCandsLen || geo !== waterGeo) {
        waterMesh = map; waterCandsLen = key; waterGeo = geo;
        const cached = geo && mapWater.get(geo);
        let flip = null;
        if (map && !(cached && cached.info === key) && CFG.MATERIALS) { try { flip = tagMaterials(map, key); } catch (e) { console.warn('[NightRealism Lite] material tagging failed', e); } }
        waterList = map ? (cached && cached.info === key ? cached.list : placeWater(map, key, flip)) : [];
        if (geo) mapWater.set(geo, { info: key, list: waterList });
        applyWaterUniforms();
      }
    }

    let idGeo = null, idBusy = false;
    async function identifyFromCache(map) {
      idBusy = true;
      try {
        const urls = new Set([new URL('static/narrowLoadingMap.glb', mapWatch.gameBase).href]);
        for (const cn of await caches.keys()) {
          const c = await caches.open(cn);
          for (const rq of await c.keys()) if (/\/maps\/[^/?]+\.glb/.test(rq.url)) urls.add(rq.url);
        }
        const pos = map.geometry.attributes.position, M = map.matrixWorld, v = new T.Vector3();
        const n = 600, step = Math.max(1, Math.floor(pos.count / n)), pts = [];
        for (let i = 0; i < pos.count; i += step) { v.fromBufferAttribute(pos, i).applyMatrix4(M); pts.push(v.x, v.y, v.z); }
        const inObb = (p, x, y, z) => {
          const e = p.inv;
          const lx = e[0] * x + e[4] * y + e[8] * z + e[12]; if (lx < p.lo[0] - p.eps || lx > p.hi[0] + p.eps) return false;
          const ly = e[1] * x + e[5] * y + e[9] * z + e[13]; if (ly < p.lo[1] - p.eps || ly > p.hi[1] + p.eps) return false;
          const lz = e[2] * x + e[6] * y + e[10] * z + e[14]; return lz >= p.lo[2] - p.eps && lz <= p.hi[2] + p.eps;
        };
        const res = [];
        for (const url of urls) {
          let j = null; try { j = await readGlbJson(url); } catch (e) {}
          if (!j) continue;
          const info = mapInfoFromGltf(j), CS = 6, grid = new Map();
          for (const p of info.parts) {
            const b = p.b; if (p.vol >= 300 || b[3] - b[0] > 60 || b[5] - b[2] > 60) continue;
            for (let x = Math.floor(b[0] / CS); x <= Math.floor(b[3] / CS); x++) for (let z = Math.floor(b[2] / CS); z <= Math.floor(b[5] / CS); z++) {
              const k = x * 65536 + z; let a = grid.get(k); if (!a) grid.set(k, (a = [])); a.push(p);
            }
          }
          let best = 0;
          for (const [kx, kz] of [[1, 1], [-1, 1], [1, -1]]) {
            let sc = 0;
            for (let i = 0; i < pts.length; i += 3) {
              const x = pts[i] * kx, y = pts[i + 1], z = pts[i + 2] * kz;
              const a = grid.get(Math.floor(x / CS) * 65536 + Math.floor(z / CS));
              if (a) for (const p of a) if (inObb(p, x, y, z)) { sc++; break; }
            }
            best = Math.max(best, sc / (pts.length / 3));
          }
          const m = /\/([^/?]+)\.glb/.exec(url);
          res.push({ url, asset: m ? m[1] : url, score: best });
          await sleep(0);
        }
        res.sort((a, b) => b.score - a.score);
        stats.mapId = res.slice(0, 3).map((r) => r.asset + ' ' + r.score.toFixed(3)).join(', ') + ' (' + res.length + ' files)';
        const top = res[0], base = (x) => x.replace(/Alt$/, '');
        const other = top && res.find((r) => base(r.asset) !== base(top.asset)), second = other ? other.score : 0;
        if (top && top.score >= 0.03 && top.score >= second * 2 && map.geometry === idGeo) {
          const menu = top.asset === 'narrowLoadingMap';
          mapWatch.asset = menu ? null : top.asset; mapWatch.loading = menu; mapWatch.url = top.url; mapWatch.hash = null;
          mapWatch.epoch++; mapWatch.state = 'cache ' + top.asset;
        }
      } catch (e) { stats.mapId = 'failed: ' + (e && e.message || e); }
      idBusy = false;
    }

    // ---------------- hook the renderer (1 main pass + optional 512px dynamic-only shadow) ----------------
    let renderer = null, errors = 0;
    function attach(r) {
      renderer = r;
      const orig = r.render;
      r.render = function (scene, cam) {
        if (busy) return orig.apply(this, arguments);
        const main = cam && cam.isPerspectiveCamera && cam.name === 'cam' && cam.far > 100 && scene && scene.isScene;
        if (!main) { shared.nsOn.value = 0; return orig.apply(this, arguments); }
        shared.nsOn.value = 1;
        renderer = this;
        try {
          if (window.__NIGHT_REALISM__) { window.__NIGHT_REALISM__.scene = scene; window.__NIGHT_REALISM__.cam = cam; window.__NIGHT_REALISM__.r = this; }
          if (CFG.NIGHT_LIGHT) {
            shared.nsTime.value = performance.now() / 1000;
            try {
              if (CFG.DYN_SHADOWS) shadowPass(scene, cam);
              else { shared.nsShadowOn.value = 0; prepareScene(scene, cam, false); }
            } catch (err) {
              shared.nsShadowOn.value = 0;
              if (++shadowErrors < 4) console.warn('[NightRealism Lite] shadow pass error', err);
              if (shadowErrors > 20) { CFG.DYN_SHADOWS = false; console.warn('[NightRealism Lite] dynamic shadows disabled after errors'); }
            }
            try {
              updateWater(scene);
            } catch (err) {
              if (++errors < 4) console.warn('[NightRealism Lite] water update error', err);
            }
          }
          return orig.apply(this, arguments);
        } finally {
          shared.nsOn.value = 0;
        }
      };
      console.log('%c[NightRealism Lite] %crenderer hooked (512px dynamic player/bow shadows, Alt+L toggle)', 'color:#7ec8ff;font-weight:bold', 'color:#aaa');
    }

    const O = T.Object3D.prototype;
    const origOBR = O.onBeforeRender;
    O.onBeforeRender = function (r) {
      if (r && r !== renderer && !r.__nsHooked && typeof r.render === 'function') {
        r.__nsHooked = true;
        attach(r);
      }
      return origOBR.apply(this, arguments);
    };

    // World Realms compatibility interface (world & sky realms only, no post FBO)
    const setV3 = (u, a) => { if (a && a.length >= 3) u.value.set(a[0], a[1], a[2]); };
    const emoteFX = {
      set(o) {
        if (!o) return;
        if (o.realm != null) shared.emRealm.value = o.realm;
        if (o.realmMix != null) shared.emRealmMix.value = o.realmMix;
        if (o.skyHigh) setV3(shared.emSkyHigh, o.skyHigh);
        if (o.skyMid) setV3(shared.emSkyMid, o.skyMid);
        if (o.skyLow) setV3(shared.emSkyLow, o.skyLow);
        if (o.worldTint) setV3(shared.emWorldTint, o.worldTint);
        if (o.worldMix != null) shared.emWorldMix.value = o.worldMix;
        if (o.worldRim) setV3(shared.emWorldRim, o.worldRim);
        if (o.worldRimAmt != null) shared.emWorldRimAmt.value = o.worldRimAmt;
        if (o.worldOrigin) setV3(shared.emWorldOrigin, o.worldOrigin);
        if (o.domainRad != null) shared.emDomainRad.value = o.domainRad;
      },
      reset() {
        shared.emRealm.value = 0; shared.emRealmMix.value = 0;
        shared.emWorldMix.value = 0; shared.emWorldRimAmt.value = 0; shared.emDomainRad.value = 0;
      },
    };

    window.__NIGHT_REALISM__ = {
      CFG, stats, shared, emoteFX,
      get waterList() { return waterList; },
      mapWatch, get mapInfo() { return curInfo; },
      async testMap(asset) { mapWatch.asset = asset; mapWatch.hash = null; mapWatch.epoch++; mapEpochSeen = mapWatch.epoch; await loadCurrentMapInfo(); return curInfo; },
      redraw() { const N = window.__NIGHT_REALISM__; if (N.r && N.scene && N.cam) N.r.render(N.scene, N.cam); },
      forceWater(list) { forcedWater = list ? list.map((w) => ({ h: w.h, box: w.box, area: (w.box[2] - w.box[0]) * (w.box[3] - w.box[1]) })) : null; },
      toggleShadows() {
        CFG.DYN_SHADOWS = !CFG.DYN_SHADOWS;
        if (!CFG.DYN_SHADOWS) shared.nsShadowOn.value = 0;
        try { localStorage.setItem('n1_night_lite_shadows', CFG.DYN_SHADOWS ? '1' : '0'); } catch (e) {}
        return CFG.DYN_SHADOWS;
      },
    };
  }

  // Alt+L: toggle dynamic player & bow shadows on/off (persisted)
  window.addEventListener('keydown', (ev) => {
    if (!ev.altKey || ev.ctrlKey || ev.metaKey || ev.code !== 'KeyL') return;
    const NR = window.__NIGHT_REALISM__;
    if (NR && typeof NR.toggleShadows === 'function') {
      console.log('[NightRealism Lite] player/bow shadows', NR.toggleShadows() ? 'on' : 'off');
    }
  });

  if (CFG.NIGHT_LIGHT && window.WebGL2RenderingContext) {
    (async () => {
      try { start(pickThree(await import(await findThreeChunkUrl()))); }
      catch (err) { console.warn('[NightRealism Lite] engine features unavailable:', err); }
    })();
  }

  setTimeout(() => {
    console.log(`%c[NightRealism Lite] %c${JSON.stringify(stats)}`, 'color:#000;background:#7ec8ff;font-weight:bold', 'color:#7ec8ff');
    if (!stats.sky) console.warn('[NightRealism Lite] no shader matched; the game may have been updated.');
  }, 8000);
})();
