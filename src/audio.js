/* ------------------------------------------------------------------
 *  XmasAudio
 *  All music & sound effects are synthesised in the browser with Web Audio.
 *  No external audio files, no network requests.
 *  Calm music-box arrangement -> upbeat festive arrangement of the same tune.
 * ------------------------------------------------------------------ */
(function (global) {
  'use strict';

  var AC = global.AudioContext || global.webkitAudioContext;
  var NOTE_SEMITONES = { C: 0, 'C#': 1, D: 2, 'D#': 3, E: 4, F: 5, 'F#': 6, G: 7, 'G#': 8, A: 9, 'A#': 10, B: 11 };
  var MASTER_LEVEL = 0.78;
  var LOOP_BARS = 16;

  function noteToMidi(name) {
    var m = /^([A-G]#?)(\d)$/.exec(name);
    if (!m) return 60;
    return 12 * (parseInt(m[2], 10) + 1) + NOTE_SEMITONES[m[1]];
  }
  function midiToFreq(midi) {
    return 440 * Math.pow(2, (midi - 69) / 12);
  }
  function ev(bar, beat, note, dur) {
    return { bar: bar, beat: beat, note: note, dur: dur };
  }

  /* "Jingle Bells" melody (public domain, 1857) — a simplified singable chorus.
   * 16 bars, 4 beats each. Calm and festive arrangements share this melody. */
  var MELODY = [
    ev(0, 0, 'E4', 0.45), ev(0, 1, 'E4', 0.45), ev(0, 2, 'E4', 0.85),
    ev(1, 0, 'E4', 0.45), ev(1, 1, 'E4', 0.45), ev(1, 2, 'E4', 0.85),
    ev(2, 0, 'E4', 0.45), ev(2, 0.5, 'G4', 0.45), ev(2, 1, 'C5', 0.45), ev(2, 1.5, 'D5', 0.45), ev(2, 2, 'E5', 1.8),
    ev(3, 0, 'F5', 0.45), ev(3, 1, 'F5', 0.45), ev(3, 2, 'F5', 0.45), ev(3, 3, 'F5', 0.45),
    ev(4, 0, 'F5', 0.45), ev(4, 1, 'E5', 0.45), ev(4, 2, 'E5', 0.45), ev(4, 3, 'E5', 0.45),
    ev(5, 0, 'E5', 0.45), ev(5, 1, 'D5', 0.45), ev(5, 2, 'D5', 0.45), ev(5, 3, 'E5', 0.45),
    ev(6, 0, 'D5', 1.7), ev(6, 2, 'G4', 1.7),

    ev(8, 0, 'E4', 0.45), ev(8, 1, 'E4', 0.45), ev(8, 2, 'E4', 0.85),
    ev(9, 0, 'E4', 0.45), ev(9, 1, 'E4', 0.45), ev(9, 2, 'E4', 0.85),
    ev(10, 0, 'E4', 0.45), ev(10, 0.5, 'G4', 0.45), ev(10, 1, 'C5', 0.45), ev(10, 1.5, 'D5', 0.45), ev(10, 2, 'E5', 1.8),
    ev(11, 0, 'F5', 0.45), ev(11, 1, 'F5', 0.45), ev(11, 2, 'F5', 0.45), ev(11, 3, 'F5', 0.45),
    ev(12, 0, 'F5', 0.45), ev(12, 1, 'E5', 0.45), ev(12, 2, 'E5', 0.45), ev(12, 3, 'E5', 0.45),
    ev(13, 0, 'G5', 0.45), ev(13, 1, 'G5', 0.45), ev(13, 2, 'F5', 0.45), ev(13, 3, 'D5', 0.45),
    ev(14, 0, 'C5', 2.8)
  ];

  var CHORD_BY_BAR = ['C', 'C', 'C', 'F', 'C', 'G', 'G', 'C', 'C', 'C', 'C', 'F', 'C', 'G', 'C', 'C'];
  var CHORDS = {
    C: { bass: 36, pad: [48, 55, 60, 64], stab: [55, 60, 64], arp: [72, 76, 79, 84] },
    F: { bass: 41, pad: [53, 60, 65, 69], stab: [60, 65, 69], arp: [72, 77, 81, 84] },
    G: { bass: 43, pad: [55, 62, 67, 71], stab: [62, 67, 71], arp: [74, 79, 83, 86] }
  };

  /* ------------------------------------------------------------------ */
  var ctx = null;
  var master = null;
  var comp = null;
  var calmBus = null;
  var festiveBus = null;
  var sfxBus = null;
  var calmEngine = null;
  var festiveEngine = null;
  var reverbBuffer = null;
  var noiseBuffer = null;
  var bellWave = null;
  var sfxRevIn = null;
  var started = false;
  var muted = false;
  var mode = 'idle';
  var switchTimer = null;
  var useLegacyGain = true;
  var santaLaughs = 0;

  function makeNoise(seconds) {
    var len = Math.floor(ctx.sampleRate * seconds);
    var buf = ctx.createBuffer(1, len, ctx.sampleRate);
    var data = buf.getChannelData(0);
    for (var i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    return buf;
  }

  function makeImpulse(seconds, decay) {
    var rate = ctx.sampleRate;
    var len = Math.floor(rate * seconds);
    var buf = ctx.createBuffer(2, len, rate);
    for (var ch = 0; ch < 2; ch++) {
      var data = buf.getChannelData(ch);
      var last = 0;
      for (var i = 0; i < len; i++) {
        var t = i / len;
        var white = Math.random() * 2 - 1;
        // gentle dampening: a touch of low-pass makes the tail smoother
        last = last * 0.38 + white * 0.62;
        data[i] = last * Math.pow(1 - t, decay) * Math.min(1, i / (rate * 0.012));
      }
    }
    return buf;
  }

  function initContext() {
    if (ctx) return;
    if (!AC) throw new Error('Web Audio API is not supported');
    try {
      ctx = new AC({ latencyHint: 'interactive' });
    } catch (e) {
      ctx = new AC();
    }
    useLegacyGain = typeof ctx.createStereoPanner !== 'function' ? false : true;

    master = ctx.createGain();
    master.gain.value = 0.0001;

    comp = ctx.createDynamicsCompressor();
    if (comp.threshold) comp.threshold.value = -16;
    if (comp.knee) comp.knee.value = 22;
    if (comp.ratio) comp.ratio.value = 2.6;
    if (comp.attack) comp.attack.value = 0.005;
    if (comp.release) comp.release.value = 0.24;

    master.connect(comp);
    comp.connect(ctx.destination);

    calmBus = ctx.createGain();
    calmBus.gain.value = 0.0001;
    calmBus.connect(master);

    festiveBus = ctx.createGain();
    festiveBus.gain.value = 0.0001;
    festiveBus.connect(master);

    sfxBus = ctx.createGain();
    sfxBus.gain.value = 1;
    sfxBus.connect(master);

    reverbBuffer = makeImpulse(3.2, 2.6);
    noiseBuffer = makeNoise(2.2);

    // A soft, bell-like timbre: strong fundamental with a few decaying upper partials.
    bellWave = ctx.createPeriodicWave(
      new Float32Array([0, 0, 0, 0, 0, 0, 0]),
      new Float32Array([0, 1, 0.38, 0.2, 0.1, 0.05, 0.02]),
      { disableNormalization: false }
    );

    // Shared reverb for sound effects.
    sfxRevIn = ctx.createGain();
    sfxRevIn.gain.value = 0.5;
    var sfxConv = ctx.createConvolver();
    sfxConv.buffer = reverbBuffer;
    sfxRevIn.connect(sfxConv);
    var sfxRevOut = ctx.createGain();
    sfxRevOut.gain.value = 0.4;
    sfxConv.connect(sfxRevOut);
    sfxRevOut.connect(sfxBus);
  }

  /* ---------------------------- tone helpers ---------------------------- */
  function connectOut(node, dest, rev, pan) {
    var out = node;
    if (pan && useLegacyGain) {
      var p = ctx.createStereoPanner();
      p.pan.value = pan;
      node.connect(p);
      out = p;
    }
    out.connect(dest);
    if (rev) out.connect(rev);
  }

  function tone(o) {
    // o: time, freq, type, wave, gain, attack, decay, dur (optional explicit duration), dest, rev, pan, detune, filter
    var time = o.time;
    var attack = o.attack == null ? 0.006 : o.attack;
    var decay = o.decay == null ? 0.8 : o.decay;
    var osc = ctx.createOscillator();
    if (o.wave) osc.setPeriodicWave(o.wave);
    else osc.type = o.type || 'sine';
    osc.frequency.setValueAtTime(o.freq, time);
    if (o.detune) osc.detune.setValueAtTime(o.detune, time);

    var g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, time);
    g.gain.linearRampToValueAtTime(Math.max(0.0002, o.gain), time + attack);
    if (o.hold) {
      g.gain.setValueAtTime(Math.max(0.0002, o.gain), time + o.hold);
      g.gain.exponentialRampToValueAtTime(0.0001, time + o.hold + decay);
    } else {
      g.gain.exponentialRampToValueAtTime(0.0001, time + attack + decay);
    }

    var chain = g;
    if (o.filter) {
      var f = ctx.createBiquadFilter();
      f.type = o.filter.type || 'lowpass';
      f.frequency.value = o.filter.freq || 900;
      f.Q.value = o.filter.q == null ? 0.6 : o.filter.q;
      g.connect(f);
      chain = f;
    }
    osc.connect(g);
    connectOut(chain, o.dest, o.rev, o.pan);
    osc.start(time);
    osc.stop(time + attack + (o.hold || 0) + decay + 0.06);
  }

  function bell(time, midi, vel, o) {
    o = o || {};
    var freq = midiToFreq(midi);
    var decay = o.decay == null ? 1.2 : o.decay;
    tone({
      time: time, freq: freq, wave: bellWave, gain: vel, attack: 0.005, decay: decay,
      dest: o.dest || sfxBus, rev: o.rev, pan: o.pan
    });
    if (o.shimmer) {
      tone({
        time: time + 0.004, freq: freq * 2, type: 'sine', gain: vel * 0.22, attack: 0.008,
        decay: decay * 0.62, dest: o.dest || sfxBus, rev: o.rev, pan: o.pan
      });
    }
  }

  function pad(time, midis, beats, beatDur, dest, rev, level) {
    var dur = beats * beatDur;
    var attack = Math.min(1.25, Math.max(0.45, dur * 0.3));
    var release = 1.25;
    var filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 760;
    filter.Q.value = 0.3;
    filter.connect(dest);
    if (rev) filter.connect(rev);
    for (var i = 0; i < midis.length; i++) {
      for (var k = 0; k < 2; k++) {
        var osc = ctx.createOscillator();
        osc.type = k === 0 ? 'triangle' : 'sine';
        osc.frequency.value = midiToFreq(midis[i]);
        osc.detune.value = k === 0 ? -5 : 5;
        var g = ctx.createGain();
        var peak = level * (k === 0 ? 0.85 : 0.45);
        g.gain.setValueAtTime(0.0001, time);
        g.gain.linearRampToValueAtTime(peak, time + attack);
        g.gain.setValueAtTime(peak, time + dur);
        g.gain.exponentialRampToValueAtTime(0.0001, time + dur + release);
        osc.connect(g);
        g.connect(filter);
        osc.start(time);
        osc.stop(time + dur + release + 0.08);
      }
    }
  }

  function bass(time, midi, vel, decay, dest, rev) {
    tone({
      time: time, freq: midiToFreq(midi), type: 'triangle', gain: vel, attack: 0.01, decay: decay,
      dest: dest, rev: rev, filter: { type: 'lowpass', freq: 520, q: 0.6 }
    });
    tone({
      time: time, freq: midiToFreq(midi - 12), type: 'sine', gain: vel * 0.42, attack: 0.012, decay: decay * 0.9,
      dest: dest, rev: rev
    });
  }

  function stab(time, midis, vel, decay, dest, rev, panBase) {
    for (var i = 0; i < midis.length; i++) {
      tone({
        time: time + i * 0.004, freq: midiToFreq(midis[i]), wave: bellWave, gain: vel, attack: 0.004, decay: decay,
        dest: dest, rev: rev, pan: (panBase || 0) + (i - 1) * 0.2
      });
    }
  }

  function kick(time, vel, dest) {
    var osc = ctx.createOscillator();
    var g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(138, time);
    osc.frequency.exponentialRampToValueAtTime(46, time + 0.11);
    g.gain.setValueAtTime(0.0001, time);
    g.gain.linearRampToValueAtTime(vel, time + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, time + 0.28);
    osc.connect(g);
    g.connect(dest);
    osc.start(time);
    osc.stop(time + 0.32);
  }

  function noiseHit(time, vel, decay, type, freq, q, dest, rev, pan, attack) {
    var src = ctx.createBufferSource();
    src.buffer = noiseBuffer;
    src.loop = true;
    var filter = ctx.createBiquadFilter();
    filter.type = type || 'highpass';
    filter.frequency.value = freq || 6000;
    filter.Q.value = q == null ? 0.7 : q;
    var g = ctx.createGain();
    var a = attack == null ? 0.004 : attack;
    g.gain.setValueAtTime(0.0001, time);
    g.gain.linearRampToValueAtTime(Math.max(0.0002, vel), time + a);
    g.gain.exponentialRampToValueAtTime(0.0001, time + a + decay);
    src.connect(filter);
    filter.connect(g);
    connectOut(g, dest, rev, pan);
    src.start(time, Math.random() * 1.2);
    src.stop(time + a + decay + 0.04);
  }

  function sleigh(time, vel, dest, rev) {
    noiseHit(time, vel, 0.085, 'highpass', 5600, 0.8, dest, rev, 0.18, 0.003);
    tone({ time: time, freq: 3400, type: 'sine', gain: vel * 0.24, attack: 0.003, decay: 0.055, dest: dest, rev: rev, pan: 0.2 });
    tone({ time: time + 0.012, freq: 4700, type: 'sine', gain: vel * 0.16, attack: 0.003, decay: 0.045, dest: dest, rev: rev, pan: -0.16 });
  }

  function brush(time, vel, dest, rev) {
    noiseHit(time, vel, 0.09, 'bandpass', 1900, 0.9, dest, rev, -0.1, 0.004);
  }

  function hat(time, vel, dest) {
    noiseHit(time, vel, 0.038, 'highpass', 7600, 0.7, dest, null, 0.12, 0.002);
  }

  function whoosh(time, dur, vel, dest, rev, fromFreq, toFreq) {
    var src = ctx.createBufferSource();
    src.buffer = noiseBuffer;
    src.loop = true;
    var filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.Q.value = 0.8;
    filter.frequency.setValueAtTime(fromFreq || 350, time);
    filter.frequency.exponentialRampToValueAtTime(toFreq || 5200, time + dur);
    var g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, time);
    g.gain.linearRampToValueAtTime(vel, time + dur * 0.45);
    g.gain.exponentialRampToValueAtTime(0.0001, time + dur);
    src.connect(filter);
    filter.connect(g);
    connectOut(g, dest, rev, 0);
    src.start(time, 0);
    src.stop(time + dur + 0.05);
  }

  /* ---------------------------- music engines ---------------------------- */
  function addEvt(pattern, bar, beat, fn) {
    var step = bar * 16 + Math.round(beat * 4);
    if (step >= 0 && step < pattern.length) pattern[step].push(fn);
  }

  function emptyPattern() {
    var p = new Array(LOOP_BARS * 16);
    for (var i = 0; i < p.length; i++) p[i] = [];
    return p;
  }

  function makeReverb(dest, inputLevel, returnLevel) {
    var input = ctx.createGain();
    input.gain.value = inputLevel;
    var conv = ctx.createConvolver();
    conv.buffer = reverbBuffer;
    var ret = ctx.createGain();
    ret.gain.value = returnLevel;
    input.connect(conv);
    conv.connect(ret);
    ret.connect(dest);
    return input;
  }

  function buildCalmPattern(engine) {
    var p = emptyPattern();
    var beatDur = engine.beatDur;
    for (var bar = 0; bar < LOOP_BARS; bar++) {
      (function (bar) {
        var c = CHORDS[CHORD_BY_BAR[bar]];
        addEvt(p, bar, 0, function (t) {
          pad(t, c.pad, 4, beatDur, engine.bus, engine.rev, 0.016);
        });
        var twinkles = [0.5, 1.5, 2.5, 3.5];
        for (var w = 0; w < twinkles.length; w++) {
          (function (w, beat) {
            var midi = c.arp[(w + bar) % c.arp.length] + (w === 2 ? 12 : 0);
            addEvt(p, bar, beat, function (t) {
              bell(t, midi, 0.026, { decay: 1.05, rev: engine.rev, dest: engine.bus, pan: w % 2 === 0 ? -0.28 : 0.28 });
            });
          })(w, twinkles[w]);
        }
      })(bar);
    }
    for (var i = 0; i < MELODY.length; i++) {
      (function (m) {
        addEvt(p, m.bar, m.beat, function (t) {
          var midi = noteToMidi(m.note);
          bell(t, midi, 0.115, {
            decay: Math.max(0.95, m.dur * beatDur * 1.55 + 0.45),
            rev: engine.rev, dest: engine.bus, pan: 0.04, shimmer: m.dur > 1.4
          });
        });
      })(MELODY[i]);
    }
    return p;
  }

  function buildFastPattern(engine) {
    var p = emptyPattern();
    var beatDur = engine.beatDur;
    for (var bar = 0; bar < LOOP_BARS; bar++) {
      (function (bar) {
        var c = CHORDS[CHORD_BY_BAR[bar]];

        // warm low pad to glue the harmony together
        addEvt(p, bar, 0, function (t) {
          pad(t, c.pad, 4, beatDur, engine.bus, engine.rev, 0.009);
        });

        // bouncy bass
        for (var b = 0; b < 4; b++) {
          (function (beat, accent) {
            addEvt(p, bar, beat, function (t) {
              bass(t, c.bass, accent ? 0.105 : 0.085, 0.34, engine.bus, null);
            });
          })(b, b === 0 || b === 2);
        }
        addEvt(p, bar, 3.5, function (t) {
          bass(t, c.bass + 12, 0.06, 0.16, engine.bus, null);
        });

        // off-beat chord stabs
        var offs = [0.5, 1.5, 2.5, 3.5];
        for (var s = 0; s < offs.length; s++) {
          (function (beat, s) {
            addEvt(p, bar, beat, function (t) {
              stab(t, c.stab, 0.022, 0.2, engine.bus, engine.rev, s % 2 === 0 ? 0.22 : -0.22);
            });
          })(offs[s], s);
        }

        // sleigh bells on every eighth note
        for (var e = 0; e < 8; e++) {
          (function (beat, accent) {
            addEvt(p, bar, beat, function (t) {
              sleigh(t, accent ? 0.042 : 0.022, engine.bus, engine.rev);
            });
          })(e * 0.5, e === 0 || e === 4 || e === 7);
        }

        // gentle four-on-the-floor heartbeat
        addEvt(p, bar, 0, function (t) { kick(t, 0.2, engine.bus); });
        addEvt(p, bar, 2, function (t) { kick(t, 0.15, engine.bus); });
        addEvt(p, bar, 1, function (t) { brush(t, 0.034, engine.bus, engine.rev); });
        addEvt(p, bar, 3, function (t) { brush(t, 0.04, engine.bus, engine.rev); });
        addEvt(p, bar, 0.5, function (t) { hat(t, 0.022, engine.bus); });
        addEvt(p, bar, 1.5, function (t) { hat(t, 0.018, engine.bus); });
        addEvt(p, bar, 2.5, function (t) { hat(t, 0.022, engine.bus); });
        addEvt(p, bar, 3.5, function (t) { hat(t, 0.018, engine.bus); });

        // high twinkling arpeggio
        for (var a = 0; a < 8; a++) {
          (function (a) {
            var midi = c.arp[a % c.arp.length] + (a >= 4 ? 12 : 0);
            addEvt(p, bar, a * 0.5, function (t) {
              bell(t, midi, 0.014, { decay: 0.22, rev: engine.rev, dest: engine.bus, pan: a % 2 ? 0.32 : -0.32 });
            });
          })(a);
        }

        // a little fill at the end of phrases
        if (bar === 7 || bar === 15) {
          addEvt(p, bar, 3.25, function (t) { sleigh(t, 0.03, engine.bus, engine.rev); });
          addEvt(p, bar, 3.75, function (t) { sleigh(t, 0.036, engine.bus, engine.rev); });
        }
      })(bar);
    }

    for (var i = 0; i < MELODY.length; i++) {
      (function (m) {
        addEvt(p, m.bar, m.beat, function (t) {
          var midi = noteToMidi(m.note);
          bell(t, midi, 0.118, {
            decay: Math.max(0.45, m.dur * beatDur * 1.25 + 0.26),
            rev: engine.rev, dest: engine.bus, pan: -0.04, shimmer: true
          });
        });
      })(MELODY[i]);
    }
    return p;
  }

  function MusicEngine(kind, tempo) {
    this.kind = kind;
    this.tempo = tempo;
    this.beatDur = 60 / tempo;
    this.stepDur = this.beatDur / 4;
    this.bus = kind === 'calm' ? calmBus : festiveBus;
    this.rev = makeReverb(this.bus, kind === 'calm' ? 0.5 : 0.3, 0.95);
    this.pattern = kind === 'calm' ? buildCalmPattern(this) : buildFastPattern(this);
    this.running = false;
    this.timer = null;
    this.step = 0;
    this.nextTime = 0;
    this._tick = this.tick.bind(this);
  }

  MusicEngine.prototype.start = function (when) {
    if (this.running) return;
    this.running = true;
    this.step = 0;
    this.nextTime = Math.max(ctx.currentTime + 0.04, when || 0);
    this.tick();
    this.timer = global.setInterval(this._tick, 28);
  };

  MusicEngine.prototype.tick = function () {
    if (!this.running || !ctx) return;
    if (this.nextTime < ctx.currentTime - 0.6) this.nextTime = ctx.currentTime + 0.06;
    var horizon = ctx.currentTime + 0.16;
    var guard = 0;
    while (this.nextTime < horizon && guard++ < 40) {
      var events = this.pattern[this.step];
      for (var i = 0; i < events.length; i++) {
        try {
          events[i](this.nextTime);
        } catch (e) {
          // A single failed note must never stop the music.
          if (global.console && console.warn) console.warn('XmasAudio note skipped', e);
        }
      }
      this.nextTime += this.stepDur;
      this.step = (this.step + 1) % this.pattern.length;
    }
  };

  MusicEngine.prototype.stop = function () {
    this.running = false;
    if (this.timer) {
      global.clearInterval(this.timer);
      this.timer = null;
    }
  };

  /* -------------------------------- public API -------------------------------- */
  async function start() {
    if (!AC) return false;
    initContext();
    try {
      if (ctx.state !== 'running') await ctx.resume();
    } catch (e) { /* user gesture will retry */ }
    if (started) return true;
    started = true;
    mode = 'calm';
    var now = ctx.currentTime;
    master.gain.cancelScheduledValues(now);
    master.gain.setValueAtTime(Math.max(0.0001, master.gain.value), now);
    master.gain.exponentialRampToValueAtTime(muted ? 0.0001 : MASTER_LEVEL, now + 1.2);
    calmBus.gain.cancelScheduledValues(now);
    calmBus.gain.setValueAtTime(0.0001, now);
    calmBus.gain.exponentialRampToValueAtTime(1, now + 1.6);
    if (!calmEngine) calmEngine = new MusicEngine('calm', 72);
    calmEngine.start(now + 0.12);
    return true;
  }

  function toFestive() {
    if (!ctx || !started || mode === 'festive') return;
    mode = 'festive';
    var now = ctx.currentTime;
    calmBus.gain.cancelScheduledValues(now);
    calmBus.gain.setValueAtTime(Math.max(0.0001, calmBus.gain.value), now);
    calmBus.gain.exponentialRampToValueAtTime(0.0001, now + 2.1);
    festiveBus.gain.cancelScheduledValues(now);
    festiveBus.gain.setValueAtTime(0.0001, now);
    festiveBus.gain.exponentialRampToValueAtTime(1, now + 1.0);
    if (!festiveEngine) festiveEngine = new MusicEngine('festive', 132);
    festiveEngine.start(now + 0.14);
    if (calmEngine) {
      if (switchTimer) global.clearTimeout(switchTimer);
      switchTimer = global.setTimeout(function () {
        if (calmEngine) calmEngine.stop();
        switchTimer = null;
      }, 2400);
    }
  }

  function setMuted(value) {
    muted = !!value;
    if (!ctx) return;
    var now = ctx.currentTime;
    var g = master.gain;
    g.cancelScheduledValues(now);
    g.setValueAtTime(Math.max(0.0001, g.value), now);
    g.exponentialRampToValueAtTime(muted ? 0.0001 : MASTER_LEVEL, now + 0.28);
  }

  function isMuted() {
    return muted;
  }

  function suspend() {
    if (ctx && ctx.state === 'running') return ctx.suspend().catch(function () {});
    return Promise.resolve();
  }

  function resume() {
    if (ctx && started && ctx.state === 'suspended') return ctx.resume().catch(function () {});
    return Promise.resolve();
  }

  /* ------------------------------- sound effects ------------------------------- */
  function sfxGuarded() {
    return ctx && started && mode !== 'idle';
  }

  function sfxOrnament(midi) {
    if (!sfxGuarded()) return;
    var t = ctx.currentTime + 0.01;
    bell(t, midi, 0.12, { dest: sfxBus, rev: sfxRevIn, decay: 1.15, shimmer: true, pan: (Math.random() - 0.5) * 0.35 });
    if (midi >= 84) bell(t + 0.055, midi + 12, 0.028, { dest: sfxBus, rev: sfxRevIn, decay: 0.8 });
  }

  function sfxSnowflake() {
    if (!sfxGuarded()) return;
    var t = ctx.currentTime + 0.01;
    bell(t, 96, 0.075, { dest: sfxBus, rev: sfxRevIn, decay: 0.85, shimmer: true, pan: 0.16 });
    bell(t + 0.045, 100, 0.045, { dest: sfxBus, rev: sfxRevIn, decay: 0.75, pan: -0.24 });
    noiseHit(t, 0.014, 0.16, 'highpass', 6400, 0.7, sfxBus, sfxRevIn, 0.1, 0.01);
  }

  function sfxLantern(index) {
    if (!sfxGuarded()) return;
    var t = ctx.currentTime + 0.01;
    var scale = [72, 76, 79, 84, 88, 91, 96, 100];
    var midi = scale[index % scale.length];
    bell(t, midi, 0.12, { dest: sfxBus, rev: sfxRevIn, decay: 1.7, shimmer: true, pan: (index % 2 ? 0.22 : -0.22) });
    bell(t + 0.06, midi + 7, 0.045, { dest: sfxBus, rev: sfxRevIn, decay: 1.35, pan: (index % 2 ? -0.16 : 0.16) });
    // soft airy "flame catching" swell
    whoosh(t, 0.62, 0.036, sfxBus, sfxRevIn, 1500, 5200);
  }

  function sfxMilestone() {
    if (!sfxGuarded()) return;
    var t = ctx.currentTime + 0.015;
    var notes = [76, 79, 84, 88, 91, 96];
    for (var i = 0; i < notes.length; i++) {
      bell(t + i * 0.065, notes[i], 0.072, {
        dest: sfxBus, rev: sfxRevIn, decay: 1.35, shimmer: i % 2 === 0, pan: (i % 2 ? 0.25 : -0.25)
      });
    }
    whoosh(t, 0.8, 0.05, sfxBus, sfxRevIn, 900, 6200);
  }

  function sfxFinale() {
    if (!ctx || !started) return;
    var t = ctx.currentTime + 0.04;
    whoosh(t, 2.4, 0.13, sfxBus, sfxRevIn, 220, 7200);
    noiseHit(t + 0.2, 0.05, 2.0, 'highpass', 5600, 0.7, sfxBus, sfxRevIn, 0.1, 0.2);
    // grand run
    var notes = [60, 64, 67, 72, 76, 79, 84, 88, 91, 96, 100, 103];
    for (var i = 0; i < notes.length; i++) {
      bell(t + 0.15 + i * 0.085, notes[i], 0.095 - i * 0.002, {
        dest: sfxBus, rev: sfxRevIn, decay: 1.9, shimmer: i % 2 === 1, pan: (i % 2 ? 0.3 : -0.3)
      });
    }
    // warm final chord
    var chord = [72, 76, 79, 84, 88, 91];
    for (var c = 0; c < chord.length; c++) {
      bell(t + 1.35 + c * 0.025, chord[c], 0.052, {
        dest: sfxBus, rev: sfxRevIn, decay: 2.8, shimmer: c < 3, pan: (c - 2.5) * 0.12
      });
    }
    // deep soft boom
    var o = ctx.createOscillator();
    var g = ctx.createGain();
    o.type = 'sine';
    o.frequency.setValueAtTime(82, t);
    o.frequency.exponentialRampToValueAtTime(36, t + 0.9);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.2, t + 0.025);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 1.35);
    o.connect(g);
    g.connect(sfxBus);
    o.start(t);
    o.stop(t + 1.4);
  }

  function sfxSantaLaugh() {
    if (!sfxGuarded()) return;
    santaLaughs++;
    var t = ctx.currentTime + 0.04;

    // Let the laugh lead for a moment: duck the festive track gently.
    if (mode === 'festive' && festiveBus) {
      var now = ctx.currentTime;
      var bg = festiveBus.gain;
      bg.cancelScheduledValues(now);
      bg.setValueAtTime(Math.max(0.0001, bg.value), now);
      bg.linearRampToValueAtTime(0.58, now + 0.18);
      bg.setValueAtTime(0.58, now + 1.8);
      bg.linearRampToValueAtTime(1, now + 2.9);
    }

    // Sleigh bells and a soft arrival whoosh.
    var jingle = [96, 100, 103, 100, 96, 103, 108, 103];
    for (var j = 0; j < jingle.length; j++) {
      bell(t + 0.02 + j * 0.075, jingle[j], 0.030 - j * 0.0015, {
        dest: sfxBus, rev: sfxRevIn, decay: 0.5, pan: (j % 2 ? 0.28 : -0.28)
      });
    }
    whoosh(t - 0.1, 0.95, 0.040, sfxBus, sfxRevIn, 620, 2800);

    // A warm, synthesised "ho ho ho!" built from glottal sources and
    // parallel vowel formants (a band-limited cartoon Santa voice).
    var syllables = [
      { at: 0.26, dur: 0.30, f0: 132, gain: 0.20, pan: -0.12, shift: 1.00 },
      { at: 0.65, dur: 0.29, f0: 120, gain: 0.22, pan: 0.10, shift: 0.98 },
      { at: 1.03, dur: 0.31, f0: 110, gain: 0.23, pan: -0.06, shift: 0.96 },
      { at: 1.41, dur: 0.52, f0: 96, gain: 0.20, pan: 0.08, shift: 0.94 }
    ];
    for (var s = 0; s < syllables.length; s++) {
      (function (syl) {
        var start = t + syl.at;
        var env = ctx.createGain();
        env.gain.setValueAtTime(0.0001, start);
        env.gain.linearRampToValueAtTime(1, start + 0.04);
        env.gain.setValueAtTime(1, start + syl.dur * 0.46);
        env.gain.exponentialRampToValueAtTime(0.0001, start + syl.dur);

        var osc = ctx.createOscillator();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(syl.f0, start);
        osc.frequency.exponentialRampToValueAtTime(syl.f0 * 0.82, start + syl.dur);
        var sub = ctx.createOscillator();
        sub.type = 'triangle';
        sub.frequency.setValueAtTime(syl.f0 * 0.5, start);
        sub.frequency.exponentialRampToValueAtTime(syl.f0 * 0.42, start + syl.dur);
        var vib = ctx.createOscillator();
        vib.frequency.value = 5.4 + s * 0.25;
        var vibGain = ctx.createGain();
        vibGain.gain.value = syl.f0 * 0.018;
        vib.connect(vibGain);
        vibGain.connect(osc.frequency);
        osc.connect(env);
        sub.connect(env);

        // breathy onset / air around the vowel
        var breath = ctx.createBufferSource();
        breath.buffer = noiseBuffer;
        breath.loop = true;
        var bf = ctx.createBiquadFilter();
        bf.type = 'bandpass';
        bf.frequency.value = 1250 * syl.shift;
        bf.Q.value = 0.7;
        var bgain = ctx.createGain();
        bgain.gain.value = 0.18;
        breath.connect(bf);
        bf.connect(bgain);
        bgain.connect(env);

        var mix = ctx.createGain();
        mix.gain.value = 1;
        var formants = [
          { f: 440 * syl.shift, q: 3.8, g: 0.95 },
          { f: 850 * syl.shift, q: 5.2, g: 0.5 },
          { f: 2500 * syl.shift, q: 7.0, g: 0.16 }
        ];
        for (var f = 0; f < formants.length; f++) {
          var bp = ctx.createBiquadFilter();
          bp.type = 'bandpass';
          bp.frequency.value = formants[f].f;
          bp.Q.value = formants[f].q;
          var fg = ctx.createGain();
          fg.gain.value = formants[f].g;
          env.connect(bp);
          bp.connect(fg);
          fg.connect(mix);
        }
        var body = ctx.createBiquadFilter();
        body.type = 'lowpass';
        body.frequency.value = 380;
        body.Q.value = 0.55;
        var bodyGain = ctx.createGain();
        bodyGain.gain.value = 0.55;
        env.connect(body);
        body.connect(bodyGain);
        bodyGain.connect(mix);

        var out = ctx.createGain();
        out.gain.value = syl.gain;
        mix.connect(out);
        connectOut(out, sfxBus, sfxRevIn, syl.pan);

        osc.start(start);
        sub.start(start);
        vib.start(start);
        breath.start(start, Math.random() * 1.1);
        osc.stop(start + syl.dur + 0.04);
        sub.stop(start + syl.dur + 0.04);
        vib.stop(start + syl.dur + 0.04);
        breath.stop(start + syl.dur + 0.04);
      })(syllables[s]);
    }
  }

  function sfxGift(variant) {
    if (!sfxGuarded()) return;
    var t = ctx.currentTime + 0.01;
    var chords = [[60, 64, 67], [62, 66, 69], [65, 69, 72], [67, 71, 74]];
    var c = chords[variant % chords.length];
    // pop
    var o = ctx.createOscillator();
    var g = ctx.createGain();
    o.type = 'sine';
    o.frequency.setValueAtTime(180, t);
    o.frequency.exponentialRampToValueAtTime(75, t + 0.12);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.22, t + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.24);
    o.connect(g);
    g.connect(sfxBus);
    o.start(t);
    o.stop(t + 0.28);
    noiseHit(t + 0.01, 0.055, 0.14, 'highpass', 3000, 0.7, sfxBus, sfxRevIn, 0.2, 0.004);
    for (var i = 0; i < c.length; i++) {
      bell(t + 0.14 + i * 0.055, c[i] + 12, 0.075, { dest: sfxBus, rev: sfxRevIn, decay: 1.0, shimmer: true, pan: (i - 1) * 0.24 });
    }
  }

  function sfxStar() {
    if (!sfxGuarded()) return;
    var t = ctx.currentTime + 0.015;
    var notes = [72, 76, 79, 84, 88, 91, 96];
    for (var i = 0; i < notes.length; i++) {
      bell(t + i * 0.072, notes[i], 0.105 - i * 0.006, {
        dest: sfxBus, rev: sfxRevIn, decay: 1.55, shimmer: i < 4, pan: (i % 2 ? 0.25 : -0.25)
      });
    }
    whoosh(t, 0.95, 0.085, sfxBus, sfxRevIn, 550, 6800);
    // soft low boom
    var o = ctx.createOscillator();
    var g = ctx.createGain();
    o.type = 'sine';
    o.frequency.setValueAtTime(95, t);
    o.frequency.exponentialRampToValueAtTime(42, t + 0.4);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.16, t + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.55);
    o.connect(g);
    g.connect(sfxBus);
    o.start(t);
    o.stop(t + 0.6);
  }

  function sfxExpand() {
    if (!ctx || !started) return;
    var t = ctx.currentTime + 0.02;
    whoosh(t, 1.25, 0.11, sfxBus, sfxRevIn, 300, 5600);
    var notes = [60, 64, 67, 72, 76, 79, 84, 88, 91, 96];
    for (var i = 0; i < notes.length; i++) {
      bell(t + 0.08 + i * 0.075, notes[i], 0.085, {
        dest: sfxBus, rev: sfxRevIn, decay: 1.45, shimmer: i % 2 === 0, pan: (i % 2 ? -0.25 : 0.25)
      });
    }
    var o = ctx.createOscillator();
    var g = ctx.createGain();
    o.type = 'sine';
    o.frequency.setValueAtTime(78, t);
    o.frequency.exponentialRampToValueAtTime(38, t + 0.55);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.18, t + 0.018);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.8);
    o.connect(g);
    g.connect(sfxBus);
    o.start(t);
    o.stop(t + 0.85);
  }

  function sfxComplete() {
    if (!sfxGuarded()) return;
    var t = ctx.currentTime + 0.01;
    var notes = [72, 74, 76, 79, 81, 84, 86, 88, 91, 96, 100];
    for (var i = 0; i < notes.length; i++) {
      bell(t + i * 0.062, notes[i], 0.075, { dest: sfxBus, rev: sfxRevIn, decay: 1.6, shimmer: true, pan: (i % 2 ? 0.3 : -0.3) });
    }
    whoosh(t, 1.3, 0.09, sfxBus, sfxRevIn, 400, 7200);
  }

  function getState() {
    return {
      supported: !!AC,
      started: started,
      mode: mode,
      muted: muted,
      contextState: ctx ? ctx.state : 'none',
      calmRunning: !!(calmEngine && calmEngine.running),
      festiveRunning: !!(festiveEngine && festiveEngine.running),
      calmBpm: 72,
      festiveBpm: 132,
      santaLaughs: santaLaughs
    };
  }

  global.XmasAudio = {
    start: start,
    toFestive: toFestive,
    setMuted: setMuted,
    isMuted: isMuted,
    suspend: suspend,
    resume: resume,
    sfxOrnament: sfxOrnament,
    sfxSnowflake: sfxSnowflake,
    sfxLantern: sfxLantern,
    sfxMilestone: sfxMilestone,
    sfxGift: sfxGift,
    sfxStar: sfxStar,
    sfxExpand: sfxExpand,
    sfxComplete: sfxComplete,
    sfxFinale: sfxFinale,
    sfxSantaLaugh: sfxSantaLaugh,
    getState: getState
  };
})(window);
