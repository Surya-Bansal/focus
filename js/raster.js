/* Focus Nook - tiny integer drawing tools.
   Everything is drawn with whole pixels on a small canvas, then scaled up
   without smoothing, so the art stays crisp at any screen size. */
(function () {
  'use strict';
  const NS = (window.FN = window.FN || {});

  const DIRS4 = [[1, 0], [-1, 0], [0, 1], [0, -1]];
  const DIRS8 = DIRS4.concat([[1, 1], [1, -1], [-1, 1], [-1, -1]]);

  /* A boolean grid. Shapes are combined with set operations and painted
     once, which gives clean one-pixel outlines and rims. */
  class Mask {
    constructor(w, h) {
      this.w = w;
      this.h = h;
      this.d = new Uint8Array(w * h);
    }
    get(x, y) {
      return x >= 0 && y >= 0 && x < this.w && y < this.h && this.d[y * this.w + x] === 1;
    }
    set(x, y, v) {
      if (x >= 0 && y >= 0 && x < this.w && y < this.h) this.d[y * this.w + x] = v ? 1 : 0;
      return this;
    }
    rect(x, y, w, h) {
      for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) this.set(i, j, 1);
      return this;
    }
    /* Filled ellipse; a pixel counts when its centre is inside. */
    ellipse(cx, cy, rx, ry) {
      for (let y = Math.floor(cy - ry); y <= Math.ceil(cy + ry); y++) {
        for (let x = Math.floor(cx - rx); x <= Math.ceil(cx + rx); x++) {
          const dx = (x + 0.5 - cx) / rx;
          const dy = (y + 0.5 - cy) / ry;
          if (dx * dx + dy * dy <= 1) this.set(x, y, 1);
        }
      }
      return this;
    }
    circle(cx, cy, r) {
      return this.ellipse(cx, cy, r, r);
    }
    /* Filled polygon from a list of [x, y] points, using even-odd scanlines. */
    poly(pts) {
      let minY = Infinity;
      let maxY = -Infinity;
      for (const p of pts) {
        minY = Math.min(minY, p[1]);
        maxY = Math.max(maxY, p[1]);
      }
      for (let y = Math.floor(minY); y <= Math.ceil(maxY); y++) {
        const yc = y + 0.5;
        const xs = [];
        for (let i = 0; i < pts.length; i++) {
          const a = pts[i];
          const b = pts[(i + 1) % pts.length];
          if ((a[1] <= yc && b[1] > yc) || (b[1] <= yc && a[1] > yc)) {
            xs.push(a[0] + ((yc - a[1]) / (b[1] - a[1])) * (b[0] - a[0]));
          }
        }
        xs.sort((p, q) => p - q);
        for (let k = 0; k + 1 < xs.length; k += 2) {
          for (let x = Math.ceil(xs[k] - 0.5); x + 0.5 < xs[k + 1]; x++) this.set(x, y, 1);
        }
      }
      return this;
    }
    /* Thick line: a (2t-1) square brush walked along Bresenham points. */
    line(x0, y0, x1, y1, t) {
      const r = t - 1;
      let x = Math.round(x0);
      let y = Math.round(y0);
      const ex = Math.round(x1);
      const ey = Math.round(y1);
      const dx = Math.abs(ex - x);
      const dy = -Math.abs(ey - y);
      const sx = x < ex ? 1 : -1;
      const sy = y < ey ? 1 : -1;
      let err = dx + dy;
      for (;;) {
        this.rect(x - r, y - r, 2 * r + 1, 2 * r + 1);
        if (x === ex && y === ey) break;
        const e2 = 2 * err;
        if (e2 >= dy) { err += dy; x += sx; }
        if (e2 <= dx) { err += dx; y += sy; }
      }
      return this;
    }
    shifted(dx, dy) {
      const m = new Mask(this.w, this.h);
      for (let y = 0; y < this.h; y++) for (let x = 0; x < this.w; x++) {
        if (this.d[y * this.w + x]) m.set(x + dx, y + dy, 1);
      }
      return m;
    }
    union(other) {
      const m = new Mask(this.w, this.h);
      for (let i = 0; i < m.d.length; i++) m.d[i] = this.d[i] | other.d[i];
      return m;
    }
    minus(other) {
      const m = new Mask(this.w, this.h);
      for (let i = 0; i < m.d.length; i++) m.d[i] = other.d[i] ? 0 : this.d[i];
      return m;
    }
    dilate(n, dirs) {
      let m = this;
      const d = dirs || DIRS8;
      for (let k = 0; k < (n || 1); k++) {
        let next = new Mask(this.w, this.h);
        for (const o of d) next = next.union(m.shifted(o[0], o[1]));
        m = next;
      }
      return m;
    }
    paint(pen, colour) {
      for (let y = 0; y < this.h; y++) for (let x = 0; x < this.w; x++) {
        if (this.d[y * this.w + x]) pen.px(x, y, colour);
      }
      return this;
    }
  }

  /* A pen draws on one canvas through an offset, so a sprite can be written
     in its own small coordinates and placed anywhere on the stage. */
  class Pen {
    constructor(ctx, ox, oy) {
      this.ctx = ctx;
      this.ox = ox || 0;
      this.oy = oy || 0;
    }
    at(ox, oy) {
      return new Pen(this.ctx, this.ox + ox, this.oy + oy);
    }
    px(x, y, c) {
      this.ctx.fillStyle = c;
      this.ctx.fillRect(this.ox + x, this.oy + y, 1, 1);
    }
    rect(x, y, w, h, c) {
      this.ctx.fillStyle = c;
      this.ctx.fillRect(this.ox + x, this.oy + y, w, h);
    }
    frame(x, y, w, h, c) {
      this.rect(x, y, w, 1, c);
      this.rect(x, y + h - 1, w, 1, c);
      this.rect(x, y + 1, 1, h - 2, c);
      this.rect(x + w - 1, y + 1, 1, h - 2, c);
    }
    hline(x, y, w, c) {
      this.rect(x, y, w, 1, c);
    }
    vline(x, y, h, c) {
      this.rect(x, y, 1, h, c);
    }
    line(x0, y0, x1, y1, c, t) {
      const r = (t || 1) - 1;
      let x = Math.round(x0);
      let y = Math.round(y0);
      const ex = Math.round(x1);
      const ey = Math.round(y1);
      const dx = Math.abs(ex - x);
      const dy = -Math.abs(ey - y);
      const sx = x < ex ? 1 : -1;
      const sy = y < ey ? 1 : -1;
      let err = dx + dy;
      this.ctx.fillStyle = c;
      for (;;) {
        this.ctx.fillRect(this.ox + x - r, this.oy + y - r, 2 * r + 1, 2 * r + 1);
        if (x === ex && y === ey) break;
        const e2 = 2 * err;
        if (e2 >= dy) { err += dy; x += sx; }
        if (e2 <= dx) { err += dx; y += sy; }
      }
    }
    /* Rows of characters; the palette maps each character to a colour. */
    grid(rows, palette, x, y, flip) {
      for (let j = 0; j < rows.length; j++) {
        const row = rows[j];
        for (let i = 0; i < row.length; i++) {
          const ch = flip ? row[row.length - 1 - i] : row[i];
          const c = palette[ch];
          if (c) this.px(x + i, y + j, c);
        }
      }
    }
    blit(canvas, x, y) {
      this.ctx.drawImage(canvas, this.ox + x, this.oy + y);
    }
  }

  function makeCanvas(w, h, draw) {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const ctx = c.getContext('2d');
    ctx.imageSmoothingEnabled = false;
    if (draw) draw(new Pen(ctx, 0, 0), ctx);
    return c;
  }

  /* Mix a hex colour towards white (amount > 0) or black (amount < 0). */
  function shade(hex, amount) {
    const n = parseInt(hex.slice(1), 16);
    let r = n >> 16;
    let g = (n >> 8) & 255;
    let b = n & 255;
    const target = amount > 0 ? 255 : 0;
    const a = Math.abs(amount);
    r = Math.round(r + (target - r) * a);
    g = Math.round(g + (target - g) * a);
    b = Math.round(b + (target - b) * a);
    return '#' + ((1 << 24) | (r << 16) | (g << 8) | b).toString(16).slice(1);
  }

  NS.raster = { Mask, Pen, makeCanvas, shade, DIRS4, DIRS8 };
})();
