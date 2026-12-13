/* Focus Nook - the furniture catalogue. Each item draws itself on the 160x128
   stage. Items flagged `anim` are redrawn every frame; the rest are cached. */
(function () {
  'use strict';
  const NS = window.FN;
  const { Mask, shade } = NS.raster;

  const W = 160;
  const H = 128;
  const FLOOR_Y = 85;

  const C = {
    ink: '#4A3728',
    cream: '#FFF6E6',
    white: '#FFFFFF',
    woodD: '#6E4527', wood: '#A9713F', woodL: '#C9925B', woodXL: '#E6C08E',
    terra: '#D97757', terraD: '#AE5436',
    leaf: '#5FA357', leafD: '#3F7F3C', leafL: '#8ACB7A',
    blue: '#7FB3D5', blueD: '#5A8FB3',
    pink: '#F3A6C0', pinkD: '#D97FA0',
    mustard: '#E9B949', mustardD: '#BD8E22',
    mint: '#A8E0CF', teal: '#45ADA4', tealD: '#2F877F',
    plum: '#9B7BB8', plumD: '#74579A',
    grey: '#B9C0C8', greyD: '#828B96',
    gold: '#F2C14E', goldD: '#C9962A',
    metal: '#A7B4BE', metalD: '#77848E',
    coral: '#EF8354', coralD: '#C4623A',
    sage: '#A3C9A1', sageD: '#78A476',
  };

  const list = [];
  const byId = {};
  function add(slot, id, name, price, blurb, draw, extra) {
    const it = Object.assign({ slot, id, name, price, blurb, draw }, extra || {});
    list.push(it);
    byId[id] = it;
    return it;
  }

  /* ---------- small drawing helpers ---------- */
  // Paint a shape: `build` is a function that fills a new w x h mask, or a mask.
  function blob(p, w, h, build, fill, line) {
    const m = typeof build === 'function' ? new Mask(w, h) : build;
    if (typeof build === 'function') build(m);
    if (line) m.dilate(1).paint(p, line);
    if (fill) m.paint(p, fill);
    return m;
  }
  // a filled ellipse centred on a whole pixel
  function disc(p, cx, cy, rx, ry, fill, line) {
    const bx = Math.ceil(rx) + 1;
    const by = Math.ceil(ry) + 1;
    return blob(p.at(cx - bx, cy - by), 2 * bx + 2, 2 * by + 2, (m) => m.ellipse(bx + 0.5, by + 0.5, rx, ry), fill, line);
  }
  function box(p, x, y, w, h, fill, line) {
    p.rect(x, y, w, h, fill);
    if (line) p.frame(x, y, w, h, line);
  }
  // a flower pot standing with its base centred on (cx, bottom)
  function pot(p, cx, bottom, topW, botW, h, fill, line) {
    const q = p.at(cx - 24, bottom - 24);
    const tw = Math.round(topW);
    const bw = Math.round(botW);
    blob(q, 48, 28, (m) => m.poly([[24 - tw / 2, 24 - h], [24 + tw / 2, 24 - h], [24 + bw / 2, 23], [24 - bw / 2, 23]]), fill, line);
    box(q, 24 - (tw >> 1) - 1, 24 - h - 1, tw + 2, 3, shade(fill, 0.12), line);
  }
  function books(p, x, y, spec) {
    // spec: [width, height, colour], standing on row y from x rightwards
    let cx = x;
    for (const b of spec) {
      box(p, cx, y - b[1], b[0], b[1], b[2], shade(b[2], -0.35));
      cx += b[0];
    }
  }
  function flame(p, x, base, size, t) {
    const hgt = size + Math.round((size / 2) * Math.sin(t * 8 + x));
    p.rect(x, base - size, 2, size, C.coral);
    p.rect(x, base - hgt, 2, Math.max(1, hgt), '#F9D65C');
    p.px(x, base - hgt - 1, C.gold);
  }
  const NOTE = ['nn', '.n', '.n'];
  const STAR = ['..y..', '.yyy.', 'yyyyy', '.y.y.', 'y...y'];
  const HEART = ['.rr..rr.', 'rrrrrrrr', 'rrrrrrrr', '.rrrrrr.', '..rrrr..', '...rr...'];

  /* ---------- sky, seen through windows ---------- */
  const SKY = {
    night: ['#1E2946', '#25325A', '#2D3C68'],
    dawn: ['#F0AE9E', '#F7CDAD', '#FBE4C4'],
    day: ['#6FB7E4', '#8AC7E9', '#A9D9F0'],
    dusk: ['#E5806A', '#F0A67C', '#F7CA9E'],
  };
  // x, y, w, h bound the glass; inside(px, py) says whether a pixel is glass.
  function sky(P, t, env, x, y, w, h, inside) {
    const b = env.bucket;
    const bands = SKY[b] || SKY.day;
    const put = (px, py, c) => { if (inside(px, py)) P.px(px, py, c); };
    for (let j = 0; j < h; j++) {
      const c = bands[Math.min(2, Math.floor((j / h) * 3))];
      for (let i = 0; i < w; i++) put(x + i, y + j, c);
    }
    if (b === 'night') {
      blob(P.at(x + w - 12, y + 2), 12, 12, (m) => m.circle(6, 6, 4), '#FFF3C2');
      blob(P.at(x + w - 12, y + 2), 12, 12, (m) => m.circle(8, 5, 3.6), bands[0]);
      for (let i = 0; i < 12; i++) {
        if ((i + Math.floor(t * 2)) % 4 === 0) continue;
        put(x + 1 + ((i * 37) % (w - 2)), y + 1 + ((i * 23) % (h - 2)), i % 3 ? C.white : C.gold);
      }
    } else {
      const sun = b === 'day' ? [x + w - 8, y + 8, C.gold] : b === 'dusk' ? [x + 9, y + h - 9, '#F28A5A'] : [x + w - 9, y + h - 9, '#FBE0B0'];
      blob(P.at(sun[0] - 6, sun[1] - 6), 12, 12, (m) => m.circle(6, 6, 3.6), sun[2]);
      if (b === 'day') blob(P.at(sun[0] - 6, sun[1] - 6), 12, 12, (m) => m.circle(6, 6, 2), '#FFF3C2');
      const cloud = b === 'day' ? C.white : '#FBE4D0';
      for (let i = 0; i < 3; i++) {
        const cx = Math.round(x - 6 + ((t * (1.1 + i * 0.5) + i * 19) % (w + 12)));
        const cy = y + 4 + i * 7;
        for (let k = 0; k < 9; k++) put(cx + k, cy, cloud);
        for (let k = 0; k < 5; k++) put(cx + 2 + k, cy - 1, cloud);
      }
    }
    if (env.rain) {
      for (let i = 0; i < 16; i++) {
        const rx = x + ((i * 5 + Math.floor(t * 40)) % w);
        const ry = y + ((i * 9 + Math.floor(t * 70)) % (h - 1));
        put(rx, ry, '#CFE9F4');
        put(rx, ry + 1, '#CFE9F4');
      }
    }
  }

  /* ---------- wall and floor ---------- */
  function dots(P, c, step) {
    for (let y = 3; y < 80; y += step) {
      for (let x = ((((y / step) | 0) % 2) * (step >> 1)) + 3; x < W; x += step) P.px(x, y, c);
    }
  }
  function wallpaper(id, name, price, blurb, base, pattern) {
    add('wall', id, name, price, blurb, (P) => {
      P.rect(0, 0, W, FLOOR_Y, base);
      if (pattern) pattern(P);
      P.rect(0, 81, W, 4, '#F4E8D6');
      P.hline(0, 84, W, '#D9C5A8');
    });
  }
  wallpaper('wall-cream', 'Cream plaster', 0, 'The nook as it started.', '#F7E7CD', (P) => dots(P, '#EFD9B6', 10));
  wallpaper('wall-sage', 'Sage leaf', 180, 'Calm, like a greenhouse.', '#D2E5CF', (P) => {
    dots(P, '#BBD5B7', 9);
    for (let y = 3; y < 80; y += 9) for (let x = ((((y / 9) | 0) % 2) * 4) + 4; x < W; x += 9) P.px(x, y + 1, '#BBD5B7');
  });
  wallpaper('wall-blush', 'Blush stripes', 240, 'A little fancier.', '#F9DEE2', (P) => { for (let x = 2; x < W; x += 12) P.rect(x, 0, 4, 81, '#F2CBD2'); });
  wallpaper('wall-sky', 'Sky diamond', 260, 'Open and airy.', '#D8E9F2', (P) => dots(P, '#C0DAE6', 10));
  wallpaper('wall-honey', 'Honey gingham', 300, 'Picnic indoors.', '#F9E9BC', (P) => {
    for (let x = 1; x < W; x += 9) P.rect(x, 0, 3, 81, '#F0D592');
    for (let y = 2; y < 81; y += 9) P.rect(0, y, W, 3, '#F0D592');
  });
  wallpaper('wall-plum', 'Plum blossom', 320, 'Dusky and quiet.', '#DDD1EA', (P) => dots(P, '#C9B8DE', 11));
  add('wall', 'wall-night', 'Midnight', { gold: 4 }, 'Stars on the wall, all day.', (P) => {
    P.rect(0, 0, W, FLOOR_Y, '#3F4B6E');
    dots(P, '#7381A8', 11);
    for (let i = 0; i < 9; i++) P.grid(STAR, { y: C.gold }, 6 + i * 17, 6 + ((i * 29) % 64));
    P.rect(0, 81, W, 4, '#F4E8D6');
    P.hline(0, 84, W, '#D9C5A8');
  });

  function flooring(id, name, price, blurb, base, pattern) {
    add('floor', id, name, price, blurb, (P) => { P.rect(0, FLOOR_Y, W, H - FLOOR_Y, base); if (pattern) pattern(P); });
  }
  flooring('floor-wood', 'Warm floorboards', 0, 'The nook as it started.', '#CDA071', (P) => {
    for (let y = FLOOR_Y + 7, k = 0; y < H; y += 7, k++) {
      P.hline(0, y, W, '#B8895A');
      for (let x = 20 + k * 23; x < W; x += 46) P.vline(x, y - 7, 7, '#A97A4C');
    }
  });
  flooring('floor-oak', 'Pale oak', 260, 'Light underfoot.', '#E0C39A', (P) => {
    for (let y = FLOOR_Y + 7, k = 0; y < H; y += 7, k++) {
      P.hline(0, y, W, '#CBAB7E');
      for (let x = 12 + k * 31; x < W; x += 62) P.vline(x, y - 7, 7, '#B89A6C');
    }
  });
  flooring('floor-checker', 'Terracotta checker', 340, 'A cafe corner.', '#F3E6D0', (P) => {
    for (let y = FLOOR_Y, j = 0; y < H; y += 7, j++) for (let x = 0, i = 0; x < W; x += 16, i++) if ((i + j) % 2) P.rect(x, y, 16, 7, '#DB8E6C');
  });
  flooring('floor-carpet', 'Moss carpet', 400, 'Soft and quiet.', '#AECDAA', (P) => {
    for (let y = FLOOR_Y + 1; y < H; y += 4) for (let x = y % 8 ? 0 : 2; x < W; x += 4) P.px(x, y, '#9DBF99');
  });

  /* ---------- rug ---------- */
  add('rug', 'rug-none', 'Bare floor', 0, 'Just the floor.', null);
  add('rug', 'rug-oval', 'Braided oval rug', 220, 'Three rings of colour.', (P) => {
    disc(P, 80, 108, 48, 15, '#E08A67', '#B8674A');
    disc(P, 80, 108, 38, 11, C.mustard);
    disc(P, 80, 108, 28, 8, C.pink);
    disc(P, 80, 108, 18, 5, C.cream);
  });
  add('rug', 'rug-mint', 'Mint round rug', 300, 'Scalloped at the edge.', (P) => {
    disc(P, 80, 108, 45, 14, C.mint, C.tealD);
    disc(P, 80, 108, 36, 10.5, '#C4EEE0');
    disc(P, 80, 108, 22, 6, C.mint);
    disc(P, 80, 108, 10, 3, '#C4EEE0');
  });
  add('rug', 'rug-stripe', 'Striped runner', 340, 'Coral, cream and teal.', (P) => {
    const q = P.at(37, 95);
    blob(q, 86, 28, (m) => { m.rect(3, 2, 80, 24); m.ellipse(3, 14, 3, 12); m.ellipse(83, 14, 3, 12); }, C.coral, C.coralD);
    const cols = [C.cream, C.teal, C.cream, C.mustard, C.cream, C.pink];
    for (let i = 0; i < 6; i++) q.rect(5, 4 + i * 4, 76, 4, cols[i]);
  });
  add('rug', 'rug-heart', 'Heart rug', 380, 'Hand-hooked with love.', (P) => {
    disc(P, 80, 108, 44, 14, C.pink, C.pinkD);
    P.grid(HEART, { r: '#E9768F' }, 76, 102);
  });
  add('rug', 'rug-sun', 'Sunburst rug', { gold: 3 }, 'A rug that glows.', (P) => {
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2;
      P.line(80 + Math.round(Math.cos(a) * 34), 108 + Math.round(Math.sin(a) * 10), 80 + Math.round(Math.cos(a) * 47), 108 + Math.round(Math.sin(a) * 14), C.mustardD);
    }
    disc(P, 80, 108, 36, 11, C.gold, C.goldD);
    disc(P, 80, 108, 24, 7, '#F9D65C');
  });

  /* ---------- window ---------- */
  const inRect = (x, y, w, h) => (px, py) => px >= x && py >= y && px < x + w && py < y + h;
  add('window', 'win-square', 'Four-pane window', 0, 'The nook as it started.', (P, t, env) => {
    box(P, 106, 12, 42, 40, C.wood, C.woodD);
    sky(P, t, env, 109, 15, 36, 31, inRect(109, 15, 36, 31));
    P.vline(126, 15, 31, C.wood);
    P.vline(127, 15, 31, C.wood);
    P.hline(109, 30, 36, C.wood);
    P.rect(102, 52, 50, 3, C.woodL);
    P.hline(102, 55, 50, C.woodD);
  }, { anim: true });
  add('window', 'win-round', 'Porthole window', 300, 'One round piece of sky.', (P, t, env) => {
    disc(P, 127, 33, 21, 21, C.woodD);
    disc(P, 127, 33, 18, 18, C.wood);
    sky(P, t, env, 112, 18, 30, 30, (x, y) => (x + 0.5 - 127) ** 2 + (y + 0.5 - 33) ** 2 <= 225);
    P.rect(122, 54, 10, 3, C.woodL);
  }, { anim: true });
  add('window', 'win-arch', 'Arched window', 420, 'With a box of tulips.', (P, t, env) => {
    blob(P.at(104, 8), 46, 44, (m) => { m.rect(6, 8, 34, 34); m.ellipse(23, 10, 17, 10); }, C.woodD);
    blob(P.at(104, 8), 46, 44, (m) => { m.rect(9, 8, 28, 31); m.ellipse(23, 10, 14, 7); }, C.wood);
    sky(P, t, env, 116, 14, 22, 31, (x, y) => (y >= 19 && y <= 44) || ((x + 0.5 - 127) ** 2) / 121 + ((y + 0.5 - 19) ** 2) / 25 <= 1);
    P.vline(126, 16, 29, C.wood);
    P.vline(127, 16, 29, C.wood);
    box(P, 108, 47, 38, 7, C.terra, C.terraD);
    const petals = [C.pink, C.mustard, C.coral, C.pink, C.mustard];
    for (let i = 0; i < 5; i++) {
      P.vline(114 + i * 6, 43, 5, C.leafD);
      P.rect(113 + i * 6, 41, 3, 3, petals[i]);
    }
  }, { anim: true });
  add('window', 'win-bay', 'Bay window', 520, 'Curtains and a long view.', (P, t, env) => {
    box(P, 103, 7, 48, 48, C.wood, C.woodD);
    sky(P, t, env, 109, 13, 36, 36, inRect(109, 13, 36, 36));
    P.vline(126, 13, 36, C.wood);
    P.vline(127, 13, 36, C.wood);
    P.hline(109, 31, 36, C.wood);
    P.rect(100, 4, 54, 2, C.woodD);
    disc(P, 100, 5, 2, 2, C.gold);
    disc(P, 153, 5, 2, 2, C.gold);
    for (const x of [101, 141]) {
      const q = P.at(x, 5);
      blob(q, 12, 50, (m) => m.rect(1, 1, 10, 46), C.pink, C.pinkD);
      for (let i = 0; i < 3; i++) q.vline(3 + i * 3, 3, 42, C.pinkD);
    }
  }, { anim: true });
  add('window', 'win-stained', 'Stained glass', { gold: 5 }, 'A wheel of colour.', (P) => {
    disc(P, 127, 33, 21, 21, C.woodD);
    disc(P, 127, 33, 18, 18, C.goldD);
    const q = P.at(103, 9);
    const cols = [C.teal, C.pink, C.mustard, C.plum, C.mint, C.coral, C.blue, C.sage];
    for (let i = 0; i < 8; i++) {
      const a0 = (i / 8) * Math.PI * 2;
      const a1 = ((i + 1) / 8) * Math.PI * 2;
      const am = (a0 + a1) / 2;
      blob(q, 48, 48, (m) => m.poly([[24, 24], [24 + Math.cos(a0) * 16, 24 + Math.sin(a0) * 16], [24 + Math.cos(am) * 17, 24 + Math.sin(am) * 17], [24 + Math.cos(a1) * 16, 24 + Math.sin(a1) * 16]]), cols[i], C.ink);
    }
    disc(q, 24, 24, 4, 4, C.cream, C.ink);
  });

  /* ---------- wall decor ---------- */
  function framed(P, x, y, w, h, inner) {
    box(P, x, y, w, h, C.woodL, C.woodD);
    P.rect(x + 3, y + 3, w - 6, h - 6, C.cream);
    inner(P.at(x + 3, y + 3), w - 6, h - 6);
  }
  add('art', 'art-none', 'Bare wall', 0, 'Room for something nice.', null);
  add('art', 'art-landscape', 'Hillside painting', 280, 'Painted on a holiday.', (P) => framed(P, 15, 20, 34, 24, (p, w, h) => {
    p.rect(0, 0, w, h, '#A6D7EF');
    disc(p, w - 6, 5, 3, 3, C.gold);
    blob(p, w, h, (m) => m.poly([[0, 11], [8, 5], [17, 10], [w, 6], [w, h], [0, h]]), C.sage);
    blob(p, w, h, (m) => m.poly([[0, 15], [12, 9], [w, 13], [w, h], [0, h]]), '#7FBF6A');
  }));
  add('art', 'art-hoop', 'Embroidery hoop', 320, 'A heart in stitches.', (P) => {
    disc(P, 32, 36, 14, 14, C.woodL, C.woodD);
    disc(P, 32, 36, 11, 11, C.cream);
    P.grid(HEART, { r: '#E8607A' }, 28, 31);
    P.px(32, 21, C.metal);
    P.px(32, 20, C.metal);
  });
  add('art', 'art-cat', 'Cat portrait', 360, 'Someone who lived here.', (P) => framed(P, 15, 20, 34, 24, (p, w, h) => {
    p.rect(0, 0, w, h, '#F3E3C8');
    blob(p, w, h, (m) => { m.circle(14, 12, 6); m.poly([[9, 8], [9, 3], [13, 7]]); m.poly([[19, 7], [19, 3], [23, 8]]); }, '#E98A3C', C.ink);
    p.px(11, 11, C.ink);
    p.px(17, 11, C.ink);
    p.px(14, 13, C.pinkD);
  }));
  add('art', 'art-shelf', 'Floating shelf', 400, 'Books and a trailing plant.', (P) => {
    box(P, 12, 42, 40, 4, C.wood, C.woodD);
    books(P, 15, 42, [[4, 11, C.coral], [3, 9, C.teal], [5, 12, C.mustard], [3, 8, C.plum], [4, 10, C.blue]]);
    pot(P, 43, 42, 7, 5, 5, C.terra, C.terraD);
    disc(P, 43, 36, 4, 3, C.leaf, C.leafD);
    P.line(46, 38, 49, 44, C.leafD);
    P.line(40, 38, 37, 45, C.leafD);
    disc(P, 35, 38, 2, 2, C.pink, C.pinkD);
  });
  add('art', 'art-clock', 'Wall clock', 440, 'It keeps real time.', (P, t, env) => {
    disc(P, 32, 36, 14, 14, C.woodL, C.woodD);
    disc(P, 32, 36, 11, 11, C.cream);
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      P.px(32 + Math.round(Math.cos(a) * 9), 36 + Math.round(Math.sin(a) * 9), i % 3 ? C.greyD : C.ink);
    }
    const hr = (((env.hour % 12) + env.minute / 60) / 12) * Math.PI * 2;
    const mn = ((env.minute + env.second / 60) / 60) * Math.PI * 2;
    P.line(32, 36, 32 + Math.cos(hr) * 5, 36 + Math.sin(hr) * 5, C.ink);
    P.line(32, 36, 32 + Math.cos(mn) * 8, 36 + Math.sin(mn) * 8, C.ink);
    P.px(32, 36, C.coral);
  }, { anim: true });
  add('art', 'art-photos', 'Photo wall', 240, 'Three small memories.', (P) => {
    framed(P, 14, 22, 15, 18, (p) => { p.rect(0, 0, 9, 12, '#BFE3F2'); disc(p, 5, 8, 3, 3, C.gold); });
    framed(P, 30, 20, 20, 14, (p) => { p.rect(0, 0, 14, 8, C.pink); p.px(3, 3, C.white); });
    framed(P, 26, 37, 14, 14, (p) => { p.rect(0, 0, 8, 8, C.sage); p.px(5, 2, C.white); });
  });
  add('art', 'art-candles', 'Candle sconce', 300, 'Three small flames.', (P, t) => {
    const p = P.at(14, 22);
    p.vline(4, 22, 5, C.woodD);
    p.vline(22, 22, 5, C.woodD);
    box(p, 0, 20, 26, 3, C.woodL, C.woodD);
    const sticks = [[4, 9, C.cream], [12, 13, C.pink], [20, 7, C.cream]];
    for (const s of sticks) {
      box(p, s[0], 20 - s[1], 3, s[1], s[2], shade(s[2], -0.3));
      flame(p, s[0], 20 - s[1] - 1, 3, t);
    }
  }, { anim: true });

  /* ---------- lamp ---------- */
  function cord(P, to) {
    P.vline(80, 0, to, C.metalD);
    P.vline(81, 0, to, C.metalD);
  }
  function glow(P, cx, cy, rx, ry) {
    for (let i = 3; i >= 1; i--) disc(P, cx, cy, (rx * i) / 3, (ry * i) / 3, 'rgba(255,224,150,0.10)');
  }
  add('light', 'light-bulb', 'Bare bulb', 0, 'The nook as it started.', (P) => {
    cord(P, 13);
    P.rect(78, 12, 5, 3, C.metalD);
    glow(P, 80, 21, 16, 14);
    disc(P, 80, 17, 4, 4, '#FFF3C2', C.goldD);
  });
  add('light', 'light-dome', 'Blue enamel shade', 260, 'A diner lamp.', (P) => {
    cord(P, 8);
    const q = P.at(66, 8);
    const dome = (rx, ry, cut) => new Mask(28, 18).ellipse(14, 10, rx, ry).rect(1, 10, 26, 3).minus(new Mask(28, 18).rect(0, cut, 28, 18 - cut));
    blob(q, 0, 0, dome(13, 9, 14), C.blueD);
    blob(q, 0, 0, dome(11, 7, 13), C.blue);
    q.hline(4, 12, 20, C.white);
    glow(P, 80, 23, 18, 12);
    disc(P, 80, 23, 3, 2.6, '#FFF3C2');
  });
  add('light', 'light-lantern', 'Paper lantern', 320, 'Warm and papery.', (P) => {
    cord(P, 6);
    glow(P, 80, 20, 20, 18);
    disc(P, 80, 17, 9, 12, '#F6C89B', C.terraD);
    disc(P, 80, 17, 7, 10, '#FBE0B8');
    for (const y of [11, 14, 17, 20, 23]) P.hline(74, y, 13, '#E0A877');
    P.rect(78, 4, 5, 2, C.woodD);
    P.rect(78, 28, 5, 2, C.woodD);
  });
  add('light', 'light-rattan', 'Rattan pendant', 400, 'Woven by hand.', (P) => {
    cord(P, 8);
    const q = P.at(64, 8);
    const tri = blob(q, 32, 18, (m) => m.poly([[16, 0], [30, 15], [2, 15]]), C.woodL, C.woodD);
    for (let y = 3; y < 15; y += 3) for (let x = 0; x < 32; x++) if ((x + y) % 4 < 2 && tri.get(x, y)) q.px(x, y, C.wood);
    glow(P, 80, 28, 20, 12);
    disc(P, 80, 22, 3, 2, '#FFF3C2');
  });
  add('light', 'light-chandelier', 'Little chandelier', { gold: 4 }, 'Three candle flames.', (P, t) => {
    cord(P, 8);
    const p = P.at(64, 6);
    p.vline(16, 2, 7, C.goldD);
    p.hline(6, 8, 21, C.goldD);
    for (const x of [6, 16, 26]) {
      p.rect(x - 1, 4, 3, 4, C.cream);
      flame(p, x, 3, 2, t);
    }
    glow(p, 16, 12, 20, 12);
  }, { anim: true });
  add('light', 'light-moon', 'Moon lamp', { gold: 3 }, 'A crescent to focus by.', (P) => {
    cord(P, 5);
    glow(P, 80, 18, 20, 16);
    const q = P.at(68, 4);
    const full = new Mask(26, 26).circle(13, 13, 10);
    const crescent = full.minus(new Mask(26, 26).circle(18, 10, 8.6));
    blob(q, 0, 0, crescent, C.gold, C.goldD);
    q.px(9, 18, '#F9D65C');
  });

  /* ---------- garland ---------- */
  const sag = (x) => 4 + Math.round(8 * (1 - ((x - 80) / 76) ** 2));
  const string = (P, colour) => { for (let x = 4; x <= 156; x++) P.px(x, sag(x), colour); };
  add('garland', 'garland-none', 'No garland', 0, 'A plain top edge.', null);
  add('garland', 'garland-bunting', 'Party bunting', 180, 'Flags for no reason.', (P) => {
    string(P, C.greyD);
    const cols = [C.coral, C.teal, C.mustard, C.pink, C.sage];
    for (let i = 0, x = 10; x <= 150; x += 12, i++) {
      blob(P.at(x - 5, sag(x)), 12, 12, (m) => m.poly([[1, 1], [10, 1], [5.5, 10]]), cols[i % 5], shade(cols[i % 5], -0.3));
    }
  });
  add('garland', 'garland-lights', 'String lights', 240, 'They twinkle on their own.', (P, t) => {
    string(P, C.leafD);
    const cols = ['#FFE9A8', '#FFD1DC', '#C8F4E4', '#FFF6E6'];
    for (let i = 0, x = 8; x <= 152; x += 9, i++) {
      const on = (i + Math.floor(t * 2)) % 3 !== 0;
      const c = on ? cols[i % 4] : shade(cols[i % 4], -0.35);
      P.px(x, sag(x) + 1, C.leafD);
      P.rect(x, sag(x) + 2, 1, 2, c);
    }
  }, { anim: true });
  add('garland', 'garland-vine', 'Trailing vine', 260, 'Grown along the wall.', (P) => {
    for (let x = 4; x <= 156; x++) P.px(x, sag(x) + (x % 8 < 4 ? 0 : 1), C.leafD);
    for (let x = 8; x <= 152; x += 6) disc(P, x, sag(x) + ((x / 6) % 2 ? -1 : 3), 2.4, 1.7, x % 12 ? C.leaf : C.leafL);
  });
  add('garland', 'garland-stars', 'Hanging stars', { gold: 2 }, 'Little gold lights.', (P) => {
    string(P, C.goldD);
    for (let i = 0, x = 12; x <= 148; x += 17, i++) {
      const len = 3 + (i % 3) * 3;
      P.vline(x, sag(x), len, C.goldD);
      P.grid(STAR, { y: C.gold }, x - 2, sag(x) + len);
    }
  });

  /* ---------- plant ---------- */
  add('plant', 'plant-none', 'No plant', 0, 'A corner to fill.', null);
  add('plant', 'plant-monstera', 'Monstera', 360, 'One big happy leaf at a time.', (P) => {
    const stems = [[12, 67], [23, 61], [8, 73], [17, 56]];
    for (const s of stems) P.line(17, 80, s[0], s[1], C.leafD);
    disc(P, 10, 65, 7, 6, C.leaf, C.leafD);
    disc(P, 24, 58, 8, 7, C.leaf, C.leafD);
    disc(P, 6, 73, 6, 5, C.leafL, C.leafD);
    disc(P, 17, 52, 6, 5, C.leaf, C.leafD);
    P.line(10, 61, 10, 69, C.leafD);
    P.line(24, 53, 24, 62, C.leafD);
    P.line(17, 48, 17, 55, C.leafD);
    pot(P, 17, 92, 15, 11, 12, C.terra, C.terraD);
  });
  add('plant', 'plant-cactus', 'Tall cactus', 300, 'Very low maintenance.', (P) => {
    const p = P.at(4, 44);
    blob(p, 28, 50, (m) => { m.rect(10, 12, 8, 30); m.ellipse(14, 12, 4, 5); m.rect(4, 20, 5, 10); m.rect(4, 18, 4, 4); m.rect(19, 26, 5, 8); m.rect(20, 24, 4, 4); }, C.leaf, C.leafD);
    for (const x of [12, 14, 16]) p.vline(x, 9, 32, C.leafD);
    p.rect(12, 5, 5, 4, C.pink);
    p.px(14, 4, C.pink);
    p.px(14, 7, C.mustard);
    pot(P, 18, 94, 13, 10, 10, C.blue, C.blueD);
  });
  add('plant', 'plant-snake', 'Snake plant', 320, 'Standing to attention.', (P) => {
    const p = P.at(5, 40);
    const blades = [[6, 0, 34], [11, -2, 44], [16, 2, 40], [20, 0, 30], [2, 3, 26]];
    for (const b of blades) blob(p, 30, 50, (m) => m.poly([[b[0], 52], [b[0] + b[1], 52 - b[2]], [b[0] + 4, 52]]), C.leaf, C.leafL);
    for (const b of blades) p.vline(b[0] + 2, 52 - Math.floor(b[2] * 0.55), Math.floor(b[2] * 0.5), C.leafD);
    pot(P, 18, 94, 14, 10, 10, C.cream, C.greyD);
  });
  add('plant', 'plant-fern', 'Fern on a stand', 380, 'Feathery and full.', (P) => {
    P.hline(7, 86, 21, C.wood);
    P.vline(9, 87, 7, C.woodD);
    P.vline(25, 87, 7, C.woodD);
    pot(P, 17, 86, 14, 11, 9, C.mustard, C.mustardD);
    for (let i = 0; i < 24; i++) {
      const a = Math.PI + 0.4 + (i / 23) * (Math.PI - 0.8);
      const r = 8 + (i % 3) * 3;
      disc(P, 17 + Math.round(Math.cos(a) * r), 78 + Math.round(Math.sin(a) * r * 0.9), 2.4, 1.8, i % 2 ? C.leafL : C.leaf);
    }
  });
  add('plant', 'plant-bonsai', 'Bonsai tree', 460, 'Twenty years of patience.', (P) => {
    P.line(17, 84, 13, 66, C.woodD, 3);
    P.line(13, 68, 22, 60, C.woodD, 2);
    disc(P, 10, 62, 8, 6, C.leaf, C.leafD);
    disc(P, 24, 54, 8, 6, C.leaf, C.leafD);
    disc(P, 15, 50, 7, 5, C.leafL, C.leafD);
    pot(P, 17, 90, 20, 15, 7, C.plum, C.plumD);
  });
  add('plant', 'plant-tulip', 'Tulips in a watering can', 420, 'Spring, indoors.', (P) => {
    const p = P.at(4, 54);
    p.line(7, 24, 1, 17, C.tealD, 3);
    p.line(7, 23, 1, 16, C.mint);
    box(p, 5, 20, 18, 18, C.mint, C.tealD);
    p.hline(23, 23, 5, C.tealD);
    p.vline(27, 23, 9, C.tealD);
    p.hline(23, 32, 4, C.tealD);
    blob(p, 34, 28, (m) => m.ellipse(14, 19, 8, 4.5), '#BFE8DA', C.tealD);
    blob(p, 34, 28, (m) => m.ellipse(14, 19, 5.5, 3), '#8A6A4A');
    const heads = [[8, 8, C.pink], [14, 5, C.mustard], [19, 9, C.coral]];
    for (const hd of heads) {
      p.line(14, 18, hd[0], hd[1] + 4, C.leafD);
      p.rect(hd[0] - 1, hd[1], 3, 4, hd[2]);
      p.px(hd[0] - 1, hd[1] - 1, hd[2]);
      p.px(hd[0] + 1, hd[1] - 1, hd[2]);
    }
  });

  /* ---------- seating ---------- */
  function armchair(P, fill, legs) {
    const dark = shade(fill, -0.32);
    const p = P.at(118, 56);
    blob(p, 44, 48, (m) => { m.rect(6, 4, 30, 28); m.ellipse(21, 6, 15, 4); }, fill, dark);
    blob(p, 44, 48, (m) => m.rect(8, 24, 26, 7), shade(fill, 0.14), dark);
    blob(p, 44, 48, (m) => { m.rect(1, 21, 7, 15); m.ellipse(4.5, 21, 3.5, 3); }, fill, dark);
    blob(p, 44, 48, (m) => { m.rect(36, 21, 7, 15); m.ellipse(39.5, 21, 3.5, 3); }, fill, dark);
    p.rect(8, 38, 3, 6, legs);
    p.rect(33, 38, 3, 6, legs);
  }
  add('seat', 'seat-none', 'Empty corner', 0, 'Room for a chair.', null);
  add('seat', 'seat-armchair', 'Coral armchair', 480, 'For reading, later.', (P) => armchair(P, C.coral, C.woodD));
  add('seat', 'seat-sage', 'Sage armchair', 480, 'Green and comfy.', (P) => armchair(P, C.sage, C.woodD));
  add('seat', 'seat-beanbag', 'Mustard beanbag', 420, 'It fits whoever sits.', (P) => {
    const p = P.at(120, 66);
    blob(p, 42, 38, (m) => { m.ellipse(21, 24, 20, 11); m.ellipse(21, 14, 14, 10); }, C.mustard, C.mustardD);
    blob(p.at(9, 7), 14, 10, (m) => m.ellipse(7, 5, 6, 3.4), 'rgba(255,255,255,0.3)');
    p.line(6, 22, 21, 20, C.mustardD);
    p.line(21, 20, 36, 22, C.mustardD);
  });
  add('seat', 'seat-sofa', 'Teal loveseat', 760, 'Room for you too.', (P) => {
    const dark = C.tealD;
    const p = P.at(114, 60);
    blob(p, 46, 46, (m) => { m.rect(5, 2, 36, 26); m.ellipse(23, 4, 18, 4); }, C.teal, dark);
    blob(p, 46, 46, (m) => m.rect(7, 22, 15, 7), shade(C.teal, 0.14), dark);
    blob(p, 46, 46, (m) => m.rect(24, 22, 15, 7), shade(C.teal, 0.14), dark);
    blob(p, 46, 46, (m) => { m.rect(0, 19, 7, 17); m.ellipse(3.5, 19, 3.5, 3); }, C.teal, dark);
    blob(p, 46, 46, (m) => { m.rect(39, 19, 7, 17); m.ellipse(42.5, 19, 3.5, 3); }, C.teal, dark);
    p.rect(7, 36, 3, 4, C.woodD);
    p.rect(36, 36, 3, 4, C.woodD);
    disc(P, 137, 78, 5, 5, C.mustard, C.mustardD);
  });
  add('seat', 'seat-rocking', 'Rocking chair', 640, 'It creaks nicely.', (P) => {
    const p = P.at(120, 62);
    blob(p, 40, 44, (m) => m.rect(8, 0, 24, 4), C.woodL, C.woodD);
    p.vline(10, 4, 22, C.woodD);
    p.vline(29, 4, 22, C.woodD);
    for (let x = 14; x < 28; x += 4) p.vline(x, 5, 20, C.wood);
    blob(p, 40, 44, (m) => m.rect(6, 24, 30, 4), C.woodL, C.woodD);
    p.rect(9, 28, 3, 9, C.woodD);
    p.rect(30, 28, 3, 9, C.woodD);
    for (let x = 0; x < 40; x++) p.px(x, 35 + Math.round(3 * (1 - ((x - 20) / 20) ** 2)), C.woodD);
    box(p, 11, 19, 20, 6, C.pink, C.pinkD);
  });
  add('seat', 'seat-velvet', 'Velvet armchair', { gold: 5 }, 'Plum, with gold feet.', (P) => {
    armchair(P, C.plum, C.goldD);
    for (const x of [127, 133, 139]) for (const y of [66, 72]) P.px(x, y, C.plumD);
  });

  /* ---------- side table ---------- */
  add('table', 'table-none', 'Nothing yet', 0, 'Space beside the cushion.', null);
  add('table', 'table-side', 'Side table', 340, 'A cup of tea waits.', (P) => {
    P.vline(41, 89, 15, C.woodD);
    P.vline(42, 89, 15, C.woodD);
    disc(P, 42, 105, 8, 2, C.wood, C.woodD);
    disc(P, 42, 87, 15, 4, C.woodL, C.woodD);
    box(P, 37, 78, 8, 7, C.coral, C.coralD);
    P.rect(45, 80, 2, 3, C.coralD);
    P.px(45, 81, C.cream);
    P.hline(38, 78, 6, C.cream);
  });
  add('table', 'table-desk', 'Writing desk', 520, 'For the thinking part.', (P) => {
    const p = P.at(26, 80);
    p.rect(4, 10, 3, 18, C.woodD);
    p.rect(25, 10, 3, 18, C.woodD);
    p.hline(7, 14, 21, C.wood);
    box(p, 2, 6, 28, 4, C.woodL, C.woodD);
    box(p, 8, 1, 11, 5, C.white, C.greyD);
    p.hline(10, 3, 7, C.greyD);
    p.hline(10, 4, 5, C.greyD);
    p.line(21, 5, 28, 2, C.mustardD);
  });
  add('table', 'table-books', 'Stack of books', 300, 'To read in the break.', (P, t) => {
    const spec = [[18, C.teal, 0], [16, C.coral, 2], [17, C.mustard, -1], [14, C.plum, 1]];
    spec.forEach((b, i) => box(P, 33 + b[2], 104 - (i + 1) * 4, b[0], 4, b[1], shade(b[1], -0.35)));
    box(P, 38, 84, 4, 4, C.cream, C.greyD);
    flame(P, 39, 83, 3, t);
  }, { anim: true });
  add('table', 'table-record', 'Record player', 640, 'It plays while you work.', (P, t) => {
    const p = P.at(26, 66);
    p.rect(4, 22, 3, 20, C.woodD);
    p.rect(25, 22, 3, 20, C.woodD);
    box(p, 0, 18, 32, 5, C.woodL, C.woodD);
    box(p, 3, 8, 26, 11, C.wood, C.woodD);
    disc(p, 13, 13, 7, 4.5, '#2B2A33', C.ink);
    disc(p, 13, 13, 2, 1.3, C.pink);
    const a = t * 5;
    p.px(13 + Math.round(Math.cos(a) * 5), 13 + Math.round(Math.sin(a) * 3), C.grey);
    p.line(25, 10, 20, 14, C.metalD);
    p.px(20, 14, C.ink);
    for (let i = 0; i < 3; i++) p.grid(NOTE, { n: i % 2 ? C.plumD : C.tealD }, 23 + i * 3 + Math.round(Math.sin(t * 3 + i)), 5 - Math.floor((t * 6 + i * 2.3) % 8));
  }, { anim: true });
  add('table', 'table-fish', 'Fish tank', { gold: 4 }, 'One fish, always swimming.', (P, t) => {
    const p = P.at(27, 70);
    p.rect(3, 34, 3, 4, C.metalD);
    p.rect(24, 34, 3, 4, C.metalD);
    p.rect(0, 4, 30, 31, '#8FD0E3');
    p.rect(2, 10, 26, 23, '#79C2DA');
    p.rect(2, 30, 26, 3, '#E6C08E');
    p.vline(6, 20, 10, C.leafD);
    disc(p, 6, 22, 2.5, 3, C.leaf);
    const fx = 8 + Math.round(12 * (0.5 + 0.5 * Math.sin(t * 0.9)));
    const dir = Math.cos(t * 0.9) > 0 ? 1 : -1;
    disc(p, fx, 17, 3, 2, '#F28A3C', C.coralD);
    p.px(fx + 2 * dir, 16, C.ink);
    for (const dy of [-1, 0, 1]) p.px(fx - 4 * dir, 17 + dy, C.coralD);
    p.px(fx - 5 * dir, 17, C.coralD);
    for (let i = 0; i < 3; i++) p.px(21 - i * 3, 29 - ((Math.floor(t * 4) + i * 6) % 18), '#E6F7FC');
    p.vline(2, 7, 5, 'rgba(255,255,255,0.6)');
    p.frame(0, 4, 30, 31, C.metalD);
    box(p, -1, 2, 32, 3, C.metal, C.metalD);
  }, { anim: true });

  /* ---------- extras on the floor ---------- */
  add('extra', 'extra-none', 'Clear corner', 0, 'Space for a treat.', null);
  add('extra', 'extra-petbed', 'Cat bed', 560, 'A cat who believes in you.', (P, t) => {
    const p = P.at(110, 100);
    disc(p, 22, 14, 21, 9, C.pink, C.pinkD);
    disc(p, 22, 13, 16, 6, shade(C.pink, -0.12));
    blob(p, 46, 28, (m) => m.ellipse(22, 12, 11, 6), C.grey, C.greyD);
    blob(p, 46, 28, (m) => { m.circle(31, 9, 4); m.poly([[28, 7], [28, 3], [31, 6]]); m.poly([[33, 6], [34, 3], [35, 7]]); }, C.grey, C.greyD);
    p.px(30, 8, C.ink);
    p.px(33, 8, C.ink);
    p.line(12, 12, 15, 16, C.greyD);
    p.line(18, 14, 21, 17, C.greyD);
    p.grid(NOTE.map((r) => r.replace(/n/g, 'z')), { z: C.plumD }, 38, 0 - Math.floor((t * 1.5) % 4));
  }, { anim: true });
  add('extra', 'extra-crate', 'Crate of yarn', 380, 'Spare wool for later.', (P) => {
    const p = P.at(114, 96);
    disc(p, 8, 6, 5, 4, C.pink, C.pinkD);
    disc(p, 17, 5, 5, 4, C.teal, C.tealD);
    disc(p, 26, 6, 5, 4, C.mustard, C.mustardD);
    box(p, 0, 8, 34, 20, C.wood, C.woodD);
    for (const y of [13, 18, 23]) p.hline(1, y, 32, C.woodD);
    for (const x of [8, 17, 26]) p.vline(x, 9, 19, C.woodL);
    p.hline(1, 8, 32, C.woodL);
  });
  add('extra', 'extra-succulent', 'Little succulent', 240, 'Small and steady.', (P) => {
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      disc(P, 132 + Math.round(Math.cos(a) * 5), 109 + Math.round(Math.sin(a) * 4), 3.4, 2.6, i % 2 ? C.sage : C.mint);
    }
    disc(P, 132, 109, 3, 2.4, C.sageD);
    pot(P, 132, 124, 13, 10, 10, C.terra, C.terraD);
  });
  add('extra', 'extra-toybox', 'Toy chest', 460, 'A bear keeps watch.', (P) => {
    const p = P.at(114, 92);
    blob(p, 38, 34, (m) => { m.circle(19, 8, 6); m.circle(14, 2, 2.4); m.circle(24, 2, 2.4); }, '#C9925B', C.woodD);
    disc(p, 14, 2, 1.2, 1.2, C.pink);
    disc(p, 24, 2, 1.2, 1.2, C.pink);
    disc(p, 19, 10, 3, 2.4, '#E6C08E');
    p.px(17, 7, C.ink);
    p.px(21, 7, C.ink);
    p.px(19, 9, C.ink);
    box(p, 0, 14, 38, 6, C.teal, C.tealD);
    box(p, 2, 20, 34, 12, C.teal, C.tealD);
    p.rect(16, 20, 6, 4, C.gold);
  });
  add('extra', 'extra-gramophone', 'Gramophone', { gold: 6 }, 'Brass and old songs.', (P, t) => {
    const p = P.at(114, 96);
    box(p, 2, 14, 22, 14, C.wood, C.woodD);
    disc(p, 13, 14, 8, 3, '#2B2A33', C.ink);
    p.line(24, 15, 20, 11, C.metalD);
    blob(p, 40, 30, (m) => { m.poly([[20, 12], [36, 1], [39, 9], [23, 16]]); m.rect(20, 11, 4, 6); }, C.gold, C.goldD);
    p.line(25, 11, 36, 5, '#F9D65C');
    for (let i = 0; i < 3; i++) p.grid(NOTE, { n: C.plumD }, 29 + i * 3, 3 - Math.floor((t * 5 + i * 2) % 7));
  }, { anim: true });
  add('extra', 'extra-firebasket', 'Fire basket', 700, 'A small fire, safely boxed.', (P, t) => {
    const p = P.at(112, 92);
    disc(P, 132, 112, 22, 9, 'rgba(255,190,90,0.16)');
    p.rect(6, 24, 3, 8, C.ink);
    p.rect(31, 24, 3, 8, C.ink);
    for (let i = 0; i < 6; i++) flame(p, 10 + i * 3, 16, 6 + (i % 3) * 2, t);
    blob(p, 40, 36, (m) => { m.rect(4, 14, 32, 8); m.ellipse(20, 22, 16, 7); }, '#3A3A42', C.ink);
    p.hline(5, 14, 30, '#5C5C66');
    p.rect(10, 10, 8, 3, C.woodD);
    p.rect(22, 10, 8, 3, C.wood);
  }, { anim: true });

  /* ---------- the buddy's cushion and yarn basket ---------- */
  add('cushion', 'cushion-round', 'Round floor cushion', 0, 'The nook as it started.', (P) => {
    disc(P, 80, 102, 21, 7, '#F4BC93', '#D48F63');
    disc(P, 80, 101, 16, 4.5, '#F9D4B4');
    disc(P, 80, 101, 2, 1.4, '#D48F63');
  });
  add('cushion', 'cushion-square', 'Tufted square cushion', 240, 'Neat and firm.', (P) => {
    const p = P.at(56, 94);
    blob(p, 48, 18, (m) => { m.rect(3, 3, 42, 11); m.ellipse(24, 8.5, 21, 5.5); }, C.teal, C.tealD);
    for (const x of [12, 24, 36]) disc(p, x, 8, 1.2, 1, C.tealD);
    p.hline(6, 4, 36, shade(C.teal, 0.2));
  });
  add('cushion', 'cushion-cloud', 'Cloud cushion', { gold: 3 }, 'Sitting on weather.', (P) => {
    const p = P.at(56, 92);
    blob(p, 48, 20, (m) => { m.ellipse(11, 11, 10, 6); m.ellipse(24, 9, 12, 7); m.ellipse(37, 11, 10, 6); m.rect(10, 12, 28, 4); }, C.white, C.greyD);
    disc(p, 18, 7, 4, 2, C.white);
  });
  add('cushion', 'cushion-chair', 'Little wooden chair', 420, 'A proper seat.', (P) => {
    box(P, 60, 96, 40, 4, C.woodL, C.woodD);
    P.rect(62, 100, 3, 6, C.woodD);
    P.rect(95, 100, 3, 6, C.woodD);
  }, {
    // the back of the chair goes behind the buddy
    back(P) {
      box(P, 62, 68, 36, 4, C.woodL, C.woodD);
      P.rect(63, 72, 3, 24, C.wood);
      P.rect(94, 72, 3, 24, C.wood);
      P.rect(74, 74, 12, 3, C.wood);
    },
  });
  add('cushion', 'cushion-mushroom', 'Toadstool seat', 360, 'Straight from the forest.', (P) => {
    box(P, 71, 96, 18, 9, '#F4E8D6', '#C9B08C');
    disc(P, 80, 97, 23, 8, '#E05A4F', '#B23C35');
    disc(P, 70, 95, 2, 1.5, C.white);
    disc(P, 86, 93, 2.4, 1.7, C.white);
    disc(P, 78, 99, 1.6, 1.2, C.white);
    disc(P, 92, 97, 1.6, 1.2, C.white);
  });
  add('basket', 'basket-wicker', 'Wicker basket', 0, 'The nook as it started.', (P) => {
    const p = P.at(99, 88);
    blob(p, 18, 18, (m) => m.poly([[2, 2], [16, 2], [14, 16], [4, 16]]), C.woodL, C.woodD);
    for (const y of [5, 8, 11, 14]) p.hline(3, y, 12, C.wood);
    for (let x = 5; x < 15; x += 3) p.vline(x, 3, 13, C.woodD);
    p.rect(1, 1, 16, 2, C.woodD);
    p.hline(1, 1, 16, C.wood);
  });
  add('basket', 'basket-bucket', 'Mint tin bucket', 160, 'Dented, and proud of it.', (P) => {
    const p = P.at(99, 86);
    blob(p, 18, 20, (m) => m.poly([[2, 5], [16, 5], [14, 18], [4, 18]]), C.mint, C.tealD);
    p.hline(2, 5, 15, C.tealD);
    p.hline(3, 6, 13, '#C4EEE0');
    for (let x = 5; x <= 13; x++) p.px(x, 3 - Math.round(2 * (1 - ((x - 9) / 4.5) ** 2)), C.metalD);
    p.vline(5, 3, 3, C.metalD);
    p.vline(13, 3, 3, C.metalD);
  });
  add('basket', 'basket-bag', 'Canvas tote', 200, 'Yarn, and a sandwich.', (P) => {
    const p = P.at(99, 88);
    for (let x = 4; x <= 13; x++) p.px(x, 3 - Math.round(3 * (1 - ((x - 8.5) / 4.5) ** 2)), C.woodD);
    box(p, 1, 4, 16, 13, '#F3E3C8', C.greyD);
    p.hline(2, 10, 14, C.coral);
    p.hline(2, 11, 14, C.coral);
  });
  add('basket', 'basket-gold', 'Golden basket', { gold: 2 }, 'For your best wool.', (P) => {
    const p = P.at(99, 88);
    blob(p, 18, 18, (m) => m.poly([[2, 2], [16, 2], [14, 16], [4, 16]]), C.gold, C.goldD);
    for (const y of [5, 8, 11, 14]) p.hline(3, y, 12, '#F9D65C');
    for (let x = 5; x < 15; x += 3) p.vline(x, 3, 13, C.goldD);
    p.rect(1, 1, 16, 2, C.goldD);
    p.hline(1, 1, 16, C.gold);
  });

  /* ---------- slots: where things go, and where they can be tapped ---------- */
  const SLOTS = [
    { id: 'wall', name: 'Wall', area: [0, 0, 160, 85] },
    { id: 'floor', name: 'Floor', area: [0, 85, 160, 43] },
    { id: 'garland', name: 'Garland', area: [4, 2, 152, 18] },
    { id: 'window', name: 'Window', area: [100, 4, 56, 52] },
    { id: 'art', name: 'Wall decor', area: [6, 16, 52, 40] },
    { id: 'light', name: 'Lamp', area: [62, 0, 36, 34] },
    { id: 'plant', name: 'Plant', area: [2, 40, 28, 54] },
    { id: 'seat', name: 'Seating', area: [114, 54, 46, 48] },
    { id: 'table', name: 'Side table', area: [25, 66, 34, 44] },
    { id: 'rug', name: 'Rug', area: [30, 93, 100, 34] },
    { id: 'extra', name: 'Floor treats', area: [110, 98, 50, 30] },
    { id: 'cushion', name: 'Cushion', area: [56, 92, 48, 16] },
    { id: 'basket', name: 'Yarn basket', area: [97, 80, 22, 24] },
  ];
  // smallest areas first, so a tap picks the thing on top
  const TAP_ORDER = ['basket', 'cushion', 'extra', 'table', 'seat', 'plant', 'light', 'art', 'window', 'garland', 'rug', 'floor', 'wall'];
  const slotById = {};
  SLOTS.forEach((s) => { slotById[s.id] = s; });
  // the order the room is painted, back to front
  const PAINT_ORDER = ['wall', 'floor', 'garland', 'window', 'art', 'light', 'plant', 'seat', 'rug', 'table', 'cushion', 'basket', 'extra'];

  function slotAt(x, y) {
    for (const id of TAP_ORDER) {
      const a = slotById[id].area;
      if (x >= a[0] && y >= a[1] && x < a[0] + a[2] && y < a[1] + a[3]) return id;
    }
    return null;
  }

  NS.items = {
    W, H, FLOOR_Y, C, list, byId, SLOTS, slotById, slotAt, itemsIn: (slot) => list.filter((it) => it.slot === slot), PAINT_ORDER,
    START: {
      wall: 'wall-cream', floor: 'floor-wood', garland: 'garland-none', window: 'win-square', art: 'art-none', light: 'light-bulb',
      plant: 'plant-none', seat: 'seat-none', table: 'table-none', rug: 'rug-none', extra: 'extra-none', cushion: 'cushion-round', basket: 'basket-wicker',
    },
  };
})();
