/* Development contact sheets.
   ?mode=buddy  (default) every skin and pose. ?s= scale, ?cols= wrap, ?skin=a,b picks skins.
   ?mode=room   the whole room. ?room=slot=item,slot=item places items, ?bucket=day|dusk|night|dawn,
                ?mode2=focus|cheer|sad|sleep sets the buddy, ?all=1 fills every slot.
   ?mode=items  each item alone in the room. ?from= and ?to= pick a page. */
(function () {
  'use strict';
  const NS = window.FN;
  const B = NS.Buddy;
  const I = NS.items;
  const q = new URLSearchParams(location.search);
  const S = Number(q.get('s') || 4);
  const mode = q.get('mode') || 'buddy';
  const c = document.getElementById('sheet');
  const ctx = c.getContext('2d');
  ctx.imageSmoothingEnabled = false;
  const P = new NS.raster.Pen(ctx, 0, 0);

  // Text is drawn in page pixels; callers pass logical coordinates and `k` is the scale in use.
  function label(text, x, y, k) {
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = '#3f2e24';
    ctx.font = `${Math.max(10, Math.round(k * 3))}px sans-serif`;
    ctx.fillText(text, x * k, y * k);
    ctx.restore();
  }

  if (mode === 'buddy') {
    const cols = Number(q.get('cols') || 0) || 9;
    const only = q.get('skin');
    const poses = [
      ['sit', { face: 'open', scarf: 0 }],
      ['wave', { frame: 1, scarf: 5 }],
      ['knit', { work: 4, frame: 0, yarn: '#E8607A' }],
      ['knit', { work: 18, frame: 1, yarn: '#E8607A' }],
      ['cheer', { t: 0.3 }],
      ['sad', { t: 0.2, work: 2 }],
      ['sleep', { frame: 1, t: 0.4 }],
      ['tea', { t: 0.6 }],
      ['plead', { work: 10 }],
    ];
    const skins = only ? B.SKINS.filter((k) => only.split(',').includes(k.id)) : B.SKINS;
    const CW = 60;
    const CH = 78;
    const poseRows = Math.ceil(poses.length / cols);
    c.width = (cols + 1) * CW * S;
    c.height = skins.length * poseRows * CH * S;
    ctx.scale(S, S);
    skins.forEach((skin, r) => {
      const by0 = r * poseRows * CH;
      P.rect(0, by0, (cols + 1) * CW, poseRows * CH, r % 2 ? '#fbf1e3' : '#f3e4cf');
      poses.forEach(([pose, extra], i) => {
        const x0 = ((i % cols) + 1) * CW;
        const y0 = by0 + Math.floor(i / cols) * CH;
        P.rect(x0, y0, CW, 52, '#dcebe0');
        P.rect(x0, y0 + 52, CW, CH - 52, '#c99a6b');
        ctx.fillStyle = '#e9b98a';
        for (let x = -16; x <= 16; x++) {
          const h = Math.round(4 * Math.sqrt(Math.max(0, 1 - (x / 17) * (x / 17))));
          ctx.fillRect(x0 + 30 + x, y0 + 63 - h, 1, h * 2);
        }
        B.draw(P, Object.assign({ x: x0 + 30, y: y0 + 60, skin: skin.id, pose }, extra));
      });
      label(skin.name, 0.6, by0 + 9, S);
    });
  } else {
    const room = Object.assign({}, I.START);
    if (q.get('all')) {
      for (const slot of I.SLOTS) {
        const options = I.list.filter((it) => it.slot === slot.id && it.draw);
        room[slot.id] = options[options.length - 1].id;
      }
    }
    (q.get('room') || '').split(',').filter(Boolean).forEach((pair) => {
      const [slot, item] = pair.split('=');
      if (I.slotById[slot] && I.byId[item]) room[slot] = item;
    });
    const bucket = q.get('bucket') || 'day';
    const view = (over) => Object.assign({
      mode: 'idle', room, skin: q.get('buddy') || 'purl', scarf: Number(q.get('scarf') || 0),
      progress: Number(q.get('progress') || 0.45), yarn: q.get('yarn') || '#E8607A', bucket, lampOn: q.get('lamp') !== '0',
    }, over || {});
    const date = new Date();
    if (mode === 'room') {
      c.width = 160 * S;
      c.height = 128 * S;
      const z = q.get('zoom') === '2' ? 2 : 1;
      NS.Scene.setZoom(z, -10);
      NS.Scene.draw(view({ mode: q.get('buddyMode') || 'idle' }), 0.4, date);
      NS.Scene.show(c, 10);
    } else {
      const cols = Number(q.get('cols') || 4);
      const from = Number(q.get('from') || 0);
      const to = Math.min(I.list.length, Number(q.get('to') || I.list.length));
      const page = I.list.slice(from, to);
      const rows = Math.ceil(page.length / cols);
      c.width = cols * 160 * S;
      c.height = rows * 140 * S;
      ctx.scale(S, S);
      page.forEach((item, i) => {
        const x0 = (i % cols) * 160;
        const y0 = Math.floor(i / cols) * 140;
        const one = Object.assign({}, I.START, { [item.slot]: item.id });
        NS.Scene.draw(view({ room: one, mode: 'idle', progress: 0 }), 0.4, date);
        const tmp = document.createElement('canvas');
        tmp.width = 160;
        tmp.height = 128;
        NS.Scene.show(tmp, 10);
        ctx.drawImage(tmp, x0, y0, 160, 128);
        P.rect(x0, y0 + 128, 160, 12, '#f3e4cf');
        const price = typeof item.price === 'object' ? ` (gold ${item.price.gold})` : '';
        label(`${item.id}${price}`, x0 + 1, y0 + 137.5, S);
      });
    }
  }
  window.__sheetReady = true;
})();
