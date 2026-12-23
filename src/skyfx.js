/* ------------------------------------------------------------------
 *  XmasSkyFX — 2D overlay magic for the sky above the 3D scene
 *  • meteor showers (lantern ignition + finale)
 *  • fireworks / heart-shaped bursts (finale)
 *  • a persistent sparkling heart constellation after full unlock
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
    var heartTarget = 0;
    var heartReveal = 0;
    var heartPulse = 0;
    var ambientTimer = 6;
    var dirty = false;

    var METEOR_COLORS = ['#ffe5ab', '#ffffff', '#ffa3cb', '#a8ecff', '#ffd27a', '#f4c8ff'];
    var FIREWORK_COLORS = ['#ffd27a', '#ff8db9', '#9fe9ff', '#f3c1ff', '#fff3d4', '#ffb36a'];

    function rand(a, b) { return a + Math.random() * (b - a); }
    function pick(arr) { return arr[(Math.random() * arr.length) | 0]; }

    /* ----- heart curve helpers ----- */
    function heartPoint(t, R) {
      var s = Math.sin(t), c = Math.cos(t);
      var x = 16 * s * s * s;
      var y = 13 * c - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t);
      return { x: (x / 16) * R, y: ((y + 2.75) / 16) * R };
    }

    function heartLayout() {
      var w = P.w, h = P.h;
      var aspect = w / h;
      var cx, cy, R;
      if (h < 500 && aspect > 1.2) {
        // landscape phones: a jewel in the upper-right sky
        cx = w * 0.76; cy = h * 0.30;
        R = Math.max(34, Math.min(h * 0.22, w * 0.11));
      } else if (aspect < 0.85) {
        // portrait phones: leave the top strip for the finale typography,
        // then hang the heart like a crown above the star
        var topReserved = Math.min(134, Math.max(124, h * 0.155));
        R = Math.min(w * 0.22, h * 0.084);
        cx = w * 0.5;
        cy = topReserved + R * 0.89;
      } else {
        // desktop / tablet landscape: upper-right sky
        cx = w * 0.745; cy = h * 0.245;
        R = Math.min(h * 0.155, w * 0.105);
      }
      return { cx: cx, cy: cy, R: R };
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

    /* ----- firework / heart particles ----- */
    function addParticle(p) {
      particles.push(p);
      if (particles.length > 760) particles.shift();
    }

    function heartBurst(cx, cy, R, count, colorSet, duration) {
      count = count || 120;
      duration = duration || 0.9;
      var colors = colorSet || ['#ffd27a', '#ff8ab8', '#fff3d9', '#ffb3cf'];
      for (var i = 0; i < count; i++) {
        var t = (i / count) * TAU + rand(-0.02, 0.02);
        var hp = heartPoint(t, R * rand(0.93, 1.06));
        var tx = cx + hp.x;
        var ty = cy - hp.y;
        var dur = duration * rand(0.8, 1.15);
        var col = pick(colors);
        addParticle({
          x: cx + rand(-R * 0.08, R * 0.08),
          y: cy + rand(-R * 0.08, R * 0.08),
          vx: (tx - cx) / dur + rand(-12, 12),
          vy: (ty - cy) / dur + rand(-12, 12),
          life: dur + rand(0.35, 0.85), age: 0,
          size: rand(1.3, 2.7) * (R > 110 ? 1.15 : 0.95),
          color: col, gravity: 20, drag: 1.15
        });
      }
      // a handful of white sparkles inside the heart
      for (var j = 0; j < count * 0.22; j++) {
        var tt = rand(0, TAU);
        var h2 = heartPoint(tt, R * rand(0.15, 0.80));
        addParticle({
          x: cx + h2.x * 0.25, y: cy - h2.y * 0.25,
          vx: h2.x / duration * rand(0.7, 1.1),
          vy: -h2.y / duration * rand(0.7, 1.1),
          life: duration + rand(0.5, 1.1), age: 0,
          size: rand(1.0, 2.0), color: pick(['#ffffff', '#ffe6ef', '#ffd27a']), gravity: 12, drag: 1.25
        });
      }
      dirty = true;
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
      heartTarget = 1;
      ambientTimer = 5;
      cues = [];
      var w = P.w, h = P.h;
      var portrait = h > w;
      function fx(rx, ry) { return { x: w * rx, y: h * ry }; }

      cues.push({ at: 0.08, done: false, run: function () {
        heartTarget = 1;
        heartPulse = 1;
        var lay = heartLayout();
        heartBurst(lay.cx, lay.cy, lay.R * 0.92, 190, ['#ffd27a', '#ff8ab8', '#fff3d9', '#ffb3cf'], 0.85);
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
        var lay = heartLayout();
        heartBurst(lay.cx, lay.cy, lay.R * 1.02, 150, ['#ffe3a2', '#ffa3cb', '#ffffff', '#ffd27a'], 0.8);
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
        var lay = heartLayout();
        heartBurst(lay.cx, lay.cy, lay.R * 0.72, 110, ['#ff8ab8', '#ffd27a', '#fff3d9'], 0.8);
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
      }

      // heart reveal fade
      var k = 1 - Math.exp(-dt * 1.9);
      heartReveal += (heartTarget - heartReveal) * k;
      if (heartReveal < 0.002 && heartTarget === 0) heartReveal = 0;
      heartPulse *= Math.exp(-dt * 2.6);
      if (heartPulse < 0.001) heartPulse = 0;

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

      // firework / heart particles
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

      if (dirty || meteors.length || particles.length || heartReveal > 0.002) dirty = true;
    }

    function drawHeart(time) {
      var lay = heartLayout();
      var reveal = heartReveal;
      if (reveal < 0.002) return;
      var R = lay.R * (1 + 0.018 * Math.sin(time * 2.2) + heartPulse * 0.06);
      var cx = lay.cx, cy = lay.cy;
      var N = 72;
      var i, t, hp;

      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.lineCap = 'round';

      // A faint connecting line of starlight.
      ctx.beginPath();
      for (i = 0; i <= N; i++) {
        t = (i / N) * TAU;
        hp = heartPoint(t, R);
        if (i === 0) ctx.moveTo(cx + hp.x, cy - hp.y);
        else ctx.lineTo(cx + hp.x, cy - hp.y);
      }
      ctx.closePath();
      ctx.strokeStyle = 'rgba(255,150,190,' + (0.20 * reveal) + ')';
      ctx.lineWidth = 1.2;
      ctx.stroke();

      // Outer constellations (pink, gold, white)
      var dotColors = ['#ffd6e7', '#ffe6ae', '#ff9bc6', '#ffffff', '#ffc7de'];
      for (i = 0; i < N; i++) {
        t = (i / N) * TAU;
        hp = heartPoint(t, R);
        var tw = 0.5 + 0.5 * Math.sin(time * (1.6 + (i % 5) * 0.17) + i * 0.7);
        var a = reveal * (0.42 + 0.5 * tw);
        var sz = 1.1 + tw * 1.9 + (i % 7 === 0 ? 1.3 : 0);
        var col = dotColors[i % dotColors.length];
        ctx.globalAlpha = a * 0.28;
        ctx.fillStyle = col;
        ctx.beginPath(); ctx.arc(cx + hp.x, cy - hp.y, sz * 3.2, 0, TAU); ctx.fill();
        ctx.globalAlpha = a;
        ctx.beginPath(); ctx.arc(cx + hp.x, cy - hp.y, sz, 0, TAU); ctx.fill();
      }

      // Inner heart, smaller and softer
      var N2 = 42, R2 = R * 0.58;
      for (i = 0; i < N2; i++) {
        t = (i / N2) * TAU;
        hp = heartPoint(t, R2);
        var tw2 = 0.5 + 0.5 * Math.sin(time * 1.3 + i * 0.9 + 1.4);
        ctx.globalAlpha = reveal * (0.18 + 0.34 * tw2);
        ctx.fillStyle = i % 3 === 0 ? '#ffe7b0' : '#ffb4d4';
        ctx.beginPath(); ctx.arc(cx + hp.x, cy - hp.y, 0.9 + tw2 * 1.2, 0, TAU); ctx.fill();
      }

      // Occasional tiny sparkle crosses around the heart
      for (var s = 0; s < 5; s++) {
        var sa = time * 0.25 + s * 2.1;
        var sr = R * (1.16 + 0.08 * Math.sin(s * 1.8));
        var sx = cx + Math.cos(sa) * sr;
        var sy = cy + Math.sin(sa * 1.3) * sr * 0.82;
        var sp = 0.5 + 0.5 * Math.sin(time * 2.7 + s * 1.7);
        ctx.globalAlpha = reveal * sp * 0.8;
        ctx.strokeStyle = '#fff2cf';
        ctx.lineWidth = 1;
        var ss = 3 + sp * 3;
        ctx.beginPath();
        ctx.moveTo(sx - ss, sy); ctx.lineTo(sx + ss, sy);
        ctx.moveTo(sx, sy - ss); ctx.lineTo(sx, sy + ss);
        ctx.stroke();
      }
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
      drawHeart(time);
      drawMeteors();
      drawParticles();
      dirty = meteors.length > 0 || particles.length > 0 || finaleActive || heartReveal > 0.002;
    }

    function getState() {
      return {
        finaleActive: finaleActive,
        heartReveal: heartReveal,
        meteors: meteors.length,
        particles: particles.length
      };
    }

    return {
      resize: resize,
      update: update,
      draw: draw,
      meteorShower: meteorShower,
      heartBurst: heartBurst,
      fireworkBurst: fireworkBurst,
      startFinale: startFinale,
      getState: getState
    };
  }

  global.XmasSkyFX = { create: create };
})(window);
