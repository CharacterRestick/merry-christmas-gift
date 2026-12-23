/* ------------------------------------------------------------------
 *  3D Christmas Gift — scene, interaction, hand gesture, UI
 * ------------------------------------------------------------------ */
(function () {
  'use strict';

  var THREE = window.THREE;
  var TAU = Math.PI * 2;
  var Audio = window.XmasAudio;

  function $(sel) { return document.querySelector(sel); }
  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
  function lerp(a, b, t) { return a + (b - a) * t; }
  function smoothstep(x, a, b) {
    if (a === b) return x < a ? 0 : 1;
    var t = clamp((x - a) / (b - a), 0, 1);
    return t * t * (3 - 2 * t);
  }
  function randRange(a, b) { return a + Math.random() * (b - a); }
  function easeOutCubic(t) { t = clamp(t, 0, 1); return 1 - Math.pow(1 - t, 3); }
  function easeInOutCubic(t) { t = clamp(t, 0, 1); return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; }
  function easeOutQuint(t) { t = clamp(t, 0, 1); return 1 - Math.pow(1 - t, 5); }
  function easeOutBack(t) {
    t = clamp(t, 0, 1);
    var c1 = 1.70158, c3 = c1 + 1;
    return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
  }
  function mulberry32(seed) {
    var a = seed >>> 0;
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  var els = {
    canvas: $('#scene'),
    skyfx: $('#skyfx'),
    cover: $('#cover'),
    startBtn: $('#startBtn'),
    coverNote: $('#coverNote'),
    coverError: $('#coverError'),
    coverSnow: $('#coverSnow'),
    topbar: $('#topbar'),
    bottomUi: $('#bottomUi'),
    cameraBtn: $('#cameraBtn'),
    soundBtn: $('#soundBtn'),
    soundLabel: $('#soundLabel'),
    fullBtn: $('#fullBtn'),
    cameraPanel: $('#cameraPanel'),
    cameraClose: $('#cameraClose'),
    cameraVideo: $('#cameraVideo'),
    cameraWait: $('#cameraWait'),
    cameraBadge: $('#cameraBadge'),
    cameraMeterFill: $('#cameraMeterFill'),
    cameraStage: $('#cameraStage'),
    openBtn: $('#openBtn'),
    bottomTip: $('#bottomTip'),
    wishPanel: $('#wishPanel'),
    wishTitle: $('#wishTitle'),
    wishText: $('#wishText'),
    wishBar: $('#wishBar'),
    wishCats: $('#wishCats'),
    wishCaption: $('#wishCaption'),
    toast: $('#toast'),
    finaleTitle: $('#finaleTitle')
  };

  function fatal(message, err) {
    if (err && window.console) console.error('[ChristmasGift]', err);
    if (els.coverError) {
      els.coverError.hidden = false;
      els.coverError.textContent = message;
    }
    if (els.startBtn) els.startBtn.disabled = true;
  }

  if (!THREE) {
    fatal('3D 引擎没有加载成功，请重新打开这个文件。');
    return;
  }

  /* ================================================================== */
  /*  Device profile & constants                                         */
  /* ================================================================== */
  var COARSE = !!(window.matchMedia && window.matchMedia('(pointer: coarse)').matches);
  var MOBILE = COARSE || /Android|iPhone|iPad|iPod|Mobile|HarmonyOS/i.test(navigator.userAgent) || Math.min(window.innerWidth, window.innerHeight) < 620;
  var REDUCED_MOTION = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  var COUNTS = {
    needles: MOBILE ? 10500 : 19000,
    snow: MOBILE ? 720 : 1200,
    starfield: MOBILE ? 250 : 420,
    ornaments: MOBILE ? 24 : 28,
    flakes: 6,
    gifts: 4,
    motes: MOBILE ? 22 : 46,
    lanterns: 8,
    wishbaubles: 8
  };
  var WISH_TOTALS = { lantern: 8, gift: 4, flake: 6, bauble: 8, star: 1 };
  var WISH_LABELS = { lantern: '灯', gift: '礼', flake: '雪', bauble: '愿', star: '星' };
  var WISH_MILESTONE = {
    lantern: '星愿灯全部点亮，夜空为你下起了流星雨 ✨',
    gift: '四份礼物全部开启，惊喜都属于你 🎁',
    flake: '六片雪花都听见了你的心愿 ❄️',
    bauble: '八颗愿望球全部点亮，心愿正在靠近 🌟'
  };

  var TREE = { topY: 6.36, baseY: 0.36, height: 6.0, radius: 2.42, starY: 6.94 };
  function coneR(t) { return TREE.radius * Math.pow(clamp(t, 0, 1), 0.92) + 0.012; }

  var state = {
    started: false,
    phase: 'cover',           // cover | closed | opening | open
    openT: 0,
    gesturePull: 0,
    wishCount: 0,
    totalWishes: 0,
    complete: false,
    progress: {
      lantern: { done: 0, total: WISH_TOTALS.lantern },
      gift: { done: 0, total: WISH_TOTALS.gift },
      flake: { done: 0, total: WISH_TOTALS.flake },
      bauble: { done: 0, total: WISH_TOTALS.bauble },
      star: { done: 0, total: WISH_TOTALS.star }
    },
    finale: false,
    finaleScheduled: false,
    finaleT: 0,
    finaleTimer: 0,
    muted: false,
    elapsed: 0
  };

  var orbit = {
    theta: -0.34,
    targetTheta: 0.26,
    phi: 1.35,
    targetPhi: 1.35,
    zoom: 1.15,
    targetZoom: 1.0,
    radius: 16.3,
    fitR: 14.2,
    target: new THREE.Vector3(0, 3.55, 0),
    spin: 0,
    dragVel: 0,
    lastInput: -100
  };

  var shared = {
    uTime: { value: 0 },
    uOpen: { value: 0 },
    uPointScale: { value: 1 },
    uFinale: { value: 0 }
  };

  var renderer, scene, camera;
  var backgroundMesh, groundMesh, forestRoot;
  var treeRoot, foliage, trunk, needles, lightPoints, lightLines = [];
  var needleMat, lightMat, snowMat, starfieldMat, moteMat, bgMat, groundMat, burstMat;
  var snowPoints, starfieldPoints, motePoints, burstPoints;
  var starRoot, starGlow, starRays, starHalo, starLight, starMat, starItem;
  var glowTex, snowflakeTex, raysTex, paperTex, moonTex;
  var moonSprite, moonGroup;
  var skyFX = null;
  var items = [];
  var ornaments = [];
  var wishbaubles = [];
  var lanterns = [];
  var flakes = [];
  var gifts = [];
  var ripples = [];
  var reflectionRoot, needleReflection, lightReflection;
  var finalePoints, finaleMat;
  var glintPoints, glintGeo, glintMat, glintCapacity = 0;
  var goldMat, goldRibbonMat;
  var tempRainbow = new THREE.Color();
  var STAR_GLOW_BASE = new THREE.Color('#ffc466');
  var STAR_RAY_BASE = new THREE.Color('#ffd78c');
  var auroraRoot, auroraRibbons = [];
  var santaRoot, santaModel, santaLegs = [], santaNoseGlow = null;
  var SANTA_SCALE = 0.82;
  var SANTA_GIFT_MAX = 24;
  var santaGifts = [];
  var santaGiftMeshes = null;
  var santaFlight = {
    active: false, elapsed: 0, duration: 10, dir: 1, nextDir: 1, nextAt: 6.4,
    laughed: false, serial: 0, seed: 0, giftTimer: 0, dustTimer: 0, laughAt: 0.12,
    start: new THREE.Vector3(), end: new THREE.Vector3(), forward: new THREE.Vector3()
  };
  var santaGiftDummy = new THREE.Object3D();
  var santaGiftActive = 0;
  var santaDustPalette = [
    new THREE.Color('#ffe3b0'), new THREE.Color('#fff6e2'),
    new THREE.Color('#ffb3cf'), new THREE.Color('#ffe2a1')
  ];
  var hoverItem = null;
  var pointerClient = { x: 0, y: 0, inside: false };
  var pointers = new Map();
  var dragInfo = { active: false, startX: 0, startY: 0, moved: false, multi: false, startTime: 0 };
  var pinchInfo = { startDist: 0, startZoom: 1 };
  var currentDpr = 1;
  var lastHoverCheck = 0;
  var visualTime = 0;
  var perfState = { fps: 0, drops: 0 };
  var skyCssW = 0, skyCssH = 0;
  var tempV = new THREE.Vector3();
  var tempV2 = new THREE.Vector3();
  var tempColor = new THREE.Color();

  /* ================================================================== */
  /*  Small UI helpers                                                   */
  /* ================================================================== */
  var toastTimer = 0;
  function showToast(message, duration) {
    if (!els.toast) return;
    els.toast.textContent = message;
    els.toast.classList.add('is-show');
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = window.setTimeout(function () {
      els.toast.classList.remove('is-show');
      toastTimer = 0;
    }, duration || 2800);
  }

  function setTip(text) {
    if (els.bottomTip && els.bottomTip.textContent !== text) els.bottomTip.textContent = text;
  }

  function setTipVisible(visible) {
    if (els.bottomTip) els.bottomTip.classList.toggle('is-hidden', !visible);
  }

  function updateWishUI() {
    if (els.wishText) els.wishText.textContent = state.wishCount + ' / ' + state.totalWishes;
    if (els.wishBar) {
      var pct = state.totalWishes > 0 ? clamp(state.wishCount / state.totalWishes, 0, 1) * 100 : 0;
      els.wishBar.style.width = pct.toFixed(1) + '%';
    }
    if (els.wishCats) {
      var chips = els.wishCats.querySelectorAll('[data-cat]');
      for (var i = 0; i < chips.length; i++) {
        var cat = chips[i].getAttribute('data-cat');
        var p = state.progress[cat];
        if (!p) continue;
        var b = chips[i].querySelector('b');
        if (b) b.textContent = p.done + '/' + p.total;
        chips[i].classList.toggle('is-done', p.done >= p.total);
      }
    }
    if (els.wishPanel) {
      els.wishPanel.classList.toggle('is-finale', !!state.finale);
      els.wishPanel.classList.toggle('is-hint', !state.finale);
    }
    if (els.wishTitle) {
      els.wishTitle.textContent = state.finale ? '完全体已解锁' : (state.finaleScheduled ? '心愿已圆满' : '心愿收集');
    }
    if (els.wishCaption) {
      els.wishCaption.textContent = state.finale
        ? 'Merry Christmas · 愿所有心愿都在今夜发光'
        : (state.finaleScheduled ? '完全体正在醒来…' : '点击闪光的部分 · 点亮全部心愿');
    }
  }

  function updateSoundUI() {
    if (!els.soundBtn) return;
    els.soundBtn.classList.toggle('is-muted', state.muted);
    els.soundBtn.setAttribute('aria-pressed', state.muted ? 'false' : 'true');
    els.soundBtn.setAttribute('aria-label', state.muted ? '打开音乐' : '关闭音乐');
    els.soundBtn.setAttribute('title', state.muted ? '打开音乐' : '关闭音乐');
    if (els.soundLabel) els.soundLabel.textContent = state.muted ? '静音' : '音乐';
  }

  function resumeAudio() {
    if (Audio) Audio.resume();
  }

  function setCameraPulse(on) {
    if (!els.cameraBtn) return;
    els.cameraBtn.classList.toggle('is-pulsing', !!on);
  }

  /* ================================================================== */
  /*  Procedural textures                                                */
  /* ================================================================== */
  function createGlowTexture() {
    var size = 128;
    var c = document.createElement('canvas');
    c.width = c.height = size;
    var g = c.getContext('2d');
    var grad = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
    grad.addColorStop(0, 'rgba(255,255,255,1)');
    grad.addColorStop(0.13, 'rgba(255,255,255,0.96)');
    grad.addColorStop(0.32, 'rgba(255,255,255,0.44)');
    grad.addColorStop(0.62, 'rgba(255,255,255,0.11)');
    grad.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = grad;
    g.fillRect(0, 0, size, size);
    var t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  }

  function createSnowflakeTexture() {
    var s = 256;
    var c = document.createElement('canvas');
    c.width = c.height = s;
    var g = c.getContext('2d');
    g.translate(s / 2, s / 2);
    g.lineCap = 'round';
    g.lineJoin = 'round';
    g.shadowColor = 'rgba(175,232,255,0.95)';
    g.shadowBlur = 12;

    function arm() {
      g.strokeStyle = 'rgba(255,255,255,0.98)';
      g.lineWidth = 7.5;
      g.beginPath();
      g.moveTo(0, -13);
      g.lineTo(0, -108);
      g.stroke();
      var branches = [[-40, 29, 0.72], [-68, 33, 0.68], [-91, 18, 0.6]];
      for (var i = 0; i < branches.length; i++) {
        var br = branches[i];
        g.lineWidth = i === 0 ? 5.4 : 4.2;
        for (var sgn = -1; sgn <= 1; sgn += 2) {
          g.beginPath();
          g.moveTo(0, br[0]);
          g.lineTo(sgn * Math.sin(br[2]) * br[1], br[0] - Math.cos(br[2]) * br[1]);
          g.stroke();
        }
      }
      // Hexagonal tip
      g.lineWidth = 3.6;
      g.beginPath();
      g.moveTo(-7, -99);
      g.lineTo(0, -109);
      g.lineTo(7, -99);
      g.stroke();
    }

    for (var k = 0; k < 6; k++) {
      g.save();
      g.rotate(k * Math.PI / 3);
      arm();
      g.restore();
    }
    g.shadowBlur = 14;
    g.beginPath();
    g.arc(0, 0, 16, 0, TAU);
    g.fillStyle = 'rgba(255,255,255,1)';
    g.fill();
    g.beginPath();
    g.arc(0, 0, 28, 0, TAU);
    g.strokeStyle = 'rgba(255,255,255,0.35)';
    g.lineWidth = 3;
    g.stroke();

    var t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  }

  function createRaysTexture() {
    var s = 512;
    var c = document.createElement('canvas');
    c.width = c.height = s;
    var g = c.getContext('2d');
    g.translate(s / 2, s / 2);
    g.globalCompositeOperation = 'lighter';
    for (var i = 0; i < 24; i++) {
      var longRay = i % 3 === 0;
      var len = longRay ? 244 : 108 + (i % 2) * 54;
      var half = longRay ? 13 : 6;
      g.save();
      g.rotate((i / 24) * TAU + (longRay ? 0 : 0.07));
      var grad = g.createLinearGradient(0, 0, 0, -len);
      grad.addColorStop(0, 'rgba(255,255,255,0.95)');
      grad.addColorStop(0.1, 'rgba(255,255,255,0.55)');
      grad.addColorStop(0.38, 'rgba(255,255,255,0.14)');
      grad.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = grad;
      g.beginPath();
      g.moveTo(-half, 0);
      g.lineTo(0, -len);
      g.lineTo(half, 0);
      g.closePath();
      g.fill();
      g.restore();
    }
    var center = g.createRadialGradient(0, 0, 0, 0, 0, 105);
    center.addColorStop(0, 'rgba(255,255,255,0.95)');
    center.addColorStop(0.3, 'rgba(255,255,255,0.32)');
    center.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = center;
    g.fillRect(-160, -160, 320, 320);
    var t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  }

  function createMoonTexture() {
    var s = 512;
    var c = document.createElement('canvas');
    c.width = c.height = s;
    var g = c.getContext('2d');

    // soft golden halo
    var halo = g.createRadialGradient(256, 256, 30, 256, 256, 256);
    halo.addColorStop(0, 'rgba(255,234,196,0.30)');
    halo.addColorStop(0.34, 'rgba(255,220,172,0.12)');
    halo.addColorStop(0.68, 'rgba(255,208,160,0.035)');
    halo.addColorStop(1, 'rgba(255,208,160,0)');
    g.fillStyle = halo;
    g.fillRect(0, 0, s, s);

    // crescent moon made by cutting an offset disc
    var moon = document.createElement('canvas');
    moon.width = moon.height = s;
    var mg = moon.getContext('2d');
    var fill = mg.createRadialGradient(205, 200, 10, 256, 260, 220);
    fill.addColorStop(0, '#fffdf0');
    fill.addColorStop(0.45, '#ffe9b4');
    fill.addColorStop(0.8, '#ffd08b');
    fill.addColorStop(1, '#f1b56f');
    mg.fillStyle = fill;
    mg.beginPath();
    mg.arc(256, 256, 150, 0, TAU);
    mg.fill();
    mg.globalCompositeOperation = 'destination-out';
    mg.beginPath();
    mg.arc(256 + 88, 256 - 50, 137, 0, TAU);
    mg.fill();
    mg.globalCompositeOperation = 'source-over';

    g.save();
    g.shadowColor = 'rgba(255,214,152,0.9)';
    g.shadowBlur = 28;
    g.drawImage(moon, 0, 0);
    g.restore();

    // tiny distant sparks orbiting the crescent
    var stars = [
      [92, 170, 2.2], [130, 104, 1.4], [406, 138, 1.6], [428, 320, 2.0],
      [358, 424, 1.3], [120, 380, 1.5], [330, 86, 1.1], [80, 290, 1.0]
    ];
    for (var i = 0; i < stars.length; i++) {
      var st = stars[i];
      var sg = g.createRadialGradient(st[0], st[1], 0, st[0], st[1], st[2] * 5);
      sg.addColorStop(0, 'rgba(255,250,235,0.9)');
      sg.addColorStop(0.35, 'rgba(255,226,180,0.35)');
      sg.addColorStop(1, 'rgba(255,226,180,0)');
      g.fillStyle = sg;
      g.beginPath();
      g.arc(st[0], st[1], st[2] * 5, 0, TAU);
      g.fill();
    }

    var t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  }

  function createEnvTexture() {
    var w = 1024, h = 512;
    var c = document.createElement('canvas');
    c.width = w; c.height = h;
    var g = c.getContext('2d');
    var base = g.createLinearGradient(0, 0, 0, h);
    base.addColorStop(0, '#01030a');
    base.addColorStop(0.34, '#061127');
    base.addColorStop(0.53, '#172a52');
    base.addColorStop(0.62, '#0a1430');
    base.addColorStop(1, '#02040b');
    g.fillStyle = base;
    g.fillRect(0, 0, w, h);

    function glow(x, y, r, rgb, alpha) {
      var grad = g.createRadialGradient(x, y, 0, x, y, r);
      grad.addColorStop(0, 'rgba(' + rgb + ',' + alpha + ')');
      grad.addColorStop(0.45, 'rgba(' + rgb + ',' + (alpha * 0.35) + ')');
      grad.addColorStop(1, 'rgba(' + rgb + ',0)');
      g.fillStyle = grad;
      g.fillRect(x - r, y - r, r * 2, r * 2);
    }
    glow(w * 0.72, h * 0.49, 280, '255,198,104', 0.9);
    glow(w * 0.24, h * 0.52, 300, '84,224,255', 0.52);
    glow(w * 0.50, h * 0.38, 230, '184,112,255', 0.38);
    glow(w * 0.92, h * 0.44, 210, '255,104,172', 0.42);
    glow(w * 0.10, h * 0.44, 180, '255,211,130', 0.38);

    var palette = ['255,214,132', '255,255,255', '126,232,255', '255,123,186'];
    for (var i = 0; i < 36; i++) {
      var x = Math.random() * w;
      var y = h * (0.47 + Math.random() * 0.14);
      var r = 5 + Math.random() * 12;
      glow(x, y, r, palette[i % palette.length], 0.35 + Math.random() * 0.35);
    }
    var t = new THREE.CanvasTexture(c);
    t.mapping = THREE.EquirectangularReflectionMapping;
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  }

  function createPaperTexture() {
    var s = 256;
    var c = document.createElement('canvas');
    c.width = c.height = s;
    var g = c.getContext('2d');
    g.fillStyle = '#f1eee7';
    g.fillRect(0, 0, s, s);
    // tiny embossed stars and diamonds
    for (var y = 0; y < s; y += 32) {
      for (var x = 0; x < s; x += 32) {
        var ox = ((y / 32) % 2) * 16;
        g.save();
        g.translate(x + ox + 8, y + 16);
        g.rotate(Math.PI / 4);
        g.fillStyle = 'rgba(255,255,255,0.42)';
        g.fillRect(-3, -3, 6, 6);
        g.fillStyle = 'rgba(73,55,32,0.10)';
        g.fillRect(3, 3, 3, 3);
        g.restore();
      }
    }
    g.strokeStyle = 'rgba(255,255,255,0.22)';
    g.lineWidth = 1;
    for (var d = -s; d < s * 2; d += 16) {
      g.beginPath();
      g.moveTo(d, 0);
      g.lineTo(d + s, s);
      g.stroke();
    }
    var t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(1.5, 1.5);
    t.anisotropy = 4;
    return t;
  }

  /* ================================================================== */
  /*  Shaders                                                            */
  /* ================================================================== */
  var BG_VERT = [
    'varying vec3 vDir;',
    'void main() {',
    '  vDir = normalize(position);',
    '  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);',
    '}'
  ].join('\n');

  var BG_FRAG = [
    'uniform float uTime;',
    'uniform float uOpen;',
    'uniform float uFinale;',
    'varying vec3 vDir;',
    'float hash21(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }',
    'float noise(vec2 p) {',
    '  vec2 i = floor(p); vec2 f = fract(p); f = f * f * (3.0 - 2.0 * f);',
    '  float a = hash21(i); float b = hash21(i + vec2(1.0, 0.0));',
    '  float c = hash21(i + vec2(0.0, 1.0)); float d = hash21(i + vec2(1.0, 1.0));',
    '  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);',
    '}',
    'float fbm(vec2 p) {',
    '  float v = 0.0; float a = 0.5;',
    '  for (int i = 0; i < 4; i++) { v += a * noise(p); p = p * 2.03 + vec2(17.1, 9.2); a *= 0.5; }',
    '  return v;',
    '}',
    'void main() {',
    '  vec3 d = normalize(vDir);',
    '  float h = d.y;',
    '  vec3 top = vec3(0.0012, 0.0022, 0.010);',
    '  vec3 mid = vec3(0.0045, 0.0075, 0.026);',
    '  vec3 low = vec3(0.0018, 0.0035, 0.012);',
    '  vec3 col = mix(low, mid, smoothstep(-0.25, 0.22, h));',
    '  col = mix(col, top, smoothstep(0.2, 0.92, h));',
    '  col += vec3(0.012, 0.035, 0.075) * exp(-abs(h + 0.01) * 9.0);',
    '  float u = atan(d.z, d.x) / 6.2831853 + 0.5;',
    '  float t = uTime * 0.011;',
    '  vec2 q = vec2(u * 4.0 + t * 1.8, h * 3.4 + 1.2);',
    '  float n1 = fbm(q);',
    '  float n2 = fbm(vec2(u * 8.0 - t * 2.6 + 3.0, h * 5.2));',
    '  float mask = smoothstep(-0.32, 0.16, h) * (1.0 - smoothstep(0.32, 0.82, h));',
    '  float ribbon = pow(0.5 + 0.5 * sin(u * 31.0 + n1 * 6.0 + t * 5.0), 3.0);',
    '  vec3 auroraCol = mix(vec3(0.02, 0.42, 0.33), vec3(0.32, 0.13, 0.55), smoothstep(0.28, 0.76, n2));',
    '  col += auroraCol * mask * (0.022 + 0.095 * n1 + 0.095 * ribbon) * (0.65 + 0.35 * uOpen);',
    '  // finale: rose-gold aurora curtains and a warm horizon breathe into the sky',
    '  float ribbon2 = pow(0.5 + 0.5 * sin(u * 19.0 - n2 * 6.0 + t * 9.0 + 1.7), 4.0);',
    '  vec3 finaleCol = mix(vec3(0.42, 0.09, 0.28), vec3(0.95, 0.55, 0.2), smoothstep(0.3, 0.82, n1));',
    '  col += finaleCol * mask * (0.035 * n1 + 0.16 * ribbon2) * uFinale;',
    '  col += vec3(0.10, 0.045, 0.085) * exp(-abs(h + 0.02) * 5.5) * uFinale;',
    '  // barely-there cloud texture',
    '  col += vec3(0.006, 0.010, 0.020) * (fbm(vec2(u * 5.0 + t, h * 2.2 + 4.0)) - 0.5) * 0.8;',
    '  gl_FragColor = vec4(col, 1.0);',
    '  #include <colorspace_fragment>',
    '}'
  ].join('\n');

  var GROUND_FRAG = [
    'uniform float uTime;',
    'uniform float uOpen;',
    'uniform float uFinale;',
    'varying vec2 vUv;',
    'float hash21(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }',
    'float noise(vec2 p) {',
    '  vec2 i = floor(p); vec2 f = fract(p); f = f * f * (3.0 - 2.0 * f);',
    '  float a = hash21(i); float b = hash21(i + vec2(1.0, 0.0));',
    '  float c = hash21(i + vec2(0.0, 1.0)); float d = hash21(i + vec2(1.0, 1.0));',
    '  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);',
    '}',
    'void main() {',
    '  vec2 p = (vUv - 0.5) * 2.0;',
    '  float r = length(p);',
    '  float edge = 1.0 - smoothstep(0.80, 1.0, r);',
    '  vec3 col = mix(vec3(0.0028, 0.0055, 0.018), vec3(0.010, 0.022, 0.055), smoothstep(0.05, 0.8, r));',
    '  float pool = exp(-dot(p * vec2(1.12, 1.2), p * vec2(1.12, 1.2)) * 2.6);',
    '  col += vec3(0.022, 0.052, 0.125) * pool * (0.45 + 0.55 * uOpen);',
    '  col += vec3(0.065, 0.028, 0.065) * pool * uFinale;',
    '  col += vec3(0.34, 0.18, 0.045) * exp(-dot(p, p) * 28.0) * (0.08 + 0.32 * uOpen + 0.3 * uFinale);',
    '  float ang = atan(p.y, p.x);',
    '  float ring = exp(-pow((r - 0.52) * 10.0, 2.0));',
    '  vec3 ringCol = mix(vec3(0.035, 0.34, 0.30), vec3(0.30, 0.18, 0.55), 0.5 + 0.5 * sin(ang * 3.0 + uTime * 0.14));',
    '  col += ringCol * ring * (0.018 + 0.06 * uOpen + 0.04 * uFinale);',
    '  // snow sparkle grain',
    '  vec2 g = p * 72.0;',
    '  vec2 id = floor(g); vec2 f = fract(g) - 0.5;',
    '  float hh = hash21(id); float hh2 = hash21(id + 7.3);',
    '  float snow = 1.0 - smoothstep(0.0, 0.075, length(f - (vec2(hh, hh2) - 0.5) * 0.72));',
    '  float tw = 0.55 + 0.45 * sin(uTime * (1.3 + hh * 2.8) + hh * 40.0);',
    '  col += vec3(0.52, 0.68, 1.0) * snow * tw * step(0.80, hh2) * (1.0 - smoothstep(0.18, 0.82, r)) * (0.10 + 0.48 * uOpen + 0.25 * uFinale);',
    '  // soft mottled snow surface',
    '  float mott = noise(p * 7.0 + vec2(uTime * 0.018, 0.0)) - 0.5;',
    '  col += vec3(0.006, 0.009, 0.018) * mott;',
    '  gl_FragColor = vec4(col, edge * 0.985);',
    '  #include <colorspace_fragment>',
    '}'
  ].join('\n');

  var NEEDLE_VERT = [
    'uniform float uTime;',
    'uniform float uOpen;',
    'uniform float uPointScale;',
    'uniform float uOpacity;',
    'attribute vec3 aColor;',
    'attribute float aSize;',
    'attribute float aPhase;',
    'attribute float aSpeed;',
    'attribute float aPower;',
    'varying vec3 vColor;',
    'varying float vAlpha;',
    'void main() {',
    '  vec3 p = position;',
    '  float open = clamp(uOpen, 0.0, 1.0);',
    '  float hn = clamp(p.y / 7.0, 0.0, 1.0);',
    '  p.xz *= 1.0 + open * 0.028 * hn;',
    '  p.x += sin(uTime * 0.85 + aPhase * 6.2831 + p.y * 0.9) * 0.020 * hn;',
    '  p.z += cos(uTime * 0.70 + aPhase * 5.1 + p.y * 0.8) * 0.016 * hn;',
    '  vec4 mv = modelViewMatrix * vec4(p, 1.0);',
    '  gl_Position = projectionMatrix * mv;',
    '  float tw = 0.62 + 0.38 * sin(uTime * aSpeed + aPhase * 6.2831);',
    '  gl_PointSize = clamp(aSize * mix(0.78, 0.96, open) * uPointScale / max(1.0, -mv.z), 1.0, 28.0);',
    '  vColor = aColor;',
    '  vAlpha = aPower * mix(0.34, 0.68, open) * (0.42 + 0.32 * tw) * uOpacity;',
    '}'
  ].join('\n');

  var NEEDLE_FRAG = [
    'varying vec3 vColor;',
    'varying float vAlpha;',
    'void main() {',
    '  vec2 c = gl_PointCoord - 0.5;',
    '  float d = length(c) * 2.0;',
    '  if (d > 1.0) discard;',
    '  float halo = pow(max(0.0, 1.0 - d), 2.3);',
    '  float core = 1.0 - smoothstep(0.0, 0.32, d);',
    '  vec3 col = vColor * halo * 1.08 + vec3(1.0, 0.94, 0.82) * core * 0.08;',
    '  gl_FragColor = vec4(col * vAlpha, 1.0);',
    '  #include <colorspace_fragment>',
    '}'
  ].join('\n');

  var LIGHT_VERT = [
    'uniform float uTime;',
    'uniform float uOpen;',
    'uniform float uPointScale;',
    'uniform float uOpacity;',
    'uniform float uFinale;',
    'attribute vec3 aColor;',
    'attribute float aSize;',
    'attribute float aPhase;',
    'attribute float aOrder;',
    'attribute float aSpeed;',
    'attribute float aDormant;',
    'varying vec3 vColor;',
    'varying float vAlpha;',
    'void main() {',
    '  float reveal = max(smoothstep(aOrder, aOrder + 0.20, uOpen * 1.25), aDormant * 0.42);',
    '  vColor = aColor;',
    '  vAlpha = 0.0;',
    '  if (reveal < 0.003) {',
    '    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);',
    '    gl_PointSize = 0.0;',
    '    return;',
    '  }',
    '  vec4 mv = modelViewMatrix * vec4(position, 1.0);',
    '  gl_Position = projectionMatrix * mv;',
    '  float tw = 0.78 + 0.22 * sin(uTime * aSpeed + aPhase * 6.2831 - aOrder * 10.0);',
    '  gl_PointSize = clamp(aSize * uPointScale / max(1.0, -mv.z) * mix(0.35, 1.0, reveal) * (0.9 + 0.1 * tw) * (1.0 + 0.22 * uFinale), 0.0, 60.0);',
    '  vAlpha = reveal * (0.78 + 0.22 * tw) * (1.0 + 0.25 * uFinale) * uOpacity;',
    '}'
  ].join('\n');

  var LIGHT_FRAG = [
    'varying vec3 vColor;',
    'varying float vAlpha;',
    'void main() {',
    '  vec2 c = gl_PointCoord - 0.5;',
    '  float d = length(c) * 2.0;',
    '  if (d > 1.0) discard;',
    '  float halo = pow(max(0.0, 1.0 - d), 2.0);',
    '  float core = 1.0 - smoothstep(0.0, 0.30, d);',
    '  vec3 col = vColor * halo * 1.24 + vec3(1.0, 0.95, 0.84) * core * 0.30;',
    '  gl_FragColor = vec4(col * vAlpha, 1.0);',
    '  #include <colorspace_fragment>',
    '}'
  ].join('\n');

  var SNOW_VERT = [
    'uniform float uTime;',
    'uniform float uOpen;',
    'uniform float uPointScale;',
    'uniform float uOpacity;',
    'attribute vec3 aColor;',
    'attribute float aSize;',
    'attribute float aSpeed;',
    'attribute float aPhase;',
    'varying vec3 vColor;',
    'varying float vAlpha;',
    'void main() {',
    '  float speed = mix(0.62, 1.36, clamp(uOpen, 0.0, 1.0));',
    '  float span = 15.0;',
    '  float y = mod(position.y - uTime * aSpeed * speed, span);',
    '  vec3 p = vec3(',
    '    position.x + sin(uTime * 0.5 * speed + aPhase * 6.2831) * 0.55,',
    '    y - 1.0,',
    '    position.z + cos(uTime * 0.42 * speed + aPhase * 4.0) * 0.36',
    '  );',
    '  vec4 mv = modelViewMatrix * vec4(p, 1.0);',
    '  gl_Position = projectionMatrix * mv;',
    '  gl_PointSize = clamp(aSize * uPointScale / max(1.0, -mv.z), 1.0, 40.0);',
    '  float fadeTop = 1.0 - smoothstep(span - 1.8, span, y);',
    '  float fadeBottom = smoothstep(0.0, 0.9, y);',
    '  vAlpha = uOpacity * mix(0.42, 0.95, clamp(uOpen, 0.0, 1.0)) * fadeTop * fadeBottom * (0.48 + 0.28 * sin(uTime * 1.25 + aPhase * 6.0));',
    '  vColor = aColor;',
    '}'
  ].join('\n');

  var SNOW_FRAG = [
    'varying vec3 vColor;',
    'varying float vAlpha;',
    'void main() {',
    '  vec2 c = gl_PointCoord - 0.5;',
    '  float d = length(c) * 2.0;',
    '  if (d > 1.0) discard;',
    '  float halo = pow(max(0.0, 1.0 - d), 2.0);',
    '  float core = 1.0 - smoothstep(0.0, 0.40, d);',
    '  vec3 col = vColor * halo * 0.95 + vec3(0.80, 0.90, 1.0) * core * 0.08;',
    '  gl_FragColor = vec4(col * vAlpha, 1.0);',
    '  #include <colorspace_fragment>',
    '}'
  ].join('\n');

  var STAR_VERT = [
    'uniform float uTime;',
    'uniform float uPointScale;',
    'attribute vec3 aColor;',
    'attribute float aSize;',
    'attribute float aPhase;',
    'attribute float aSpeed;',
    'varying vec3 vColor;',
    'varying float vAlpha;',
    'void main() {',
    '  vec4 mv = modelViewMatrix * vec4(position, 1.0);',
    '  gl_Position = projectionMatrix * mv;',
    '  float tw = 0.60 + 0.40 * sin(uTime * aSpeed + aPhase * 6.2831);',
    '  gl_PointSize = clamp(aSize * uPointScale / max(1.0, -mv.z), 1.0, 26.0);',
    '  vColor = aColor;',
    '  vAlpha = 0.32 + 0.58 * tw;',
    '}'
  ].join('\n');

  var MOTE_VERT = [
    'uniform float uTime;',
    'uniform float uOpen;',
    'uniform float uPointScale;',
    'uniform float uOpacity;',
    'uniform float uFinale;',
    'attribute vec3 aColor;',
    'attribute float aSize;',
    'attribute float aPhase;',
    'attribute float aThreshold;',
    'attribute float aSpeed;',
    'varying vec3 vColor;',
    'varying float vAlpha;',
    'void main() {',
    '  float level = smoothstep(aThreshold, aThreshold + 0.18, uOpen);',
    '  vColor = aColor;',
    '  vAlpha = 0.0;',
    '  if (level < 0.003) {',
    '    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);',
    '    gl_PointSize = 0.0;',
    '    return;',
    '  }',
    '  vec3 p = position;',
    '  p.x += sin(uTime * 0.30 * aSpeed + aPhase * 6.2831) * 0.42;',
    '  p.y += sin(uTime * 0.46 * aSpeed + aPhase * 4.0) * 0.28;',
    '  p.z += cos(uTime * 0.27 * aSpeed + aPhase * 5.0) * 0.36;',
    '  vec4 mv = modelViewMatrix * vec4(p, 1.0);',
    '  gl_Position = projectionMatrix * mv;',
    '  gl_PointSize = clamp(aSize * uPointScale / max(1.0, -mv.z) * mix(0.7, 1.0, level) * (1.0 + 0.25 * uFinale), 1.0, 78.0);',
    '  vAlpha = level * (0.36 + 0.22 * sin(uTime * 0.8 + aPhase * 6.0)) * uOpacity * (1.0 + 0.4 * uFinale);',
    '}'
  ].join('\n');

  var FINALE_VERT = [
    'uniform float uTime;',
    'uniform float uFinale;',
    'uniform float uPointScale;',
    'uniform float uOpacity;',
    'attribute vec3 aColor;',
    'attribute float aSize;',
    'attribute float aPhase;',
    'attribute float aSpeed;',
    'attribute float aRadius;',
    'varying vec3 vColor;',
    'varying float vAlpha;',
    'void main() {',
    '  float rev = clamp(uFinale, 0.0, 1.0);',
    '  vColor = aColor;',
    '  vAlpha = 0.0;',
    '  if (rev < 0.003) {',
    '    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);',
    '    gl_PointSize = 0.0;',
    '    return;',
    '  }',
    '  float t = fract(uTime * aSpeed * 0.055 + aPhase);',
    '  float y = mix(-0.5, 10.8, t);',
    '  float spin = uTime * 0.2 * aSpeed + aPhase * 6.2831 + t * 3.2;',
    '  float rr = aRadius * (0.86 + 0.14 * sin(t * 9.0 + aPhase * 6.0));',
    '  vec3 p = vec3(cos(spin) * rr, y, sin(spin) * rr);',
    '  vec4 mv = modelViewMatrix * vec4(p, 1.0);',
    '  gl_Position = projectionMatrix * mv;',
    '  float sizeFade = 0.65 + 0.55 * sqrt(max(0.0, sin(3.14159 * t)));',
    '  gl_PointSize = clamp(aSize * uPointScale / max(1.0, -mv.z) * (0.7 + 0.5 * rev) * sizeFade, 1.0, 68.0);',
    '  vAlpha = rev * smoothstep(0.0, 0.12, t) * (1.0 - smoothstep(0.7, 1.0, t)) * (0.50 + 0.35 * sin(uTime * 1.8 + aPhase * 9.0)) * uOpacity;',
    '}'
  ].join('\n');

  var MOTE_FRAG = [
    'varying vec3 vColor;',
    'varying float vAlpha;',
    'void main() {',
    '  vec2 c = gl_PointCoord - 0.5;',
    '  float d = length(c) * 2.0;',
    '  if (d > 1.0) discard;',
    '  float halo = pow(max(0.0, 1.0 - d), 2.6);',
    '  gl_FragColor = vec4(vColor * halo * vAlpha * 1.3, 1.0);',
    '  #include <colorspace_fragment>',
    '}'
  ].join('\n');

  var BURST_VERT = [
    'uniform float uPointScale;',
    'attribute vec3 aColor;',
    'attribute float aSize;',
    'attribute float aLife;',
    'varying vec3 vColor;',
    'varying float vAlpha;',
    'void main() {',
    '  vColor = aColor;',
    '  vAlpha = 0.0;',
    '  if (aLife <= 0.001) {',
    '    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);',
    '    gl_PointSize = 0.0;',
    '    return;',
    '  }',
    '  vec4 mv = modelViewMatrix * vec4(position, 1.0);',
    '  gl_Position = projectionMatrix * mv;',
    '  gl_PointSize = clamp(aSize * (0.4 + 0.6 * aLife) * uPointScale / max(1.0, -mv.z), 1.0, 44.0);',
    '  vAlpha = smoothstep(0.0, 0.12, aLife) * aLife;',
    '}'
  ].join('\n');

  var BURST_FRAG = [
    'varying vec3 vColor;',
    'varying float vAlpha;',
    'void main() {',
    '  vec2 c = gl_PointCoord - 0.5;',
    '  float d = length(c) * 2.0;',
    '  if (d > 1.0) discard;',
    '  float halo = pow(max(0.0, 1.0 - d), 2.1);',
    '  float core = 1.0 - smoothstep(0.0, 0.34, d);',
    '  vec3 col = vColor * halo * 1.55 + vec3(1.0, 0.95, 0.86) * core * 0.5;',
    '  gl_FragColor = vec4(col * vAlpha, 1.0);',
    '  #include <colorspace_fragment>',
    '}'
  ].join('\n');

  var GLINT_VERT = [
    'uniform float uPointScale;',
    'attribute vec3 aColor;',
    'attribute float aSize;',
    'attribute float aAlpha;',
    'varying vec3 vColor;',
    'varying float vAlpha;',
    'void main() {',
    '  vec4 mv = modelViewMatrix * vec4(position, 1.0);',
    '  gl_Position = projectionMatrix * mv;',
    '  gl_PointSize = clamp(aSize * uPointScale / max(1.0, -mv.z), 1.0, 86.0);',
    '  vColor = aColor;',
    '  vAlpha = aAlpha;',
    '}'
  ].join('\n');

  var GLINT_FRAG = [
    'varying vec3 vColor;',
    'varying float vAlpha;',
    'void main() {',
    '  vec2 c = gl_PointCoord - 0.5;',
    '  vec2 a = abs(c);',
    '  float d = length(c) * 2.0;',
    '  if (d > 1.0) discard;',
    '  float h = max(0.0, 1.0 - a.y * 24.0) * (1.0 - smoothstep(0.24, 0.5, a.x));',
    '  float v = max(0.0, 1.0 - a.x * 24.0) * (1.0 - smoothstep(0.24, 0.5, a.y));',
    '  float core = 1.0 - smoothstep(0.0, 0.16, d);',
    '  float glow = pow(max(0.0, 1.0 - d), 3.2);',
    '  float star = max(h, v) + glow * 0.75 + core * 0.65;',
    '  gl_FragColor = vec4(vColor * star * vAlpha, 1.0);',
    '  #include <colorspace_fragment>',
    '}'
  ].join('\n');

  var AURORA_VERT = [
    'uniform float uTime;',
    'uniform float uPhase;',
    'uniform float uAmp;',
    'uniform float uTwist;',
    'varying vec2 vUv;',
    'varying float vWave;',
    'void main() {',
    '  vUv = uv;',
    '  vec3 p = position;',
    '  float x = position.x;',
    '  float w1 = sin(x * 0.34 + uTime * 0.21 + uPhase);',
    '  float w2 = sin(x * 0.78 - uTime * 0.16 + uPhase * 1.9);',
    '  p.y += (w1 * 0.70 + w2 * 0.24) * uAmp;',
    '  p.z += sin(x * 0.26 + uTime * 0.13 + uPhase * 1.4) * 0.8;',
    '  p.z += (uv.y - 0.5) * sin(x * 0.50 + uTime * 0.26 + uPhase * 2.1) * uTwist;',
    '  vWave = w1;',
    '  gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);',
    '}'
  ].join('\n');

  var AURORA_FRAG = [
    'uniform float uTime;',
    'uniform float uFinale;',
    'uniform float uPhase;',
    'uniform float uOpacity;',
    'varying vec2 vUv;',
    'varying float vWave;',
    'void main() {',
    '  float edge = smoothstep(0.0, 0.22, vUv.y) * smoothstep(1.0, 0.78, vUv.y);',
    '  float t = vUv.x;',
    '  float n1 = 0.5 + 0.5 * sin(t * 31.0 - uTime * 0.27 + uPhase);',
    '  float n2 = 0.5 + 0.5 * sin(t * 53.0 + uTime * 0.19 + uPhase * 2.3);',
    '  vec3 col = mix(vec3(0.95, 0.16, 0.38), vec3(1.0, 0.55, 0.16), smoothstep(0.18, 0.82, n1));',
    '  col = mix(col, vec3(0.16, 0.58, 1.0), smoothstep(0.45, 0.95, n2) * 0.65);',
    '  float core = pow(max(0.0, 1.0 - abs(vUv.y - 0.5) * 2.0), 1.8);',
    '  float streak = pow(0.5 + 0.5 * sin(t * 210.0 + vUv.y * 9.0 + uTime * 0.8 + uPhase * 3.0), 6.0);',
    '  float alpha = edge * (0.15 + core * 0.10 + streak * 0.12) * uOpacity * uFinale;',
    '  vec3 finalCol = col * (0.60 + core * 0.45 + streak * 0.50);',
    '  gl_FragColor = vec4(finalCol, alpha);',
    '  #include <colorspace_fragment>',
    '}'
  ].join('\n');

  function makePointsMaterial(vert, frag, extraUniforms) {
    var uniforms = {
      uTime: shared.uTime,
      uOpen: shared.uOpen,
      uPointScale: shared.uPointScale,
      uFinale: shared.uFinale,
      uOpacity: { value: 1 }
    };
    if (extraUniforms) {
      for (var k in extraUniforms) if (Object.prototype.hasOwnProperty.call(extraUniforms, k)) uniforms[k] = extraUniforms[k];
    }
    return new THREE.ShaderMaterial({
      uniforms: uniforms,
      vertexShader: vert,
      fragmentShader: frag,
      transparent: true,
      depthWrite: false,
      depthTest: true,
      blending: THREE.AdditiveBlending,
      toneMapped: false
    });
  }

  /* ================================================================== */
  /*  Scene                                                              */
  /* ================================================================== */
  function setupRenderer() {
    renderer = new THREE.WebGLRenderer({
      canvas: els.canvas,
      antialias: true,
      alpha: false,
      powerPreference: 'high-performance',
      stencil: false
    });
    renderer.setClearColor(0x040612, 1);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.0;
    currentDpr = Math.min(window.devicePixelRatio || 1, MOBILE ? 1.75 : 2);
    renderer.setPixelRatio(currentDpr);
    renderer.autoClear = true;

    scene = new THREE.Scene();
    scene.fog = new THREE.FogExp2(0x030612, 0.014);

    camera = new THREE.PerspectiveCamera(42, 1, 0.1, 130);
    camera.position.set(0, 6.0, 16);
    camera.lookAt(orbit.target);

    // Environment reflections for baubles & ribbons.
    var envTex = createEnvTexture();
    var pmrem = new THREE.PMREMGenerator(renderer);
    pmrem.compileEquirectangularShader();
    var envRT = pmrem.fromEquirectangular(envTex);
    scene.environment = envRT.texture;
    envTex.dispose();
    pmrem.dispose();

    // Lights
    var hemi = new THREE.HemisphereLight(0x9fc6ff, 0x1a1338, 0.95);
    scene.add(hemi);
    var key = new THREE.DirectionalLight(0xc9dbff, 1.55);
    key.position.set(-6, 10, 8);
    scene.add(key);
    var rim = new THREE.DirectionalLight(0xffb066, 0.65);
    rim.position.set(6, 3, 4);
    scene.add(rim);
    var cool = new THREE.DirectionalLight(0x4bd8c0, 0.38);
    cool.position.set(2, 4, -8);
    scene.add(cool);

    glowTex = createGlowTexture();
    snowflakeTex = createSnowflakeTexture();
    raysTex = createRaysTexture();
    paperTex = createPaperTexture();
    moonTex = createMoonTexture();
    goldMat = new THREE.MeshStandardMaterial({
      color: 0xffd17a, metalness: 0.82, roughness: 0.26,
      emissive: 0x5e3700, emissiveIntensity: 0.42, envMapIntensity: 1.25
    });
    goldRibbonMat = new THREE.MeshStandardMaterial({
      color: 0xffd88f, metalness: 0.55, roughness: 0.28,
      emissive: 0x5a3908, emissiveIntensity: 0.38, envMapIntensity: 1.2
    });

    if (window.XmasSkyFX) skyFX = window.XmasSkyFX.create(els.skyfx);

    buildSky();
    buildMoon();
    buildGround();
    buildSkyStars();
    buildForest();
    buildTree();
    buildSnow();
    buildMotes();
    buildFinalePoints();
    buildFlakes();
    buildGifts();
    buildBursts();
    buildGlints();
    buildAurora();
    buildSanta();

    els.canvas.addEventListener('webglcontextlost', function (e) {
      e.preventDefault();
      showToast('3D 画面暂时中断，请刷新页面恢复', 4200);
    }, false);
  }

  function buildSky() {
    bgMat = new THREE.ShaderMaterial({
      uniforms: { uTime: shared.uTime, uOpen: shared.uOpen, uFinale: shared.uFinale },
      vertexShader: BG_VERT,
      fragmentShader: BG_FRAG,
      side: THREE.BackSide,
      depthWrite: false,
      depthTest: false,
      fog: false,
      toneMapped: false
    });
    backgroundMesh = new THREE.Mesh(new THREE.SphereGeometry(50, 48, 24), bgMat);
    backgroundMesh.renderOrder = -10;
    backgroundMesh.frustumCulled = false;
    scene.add(backgroundMesh);
  }

  function buildMoon() {
    var mat = new THREE.SpriteMaterial({
      map: moonTex, color: 0xffffff, transparent: true, opacity: 0.96,
      depthWrite: false, depthTest: false, toneMapped: false,
      blending: THREE.NormalBlending, fog: false
    });
    moonSprite = new THREE.Sprite(mat);
    moonSprite.scale.set(4.35, 4.35, 1);
    moonSprite.renderOrder = -9;
    moonSprite.frustumCulled = false;
    scene.add(moonSprite);
  }

  function buildGround() {
    groundMat = new THREE.ShaderMaterial({
      uniforms: { uTime: shared.uTime, uOpen: shared.uOpen, uFinale: shared.uFinale },
      vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: GROUND_FRAG,
      transparent: true,
      depthWrite: false,
      depthTest: true,
      side: THREE.DoubleSide,
      fog: false,
      toneMapped: false
    });
    groundMesh = new THREE.Mesh(new THREE.CircleGeometry(10, 128), groundMat);
    groundMesh.rotation.x = -Math.PI / 2;
    groundMesh.position.y = -0.025;
    groundMesh.renderOrder = -5;
    scene.add(groundMesh);
  }

  function buildSkyStars() {
    var rng = mulberry32(7301);
    var n = COUNTS.starfield;
    var pos = new Float32Array(n * 3);
    var colors = new Float32Array(n * 3);
    var sizes = new Float32Array(n);
    var phases = new Float32Array(n);
    var speeds = new Float32Array(n);
    var palette = [new THREE.Color('#ffffff'), new THREE.Color('#c5dcff'), new THREE.Color('#ffe1aa'), new THREE.Color('#a8c4ff')];
    for (var i = 0; i < n; i++) {
      var theta = rng() * TAU;
      var y = Math.pow(rng(), 0.75) * 1.15 - 0.12;
      var r = Math.sqrt(Math.max(0, 1 - y * y));
      var rad = 26 + rng() * 15;
      pos[i * 3] = Math.cos(theta) * r * rad;
      pos[i * 3 + 1] = y * rad;
      pos[i * 3 + 2] = Math.sin(theta) * r * rad;
      var c = palette[Math.floor(rng() * palette.length)];
      colors[i * 3] = c.r; colors[i * 3 + 1] = c.g; colors[i * 3 + 2] = c.b;
      sizes[i] = 0.06 + Math.pow(rng(), 2.5) * 0.22;
      phases[i] = rng();
      speeds[i] = 0.5 + rng() * 1.8;
    }
    var geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('aColor', new THREE.BufferAttribute(colors, 3));
    geo.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
    geo.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));
    geo.setAttribute('aSpeed', new THREE.BufferAttribute(speeds, 1));
    starfieldMat = makePointsMaterial(STAR_VERT, NEEDLE_FRAG);
    starfieldPoints = new THREE.Points(geo, starfieldMat);
    starfieldPoints.frustumCulled = false;
    starfieldPoints.renderOrder = -8;
    scene.add(starfieldPoints);
  }

  function buildForest() {
    forestRoot = new THREE.Group();
    var rng = mulberry32(9917);
    var coneGeo = new THREE.ConeGeometry(1, 1, 7, 1, false);
    coneGeo.translate(0, 0.5, 0);
    var trunkGeo = new THREE.CylinderGeometry(0.55, 0.75, 1, 6);
    trunkGeo.translate(0, 0.5, 0);
    var pineMat = new THREE.MeshStandardMaterial({
      color: 0x0b2d3b, roughness: 0.95, metalness: 0.0,
      emissive: 0x051a25, emissiveIntensity: 0.55, envMapIntensity: 0.22
    });
    var snowMatPine = new THREE.MeshStandardMaterial({
      color: 0x6f89b4, roughness: 0.95, metalness: 0.0,
      emissive: 0x152643, emissiveIntensity: 0.38, envMapIntensity: 0.28
    });
    var trunkMat = new THREE.MeshStandardMaterial({ color: 0x1a1420, roughness: 1, metalness: 0 });
    var count = 20;
    var darkLayers = [];
    var snowLayers = [];
    var trunkLayers = [];
    var lightPos = [];
    var lightCol = [];
    var lightSize = [];
    var lightPhase = [];
    var lightSpeed = [];
    var dummy = new THREE.Object3D();
    var lightPalette = [new THREE.Color('#ffd27a'), new THREE.Color('#ff9ac0'), new THREE.Color('#a8e9ff')];
    var layers = [
      { r: 0.36, hh: 0.44, y: 0.05, mat: 0 },
      { r: 0.29, hh: 0.40, y: 0.24, mat: 0 },
      { r: 0.225, hh: 0.38, y: 0.42, mat: 1 },
      { r: 0.155, hh: 0.34, y: 0.62, mat: 1 }
    ];

    for (var i = 0; i < count; i++) {
      var angle = (i / count) * TAU + rng() * 0.24;
      var radius = 6.15 + rng() * 2.0;
      var h = 1.35 + rng() * 1.15;
      var baseX = Math.cos(angle) * radius;
      var baseZ = Math.sin(angle) * radius;
      var baseY = -0.04;
      var rotY = rng() * TAU;

      dummy.position.set(baseX, baseY, baseZ);
      dummy.rotation.set(0, rotY, 0);
      dummy.scale.set(h * 0.09, h * 0.23, h * 0.09);
      dummy.updateMatrix();
      trunkLayers.push(dummy.matrix.clone());

      for (var l = 0; l < layers.length; l++) {
        dummy.position.set(baseX, baseY + h * layers[l].y, baseZ);
        dummy.rotation.set(0, rotY + l * 0.47, 0);
        dummy.scale.set(h * layers[l].r, h * layers[l].hh, h * layers[l].r);
        dummy.updateMatrix();
        if (layers[l].mat === 0) darkLayers.push(dummy.matrix.clone());
        else snowLayers.push(dummy.matrix.clone());
      }

      // tiny warm fairy lights tucked into the distant branches
      if (rng() < 0.8) {
        var dots = 2 + ((rng() * 3) | 0);
        for (var d = 0; d < dots; d++) {
          var da = rng() * TAU;
          var dh = baseY + h * (0.28 + rng() * 0.48);
          var dr = h * (0.16 + rng() * 0.19);
          lightPos.push(baseX + Math.cos(da) * dr, dh, baseZ + Math.sin(da) * dr);
          var c = lightPalette[(rng() * lightPalette.length) | 0];
          lightCol.push(c.r, c.g, c.b);
          lightSize.push(0.055 + rng() * 0.07);
          lightPhase.push(rng());
          lightSpeed.push(0.7 + rng() * 1.7);
        }
      }
    }

    function buildInstances(geo, material, matrices, renderOrder) {
      var mesh = new THREE.InstancedMesh(geo, material, matrices.length);
      for (var n = 0; n < matrices.length; n++) mesh.setMatrixAt(n, matrices[n]);
      mesh.instanceMatrix.needsUpdate = true;
      mesh.frustumCulled = false;
      forestRoot.add(mesh);
      return mesh;
    }
    buildInstances(trunkGeo, trunkMat, trunkLayers);
    buildInstances(coneGeo, pineMat, darkLayers);
    buildInstances(coneGeo, snowMatPine, snowLayers);

    if (lightPos.length) {
      var geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(lightPos), 3));
      geo.setAttribute('aColor', new THREE.BufferAttribute(new Float32Array(lightCol), 3));
      geo.setAttribute('aSize', new THREE.BufferAttribute(new Float32Array(lightSize), 1));
      geo.setAttribute('aPhase', new THREE.BufferAttribute(new Float32Array(lightPhase), 1));
      geo.setAttribute('aSpeed', new THREE.BufferAttribute(new Float32Array(lightSpeed), 1));
      var mat = makePointsMaterial(STAR_VERT, NEEDLE_FRAG);
      var pts = new THREE.Points(geo, mat);
      pts.frustumCulled = false;
      pts.renderOrder = 2;
      forestRoot.add(pts);
    }
    scene.add(forestRoot);
  }

  /* ---------------------------- foliage ---------------------------- */
  function buildTree() {
    treeRoot = new THREE.Group();
    scene.add(treeRoot);

    buildFoliage();
    buildNeedles();
    buildLightStrings();
    buildStar();
    buildOrnaments();
    buildWishBaubles();
    buildLanterns();
    buildTrunk();
    buildReflection();

    treeRoot.scale.set(0.92, 0.986, 0.92);
  }

  function buildFoliage() {
    var rng = mulberry32(251225);
    var positions = [];
    var colors = [];
    var indices = [];

    var cDeep = new THREE.Color('#02150e');
    var cDark = new THREE.Color('#083723');
    var cMid = new THREE.Color('#147a54');
    var cLight = new THREE.Color('#42c789');
    var cTip = new THREE.Color('#9defbf');
    var cc = new THREE.Color();
    var ce = new THREE.Color();

    var TIERS = 31;
    var SEGS = 4;

    for (var tier = 0; tier < TIERS; tier++) {
      var t = 0.035 + 0.94 * (tier / (TIERS - 1));
      var yTier = TREE.topY - t * TREE.height;
      var baseR = coneR(t);
      var branches = Math.max(6, Math.round(8 + t * 13));
      var phase = tier * 1.73 + 0.31;

      for (var b = 0; b < branches; b++) {
        var ang = phase + (b / branches) * TAU + (rng() - 0.5) * 0.25;
        var len = baseR * (0.88 + rng() * 0.18);
        var droop = 0.10 + t * 0.25 + rng() * 0.11;
        var fronds = len > 0.34 ? 3 : 2;

        for (var f = 0; f < fronds; f++) {
          var fan = (f - (fronds - 1) / 2) * 0.34 + (rng() - 0.5) * 0.16;
          var fa = ang + fan;
          var fl = len * (f === Math.floor(fronds / 2) ? 1.0 : 0.84 + rng() * 0.12);
          var wMax = (0.085 + t * 0.145) * (0.82 + rng() * 0.36);
          var ca = Math.cos(fa), sa = Math.sin(fa);
          var baseIndex = positions.length / 3;
          var startR = 0.02 + rng() * 0.03;
          var toneShift = (rng() - 0.5) * 0.16;

          for (var s = 0; s <= SEGS; s++) {
            var u = s / SEGS;
            var rr = startR + fl * u;
            var x = ca * rr;
            var z = sa * rr;
            var y = yTier - droop * (u * u * 0.85 + u * 0.15);
            var w = wMax * Math.sin(Math.PI * Math.pow(u, 0.78)) + 0.006;
            var ridge = w * 0.16;

            // colour progression from deep core to luminous tips
            var tt = clamp(u * 1.05 + toneShift, 0, 1);
            cc.copy(cMid).lerp(cLight, smoothstep(tt, 0.35, 0.95) * 0.85);
            cc.lerp(cDark, (1 - tt) * 0.75);
            cc.lerp(cDeep, (1 - t) * 0.10);
            if (u > 0.82) cc.lerp(cTip, (u - 0.82) / 0.18 * 0.38);
            ce.copy(cc).multiplyScalar(0.66);

            // centre ridge
            positions.push(x, y + ridge, z);
            colors.push(cc.r, cc.g, cc.b);

            // left & right drooping edges
            positions.push(x - (-sa) * w, y - w * 0.47, z - ca * w);
            colors.push(ce.r, ce.g, ce.b);

            positions.push(x + (-sa) * w, y - w * 0.47, z + ca * w);
            colors.push(ce.r, ce.g, ce.b);
          }

          for (var s2 = 0; s2 < SEGS; s2++) {
            var i0 = baseIndex + s2 * 3;
            var i1 = i0 + 3;
            // left
            indices.push(i0 + 1, i0, i1, i0 + 1, i1, i1 + 1);
            // right
            indices.push(i0, i0 + 2, i1 + 2, i0, i1 + 2, i1);
          }
        }
      }
    }

    var geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    geo.setIndex(new THREE.BufferAttribute(new Uint32Array(indices), 1));
    geo.computeVertexNormals();

    var mat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.78,
      metalness: 0.0,
      side: THREE.DoubleSide,
      emissive: new THREE.Color('#0b4a31'),
      emissiveIntensity: 0.5,
      envMapIntensity: 0.35
    });
    foliage = new THREE.Mesh(geo, mat);
    foliage.frustumCulled = false;
    treeRoot.add(foliage);
  }

  function buildNeedles() {
    var rng = mulberry32(8844);
    var n = COUNTS.needles;
    var pos = new Float32Array(n * 3);
    var colors = new Float32Array(n * 3);
    var sizes = new Float32Array(n);
    var phases = new Float32Array(n);
    var speeds = new Float32Array(n);
    var powers = new Float32Array(n);

    var gold = new THREE.Color('#ffd27a');
    var frost = new THREE.Color('#c7ecff');
    var rose = new THREE.Color('#ff93bd');
    var white = new THREE.Color('#fff2d6');
    var specials = [gold, frost, white, rose];
    var tmp = new THREE.Color();

    for (var i = 0; i < n; i++) {
      var t = 0.028 + Math.sqrt(rng()) * 0.955;
      var y = TREE.topY - t * TREE.height + (rng() - 0.5) * 0.20;
      var R = coneR(t);
      // Most particles live towards the surface, some add inner volume.
      var r = R * (0.20 + Math.pow(rng(), 0.62) * 0.84);
      var a = rng() * TAU;
      pos[i * 3] = Math.cos(a) * r;
      pos[i * 3 + 1] = Math.max(0.05, y);
      pos[i * 3 + 2] = Math.sin(a) * r;

      var special = rng();
      if (special < 0.08) {
        tmp.copy(specials[0]);
      } else if (special < 0.15) {
        tmp.copy(specials[1]);
      } else if (special < 0.175) {
        tmp.copy(specials[2]);
      } else if (special < 0.195) {
        tmp.copy(specials[3]);
      } else {
        tmp.setHSL(0.36 + rng() * 0.075, 0.68 + rng() * 0.28, 0.34 + rng() * 0.24);
      }
      if (special >= 0.195) {
        // keep greens luminous but not flat
        colors[i * 3] = tmp.r;
        colors[i * 3 + 1] = tmp.g * 1.03;
        colors[i * 3 + 2] = tmp.b;
      } else {
        colors[i * 3] = tmp.r;
        colors[i * 3 + 1] = tmp.g;
        colors[i * 3 + 2] = tmp.b;
      }
      sizes[i] = special < 0.195 ? 0.044 + rng() * 0.062 : 0.025 + rng() * 0.036;
      phases[i] = rng();
      speeds[i] = 0.7 + rng() * 2.2;
      powers[i] = 0.55 + rng() * 0.45;
    }

    var geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('aColor', new THREE.BufferAttribute(colors, 3));
    geo.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
    geo.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));
    geo.setAttribute('aSpeed', new THREE.BufferAttribute(speeds, 1));
    geo.setAttribute('aPower', new THREE.BufferAttribute(powers, 1));
    needleMat = makePointsMaterial(NEEDLE_VERT, NEEDLE_FRAG);
    needles = new THREE.Points(geo, needleMat);
    needles.frustumCulled = false;
    needles.renderOrder = 1;
    treeRoot.add(needles);
  }

  function buildLightStrings() {
    var rng = mulberry32(31415);
    var specs = [
      { color: '#ffd171', turns: 3.0, phase: 0.2, count: 82 },
      { color: '#ff4058', turns: 2.8, phase: 1.35, count: 78 },
      { color: '#4bd8ff', turns: 2.9, phase: 2.6, count: 80 },
      { color: '#ff63ca', turns: 2.7, phase: 3.8, count: 78 },
      { color: '#7df5b7', turns: 2.85, phase: 5.0, count: 80 }
    ];

    var total = 0;
    for (var k = 0; k < specs.length; k++) total += specs[k].count;
    var pos = new Float32Array(total * 3);
    var colors = new Float32Array(total * 3);
    var sizes = new Float32Array(total);
    var phases = new Float32Array(total);
    var orders = new Float32Array(total);
    var speeds = new Float32Array(total);
    var dormant = new Float32Array(total);
    var ci = 0;

    for (var k2 = 0; k2 < specs.length; k2++) {
      var sp = specs[k2];
      var baseColor = new THREE.Color(sp.color);
      var linePts = [];
      for (var i = 0; i < sp.count; i++) {
        var f = i / (sp.count - 1);
        var t = 0.035 + f * 0.955;
        var a = sp.phase + t * sp.turns * TAU;
        var R = coneR(t) * 1.045 + 0.035;
        var y = TREE.topY - t * TREE.height - 0.02;
        var x = Math.cos(a) * R;
        var z = Math.sin(a) * R;
        pos[ci * 3] = x;
        pos[ci * 3 + 1] = y;
        pos[ci * 3 + 2] = z;
        colors[ci * 3] = baseColor.r;
        colors[ci * 3 + 1] = baseColor.g;
        colors[ci * 3 + 2] = baseColor.b;
        sizes[ci] = 0.22 + rng() * 0.10;
        phases[ci] = rng();
        orders[ci] = clamp(t * 0.94 + k2 * 0.012 + rng() * 0.015, 0, 1);
        speeds[ci] = 0.8 + rng() * 1.6;
        dormant[ci] = rng() < 0.12 ? 1 : 0;
        if (i % 3 === 0) linePts.push(new THREE.Vector3(x, y, z));
        ci++;
      }
      // fine coloured wire along the spiral
      var lineGeo = new THREE.BufferGeometry().setFromPoints(linePts);
      var lineMat = new THREE.LineBasicMaterial({
        color: baseColor, transparent: true, opacity: 0, blending: THREE.AdditiveBlending,
        depthWrite: false, toneMapped: false
      });
      var line = new THREE.Line(lineGeo, lineMat);
      line.frustumCulled = false;
      line.renderOrder = 0;
      treeRoot.add(line);
      lightLines.push(lineMat);
    }

    var geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('aColor', new THREE.BufferAttribute(colors, 3));
    geo.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
    geo.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));
    geo.setAttribute('aOrder', new THREE.BufferAttribute(orders, 1));
    geo.setAttribute('aSpeed', new THREE.BufferAttribute(speeds, 1));
    geo.setAttribute('aDormant', new THREE.BufferAttribute(dormant, 1));
    lightMat = makePointsMaterial(LIGHT_VERT, LIGHT_FRAG);
    lightPoints = new THREE.Points(geo, lightMat);
    lightPoints.frustumCulled = false;
    lightPoints.renderOrder = 2;
    treeRoot.add(lightPoints);
  }

  function buildTrunk() {
    var geo = new THREE.CylinderGeometry(0.18, 0.30, 1.2, 10, 1);
    var mat = new THREE.MeshStandardMaterial({ color: 0x2a1a12, roughness: 0.9, metalness: 0.05 });
    trunk = new THREE.Mesh(geo, mat);
    trunk.position.y = 0.5;
    treeRoot.add(trunk);
  }

  /* ------------------------------ star ------------------------------ */
  function makeStarGeometry() {
    var shape = new THREE.Shape();
    var spikes = 5, outer = 0.61, inner = 0.27;
    for (var i = 0; i < spikes * 2; i++) {
      var rad = i % 2 === 0 ? outer : inner;
      var a = Math.PI / 2 + i * Math.PI / spikes;
      var x = Math.cos(a) * rad, y = Math.sin(a) * rad;
      if (i === 0) shape.moveTo(x, y); else shape.lineTo(x, y);
    }
    shape.closePath();
    var geo = new THREE.ExtrudeGeometry(shape, {
      depth: 0.14, bevelEnabled: true, bevelThickness: 0.055, bevelSize: 0.045, bevelSegments: 2, curveSegments: 1
    });
    geo.center();
    return geo;
  }

  function makeHeartGeometry() {
    var s = new THREE.Shape();
    s.moveTo(0, 0.36);
    s.bezierCurveTo(0.14, 0.62, 0.85, 0.72, 0.85, 0.12);
    s.bezierCurveTo(0.85, -0.30, 0.35, -0.62, 0, -0.90);
    s.bezierCurveTo(-0.35, -0.62, -0.85, -0.30, -0.85, 0.12);
    s.bezierCurveTo(-0.85, 0.72, -0.14, 0.62, 0, 0.36);
    var geo = new THREE.ExtrudeGeometry(s, {
      depth: 0.22, bevelEnabled: true, bevelThickness: 0.055, bevelSize: 0.045, bevelSegments: 2, curveSegments: 8
    });
    geo.center();
    return geo;
  }

  function makeMoonGeometry() {
    var R = 0.75, r = 0.62, cx = 0.26;
    var xi = (R * R - r * r + cx * cx) / (2 * cx);
    var yi = Math.sqrt(Math.max(0, R * R - xi * xi));
    var aOut = Math.atan2(yi, xi);
    var aIn = Math.atan2(yi, xi - cx);
    var shape = new THREE.Shape();
    var i, a, x, y;
    for (i = 0; i <= 40; i++) {
      a = aOut + (TAU - 2 * aOut) * (i / 40);
      x = Math.cos(a) * R; y = Math.sin(a) * R;
      if (i === 0) shape.moveTo(x, y); else shape.lineTo(x, y);
    }
    for (i = 1; i <= 40; i++) {
      a = (TAU - aIn) + (2 * aIn - TAU) * (i / 40);
      x = cx + Math.cos(a) * r; y = Math.sin(a) * r;
      shape.lineTo(x, y);
    }
    shape.closePath();
    var geo = new THREE.ExtrudeGeometry(shape, {
      depth: 0.24, bevelEnabled: true, bevelThickness: 0.055, bevelSize: 0.045, bevelSegments: 2, curveSegments: 4
    });
    geo.center();
    return geo;
  }

  function makeBellGeometry() {
    var pts = [
      new THREE.Vector2(0.03, 0.70), new THREE.Vector2(0.15, 0.64), new THREE.Vector2(0.23, 0.48),
      new THREE.Vector2(0.29, 0.24), new THREE.Vector2(0.36, 0.02), new THREE.Vector2(0.48, -0.22),
      new THREE.Vector2(0.56, -0.32), new THREE.Vector2(0.45, -0.37)
    ];
    var geo = new THREE.LatheGeometry(pts, 20);
    geo.center();
    return geo;
  }

  function buildStar() {
    starRoot = new THREE.Group();
    starRoot.position.set(0, TREE.starY, 0);
    treeRoot.add(starRoot);

    starMat = new THREE.MeshPhysicalMaterial({
      color: new THREE.Color('#ffd36a'),
      emissive: new THREE.Color('#ff9f2e'),
      emissiveIntensity: 0.8,
      metalness: 0.45,
      roughness: 0.22,
      clearcoat: 1,
      clearcoatRoughness: 0.18,
      envMapIntensity: 1.25
    });
    var geo = makeStarGeometry();
    var a = new THREE.Mesh(geo, starMat);
    var b = new THREE.Mesh(geo, starMat);
    b.rotation.y = Math.PI / 2;
    starRoot.add(a, b);

    var glowMat = new THREE.SpriteMaterial({
      map: glowTex, color: new THREE.Color('#ffc466'), transparent: true, opacity: 0.18,
      blending: THREE.AdditiveBlending, depthWrite: false, depthTest: true, toneMapped: false
    });
    starGlow = new THREE.Sprite(glowMat);
    starGlow.scale.set(3.1, 3.1, 1);
    starRoot.add(starGlow);

    var rayMat = new THREE.SpriteMaterial({
      map: raysTex, color: new THREE.Color('#ffd78c'), transparent: true, opacity: 0.05,
      blending: THREE.AdditiveBlending, depthWrite: false, depthTest: true, toneMapped: false
    });
    starRays = new THREE.Sprite(rayMat);
    starRays.scale.set(5.1, 5.1, 1);
    starRoot.add(starRays);

    var haloMat = new THREE.SpriteMaterial({
      map: raysTex, color: new THREE.Color('#ffe2ac'), transparent: true, opacity: 0,
      blending: THREE.AdditiveBlending, depthWrite: false, depthTest: true, toneMapped: false
    });
    starHalo = new THREE.Sprite(haloMat);
    starHalo.scale.set(10.5, 10.5, 1);
    starRoot.add(starHalo);

    starLight = new THREE.PointLight(0xffc166, 6, 17, 2);
    starLight.position.set(0, TREE.starY + 0.12, 0);
    treeRoot.add(starLight);

    starItem = {
      type: 'star', id: items.length, root: starRoot, radius: 0.64, pop: 0, spinVel: 0,
      hover: 0, collected: false, category: 'star', sfxMidi: 96, label: '星星', hintColor: new THREE.Color('#ffe6ad')
    };
    items.push(starItem);
    starItem.id = items.length - 1;
  }

  /* --------------------------- ornaments --------------------------- */
  function xMatrix(tx, ty, tz, rx, ry, rz, sx, sy, sz) {
    var q = new THREE.Quaternion().setFromEuler(new THREE.Euler(rx || 0, ry || 0, rz || 0));
    return new THREE.Matrix4().compose(
      new THREE.Vector3(tx || 0, ty || 0, tz || 0),
      q,
      new THREE.Vector3(sx == null ? 1 : sx, sy == null ? 1 : sy, sz == null ? 1 : sz)
    );
  }

  function mergeGeometryParts(parts) {
    var pos = [], norm = [], uv = [];
    for (var i = 0; i < parts.length; i++) {
      var src = parts[i].geo.index ? parts[i].geo.toNonIndexed() : parts[i].geo.clone();
      if (parts[i].matrix) src.applyMatrix4(parts[i].matrix);
      var p = src.attributes.position, n = src.attributes.normal, u = src.attributes.uv;
      for (var j = 0; j < p.count; j++) {
        pos.push(p.getX(j), p.getY(j), p.getZ(j));
        if (n) norm.push(n.getX(j), n.getY(j), n.getZ(j)); else norm.push(0, 1, 0);
        if (u) uv.push(u.getX(j), u.getY(j)); else uv.push(0, 0);
      }
      src.dispose();
    }
    var out = new THREE.BufferGeometry();
    out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    out.setAttribute('normal', new THREE.Float32BufferAttribute(norm, 3));
    out.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    return out;
  }

  function buildOrnaments() {
    var rng = mulberry32(1225);
    var specs = [
      { color: '#ff3658', emissive: '#ff1f3e', glow: '#ff6a82', midi: 72 },
      { color: '#ffc13f', emissive: '#ff991c', glow: '#ffd887', midi: 74 },
      { color: '#28b8ff', emissive: '#167bff', glow: '#78d8ff', midi: 76 },
      { color: '#ff5ac9', emissive: '#dd30a9', glow: '#ff92dd', midi: 79 },
      { color: '#f3f0ff', emissive: '#b8c4ff', glow: '#f1f5ff', midi: 81 },
      { color: '#2ed38b', emissive: '#12a164', glow: '#84f4c3', midi: 84 }
    ];
    var palette = specs.map(function (s) {
      var mat = new THREE.MeshPhysicalMaterial({
        color: new THREE.Color(s.color),
        emissive: new THREE.Color(s.emissive),
        emissiveIntensity: 0.34,
        metalness: 0.62,
        roughness: 0.17,
        clearcoat: 1.0,
        clearcoatRoughness: 0.08,
        envMapIntensity: 1.35
      });
      return { spec: s, mat: mat, glowColor: new THREE.Color(s.glow), burstColor: new THREE.Color(s.glow) };
    });
    for (var sh = palette.length - 1; sh > 0; sh--) {
      var j = Math.floor(rng() * (sh + 1));
      var tmpP = palette[sh]; palette[sh] = palette[j]; palette[j] = tmpP;
    }

    var sphereGeo = new THREE.SphereGeometry(1, 18, 12);
    var count = COUNTS.ornaments;
    for (var i = 0; i < count; i++) {
      var order = (i + 0.5) / count;
      var t = 0.11 + order * 0.835 + (rng() - 0.5) * 0.035;
      t = clamp(t, 0.09, 0.965);
      var angle = i * 2.399963 + 0.75 + (rng() - 0.5) * 0.35;
      var R = coneR(t) * 1.02 + 0.09;
      var y = TREE.topY - t * TREE.height - 0.03;
      var radius = 0.135 + t * 0.075 + rng() * 0.02;

      var pal = palette[i % palette.length];
      var root = new THREE.Group();
      var inner = new THREE.Vector3(Math.cos(angle) * R * 0.45, y - 0.06, Math.sin(angle) * R * 0.45);
      var home = new THREE.Vector3(Math.cos(angle) * R, y, Math.sin(angle) * R);
      root.position.copy(inner);
      root.visible = false;
      root.scale.setScalar(0.001);
      treeRoot.add(root);

      var ball = new THREE.Mesh(sphereGeo, pal.mat);
      root.add(ball);

      var glowMat = new THREE.SpriteMaterial({
        map: glowTex, color: pal.glowColor.clone(), transparent: true, opacity: 0.20,
        blending: THREE.AdditiveBlending, depthWrite: false, depthTest: true, toneMapped: false
      });
      var glow = new THREE.Sprite(glowMat);
      glow.scale.set(4.7, 4.7, 1);
      root.add(glow);

      var item = {
        type: 'ornament', id: items.length, root: root, glow: glow, glowMat: glowMat,
        radius: radius, home: home, inner: inner,
        order: order, delay: 0.035 + order * 0.48,
        pop: 0, spin: rng() * TAU, spinVel: 0, hover: 0,
        collected: false, category: null, sfxMidi: pal.spec.midi + (i % 8 >= 4 ? 12 : 0),
        palette: pal, label: '挂饰', hintColor: pal.glowColor.clone(), baseGlowColor: pal.glowColor.clone()
      };
      items.push(item);
      ornaments.push(item);
    }
  }

  function buildWishBaubles() {
    var rng = mulberry32(8801);
    var count = COUNTS.wishbaubles;
    var mat = new THREE.MeshPhysicalMaterial({
      color: new THREE.Color('#fff1d6'),
      emissive: new THREE.Color('#ffbe63'),
      emissiveIntensity: 0.62,
      metalness: 0.64,
      roughness: 0.14,
      clearcoat: 1.0,
      clearcoatRoughness: 0.06,
      envMapIntensity: 1.55
    });
    var ringMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color('#ffe2a8'),
      emissive: new THREE.Color('#ffb44c'),
      emissiveIntensity: 0.85,
      metalness: 0.86,
      roughness: 0.2,
      envMapIntensity: 1.3
    });
    var sphereGeo = new THREE.SphereGeometry(1, 22, 16);
    var ringGeo = new THREE.TorusGeometry(1.36, 0.032, 6, 26);
    var capGeo = new THREE.CylinderGeometry(0.18, 0.25, 0.24, 10);
    var glowColor = new THREE.Color('#ffd68f');
    var burstColors = [new THREE.Color('#ffd68f'), new THREE.Color('#fff2d2'), new THREE.Color('#ff9bc5')];
    var midis = [84, 88, 91, 96, 86, 93, 98, 100];

    for (var i = 0; i < count; i++) {
      var order = (i + 0.5) / count;
      var t = clamp(0.18 + order * 0.69 + (rng() - 0.5) * 0.025, 0.16, 0.935);
      var angle = (i / count) * TAU + 0.82 + (rng() - 0.5) * 0.1;
      var R = coneR(t) * 1.048 + 0.16;
      var y = TREE.topY - t * TREE.height - 0.015;
      var radius = 0.20 + t * 0.058 + rng() * 0.012;

      var root = new THREE.Group();
      var inner = new THREE.Vector3(Math.cos(angle) * R * 0.45, y - 0.06, Math.sin(angle) * R * 0.45);
      var home = new THREE.Vector3(Math.cos(angle) * R, y, Math.sin(angle) * R);
      root.position.copy(inner);
      root.visible = false;
      root.scale.setScalar(0.001);
      treeRoot.add(root);

      var ball = new THREE.Mesh(sphereGeo, mat);
      root.add(ball);
      var cap = new THREE.Mesh(capGeo, goldMat);
      cap.position.y = 1.04;
      root.add(cap);
      var ring = new THREE.Mesh(ringGeo, ringMat);
      ring.rotation.x = 1.05 + (i % 3) * 0.22;
      ring.rotation.y = (i % 2) * 0.7;
      ring.rotation.z = 0.3 * i;
      root.add(ring);

      var glowMat = new THREE.SpriteMaterial({
        map: glowTex, color: glowColor.clone(), transparent: true, opacity: 0.3,
        blending: THREE.AdditiveBlending, depthWrite: false, depthTest: true, toneMapped: false
      });
      var glow = new THREE.Sprite(glowMat);
      glow.scale.set(5.6, 5.6, 1);
      root.add(glow);

      var item = {
        type: 'ornament', id: items.length, root: root, glow: glow, glowMat: glowMat,
        radius: radius, home: home, inner: inner, special: true, category: 'bauble',
        ring: ring, ringSpin: (i % 2 ? 1 : -1) * (0.25 + rng() * 0.2),
        order: order, delay: 0.05 + order * 0.46,
        pop: 0, spin: rng() * TAU, spinVel: 0, hover: 0,
        collected: false, sfxMidi: midis[i % midis.length],
        palette: { burstColor: burstColors[0], glowColor: glowColor, spec: { midi: midis[i % midis.length] } },
        burstColors: burstColors, label: '愿望球', hintColor: glowColor.clone(), baseGlowColor: glowColor.clone()
      };
      items.push(item);
      ornaments.push(item);
      wishbaubles.push(item);
    }
  }

  function makeLanternHardwareGeometry() {
    return mergeGeometryParts([
      { geo: new THREE.CylinderGeometry(0.18, 0.25, 0.25, 10), matrix: xMatrix(0, 1.17, 0) },
      { geo: new THREE.TorusGeometry(0.145, 0.034, 6, 14), matrix: xMatrix(0, 1.32, 0, Math.PI / 2, 0, 0) },
      { geo: new THREE.TorusGeometry(1.025, 0.03, 6, 30), matrix: xMatrix(0, 0, 0, Math.PI / 2, 0, 0) },
      { geo: new THREE.TorusGeometry(1.025, 0.026, 6, 30), matrix: xMatrix(0, 0, 0, 0, Math.PI / 2, 0, 1, 1.08, 1) },
      { geo: new THREE.CylinderGeometry(0.03, 0.055, 0.44, 6), matrix: xMatrix(0, -1.38, 0) },
      { geo: new THREE.SphereGeometry(0.085, 8, 6), matrix: xMatrix(0, -1.64, 0, 0, 0, 0, 1, 1.35, 1) }
    ]);
  }

  function buildLanterns() {
    var rng = mulberry32(6553);
    var count = COUNTS.lanterns;
    var defs = [
      { lit: '#ffd27a', glow: '#ffd98b' },
      { lit: '#ff86b3', glow: '#ff9fc4' },
      { lit: '#92e7ff', glow: '#a6eeff' },
      { lit: '#d2a6ff', glow: '#dfbcff' },
      { lit: '#ffb06b', glow: '#ffc58d' },
      { lit: '#9bf5c8', glow: '#b4ffe0' },
      { lit: '#ff6f7f', glow: '#ff94a2' },
      { lit: '#fff0cf', glow: '#fff4dc' }
    ];
    var midis = [72, 76, 79, 84, 88, 91, 96, 100];
    var sphereGeo = new THREE.SphereGeometry(1, 20, 14);
    var hardwareGeo = makeLanternHardwareGeometry();
    var unlitBase = new THREE.Color('#2c4278');
    var unlitEmissive = new THREE.Color('#4a78ff');
    var cream = new THREE.Color('#fff8e9');

    for (var i = 0; i < count; i++) {
      var def = defs[i % defs.length];
      var ord = i / count;
      var t = 0.25 + 0.58 * (((i * 0.61803398875 + 0.17) % 1 + 1) % 1);
      var angle = (i / count) * TAU + 0.32 + (rng() - 0.5) * 0.1;
      var R = coneR(t) * 1.075 + 0.19;
      var y = TREE.topY - t * TREE.height - 0.12;
      var radius = 0.235 + (1 - t) * 0.032 + rng() * 0.012;
      var litColor = new THREE.Color(def.lit).lerp(cream, 0.3);
      var unlitColor = unlitBase.clone().lerp(new THREE.Color(def.lit), 0.12);

      var root = new THREE.Group();
      var inner = new THREE.Vector3(Math.cos(angle) * R * 0.45, y - 0.12, Math.sin(angle) * R * 0.45);
      var home = new THREE.Vector3(Math.cos(angle) * R, y, Math.sin(angle) * R);
      root.position.copy(inner);
      root.visible = false;
      root.scale.setScalar(0.001);
      treeRoot.add(root);

      var mat = new THREE.MeshStandardMaterial({
        color: unlitColor.clone(),
        emissive: unlitEmissive.clone(),
        emissiveIntensity: 0.42,
        roughness: 0.24,
        metalness: 0.18,
        envMapIntensity: 1.15
      });
      var ball = new THREE.Mesh(sphereGeo, mat);
      ball.scale.set(1, 1.08, 1);
      root.add(ball);
      var hardware = new THREE.Mesh(hardwareGeo, goldMat);
      root.add(hardware);

      var glowMat = new THREE.SpriteMaterial({
        map: glowTex, color: new THREE.Color(def.glow), transparent: true, opacity: 0.14,
        blending: THREE.AdditiveBlending, depthWrite: false, depthTest: true, toneMapped: false
      });
      var glow = new THREE.Sprite(glowMat);
      glow.scale.set(5.4, 5.4, 1);
      root.add(glow);

      var item = {
        type: 'lantern', id: items.length, root: root, glow: glow, glowMat: glowMat,
        material: mat, radius: radius, home: home, inner: inner,
        category: 'lantern', unlocked: false, lit: 0,
        unlitColor: unlitColor, litColor: litColor, glowColor: new THREE.Color(def.glow),
        unlitGlowColor: new THREE.Color('#6d9fff'), unlitEmissive: unlitEmissive.clone(), glowCss: def.glow,
        hintColor: new THREE.Color('#b6d8ff'),
        order: ord, delay: 0.2 + ord * 0.34, pop: 0, hover: 0,
        collected: false, phase: rng() * TAU, index: i, sfxMidi: midis[i % midis.length],
        burstColors: [new THREE.Color(def.glow), cream.clone(), new THREE.Color('#ffd27a')],
        label: '星愿灯'
      };
      items.push(item);
      lanterns.push(item);
    }
  }

  function buildReflection() {
    reflectionRoot = new THREE.Group();
    var needleRefMat = makePointsMaterial(NEEDLE_VERT, NEEDLE_FRAG, { uOpacity: { value: 0.055 } });
    var lightRefMat = makePointsMaterial(LIGHT_VERT, LIGHT_FRAG, { uOpacity: { value: MOBILE ? 0.065 : 0.16 } });
    needleReflection = new THREE.Points(needles.geometry, needleRefMat);
    lightReflection = new THREE.Points(lightPoints.geometry, lightRefMat);
    needleReflection.frustumCulled = false;
    lightReflection.frustumCulled = false;
    needleReflection.visible = !MOBILE;
    needleReflection.renderOrder = 0;
    lightReflection.renderOrder = 1;
    reflectionRoot.add(needleReflection, lightReflection);
    scene.add(reflectionRoot);
  }

  /* --------------------------- snowflakes --------------------------- */
  function buildFlakes() {
    var rng = mulberry32(777);
    var colors = [
      new THREE.Color('#e4f5ff'), new THREE.Color('#cdefff'), new THREE.Color('#fff3d9'),
      new THREE.Color('#ffd9ee'), new THREE.Color('#d6ffef')
    ];
    var count = COUNTS.flakes;
    for (var i = 0; i < count; i++) {
      var angle = (i / count) * TAU + 0.35 + (rng() - 0.5) * 0.28;
      var radius = 3.12 + rng() * 0.95;
      var baseY = 1.65 + (i / count) * 4.35 + rng() * 0.35;
      var size = 0.68 + rng() * 0.28;
      var color = colors[i % colors.length];
      var mat = new THREE.SpriteMaterial({
        map: snowflakeTex, color: color.clone(), transparent: true, opacity: 0.94,
        blending: THREE.AdditiveBlending, depthWrite: false, depthTest: true, toneMapped: false,
        rotation: rng() * TAU
      });
      var root = new THREE.Group();
      root.position.set(Math.cos(angle) * radius, baseY, Math.sin(angle) * radius);
      root.visible = false;
      root.scale.setScalar(0.001);
      scene.add(root);
      var sprite = new THREE.Sprite(mat);
      root.add(sprite);

      var order = i / count;
      var item = {
        type: 'flock', root: root, sprite: sprite, mat: mat, size: size,
        angle: angle, radius: radius, baseY: baseY, bobAmp: 0.12 + rng() * 0.2, bobSpeed: 0.35 + rng() * 0.45,
        orbitSpeed: (rng() < 0.5 ? -1 : 1) * (0.022 + rng() * 0.03), phase: rng() * TAU,
        spinSpeed: (rng() < 0.5 ? -1 : 1) * (0.10 + rng() * 0.14), spinAngle: rng() * TAU, spinVel: 0,
        pop: 0, hover: 0, delay: 0.22 + order * 0.36,
        collected: false, category: 'flake', sfxMidi: 96 + (i % 5) * 2,
        burstColor: color.clone(), hintColor: color.clone(), label: '雪花'
      };
      items.push(item);
      flakes.push(item);
    }
  }

  /* ----------------------------- gifts ----------------------------- */
  function buildGifts() {
    var ribbonMat = goldRibbonMat;
    var bowGeo = new THREE.SphereGeometry(1, 14, 10);
    var specs = [
      { angle: 1.05, radius: 2.92, w: 0.86, h: 0.62, d: 0.76, color: 0xd93a55, rot: 0.32, variant: 0, token: 'heart', glow: '#ff7fae', toast: '红色礼物开启：一颗炽热的心，正为你轻轻发光 💗' },
      { angle: 2.0, radius: 3.02, w: 0.94, h: 0.72, d: 0.80, color: 0x1f8a6e, rot: -0.46, variant: 1, token: 'star', glow: '#ffe08a', toast: '绿色礼物开启：一颗愿望星，跳进了今夜的风里 ⭐' },
      { angle: 0.44, radius: 2.82, w: 0.72, h: 0.54, d: 0.68, color: 0x3d5cc9, rot: 0.68, variant: 2, token: 'moon', glow: '#9fe3ff', toast: '蓝色礼物开启：一弯温柔的新月，落进了你的掌心 🌙' },
      { angle: 2.62, radius: 2.72, w: 0.78, h: 0.60, d: 0.72, color: 0xd7a03b, rot: -0.24, variant: 3, token: 'bell', glow: '#ffd68a', toast: '金色礼物开启：一只圣诞铃，摇响了整个冬天 🔔' }
    ];
    var tokenGeos = { heart: makeHeartGeometry(), star: makeStarGeometry(), moon: makeMoonGeometry(), bell: makeBellGeometry() };
    var tokenMats = {
      heart: new THREE.MeshPhysicalMaterial({
        color: new THREE.Color('#ff6e9f'), emissive: new THREE.Color('#ff3578'), emissiveIntensity: 1.0,
        metalness: 0.32, roughness: 0.18, clearcoat: 1.0, clearcoatRoughness: 0.1, envMapIntensity: 1.25
      }),
      star: new THREE.MeshPhysicalMaterial({
        color: new THREE.Color('#ffe38a'), emissive: new THREE.Color('#ffb33a'), emissiveIntensity: 1.15,
        metalness: 0.46, roughness: 0.2, clearcoat: 1.0, clearcoatRoughness: 0.12, envMapIntensity: 1.3
      }),
      moon: new THREE.MeshPhysicalMaterial({
        color: new THREE.Color('#d6ecff'), emissive: new THREE.Color('#58baff'), emissiveIntensity: 0.95,
        metalness: 0.5, roughness: 0.16, clearcoat: 1.0, clearcoatRoughness: 0.1, envMapIntensity: 1.3
      }),
      bell: new THREE.MeshPhysicalMaterial({
        color: new THREE.Color('#ffd680'), emissive: new THREE.Color('#ff9d2e'), emissiveIntensity: 1.0,
        metalness: 0.62, roughness: 0.22, clearcoat: 1.0, clearcoatRoughness: 0.12, envMapIntensity: 1.3
      })
    };
    var tokenBaseScale = { heart: 0.34, star: 0.34, moon: 0.36, bell: 0.36 };
    for (var i = 0; i < specs.length && i < COUNTS.gifts; i++) {
      var sp = specs[i];
      var group = new THREE.Group();
      group.position.set(Math.cos(sp.angle) * sp.radius, 0, Math.sin(sp.angle) * sp.radius);
      group.rotation.y = sp.rot;
      var baseScale = 0.92 + i * 0.035;
      group.visible = false;
      group.scale.setScalar(0.001);
      scene.add(group);

      var bodyMat = new THREE.MeshStandardMaterial({
        map: paperTex, color: new THREE.Color(sp.color), roughness: 0.56, metalness: 0.08,
        emissive: new THREE.Color(sp.color), emissiveIntensity: 0.10, envMapIntensity: 0.8
      });
      var W = sp.w, H = sp.h, D = sp.d;
      var bottom = 0.015;
      var body = new THREE.Mesh(new THREE.BoxGeometry(W, H, D), bodyMat);
      body.position.y = bottom + H / 2;
      group.add(body);
      var bandX = new THREE.Mesh(new THREE.BoxGeometry(W * 0.17, H + 0.018, D + 0.026), ribbonMat);
      bandX.position.y = bottom + H / 2;
      group.add(bandX);
      var bandZ = new THREE.Mesh(new THREE.BoxGeometry(W + 0.026, H + 0.018, D * 0.17), ribbonMat);
      bandZ.position.y = bottom + H / 2;
      group.add(bandZ);

      var lid = new THREE.Group();
      var lidBaseY = bottom + H + 0.062;
      lid.position.y = lidBaseY;
      group.add(lid);
      var lidMesh = new THREE.Mesh(new THREE.BoxGeometry(W + 0.075, 0.125, D + 0.075), bodyMat);
      lid.add(lidMesh);
      var lidBandX = new THREE.Mesh(new THREE.BoxGeometry(W * 0.17, 0.135, D + 0.09), ribbonMat);
      lid.add(lidBandX);
      var lidBandZ = new THREE.Mesh(new THREE.BoxGeometry(W + 0.09, 0.135, D * 0.17), ribbonMat);
      lid.add(lidBandZ);

      // bow
      var bowL = new THREE.Mesh(bowGeo, ribbonMat);
      bowL.scale.set(W * 0.15, 0.085, 0.055);
      bowL.position.set(-W * 0.145, 0.15, 0);
      bowL.rotation.z = 0.45;
      lid.add(bowL);
      var bowR = new THREE.Mesh(bowGeo, ribbonMat);
      bowR.scale.set(W * 0.15, 0.085, 0.055);
      bowR.position.set(W * 0.145, 0.15, 0);
      bowR.rotation.z = -0.45;
      lid.add(bowR);
      var knot = new THREE.Mesh(bowGeo, ribbonMat);
      knot.scale.set(0.065, 0.07, 0.065);
      knot.position.y = 0.17;
      lid.add(knot);

      var anchor = new THREE.Object3D();
      anchor.position.set(0, bottom + H * 0.6, 0);
      group.add(anchor);

      // A small luminous token that rises out of every opened gift.
      var token = new THREE.Group();
      token.position.set(0, bottom + H + 1.0, 0);
      token.visible = false;
      token.scale.setScalar(0.001);
      group.add(token);
      var tokenMesh = new THREE.Mesh(tokenGeos[sp.token], tokenMats[sp.token]);
      tokenMesh.rotation.z = sp.token === 'heart' ? -0.12 : (sp.token === 'moon' ? 0.35 : 0.08);
      token.add(tokenMesh);
      var tokenGlowMat = new THREE.SpriteMaterial({
        map: glowTex, color: new THREE.Color(sp.glow), transparent: true, opacity: 0.62,
        blending: THREE.AdditiveBlending, depthWrite: false, depthTest: true, toneMapped: false
      });
      var tokenGlow = new THREE.Sprite(tokenGlowMat);
      tokenGlow.scale.set(3.2, 3.2, 1);
      token.add(tokenGlow);

      var item = {
        type: 'gift', root: group, lid: lid, baseLidY: lidBaseY, anchor: anchor,
        width: W, height: H, depth: D, baseScale: baseScale, category: 'gift',
        unlocked: false, open: 0, tokenT: 0,
        token: token, tokenBaseY: token.position.y, tokenBaseScale: tokenBaseScale[sp.token],
        tokenType: sp.token, tokenGlowMat: tokenGlowMat, tokenGlow: tokenGlow, tokenMesh: tokenMesh,
        tokenBaseColor: new THREE.Color(sp.glow), hintColor: new THREE.Color(sp.glow),
        tokenSpin: (i % 2 ? 1 : -1) * (0.55 + i * 0.08), toast: sp.toast,
        order: i / specs.length, delay: 0.15 + i * 0.07, pop: 0, hover: 0,
        collected: false, burstColors: [
          new THREE.Color(sp.color), new THREE.Color('#ffd78c'), new THREE.Color('#fff0ce')
        ],
        variant: sp.variant, sfxMidi: 72, label: '礼物'
      };
      items.push(item);
      gifts.push(item);
    }
  }

  /* --------------------------- ambient snow --------------------------- */
  function buildSnow() {
    var rng = mulberry32(5150);
    var n = COUNTS.snow;
    var pos = new Float32Array(n * 3);
    var colors = new Float32Array(n * 3);
    var sizes = new Float32Array(n);
    var speeds = new Float32Array(n);
    var phases = new Float32Array(n);
    var palette = [new THREE.Color('#ffffff'), new THREE.Color('#cfe6ff'), new THREE.Color('#ffe8c6')];
    for (var i = 0; i < n; i++) {
      pos[i * 3] = (rng() - 0.5) * 19;
      pos[i * 3 + 1] = rng() * 15;
      pos[i * 3 + 2] = (rng() - 0.5) * 15;
      var c = palette[Math.floor(rng() * palette.length)];
      colors[i * 3] = c.r; colors[i * 3 + 1] = c.g; colors[i * 3 + 2] = c.b;
      sizes[i] = 0.026 + Math.pow(rng(), 2.3) * 0.078;
      speeds[i] = 0.35 + rng() * 0.85;
      phases[i] = rng();
    }
    var geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('aColor', new THREE.BufferAttribute(colors, 3));
    geo.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
    geo.setAttribute('aSpeed', new THREE.BufferAttribute(speeds, 1));
    geo.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));
    snowMat = makePointsMaterial(SNOW_VERT, SNOW_FRAG, { uOpacity: { value: 0.55 } });
    snowPoints = new THREE.Points(geo, snowMat);
    snowPoints.frustumCulled = false;
    snowPoints.renderOrder = 3;
    scene.add(snowPoints);
  }

  function buildMotes() {
    var rng = mulberry32(4444);
    var n = COUNTS.motes;
    var pos = new Float32Array(n * 3);
    var colors = new Float32Array(n * 3);
    var sizes = new Float32Array(n);
    var phases = new Float32Array(n);
    var thresholds = new Float32Array(n);
    var speeds = new Float32Array(n);
    var palette = [new THREE.Color('#ffd98e'), new THREE.Color('#93e9ff'), new THREE.Color('#ff9ed0'), new THREE.Color('#a7ffe0'), new THREE.Color('#fff3d8')];
    for (var i = 0; i < n; i++) {
      var a = rng() * TAU;
      var r = 1.6 + rng() * 3.9;
      pos[i * 3] = Math.cos(a) * r;
      pos[i * 3 + 1] = 0.7 + rng() * 6.7;
      pos[i * 3 + 2] = Math.sin(a) * r;
      var c = palette[i % palette.length];
      colors[i * 3] = c.r; colors[i * 3 + 1] = c.g; colors[i * 3 + 2] = c.b;
      sizes[i] = 0.14 + Math.pow(rng(), 1.6) * 0.42;
      phases[i] = rng();
      thresholds[i] = rng() * 0.72;
      speeds[i] = 0.5 + rng() * 0.8;
    }
    var geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('aColor', new THREE.BufferAttribute(colors, 3));
    geo.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
    geo.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));
    geo.setAttribute('aThreshold', new THREE.BufferAttribute(thresholds, 1));
    geo.setAttribute('aSpeed', new THREE.BufferAttribute(speeds, 1));
    moteMat = makePointsMaterial(MOTE_VERT, MOTE_FRAG);
    motePoints = new THREE.Points(geo, moteMat);
    motePoints.frustumCulled = false;
    motePoints.renderOrder = 4;
    scene.add(motePoints);
  }

  function buildFinalePoints() {
    var rng = mulberry32(20261225);
    var n = MOBILE ? 18 : 30;
    var pos = new Float32Array(n * 3);
    var colors = new Float32Array(n * 3);
    var sizes = new Float32Array(n);
    var phases = new Float32Array(n);
    var speeds = new Float32Array(n);
    var radii = new Float32Array(n);
    var palette = [
      new THREE.Color('#ffd78d'), new THREE.Color('#ffa1c8'), new THREE.Color('#ffeac2'),
      new THREE.Color('#c6b6ff'), new THREE.Color('#a8ebff')
    ];
    for (var i = 0; i < n; i++) {
      var c = palette[i % palette.length];
      colors[i * 3] = c.r; colors[i * 3 + 1] = c.g; colors[i * 3 + 2] = c.b;
      sizes[i] = 0.16 + Math.pow(rng(), 1.5) * 0.38;
      phases[i] = rng();
      speeds[i] = 0.55 + rng() * 0.75;
      radii[i] = 2.5 + rng() * 2.7;
    }
    var geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('aColor', new THREE.BufferAttribute(colors, 3));
    geo.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
    geo.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));
    geo.setAttribute('aSpeed', new THREE.BufferAttribute(speeds, 1));
    geo.setAttribute('aRadius', new THREE.BufferAttribute(radii, 1));
    finaleMat = makePointsMaterial(FINALE_VERT, MOTE_FRAG);
    finalePoints = new THREE.Points(geo, finaleMat);
    finalePoints.frustumCulled = false;
    finalePoints.renderOrder = 5;
    scene.add(finalePoints);
  }

  function buildGlints() {
    glintCapacity = Math.max(3, items.length * 3);
    var pos = new Float32Array(glintCapacity * 3);
    var colors = new Float32Array(glintCapacity * 3);
    var sizes = new Float32Array(glintCapacity);
    var alphas = new Float32Array(glintCapacity);
    glintGeo = new THREE.BufferGeometry();
    glintGeo.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
    glintGeo.setAttribute('aColor', new THREE.BufferAttribute(colors, 3).setUsage(THREE.DynamicDrawUsage));
    glintGeo.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1).setUsage(THREE.DynamicDrawUsage));
    glintGeo.setAttribute('aAlpha', new THREE.BufferAttribute(alphas, 1).setUsage(THREE.DynamicDrawUsage));
    glintGeo.setDrawRange(0, 0);
    glintMat = new THREE.ShaderMaterial({
      uniforms: { uPointScale: shared.uPointScale },
      vertexShader: GLINT_VERT,
      fragmentShader: GLINT_FRAG,
      transparent: true,
      depthWrite: false,
      depthTest: true,
      blending: THREE.AdditiveBlending,
      toneMapped: false
    });
    glintPoints = new THREE.Points(glintGeo, glintMat);
    glintPoints.frustumCulled = false;
    glintPoints.renderOrder = 7;
    glintPoints.visible = false;
    scene.add(glintPoints);
  }

  /* --------------------------- 3D aurora ribbons --------------------------- */
  function makeAuroraGeometry(def) {
    var segs = def.segs || 160;
    var positions = new Float32Array((segs + 1) * 2 * 3);
    var uvs = new Float32Array((segs + 1) * 2 * 2);
    var indices = [];
    for (var i = 0; i <= segs; i++) {
      var u = i / segs;
      var x = (u - 0.5) * def.length;
      for (var v = 0; v < 2; v++) {
        var idx = i * 2 + v;
        positions[idx * 3] = x;
        positions[idx * 3 + 1] = (v - 0.5) * def.width;
        positions[idx * 3 + 2] = 0;
        uvs[idx * 2] = u;
        uvs[idx * 2 + 1] = v;
      }
      if (i < segs) {
        var a = i * 2;
        indices.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
      }
    }
    var geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    geo.setIndex(indices);
    geo.computeBoundingSphere();
    return geo;
  }

  function buildAurora() {
    auroraRoot = new THREE.Group();
    var defs = [
      { y: 8.58, z: -7.2, width: 1.15, length: 86, phase: 0.3, amp: 0.65, twist: 1.8, opacity: 0.9, segs: 180 },
      { y: 8.12, z: -6.1, width: 0.80, length: 86, phase: 1.7, amp: 0.55, twist: 1.4, opacity: 0.78, segs: 180 },
      { y: 8.96, z: -8.2, width: 0.62, length: 86, phase: 3.1, amp: 0.45, twist: 1.0, opacity: 0.66, segs: 180 },
      { y: 7.78, z: -7.7, width: 0.45, length: 86, phase: 4.4, amp: 0.35, twist: 0.9, opacity: 0.58, segs: 180 }
    ];
    for (var i = 0; i < defs.length; i++) {
      var def = defs[i];
      var geo = makeAuroraGeometry(def);
      var mat = new THREE.ShaderMaterial({
        uniforms: {
          uTime: shared.uTime,
          uFinale: shared.uFinale,
          uPhase: { value: def.phase },
          uAmp: { value: def.amp },
          uTwist: { value: def.twist },
          uOpacity: { value: def.opacity }
        },
        vertexShader: AURORA_VERT,
        fragmentShader: AURORA_FRAG,
        transparent: true,
        depthWrite: false,
        depthTest: true,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        toneMapped: false
      });
      var mesh = new THREE.Mesh(geo, mat);
      mesh.position.set(0, def.y, def.z);
      mesh.frustumCulled = false;
      mesh.renderOrder = 2;
      auroraRoot.add(mesh);
    }
    auroraRoot.visible = false;
    scene.add(auroraRoot);
  }

  function buildSanta() {
    santaRoot = new THREE.Group();
    santaRoot.visible = false;
    santaRoot.scale.setScalar(SANTA_SCALE);
    scene.add(santaRoot);
    santaModel = new THREE.Group();
    santaRoot.add(santaModel);

    var sphereGeo = new THREE.SphereGeometry(1, 16, 12);
    var cylGeo = new THREE.CylinderGeometry(1, 1, 1, 8);
    var boxGeo = new THREE.BoxGeometry(1, 1, 1);
    var gold = goldMat;

    var matRed = new THREE.MeshStandardMaterial({
      color: 0xc72d3a, roughness: 0.48, metalness: 0.1,
      emissive: 0x4a0912, emissiveIntensity: 0.95, envMapIntensity: 0.75
    });
    var matRedDark = new THREE.MeshStandardMaterial({
      color: 0x8b1b27, roughness: 0.55, metalness: 0.08,
      emissive: 0x2b060b, emissiveIntensity: 0.65
    });
    var matWhite = new THREE.MeshStandardMaterial({
      color: 0xfff4de, roughness: 0.78, metalness: 0.0,
      emissive: 0x2d2118, emissiveIntensity: 0.32
    });
    var matBrown = new THREE.MeshStandardMaterial({
      color: 0x5b3236, roughness: 0.72, metalness: 0.06,
      emissive: 0x1d0f0f, emissiveIntensity: 0.55, envMapIntensity: 0.45
    });
    var matBrownDark = new THREE.MeshStandardMaterial({
      color: 0x3f2528, roughness: 0.78, metalness: 0.04,
      emissive: 0x170b0b, emissiveIntensity: 0.45
    });
    var matMuzzle = new THREE.MeshStandardMaterial({
      color: 0x70423d, roughness: 0.78, metalness: 0.02,
      emissive: 0x1c0d0b, emissiveIntensity: 0.35
    });
    var matSkin = new THREE.MeshStandardMaterial({
      color: 0xf1b28c, roughness: 0.62, metalness: 0.0,
      emissive: 0x2c1209, emissiveIntensity: 0.35
    });
    var matTan = new THREE.MeshStandardMaterial({
      color: 0xd69c59, roughness: 0.56, metalness: 0.16,
      emissive: 0x3b240c, emissiveIntensity: 0.5
    });
    var matSack = new THREE.MeshStandardMaterial({
      color: 0xb68048, roughness: 0.86, metalness: 0.0,
      emissive: 0x241408, emissiveIntensity: 0.4
    });
    var matGreen = new THREE.MeshStandardMaterial({
      color: 0x245b45, roughness: 0.72, metalness: 0.05,
      emissive: 0x0c2118, emissiveIntensity: 0.4
    });
    var matBlue = new THREE.MeshStandardMaterial({
      color: 0x3568c2, roughness: 0.5, metalness: 0.1,
      emissive: 0x0c1b38, emissiveIntensity: 0.4
    });
    var matNose = new THREE.MeshStandardMaterial({
      color: 0xff5552, roughness: 0.38, metalness: 0.0,
      emissive: 0xff2424, emissiveIntensity: 2.2
    });
    var matDark = new THREE.MeshBasicMaterial({ color: 0x1b1110 });

    function addBall(parent, x, y, z, sx, sy, sz, mat) {
      var mesh = new THREE.Mesh(sphereGeo, mat);
      mesh.position.set(x, y, z);
      mesh.scale.set(sx, sy, sz);
      parent.add(mesh);
      return mesh;
    }

    function addBox(parent, x, y, z, sx, sy, sz, mat, rx, ry, rz) {
      var mesh = new THREE.Mesh(boxGeo, mat);
      mesh.position.set(x, y, z);
      mesh.scale.set(sx, sy, sz);
      mesh.rotation.set(rx || 0, ry || 0, rz || 0);
      parent.add(mesh);
      return mesh;
    }

    function addTube(parent, ax, ay, az, bx, by, bz, radius, mat) {
      var from = new THREE.Vector3(ax, ay, az);
      var to = new THREE.Vector3(bx, by, bz);
      var dir = to.clone().sub(from);
      var len = dir.length();
      var mesh = new THREE.Mesh(cylGeo, mat);
      mesh.position.copy(from).add(to).multiplyScalar(0.5);
      mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
      mesh.scale.set(radius, len, radius);
      parent.add(mesh);
      return mesh;
    }

    function addTorus(parent, x, y, z, radius, tube, mat, rx, ry, rz, sx, sy, sz) {
      var mesh = new THREE.Mesh(new THREE.TorusGeometry(radius, tube, 6, 18), mat);
      mesh.position.set(x, y, z);
      mesh.rotation.set(rx || 0, ry || 0, rz || 0);
      if (sx != null) mesh.scale.set(sx, sy, sz);
      parent.add(mesh);
      return mesh;
    }

    function addStar(parent, x, y, z, radius, depth, mat, flip) {
      var shape = new THREE.Shape();
      for (var i = 0; i < 10; i++) {
        var r = i % 2 === 0 ? radius : radius * 0.45;
        var a = -Math.PI / 2 + i * Math.PI / 5;
        var px = Math.cos(a) * r;
        var py = Math.sin(a) * r;
        if (i === 0) shape.moveTo(px, py); else shape.lineTo(px, py);
      }
      shape.closePath();
      var mesh = new THREE.Mesh(new THREE.ExtrudeGeometry(shape, { depth: depth, bevelEnabled: false }), mat);
      mesh.position.set(x, y, z);
      if (flip) mesh.rotation.y = Math.PI;
      parent.add(mesh);
      return mesh;
    }

    /* ----- reindeer ----- */
    var reindeer = new THREE.Group();
    santaModel.add(reindeer);

    addBall(reindeer, 0.95, 0.0, 0, 0.58, 0.38, 0.35, matBrown);
    addBall(reindeer, 1.34, 0.08, 0, 0.32, 0.34, 0.31, matBrown);
    addTube(reindeer, 1.35, 0.05, 0, 1.82, 0.5, 0, 0.19, matBrown);
    addBall(reindeer, 1.93, 0.56, 0, 0.28, 0.24, 0.22, matBrown);
    addBall(reindeer, 2.16, 0.48, 0, 0.16, 0.13, 0.14, matMuzzle);
    addBall(reindeer, 2.31, 0.48, 0, 0.075, 0.075, 0.075, matNose);
    addBall(reindeer, 2.0, 0.61, 0.17, 0.03, 0.04, 0.03, matDark);
    addBall(reindeer, 2.0, 0.61, -0.17, 0.03, 0.04, 0.03, matDark);
    addTube(reindeer, 1.84, 0.75, 0.14, 1.66, 0.9, 0.2, 0.055, matBrownDark);
    addTube(reindeer, 1.84, 0.75, -0.14, 1.66, 0.9, -0.2, 0.055, matBrownDark);
    addBall(reindeer, 0.34, 0.02, 0, 0.11, 0.13, 0.09, matBrownDark);
    addBall(reindeer, 0.95, 0.31, 0, 0.27, 0.1, 0.25, matGreen);
    addBox(reindeer, 0.95, 0.33, 0, 0.34, 0.03, 0.04, gold, 0, 0, 0);

    function addAntler(side) {
      addTube(reindeer, 1.91, 0.73, side * 0.11, 1.82, 0.98, side * 0.17, 0.028, matTan);
      addTube(reindeer, 1.82, 0.98, side * 0.17, 1.68, 1.22, side * 0.23, 0.025, matTan);
      addTube(reindeer, 1.83, 0.96, side * 0.17, 1.58, 1.08, side * 0.25, 0.022, matTan);
      addTube(reindeer, 1.79, 1.12, side * 0.2, 1.58, 1.28, side * 0.27, 0.02, matTan);
      addTube(reindeer, 1.86, 0.93, side * 0.15, 2.08, 1.04, side * 0.26, 0.022, matTan);
      addTube(reindeer, 1.75, 1.07, side * 0.2, 1.9, 1.25, side * 0.28, 0.02, matTan);
    }
    addAntler(1);
    addAntler(-1);

    var collar = addTorus(reindeer, 1.32, 0.08, 0, 0.31, 0.033, matRed, 0, Math.PI / 2, 0);
    addBall(reindeer, 1.32, -0.28, 0.12, 0.06, 0.06, 0.06, gold);

    var noseGlowMat = new THREE.SpriteMaterial({
      map: glowTex, color: 0xff493b, transparent: true, opacity: 0.9,
      blending: THREE.AdditiveBlending, depthWrite: false
    });
    santaNoseGlow = new THREE.Sprite(noseGlowMat);
    santaNoseGlow.scale.set(0.72, 0.72, 0.72);
    santaNoseGlow.position.set(2.31, 0.48, 0.08);
    reindeer.add(santaNoseGlow);

    function addLeg(x, z, far, phase) {
      var hip = new THREE.Group();
      hip.position.set(x, -0.14, z);
      reindeer.add(hip);
      addTube(hip, 0, 0, 0, 0, -0.42, 0, 0.06, far ? matBrownDark : matBrown);
      var knee = new THREE.Group();
      knee.position.set(0, -0.43, 0);
      hip.add(knee);
      addTube(knee, 0, 0, 0, 0, -0.36, 0, 0.048, far ? matBrownDark : matBrown);
      addBall(knee, 0, -0.4, 0, 0.075, 0.055, 0.065, matDark);
      santaLegs.push({ hip: hip, knee: knee, phase: phase });
    }
    addLeg(0.62, -0.2, true, Math.PI);
    addLeg(0.62, 0.2, false, 0);
    addLeg(1.36, -0.2, true, 0);
    addLeg(1.36, 0.2, false, Math.PI);

    /* ----- sleigh body ----- */
    var sleigh = new THREE.Group();
    santaModel.add(sleigh);

    var shape = new THREE.Shape();
    shape.moveTo(-2.08, 0.22);
    shape.bezierCurveTo(-1.9, 0.3, -1.62, 0.12, -1.28, 0.1);
    shape.bezierCurveTo(-0.95, 0.08, -0.58, 0.12, -0.32, 0.3);
    shape.bezierCurveTo(-0.1, 0.46, 0.03, 0.3, 0.02, 0.1);
    shape.bezierCurveTo(0.01, -0.12, -0.12, -0.34, -0.38, -0.42);
    shape.lineTo(-1.82, -0.42);
    shape.bezierCurveTo(-2.04, -0.32, -2.17, -0.06, -2.08, 0.22);
    var bodyGeo = new THREE.ExtrudeGeometry(shape, {
      depth: 0.72, bevelEnabled: true, bevelSize: 0.035, bevelThickness: 0.035, bevelSegments: 2, steps: 1
    });
    var body = new THREE.Mesh(bodyGeo, matRed);
    body.position.z = -0.36;
    sleigh.add(body);

    function addRunner(z) {
      var points = [
        new THREE.Vector3(-2.28, -0.72, z),
        new THREE.Vector3(-1.8, -0.82, z),
        new THREE.Vector3(-1.1, -0.86, z),
        new THREE.Vector3(-0.5, -0.84, z),
        new THREE.Vector3(-0.08, -0.72, z),
        new THREE.Vector3(0.16, -0.48, z),
        new THREE.Vector3(0.02, -0.38, z),
        new THREE.Vector3(-0.1, -0.43, z)
      ];
      var curve = new THREE.CatmullRomCurve3(points);
      var geo = new THREE.TubeGeometry(curve, 40, 0.036, 5, false);
      sleigh.add(new THREE.Mesh(geo, gold));
    }
    addRunner(0.32);
    addRunner(-0.32);

    for (var si = 0; si < 2; si++) {
      var sz = si === 0 ? 0.32 : -0.32;
      for (var sx = 0; sx < 3; sx++) {
        var strutX = -1.75 + sx * 0.55;
        addTube(sleigh, strutX, -0.4, sz, strutX, -0.82, sz, 0.022, gold);
      }
    }

    var railPts = [
      [-2.07, 0.23], [-1.85, 0.21], [-1.55, 0.13], [-1.25, 0.11],
      [-0.9, 0.1], [-0.56, 0.15], [-0.31, 0.3], [-0.1, 0.43], [0.02, 0.3]
    ];
    for (var ri = 0; ri < 2; ri++) {
      var rz = ri === 0 ? 0.375 : -0.375;
      var railPoints = [];
      for (var rp = 0; rp < railPts.length; rp++) railPoints.push(new THREE.Vector3(railPts[rp][0], railPts[rp][1], rz));
      var railCurve = new THREE.CatmullRomCurve3(railPoints);
      sleigh.add(new THREE.Mesh(new THREE.TubeGeometry(railCurve, 36, 0.022, 5, false), gold));
    }

    addStar(sleigh, -1.15, 0.02, 0.372, 0.18, 0.024, gold, false);
    addStar(sleigh, -1.15, 0.02, -0.396, 0.18, 0.024, gold, true);

    /* ----- sack of gifts ----- */
    addBall(sleigh, -1.83, 0.18, 0, 0.3, 0.37, 0.28, matSack);
    addTorus(sleigh, -1.83, 0.43, 0, 0.16, 0.034, matTan, Math.PI / 2, 0, 0);
    addBox(sleigh, -1.96, 0.56, 0.11, 0.18, 0.16, 0.18, matRed, 0.25, 0.25, 0.1);
    addBox(sleigh, -1.73, 0.54, 0.02, 0.2, 0.17, 0.2, matGreen, -0.18, 0.4, -0.1);
    addBox(sleigh, -1.86, 0.54, -0.11, 0.16, 0.15, 0.16, matBlue, 0.35, -0.25, 0.18);
    addBox(sleigh, -1.66, 0.53, 0.18, 0.15, 0.14, 0.15, gold, 0.2, 0.7, 0.15);

    /* ----- Santa ----- */
    addBall(sleigh, -1.38, 0.18, 0, 0.29, 0.36, 0.26, matRed);
    addBall(sleigh, -1.2, 0.16, 0.2, 0.09, 0.25, 0.07, matWhite);
    addTorus(sleigh, -1.38, 0.09, 0, 0.265, 0.03, matDark, Math.PI / 2, 0, 0, 1, 1, 0.9);
    addBox(sleigh, -1.31, 0.09, 0.27, 0.1, 0.085, 0.035, gold, 0, 0, 0);
    addBall(sleigh, -1.36, 0.66, 0.02, 0.18, 0.18, 0.18, matSkin);
    addBall(sleigh, -1.32, 0.47, 0.11, 0.23, 0.19, 0.16, matWhite);
    addBall(sleigh, -1.34, 0.38, 0.15, 0.13, 0.12, 0.11, matWhite);
    addBall(sleigh, -1.2, 0.56, 0.16, 0.065, 0.035, 0.035, matWhite);
    addBall(sleigh, -1.16, 0.63, 0.13, 0.05, 0.05, 0.05, matNose);
    addBall(sleigh, -1.24, 0.7, 0.19, 0.026, 0.032, 0.024, matDark);
    addBall(sleigh, -1.24, 0.7, -0.15, 0.026, 0.032, 0.024, matDark);
    addBall(sleigh, -1.44, 0.67, 0.16, 0.06, 0.08, 0.05, matWhite);
    addBall(sleigh, -1.31, 0.3, 0.255, 0.025, 0.025, 0.02, gold);
    addBall(sleigh, -1.31, 0.2, 0.265, 0.025, 0.025, 0.02, gold);
    addTube(sleigh, -1.16, 0.33, 0.1, -0.89, 0.34, 0.19, 0.07, matRed);
    addBall(sleigh, -0.89, 0.34, 0.19, 0.07, 0.07, 0.07, matWhite);
    addBall(sleigh, -0.83, 0.34, 0.2, 0.055, 0.055, 0.055, matDark);

    var hat = new THREE.Mesh(new THREE.ConeGeometry(0.19, 0.32, 12), matRed);
    hat.position.set(-1.37, 0.98, 0);
    hat.rotation.z = 0.32;
    sleigh.add(hat);
    addTorus(sleigh, -1.35, 0.84, 0, 0.18, 0.045, matWhite, Math.PI / 2, 0, 0);
    addBall(sleigh, -1.425, 1.15, 0.02, 0.06, 0.06, 0.06, matWhite);

    /* ----- reins ----- */
    function addRein(handX, handY, handZ, headX, headY, headZ) {
      var curve = new THREE.QuadraticBezierCurve3(
        new THREE.Vector3(handX, handY, handZ),
        new THREE.Vector3(0.2, -0.2, 0),
        new THREE.Vector3(headX, headY, headZ)
      );
      sleigh.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 22, 0.014, 4, false), gold));
    }
    addRein(-0.88, 0.35, 0.2, 1.34, 0.17, 0.14);
    addRein(-0.88, 0.35, 0.14, 1.34, 0.17, -0.14);

    /* ----- warm aura + gifts ----- */
    var auraMat = new THREE.SpriteMaterial({
      map: glowTex, color: 0xffad72, transparent: true, opacity: 0.13,
      blending: THREE.AdditiveBlending, depthWrite: false
    });
    var aura = new THREE.Sprite(auraMat);
    aura.scale.set(4.6, 2.8, 1);
    aura.position.set(0.4, -0.1, 0);
    santaModel.add(aura);

    var giftBodyMat = new THREE.MeshStandardMaterial({
      color: 0xffffff, roughness: 0.46, metalness: 0.12,
      emissive: 0x241110, emissiveIntensity: 0.42
    });
    var giftRibbonMat = new THREE.MeshStandardMaterial({
      color: 0xffd27a, roughness: 0.3, metalness: 0.55,
      emissive: 0x5a3908, emissiveIntensity: 0.6
    });
    var giftBody = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 0.72, 1), giftBodyMat, SANTA_GIFT_MAX);
    var giftRibbonV = new THREE.InstancedMesh(new THREE.BoxGeometry(0.13, 0.76, 1.03), giftRibbonMat, SANTA_GIFT_MAX);
    var giftRibbonH = new THREE.InstancedMesh(new THREE.BoxGeometry(1.03, 0.13, 1.03), giftRibbonMat, SANTA_GIFT_MAX);
    santaGiftMeshes = { body: giftBody, ribbonV: giftRibbonV, ribbonH: giftRibbonH };
    var dummy = new THREE.Object3D();
    dummy.scale.setScalar(0);
    dummy.updateMatrix();
    for (var gi = 0; gi < SANTA_GIFT_MAX; gi++) {
      giftBody.setMatrixAt(gi, dummy.matrix);
      giftRibbonV.setMatrixAt(gi, dummy.matrix);
      giftRibbonH.setMatrixAt(gi, dummy.matrix);
      giftBody.setColorAt(gi, new THREE.Color(0xffffff));
      santaGifts.push({
        active: false, index: gi,
        pos: new THREE.Vector3(), vel: new THREE.Vector3(),
        rot: new THREE.Euler(), spin: new THREE.Vector3(),
        age: 0, life: 0, size: 0, color: new THREE.Color()
      });
    }
    var gmeshes = [giftBody, giftRibbonV, giftRibbonH];
    for (var gm = 0; gm < gmeshes.length; gm++) {
      gmeshes[gm].instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      gmeshes[gm].instanceMatrix.needsUpdate = true;
      gmeshes[gm].frustumCulled = false;
      gmeshes[gm].visible = false;
      scene.add(gmeshes[gm]);
    }
    if (giftBody.instanceColor) giftBody.instanceColor.needsUpdate = true;
  }

  /* --------------------------- burst particles --------------------------- */
  var BURST_MAX = 760;
  var burstState = {
    positions: new Float32Array(BURST_MAX * 3),
    velocities: new Float32Array(BURST_MAX * 3),
    colors: new Float32Array(BURST_MAX * 3),
    sizes: new Float32Array(BURST_MAX),
    life: new Float32Array(BURST_MAX),
    maxLife: new Float32Array(BURST_MAX),
    head: 0
  };

  function buildBursts() {
    var geo = new THREE.BufferGeometry();
    for (var i = 0; i < BURST_MAX; i++) burstState.positions[i * 3 + 1] = -100;
    geo.setAttribute('position', new THREE.BufferAttribute(burstState.positions, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('aColor', new THREE.BufferAttribute(burstState.colors, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('aSize', new THREE.BufferAttribute(burstState.sizes, 1).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('aLife', new THREE.BufferAttribute(burstState.life, 1).setUsage(THREE.DynamicDrawUsage));
    burstMat = makePointsMaterial(BURST_VERT, BURST_FRAG);
    burstPoints = new THREE.Points(geo, burstMat);
    burstPoints.frustumCulled = false;
    burstPoints.renderOrder = 6;
    scene.add(burstPoints);

    var ringGeo = new THREE.RingGeometry(0.945, 1.0, 128);
    for (var r = 0; r < 6; r++) {
      var mat = new THREE.MeshBasicMaterial({
        color: 0xffffff, transparent: true, opacity: 0, blending: THREE.AdditiveBlending,
        depthWrite: false, side: THREE.DoubleSide, toneMapped: false
      });
      var mesh = new THREE.Mesh(ringGeo, mat);
      mesh.rotation.x = -Math.PI / 2;
      mesh.position.y = 0.022;
      mesh.visible = false;
      mesh.renderOrder = -4;
      scene.add(mesh);
      ripples.push({ mesh: mesh, mat: mat, active: false, t: 0, delay: 0, dur: 1, maxScale: 4 });
    }
  }

  function emitBurst(position, palette, count, speed, opts) {
    opts = opts || {};
    var upward = opts.upward == null ? 0.35 : opts.upward;
    var spread = opts.spread == null ? 1 : opts.spread;
    for (var n = 0; n < count; n++) {
      var idx = burstState.head;
      burstState.head = (burstState.head + 1) % BURST_MAX;
      var u = Math.random() * 2 - 1;
      var a = Math.random() * TAU;
      var s = Math.sqrt(Math.max(0, 1 - u * u));
      var dirX = s * Math.cos(a) * spread;
      var dirZ = s * Math.sin(a) * spread;
      var dirY = u;
      var sp = speed * (0.28 + Math.random() * 0.85);
      burstState.positions[idx * 3] = position.x + (Math.random() - 0.5) * 0.12;
      burstState.positions[idx * 3 + 1] = position.y + (Math.random() - 0.5) * 0.12;
      burstState.positions[idx * 3 + 2] = position.z + (Math.random() - 0.5) * 0.12;
      burstState.velocities[idx * 3] = dirX * sp;
      burstState.velocities[idx * 3 + 1] = dirY * sp + upward + Math.random() * 0.3;
      burstState.velocities[idx * 3 + 2] = dirZ * sp;
      var col = palette[(Math.random() * palette.length) | 0];
      burstState.colors[idx * 3] = col.r;
      burstState.colors[idx * 3 + 1] = col.g;
      burstState.colors[idx * 3 + 2] = col.b;
      burstState.sizes[idx] = 0.055 + Math.random() * 0.085;
      burstState.life[idx] = 1;
      burstState.maxLife[idx] = (opts.life || 0.85) + Math.random() * 0.75;
    }
    if (burstPoints) {
      burstPoints.geometry.attributes.aColor.needsUpdate = true;
      burstPoints.geometry.attributes.aSize.needsUpdate = true;
      burstPoints.geometry.attributes.position.needsUpdate = true;
    }
  }

  function triggerRipple(x, z, color, maxScale, duration, delay) {
    var r = null;
    for (var i = 0; i < ripples.length; i++) {
      if (!ripples[i].active) { r = ripples[i]; break; }
    }
    if (!r) {
      r = ripples[0];
      var oldest = -1;
      for (var j = 0; j < ripples.length; j++) {
        if (ripples[j].t > oldest) { oldest = ripples[j].t; r = ripples[j]; }
      }
    }
    r.active = true;
    r.t = -(delay || 0);
    r.dur = duration || 1.3;
    r.maxScale = maxScale || 5;
    r.mesh.position.x = x;
    r.mesh.position.z = z;
    r.mesh.scale.setScalar(0.6);
    r.mesh.visible = false;
    r.mat.color.set(color);
    r.mat.opacity = 0;
  }

  /* ================================================================== */
  /*  Picking & interaction                                              */
  /* ================================================================== */
  function projectToScreen(worldPos) {
    tempV.copy(worldPos).project(camera);
    var w = renderer.domElement.clientWidth || window.innerWidth;
    var h = renderer.domElement.clientHeight || window.innerHeight;
    return {
      x: (tempV.x * 0.5 + 0.5) * w,
      y: (-tempV.y * 0.5 + 0.5) * h,
      z: tempV.z
    };
  }

  function itemWorldPos(item) {
    if (item.type === 'gift') item.anchor.getWorldPosition(tempV2);
    else item.root.getWorldPosition(tempV2);
    return tempV2;
  }

  function itemScreenRadius(item, depth) {
    var h = renderer.domElement.clientHeight || window.innerHeight;
    var tan = Math.tan(THREE.MathUtils.degToRad(camera.fov * 0.5));
    var pxPerWorld = h / (2 * tan * Math.max(0.5, depth));
    var radius = 0.2;
    if (item.type === 'ornament') radius = item.radius * (item.special ? 1.25 : 1.15);
    else if (item.type === 'star') radius = 0.72;
    else if (item.type === 'flock') radius = item.size * 0.54;
    else if (item.type === 'gift') radius = Math.max(item.width, item.depth) * 0.62;
    else if (item.type === 'lantern') radius = item.radius * 1.3;
    return radius * pxPerWorld;
  }

  function pickItem(clientX, clientY) {
    if (state.phase !== 'open') return null;
    var rect = els.canvas.getBoundingClientRect();
    var px = clientX - rect.left;
    var py = clientY - rect.top;
    var best = null;
    var bestScore = Infinity;

    for (var i = 0; i < items.length; i++) {
      var item = items[i];
      if (!item.root.visible) continue;
      if (item.type === 'gift' && !item.root.visible) continue;
      item.root.updateWorldMatrix(true, false);
      if (item.type === 'gift') item.anchor.updateWorldMatrix(true, false);
      var wp = itemWorldPos(item);
      var depth = tempV.copy(wp).distanceTo(camera.position);
      var s = projectToScreen(wp);
      if (s.z < -1 || s.z > 1) continue;
      var d = Math.hypot(s.x - px, s.y - py);
      var hitR = Math.max(24, itemScreenRadius(item, depth) * 1.25);
      if (item.type === 'star') hitR = Math.max(34, itemScreenRadius(item, depth));
      if (item.type === 'gift') hitR = Math.max(42, itemScreenRadius(item, depth));
      if (item.type === 'lantern') hitR = Math.max(29, itemScreenRadius(item, depth) * 1.15);
      var score = d / hitR;
      if (score <= 1 && score < bestScore) {
        bestScore = score;
        best = item;
      }

      // The floating token above an opened gift is clickable too.
      if (item.type === 'gift' && item.token && item.token.visible) {
        item.token.updateWorldMatrix(true, false);
        var twp = item.token.getWorldPosition(tempV2);
        var tdepth = tempV.copy(twp).distanceTo(camera.position);
        var ts = projectToScreen(twp);
        if (ts.z > -1 && ts.z < 1) {
          var td = Math.hypot(ts.x - px, ts.y - py);
          var tHit = Math.max(34, itemScreenRadius(item, tdepth) * 0.9);
          var tScore = td / tHit;
          if (tScore <= 1 && tScore < bestScore) {
            bestScore = tScore;
            best = item;
          }
        }
      }
    }
    return best;
  }

  function setHover(item) {
    if (hoverItem === item) return;
    hoverItem = item;
    document.body.classList.toggle('is-hovering', !!item);
  }

  function updateHover(x, y) {
    if (state.phase !== 'open') { setHover(null); return; }
    setHover(pickItem(x, y));
  }

  function addWish(item) {
    if (!item || !item.category || item.collected) return;
    var p = state.progress[item.category];
    if (!p) return;
    item.collected = true;
    p.done = Math.min(p.total, p.done + 1);
    state.wishCount = Math.min(state.totalWishes, state.wishCount + 1);
    if (p.done >= p.total) {
      if (WISH_MILESTONE[item.category]) showToast(WISH_MILESTONE[item.category], 3300);
      if (Audio) Audio.sfxMilestone();
    }
    updateWishUI();
    if (state.wishCount >= state.totalWishes && !state.finaleScheduled && !state.finale) {
      state.finaleScheduled = true;
      updateWishUI();
      if (state.finaleTimer) clearTimeout(state.finaleTimer);
      state.finaleTimer = window.setTimeout(unlockFinale, 900);
    }
  }

  function unlockFinale() {
    state.finaleTimer = 0;
    if (state.finale) return;
    state.finale = true;
    state.finaleScheduled = true;
    state.finaleT = 0;
    state.complete = true;
    if (auroraRoot) auroraRoot.visible = true;
    santaFlight.active = false;
    santaFlight.elapsed = 0;
    santaFlight.nextDir = 1;
    santaFlight.nextAt = 6.4;
    santaFlight.laughed = false;
    if (santaRoot) santaRoot.visible = false;
    updateWishUI();
    showToast('心愿圆满，圣诞树完全体已解锁 ✨', 3600);
    setTipVisible(false);
    if (Audio) Audio.sfxFinale();
    orbit.targetZoom = clamp(orbit.targetZoom * 1.075, 0.78, 1.24);
    orbit.lastInput = visualTime;
    if (skyFX) skyFX.startFinale();

    starRoot.updateWorldMatrix(true, false);
    var sp = starRoot.getWorldPosition(new THREE.Vector3());
    var palette = [
      new THREE.Color('#ffd27a'), new THREE.Color('#ffffff'), new THREE.Color('#ff9ed0'),
      new THREE.Color('#9be9ff'), new THREE.Color('#d8b4ff')
    ];
    emitBurst(sp, palette, 190, 6.2, { life: 1.25, upward: 0.55, spread: 1.05 });
    for (var k = 0; k < 7; k++) {
      var t = 0.2 + k * 0.11;
      var a = k * 2.2 + 0.35;
      var r = coneR(t) * 0.9;
      var y = TREE.topY - t * TREE.height;
      emitBurst(new THREE.Vector3(Math.cos(a) * r, y, Math.sin(a) * r), palette, 26, 2.6, { life: 1.0, upward: 0.45 });
    }
    for (var g = 0; g < 8; g++) {
      var ga = g / 8 * TAU;
      emitBurst(new THREE.Vector3(Math.cos(ga) * 2.8, 0.25, Math.sin(ga) * 2.8), palette, 20, 2.0, { life: 1.0, upward: 1.1 });
    }
    triggerRipple(0, 0, '#ffd27a', 11.5, 2.4, 0);
    triggerRipple(0, 0, '#ff9ed0', 9.5, 2.2, 0.22);
    triggerRipple(0, 0, '#9be9ff', 8.2, 2.0, 0.44);
    // Everyone joins the finale: every decoration now carries the vivid
    // iridescent shimmer that completed items had earned one by one.
    for (var t = 0; t < items.length; t++) items[t].touched = true;
    if (starItem) { starItem.pop = 0.0001; starItem.spinVel = 2.2; }
    for (var l = 0; l < lanterns.length; l++) lanterns[l].pop = Math.max(lanterns[l].pop, 0.0001 + l * 0.045);
  }

  function interact(item) {
    if (!item || state.phase !== 'open') return;
    item.touched = true;
    var pos = itemWorldPos(item).clone();
    if (item.type === 'star') {
      item.pop = 0.0001;
      item.spinVel = 1.3;
      emitBurst(pos, [new THREE.Color('#ffd27a'), new THREE.Color('#fff4d6'), new THREE.Color('#ff9ed0'), new THREE.Color('#9be9ff')], 92, 5.0, { life: 1.0, upward: 0.25 });
      triggerRipple(0, 0, '#ffd27a', 8.5, 1.7, 0);
      triggerRipple(0, 0, '#9ce9ff', 6.5, 1.5, 0.2);
      if (Audio) Audio.sfxStar();
    } else if (item.type === 'ornament') {
      item.pop = 0.0001;
      item.spinVel = (Math.random() < 0.5 ? -1 : 1) * (4.2 + Math.random() * 2.2);
      if (item.special) {
        emitBurst(pos, item.burstColors, 40, 3.1, { life: 0.85, upward: 0.36, spread: 0.95 });
      } else {
        emitBurst(pos, [item.palette.burstColor, new THREE.Color('#fff1d0'), new THREE.Color('#ffd27a')], 24, 2.6, { life: 0.7, upward: 0.3, spread: 0.9 });
      }
      if (Audio) Audio.sfxOrnament(item.sfxMidi);
    } else if (item.type === 'lantern') {
      item.pop = 0.0001;
      if (!item.unlocked) {
        item.unlocked = true;
        item.lit = Math.max(item.lit, 0.0001);
        emitBurst(pos, item.burstColors, 42, 3.2, { life: 0.95, upward: 0.38, spread: 0.95 });
        triggerRipple(pos.x, pos.z, '#ffe3a8', 2.7, 1.0, 0);
        if (skyFX) skyFX.meteorShower(12, { spread: 1.35, colors: ['#ffe5ab', '#ffffff', item.glowCss, '#ffa3cb', '#a8ecff'] });
        if (Audio) Audio.sfxLantern(item.index);
      } else {
        emitBurst(pos, item.burstColors, 14, 2.2, { life: 0.6, upward: 0.35 });
        if (skyFX) skyFX.meteorShower(3, { spread: 0.8 });
        if (Audio) Audio.sfxOrnament(item.sfxMidi);
      }
    } else if (item.type === 'flock') {
      item.pop = 0.0001;
      item.spinVel = (Math.random() < 0.5 ? -1 : 1) * (5 + Math.random() * 3);
      emitBurst(pos, [item.burstColor, new THREE.Color('#ffffff'), new THREE.Color('#a9ecff')], 30, 2.9, { life: 0.8, upward: 0.22, spread: 1.0 });
      if (Audio) Audio.sfxSnowflake();
    } else if (item.type === 'gift') {
      item.pop = 0.0001;
      if (!item.unlocked) {
        item.unlocked = true;
        emitBurst(pos, item.burstColors, 54, 3.6, { life: 0.9, upward: 0.6, spread: 1.0 });
        triggerRipple(pos.x, pos.z, '#ffd27a', 3.0, 1.0, 0);
        if (Audio) Audio.sfxGift(item.variant);
        showToast(item.toast, 3300);
      } else {
        emitBurst(pos, item.burstColors, 18, 2.5, { life: 0.7, upward: 0.65, spread: 0.9 });
        triggerRipple(pos.x, pos.z, '#ffd27a', 2.2, 0.85, 0);
        if (Audio) Audio.sfxGift(item.variant);
      }
    }
    addWish(item);
  }

  function expandTree(source) {
    if (state.phase !== 'closed') return;
    state.phase = 'opening';
    state.openT = 0;
    setHover(null);
    setCameraPulse(false);
    if (els.openBtn) els.openBtn.classList.add('is-hidden');
    setTip('让它慢慢绽放…');

    orbit.targetZoom = clamp(orbit.targetZoom * 1.022, 0.74, 1.18);
    orbit.lastInput = visualTime;

    if (source === 'gesture') showToast('手势识别成功，圣诞树为你绽放 ✨', 3000);
    else showToast('圣诞树绽放啦，点击闪光的部分收集心愿吧 ✨', 3400);

    if (Audio) {
      Audio.toFestive();
      Audio.sfxExpand();
    }

    // celebratory burst along the tree
    var starPos = new THREE.Vector3(0, TREE.starY + 0.1, 0);
    starRoot.updateWorldMatrix(true, false);
    starRoot.getWorldPosition(starPos);
    var gold = new THREE.Color('#ffd27a'), mint = new THREE.Color('#9be9c8'), pink = new THREE.Color('#ff9ed0'), cyan = new THREE.Color('#92e7ff'), white = new THREE.Color('#fff5de');
    emitBurst(starPos, [gold, white, pink, cyan], 78, 3.6, { life: 1.0, upward: 0.25 });
    for (var k = 0; k < 6; k++) {
      var t = 0.25 + k * 0.12;
      var a = k * 2.1 + 0.6;
      var r = coneR(t) * 0.82;
      var y = TREE.topY - t * TREE.height;
      emitBurst(new THREE.Vector3(Math.cos(a) * r, y, Math.sin(a) * r), [mint, gold, cyan, pink], 20, 2.1, { life: 0.9, upward: 0.4 });
    }
    for (var g = 0; g < 5; g++) {
      var ga = g / 5 * TAU;
      emitBurst(new THREE.Vector3(Math.cos(ga) * 2.7, 0.2, Math.sin(ga) * 2.7), [gold, white, pink], 16, 1.7, { life: 0.9, upward: 0.9 });
    }
    triggerRipple(0, 0, '#ffd27a', 9.2, 1.9, 0);
    triggerRipple(0, 0, '#9ce9ff', 7.2, 1.7, 0.28);

    // Stop all camera work before the big animation starts so no inference
    // or video processing can fight with the expansion frames.
    if (cam.active || cam.starting || cam.panelOpen) stopCamera(true);
    if (onboardingTimer) { clearTimeout(onboardingTimer); onboardingTimer = 0; }
  }

  function finishOpening() {
    state.phase = 'open';
    state.openT = 1;
    if (els.wishPanel) els.wishPanel.classList.add('is-visible');
    updateWishUI();
    setTipVisible(false);
    if (els.openBtn) els.openBtn.classList.add('is-hidden');
  }

  /* ================================================================== */
  /*  Camera hand tracking                                               */
  /* ================================================================== */
  var cam = {
    active: false, starting: false, panelOpen: false, session: 0,
    stream: null, timer: 0, loopToken: 0, lastT: 0, smoothOpen: 0, hold: 0,
    lastBadge: '', lastMeter: -1, lastDetected: null, rawOpen: 0, peaks: 0, present: false,
    engine: 'fallback', lowFpsCount: 0   // fallback (offline, built-in) | mediapipe (optional enhanced model)
  };
  var mp = { loading: false, landmarker: null, errorCount: 0 };
  var MP_VERSION = '0.10.14';
  var MP_MODULE_URL = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@' + MP_VERSION + '/vision_bundle.mjs';
  var MP_WASM_URL = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@' + MP_VERSION + '/wasm';
  var MP_MODEL_URL = 'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task';
  var camWork = null;
  var camCtx = null;
  var camMasks = null;

  var HAND_W = 160, HAND_H = 120;

  function ensureCamBuffers() {
    if (camWork) return;
    camWork = document.createElement('canvas');
    camWork.width = HAND_W;
    camWork.height = HAND_H;
    camCtx = camWork.getContext('2d', { willReadFrequently: true });
    camMasks = {
      mask: new Uint8Array(HAND_W * HAND_H),
      smooth: new Uint8Array(HAND_W * HAND_H),
      labels: new Int32Array(HAND_W * HAND_H),
      stack: new Int32Array(HAND_W * HAND_H),
      comp: new Uint8Array(HAND_W * HAND_H),
      dist: new Float32Array(HAND_W * HAND_H)
    };
  }

  function cameraSupported() {
    return !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia);
  }

  function cameraErrorMessage(err) {
    var name = err && err.name ? err.name : '';
    if (name === 'NotAllowedError' || name === 'SecurityError' || name === 'PermissionDeniedError') {
      return '摄像头权限未开启。你仍然可以直接点击圣诞树，让它绽放。';
    }
    if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
      return '没有找到可用的摄像头。你可以直接点击圣诞树来展开它。';
    }
    if (name === 'NotReadableError' || name === 'TrackStartError') {
      return '摄像头正被其他程序占用，请关闭后重试。也可以直接点击圣诞树。';
    }
    if (!window.isSecureContext) {
      return '当前打开方式不允许使用摄像头（需要 HTTPS 或 localhost）。你仍然可以点击圣诞树展开。';
    }
    return '摄像头启动失败。你仍然可以直接点击圣诞树，让它绽放。';
  }

  /* Optional enhanced recognition:
   * MediaPipe's hand landmark model is fetched from a CDN the first time the
   * camera is used. It makes recognition much more robust in real rooms.
   * If the network is slow/unavailable the built-in detector above keeps
   * working, so the gesture feature never depends on a third-party request. */
  function mediaPipeAllowed() {
    if (navigator.onLine === false) return false;
    var c = navigator.connection;
    if (c && (c.saveData || /(^|-)2g$/.test(c.effectiveType || ''))) return false;
    return true;
  }

  function ensureMediaPipe() {
    if (mp.landmarker || mp.loading) return;
    if (!mediaPipeAllowed()) return;
    // The enhanced model is optional: keep it off on constrained phones or
    // when the 3D scene is already struggling, so gesture preview stays fluid.
    var cores = navigator.hardwareConcurrency || 0;
    var memory = navigator.deviceMemory || 0;
    if (MOBILE && ((memory && memory < 4) || (cores && cores < 4))) return;
    if (perfState.drops > 0) return;
    mp.loading = true;
    // Dynamic import keeps the single-file build free of a mandatory CDN script.
    import(MP_MODULE_URL).then(function (vision) {
      return vision.FilesetResolver.forVisionTasks(MP_WASM_URL).then(function (fileset) {
        var options = {
          baseOptions: { modelAssetPath: MP_MODEL_URL, delegate: 'GPU' },
          runningMode: 'VIDEO',
          numHands: 1
        };
        return vision.HandLandmarker.createFromOptions(fileset, options).catch(function () {
          options.baseOptions.delegate = 'CPU';
          return vision.HandLandmarker.createFromOptions(fileset, options);
        });
      });
    }).then(function (landmarker) {
      mp.loading = false;
      mp.landmarker = landmarker;
      mp.errorCount = 0;
      if (cam.active && cam.stream) {
        cam.engine = 'mediapipe';
        startDetectionLoop();
      }
    }).catch(function () {
      mp.loading = false; // stay with the local detector
    });
  }

  function landmarkDist(a, b) {
    var dx = a.x - b.x, dy = a.y - b.y;
    return Math.sqrt(dx * dx + dy * dy);
  }

  function countExtendedFingers(lm) {
    var wrist = lm[0];
    var pairs = [[6, 8], [10, 12], [14, 16], [18, 20]]; // PIP -> TIP for index..pinky
    var count = 0;
    for (var i = 0; i < pairs.length; i++) {
      var pip = lm[pairs[i][0]], tip = lm[pairs[i][1]];
      if (landmarkDist(tip, wrist) > landmarkDist(pip, wrist) * 1.12) count++;
    }
    // thumb: compare the tip and the IP joint relative to the pinky MCP
    var thumbTip = landmarkDist(lm[4], lm[17]);
    var thumbIp = landmarkDist(lm[3], lm[17]);
    if (thumbTip > thumbIp * 1.12) count++;
    return count;
  }

  function setCameraPanel(open) {
    cam.panelOpen = !!open;
    if (els.cameraPanel) {
      els.cameraPanel.classList.toggle('is-open', cam.panelOpen);
      els.cameraPanel.setAttribute('aria-hidden', cam.panelOpen ? 'false' : 'true');
      if (cam.panelOpen) els.cameraPanel.removeAttribute('inert');
      else els.cameraPanel.setAttribute('inert', '');
    }
    if (!open && els.cameraBtn) {
      els.cameraBtn.classList.remove('is-active');
      els.cameraBtn.setAttribute('aria-pressed', 'false');
    }
    if (open && els.cameraBtn) {
      els.cameraBtn.classList.add('is-active');
      els.cameraBtn.setAttribute('aria-pressed', 'true');
    }
  }

  function resetCameraPanel() {
    if (!els.cameraPanel) return;
    els.cameraPanel.classList.remove('is-live', 'is-error', 'is-detected', 'is-opening');
    els.cameraPanel.classList.remove('is-open');
    els.cameraPanel.setAttribute('aria-hidden', 'true');
    els.cameraPanel.setAttribute('inert', '');
    if (els.cameraWait) els.cameraWait.textContent = '正在唤醒镜头…';
    if (els.cameraBadge) els.cameraBadge.textContent = '把手掌放进来';
    if (els.cameraMeterFill) els.cameraMeterFill.style.width = '0%';
  }

  function stopCamera(preserveMomentum) {
    cam.session++;
    cam.loopToken++;
    if (cam.timer) { clearTimeout(cam.timer); cam.timer = 0; }
    if (cam.autoStopTimer) { clearTimeout(cam.autoStopTimer); cam.autoStopTimer = 0; }
    if (cam.stream) {
      var tracks = cam.stream.getTracks();
      for (var i = 0; i < tracks.length; i++) {
        try { tracks[i].stop(); } catch (e) { /* noop */ }
      }
      cam.stream = null;
    }
    if (els.cameraVideo) {
      try { els.cameraVideo.pause(); } catch (e) { /* noop */ }
      els.cameraVideo.srcObject = null;
    }
    cam.active = false;
    cam.starting = false;
    cam.panelOpen = false;
    cam.engine = 'fallback';
    cam.smoothOpen = 0;
    cam.hold = 0;
    cam.rawOpen = 0;
    cam.present = false;
    cam.lastBadge = '';
    cam.lastMeter = -1;
    cam.lastDetected = null;
    cam.lowFpsCount = 0;
    if (els.cameraBtn) {
      els.cameraBtn.classList.remove('is-active');
      els.cameraBtn.setAttribute('aria-pressed', 'false');
    }
    if (preserveMomentum && els.cameraPanel) {
      // Hand-off to the bloom animation: hide the blur-heavy panel at once so
      // no compositing work competes with the first expansion frames.
      els.cameraPanel.classList.add('is-instant');
      window.setTimeout(function () {
        if (els.cameraPanel) els.cameraPanel.classList.remove('is-instant');
      }, 140);
    }
    resetCameraPanel();
    if (!preserveMomentum) state.gesturePull = 0;
  }

  async function startCamera() {
    if (state.phase !== 'closed') {
      showToast('圣诞树已经绽放啦，轻点挂饰和雪花继续互动吧 ✨');
      return;
    }
    if (cam.active || cam.starting) return;
    if (!cameraSupported()) {
      showToast('当前浏览器无法调用摄像头，直接点击圣诞树也能展开 ✨', 3600);
      return;
    }
    setCameraPulse(false);
    var session = ++cam.session;
    cam.starting = true;
    cam.panelOpen = true;
    setCameraPanel(true);
    if (els.cameraPanel) {
      els.cameraPanel.classList.remove('is-error', 'is-detected', 'is-opening');
      els.cameraPanel.classList.remove('is-live');
    }
    if (els.cameraWait) els.cameraWait.textContent = '正在唤醒镜头…';
    if (els.cameraBadge) els.cameraBadge.textContent = '把手掌放进来';
    if (els.cameraMeterFill) els.cameraMeterFill.style.width = '0%';

    if (Audio) Audio.resume();

    var stream = null;
    var constraints = {
      audio: false,
      video: {
        facingMode: 'user',
        width: { ideal: 640 },
        height: { ideal: 480 },
        frameRate: { ideal: 24, max: 30 }
      }
    };
    try {
      try {
        stream = await navigator.mediaDevices.getUserMedia(constraints);
      } catch (err) {
        if (err && (err.name === 'OverconstrainedError' || err.name === 'TypeError')) {
          stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: true });
        } else {
          throw err;
        }
      }
    } catch (err) {
      if (session !== cam.session) return;
      cam.starting = false;
      cam.active = false;
      if (els.cameraPanel) {
        els.cameraPanel.classList.remove('is-live', 'is-detected', 'is-opening');
        els.cameraPanel.classList.add('is-error');
      }
      if (els.cameraBtn) {
        els.cameraBtn.classList.remove('is-active');
        els.cameraBtn.setAttribute('aria-pressed', 'false');
      }
      if (els.cameraWait) els.cameraWait.textContent = cameraErrorMessage(err);
      if (els.cameraBadge) els.cameraBadge.textContent = '摄像头不可用';
      return;
    }

    if (session !== cam.session || state.phase !== 'closed') {
      // panel closed while waiting for permission
      var stale = stream.getTracks();
      for (var si = 0; si < stale.length; si++) { try { stale[si].stop(); } catch (e) { /* noop */ } }
      return;
    }

    cam.starting = false;
    cam.active = true;
    cam.stream = stream;
    cam.engine = mp.landmarker ? 'mediapipe' : 'fallback';
    cam.smoothOpen = 0;
    cam.hold = 0;
    cam.lastT = performance.now();
    cam.lastDetected = null;
    cam.lastBadge = '';
    cam.lastMeter = -1;
    if (els.cameraVideo) {
      els.cameraVideo.srcObject = stream;
      try {
        var p = els.cameraVideo.play();
        if (p && p.catch) p.catch(function () {});
      } catch (e) { /* noop */ }
    }
    if (els.cameraPanel) {
      els.cameraPanel.classList.remove('is-error', 'is-detected', 'is-opening');
      els.cameraPanel.classList.add('is-live');
    }
    if (els.cameraWait) els.cameraWait.textContent = '正在唤醒镜头…';

    if (cam.timer) { clearTimeout(cam.timer); cam.timer = 0; }
    startDetectionLoop();
    ensureMediaPipe();
  }

  function toggleCamera() {
    if (cam.active || cam.starting || cam.panelOpen) {
      stopCamera();
      return;
    }
    startCamera();
  }

  /* --- skin segmentation & finger peak analysis --- */
  function analyzePixels(data, W, H, masks) {
    var n = W * H;
    var mask = masks.mask, smooth = masks.smooth, labels = masks.labels, stack = masks.stack, comp = masks.comp, dist = masks.dist;

    for (var i = 0, p = 0; i < n; i++, p += 4) {
      var r = data[p], g = data[p + 1], b = data[p + 2];
      var y = 0.299 * r + 0.587 * g + 0.114 * b;
      var cb = 128 - 0.168736 * r - 0.331264 * g + 0.5 * b;
      var cr = 128 + 0.5 * r - 0.418688 * g - 0.081312 * b;
      var mx = Math.max(r, g, b), mn = Math.min(r, g, b);
      var isSkin = 0;
      if (y > 32 && y < 250 && cb >= 72 && cb <= 137 && cr >= 130 && cr <= 184 &&
          r > g * 0.90 && r > b * 1.04 && mx - mn > 10) {
        isSkin = 1;
      }
      mask[i] = isSkin;
    }

    // 3x3 majority filter removes isolated speckles and fills tiny holes.
    for (var yy = 0; yy < H; yy++) {
      var row = yy * W;
      for (var xx = 0; xx < W; xx++) {
        var idx = row + xx, c = 0;
        for (var dy = -1; dy <= 1; dy++) {
          var y2 = yy + dy;
          if (y2 < 0 || y2 >= H) continue;
          for (var dx = -1; dx <= 1; dx++) {
            var x2 = xx + dx;
            if (x2 < 0 || x2 >= W) continue;
            c += mask[y2 * W + x2];
          }
        }
        smooth[idx] = c >= 5 ? 1 : 0;
      }
    }

    labels.fill(-1);
    var label = 0;
    var bestLabel = -1;
    var bestScore = 0;
    var bestArea = 0;
    var minArea = n * 0.010;
    var maxArea = n * 0.58;
    var cx0 = W * 0.5, cy0 = H * 0.5;
    var halfDiag = Math.sqrt(cx0 * cx0 + cy0 * cy0);

    for (var start = 0; start < n; start++) {
      if (!smooth[start] || labels[start] !== -1) continue;
      var top = 0;
      stack[top++] = start;
      labels[start] = label;
      var count = 0, sumX = 0, sumY = 0;
      while (top > 0) {
        var q = stack[--top];
        var qx = q % W, qy = (q / W) | 0;
        count++; sumX += qx; sumY += qy;
        if (qx > 0 && smooth[q - 1] && labels[q - 1] === -1) { labels[q - 1] = label; stack[top++] = q - 1; }
        if (qx < W - 1 && smooth[q + 1] && labels[q + 1] === -1) { labels[q + 1] = label; stack[top++] = q + 1; }
        if (qy > 0 && smooth[q - W] && labels[q - W] === -1) { labels[q - W] = label; stack[top++] = q - W; }
        if (qy < H - 1 && smooth[q + W] && labels[q + W] === -1) { labels[q + W] = label; stack[top++] = q + W; }
      }
      if (count >= minArea) {
        var ccx = sumX / count, ccy = sumY / count;
        var cd = Math.sqrt((ccx - cx0) * (ccx - cx0) + (ccy - cy0) * (ccy - cy0)) / halfDiag;
        var score = count * (1.0 - 0.34 * Math.min(1, cd));
        if (score > bestScore) {
          bestScore = score;
          bestLabel = label;
          bestArea = count;
        }
      }
      label++;
    }

    var result = { present: false, raw: 0, peaks: 0, ratio: 0, area: 0, reason: 'none' };
    if (bestLabel < 0 || bestArea > maxArea) return result;

    for (var ci = 0; ci < n; ci++) comp[ci] = labels[ci] === bestLabel ? 1 : 0;

    // Distance transform (chamfer 3-4) to find the thickest point: the palm.
    for (var di = 0; di < n; di++) dist[di] = comp[di] ? 10000 : 0;
    for (var y3 = 0; y3 < H; y3++) {
      for (var x3 = 0; x3 < W; x3++) {
        var i3 = y3 * W + x3;
        if (!comp[i3]) continue;
        var d3 = dist[i3];
        if (x3 > 0) d3 = Math.min(d3, dist[i3 - 1] + 1);
        if (y3 > 0) {
          d3 = Math.min(d3, dist[i3 - W] + 1);
          if (x3 > 0) d3 = Math.min(d3, dist[i3 - W - 1] + 1.4142);
          if (x3 < W - 1) d3 = Math.min(d3, dist[i3 - W + 1] + 1.4142);
        }
        dist[i3] = d3;
      }
    }
    for (var y4 = H - 1; y4 >= 0; y4--) {
      for (var x4 = W - 1; x4 >= 0; x4--) {
        var i4 = y4 * W + x4;
        if (!comp[i4]) continue;
        var d4 = dist[i4];
        if (x4 < W - 1) d4 = Math.min(d4, dist[i4 + 1] + 1);
        if (y4 < H - 1) {
          d4 = Math.min(d4, dist[i4 + W] + 1);
          if (x4 < W - 1) d4 = Math.min(d4, dist[i4 + W + 1] + 1.4142);
          if (x4 > 0) d4 = Math.min(d4, dist[i4 + W - 1] + 1.4142);
        }
        dist[i4] = d4;
      }
    }

    var maxDist = 0, palmX = 0, palmY = 0;
    for (var pi = 0; pi < n; pi++) {
      if (dist[pi] > maxDist) { maxDist = dist[pi]; palmX = pi % W; palmY = (pi / W) | 0; }
    }
    if (maxDist < 5.2) return result;

    // Radial profile from the palm centre.
    var RAYS = 72;
    var profile = new Float32Array(RAYS);
    var maxRay = Math.min(HAND_H * 1.3, maxDist * 3.3);
    for (var a = 0; a < RAYS; a++) {
      var ang = (a / RAYS) * TAU;
      var dxr = Math.cos(ang), dyr = Math.sin(ang);
      var len = 0;
      for (var rr = 1; rr <= maxRay; rr += 1) {
        var sx = Math.round(palmX + dxr * rr);
        var sy = Math.round(palmY + dyr * rr);
        if (sx < 0 || sy < 0 || sx >= W || sy >= H) break;
        if (!comp[sy * W + sx]) {
          // allow a one-pixel gap so thin finger joints do not break the ray
          var sx2 = Math.round(palmX + dxr * (rr + 1));
          var sy2 = Math.round(palmY + dyr * (rr + 1));
          var gapOk = sx2 >= 0 && sy2 >= 0 && sx2 < W && sy2 < H && comp[sy2 * W + sx2];
          if (!gapOk) break;
        }
        len = rr;
      }
      profile[a] = len;
    }
    // circular smoothing
    var smoothProfile = new Float32Array(RAYS);
    for (var sa = 0; sa < RAYS; sa++) {
      var prev = profile[(sa + RAYS - 1) % RAYS];
      var cur = profile[sa];
      var next = profile[(sa + 1) % RAYS];
      smoothProfile[sa] = prev * 0.25 + cur * 0.5 + next * 0.25;
    }

    var sum = 0, maxP = 0;
    for (var sp = 0; sp < RAYS; sp++) {
      sum += smoothProfile[sp];
      if (smoothProfile[sp] > maxP) maxP = smoothProfile[sp];
    }
    var mean = sum / RAYS;
    var variance = 0;
    for (var sv = 0; sv < RAYS; sv++) {
      var dv = smoothProfile[sv] - mean;
      variance += dv * dv;
    }
    var std = Math.sqrt(variance / RAYS);
    var ratio = maxP / maxDist;

    var peaks = 0;
    for (var pk = 0; pk < RAYS; pk++) {
      var val = smoothProfile[pk];
      if (val < maxDist * 1.38) continue;
      var isPeak = true;
      for (var off = -2; off <= 2; off++) {
        if (off === 0) continue;
        if (smoothProfile[(pk + off + RAYS) % RAYS] > val) { isPeak = false; break; }
      }
      if (!isPeak) continue;
      var left = smoothProfile[(pk - 3 + RAYS) % RAYS];
      var right = smoothProfile[(pk + 3) % RAYS];
      // prominence relative to the surrounding valleys
      if (val - Math.max(left, right) > maxDist * 0.16) peaks++;
    }

    var peakScore = clamp((peaks - 1) / 2.4, 0, 1);
    var lengthScore = clamp((ratio - 1.28) / 0.5, 0, 1);
    var raw = clamp(peakScore * 0.72 + lengthScore * 0.28, 0, 1);

    result.present = true;
    result.area = bestArea;
    result.peaks = peaks;
    result.ratio = ratio;
    result.raw = raw;
    result.rawPeaks = peaks;
    return result;
  }

  var HOLD_TIME = 0.38;

  function applyHandSample(raw, present, peaks, dt, smoothing) {
    cam.rawOpen = clamp(raw, 0, 1);
    cam.present = !!present;
    cam.peaks = peaks || 0;
    var k = present ? (smoothing || 0.42) : Math.min(0.26, smoothing || 0.22);
    cam.smoothOpen += (cam.rawOpen - cam.smoothOpen) * k;

    var isOpen = cam.smoothOpen > 0.64;
    if (isOpen) cam.hold = Math.min(1.25, cam.hold + dt);
    else cam.hold = Math.max(0, cam.hold - dt * 1.9);

    // UI feedback
    var badge = '把手掌放进来';
    if (present) {
      if (isOpen) badge = '保持张开，正在为你绽放…';
      else if (cam.peaks >= 2 || cam.smoothOpen > 0.45) badge = '再张开一点';
      else badge = '五指张开并对准镜头';
    }
    var detected = !!(present && cam.smoothOpen > 0.35);
    if (els.cameraPanel) {
      els.cameraPanel.classList.toggle('is-detected', detected);
      els.cameraPanel.classList.toggle('is-opening', isOpen);
    }
    if (badge !== cam.lastBadge && els.cameraBadge) {
      els.cameraBadge.textContent = badge;
      cam.lastBadge = badge;
    }
    var meter = Math.round(clamp(cam.hold / HOLD_TIME, 0, 1) * 100);
    if (meter !== cam.lastMeter && els.cameraMeterFill) {
      els.cameraMeterFill.style.width = meter + '%';
      cam.lastMeter = meter;
    }

    if (cam.hold >= HOLD_TIME && state.phase === 'closed') {
      cam.hold = 0;
      cam.smoothOpen = 0;
      if (cam.timer) { clearTimeout(cam.timer); cam.timer = 0; }
      expandTree('gesture');
    }
  }

  function detectionBasePeriod() {
    var base = cam.engine === 'mediapipe' ? 150 : 96;
    // When the scene is already below a comfortable frame rate, sample the
    // camera less often. The 3D preview is driven by a spring, so it stays
    // fluid while detection gently catches up.
    if (perfState.fps > 0 && perfState.fps < 46) base += 55;
    if (perfState.fps > 0 && perfState.fps < 32) base += 70;
    return base;
  }

  function detectionTick(token) {
    if (!cam.active || token !== cam.loopToken) return;
    var t0 = performance.now();
    detectFrame();
    if (!cam.active || token !== cam.loopToken) return;
    var cost = performance.now() - t0;
    var wait = Math.max(30, detectionBasePeriod() - cost);
    cam.timer = window.setTimeout(function () {
      cam.timer = 0;
      detectionTick(token);
    }, wait);
  }

  function startDetectionLoop() {
    cam.loopToken++;
    if (cam.timer) { clearTimeout(cam.timer); cam.timer = 0; }
    cam.lastT = performance.now();
    var token = cam.loopToken;
    cam.timer = window.setTimeout(function () {
      cam.timer = 0;
      detectionTick(token);
    }, 50);
  }

  function detectFrame() {
    if (!cam.active || !cam.stream) return;
    var video = els.cameraVideo;
    if (!video || video.readyState < 2 || !video.videoWidth || !video.videoHeight) return;
    var now = performance.now();
    var dt = Math.min(0.35, Math.max(0.02, (now - cam.lastT) / 1000));
    cam.lastT = now;

    /* Preferred path: MediaPipe hand landmarks (when the optional model loaded) */
    if (cam.engine === 'mediapipe' && mp.landmarker) {
      try {
        var out = mp.landmarker.detectForVideo(video, now);
        var lm = out && out.landmarks && out.landmarks.length ? out.landmarks[0] : null;
        var present = false, raw = 0, ext = 0;
        if (lm && lm.length >= 21) {
          var palmSize = landmarkDist(lm[0], lm[9]);
          var conf = out.handedness && out.handedness[0] && out.handedness[0][0] ? out.handedness[0][0].score : 1;
          if (palmSize > 0.045 && conf > 0.4) {
            present = true;
            ext = countExtendedFingers(lm);
            raw = clamp((ext - 2) / 2, 0, 1);
          }
        }
        mp.errorCount = 0;
        applyHandSample(raw, present, ext, dt, 0.55);
      } catch (err) {
        mp.errorCount++;
        if (mp.errorCount > 6) {
          cam.engine = 'fallback';
          cam.smoothOpen = 0;
          cam.hold = 0;
        }
      }
      return;
    }

    /* Offline fallback: lightweight skin-tone + finger-peak analysis */
    ensureCamBuffers();
    var vw = video.videoWidth, vh = video.videoHeight;
    var targetAspect = HAND_W / HAND_H;
    var srcAspect = vw / vh;
    var sw, sh, sx, sy;
    if (srcAspect > targetAspect) {
      sh = vh; sw = vh * targetAspect; sx = (vw - sw) / 2; sy = 0;
    } else {
      sw = vw; sh = vw / targetAspect; sx = 0; sy = (vh - sh) / 2;
    }
    try {
      camCtx.drawImage(video, sx, sy, sw, sh, 0, 0, HAND_W, HAND_H);
      var img = camCtx.getImageData(0, 0, HAND_W, HAND_H);
      var res = analyzePixels(img.data, HAND_W, HAND_H, camMasks);
    } catch (e) {
      return;
    }
    applyHandSample(res.present ? res.raw : 0, res.present, res.peaks, dt, res.present ? 0.42 : 0.22);
  }

  /* ================================================================== */
  /*  Cover snow & onboarding                                            */
  /* ================================================================== */
  var onboardingTimer = 0;

  function makeCoverSnow() {
    if (!els.coverSnow) return;
    var frag = document.createDocumentFragment();
    var count = 28;
    for (var i = 0; i < count; i++) {
      var s = document.createElement('i');
      var size = 1.5 + Math.random() * 3.5;
      s.style.setProperty('--x', (Math.random() * 100).toFixed(2) + '%');
      s.style.setProperty('--size', size.toFixed(1) + 'px');
      s.style.setProperty('--duration', (8 + Math.random() * 10).toFixed(1) + 's');
      s.style.setProperty('--delay', (-Math.random() * 14).toFixed(1) + 's');
      s.style.setProperty('--drift', ((Math.random() - 0.5) * 140).toFixed(0) + 'px');
      if (Math.random() < 0.25) s.style.filter = 'blur(0.7px)';
      frag.appendChild(s);
    }
    els.coverSnow.appendChild(frag);
  }

  /* ================================================================== */
  /*  Sizing & camera orbit                                              */
  /* ================================================================== */
  function resize() {
    if (!renderer) return;
    var w = Math.max(1, window.innerWidth);
    var h = Math.max(1, window.innerHeight);
    var aspect = w / h;
    var fov = aspect < 0.7 ? 52 : (aspect < 1.05 ? 48 : 42);
    if (h < 430) fov = Math.max(fov, 46);
    camera.aspect = aspect;
    camera.fov = fov;
    camera.updateProjectionMatrix();

    var tan = Math.tan(THREE.MathUtils.degToRad(fov * 0.5));
    var fit = Math.max(14.1, 3.9 / (tan * aspect) + 0.5);
    if (h < 540) fit = Math.max(fit, 15.6);
    orbit.fitR = fit;
    orbit.target.y = h < 540 ? 3.65 : 3.55;

    renderer.setPixelRatio(currentDpr);
    renderer.setSize(w, h, false);
    shared.uPointScale.value = renderer.domElement.height / (2 * tan);
    if (skyFX && (w !== skyCssW || h !== skyCssH)) {
      skyCssW = w; skyCssH = h;
      skyFX.resize(w, h);
    }
    if (!state.started) {
      // the cover is allowed to have a slightly farther camera
    }
    camera.updateMatrixWorld();
  }

  var resizeRaf = 0;
  function queueResize() {
    if (resizeRaf) return;
    resizeRaf = window.requestAnimationFrame(function () {
      resizeRaf = 0;
      resize();
      if (scene && camera) renderer.render(scene, camera);
    });
  }

  function applyDragRotation(dx, dy) {
    orbit.targetTheta -= dx * 0.0052;
    orbit.targetPhi = clamp(orbit.targetPhi - dy * 0.0031, 0.96, 1.64);
    orbit.lastInput = visualTime;
  }

  function onPointerDown(e) {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    resumeAudio();
    if (els.canvas.setPointerCapture) {
      try { els.canvas.setPointerCapture(e.pointerId); } catch (err) { /* noop */ }
    }
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    orbit.lastInput = visualTime;
    if (pointers.size === 1) {
      dragInfo.active = true;
      dragInfo.startX = e.clientX;
      dragInfo.startY = e.clientY;
      dragInfo.moved = false;
      dragInfo.multi = false;
      dragInfo.startTime = performance.now();
      dragInfo.lastX = e.clientX;
      dragInfo.lastT = performance.now();
      orbit.dragVel = 0;
      document.body.classList.add('is-dragging');
    } else if (pointers.size === 2) {
      dragInfo.moved = true;
      dragInfo.multi = true;
      var pts = Array.from(pointers.values());
      pinchInfo.startDist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y) || 1;
      pinchInfo.startZoom = orbit.targetZoom;
      document.body.classList.remove('is-hovering');
      setHover(null);
    }
  }

  function onPointerMove(e) {
    pointerClient.x = e.clientX;
    pointerClient.y = e.clientY;
    pointerClient.inside = e.pointerType === 'mouse';
    if (!pointers.has(e.pointerId)) {
      if (e.pointerType === 'mouse' && !pointers.size) {
        if (state.phase === 'open') updateHover(e.clientX, e.clientY);
        else setHover(null);
      }
      return;
    }
    var p = pointers.get(e.pointerId);
    var dx = e.clientX - p.x;
    var dy = e.clientY - p.y;
    p.x = e.clientX;
    p.y = e.clientY;

    if (pointers.size === 1) {
      var totalDx = e.clientX - dragInfo.startX;
      var totalDy = e.clientY - dragInfo.startY;
      if (!dragInfo.moved && Math.hypot(totalDx, totalDy) > 6) {
        dragInfo.moved = true;
        setHover(null);
      }
      if (dragInfo.moved) {
        applyDragRotation(dx, dy);
        var now = performance.now();
        var dtms = Math.max(8, now - dragInfo.lastT);
        orbit.dragVel = clamp(-(dx / dtms) * 1000 * 0.0052, -2.6, 2.6);
        dragInfo.lastT = now;
      }
    } else if (pointers.size === 2) {
      var pts = Array.from(pointers.values());
      var dist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y) || 1;
      orbit.targetZoom = clamp(pinchInfo.startZoom * (pinchInfo.startDist / dist), 0.72, 1.28);
      orbit.lastInput = visualTime;
    }
  }

  function onPointerUp(e) {
    if (!pointers.has(e.pointerId)) return;
    pointers.delete(e.pointerId);
    if (els.canvas.releasePointerCapture) {
      try { els.canvas.releasePointerCapture(e.pointerId); } catch (err) { /* noop */ }
    }
    if (pointers.size === 1) {
      // continue as a drag with the remaining finger; never treat it as a tap
      var rem = Array.from(pointers.values())[0];
      dragInfo.moved = true;
      dragInfo.multi = true;
      dragInfo.startX = rem.x;
      dragInfo.startY = rem.y;
      return;
    }
    if (pointers.size > 0) return;

    dragInfo.active = false;
    document.body.classList.remove('is-dragging');

    var duration = performance.now() - dragInfo.startTime;
    if (!dragInfo.moved && !dragInfo.multi && duration < 900) {
      handleTap(e.clientX, e.clientY);
    } else if (!dragInfo.multi) {
      orbit.spin = clamp(orbit.dragVel * 0.72, -2.4, 2.4);
    }
    dragInfo.moved = false;
    dragInfo.multi = false;
  }

  function onPointerCancel(e) {
    if (!pointers.has(e.pointerId)) return;
    pointers.delete(e.pointerId);
    if (els.canvas.releasePointerCapture) {
      try { els.canvas.releasePointerCapture(e.pointerId); } catch (err) { /* noop */ }
    }
    if (pointers.size === 0) {
      dragInfo.active = false;
      dragInfo.moved = false;
      dragInfo.multi = false;
      document.body.classList.remove('is-dragging');
    }
  }

  function onPointerLeave(e) {
    if (e.pointerType !== 'mouse') return;
    pointerClient.inside = false;
    if (!pointers.size) setHover(null);
  }

  function onWheel(e) {
    e.preventDefault();
    orbit.targetZoom = clamp(orbit.targetZoom * Math.exp(e.deltaY * 0.0011), 0.72, 1.28);
    orbit.lastInput = visualTime;
    resumeAudio();
  }

  function handleTap(x, y) {
    if (!state.started) return;
    if (state.phase === 'closed') {
      expandTree('tap');
      return;
    }
    if (state.phase !== 'open') return;
    var item = pickItem(x, y);
    if (item) interact(item);
  }

  /* ================================================================== */
  /*  App flow & event wiring                                            */
  /* ================================================================== */
  function startExperience() {
    if (state.started) return;
    state.started = true;
    state.phase = 'closed';
    state.openT = 0;
    state.elapsed = 0;

    document.body.classList.remove('is-cover');
    document.body.classList.add('is-started');
    if (els.topbar) els.topbar.removeAttribute('inert');
    if (els.bottomUi) els.bottomUi.removeAttribute('inert');
    if (els.startBtn) els.startBtn.disabled = true;
    if (els.coverError) els.coverError.hidden = true;

    orbit.targetZoom = 1.0;
    orbit.lastInput = visualTime;
    setTip(COARSE ? '单指旋转 · 双指缩放' : '拖动旋转 · 滚轮缩放');
    setTipVisible(true);
    if (els.wishPanel) els.wishPanel.classList.remove('is-visible', 'is-finale');
    if (els.openBtn) els.openBtn.classList.remove('is-hidden');

    if (Audio) {
      var p = Audio.start();
      if (p && p.catch) p.catch(function () {});
    }

    window.setTimeout(function () {
      if (state.phase === 'closed') {
        setCameraPulse(true);
        showToast('试试右上角的「手势」：张开手掌，圣诞树会跟着你绽放 ✨', 4200);
      }
    }, 2600);

    onboardingTimer = window.setTimeout(function () {
      onboardingTimer = 0;
      if (state.phase === 'closed') setCameraPulse(true);
    }, 5200);
  }

  function finishOpeningOnce() {
    // called from update loop when openT reaches 1
    finishOpening();
  }

  function bindEvents() {
    if (els.startBtn) els.startBtn.addEventListener('click', startExperience);
    if (els.openBtn) els.openBtn.addEventListener('click', function () {
      resumeAudio();
      expandTree('tap');
    });
    if (els.soundBtn) els.soundBtn.addEventListener('click', function () {
      if (!state.started) return;
      state.muted = !state.muted;
      if (Audio) Audio.setMuted(state.muted);
      updateSoundUI();
      resumeAudio();
    });
    if (els.cameraBtn) els.cameraBtn.addEventListener('click', function () {
      resumeAudio();
      if (state.phase !== 'closed') {
        setCameraPulse(false);
        showToast('圣诞树已经绽放啦，轻点挂饰、雪花和礼物继续互动吧 ✨', 3000);
        return;
      }
      setCameraPulse(false);
      toggleCamera();
    });
    if (els.cameraClose) els.cameraClose.addEventListener('click', function () { stopCamera(); });
    if (els.fullBtn) els.fullBtn.addEventListener('click', function () {
      var root = document.documentElement;
      if (!document.fullscreenElement) {
        if (root.requestFullscreen) root.requestFullscreen().catch(function () { showToast('当前浏览器不支持全屏，不过横屏或竖屏都可以玩哦'); });
        else if (root.webkitRequestFullscreen) root.webkitRequestFullscreen();
        else showToast('当前浏览器不支持全屏，不过直接玩也很漂亮 ✨');
      } else if (document.exitFullscreen) {
        document.exitFullscreen().catch(function () {});
      } else if (document.webkitExitFullscreen) {
        document.webkitExitFullscreen();
      }
    });

    els.canvas.addEventListener('pointerdown', onPointerDown, { passive: true });
    els.canvas.addEventListener('pointermove', onPointerMove, { passive: true });
    els.canvas.addEventListener('pointerup', onPointerUp, { passive: true });
    els.canvas.addEventListener('pointercancel', onPointerCancel, { passive: true });
    els.canvas.addEventListener('pointerleave', onPointerLeave, { passive: true });
    els.canvas.addEventListener('pointerenter', function (e) {
      if (e.pointerType === 'mouse') { pointerClient.inside = true; pointerClient.x = e.clientX; pointerClient.y = e.clientY; }
    }, { passive: true });
    els.canvas.addEventListener('wheel', onWheel, { passive: false });
    els.canvas.addEventListener('contextmenu', function (e) { e.preventDefault(); });

    window.addEventListener('resize', queueResize);
    window.addEventListener('orientationchange', function () { window.setTimeout(queueResize, 220); });

    document.addEventListener('pointerdown', resumeAudio, { passive: true });
    document.addEventListener('visibilitychange', function () {
      if (document.hidden) {
        if (Audio) Audio.suspend();
        if (cam.active || cam.starting || cam.panelOpen) stopCamera();
        setHover(null);
      } else {
        if (Audio) Audio.resume();
        lastHoverCheck = visualTime;
      }
    });
    window.addEventListener('pagehide', function () {
      if (cam.active || cam.starting || cam.panelOpen) stopCamera();
      if (Audio) Audio.suspend();
    });
    window.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && cam.panelOpen) stopCamera();
    });
  }

  /* ================================================================== */
  /*  Update loop                                                        */
  /* ================================================================== */
  function updateBursts(dt) {
    var anyAlive = false;
    for (var i = 0; i < BURST_MAX; i++) {
      if (burstState.life[i] <= 0) continue;
      anyAlive = true;
      burstState.life[i] -= dt / burstState.maxLife[i];
      if (burstState.life[i] <= 0) {
        burstState.life[i] = 0;
        burstState.positions[i * 3] = 0;
        burstState.positions[i * 3 + 1] = -100;
        burstState.positions[i * 3 + 2] = 0;
        continue;
      }
      var drag = Math.exp(-1.25 * dt);
      var vx = burstState.velocities[i * 3] * drag;
      var vy = burstState.velocities[i * 3 + 1] * drag - 1.35 * dt;
      var vz = burstState.velocities[i * 3 + 2] * drag;
      burstState.velocities[i * 3] = vx;
      burstState.velocities[i * 3 + 1] = vy;
      burstState.velocities[i * 3 + 2] = vz;
      burstState.positions[i * 3] += vx * dt;
      burstState.positions[i * 3 + 1] += vy * dt;
      burstState.positions[i * 3 + 2] += vz * dt;
    }
    if (burstPoints) {
      var attrs = burstPoints.geometry.attributes;
      attrs.position.needsUpdate = true;
      attrs.aLife.needsUpdate = true;
      if (anyAlive) {
        attrs.aColor.needsUpdate = true;
        attrs.aSize.needsUpdate = true;
      }
    }
  }

  function updateRipples(dt) {
    for (var i = 0; i < ripples.length; i++) {
      var r = ripples[i];
      if (!r.active) continue;
      r.t += dt;
      if (r.t < 0) { r.mesh.visible = false; continue; }
      var k = r.t / r.dur;
      if (k >= 1) {
        r.active = false;
        r.mesh.visible = false;
        continue;
      }
      r.mesh.visible = true;
      var s = lerp(0.6, r.maxScale, easeOutCubic(k));
      r.mesh.scale.set(s, s, 1);
      r.mat.opacity = (1 - k) * (1 - k) * 0.4;
    }
  }

  function iridescentColor(time, phase, out, sat, light) {
    var h = (time * 0.045 + phase) % 1;
    if (h < 0) h += 1;
    out.setHSL(h, sat == null ? 0.72 : sat, light == null ? 0.74 : light);
    return out;
  }

  function updateGlints() {
    if (!glintPoints) return;
    if (state.phase !== 'open') {
      glintPoints.visible = false;
      return;
    }
    glintPoints.visible = true;
    var pa = glintGeo.attributes.position.array;
    var ca = glintGeo.attributes.aColor.array;
    var sa = glintGeo.attributes.aSize.array;
    var aa = glintGeo.attributes.aAlpha.array;
    var n = 0;
    var fin = state.finale ? shared.uFinale.value : 0;

    for (var i = 0; i < items.length; i++) {
      var it = items[i];
      if (!it.root.visible) continue;
      var m = it.root.matrixWorld.elements;
      var cx = m[12], cy = m[13], cz = m[14];
      if (it.type === 'star') cy += 0.2;
      if (it.type === 'gift') {
        if (it.token && it.token.visible) {
          var tm = it.token.matrixWorld.elements;
          cx = tm[12]; cy = tm[13]; cz = tm[14];
        } else {
          cy += it.height * 0.78 + 0.16;
        }
      }
      var seed = i * 1.618 + 0.7;
      var isTarget = !!it.category;
      var tint = it.hintColor || tempColor.set(0xffffff);

      if (!it.touched) {
        // A gentle, slow glint says "I can be touched" without competing
        // with the completed items' vivid iridescent sparkle.
        var tw = Math.pow(0.5 + 0.5 * Math.sin(visualTime * 1.55 + seed * 2.0), 4.0);
        var hintAlpha = isTarget ? (0.08 + 0.42 * tw) : (0.02 + 0.12 * tw);
        var hintSize = (isTarget ? 0.54 : 0.34) * (0.88 + 0.25 * tw);
        if (it.type === 'star') hintAlpha *= 0.75;
        // Pull the glint a little toward the camera so it is not swallowed by
        // the opaque ornament/gift mesh at the item's centre.
        var hintOffset = 0.42;
        if (it.type === 'gift') hintOffset = 0.5;
        else if (it.type === 'star') hintOffset = 0.68;
        else if (it.type === 'flock') hintOffset = 0.12;
        else if (it.type === 'lantern' || it.type === 'ornament') hintOffset = it.radius * 1.3;
        var dxc = camera.position.x - cx, dyc = camera.position.y - cy, dzc = camera.position.z - cz;
        var dl = Math.sqrt(dxc * dxc + dyc * dyc + dzc * dzc) || 1;
        cx += (dxc / dl) * hintOffset;
        cy += (dyc / dl) * hintOffset;
        cz += (dzc / dl) * hintOffset;
        pa[n * 3] = cx; pa[n * 3 + 1] = cy; pa[n * 3 + 2] = cz;
        ca[n * 3] = tint.r; ca[n * 3 + 1] = tint.g; ca[n * 3 + 2] = tint.b;
        sa[n] = hintSize;
        aa[n] = clamp(hintAlpha, 0, 1);
        n++;
      } else {
        // Touched: three orbiting pastel-rainbow sparkles, larger and brighter.
        var baseR = 0.3;
        if (it.type === 'gift') baseR = 0.40;
        else if (it.type === 'star') baseR = 0.76;
        else if (it.type === 'flock') baseR = 0.46;
        else if (it.type === 'lantern') baseR = 0.36;
        else if (it.type === 'ornament') baseR = it.special ? 0.33 : 0.29;
        for (var k = 0; k < 3; k++) {
          var ang = visualTime * (0.7 + k * 0.13) + seed + k * TAU / 3;
          var rad = baseR * (0.94 + 0.18 * Math.sin(visualTime * 1.25 + seed + k * 2.1));
          var twk = 0.5 + 0.5 * Math.sin(visualTime * 2.3 + seed + k * 2.0);
          pa[n * 3] = cx + Math.cos(ang) * rad;
          pa[n * 3 + 1] = cy + Math.sin(visualTime * 1.7 + seed * 1.3 + k * 2.0) * baseR * 0.34;
          pa[n * 3 + 2] = cz + Math.sin(ang) * rad;
          iridescentColor(visualTime, seed * 0.137 + k * 0.33, tempRainbow, 0.84, 0.64);
          tempColor.copy(tint).lerp(tempRainbow, 0.82);
          ca[n * 3] = tempColor.r; ca[n * 3 + 1] = tempColor.g; ca[n * 3 + 2] = tempColor.b;
          sa[n] = (0.40 + 0.14 * Math.sin(visualTime * 1.8 + seed + k * 1.7)) * (it.type === 'star' ? 1.25 : 1) * (1 + 0.08 * fin);
          aa[n] = clamp((0.30 + 0.44 * twk) * (1 + 0.12 * fin), 0, 1);
          n++;
        }
      }
    }

    glintGeo.setDrawRange(0, n);
    glintGeo.attributes.position.needsUpdate = true;
    glintGeo.attributes.aColor.needsUpdate = true;
    glintGeo.attributes.aSize.needsUpdate = true;
    glintGeo.attributes.aAlpha.needsUpdate = true;
  }

  function updateOrnaments(dt, openT, phase) {
    var fin = state.finale ? shared.uFinale.value : 0;
    for (var i = 0; i < ornaments.length; i++) {
      var it = ornaments[i];
      var local = 0;
      if (phase === 'opening' || phase === 'open') local = smoothstep(openT, it.delay, it.delay + 0.28);
      if (local <= 0.0005) {
        it.root.visible = false;
        it.hover += (0 - it.hover) * (1 - Math.exp(-dt * 12));
        continue;
      }
      it.root.visible = true;

      if (it.pop > 0) {
        it.pop += dt / 0.62;
        if (it.pop >= 1) it.pop = 0;
      }
      var pulse = it.pop > 0 ? Math.sin(Math.PI * it.pop) : 0;
      var targetHover = (hoverItem === it) ? 1 : 0;
      it.hover += (targetHover - it.hover) * (1 - Math.exp(-dt * 12));
      var wave = state.finale ? Math.sin(Math.PI * clamp((state.finaleT - it.delay * 0.85) / 0.72, 0, 1)) : 0;

      it.spin += it.spinVel * dt;
      it.spinVel *= Math.exp(-dt * 3.4);
      if (it.ring) it.ring.rotation.z += it.ringSpin * dt;

      var reveal = easeOutBack(local);
      var scale = it.radius * Math.max(0.001, reveal) * (1 + 0.30 * pulse * (1 - 0.25 * it.pop) + 0.075 * it.hover + 0.055 * fin + 0.11 * wave);
      it.root.scale.setScalar(scale);
      it.root.position.lerpVectors(it.inner, it.home, easeOutCubic(local));
      it.root.position.y += 0.04 * pulse;
      it.root.rotation.y = it.spin;
      var glowAlpha = 0.19 * local + 0.13 * it.hover + 0.34 * pulse + 0.16 * fin + 0.36 * wave;
      if (it.touched) {
        iridescentColor(visualTime, it.order * 0.17 + it.spin * 0.06, tempRainbow, 0.72, 0.76);
        it.glowMat.color.copy(it.baseGlowColor).lerp(tempRainbow, 0.42);
        glowAlpha += 0.15 + 0.07 * Math.sin(visualTime * 2.0 + i * 1.7);
      } else {
        it.glowMat.color.copy(it.baseGlowColor);
        if (it.category) glowAlpha += 0.06 * (0.5 + 0.5 * Math.sin(visualTime * 1.8 + i * 1.3));
      }
      it.glowMat.opacity = clamp(glowAlpha, 0, 1.25);
    }
  }

  function updateFlakes(dt, openT, phase) {
    var fin = state.finale ? shared.uFinale.value : 0;
    for (var i = 0; i < flakes.length; i++) {
      var it = flakes[i];
      var local = 0;
      if (phase === 'opening' || phase === 'open') local = smoothstep(openT, it.delay, it.delay + 0.27);
      if (local <= 0.0005) {
        it.root.visible = false;
        it.hover += (0 - it.hover) * (1 - Math.exp(-dt * 12));
        continue;
      }
      it.root.visible = true;
      if (it.pop > 0) {
        it.pop += dt / 0.7;
        if (it.pop >= 1) it.pop = 0;
      }
      var pulse = it.pop > 0 ? Math.sin(Math.PI * it.pop) : 0;
      var targetHover = (hoverItem === it) ? 1 : 0;
      it.hover += (targetHover - it.hover) * (1 - Math.exp(-dt * 12));
      var wave = state.finale ? Math.sin(Math.PI * clamp((state.finaleT - it.delay * 0.8) / 0.7, 0, 1)) : 0;

      it.angle += it.orbitSpeed * dt + it.spinVel * 0.08 * dt;
      it.spinAngle += (it.spinSpeed + it.spinVel) * dt;
      it.spinVel *= Math.exp(-dt * 2.6);
      it.mat.rotation = it.spinAngle;
      if (it.touched) {
        iridescentColor(visualTime, i * 0.19 + 0.2, tempRainbow, 0.68, 0.80);
        it.mat.color.copy(it.burstColor).lerp(tempRainbow, 0.4);
      } else {
        it.mat.color.copy(it.burstColor);
      }

      var y = it.baseY + Math.sin(it.phase + visualTime * it.bobSpeed) * it.bobAmp;
      it.root.position.set(Math.cos(it.angle) * it.radius, y, Math.sin(it.angle) * it.radius);
      var reveal = easeOutBack(local);
      var scale = it.size * Math.max(0.001, reveal) * (1 + 0.16 * pulse + 0.10 * it.hover + 0.08 * fin + 0.14 * wave);
      it.root.scale.setScalar(scale);
      it.mat.opacity = clamp(0.92 + 0.08 * pulse + 0.05 * fin + (it.touched ? 0.05 : 0), 0, 1);
    }
  }

  function updateGifts(dt, openT, phase) {
    var fin = state.finale ? shared.uFinale.value : 0;
    for (var i = 0; i < gifts.length; i++) {
      var it = gifts[i];
      var local = 0;
      if (phase === 'opening' || phase === 'open') local = smoothstep(openT, it.delay, it.delay + 0.30);
      if (local <= 0.0005) {
        it.root.visible = false;
        it.hover += (0 - it.hover) * (1 - Math.exp(-dt * 12));
        continue;
      }
      it.root.visible = true;
      if (it.pop > 0) {
        it.pop += dt / 0.9;
        if (it.pop >= 1) it.pop = 0;
      }
      var pop = it.pop > 0 ? it.pop : 0;
      var popArc = Math.sin(Math.PI * pop);
      var targetHover = (hoverItem === it) ? 1 : 0;
      it.hover += (targetHover - it.hover) * (1 - Math.exp(-dt * 12));
      var wave = state.finale ? Math.sin(Math.PI * clamp((state.finaleT - it.delay * 0.8) / 0.7, 0, 1)) : 0;

      if (it.unlocked) {
        it.open = Math.min(1, it.open + dt / 0.55);
        it.tokenT = Math.min(1, it.tokenT + dt / 0.62);
      }
      var openEase = easeOutCubic(it.open);

      var reveal = easeOutBack(local);
      var scale = it.baseScale * Math.max(0.001, reveal) * (1 + 0.03 * it.hover + 0.05 * popArc * (1 - pop * 0.4) + 0.02 * fin + 0.04 * wave);
      it.root.scale.setScalar(scale);
      var lift = 0.045 * it.hover + 0.06 * popArc * (1 - pop * 0.4);
      it.root.position.y = lift;
      it.lid.position.y = it.baseLidY + openEase * 0.46 + popArc * 0.14;
      it.lid.rotation.z = -openEase * 0.62 + popArc * 0.1;
      it.lid.rotation.x = openEase * 0.22;

      if (it.token) {
        var show = it.tokenT > 0.001;
        it.token.visible = show;
        if (show) {
          var tokenReveal = easeOutBack(it.tokenT);
          var tokenScale = it.tokenBaseScale * Math.max(0.001, tokenReveal) * (1 + 0.2 * popArc + 0.05 * it.hover + 0.08 * fin + 0.15 * wave);
          it.token.scale.setScalar(tokenScale);
          it.token.position.y = it.tokenBaseY + Math.sin(visualTime * 0.9 + it.order * 5) * 0.07;
          it.token.rotation.y += dt * (0.55 + it.tokenSpin * 0.2 + fin * 0.2);
          it.token.rotation.z = Math.sin(visualTime * 0.7 + it.order * 4) * 0.08;
          if (it.touched) {
            iridescentColor(visualTime, it.order * 0.23 + 0.15, tempRainbow, 0.7, 0.79);
            it.tokenGlowMat.color.copy(it.tokenBaseColor).lerp(tempRainbow, 0.36);
          } else {
            it.tokenGlowMat.color.copy(it.tokenBaseColor);
          }
          it.tokenGlowMat.opacity = clamp(0.45 + 0.25 * it.tokenT + 0.25 * popArc + 0.14 * fin + 0.25 * wave, 0, 1.1);
        }
      }
    }
  }

  function updateLanterns(dt, openT, phase) {
    var fin = state.finale ? shared.uFinale.value : 0;
    for (var i = 0; i < lanterns.length; i++) {
      var it = lanterns[i];
      var local = 0;
      if (phase === 'opening' || phase === 'open') local = smoothstep(openT, it.delay, it.delay + 0.3);
      if (local <= 0.0005) {
        it.root.visible = false;
        it.hover += (0 - it.hover) * (1 - Math.exp(-dt * 12));
        continue;
      }
      it.root.visible = true;
      if (it.pop > 0) {
        it.pop += dt / 0.72;
        if (it.pop >= 1) it.pop = 0;
      }
      var pulse = it.pop > 0 ? Math.sin(Math.PI * it.pop) : 0;
      var targetHover = (hoverItem === it) ? 1 : 0;
      it.hover += (targetHover - it.hover) * (1 - Math.exp(-dt * 12));
      var wave = state.finale ? Math.sin(Math.PI * clamp((state.finaleT - it.delay * 0.8) / 0.7, 0, 1)) : 0;

      it.lit += ((it.unlocked ? 1 : 0) - it.lit) * (1 - Math.exp(-dt * 5.0));
      if (it.lit > 0.999) it.lit = 1;

      it.material.color.copy(it.unlitColor).lerp(it.litColor, it.lit);
      it.material.emissive.copy(it.unlitEmissive).lerp(it.litColor, it.lit);
      it.material.emissiveIntensity = 0.42 + 1.45 * it.lit + 0.2 * it.hover + 0.24 * fin + 0.35 * wave;
      it.glowMat.color.copy(it.unlitGlowColor).lerp(it.glowColor, it.lit);
      if (it.touched) {
        iridescentColor(visualTime, it.index * 0.21 + 0.35, tempRainbow, 0.68, 0.78);
        it.glowMat.color.lerp(tempRainbow, 0.26);
      }

      var invite = (1 - it.lit) * (0.11 + 0.05 * Math.sin(visualTime * 2.15 + it.phase));
      it.glowMat.opacity = clamp(0.10 * local + invite + 0.84 * it.lit + (it.touched ? 0.08 : 0) + 0.15 * it.hover + 0.30 * pulse + 0.16 * fin + 0.25 * wave, 0, 1.1);

      var reveal = easeOutBack(local);
      var scale = it.radius * Math.max(0.001, reveal) * (1 + 0.22 * pulse + 0.055 * it.hover + 0.05 * fin + 0.1 * wave);
      it.root.scale.setScalar(scale);
      it.root.position.lerpVectors(it.inner, it.home, easeOutCubic(local));
      it.root.position.y += 0.04 * pulse + Math.sin(visualTime * 0.75 + it.phase) * 0.035;
      it.root.rotation.z = Math.sin(visualTime * 0.7 + it.phase) * 0.045;
    }
  }

  function updateStar(dt, openT, phase, openVisual) {
    var it = starItem;
    if (!it) return;
    if (it.pop > 0) {
      it.pop += dt / 1.0;
      if (it.pop >= 1) it.pop = 0;
    }
    var pulse = it.pop > 0 ? Math.sin(Math.PI * it.pop) : 0;
    var targetHover = (hoverItem === it) ? 1 : 0;
    it.hover += (targetHover - it.hover) * (1 - Math.exp(-dt * 12));
    var fin = state.finale ? shared.uFinale.value : 0;
    var finaleWave = state.finale ? Math.sin(Math.PI * clamp((state.finaleT - 0.08) / 1.15, 0, 1)) : 0;

    var opening = phase === 'opening' || phase === 'open';
    var local = opening ? smoothstep(openT, 0.015, 0.45) : 0;
    var reveal = opening ? easeOutBack(local) : 0;
    var previewScale = 0.72 + state.gesturePull * 0.20;
    var baseScale = opening ? lerp(previewScale, 1.0, reveal) : previewScale;
    var scale = baseScale * (1 + 0.25 * pulse + 0.06 * it.hover + 0.24 * fin + 0.16 * finaleWave);
    starRoot.scale.setScalar(scale);
    starRoot.rotation.y += dt * (0.31 + it.spinVel + openVisual * 0.12 + fin * 0.2);
    it.spinVel *= Math.exp(-dt * 2.2);
    starRoot.position.y = TREE.starY + Math.sin(visualTime * 0.9) * 0.025;

    var glowBase = opening ? lerp(0.18 + 0.22 * state.gesturePull, 0.56, local) : 0.18 + 0.22 * state.gesturePull;
    starGlow.material.opacity = clamp(glowBase + 0.20 * pulse + 0.08 * it.hover + 0.22 * fin + 0.18 * finaleWave, 0, 1);
    starRays.material.opacity = clamp((opening ? lerp(0.05 + 0.14 * state.gesturePull, 0.52, local) : 0.05 + 0.14 * state.gesturePull) + 0.22 * pulse + 0.28 * fin + 0.2 * finaleWave, 0, 1);
    if (starHalo) {
      starHalo.material.opacity = clamp(0.48 * fin + 0.4 * finaleWave, 0, 0.95);
      starHalo.scale.setScalar(10.5 * (1 + 0.04 * Math.sin(visualTime * 1.15) + 0.18 * finaleWave));
      starHalo.material.rotation += dt * (0.05 + fin * 0.07);
    }
    starRays.material.rotation += dt * (0.13 + pulse * 0.9 + it.spinVel * 0.2);
    starGlow.scale.setScalar(3.1 * (1 + 0.12 * pulse + 0.12 * fin));
    starRays.scale.setScalar(5.1 * (1 + 0.2 * pulse + 0.16 * fin + 0.18 * finaleWave));
    starMat.emissiveIntensity = (opening ? lerp(0.8 + 0.5 * state.gesturePull, 1.6, local) : 0.8 + 0.5 * state.gesturePull) + 1.0 * pulse + 0.8 * fin + 1.1 * finaleWave;
    starLight.intensity = (opening ? lerp(6 + 6 * state.gesturePull, 12, local) : 6 + 6 * state.gesturePull) * (1 + 0.5 * pulse + 0.35 * fin + 0.35 * finaleWave);
    if (it.touched) {
      iridescentColor(visualTime, 0.22, tempRainbow, 0.66, 0.8);
      starGlow.material.color.copy(STAR_GLOW_BASE).lerp(tempRainbow, 0.3);
      starRays.material.color.copy(STAR_RAY_BASE).lerp(tempRainbow, 0.2);
    } else {
      starGlow.material.color.copy(STAR_GLOW_BASE);
      starRays.material.color.copy(STAR_RAY_BASE);
    }
  }

  function updateReflection() {
    if (!reflectionRoot) return;
    reflectionRoot.position.set(treeRoot.position.x, -0.075 - treeRoot.position.y, treeRoot.position.z);
    reflectionRoot.scale.set(treeRoot.scale.x, -treeRoot.scale.y, treeRoot.scale.z);
    reflectionRoot.rotation.set(-treeRoot.rotation.x, treeRoot.rotation.y, -treeRoot.rotation.z);
  }

  function updateMoon() {
    if (!moonSprite) return;
    var aspect = camera.aspect;
    var portrait = aspect < 0.85;
    var xNdc = portrait ? -0.54 : -0.62;
    var yNdc = portrait ? 0.52 : 0.56;
    // A gentle parallax so the crescent drifts like a far-away sky object
    // when the tree is rotated, instead of feeling pinned to the screen.
    var az = orbit.theta - 0.26;
    xNdc += 0.2 * Math.sin(az);
    yNdc += 0.035 * Math.sin(az * 0.7 + 0.6);
    var tan = Math.tan(THREE.MathUtils.degToRad(camera.fov * 0.5));
    var depth = 38;
    // Place the crescent in camera space, far behind the tree. Using NDC
    // coordinates keeps the moon visible in the upper-left sky on every aspect.
    tempV.set(xNdc * tan * aspect * depth, yNdc * tan * depth, -depth);
    camera.localToWorld(tempV);
    moonSprite.position.copy(tempV);
  }

  function updateCamera(dt) {
    if (!dragInfo.active) {
      if (Math.abs(orbit.spin) > 0.002) {
        orbit.targetTheta += orbit.spin * dt;
        orbit.spin *= Math.exp(-dt * 2.6);
      } else {
        orbit.spin = 0;
      }
      if (state.started && visualTime - orbit.lastInput > 3.6) {
        orbit.targetTheta += 0.035 * dt;
      }
    }
    var smooth = 1 - Math.exp(-dt * 8.5);
    orbit.theta += (orbit.targetTheta - orbit.theta) * smooth;
    orbit.phi += (orbit.targetPhi - orbit.phi) * smooth;
    orbit.zoom += (orbit.targetZoom - orbit.zoom) * (1 - Math.exp(-dt * 5.0));
    orbit.radius += (orbit.fitR * orbit.zoom - orbit.radius) * (1 - Math.exp(-dt * 4.6));

    var sinPhi = Math.sin(orbit.phi);
    var camX = orbit.target.x + Math.sin(orbit.theta) * sinPhi * orbit.radius;
    var camY = orbit.target.y + Math.cos(orbit.phi) * orbit.radius + Math.sin(visualTime * 0.42) * 0.035;
    var camZ = orbit.target.z + Math.cos(orbit.theta) * sinPhi * orbit.radius;
    camera.position.set(camX, camY, camZ);
    camera.lookAt(orbit.target.x, orbit.target.y + Math.sin(visualTime * 0.36) * 0.025, orbit.target.z);
    camera.updateMatrixWorld();
  }

  function setSantaPosition(progress) {
    santaRoot.position.lerpVectors(santaFlight.start, santaFlight.end, progress);
    santaRoot.position.y += Math.sin(progress * Math.PI) * 0.14
      + Math.sin(progress * Math.PI * 6 + santaFlight.seed) * 0.035;
    santaRoot.position.z += Math.sin(progress * Math.PI) * 0.18;
  }

  function animateSanta() {
    var run = visualTime * 9.2 + santaFlight.seed;
    for (var i = 0; i < santaLegs.length; i++) {
      var leg = santaLegs[i];
      leg.hip.rotation.z = Math.sin(run + leg.phase) * 0.42;
      leg.knee.rotation.z = Math.max(0, Math.sin(run + leg.phase + 0.8)) * 0.46;
    }
    santaModel.position.y = Math.sin(run * 1.3) * 0.022;
    santaModel.rotation.z = Math.cos(run * 0.6) * 0.015;
    if (santaNoseGlow) santaNoseGlow.material.opacity = 0.75 + 0.18 * Math.sin(visualTime * 4.2 + santaFlight.seed);
  }

  function startSantaFlight(progress) {
    if (!santaRoot) return;
    var p0 = clamp(progress || 0, 0, 1);
    camera.updateMatrixWorld();
    santaFlight.dir = santaFlight.nextDir;
    santaFlight.nextDir = -santaFlight.nextDir;
    santaFlight.seed = Math.random() * TAU;
    santaFlight.giftTimer = 0.1;
    santaFlight.dustTimer = 0.05;
    santaFlight.serial++;

    var portrait = camera.aspect < 0.85;
    var center = new THREE.Vector3(0, TREE.starY + (portrait ? 1.18 : 0.42), 0.9);
    var right = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 0);
    right.y = 0;
    if (right.lengthSq() < 1e-6) right.set(1, 0, 0); else right.normalize();
    var view = center.clone().applyMatrix4(camera.matrixWorldInverse);
    var depth = Math.max(2, -view.z);
    var halfHeight = Math.tan(THREE.MathUtils.degToRad(camera.fov * 0.5)) * depth;
    var halfWidth = halfHeight * camera.aspect;
    var travel = halfWidth + 3.2;
    santaFlight.start.copy(center).addScaledVector(right, -travel * santaFlight.dir);
    santaFlight.end.copy(center).addScaledVector(right, travel * santaFlight.dir);
    santaFlight.forward.copy(right).multiplyScalar(santaFlight.dir).normalize();
    santaFlight.duration = clamp((travel * 2) / 2.25, 8.5, 14.5);
    santaFlight.elapsed = santaFlight.duration * p0;
    santaFlight.laughed = p0 >= santaFlight.laughAt;
    santaFlight.active = true;
    santaRoot.visible = true;
    santaRoot.rotation.y = Math.atan2(-santaFlight.forward.z, santaFlight.forward.x);
    setSantaPosition(p0);
    animateSanta();
  }

  function spawnSantaGift3D() {
    if (!santaGiftMeshes) return;
    var slot = null;
    for (var i = 0; i < santaGifts.length; i++) {
      if (!santaGifts[i].active) { slot = santaGifts[i]; break; }
    }
    if (!slot) return;
    var local = new THREE.Vector3(randRange(-1.93, -1.65), randRange(0.38, 0.6), randRange(0.02, 0.25));
    local.applyMatrix4(santaModel.matrixWorld);
    var colors = [0xde454c, 0x2f9b6d, 0xf0bf52, 0x3f78d6, 0xd667a2];
    slot.active = true;
    slot.age = 0;
    slot.life = randRange(4.4, 6.4);
    slot.size = randRange(0.27, 0.40);
    slot.pos.copy(local);
    slot.vel.copy(santaFlight.forward).multiplyScalar(randRange(0.6, 1.5));
    slot.vel.y = randRange(-0.2, 0.45);
    slot.vel.x += randRange(-0.12, 0.12);
    slot.vel.z += randRange(-0.25, 0.25);
    slot.rot.set(randRange(0, TAU), randRange(0, TAU), randRange(0, TAU));
    slot.spin.set(randRange(-2.2, 2.2), randRange(-2.2, 2.2), randRange(-2.2, 2.2));
    slot.color.setHex(colors[(Math.random() * colors.length) | 0]);
    santaGiftMeshes.body.setColorAt(slot.index, slot.color);
    if (santaGiftMeshes.body.instanceColor) santaGiftMeshes.body.instanceColor.needsUpdate = true;
    var meshes = [santaGiftMeshes.body, santaGiftMeshes.ribbonV, santaGiftMeshes.ribbonH];
    for (var m = 0; m < meshes.length; m++) meshes[m].visible = true;
    santaGiftActive++;
    emitBurst(local, santaDustPalette, 3, 0.45, { life: 0.5, upward: 0.05, spread: 0.85 });
  }

  function spawnSantaDust3D() {
    if (!santaModel) return;
    var local = new THREE.Vector3(randRange(-2.15, 1.8), randRange(-0.3, 0.6), randRange(-0.3, 0.3));
    local.applyMatrix4(santaModel.matrixWorld);
    emitBurst(local, santaDustPalette, 1, 0.35, { life: 0.55, upward: 0.02, spread: 0.8 });
  }

  function updateSantaGifts(dt) {
    if (!santaGiftMeshes) return;
    var meshes = [santaGiftMeshes.body, santaGiftMeshes.ribbonV, santaGiftMeshes.ribbonH];
    if (santaGiftActive <= 0) {
      for (var m0 = 0; m0 < meshes.length; m0++) meshes[m0].visible = false;
      return;
    }
    var any = false;
    for (var i = 0; i < santaGifts.length; i++) {
      var slot = santaGifts[i];
      if (!slot.active) continue;
      slot.age += dt;
      slot.vel.y -= 0.82 * dt;
      slot.pos.addScaledVector(slot.vel, dt);
      slot.rot.x += slot.spin.x * dt;
      slot.rot.y += slot.spin.y * dt;
      slot.rot.z += slot.spin.z * dt;
      var dead = slot.age >= slot.life || slot.pos.y < 0.25;
      if (dead) {
        slot.active = false;
        santaGiftActive = Math.max(0, santaGiftActive - 1);
        santaGiftDummy.position.set(0, 0, 0);
        santaGiftDummy.rotation.set(0, 0, 0);
        santaGiftDummy.scale.setScalar(0);
        santaGiftDummy.updateMatrix();
        for (var md = 0; md < meshes.length; md++) meshes[md].setMatrixAt(slot.index, santaGiftDummy.matrix);
        continue;
      }
      var fade = Math.min(1, slot.age / 0.15) * Math.min(1, (slot.life - slot.age) / 0.65);
      var sc = slot.size * Math.max(0, fade);
      santaGiftDummy.position.copy(slot.pos);
      santaGiftDummy.rotation.copy(slot.rot);
      santaGiftDummy.scale.setScalar(sc);
      santaGiftDummy.updateMatrix();
      for (var ma = 0; ma < meshes.length; ma++) meshes[ma].setMatrixAt(slot.index, santaGiftDummy.matrix);
      any = true;
    }
    for (var mv = 0; mv < meshes.length; mv++) {
      meshes[mv].visible = any;
      meshes[mv].instanceMatrix.needsUpdate = true;
    }
  }

  function updateSanta(dt) {
    if (!santaRoot) return;
    if (state.finale) {
      if (!santaFlight.active && state.finaleT >= santaFlight.nextAt) startSantaFlight(0);
      if (santaFlight.active) {
        santaFlight.elapsed += dt;
        var p = clamp(santaFlight.elapsed / santaFlight.duration, 0, 1);
        if (!santaFlight.laughed && p >= santaFlight.laughAt) {
          santaFlight.laughed = true;
          if (Audio) Audio.sfxSantaLaugh();
        }
        setSantaPosition(p);
        animateSanta();
        santaRoot.updateMatrixWorld(true);
        if (p > 0.03 && p < 0.97) {
          santaFlight.giftTimer -= dt;
          santaFlight.dustTimer -= dt;
          if (santaFlight.giftTimer <= 0) {
            spawnSantaGift3D();
            santaFlight.giftTimer = randRange(0.28, 0.55);
          }
          if (santaFlight.dustTimer <= 0) {
            spawnSantaDust3D();
            santaFlight.dustTimer = randRange(0.06, 0.13);
          }
        }
        if (p >= 1) {
          santaFlight.active = false;
          santaRoot.visible = false;
          santaFlight.nextAt = state.finaleT + randRange(11, 17);
        }
      }
    }
    updateSantaGifts(dt);
  }

  function update(dt) {
    visualTime += dt;
    state.elapsed += dt;
    if (state.finale) {
      state.finaleT += dt;
      if (state.finaleT > 4.1 && els.finaleTitle) els.finaleTitle.classList.add('is-show');
    }

    // phase transitions
    if (state.phase === 'opening') {
      state.openT = Math.min(1, state.openT + dt / 2.35);
      if (state.openT >= 1) finishOpeningOnce();
    }

    // hand-gesture anticipation (only while the camera is live and tree is still closed)
    if (state.phase === 'closed' && cam.active) {
      var gestureTarget = clamp(cam.smoothOpen * (0.45 + 0.55 * clamp(cam.hold / HOLD_TIME, 0, 1)), 0, 1);
      state.gesturePull += (gestureTarget - state.gesturePull) * (1 - Math.exp(-dt * 7.5));
    } else {
      var pullDecay = state.phase === 'opening' ? 2.6 : 4.2;
      state.gesturePull += (0 - state.gesturePull) * (1 - Math.exp(-dt * pullDecay));
      if (state.gesturePull < 0.001) state.gesturePull = 0;
    }

    var opening = state.phase === 'opening' || state.phase === 'open';
    var openT = state.openT;
    var openEase = opening ? easeInOutCubic(openT) : 0;
    var gesturePreview = state.gesturePull;
    var previewOpen = gesturePreview * 0.30;
    var visualOpen = opening ? Math.max(openEase, previewOpen) : previewOpen;

    shared.uTime.value = visualTime;
    shared.uOpen.value = clamp(visualOpen, 0, 1);
    var targetFinale = state.finale ? 1 : 0;
    shared.uFinale.value += (targetFinale - shared.uFinale.value) * (1 - Math.exp(-dt * (state.finale ? 1.5 : 4)));

    // tree expansion: gentle spring overshoot
    var closedScale = 0.92 + gesturePreview * 0.055;
    var k = opening ? easeOutBack(clamp(openT / 0.52, 0, 1)) : 0;
    var treeXZ = opening ? lerp(closedScale, 1.035, k) : closedScale;
    var treeY = opening ? lerp(0.986, 1.0, easeOutCubic(clamp(openT / 0.6, 0, 1))) : 0.986;
    treeRoot.scale.set(treeXZ, treeY, treeXZ);
    treeRoot.rotation.z = Math.sin(visualTime * 0.42) * 0.0035;
    treeRoot.rotation.x = Math.sin(visualTime * 0.31 + 1.2) * 0.0025;
    treeRoot.position.y = Math.sin(visualTime * 0.6) * 0.018;
    updateReflection();

    // wire opacity follows the lights
    for (var l = 0; l < lightLines.length; l++) {
      lightLines[l].opacity = clamp(visualOpen * 0.24 - 0.015, 0, 0.25);
    }

    updateStar(dt, openT, state.phase, openEase);
    updateOrnaments(dt, openT, state.phase);
    updateLanterns(dt, openT, state.phase);
    updateFlakes(dt, openT, state.phase);
    updateGifts(dt, openT, state.phase);
    updateBursts(dt);
    updateRipples(dt);

    // snow settle lightness / speed
    if (snowMat) snowMat.uniforms.uOpacity.value = lerp(0.55, 0.80, openEase);

    // hover consistency while the world slowly rotates under a resting mouse
    if (state.phase === 'open' && pointerClient.inside && pointers.size === 0 && visualTime - lastHoverCheck > 0.12) {
      lastHoverCheck = visualTime;
      updateHover(pointerClient.x, pointerClient.y);
    }

    updateCamera(dt);
    updateSanta(dt);
    updateMoon();
    updateGlints();
  }

  /* ================================================================== */
  /*  Main loop                                                          */
  /* ================================================================== */
  function prewarmShaders() {
    try {
      var saved = [];
      for (var i = 0; i < items.length; i++) {
        var it = items[i];
        if (!it.root) continue;
        saved.push([it.root, it.root.visible]);
        it.root.visible = true;
        if (it.token) {
          saved.push([it.token, it.token.visible]);
          it.token.visible = true;
        }
      }
      if (glintPoints) {
        saved.push([glintPoints, glintPoints.visible]);
        glintPoints.visible = true;
      }
      if (auroraRoot) {
        saved.push([auroraRoot, auroraRoot.visible]);
        auroraRoot.visible = true;
      }
      if (santaRoot) {
        saved.push([santaRoot, santaRoot.visible]);
        santaRoot.visible = true;
      }
      if (santaGiftMeshes) {
        var giftMeshes = [santaGiftMeshes.body, santaGiftMeshes.ribbonV, santaGiftMeshes.ribbonH];
        for (var globalIndex = 0; globalIndex < giftMeshes.length; globalIndex++) {
          if (giftMeshes[globalIndex]) {
            saved.push([giftMeshes[globalIndex], giftMeshes[globalIndex].visible]);
            giftMeshes[globalIndex].visible = true;
          }
        }
      }
      renderer.compile(scene, camera);
      for (var s = 0; s < saved.length; s++) saved[s][0].visible = saved[s][1];
    } catch (e) {
      // Shader pre-warm is an optimisation only; never block the experience.
    }
  }

  var lastFrameTime = 0;
  var fpsAccum = 0;
  var fpsFrames = 0;
  var fpsLowCount = 0;
  var qualityCooldown = 0;

  function animate(now) {
    window.requestAnimationFrame(animate);
    if (document.hidden) {
      lastFrameTime = now;
      return;
    }
    if (!lastFrameTime) lastFrameTime = now;
    var rawDt = (now - lastFrameTime) / 1000;
    lastFrameTime = now;
    var dt = clamp(rawDt, 0.001, 0.05);

    update(dt);
    if (skyFX) skyFX.update(dt, visualTime);
    renderer.render(scene, camera);
    if (skyFX) skyFX.draw(visualTime);

    if (rawDt > 0 && rawDt < 1.5) {
      fpsAccum += rawDt;
      fpsFrames++;
      if (fpsAccum >= 3.0) {
        var fps = fpsFrames / fpsAccum;
        perfState.fps = fps;
        if (fps < 27 && cam.active && cam.engine === 'mediapipe') {
          cam.lowFpsCount++;
          if (cam.lowFpsCount >= 2) {
            // Enhanced inference is too expensive on this device right now:
            // drop back to the lightweight detector to keep the preview fluid.
            cam.engine = 'fallback';
            cam.lowFpsCount = 0;
            cam.smoothOpen = 0;
            cam.hold = 0;
            startDetectionLoop();
          }
        } else {
          cam.lowFpsCount = 0;
        }
        if (qualityCooldown > 0) qualityCooldown--;
        if (fps < 40 && currentDpr > 1 && qualityCooldown <= 0) {
          fpsLowCount++;
          if (fpsLowCount >= 2) {
            currentDpr = Math.max(1, currentDpr - 0.25);
            fpsLowCount = 0;
            qualityCooldown = 2;
            perfState.drops++;
            resize();
            // setSize() clears the drawing buffer; repaint immediately so a
            // screenshot or a slow device never sees an empty frame.
            renderer.render(scene, camera);
            if (window.console) console.info('[ChristmasGift] lowered render scale to ' + currentDpr.toFixed(2) + ' for smoother motion');
          }
        } else {
          fpsLowCount = 0;
        }
        fpsAccum = 0;
        fpsFrames = 0;
      }
    }
  }

  /* ================================================================== */
  /*  Init                                                               */
  /* ================================================================== */
  function init() {
    makeCoverSnow();
    setupRenderer();
    state.totalWishes = 0;
    for (var cat in state.progress) {
      if (Object.prototype.hasOwnProperty.call(state.progress, cat)) state.totalWishes += state.progress[cat].total;
    }
    updateWishUI();
    updateSoundUI();
    bindEvents();
    resize();
    prewarmShaders();
    orbit.radius = orbit.fitR * orbit.zoom;
    lastFrameTime = performance.now();
    window.requestAnimationFrame(animate);
    if (els.startBtn) els.startBtn.disabled = false;
    if (els.coverNote) els.coverNote.hidden = false;

    // Debug / QA hooks (harmless in production, no network use)
    window.__XMAS__ = {
      state: state,
      orbit: orbit,
      items: items,
      start: startExperience,
      expand: expandTree,
      interact: interact,
      unlockFinale: unlockFinale,
      lanterns: lanterns,
      wishbaubles: wishbaubles,
      gifts: gifts,
      flakes: flakes,
      ornaments: ornaments,
      skyfx: skyFX,
      glints: glintPoints,
      glintCount: function () { return glintGeo ? glintGeo.drawRange.count : 0; },
      finale: function () { return { finale: state.finale, finaleT: state.finaleT, uFinale: shared.uFinale.value }; },
      aurora: auroraRoot,
      santa: santaFlight,
      santaRoot: santaRoot,
      santaGifts: santaGifts,
      startSantaFlight: startSantaFlight,
      camera3: camera,
      project: function (x, y, z) { return projectToScreen(new THREE.Vector3(x, y, z)); },
      advance: function (seconds) {
        var total = Math.max(0, seconds || 0);
        var steps = Math.min(900, Math.max(1, Math.ceil(total / 0.05)));
        var step = total / steps;
        for (var stepIndex = 0; stepIndex < steps; stepIndex++) update(step);
      },
      pick: pickItem,
      toggleCamera: toggleCamera,
      stopCamera: stopCamera,
      audio: Audio,
      camera: cam,
      analyze: function (canvas) {
        ensureCamBuffers();
        var c = canvas;
        camCtx.clearRect(0, 0, HAND_W, HAND_H);
        camCtx.drawImage(c, 0, 0, HAND_W, HAND_H);
        var img = camCtx.getImageData(0, 0, HAND_W, HAND_H);
        return analyzePixels(img.data, HAND_W, HAND_H, camMasks);
      },
      get renderInfo() {
        return { calls: renderer.info.render.calls, triangles: renderer.info.render.triangles, points: renderer.info.render.points, dpr: currentDpr, width: renderer.domElement.width, height: renderer.domElement.height };
      },
      getItemScreen: function (item) {
        item.root.updateWorldMatrix(true, false);
        if (item.type === 'gift') item.anchor.updateWorldMatrix(true, false);
        var wp = itemWorldPos(item).clone();
        return projectToScreen(wp);
      },
      getTokenScreen: function (item) {
        if (!item || !item.token) return null;
        item.token.updateWorldMatrix(true, false);
        var wp = item.token.getWorldPosition(new THREE.Vector3());
        return projectToScreen(wp);
      }
    };
  }

  try {
    init();
  } catch (err) {
    fatal('很抱歉，3D 画面没有成功启动。请换用最新版 Chrome、Edge 或 Safari 打开这份礼物。', err);
  }
})();
