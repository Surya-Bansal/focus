/* Focus Nook - the room scene: paints the room, the buddy and everything that
   moves onto a small stage, then scales it up to each screen. */
(function () {
  'use strict';
  const NS = window.FN;
  const R = NS.raster;
  const B = NS.Buddy;
  const I = NS.items;
  const W = I.W;
  const H = I.H;
  const GROUND = 98;   // the row the buddy sits on
  const BX = 80;       // the buddy's column
  const BALL_X = 108;  // the yarn ball, in its basket
  const OUT = { x: 0, y: 0, w: W, h: H };        // whole room
  const IN = { x: 40, y: 56, w: 80, h: 64 };     // close-up on the buddy
  const LOOK = [0, 1, 0, -1];

  const stage = R.makeCanvas(W, H);
  const ctx = stage.getContext('2d');
  const S = new R.Pen(ctx, 0, 0);
  const room = R.makeCanvas(W, H);
  const roomPen = new R.Pen(room.getContext('2d'), 0, 0);
  const tint = R.makeCanvas(W, H);
  const TINTS = { night: 'rgba(22,28,70,0.34)', dusk: 'rgba(150,70,80,0.13)', dawn: 'rgba(170,100,110,0.09)' };
  let cacheKey = '';
  let zoom = { value: 1, from: 1, to: 1, start: 0 };

  /* ---------- time of day ---------- */
  // Sunrise and sunset for a mid-latitude place on the clock's own meridian.
  // It is an estimate for the view from the window, good to about 20 minutes.
  function daylight(date) {
    const jan = new Date(date.getFullYear(), 0, 1);
    const jul = new Date(date.getFullYear(), 6, 1);
    const std = Math.max(jan.getTimezoneOffset(), jul.getTimezoneOffset());
    const clockShift = (std - date.getTimezoneOffset()) / 60;
    const day = Math.floor((date - jan) / 86400000);
    const decl = (-23.44 * Math.cos(((2 * Math.PI) / 365) * (day + 10)) * Math.PI) / 180;
    const half = (Math.acos(-Math.tan((40 * Math.PI) / 180) * Math.tan(decl)) / Math.PI) * 12;
    return { rise: 12 + clockShift - half, set: 12 + clockShift + half };
  }
  function bucketOf(date) {
    const h = date.getHours() + date.getMinutes() / 60;
    const sun = daylight(date);
    if (h < sun.rise - 0.75 || h >= sun.set + 0.75) return 'night';
    if (h < sun.rise + 0.75) return 'dawn';
    if (h >= sun.set - 0.75) return 'dusk';
    return 'day';
  }

  /* ---------- the still part of the room ---------- */
  function buildRoom(map, bucket, lampOn) {
    const env = { bucket, hour: 0, minute: 0, second: 0, rain: false };
    roomPen.ctx.clearRect(0, 0, W, H);
    for (const slot of I.PAINT_ORDER) {
      const item = I.byId[map[slot]];
      if (item && item.draw && !item.anim) item.draw(roomPen, 0, env);
    }
    const tc = tint.getContext('2d');
    tc.clearRect(0, 0, W, H);
    tintOn = false;
    if (TINTS[bucket] && lampOn) {
      tintOn = true;
      tc.fillStyle = TINTS[bucket];
      tc.fillRect(0, 0, W, H);
      // the lamp pushes the dark back
      tc.globalCompositeOperation = 'destination-out';
      const g = tc.createRadialGradient(BX, 22, 4, BX, 22, 84);
      g.addColorStop(0, 'rgba(0,0,0,1)');
      g.addColorStop(1, 'rgba(0,0,0,0)');
      tc.fillStyle = g;
      tc.fillRect(0, 0, W, H);
      tc.globalCompositeOperation = 'source-over';
    }
  }
  let tintOn = false;

  /* ---------- small actors ---------- */
  const { shade } = R;
  function disc(P, cx, cy, rx, ry, fill, line) {
    const bx = Math.ceil(rx) + 1;
    const by = Math.ceil(ry) + 1;
    const m = new R.Mask(2 * bx + 2, 2 * by + 2).ellipse(bx + 0.5, by + 0.5, rx, ry);
    const q = P.at(cx - bx, cy - by);
    if (line) m.dilate(1).paint(q, line);
    m.paint(q, fill);
  }
  function yarnBall(P, cx, cy, r, colour) {
    if (r < 1) return;
    disc(P, cx, cy, r, r, colour, shade(colour, -0.4));
    if (r >= 4) {
      const dark = shade(colour, -0.22);
      for (let i = -1; i <= 1; i++) {
        for (let x = -r + 1; x < r; x++) {
          const y = Math.round(i * r * 0.42 + Math.sin((x / r) * 1.7) * 1.3);
          if (x * x + y * y <= (r - 1) * (r - 1)) P.px(cx + x, cy + y, dark);
        }
      }
      P.px(cx - 2, cy - 3, shade(colour, 0.3));
      P.px(cx - 1, cy - 3, shade(colour, 0.3));
    }
  }
  function thread(P, from, to, colour) {
    // a line that sags a little, drawn as short straight steps
    const steps = 14;
    let px = from.x;
    let py = from.y;
    for (let i = 1; i <= steps; i++) {
      const k = i / steps;
      const x = from.x + (to.x - from.x) * k;
      const y = from.y + (to.y - from.y) * k + Math.sin(k * Math.PI) * 5;
      P.line(px, py, x, y, colour);
      px = x;
      py = y;
    }
  }
  const SPARKS = ['#F9D65C', '#F3A6C0', '#A8E0CF', '#FFFFFF', '#F2C14E'];

  // Turns what the app wants ("focus", "cheer", "sad"...) into drawing options.
  function act(v, t) {
    const o = { skin: v.skin, scarf: v.scarf, yarn: v.yarn, x: BX, y: GROUND, t };
    const rows = Math.round((v.progress || 0) * B.MAX_ROWS);
    switch (v.mode) {
      case 'wave':
        o.pose = 'wave';
        o.face = 'happy';
        o.frame = Math.floor(t * 4) % 2;
        break;
      case 'focus':
        o.pose = 'knit';
        o.frame = Math.floor(t * 2.2) % 2;
        o.work = rows;
        break;
      case 'plead':
        o.pose = 'plead';
        o.work = rows;
        break;
      case 'cheer':
        o.pose = 'cheer';
        o.dy = Math.floor(t * 6) % 2 ? -2 : 0;
        break;
      case 'sad': {
        o.pose = 'sad';
        const k = Math.min(1, Math.max(0, (t - (v.since || t)) / 1.5));
        o.work = Math.round((v.workAtStop || 0) * (1 - k));
        o.frame = Math.floor(t * 3) % 2;
        break;
      }
      case 'tea':
        o.pose = 'tea';
        break;
      case 'sleep':
        o.pose = 'sleep';
        o.frame = Math.floor(t / 1.5) % 2;
        break;
      default:
        o.pose = 'sit';
        o.dy = Math.floor(t / 1.7) % 2;
        o.look = LOOK[Math.floor(t / 3.3) % LOOK.length];
        if (t % 4.2 < 0.14) o.face = 'blink';
    }
    return o;
  }

  /* ---------- one frame ---------- */
  // v: { mode, room, skin, scarf, progress, yarn, since, workAtStop, bucket, lampOn, rain }
  function draw(v, t, date) {
    const bucket = v.bucket || 'day';
    const key = JSON.stringify(v.room) + '|' + bucket + '|' + (v.lampOn ? 1 : 0);
    if (key !== cacheKey) {
      buildRoom(v.room, bucket, v.lampOn);
      cacheKey = key;
    }
    ctx.clearRect(0, 0, W, H);
    ctx.drawImage(room, 0, 0);
    const env = { bucket, hour: date.getHours(), minute: date.getMinutes(), second: date.getSeconds(), rain: !!v.rain };
    for (const slot of I.PAINT_ORDER) {
      const item = I.byId[v.room[slot]];
      if (item && item.anim && item.draw) item.draw(S, t, env);
    }
    if (tintOn) ctx.drawImage(tint, 0, 0);
    if (v.noBuddy) return after(v);

    const o = act(v, t);
    const knitting = v.mode === 'focus' || v.mode === 'plead';
    const ball = v.mode === 'idle' || v.mode === 'wave' ? 5 : knitting ? Math.max(1, 6 - Math.round((v.progress || 0) * 4.2)) : 0;
    if (ball) yarnBall(S, BALL_X, 90 - ball, ball, v.yarn || B.SCARF);
    B.draw(S, o);
    if (knitting && ball) thread(S, { x: BALL_X - ball, y: 90 - ball }, B.threadStart(o), shade(v.yarn || B.SCARF, -0.08));
    if (v.mode === 'cheer') {
      for (let i = 0; i < 16; i++) {
        const rise = (t * 26 + i * 9.7) % 58;
        const sx = 46 + ((i * 37) % 68) + Math.round(Math.sin(t * 3 + i) * 2);
        const sy = 104 - rise;
        if (sy < 52 || sy > 124) continue;
        S.rect(sx, sy, 2, 2, SPARKS[i % SPARKS.length]);
        if (i % 3 === 0) S.px(sx + 1, sy - 1, SPARKS[i % SPARKS.length]);
      }
    }
    after(v);
  }
  // A white-and-coral outline marks the spot being decorated.
  function after(v) {
    const a = v.highlight;
    if (!a) return;
    S.frame(a[0], a[1], a[2], a[3], '#FFFFFF');
    S.frame(a[0] - 1, a[1] - 1, a[2] + 2, a[3] + 2, '#EF8354');
  }
  // Copies part of the stage into another canvas, enlarged by a whole number.
  function grab(canvas, x, y, w, h, k) {
    canvas.width = w * k;
    canvas.height = h * k;
    const c = canvas.getContext('2d');
    c.imageSmoothingEnabled = false;
    c.drawImage(stage, x, y, w, h, 0, 0, w * k, h * k);
  }

  /* ---------- showing the stage ---------- */
  const canvases = new Set();
  function fit(canvas, maxW, maxH) {
    const dpr = window.devicePixelRatio || 1;
    const s = Math.max(1, Math.floor(Math.min(maxW * dpr, (maxH * dpr * W) / H) / W));
    canvas.width = W * s;
    canvas.height = H * s;
    canvas.style.width = (W * s) / dpr + 'px';
    canvas.style.height = (H * s) / dpr + 'px';
    return s;
  }
  function show(canvas, t) {
    if (zoom.value !== zoom.to) {
      const k = Math.min(1, (t - zoom.start) / 0.45);
      const e = 1 - (1 - k) * (1 - k);
      zoom.value = zoom.from + (zoom.to - zoom.from) * e;
    }
    const z = zoom.value - 1;
    const c = canvas.getContext('2d');
    c.imageSmoothingEnabled = false;
    c.clearRect(0, 0, canvas.width, canvas.height);
    c.drawImage(stage, OUT.x + IN.x * z, OUT.y + IN.y * z, OUT.w + (IN.w - OUT.w) * z, OUT.h + (IN.h - OUT.h) * z, 0, 0, canvas.width, canvas.height);
  }
  function setZoom(to, t) {
    zoom = { value: zoom.value, from: zoom.value, to, start: t };
  }

  NS.Scene = {
    W, H, GROUND, BX, OUT, IN, bucketOf, daylight, draw, show, fit, setZoom, yarnBall, grab,
    zoomedOut: () => zoom.value < 1.05,
    mount: (c) => canvases.add(c) && c,
    unmount: (c) => canvases.delete(c),
    all: () => [...canvases],
    // stage coordinates for a pointer event on a canvas showing the whole room
    point(canvas, clientX, clientY) {
      const r = canvas.getBoundingClientRect();
      return { x: Math.floor(((clientX - r.left) / r.width) * W), y: Math.floor(((clientY - r.top) / r.height) * H) };
    },
    bubbleAt(canvas) {
      // where a speech bubble belongs, in the canvas's CSS pixels
      const r = canvas.getBoundingClientRect();
      const z = zoom.value - 1;
      const sx = OUT.x + IN.x * z;
      const sy = OUT.y + IN.y * z;
      return { x: ((BX - sx) / (OUT.w + (IN.w - OUT.w) * z)) * r.width, y: ((GROUND - 40 - sy) / (OUT.h + (IN.h - OUT.h) * z)) * r.height };
    },
  };
})();
