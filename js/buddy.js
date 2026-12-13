/* Focus Nook - the buddy: a small round creature made of shapes, so every
   skin, face and pose is a combination of the same parts. */
(function () {
  'use strict';
  const NS = window.FN;
  const { Mask, shade } = NS.raster;

  const W = 44;          // local box
  const H = 64;
  const CX = 22;         // centre column
  const GROUND = 40;     // the row that rests on the cushion
  const T = GROUND - 24; // top row of the body

  const EYE = '#3B2A21';
  const MOUTH = '#B0525C';
  const TEAR = '#9AD8F2';
  const NEEDLE = '#8FA6BC';
  const NEEDLE_DARK = '#56697D';
  const SCARF = '#45ADA4';
  const SCARF_LIGHT = '#FFF6E6';

  const SKINS = [
    { id: 'purl', name: 'Purl', body: '#F9DDB8', blush: '#F4A396', ears: 'ahoge', blurb: 'Warm as toast.' },
    { id: 'mochi', name: 'Mochi', body: '#FFFDF7', blush: '#F7B7C6', ears: 'none', blurb: 'Soft and round.' },
    { id: 'matcha', name: 'Matcha', body: '#B9DB9F', blush: '#F2A39B', ears: 'leaf', blurb: 'Freshly picked.' },
    { id: 'taro', name: 'Taro', body: '#CDB9E8', blush: '#F0A3BC', ears: 'horn', blurb: 'A little magical.' },
    { id: 'marmalade', name: 'Marmalade', body: '#F3A959', blush: '#F58F7E', ears: 'cat', mark: 'stripes', blurb: 'Naps between rows.' },
    { id: 'blueberry', name: 'Blueberry', body: '#A3BDEA', blush: '#F5A7B5', ears: 'bunny', blurb: 'Hops to it.' },
    { id: 'cocoa', name: 'Cocoa', body: '#BB8D63', blush: null, ears: 'bear', mark: 'muzzle', blurb: 'Big hugs.' },
    { id: 'midnight', name: 'Midnight', body: '#6A70B5', blush: null, ears: 'antenna', mark: 'freckles', eye: '#16132B', blurb: 'Wide awake at 2am.' },
    { id: 'rose', name: 'Rose', body: '#F4AEC7', blush: '#E9768F', ears: 'flower', blurb: 'Grows on you.' },
  ];
  const skinById = {};
  SKINS.forEach((s) => { skinById[s.id] = s; });

  function colours(skin) {
    if (!skin._c) {
      skin._c = {
        fill: skin.body,
        outline: shade(skin.body, -0.46),
        dark: shade(skin.body, -0.16),
        soft: shade(skin.body, -0.08),
        light: shade(skin.body, 0.34),
        eye: skin.eye || EYE,
      };
    }
    return skin._c;
  }

  /* ---------- fixed shapes ---------- */
  const ring = (m) => m.dilate(1);
  function mirrored(mask) {
    const m = new Mask(W, H);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (mask.get(x, y)) m.set(2 * CX - 1 - x, y, 1);
    return m;
  }

  const body = new Mask(W, H).ellipse(CX, T + 14, 12, 11).ellipse(CX, T + 18, 13, 7);
  const bodyRing = ring(body);
  const outside = new Mask(W, H).rect(0, 0, W, H).minus(body);
  const rim = body.minus(body.shifted(0, -1));
  const side = body.minus(body.shifted(1, -1));
  const highlight = new Mask(W, H)
    .ellipse(CX - 4, T + 7, 6, 3)
    .minus(new Mask(W, H).ellipse(CX - 3, T + 8, 6, 3))
    .minus(outside);

  const EARS = {
    none: null,
    ahoge: () => ({ mask: new Mask(W, H).line(CX, T + 4, CX + 1, T - 1, 2).line(CX + 1, T - 1, CX + 4, T - 3, 2), tone: 'soft' }),
    cat: () => {
      const l = new Mask(W, H).poly([[CX - 15, T + 10], [CX - 13, T - 3], [CX - 5, T + 4]]);
      const li = new Mask(W, H).poly([[CX - 12, T + 2], [CX - 11, T + 7], [CX - 7, T + 5]]);
      return { mask: l.union(mirrored(l)), inner: li.union(mirrored(li)) };
    },
    bear: () => {
      const l = new Mask(W, H).circle(CX - 10, T + 5, 3.6);
      const li = new Mask(W, H).circle(CX - 10, T + 5, 1.6);
      return { mask: l.union(mirrored(l)), inner: li.union(mirrored(li)), innerTone: 'dark' };
    },
    bunny: () => {
      const l = new Mask(W, H).ellipse(CX - 6, T + 1, 2.6, 5).ellipse(CX - 7, T - 5, 2.6, 5);
      const li = new Mask(W, H).ellipse(CX - 6, T + 1, 1, 3.5).ellipse(CX - 7, T - 5, 1, 3.5);
      return { mask: l.union(mirrored(l)), inner: li.union(mirrored(li)) };
    },
    leaf: () => {
      const stem = new Mask(W, H).line(CX, T + 4, CX + 1, T - 2, 1);
      const m = new Mask(W, H).ellipse(CX - 3, T - 4, 3.6, 2).ellipse(CX + 5, T - 6, 3.6, 2).union(stem);
      return { mask: m, tone: '#7FBF6A', line: '#3F7A3A', lineMask: stem };
    },
    horn: () => {
      const l = new Mask(W, H).poly([[CX - 10, T + 7], [CX - 9, T], [CX - 4, T + 4]]);
      return { mask: l.union(mirrored(l)), tone: '#FFE7A3' };
    },
    antenna: () => {
      const l = new Mask(W, H).line(CX - 6, T + 5, CX - 9, T - 3, 1);
      const tip = new Mask(W, H).circle(CX - 9, T - 5, 1.7);
      return { mask: l.union(mirrored(l)).union(tip).union(mirrored(tip)), tone: 'dark', tips: tip.union(mirrored(tip)), tipTone: '#B8F2E6' };
    },
    flower: () => {
      const m = new Mask(W, H).circle(CX + 8, T - 1, 3.6);
      const heart = new Mask(W, H).circle(CX + 8, T - 1, 1.2);
      return { mask: m, tone: '#FFFFFF', heart, heartTone: '#F2C14E' };
    },
  };
  const earCache = {};
  function ears(type) {
    if (!earCache[type]) {
      const spec = EARS[type] ? EARS[type]() : null;
      if (spec) spec.ring = ring(spec.mask);
      earCache[type] = spec;
    }
    return earCache[type];
  }

  const foot = new Mask(W, H).ellipse(CX - 6, GROUND - 2, 3, 2);
  const feet = foot.union(mirrored(foot));
  const feetRing = ring(feet);

  const restArm = new Mask(W, H).ellipse(CX - 13, T + 17, 3, 2.6);
  const restArms = restArm.union(mirrored(restArm));
  const restRing = ring(restArms);
  const hand = new Mask(W, H).circle(CX - 7, T + 18, 2.5);
  const hands = hand.union(mirrored(hand));
  const handsRing = ring(hands);

  function raised(rightOnly, hand) {
    const m = new Mask(W, H);
    if (!rightOnly) m.line(CX - 11, T + 16, CX - 15, T + 6, 3).circle(CX - 15, T + 4, 2.7);
    m.line(CX + 11, T + 16, hand[0] - 2, hand[1] + 3, 3).circle(hand[0], hand[1], 2.7);
    return m;
  }
  const cheerArms = raised(false, [CX + 15, T + 4]);
  const waveA = raised(true, [CX + 16, T + 1]);
  const waveB = raised(true, [CX + 12, T - 1]);
  const teaArm = new Mask(W, H).ellipse(CX - 12, T + 18, 3, 2.6);
  const teaHand = new Mask(W, H).circle(CX + 7, T + 18, 2.5);

  /* ---------- faces ---------- */
  const EYES = {
    open: ['.o.', 'owo', 'ooo', '.o.'],
    wide: ['.oo.', 'owoo', 'oooo', 'oooo', '.oo.'],
    happy: ['.o.', 'o.o'],
    blink: ['ooo'],
    sleep: ['.oo.'],
    sad: ['.o.', 'owo', 'ooo', '.o.'],
    focus: ['owo', 'ooo', '.o.'],
    plead: ['.oo.', 'owoo', 'oooo', 'ooow', '.oo.'],
  };
  const LIDDED = { sad: true, focus: true };
  const MOUTHS = {
    smile: ['o.o', '.o.'],
    grin: ['.ooo.', 'oRRo', '.ooo.'],
    flat: ['ooo'],
    frown: ['.o.', 'o.o'],
    small: ['.o.', 'o.o', '.o.'],
    cat: ['o.o.o', '.o.o.'],
  };
  const MOUTH_FOR = { happy: 'grin', sad: 'frown', plead: 'frown', focus: 'small', sleep: 'cat', wide: 'flat' };

  function drawFace(p, col, face, look, t, noMouth) {
    const shift = look || 0;
    const lx = CX - 7 + shift;
    const rx = CX + 4 + shift;
    const rows = EYES[face] || EYES.open;
    const top = T + 8 + (face === 'focus' ? 1 : 0);
    const pal = { o: col.eye, w: '#FFFFFF' };
    if (LIDDED[face]) {
      p.hline(lx, top - 1, 3, col.outline);
      p.hline(rx, top - 1, 3, col.outline);
    }
    p.grid(rows, pal, lx, top);
    p.grid(rows, pal, rx, top);
    if (noMouth) return;
    const m = MOUTHS[MOUTH_FOR[face] || 'smile'];
    p.grid(m, { o: col.eye, R: MOUTH }, CX - Math.floor(m[0].length / 2), T + 15);
    if (face === 'sad' || face === 'plead') {
      const drop = face === 'sad' ? Math.floor((t * 5) % 4) : 0;
      p.rect(rx + 3, top + 5 + drop, 1, 2, TEAR);
      if (face === 'sad') {
        p.line(lx - 1, top - 4, lx + 1, top - 3, col.outline);
        p.line(rx + 1, top - 3, rx + 3, top - 4, col.outline);
      } else {
        p.px(CX - 13, T + 5, TEAR);
        p.px(CX - 13, T + 6, TEAR);
        p.px(CX - 14, T + 6, TEAR);
      }
    }
  }

  function drawScarf(p, stripes) {
    if (!stripes) return;
    const dark = shade(SCARF, -0.22);
    // the band around the body, kept inside the body shape
    for (let y = T + 18; y <= T + 20; y++) for (let x = 0; x < W; x++) {
      if (body.get(x, y)) p.px(x, y, y === T + 19 ? dark : SCARF);
    }
    // the tail hangs down the right side, one stripe per day
    const n = Math.min(stripes, 8);
    for (let i = 0; i < n; i++) {
      p.rect(CX + 7, T + 20 + i * 2, 4, 2, i % 2 ? SCARF_LIGHT : SCARF);
    }
    p.frame(CX + 7, T + 20, 4, n * 2, shade(SCARF, -0.42));
    p.rect(CX + 8, T + 20, 2, 1, n % 2 ? SCARF_LIGHT : SCARF);
  }

  /* The knitted piece hanging from the needles, row by row. */
  const MAX_ROWS = 18;
  function drawWork(p, rows, yarn) {
    const cream = '#FFF6E6';
    for (let r = 0; r < rows; r++) {
      const base = r % 8 >= 6 ? cream : yarn;
      for (let x = CX - 5; x <= CX + 4; x++) {
        p.px(x, T + 14 + r, (x + r) % 3 === 2 ? shade(base, -0.18) : base);
      }
    }
    if (rows > 2) {
      const edge = shade(yarn, -0.34);
      for (let x = CX - 5; x <= CX + 4; x++) if (x % 2 === 0) p.px(x, T + 14 + rows, edge);
    }
  }

  /* A finished scarf held overhead and waved. */
  function drawHeldScarf(p, t) {
    for (let x = CX - 16; x <= CX + 15; x++) {
      const y = T + 1 + Math.round(Math.sin(x * 0.45 + t * 5) * 1.3);
      const c = Math.floor((x + 16) / 5) % 2 ? SCARF_LIGHT : SCARF;
      p.px(x, y, c);
      p.px(x, y + 1, c);
      p.px(x, y + 2, shade(SCARF, -0.3));
    }
  }

  const Z3 = ['zzz', '.z.', 'zzz'];
  const Z4 = ['zzzz', '..z.', '.z..', 'zzzz'];

  /* ---------- the whole buddy ---------- */
  function draw(P, o) {
    const skin = skinById[o.skin] || SKINS[0];
    const col = colours(skin);
    const pose = o.pose || 'sit';
    const face = o.face || ({ knit: 'focus', cheer: 'happy', sad: 'sad', plead: 'plead', sleep: 'sleep', tea: 'happy', wave: 'open' }[pose] || 'open');
    const fr = o.frame || 0;
    const t = o.t || 0;
    const dy = (o.dy || 0) + (pose === 'sleep' && fr ? 1 : 0) + (pose === 'sad' ? 1 : 0);
    const p = P.at(Math.round(o.x) - CX, Math.round(o.y) - GROUND + dy);

    // ears sit behind the head
    const ear = ears(skin.ears);
    if (ear) {
      ear.ring.paint(p, ear.line || col.outline);
      ear.mask.paint(p, ear.tone && ear.tone[0] === '#' ? ear.tone : col[ear.tone || 'fill']);
      if (ear.lineMask) ear.lineMask.paint(p, ear.line);
      if (ear.inner) ear.inner.paint(p, ear.innerTone ? col[ear.innerTone] : skin.blush || col.dark);
      if (ear.tips) ear.tips.paint(p, ear.tipTone);
      if (ear.heart) ear.heart.paint(p, ear.heartTone);
    }

    // body with outline, shaded side and highlight
    bodyRing.paint(p, col.outline);
    body.paint(p, col.fill);
    for (let y = T + 16; y < H; y++) for (let x = 0; x < W; x++) if (side.get(x, y)) p.px(x, y, col.soft);
    rim.paint(p, col.dark);
    highlight.paint(p, col.light);

    feetRing.paint(p, col.outline);
    feet.paint(p, col.dark);

    drawScarf(p, o.scarf || 0);

    if (skin.mark === 'muzzle') new Mask(W, H).ellipse(CX, T + 17, 6, 4).paint(p, col.light);

    if (skin.blush && face !== 'sleep') {
      p.rect(CX - 10, T + 13, 2, 1, skin.blush);
      p.rect(CX + 9, T + 13, 2, 1, skin.blush);
      p.px(CX - 9, T + 14, skin.blush);
      p.px(CX + 10, T + 14, skin.blush);
    }
    if (skin.mark === 'stripes') {
      p.line(CX - 3, T + 5, CX - 5, T + 7, col.dark);
      p.line(CX, T + 4, CX, T + 7, col.dark);
      p.line(CX + 3, T + 5, CX + 5, T + 7, col.dark);
      p.hline(CX - 13, T + 13, 3, col.dark);
      p.hline(CX + 11, T + 13, 3, col.dark);
    }
    if (skin.mark === 'freckles') {
      p.px(CX - 6, T + 13, col.light);
      p.px(CX - 8, T + 12, col.light);
      p.px(CX + 6, T + 13, col.light);
      p.px(CX + 8, T + 12, col.light);
    }

    drawFace(p, col, face, o.look, t, skin.mark === 'muzzle');
    if (skin.mark === 'muzzle') {
      // a bear nose, with the mouth tucked under it
      p.rect(CX - 1, T + 14, 2, 2, col.eye);
      p.grid(['o.o'], { o: col.eye }, CX - 1, T + 17);
    }

    // arms and what they hold
    if (pose === 'knit' || ((pose === 'plead' || pose === 'sad') && o.work > 0)) drawWork(p, o.work || 0, o.yarn || SCARF);
    if (pose === 'sad' && o.work > 0 && o.work < 6) {
      // the loose end runs down to the floor
      p.line(CX, T + 14 + o.work, CX + 5 + (fr ? 2 : 0), GROUND + 2, shade(o.yarn || SCARF, -0.1));
    }
    if (pose === 'knit') {
      const a = fr === 0;
      const lTip = [CX + (a ? 3 : 4), T + (a ? 10 : 12)];
      const rTip = [CX - (a ? 3 : 4), T + (a ? 11 : 9)];
      // each needle is a dark line with a bright edge, so it shows on any skin
      p.line(CX - 8, T + 18, lTip[0], lTip[1] + 1, NEEDLE_DARK);
      p.line(CX - 8, T + 18, lTip[0], lTip[1], NEEDLE);
      p.px(lTip[0], lTip[1], NEEDLE_DARK);
      p.line(CX + 8, T + 18, rTip[0], rTip[1] + 1, NEEDLE_DARK);
      p.line(CX + 8, T + 18, rTip[0], rTip[1], NEEDLE);
      p.px(rTip[0], rTip[1], NEEDLE_DARK);
      p.hline(CX - 4, T + 13, 9, shade(o.yarn || SCARF, -0.1));
      handsRing.paint(p, col.outline);
      hands.paint(p, col.fill);
    } else if (pose === 'cheer') {
      drawHeldScarf(p, t);
      cheerArms.dilate(1).paint(p, col.outline);
      cheerArms.paint(p, col.fill);
    } else if (pose === 'wave') {
      const m = fr ? waveB : waveA;
      m.dilate(1).paint(p, col.outline);
      m.paint(p, col.fill);
      restRing.paint(p, col.outline);
      restArm.paint(p, col.fill);
    } else if (pose === 'tea') {
      const cupX = CX + 5;
      p.rect(cupX, T + 11, 7, 6, SCARF);
      p.frame(cupX, T + 11, 7, 6, shade(SCARF, -0.42));
      p.hline(cupX + 1, T + 11, 5, SCARF_LIGHT);
      p.px(cupX + 7, T + 12, shade(SCARF, -0.42));
      p.px(cupX + 7, T + 13, shade(SCARF, -0.42));
      for (let i = 0; i < 3; i++) {
        const sy = T + 9 - ((Math.floor(t * 3) + i * 2) % 6);
        p.px(cupX + 3 + Math.round(Math.sin((sy + t * 4) * 1.3)), sy, 'rgba(255,255,255,0.8)');
      }
      teaHand.dilate(1).paint(p, col.outline);
      teaHand.paint(p, col.fill);
      teaArm.dilate(1).paint(p, col.outline);
      teaArm.paint(p, col.fill);
    } else {
      const q = pose === 'sad' ? p.at(0, 1) : p;
      restRing.paint(q, col.outline);
      restArms.paint(q, col.fill);
    }

    if (pose === 'sleep') {
      const zs = [[CX + 13, T - 2, Z3], [CX + 18, T - 9, Z4], [CX + 23, T - 15, Z3]];
      for (let i = 0; i < zs.length; i++) {
        const rise = Math.floor((t * 2 + i * 1.3) % 3);
        p.grid(zs[i][2], { z: col.outline }, zs[i][0], zs[i][1] - rise);
      }
    }
    if (pose === 'plead') {
      p.rect(CX + 13, T - 4, 2, 6, SCARF);
      p.rect(CX + 13, T + 4, 2, 2, SCARF);
    }
  }

  /* Where the yarn leaves the needle, in stage coordinates. */
  function threadStart(o) {
    const a = (o.frame || 0) === 0;
    return {
      x: o.x - (a ? 3 : 4),
      y: o.y - GROUND + T + (a ? 11 : 9) + (o.dy || 0),
    };
  }

  NS.Buddy = { draw, threadStart, SKINS, skinById, MAX_ROWS, W, H, CX, GROUND, T, SCARF, SCARF_LIGHT };
})();
