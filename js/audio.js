/* Focus Nook - sound. Every soundscape, note and effect is made here with the
   browser's audio tools, so there are no recordings and nothing to download. */
(function () {
  'use strict';
  const NS = window.FN;

  const LIST = [
    { id: 'off', name: 'Quiet' },
    { id: 'rain', name: 'Rain on the window' },
    { id: 'fire', name: 'Fireplace' },
    { id: 'forest', name: 'Forest morning' },
    { id: 'cafe', name: 'Cafe murmur' },
    { id: 'crickets', name: 'Crickets at night' },
    { id: 'lofi', name: 'Lo-fi radio' },
  ];

  let ctx = null;
  let master = null;
  let ambient = null;
  let sfxBus = null;
  let volume = 0.6;
  let sfxOn = true;
  let running = null;      // the soundscape that is playing
  let timer = 0;

  const LOOKAHEAD = 1.6;   // seconds of events planned ahead, so a throttled tab keeps the sound going
  const freq = (midi) => 440 * 2 ** ((midi - 69) / 12);
  const rand = (a, b) => a + Math.random() * (b - a);
  const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];

  /* ---------- building blocks, usable on any audio context ---------- */
  function noise(ac, kind) {
    const rate = ac.sampleRate;
    const len = rate * 6;
    const fade = rate * 0.5;
    const buf = ac.createBuffer(1, len, rate);
    const d = buf.getChannelData(0);
    const raw = new Float32Array(len + fade);
    let b0 = 0; let b1 = 0; let b2 = 0; let b3 = 0; let b4 = 0; let b5 = 0; let b6 = 0; let last = 0;
    for (let i = 0; i < raw.length; i++) {
      const w = Math.random() * 2 - 1;
      if (kind === 'brown') {
        last = (last + 0.02 * w) / 1.02;
        raw[i] = last * 3.5;
      } else if (kind === 'pink') {
        b0 = 0.99886 * b0 + w * 0.0555179;
        b1 = 0.99332 * b1 + w * 0.0750759;
        b2 = 0.969 * b2 + w * 0.153852;
        b3 = 0.8665 * b3 + w * 0.3104856;
        b4 = 0.55 * b4 + w * 0.5329522;
        b5 = -0.7616 * b5 - w * 0.016898;
        raw[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362) * 0.11;
        b6 = w * 0.115926;
      } else raw[i] = w;
    }
    // blend the tail into the head so the loop joins without a click
    for (let i = 0; i < len; i++) d[i] = i < fade ? raw[i] * (i / fade) + raw[len + i] * (1 - i / fade) : raw[i];
    return buf;
  }
  // a looped noise bed through a chain of filters: [type, frequency, Q]
  function bed(ac, buffer, filters, gain, dest) {
    const src = ac.createBufferSource();
    src.buffer = buffer;
    src.loop = true;
    let node = src;
    for (const f of filters) {
      const bq = ac.createBiquadFilter();
      bq.type = f[0];
      bq.frequency.value = f[1];
      if (f[2]) bq.Q.value = f[2];
      node.connect(bq);
      node = bq;
    }
    const g = ac.createGain();
    g.gain.value = gain;
    node.connect(g);
    g.connect(dest);
    src.start();
    return { src, gain: g };
  }
  function wobble(ac, target, rate, depth, at, until) {
    // slow movement in a setting, for wind, flames and vibrato
    const lfo = ac.createOscillator();
    lfo.frequency.value = rate;
    const g = ac.createGain();
    g.gain.value = depth;
    lfo.connect(g);
    g.connect(target);
    lfo.start(at || 0);
    if (until) lfo.stop(until);
    return lfo;
  }
  function tone(ac, dest, o) {
    const osc = ac.createOscillator();
    const g = ac.createGain();
    osc.type = o.type || 'sine';
    osc.frequency.setValueAtTime(o.freq, o.at);
    if (o.end && o.end !== o.freq) osc.frequency.exponentialRampToValueAtTime(o.end, o.at + o.dur);
    g.gain.setValueAtTime(0.0001, o.at);
    g.gain.exponentialRampToValueAtTime(o.gain, o.at + (o.attack || 0.008));
    g.gain.exponentialRampToValueAtTime(0.0001, o.at + o.dur);
    osc.connect(g);
    g.connect(dest);
    osc.start(o.at);
    osc.stop(o.at + o.dur + 0.05);
    return { osc, gain: g };
  }
  function hiss(ac, dest, buffer, o) {
    const src = ac.createBufferSource();
    src.buffer = buffer;
    const f = ac.createBiquadFilter();
    f.type = o.filter || 'bandpass';
    f.frequency.value = o.freq || 2000;
    f.Q.value = o.q || 0.7;
    const g = ac.createGain();
    g.gain.setValueAtTime(0.0001, o.at);
    g.gain.exponentialRampToValueAtTime(o.gain, o.at + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0001, o.at + o.dur);
    src.connect(f);
    f.connect(g);
    g.connect(dest);
    src.start(o.at, Math.random() * 4, o.dur + 0.05);
    return { src, gain: g };
  }

  /* ---------- soundscapes ---------- */
  // Each one returns looping beds, random events with their spacing, and (for music) bars to lay out.
  function build(id, ac, out, bufs) {
    const g = { beds: [], events: [], bars: null };
    const white = bufs.white;
    const brown = bufs.brown;
    const pink = bufs.pink;
    if (id === 'rain') {
      g.beds.push(bed(ac, pink, [['bandpass', 2400, 0.4]], 0.5, out));
      g.beds.push(bed(ac, brown, [['lowpass', 320, 0.5]], 0.35, out));
      g.events.push({ gap: [0.05, 0.2], fire: (t) => tone(ac, out, { freq: rand(1400, 3600), end: rand(900, 1800), at: t, dur: rand(0.03, 0.07), gain: 0.05 }) });
      g.events.push({ gap: [0.4, 1.6], fire: (t) => tone(ac, out, { freq: rand(520, 760), end: rand(300, 420), at: t, dur: 0.09, gain: 0.06 }) });
    } else if (id === 'fire') {
      const b = bed(ac, brown, [['lowpass', 220, 0.6]], 0.45, out);
      g.beds.push(b);
      g.beds.push({ src: wobble(ac, b.gain.gain, 0.5, 0.22) });
      g.events.push({ gap: [0.06, 0.4], fire: (t) => hiss(ac, out, white, { freq: rand(1800, 4200), q: 1.5, at: t, dur: rand(0.008, 0.03), gain: rand(0.08, 0.3), filter: 'bandpass' }) });
      g.events.push({ gap: [0.5, 2.2], fire: (t) => hiss(ac, out, white, { freq: 700, q: 0.8, at: t, dur: 0.05, gain: 0.25, filter: 'lowpass' }) });
    } else if (id === 'forest') {
      const wind = bed(ac, pink, [['bandpass', 500, 0.25]], 0.6, out);
      g.beds.push(wind);
      g.beds.push({ src: wobble(ac, wind.gain.gain, 0.08, 0.3, 0.5), gain: wind.gain });
      g.beds.push(bed(ac, pink, [['bandpass', 1400, 0.3]], 0.08, out));
      const bird = (t) => {
        const base = rand(2200, 3600);
        const up = Math.random() < 0.5;
        const n = 2 + Math.floor(Math.random() * 3);
        for (let i = 0; i < n; i++) {
          const at = t + i * 0.11;
          tone(ac, out, { freq: up ? base : base * 1.25, end: up ? base * 1.3 : base, at, dur: 0.09, gain: 0.035 });
        }
      };
      g.events.push({ gap: [1.2, 4.5], fire: bird });
      g.events.push({ gap: [2.5, 7], fire: (t) => tone(ac, out, { freq: rand(180, 260), end: rand(120, 160), at: t, dur: 0.5, gain: 0.05, type: 'triangle', attack: 0.1 }) });
    } else if (id === 'cafe') {
      const murmur = bed(ac, brown, [['bandpass', 380, 0.6]], 0.65, out);
      g.beds.push(murmur);
      g.beds.push({ src: wobble(ac, murmur.gain.gain, 0.35, 0.2) });
      g.beds.push(bed(ac, pink, [['bandpass', 1100, 0.4]], 0.05, out));
      // a voice: a wavering tone that rises and falls, too quiet for words
      g.events.push({ gap: [0.9, 3], fire: (t) => {
        const f = rand(150, 260);
        const dur = rand(0.35, 0.9);
        const v = tone(ac, out, { freq: f, end: f * rand(0.85, 1.2), at: t, dur, gain: 0.035, type: 'sawtooth', attack: 0.08 });
        wobble(ac, v.osc.frequency, rand(4, 7), 9, t, t + dur + 0.1);
      } });
      g.events.push({ gap: [2.5, 7], fire: (t) => tone(ac, out, { freq: rand(2400, 3800), at: t, dur: 0.18, gain: 0.03 }) });
    } else if (id === 'crickets') {
      g.beds.push(bed(ac, pink, [['lowpass', 260, 0.4]], 0.3, out));
      const chirp = (t) => {
        const f = rand(3900, 4500);
        for (let i = 0; i < 3; i++) tone(ac, out, { freq: f, at: t + i * 0.065, dur: 0.04, gain: 0.12, attack: 0.004 });
      };
      g.events.push({ gap: [0.5, 1.1], fire: chirp });
      g.events.push({ gap: [0.7, 1.5], fire: (t) => chirp(t + 0.2) });
    } else if (id === 'lofi') {
      const beat = 60 / 74;
      const CHORDS = [
        { bass: 38, notes: [53, 57, 60, 64] },
        { bass: 43, notes: [52, 57, 59, 62] },
        { bass: 36, notes: [52, 55, 59, 62] },
        { bass: 45, notes: [52, 55, 60, 64] },
      ];
      const SCALE = [62, 64, 65, 67, 69, 71, 72, 74, 76, 77, 79, 81];
      // the keys and the bass share a soft filter so nothing is bright
      const keys = ac.createBiquadFilter();
      keys.type = 'lowpass';
      keys.frequency.value = 1500;
      keys.connect(out);
      const vinyl = bed(ac, white, [['highpass', 6000, 0.5]], 0.012, out);
      g.beds.push(vinyl);
      g.events.push({ gap: [0.15, 0.9], fire: (t) => hiss(ac, out, white, { freq: rand(2000, 7000), q: 2, at: t, dur: 0.012, gain: rand(0.02, 0.07), filter: 'bandpass' }) });
      g.bars = (t0, count) => {
        for (let bar = 0; bar < count; bar++) {
          const t = t0 + bar * beat * 4;
          const chord = CHORDS[bar % 4];
          const key = (midi, at, gain, dur) => {
            tone(ac, keys, { freq: freq(midi), at, dur, gain, type: 'sine', attack: 0.012 });
            tone(ac, keys, { freq: freq(midi) * 2.003, at, dur: dur * 0.7, gain: gain * 0.25, type: 'triangle', attack: 0.012 });
          };
          for (const [off, gain] of [[0, 0.125], [1.75, 0.085]]) {
            chord.notes.forEach((midi, i) => key(midi, t + off * beat + i * 0.022, gain, 1.9));
          }
          tone(ac, out, { freq: freq(chord.bass), at: t, dur: beat * 1.1, gain: 0.36, type: 'triangle', attack: 0.01 });
          if (bar % 2) tone(ac, out, { freq: freq(chord.bass + 7), at: t + beat * 2.5, dur: beat * 0.6, gain: 0.22, type: 'triangle' });
          // drums
          for (const b of bar % 2 ? [0, 2, 2.75] : [0, 2]) tone(ac, out, { freq: 120, end: 44, at: t + b * beat, dur: 0.16, gain: 0.6 });
          for (const b of [1, 3]) hiss(ac, out, white, { freq: 1700, q: 0.6, at: t + b * beat, dur: 0.11, gain: 0.15 });
          for (let e = 0; e < 8; e++) {
            const swing = e % 2 ? 0.07 : 0;
            hiss(ac, out, white, { freq: 9000, q: 0.5, at: t + e * beat * 0.5 + swing, dur: 0.028, gain: e % 2 ? 0.045 : 0.026, filter: 'highpass' });
          }
          // a few melody notes, kept sparse
          for (let e = 1; e < 8; e++) {
            if (Math.random() > 0.24) continue;
            const midi = e % 4 === 2 ? pick(chord.notes.map((n) => n + 12)) : pick(SCALE);
            const len = rand(0.35, 0.8);
            const v = tone(ac, keys, { freq: freq(midi), at: t + e * beat * 0.5 + (e % 2 ? 0.07 : 0), dur: len, gain: 0.09, type: 'sine', attack: 0.02 });
            wobble(ac, v.osc.frequency, 5.2, 3.5, t, t + len + 0.1);
          }
        }
      };
    }
    return g;
  }

  /* ---------- the live player ---------- */
  function ensure() {
    if (ctx) return ctx;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
    master = ctx.createGain();
    master.connect(ctx.destination);
    ambient = ctx.createGain();
    ambient.gain.value = 0;
    ambient.connect(master);
    sfxBus = ctx.createGain();
    sfxBus.gain.value = 0.5;
    sfxBus.connect(master);
    applyVolume();
    return ctx;
  }
  function applyVolume() {
    if (master) master.gain.value = volume * volume * 0.9;
  }
  function unlock() {
    const c = ensure();
    if (c && c.state === 'suspended') c.resume().catch(() => {});
  }
  function teardown() {
    if (!running) return;
    clearInterval(timer);
    const r = running;
    running = null;
    const t = ctx.currentTime;
    r.out.gain.cancelScheduledValues(t);
    r.out.gain.setValueAtTime(r.out.gain.value, t);
    r.out.gain.linearRampToValueAtTime(0, t + 0.7);
    setTimeout(() => r.stopAll(), 800);
  }
  function play(id) {
    const c = ensure();
    if (!id || id === 'off') {
      stop();
      return;
    }
    if (running && running.id === id) return;
    teardown();
    if (!c) return;
    unlock();
    if (!NS.Audio.buffers) {
      NS.Audio.buffers = { white: noise(c, 'white'), brown: noise(c, 'brown'), pink: noise(c, 'pink') };
    }
    const out = ctx.createGain();
    out.gain.value = 0;
    out.connect(ambient);
    const plan = build(id, ctx, out, NS.Audio.buffers);
    const r = { id, out, stopAll: () => {} };
    const live = plan.beds.map((b) => b.src);
    r.stopAll = () => {
      live.forEach((n) => { try { n.stop(); n.disconnect(); } catch (e) { // already stopped
      } });
      try { out.disconnect(); } catch (e) { // already disconnected
      }
    };
    ambient.gain.cancelScheduledValues(ctx.currentTime);
    ambient.gain.setTargetAtTime(1, ctx.currentTime, 0.25);
    running = r;
    // lay out music bars and random events just ahead of the play head
    let nexts = plan.events.map((e) => ({ e, next: ctx.currentTime + rand(0.05, 0.4) }));
    let barAt = ctx.currentTime + 0.12;
    const step = () => {
      if (running !== r || ctx.state !== 'running') return;
      const until = ctx.currentTime + LOOKAHEAD;
      for (const n of nexts) {
        while (n.next < until) {
          n.e.fire(n.next);
          n.next += rand(n.e.gap[0], n.e.gap[1]);
        }
      }
      if (plan.bars) {
        const barLen = (60 / 74) * 4;
        while (barAt < until) {
          plan.bars(barAt, 1);
          barAt += barLen;
        }
      }
    };
    step();
    timer = setInterval(step, 250);
  }
  function stop() {
    if (running) teardown();
    if (ambient && ctx) ambient.gain.setTargetAtTime(0, ctx.currentTime, 0.2);
  }
  function resume() {
    unlock();
  }
  function setVolume(v) {
    volume = Math.max(0, Math.min(1, Number(v) || 0));
    applyVolume();
  }

  /* ---------- effects ---------- */
  const SFX = {
    click: (t) => tone(ctx, sfxBus, { freq: 660, at: t, dur: 0.05, gain: 0.12, type: 'triangle' }),
    start: (t) => {
      tone(ctx, sfxBus, { freq: 523, at: t, dur: 0.12, gain: 0.16, type: 'triangle' });
      tone(ctx, sfxBus, { freq: 784, at: t + 0.11, dur: 0.2, gain: 0.16, type: 'triangle' });
    },
    done: (t) => [523, 659, 784, 1047].forEach((f, i) => {
      tone(ctx, sfxBus, { freq: f, at: t + i * 0.12, dur: 0.7, gain: 0.16 });
      tone(ctx, sfxBus, { freq: f * 2, at: t + i * 0.12, dur: 0.35, gain: 0.04 });
    }),
    bell: (t) => {
      tone(ctx, sfxBus, { freq: 880, at: t, dur: 0.9, gain: 0.14 });
      tone(ctx, sfxBus, { freq: 1320, at: t, dur: 0.5, gain: 0.04 });
    },
    sad: (t) => {
      const v = tone(ctx, sfxBus, { freq: 392, end: 294, at: t, dur: 0.7, gain: 0.12, type: 'triangle', attack: 0.04 });
      wobble(ctx, v.osc.frequency, 7, 6, t, t + 0.8);
      tone(ctx, sfxBus, { freq: 294, end: 233, at: t + 0.45, dur: 0.6, gain: 0.1, type: 'triangle', attack: 0.04 });
    },
    buy: (t) => {
      tone(ctx, sfxBus, { freq: 988, at: t, dur: 0.07, gain: 0.14, type: 'triangle' });
      tone(ctx, sfxBus, { freq: 1319, at: t + 0.07, dur: 0.16, gain: 0.14, type: 'triangle' });
    },
    nope: (t) => tone(ctx, sfxBus, { freq: 196, end: 165, at: t, dur: 0.14, gain: 0.1, type: 'triangle' }),
    peek: (t) => tone(ctx, sfxBus, { freq: 440, end: 494, at: t, dur: 0.12, gain: 0.1, type: 'sine', attack: 0.02 }),
    soft: (t) => {
      tone(ctx, sfxBus, { freq: 659, at: t, dur: 0.1, gain: 0.1, type: 'triangle' });
      tone(ctx, sfxBus, { freq: 523, at: t + 0.1, dur: 0.16, gain: 0.1, type: 'triangle' });
    },
  };
  function sfx(name) {
    if (!sfxOn || !SFX[name]) return;
    const c = ensure();
    if (!c || c.state !== 'running') return;
    try {
      SFX[name](c.currentTime + 0.005);
    } catch (e) {
      // a closed context: the effect is simply skipped
    }
  }

  NS.Audio = {
    LIST,
    unlock,
    play,
    stop,
    resume,
    setVolume,
    sfx,
    current: () => (running ? running.id : 'off'),
    setSfx: (on) => { sfxOn = !!on; },
    setVolumeValue: setVolume,
    // Renders a soundscape without speakers, for the self-test.
    async render(id, seconds) {
      const rate = 44100;
      const oc = new OfflineAudioContext(1, Math.ceil(rate * seconds), rate);
      const out = oc.createGain();
      out.gain.value = 1;
      out.connect(oc.destination);
      const plan = build(id, oc, out, { white: noise(oc, 'white'), brown: noise(oc, 'brown'), pink: noise(oc, 'pink') });
      if (plan.bars) plan.bars(0.05, Math.ceil(seconds / ((60 / 74) * 4)) + 1);
      let nexts = plan.events.map((e) => ({ e, next: rand(0.05, 0.4) }));
      for (const n of nexts) while (n.next < seconds) { n.e.fire(n.next); n.next += rand(n.e.gap[0], n.e.gap[1]); }
      const buf = await oc.startRendering();
      const d = buf.getChannelData(0);
      let peak = 0;
      let sum = 0;
      for (let i = 0; i < d.length; i++) { const a = Math.abs(d[i]); if (a > peak) peak = a; sum += d[i] * d[i]; }
      return { peak, rms: Math.sqrt(sum / d.length) };
    },
  };
})();
