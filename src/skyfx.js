/* ------------------------------------------------------------------
 *  XmasSkyFX — 2D overlay magic for the sky above the 3D scene
 *  • meteor showers (lantern ignition + finale)
 *  • fireworks (finale)
 *  • a flowing aurora ribbon after full unlock
 *  • Santa's reindeer sleigh flying across, dropping gifts and playing a laugh
 *  The canvas sits inside #stage below the HUD and never receives input.
 * ------------------------------------------------------------------ */
(function (global) {
  'use strict';

  var TAU = Math.PI * 2;

  function create(canvas) {
    if (!canvas || !canvas.getContext) return null;
    var ctx = canvas.getContext('2d');
    if (!ctx) return null;

    var P = { w: 1, h: 1, dpr: 1, time: 0 };
    var meteors = [];
    var particles = [];
    var cues = [];
    var finaleActive = false;
    var finaleT = 0;
    var ribbonTarget = 0;
    var ribbonReveal = 0;
    var ribbonPulse = 0;
    var ambientTimer = 6;
    var dirty = false;
    var santaCallback = null;
    var santa = {
      active: false, elapsed: 0, duration: 17, dir: 1, nextDir: 1, nextAt: 6.5,
      laughed: false, seed: 0, giftTimer: 0, dustTimer: 0, serial: 0
    };
    var santaGifts = [];

    var METEOR_COLORS = ['#ffe5ab', '#ffffff', '#ffa3cb', '#a8ecff', '#ffd27a', '#f4c8ff'];
    var FIREWORK_COLORS = ['#ffd27a', '#ff8db9', '#9fe9ff', '#f3c1ff', '#fff3d4', '#ffb36a'];

    function rand(a, b) { return a + Math.random() * (b - a); }
    function pick(arr) { return arr[(Math.random() * arr.length) | 0]; }
    function clampNum(v, a, b) { return Math.max(a, Math.min(b, v)); }

    /* ----- aurora ribbon layout ----- */
    function ribbonLayout() {
      var w = P.w, h = P.h, aspect = w / h;
      if (h < 500 && aspect > 1.2) {
        return { x0: w * 0.44, x1: w * 1.12, y: h * 0.22, amp: h * 0.03, width: h * 0.07 };
      }
      if (aspect < 0.85) {
        return { x0: w * 0.30, x1: w * 1.12, y: h * 0.278, amp: h * 0.022, width: h * 0.055 };
      }
      return { x0: w * 0.48, x1: w * 1.10, y: h * 0.195, amp: h * 0.028, width: h * 0.065 };
    }

    /* ----- Santa sleigh geometry ----- */
    function santaScale() {
      var w = P.w, h = P.h, aspect = w / h;
      if (aspect < 0.85) return clampNum(Math.min(w / 760, h / 1450), 0.46, 0.72);
      return clampNum(Math.min(w / 1400, h / 840), 0.55, 1.0);
    }

    function santaGeometry(p) {
      var w = P.w, h = P.h, aspect = w / h;
      var vertical = aspect < 0.85;
      var landscape = h < 500 && aspect > 1.2;
      var S = santaScale();
      var startX = santa.dir > 0 ? -220 * S : w + 180 * S;
      var endX = santa.dir > 0 ? w + 180 * S : -220 * S;
      var x = startX + (endX - startX) * p;
      var baseY = h * (vertical ? 0.265 : (landscape ? 0.27 : 0.255));
      var arc = h * (vertical ? 0.03 : 0.033);
      if (vertical) baseY = Math.max(baseY, 134 + 118 * S + arc + 6);
      if (landscape) baseY = Math.max(baseY, 60 + 118 * S + arc + 8);
      var y = baseY - Math.sin(p * Math.PI) * arc + Math.sin(p * Math.PI * 6 + santa.seed) * h * 0.0035;
      return { x: x, y: y, S: S, p: p, dir: santa.dir, baseY: baseY, arc: arc };
    }

    function startSantaFlight(progress) {
      progress = clampNum(progress || 0, 0, 1);
      santa.active = true;
      santa.duration = rand(15.5, 18.5);
      santa.dir = santa.nextDir;
      santa.nextDir = -santa.nextDir;
      santa.elapsed = santa.duration * progress;
      santa.laughed = progress >= 0.08;
      santa.seed = Math.random() * TAU;
      santa.giftTimer = 0.15;
      santa.dustTimer = 0.1;
      santa.serial++;
      dirty = true;
    }

    function emitSantaAppear() {
      if (!santaCallback) return;
      try { santaCallback(); } catch (e) { /* audio is optional */ }
    }

    function setSantaCallback(cb) {
      santaCallback = typeof cb === 'function' ? cb : null;
    }

    function resize(w, h) {
      P.w = Math.max(1, w);
      P.h = Math.max(1, h);
      P.dpr = Math.min(global.devicePixelRatio || 1, 2);
      canvas.width = Math.round(P.w * P.dpr);
      canvas.height = Math.round(P.h * P.dpr);
      ctx.setTransform(P.dpr, 0, 0, P.dpr, 0, 0);
      ctx.clearRect(0, 0, P.w, P.h);
      dirty = false;
    }

    /* ----- meteors ----- */
    function spawnMeteor(delay, opts) {
      opts = opts || {};
      var w = P.w, h = P.h;
      var unit = Math.min(w, h);
      var speed = unit * (opts.speed || 1.0) * rand(1.35, 2.1);
      var angle = rand(0.40, 0.62); // radians below horizontal, travelling down-left
      // Most meteors begin high on the right; a few can come from the upper-left.
      var fromLeft = Math.random() < (opts.fromLeft || 0);
      var x = fromLeft ? w * rand(-0.04, 0.45) : w * rand(0.48, 1.12);
      var y = h * rand(-0.10, 0.16);
      if (opts.low) y = h * rand(0.02, 0.28);
      meteors.push({
        x: x, y: y,
        vx: (fromLeft ? 1 : -1) * Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        delay: delay || 0, age: 0,
        life: rand(0.85, 1.55),
        width: rand(1.1, 2.4) * (opts.width || 1),
        color: (opts.colors && pick(opts.colors)) || pick(METEOR_COLORS),
        tail: rand(0.12, 0.23),
        sparkle: Math.random() < 0.5
      });
      if (meteors.length > 72) meteors.shift();
    }

    function meteorShower(count, opts) {
      opts = opts || {};
      var spread = opts.spread == null ? 1.4 : opts.spread;
      for (var i = 0; i < count; i++) {
        spawnMeteor(rand(0, spread), opts);
      }
      dirty = true;
    }

    /* ----- firework particles ----- */
    function addParticle(p) {
      particles.push(p);
      if (particles.length > 760) particles.shift();
    }

    function fireworkBurst(cx, cy, color, count, speed, opts) {
      opts = opts || {};
      count = count || 110;
      speed = speed || Math.min(P.w, P.h) * 0.25;
      var palette = [color, '#fff3d6', '#ffd27a', color];
      for (var i = 0; i < count; i++) {
        var a = rand(0, TAU);
        var sp = speed * Math.pow(Math.random(), 0.55) * rand(0.55, 1.0);
        addParticle({
          x: cx + rand(-2, 2), y: cy + rand(-2, 2),
          vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - speed * 0.08,
          life: rand(1.0, 1.9), age: 0,
          size: rand(1.2, 2.6), color: pick(palette), gravity: 44, drag: 0.95,
          twinkle: Math.random() < 0.35
        });
      }
      for (var k = 0; k < count * 0.25; k++) {
        var a2 = rand(0, TAU), sp2 = speed * rand(0.12, 0.42);
        addParticle({
          x: cx, y: cy, vx: Math.cos(a2) * sp2, vy: Math.sin(a2) * sp2,
          life: rand(1.3, 2.3), age: 0, size: rand(0.9, 1.8),
          color: pick(['#ffffff', '#fff1c9']), gravity: 30, drag: 1.2
        });
      }
      dirty = true;
    }

    /* ----- finale choreography ----- */
    function startFinale() {
      finaleActive = true;
      finaleT = 0;
      ribbonTarget = 1;
      ribbonPulse = 1;
      ambientTimer = 5;
      cues = [];
      santa.active = false;
      santa.nextDir = 1;
      santa.nextAt = 6.4;
      santa.elapsed = 0;
      santa.laughed = false;
      var w = P.w, h = P.h;
      var portrait = h > w;
      function fx(rx, ry) { return { x: w * rx, y: h * ry }; }

      cues.push({ at: 0.08, done: false, run: function () {
        ribbonTarget = 1;
        ribbonPulse = 1;
        meteorShower(24, { spread: 1.3, colors: METEOR_COLORS });
      } });
      cues.push({ at: 0.55, done: false, run: function () {
        var p = portrait ? fx(0.22, 0.30) : fx(0.20, 0.25);
        fireworkBurst(p.x, p.y, '#ffd27a', 120, Math.min(w, h) * 0.26);
      } });
      cues.push({ at: 1.05, done: false, run: function () {
        var p = portrait ? fx(0.80, 0.34) : fx(0.55, 0.16);
        fireworkBurst(p.x, p.y, '#ff86b6', 130, Math.min(w, h) * 0.28);
      } });
      cues.push({ at: 1.55, done: false, run: function () {
        var p = portrait ? fx(0.30, 0.12) : fx(0.36, 0.32);
        fireworkBurst(p.x, p.y, '#9fe9ff', 115, Math.min(w, h) * 0.24);
      } });
      cues.push({ at: 2.15, done: false, run: function () {
        var p = portrait ? fx(0.82, 0.30) : fx(0.74, 0.24);
        fireworkBurst(p.x, p.y, '#ff86b6', 125, Math.min(w, h) * 0.25);
        meteorShower(17, { spread: 1.1, colors: METEOR_COLORS });
      } });
      cues.push({ at: 2.9, done: false, run: function () {
        var p = portrait ? fx(0.76, 0.15) : fx(0.87, 0.32);
        fireworkBurst(p.x, p.y, '#f3c1ff', 120, Math.min(w, h) * 0.25);
      } });
      cues.push({ at: 3.6, done: false, run: function () {
        var p = portrait ? fx(0.20, 0.43) : fx(0.20, 0.40);
        fireworkBurst(p.x, p.y, '#ffb36a', 130, Math.min(w, h) * 0.3);
      } });
      cues.push({ at: 4.3, done: false, run: function () {
        meteorShower(20, { spread: 1.5, colors: METEOR_COLORS });
      } });
      cues.push({ at: 5.2, done: false, run: function () {
        var p = portrait ? fx(0.22, 0.28) : fx(0.82, 0.34);
        fireworkBurst(p.x, p.y, '#ffd27a', 115, Math.min(w, h) * 0.24);
        ribbonPulse = 0.7;
      } });
      dirty = true;
    }

    function update(dt, time) {
      P.time = time;
      // cue scheduling
      if (finaleActive) {
        finaleT += dt;
        for (var c = 0; c < cues.length; c++) {
          if (!cues[c].done && finaleT >= cues[c].at) {
            cues[c].done = true;
            try { cues[c].run(); } catch (e) { /* keep the show going */ }
          }
        }
        ambientTimer -= dt;
        if (ambientTimer <= 0) {
          ambientTimer = rand(5.5, 9.5);
          var n = Math.random() < 0.55 ? 2 : 1;
          meteorShower(n, { spread: 2.2 });
        }

        // Santa crossing: first pass starts after the title has settled,
        // then every pass is followed by a short rest before the next one.
        if (!santa.active && finaleT >= santa.nextAt) startSantaFlight(0);
        if (santa.active) {
          santa.elapsed += dt;
          var sp = santa.elapsed / santa.duration;
          if (!santa.laughed && sp >= 0.08) {
            santa.laughed = true;
            emitSantaAppear();
          }
          if (sp >= 0.04 && sp < 0.94) {
            santa.giftTimer -= dt;
            santa.dustTimer -= dt;
            if (santa.giftTimer <= 0) {
              spawnSantaGift(sp);
              santa.giftTimer = rand(0.30, 0.62);
            }
            if (santa.dustTimer <= 0) {
              spawnSantaDust(sp);
              santa.dustTimer = rand(0.055, 0.13);
            }
          }
          if (sp >= 1) {
            santa.active = false;
            santa.nextAt = finaleT + rand(11, 17);
            dirty = true;
          }
        }
      }

      // aurora ribbon reveal / pulse
      var k = 1 - Math.exp(-dt * 1.9);
      ribbonReveal += (ribbonTarget - ribbonReveal) * k;
      if (ribbonReveal < 0.002 && ribbonTarget === 0) ribbonReveal = 0;
      ribbonPulse *= Math.exp(-dt * 2.5);
      if (ribbonPulse < 0.001) ribbonPulse = 0;

      // meteors
      for (var i = meteors.length - 1; i >= 0; i--) {
        var m = meteors[i];
        m.age += dt;
        if (m.age < m.delay) continue;
        m.x += m.vx * dt;
        m.y += m.vy * dt;
        var t = m.age - m.delay;
        if (t > m.life || m.y > P.h * 0.78 || m.x < -P.w * 0.2) {
          meteors.splice(i, 1);
          dirty = true;
        }
      }

      // firework / wish particles
      for (var j = particles.length - 1; j >= 0; j--) {
        var p = particles[j];
        p.age += dt;
        if (p.age >= p.life) {
          particles.splice(j, 1);
          dirty = true;
          continue;
        }
        var drag = Math.exp(-(p.drag || 1.1) * dt);
        p.vx *= drag;
        p.vy = p.vy * drag + (p.gravity || 30) * dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
      }

      // gifts dropped by Santa
      for (var g = santaGifts.length - 1; g >= 0; g--) {
        var gift = santaGifts[g];
        gift.age += dt;
        if (gift.age >= gift.life || gift.y > P.h * 0.96) {
          santaGifts.splice(g, 1);
          dirty = true;
          continue;
        }
        gift.vy += gift.gravity * dt;
        gift.vx *= Math.exp(-gift.drag * dt);
        gift.x += gift.vx * dt;
        gift.y += gift.vy * dt;
        gift.rot += gift.spin * dt;
      }

      if (dirty || meteors.length || particles.length || santaGifts.length || ribbonReveal > 0.002 || santa.active) dirty = true;
    }

    function spawnSantaGift(progress) {
      var geo = santaGeometry(progress);
      var airSpeed = (P.w + 400 * geo.S) / Math.max(1, santa.duration);
      var sourceX = geo.x - geo.dir * 136 * geo.S;
      var sourceY = geo.y - 26 * geo.S;
      var colors = ['#de454c', '#2f9b6d', '#f0bf52', '#3f78d6', '#d667a2'];
      var ribbons = ['#ffe1a0', '#fff4de', '#ffd27a'];
      var count = Math.random() < 0.35 ? 2 : 1;
      for (var i = 0; i < count; i++) {
        santaGifts.push({
          x: sourceX + geo.dir * rand(-4, 16) * geo.S + rand(-10, 10) * geo.S,
          y: sourceY + rand(-10, 10) * geo.S + i * rand(5, 12) * geo.S,
          vx: geo.dir * airSpeed * rand(0.24, 0.54) + rand(-10, 10),
          vy: rand(-20, 22),
          gravity: rand(88, 128),
          drag: rand(0.28, 0.66),
          rot: rand(-0.45, 0.45),
          spin: rand(-1.7, 1.7),
          size: rand(16, 26) * geo.S,
          color: pick(colors),
          ribbon: pick(ribbons),
          age: 0,
          life: rand(4.0, 6.0)
        });
      }
      dirty = true;
    }

    function spawnSantaDust(progress) {
      var geo = santaGeometry(progress);
      var colors = ['#ffe2ad', '#fff5de', '#ffb7d0', '#ffe9b8'];
      for (var i = 0; i < 2; i++) {
        addParticle({
          x: geo.x + geo.dir * rand(-188, 120) * geo.S,
          y: geo.y + rand(-78, 24) * geo.S,
          vx: geo.dir * rand(-46, 8) + rand(-10, 10),
          vy: rand(-8, 24),
          life: rand(0.7, 1.8),
          age: 0,
          size: rand(0.8, 2.0) * Math.max(0.7, geo.S),
          color: pick(colors),
          gravity: 10,
          drag: 1.5,
          twinkle: Math.random() < 0.42
        });
      }
    }

    function drawRibbon(time) {
      var reveal = ribbonReveal;
      if (reveal < 0.002) return;
      var lay = ribbonLayout();
      var pulse = 1 + ribbonPulse * 0.6;
      var bands = [
        { off: 0, w: 1.0, speed: 0.24, phase: 0.1, a: 'rgba(255,163,205,0.30)', b: 'rgba(255,203,148,0.27)', c: 'rgba(164,232,255,0.16)' },
        { off: -0.34, w: 0.62, speed: 0.31, phase: 1.9, a: 'rgba(255,220,160,0.22)', b: 'rgba(255,170,205,0.20)', c: 'rgba(255,230,190,0.12)' },
        { off: 0.3, w: 0.44, speed: 0.19, phase: 3.6, a: 'rgba(167,228,255,0.18)', b: 'rgba(189,170,255,0.16)', c: 'rgba(255,192,215,0.10)' }
      ];
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      for (var bi = 0; bi < bands.length; bi++) {
        var band = bands[bi];
        var grad = ctx.createLinearGradient(lay.x0, 0, lay.x1, 0);
        grad.addColorStop(0, 'rgba(255,255,255,0)');
        grad.addColorStop(0.14, band.a);
        grad.addColorStop(0.42, band.b);
        grad.addColorStop(0.68, band.c);
        grad.addColorStop(0.9, band.a);
        grad.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.strokeStyle = grad;
        for (var pass = 0; pass < 3; pass++) {
          ctx.globalAlpha = reveal * (pass === 2 ? 0.68 : (pass ? 0.66 : 0.4)) * pulse;
          ctx.lineWidth = lay.width * band.w * (pass ? 1 : 2.2);
          if (pass === 2) ctx.lineWidth = Math.max(1.1, lay.width * band.w * 0.055);
          ctx.beginPath();
          for (var s = 0; s <= 40; s++) {
            var u = s / 40;
            var x = lay.x0 + (lay.x1 - lay.x0) * u;
            var y = lay.y + band.off * lay.amp
              + Math.sin(u * 4.8 + time * band.speed + band.phase) * lay.amp
              + Math.sin(u * 11.2 - time * band.speed * 0.65 + band.phase * 0.7) * lay.amp * 0.34;
            if (s === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
          }
          ctx.stroke();
        }
      }
      for (var i = 0; i < 36; i++) {
        var uu = (i + 0.5) / 36;
        var px = lay.x0 + (lay.x1 - lay.x0) * uu;
        var py = lay.y - lay.amp * 0.08
          + Math.sin(uu * 4.8 + time * 0.26) * lay.amp
          + Math.sin(uu * 11.2 - time * 0.2 + 1.2) * lay.amp * 0.34;
        var tw = 0.5 + 0.5 * Math.sin(time * 1.9 + i * 2.1);
        ctx.globalAlpha = reveal * (0.2 + 0.55 * tw);
        ctx.fillStyle = i % 3 === 0 ? 'rgba(255,244,214,0.92)'
          : (i % 3 === 1 ? 'rgba(255,183,218,0.86)' : 'rgba(190,237,255,0.82)');
        ctx.beginPath();
        ctx.arc(px, py, 0.8 + tw * 1.5, 0, TAU);
        ctx.fill();
        if (i % 7 === 0) {
          ctx.strokeStyle = 'rgba(255,239,205,0.62)';
          ctx.lineWidth = 0.8;
          var ss = 2.2 + tw * 2.6;
          ctx.beginPath();
          ctx.moveTo(px - ss, py); ctx.lineTo(px + ss, py);
          ctx.moveTo(px, py - ss); ctx.lineTo(px, py + ss);
          ctx.stroke();
        }
      }
      ctx.restore();
    }

    function drawGiftBox(x, y, size, rot, color, ribbon, alpha) {
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(rot);
      ctx.globalCompositeOperation = 'lighter';
      var glow = ctx.createRadialGradient(0, 0, 0, 0, 0, size * 1.75);
      glow.addColorStop(0, 'rgba(255,205,140,0.30)');
      glow.addColorStop(1, 'rgba(255,205,140,0)');
      ctx.globalAlpha = alpha * 0.8;
      ctx.fillStyle = glow;
      ctx.beginPath(); ctx.arc(0, 0, size * 1.75, 0, TAU); ctx.fill();
      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = alpha;
      ctx.fillStyle = 'rgba(0,0,0,0.22)';
      ctx.fillRect(-size * 0.48, -size * 0.12, size * 0.96, size * 0.64);
      ctx.fillStyle = color;
      ctx.fillRect(-size * 0.44, -size * 0.18, size * 0.88, size * 0.62);
      ctx.fillRect(-size * 0.52, -size * 0.37, size * 1.04, size * 0.24);
      ctx.fillStyle = 'rgba(0,0,0,0.16)';
      ctx.fillRect(size * 0.17, -size * 0.18, size * 0.27, size * 0.62);
      ctx.fillStyle = ribbon;
      ctx.fillRect(-size * 0.06, -size * 0.37, size * 0.12, size * 0.84);
      ctx.fillRect(-size * 0.52, -size * 0.13, size * 1.04, size * 0.11);
      ctx.fillStyle = 'rgba(255,255,255,0.28)';
      ctx.fillRect(-size * 0.4, -size * 0.34, size * 0.32, size * 0.045);
      ctx.strokeStyle = ribbon;
      ctx.lineWidth = Math.max(1, size * 0.1);
      ctx.beginPath();
      ctx.ellipse(-size * 0.15, -size * 0.42, size * 0.16, size * 0.1, -0.45, 0, TAU);
      ctx.ellipse(size * 0.15, -size * 0.42, size * 0.16, size * 0.1, 0.45, 0, TAU);
      ctx.stroke();
      ctx.restore();
    }

    function drawSantaGifts(time) {
      for (var i = 0; i < santaGifts.length; i++) {
        var g = santaGifts[i];
        var alpha = Math.min(1, g.age / 0.12) * Math.min(1, (g.life - g.age) / 0.7);
        if (alpha <= 0) continue;
        drawGiftBox(g.x, g.y, g.size, g.rot, g.color, g.ribbon, alpha);
      }
    }

    function drawLeg(ax, ay, bx, by, cx, cy, color, width) {
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      ctx.beginPath();
      ctx.moveTo(ax, ay);
      ctx.lineTo(bx, by);
      ctx.lineTo(cx, cy);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(255,207,152,0.18)';
      ctx.lineWidth = Math.max(1.2, width * 0.3);
      ctx.beginPath();
      ctx.moveTo(ax, ay);
      ctx.lineTo(bx, by);
      ctx.stroke();
    }

    function drawStarShape(cx, cy, outer, inner, color, rotation) {
      var n = 5;
      ctx.beginPath();
      for (var i = 0; i < n * 2; i++) {
        var r = i % 2 === 0 ? outer : inner;
        var a = (rotation || 0) + (i / (n * 2)) * TAU - Math.PI / 2;
        var x = cx + Math.cos(a) * r;
        var y = cy + Math.sin(a) * r;
        if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      }
      ctx.closePath();
      ctx.fillStyle = color;
      ctx.fill();
    }

    function drawReindeer(time) {
      var run = time * 8.5;
      var bob = Math.sin(run * 1.25) * 2.2;
      var swingA = Math.sin(run) * 0.28;
      var swingB = Math.sin(run + Math.PI) * 0.28;

      ctx.save();
      ctx.translate(0, bob);
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';

      // soft warm halo around the team so it reads against the night sky
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      var halo = ctx.createRadialGradient(100, -20, 0, 100, -20, 145);
      halo.addColorStop(0, 'rgba(255,171,104,0.10)');
      halo.addColorStop(1, 'rgba(255,171,104,0)');
      ctx.fillStyle = halo;
      ctx.beginPath(); ctx.arc(100, -20, 145, 0, TAU); ctx.fill();
      ctx.restore();

      // tail
      ctx.strokeStyle = '#4a2a2d';
      ctx.lineWidth = 7;
      ctx.beginPath();
      ctx.moveTo(31, 0);
      ctx.quadraticCurveTo(16, -10, 10, 4);
      ctx.stroke();

      // far-side legs
      drawLeg(68, 25, 57 - swingB * 8, 52, 49 - swingB * 17, 79, '#3b2226', 8);
      drawLeg(108, 25, 118 - swingB * 6, 52, 126 - swingB * 15, 79, '#3b2226', 8);

      // body
      ctx.fillStyle = '#5b3335';
      ctx.beginPath(); ctx.ellipse(86, 10, 58, 33, -0.03, 0, TAU); ctx.fill();
      ctx.fillStyle = 'rgba(255,198,156,0.10)';
      ctx.beginPath(); ctx.ellipse(96, 22, 38, 15, -0.03, 0, TAU); ctx.fill();

      // near-side legs
      drawLeg(77, 26, 61 - swingA * 9, 53, 53 - swingA * 18, 80, '#4b2a2c', 9);
      drawLeg(115, 26, 125 + swingA * 6, 53, 133 + swingA * 15, 80, '#4b2a2c', 9);

      // saddle blanket with gold trim
      ctx.save();
      ctx.translate(88, 2);
      ctx.rotate(-0.04);
      ctx.fillStyle = '#254d40';
      ctx.beginPath();
      ctx.moveTo(-26, -22);
      ctx.quadraticCurveTo(0, -28, 22, -20);
      ctx.lineTo(20, 10);
      ctx.quadraticCurveTo(0, 2, -22, 10);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,209,126,0.8)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(-22, -18);
      ctx.quadraticCurveTo(0, -23, 18, -17);
      ctx.stroke();
      ctx.restore();

      // neck
      ctx.fillStyle = '#5b3335';
      ctx.beginPath();
      ctx.moveTo(124, 8);
      ctx.quadraticCurveTo(128, -26, 151, -44);
      ctx.quadraticCurveTo(168, -35, 163, -16);
      ctx.quadraticCurveTo(158, 8, 146, 23);
      ctx.closePath();
      ctx.fill();

      // antlers
      ctx.beginPath();
      ctx.moveTo(173, -62); ctx.lineTo(168, -84); ctx.lineTo(174, -110);
      ctx.moveTo(170, -84); ctx.lineTo(152, -92); ctx.lineTo(146, -104);
      ctx.moveTo(173, -93); ctx.lineTo(190, -100); ctx.lineTo(197, -112);
      ctx.moveTo(174, -106); ctx.lineTo(163, -112);
      ctx.moveTo(170, -80); ctx.lineTo(187, -86);
      ctx.moveTo(168, -88); ctx.lineTo(160, -96);
      ctx.strokeStyle = 'rgba(255,195,108,0.24)';
      ctx.lineWidth = 11;
      ctx.stroke();
      ctx.strokeStyle = '#e7b46c';
      ctx.lineWidth = 4.2;
      ctx.stroke();

      // ear
      ctx.save();
      ctx.translate(156, -65);
      ctx.rotate(-0.62);
      ctx.fillStyle = '#5b3335';
      ctx.beginPath(); ctx.ellipse(0, 0, 11, 5, 0, 0, TAU); ctx.fill();
      ctx.fillStyle = 'rgba(255,170,165,0.35)';
      ctx.beginPath(); ctx.ellipse(1, 1, 6.5, 2.4, 0, 0, TAU); ctx.fill();
      ctx.restore();

      // head
      ctx.save();
      ctx.translate(175, -48);
      ctx.rotate(-0.2);
      ctx.fillStyle = '#5b3335';
      ctx.beginPath(); ctx.ellipse(0, 0, 25, 16, 0, 0, TAU); ctx.fill();
      ctx.fillStyle = '#70433d';
      ctx.beginPath(); ctx.ellipse(15, 8, 14, 9, 0.12, 0, TAU); ctx.fill();
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      var noseGlow = ctx.createRadialGradient(27, 5, 0, 27, 5, 22);
      noseGlow.addColorStop(0, 'rgba(255,108,96,0.75)');
      noseGlow.addColorStop(1, 'rgba(255,108,96,0)');
      ctx.fillStyle = noseGlow;
      ctx.beginPath(); ctx.arc(27, 5, 22, 0, TAU); ctx.fill();
      ctx.restore();
      ctx.fillStyle = '#ff5552';
      ctx.beginPath(); ctx.arc(27, 5, 5.2, 0, TAU); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.75)';
      ctx.beginPath(); ctx.arc(25.5, 3.5, 1.5, 0, TAU); ctx.fill();
      ctx.fillStyle = '#fff5e4';
      ctx.beginPath(); ctx.arc(-2, -4, 2.7, 0, TAU); ctx.fill();
      ctx.fillStyle = '#271715';
      ctx.beginPath(); ctx.arc(-1.4, -4, 1.4, 0, TAU); ctx.fill();
      ctx.strokeStyle = 'rgba(255,236,208,0.4)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(-8, -10);
      ctx.quadraticCurveTo(-1, -14, 6, -11);
      ctx.stroke();
      ctx.restore();

      // red harness with a gold bell
      ctx.strokeStyle = '#d24749';
      ctx.lineWidth = 7;
      ctx.beginPath();
      ctx.moveTo(132, -2);
      ctx.quadraticCurveTo(146, 2, 155, -8);
      ctx.stroke();
      ctx.fillStyle = '#ffd27a';
      ctx.beginPath(); ctx.arc(144, -6, 4.6, 0, TAU); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.7)';
      ctx.beginPath(); ctx.arc(142.6, -7.4, 1.5, 0, TAU); ctx.fill();

      // twinkles in the antlers
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      for (var g = 0; g < 2; g++) {
        var gl = 0.5 + 0.5 * Math.sin(time * 2.1 + g * 2.4);
        ctx.globalAlpha = 0.25 + gl * 0.4;
        ctx.strokeStyle = '#ffe9b8';
        ctx.lineWidth = 1.1;
        var gx = 196 + g * 9, gy = -111 + g * 7, gs = 2 + gl * 3;
        ctx.beginPath();
        ctx.moveTo(gx - gs, gy); ctx.lineTo(gx + gs, gy);
        ctx.moveTo(gx, gy - gs); ctx.lineTo(gx, gy + gs);
        ctx.stroke();
      }
      ctx.restore();
      ctx.restore();
    }

    function drawReins(time) {
      ctx.save();
      ctx.lineCap = 'round';
      ctx.strokeStyle = 'rgba(255,218,150,0.8)';
      ctx.lineWidth = 1.7;
      ctx.beginPath();
      ctx.moveTo(-66, -39);
      ctx.quadraticCurveTo(46, -6, 149, -18);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(255,235,196,0.5)';
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.moveTo(-66, -35);
      ctx.quadraticCurveTo(46, 0, 148, -12);
      ctx.stroke();
      ctx.restore();
    }

    function drawSleigh(time) {
      var run = time * 8.5;
      var bob = Math.sin(run * 1.1 + 0.8) * 1.7;
      ctx.save();
      ctx.translate(0, bob);
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';

      // runners and supports
      ctx.strokeStyle = '#8d5b34';
      ctx.lineWidth = 4;
      var struts = [-154, -106, -58];
      for (var i = 0; i < struts.length; i++) {
        ctx.beginPath();
        ctx.moveTo(struts[i], 42);
        ctx.lineTo(struts[i], 67);
        ctx.stroke();
      }
      ctx.beginPath();
      ctx.moveTo(-184, 53);
      ctx.bezierCurveTo(-190, 65, -179, 73, -164, 68);
      ctx.bezierCurveTo(-126, 80, -50, 80, -18, 68);
      ctx.bezierCurveTo(0, 62, 10, 52, 4, 43);
      ctx.bezierCurveTo(0, 36, -10, 38, -10, 46);
      ctx.strokeStyle = 'rgba(255,214,146,0.22)';
      ctx.lineWidth = 13;
      ctx.stroke();
      ctx.strokeStyle = '#f0bd72';
      ctx.lineWidth = 4.8;
      ctx.stroke();

      // sack full of little gifts
      ctx.save();
      ctx.translate(-160, -37);
      var peekColors = ['#d8474e', '#2f9b6d', '#f0bf52'];
      for (var pk = 0; pk < 3; pk++) {
        ctx.save();
        ctx.translate(-18 + pk * 15, -44 + (pk % 2) * 3);
        ctx.rotate(-0.3 + pk * 0.28);
        ctx.fillStyle = peekColors[pk];
        ctx.fillRect(-8, -8, 16, 16);
        ctx.fillStyle = '#ffe3a2';
        ctx.fillRect(-1.5, -8, 3, 16);
        ctx.fillRect(-8, -1.5, 16, 3);
        ctx.restore();
      }
      ctx.fillStyle = '#bd8247';
      ctx.beginPath();
      ctx.moveTo(-18, 4);
      ctx.bezierCurveTo(-30, -22, -18, -42, 0, -45);
      ctx.bezierCurveTo(18, -48, 29, -25, 20, -1);
      ctx.bezierCurveTo(11, 22, -8, 22, -18, 4);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = 'rgba(255,226,172,0.18)';
      ctx.beginPath(); ctx.ellipse(-5, -28, 14, 11, -0.4, 0, TAU); ctx.fill();
      ctx.strokeStyle = '#8f5b2f';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(-21, -33);
      ctx.quadraticCurveTo(-6, -36, 11, -32);
      ctx.stroke();
      ctx.restore();

      // sleigh body
      var bodyGrad = ctx.createLinearGradient(0, -50, 0, 60);
      bodyGrad.addColorStop(0, '#d84a4f');
      bodyGrad.addColorStop(0.5, '#b22a35');
      bodyGrad.addColorStop(1, '#761723');
      ctx.fillStyle = bodyGrad;
      ctx.beginPath();
      ctx.moveTo(-164, -38);
      ctx.bezierCurveTo(-176, -10, -176, 28, -160, 46);
      ctx.bezierCurveTo(-132, 58, -82, 58, -52, 52);
      ctx.bezierCurveTo(-30, 48, -12, 34, -6, 18);
      ctx.bezierCurveTo(-2, 8, 2, -8, 8, -28);
      ctx.bezierCurveTo(12, -40, 4, -48, -4, -42);
      ctx.bezierCurveTo(-12, -36, -12, -24, -10, -14);
      ctx.lineTo(-150, -14);
      ctx.bezierCurveTo(-160, -24, -158, -34, -164, -38);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,211,131,0.8)';
      ctx.lineWidth = 2.2;
      ctx.stroke();

      // inset side panel and star crest
      ctx.fillStyle = 'rgba(70,10,18,0.36)';
      ctx.beginPath();
      ctx.moveTo(-148, -6);
      ctx.lineTo(-48, -6);
      ctx.bezierCurveTo(-32, 8, -27, 24, -35, 40);
      ctx.bezierCurveTo(-62, 48, -108, 48, -140, 38);
      ctx.bezierCurveTo(-148, 22, -152, 8, -148, -6);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,211,131,0.5)';
      ctx.lineWidth = 1.4;
      ctx.stroke();
      drawStarShape(-90, 18, 13, 5.5, 'rgba(255,206,116,0.82)', 0.15);

      // golden scroll at the front and hanging bells
      ctx.strokeStyle = '#f3c27a';
      ctx.lineWidth = 3.7;
      ctx.beginPath();
      ctx.moveTo(8, -28);
      ctx.bezierCurveTo(14, -40, 2, -50, -8, -42);
      ctx.bezierCurveTo(-14, -36, -10, -27, -3, -31);
      ctx.stroke();
      ctx.fillStyle = '#ffd27a';
      ctx.beginPath(); ctx.arc(-32, 27, 4.6, 0, TAU); ctx.fill();
      ctx.beginPath(); ctx.arc(-20, 14, 3.6, 0, TAU); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.68)';
      ctx.beginPath(); ctx.arc(-33.2, 25.7, 1.4, 0, TAU); ctx.fill();

      // Santa: coat, belt, beard, face, hat, arm
      var coatGrad = ctx.createLinearGradient(0, -80, 0, 8);
      coatGrad.addColorStop(0, '#df4b50');
      coatGrad.addColorStop(1, '#a51f2c');
      ctx.fillStyle = coatGrad;
      ctx.beginPath();
      ctx.moveTo(-141, -45);
      ctx.quadraticCurveTo(-146, -22, -137, 2);
      ctx.lineTo(-98, 2);
      ctx.quadraticCurveTo(-87, -20, -94, -45);
      ctx.quadraticCurveTo(-110, -54, -141, -45);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#fff4e2';
      ctx.beginPath();
      ctx.ellipse(-107, -35, 7, 20, 0.06, 0, TAU);
      ctx.fill();
      ctx.fillStyle = '#241918';
      ctx.fillRect(-137, -25, 40, 8);
      ctx.strokeStyle = '#f5c26f';
      ctx.lineWidth = 2;
      ctx.strokeRect(-121, -24, 11, 6);
      ctx.fillStyle = 'rgba(255,214,140,0.86)';
      ctx.beginPath(); ctx.arc(-112, -42, 2.4, 0, TAU); ctx.fill();

      // beard, face, nose, moustache
      ctx.fillStyle = '#fff5e4';
      ctx.beginPath(); ctx.ellipse(-119, -55, 19, 14, 0, 0, TAU); ctx.fill();
      ctx.fillStyle = '#f1b28c';
      ctx.beginPath(); ctx.arc(-117, -66, 13, 0, TAU); ctx.fill();
      ctx.fillStyle = '#e7a27e';
      ctx.beginPath(); ctx.arc(-129, -64, 3.2, 0, TAU); ctx.fill();
      ctx.fillStyle = 'rgba(255,130,120,0.35)';
      ctx.beginPath(); ctx.arc(-123, -61, 4.4, 0, TAU); ctx.fill();
      ctx.fillStyle = '#fff5e4';
      ctx.beginPath(); ctx.ellipse(-115, -59, 9, 3, 0.08, 0, TAU); ctx.fill();
      ctx.fillStyle = '#f2a37e';
      ctx.beginPath(); ctx.arc(-115, -61, 2.9, 0, TAU); ctx.fill();
      ctx.fillStyle = '#2a1a17';
      ctx.beginPath(); ctx.ellipse(-124, -68, 1.9, 2.4, 0, 0, TAU); ctx.fill();
      ctx.beginPath(); ctx.ellipse(-113, -68, 1.9, 2.4, 0, 0, TAU); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.72)';
      ctx.beginPath(); ctx.arc(-124.6, -68.7, 0.7, 0, TAU); ctx.fill();

      // hat
      ctx.fillStyle = '#c5303a';
      ctx.beginPath();
      ctx.moveTo(-133, -74);
      ctx.bezierCurveTo(-132, -94, -150, -98, -160, -86);
      ctx.bezierCurveTo(-146, -89, -139, -82, -124, -74);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#fff4e2';
      ctx.beginPath(); ctx.ellipse(-128, -75, 17, 5.2, -0.1, 0, TAU); ctx.fill();
      ctx.beginPath(); ctx.arc(-160, -86, 5.6, 0, TAU); ctx.fill();

      // arm, white cuff and dark mitten
      ctx.strokeStyle = '#c5303a';
      ctx.lineWidth = 13;
      ctx.beginPath();
      ctx.moveTo(-102, -42);
      ctx.quadraticCurveTo(-86, -44, -72, -38);
      ctx.stroke();
      ctx.fillStyle = '#fff4e2';
      ctx.beginPath(); ctx.arc(-75, -39, 6.4, 0, TAU); ctx.fill();
      ctx.fillStyle = '#2a1b1a';
      ctx.beginPath(); ctx.arc(-68, -36, 5.8, 0, TAU); ctx.fill();

      // a little sparkle on the sleigh
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      var tw = 0.5 + 0.5 * Math.sin(time * 2.3 + 0.7);
      ctx.globalAlpha = 0.25 + tw * 0.4;
      ctx.strokeStyle = '#ffe9b8';
      ctx.lineWidth = 1.2;
      var sx = -24, sy = -40, ss = 2.4 + tw * 2.6;
      ctx.beginPath();
      ctx.moveTo(sx - ss, sy); ctx.lineTo(sx + ss, sy);
      ctx.moveTo(sx, sy - ss); ctx.lineTo(sx, sy + ss);
      ctx.stroke();
      ctx.restore();
      ctx.restore();
    }

    function drawSanta(time) {
      drawSantaGifts(time);
      if (!santa.active) return;
      var p = clampNum(santa.elapsed / santa.duration, 0, 1);
      var geo = santaGeometry(p);
      ctx.save();
      ctx.translate(geo.x, geo.y);
      ctx.rotate(-0.018 * Math.cos(p * Math.PI) * geo.dir);
      ctx.scale(geo.dir * geo.S, geo.S);

      // warm foreground halo for the whole team
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      var aura = ctx.createRadialGradient(40, -20, 0, 40, -20, 245);
      aura.addColorStop(0, 'rgba(255,177,108,0.10)');
      aura.addColorStop(0.55, 'rgba(255,143,108,0.045)');
      aura.addColorStop(1, 'rgba(255,143,108,0)');
      ctx.fillStyle = aura;
      ctx.beginPath(); ctx.arc(40, -20, 245, 0, TAU); ctx.fill();
      ctx.restore();

      drawReindeer(time);
      drawReins(time);
      drawSleigh(time);
      ctx.restore();
    }

    function drawMeteors() {
      if (!meteors.length) return;
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.lineCap = 'round';
      for (var i = 0; i < meteors.length; i++) {
        var m = meteors[i];
        var t = m.age - m.delay;
        if (t < 0) continue;
        var progress = t / m.life;
        var fade = Math.min(1, t * 7) * Math.min(1, (m.life - t) * 3.5);
        if (fade <= 0) continue;
        var speed = Math.hypot(m.vx, m.vy) || 1;
        var tailSec = Math.min(t, m.tail * (0.65 + 0.35 * Math.sin(progress * Math.PI)));
        var tailX = m.x - (m.vx / speed) * speed * tailSec;
        var tailY = m.y - (m.vy / speed) * speed * tailSec;
        var grad = ctx.createLinearGradient(m.x, m.y, tailX, tailY);
        grad.addColorStop(0, m.color);
        grad.addColorStop(0.35, 'rgba(255,255,255,0.42)');
        grad.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.globalAlpha = fade * 0.24;
        ctx.strokeStyle = m.color;
        ctx.lineWidth = m.width * 4.2;
        ctx.beginPath(); ctx.moveTo(m.x, m.y); ctx.lineTo(tailX, tailY); ctx.stroke();
        ctx.globalAlpha = fade;
        ctx.strokeStyle = grad;
        ctx.lineWidth = m.width;
        ctx.beginPath(); ctx.moveTo(m.x, m.y); ctx.lineTo(tailX, tailY); ctx.stroke();
        // soft head glow
        var hg = ctx.createRadialGradient(m.x, m.y, 0, m.x, m.y, m.width * 5.5);
        hg.addColorStop(0, 'rgba(255,255,255,0.95)');
        hg.addColorStop(0.35, m.color);
        hg.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.globalAlpha = fade * 0.8;
        ctx.fillStyle = hg;
        ctx.beginPath(); ctx.arc(m.x, m.y, m.width * 5.5, 0, TAU); ctx.fill();
        if (m.sparkle) {
          ctx.globalAlpha = fade * 0.5;
          ctx.fillStyle = 'rgba(255,255,255,0.8)';
          ctx.beginPath();
          ctx.arc(m.x + Math.sin(t * 60) * 3, m.y + Math.cos(t * 53) * 3, m.width * 0.7, 0, TAU);
          ctx.fill();
        }
      }
      ctx.restore();
    }

    function drawParticles() {
      if (!particles.length) return;
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      for (var i = 0; i < particles.length; i++) {
        var p = particles[i];
        var f = 1 - p.age / p.life;
        var tw = p.twinkle ? (0.55 + 0.45 * Math.sin(p.age * 22 + p.x)) : 1;
        var alpha = Math.max(0, f * f * tw);
        var size = p.size * (0.55 + 0.45 * f);
        ctx.globalAlpha = alpha * 0.28;
        ctx.fillStyle = p.color;
        ctx.beginPath(); ctx.arc(p.x, p.y, size * 2.9, 0, TAU); ctx.fill();
        ctx.globalAlpha = alpha;
        ctx.beginPath(); ctx.arc(p.x, p.y, size, 0, TAU); ctx.fill();
      }
      ctx.restore();
    }

    function draw(time) {
      if (!dirty) return;
      ctx.clearRect(0, 0, P.w, P.h);
      drawRibbon(time);
      drawMeteors();
      drawParticles();
      drawSanta(time);
      dirty = meteors.length > 0 || particles.length > 0 || santaGifts.length > 0
        || finaleActive || ribbonReveal > 0.002 || santa.active;
    }

    function getState() {
      return {
        finaleActive: finaleActive,
        ribbonReveal: ribbonReveal,
        meteors: meteors.length,
        particles: particles.length,
        santaActive: santa.active,
        santaProgress: santa.active ? santa.elapsed / santa.duration : 0,
        santaDir: santa.dir,
        santaFlights: santa.serial,
        santaNextAt: santa.nextAt,
        santaGifts: santaGifts.length
      };
    }

    return {
      resize: resize,
      update: update,
      draw: draw,
      meteorShower: meteorShower,
      fireworkBurst: fireworkBurst,
      startFinale: startFinale,
      startSantaFlight: startSantaFlight,
      setSantaCallback: setSantaCallback,
      getState: getState
    };
  }

  global.XmasSkyFX = { create: create };
})(window);
