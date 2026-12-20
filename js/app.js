/* Focus Nook - the app: wires the screens to the rules and paints the scene. */
(function () {
  'use strict';
  const NS = window.FN;
  const C = NS.Core;
  const Store = NS.store;
  const I = NS.items;
  const B = NS.Buddy;
  const Scene = NS.Scene;
  const Audio = NS.Audio;
  const params = new URLSearchParams(location.search);

  const $ = (sel, root) => (root || document).querySelector(sel);
  const $$ = (sel, root) => Array.from((root || document).querySelectorAll(sel));
  const ESCAPES = { 38: '&amp;', 60: '&lt;', 62: '&gt;', 34: '&quot;', 39: '&#39;' };
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ESCAPES[c.charCodeAt(0)]);
  const fmt = (n) => Math.round(n).toLocaleString('en-US');
  const hhmm = (ms) => {
    const s = Math.max(0, Math.ceil(ms / 1000));
    return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
  };
  const nowSec = () => performance.now() / 1000;
  const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
  const stepsOf5 = (m) => Math.max(5, Math.min(120, Math.round(m / 5) * 5));

  const PRESETS = [15, 25, 45, 60];
  const START_LINES = ["You work, I'll knit.", 'Needles ready. Go!', "I'll have this row done by the bell."];
  const BUY_LINES = ['Ooh, that looks right at home.', 'Good pick. Cosier already.', "I'll take care of this one."];
  const PEEK_LINES = ["Still knitting! Put me down and I'll keep going.", 'You can do this. I believe in you.', 'Shh. I am counting stitches.'];
  const PEEK_AGAIN = ['Still here, still knitting.', 'The row is waiting for you.', 'I kept your place.'];

  /* ---------- state ---------- */
  // A furnished nook with a history, for looking around without touching the real save.
  function demoState() {
    const s = C.fresh();
    s.onboarded = true;
    s.wallet = { yarn: 1240, gold: 6 };
    const extra = ['wall-sage', 'floor-checker', 'garland-bunting', 'win-arch', 'art-landscape', 'light-dome', 'plant-monstera', 'seat-armchair', 'table-side', 'rug-oval', 'extra-petbed'];
    s.owned = s.owned.concat(extra);
    Object.assign(s.room, {
      wall: 'wall-sage', floor: 'floor-checker', garland: 'garland-bunting', window: 'win-arch', art: 'art-landscape', light: 'light-dome',
      plant: 'plant-monstera', seat: 'seat-armchair', table: 'table-side', rug: 'rug-oval', extra: 'extra-petbed',
    });
    const now = Date.now();
    const tasks = ['Deep work', 'Reading', 'Thesis chapter'];
    for (let d = 8; d >= 0; d--) {
      const t = now - d * 86400000;
      const n = 1 + ((d * 7) % 4);
      const rec = C.rec(s, t);
      rec.sessions = n;
      rec.minutes = n * 25;
      rec.yarn = n * 280;
      rec.unbroken = Math.ceil(n / 2);
      for (let k = 0; k < n; k++) {
        s.log.push({ at: t - 3600000 * d - k * 1800000, minutes: 25, task: tasks[d % 3], kind: d === 3 && k === 0 ? 'left' : 'done', unbroken: k % 2 === 0, yarn: 250 });
      }
    }
    s.log = s.log.sort((a, b) => b.at - a.at).slice(0, 20);
    s.tasks = tasks;
    s.streak = { count: 6, lastDay: C.dayKey(new Date(now - 86400000)), best: 9 };
    return s;
  }

  function demoStateSahi() {
    const s = C.fresh();
    s.onboarded = true;
    s.buddy = { name: 'Mochi', skin: 'matcha' };
    s.wallet = { yarn: 520, gold: 2 };
    const extra = ['wall-blush', 'floor-oak', 'garland-stars', 'win-round', 'light-lantern', 'plant-fern', 'seat-beanbag', 'rug-round'];
    s.owned = s.owned.concat(extra);
    Object.assign(s.room, {
      wall: 'wall-blush', floor: 'floor-oak', garland: 'garland-stars', window: 'win-round',
      light: 'light-lantern', plant: 'plant-fern', seat: 'seat-beanbag', rug: 'rug-round',
    });
    const now = Date.now();
    for (let d = 2; d >= 0; d--) {
      const t = now - d * 86400000;
      const rec = C.rec(s, t);
      rec.sessions = 2;
      rec.minutes = 50;
      rec.yarn = 500;
      rec.unbroken = 1;
      s.log.push({ at: t - 3600000, minutes: 25, task: 'Sketching', kind: 'done', unbroken: true, yarn: 313 });
    }
    s.log = s.log.sort((a, b) => b.at - a.at);
    s.tasks = ['Sketching', 'Reading'];
    s.streak = { count: 3, lastDay: C.dayKey(new Date(now)), best: 4 };
    return s;
  }

  let book;
  let state;
  let readonly = false;   // demo and fresh modes leave the real save and database alone
  if (params.has('demo')) {
    book = Store.normalizeBook({
      v: 1,
      active: 'surya',
      order: ['surya', 'sahi'],
      profiles: {
        surya: { id: 'surya', name: 'Surya', updatedAt: Date.now(), dirty: false, untouched: false, data: demoState() },
        sahi: { id: 'sahi', name: 'Sahi', updatedAt: Date.now(), dirty: false, untouched: false, data: demoStateSahi() },
      },
    });
    readonly = true;
  } else if (params.has('fresh')) {
    book = Store.starterBook();
    readonly = true;
  } else {
    try {
      book = Store.loadBook();
    } catch (e) {
      book = Store.starterBook();
    }
  }
  const curProfile = () => Store.activeProfile(book);
  state = curProfile().data;

  let syncMode = 'local'; // local | shared
  let syncing = false;
  let syncError = '';
  let lastSyncedAt = 0;
  let pushTimer = 0;
  const pendingPushIds = new Set();

  const save = (immediate) => {
    if (readonly) return;
    const p = Store.touchActive(book, state);
    Store.saveBook(book);
    if (syncMode === 'shared') queuePush(p, !!immediate);
  };
  const name = () => state.buddy.name;

  let page = 'home';
  let duration = stepsOf5(state.settings.minutes);
  let mood = 'idle';        // idle | wave | cheer | sad | plead
  let moodUntil = 0;        // a timed reaction ends at this point on the animation clock
  let moodSince = 0;
  let workAtStop = 0;
  let bucket = 'day';
  let pending = null;       // a finished session waiting for the user to look
  let lastResult = null;
  let selectedSlot = 'window';
  let sheetKind = '';
  let wakeLock = null;
  let bubbleTimer = 0;
  let installEvent = null;
  let lastYarn = C.YARNS[0];
  const finePointer = window.matchMedia('(pointer: fine)').matches;

  const app = $('#app');
  const stage = $('#stage');
  const stageCol = $('#stageCol');
  const bubble = $('#bubble');
  const overlay = $('#overlay');
  const sheet = $('#sheet');
  const out = (key, value) => $$(`[data-out="${key}"]`).forEach((el) => { el.textContent = value; });

  /* ---------- icons and sizing ---------- */
  function drawIcon(canvas) {
    const ctx = canvas.getContext('2d');
    const k = canvas.width / 10;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.imageSmoothingEnabled = false;
    ctx.scale(k, k);
    Scene.yarnBall(new NS.raster.Pen(ctx, 0, 0), 5, 5, 4.4, canvas.dataset.icon === 'gold' ? '#F2C14E' : '#E8607A');
  }
  const drawIcons = (root) => $$('canvas[data-icon]', root).forEach(drawIcon);

  // The stage is shown at a whole number of screen pixels per art pixel, so it stays sharp.
  function fitStage() {
    const wide = window.innerWidth >= 900;
    const w = (stageCol.clientWidth || window.innerWidth - 32) - 4;
    const h = Math.max(220, Math.min(window.innerHeight * (wide ? 0.78 : 0.42), w * 1.2));
    Scene.fit(stage, w, h);
    if (NS.pip.isOpen()) NS.pip.fit();
  }

  /* ---------- appearance ---------- */
  // "system" follows the phone or computer setting, so the page also changes when that does.
  const systemDark = window.matchMedia('(prefers-color-scheme: dark)');
  const isDark = () => (state.settings.appearance === 'system' ? systemDark.matches : state.settings.appearance === 'dark');
  function applyTheme() {
    const dark = isDark();
    document.documentElement.dataset.theme = dark ? 'dark' : 'light';
    const meta = $('#themeColor');
    if (meta) meta.content = dark ? '#17120F' : '#FFF7EA';
  }
  systemDark.addEventListener('change', () => {
    if (state.settings.appearance === 'system') applyTheme();
  });

  /* ---------- the scene ---------- */
  function moodAt(t) {
    if (moodUntil && t >= moodUntil) {
      moodUntil = 0;
      mood = 'idle';
    }
    const s = state.session;
    if (!s) return mood;
    if (s.phase === 'focus') return moodUntil ? mood : 'focus';
    return s.long ? 'sleep' : 'tea';
  }
  function sceneView(t) {
    const s = state.session;
    const focus = !!s && s.phase === 'focus';
    const room = page === 'room' && !state.session;
    return {
      mode: moodAt(t),
      room: state.room,
      skin: state.buddy.skin,
      scarf: C.streakNow(state, Date.now()),
      progress: focus ? C.progress(state, Date.now()) : 0,
      yarn: s ? s.yarn : lastYarn,
      since: moodSince,
      workAtStop,
      // in the dark appearance the nook is shown by lamplight, unless the room dimming is switched off
      bucket: isDark() && state.settings.nightTint ? 'night' : bucket,
      lampOn: state.settings.nightTint,
      rain: Audio.current() === 'rain',
      highlight: room ? I.slotById[selectedSlot].area : null,
    };
  }

  function placeBubble() {
    const at = Scene.bubbleAt(stage);
    bubble.style.left = at.x + 'px';
    bubble.style.top = at.y + 'px';
    bubble.classList.toggle('inside', !Scene.zoomedOut());
  }
  function say(text, ms) {
    bubble.textContent = text;
    placeBubble();
    bubble.hidden = false;
    clearTimeout(bubbleTimer);
    bubbleTimer = setTimeout(() => { bubble.hidden = true; }, ms || 3500);
  }

  /* ---------- the clock loop ---------- */
  let lastPulse = 0;
  let lastMinute = -1;
  function frame(ms) {
    const t = ms / 1000;
    const wall = Date.now();
    if (wall - lastPulse >= 250) {
      lastPulse = wall;
      pulse(wall);
    }
    Scene.draw(sceneView(t), t, new Date(wall));
    for (const c of Scene.all()) Scene.show(c, t);
    if (!bubble.hidden) placeBubble();
    if (NS.pip.isOpen()) NS.pip.tick(state.session ? hhmm(C.remaining(state, wall)) : '');
    requestAnimationFrame(frame);
  }
  function pulse(wall) {
    const minute = Math.floor(wall / 60000);
    if (minute !== lastMinute) {
      lastMinute = minute;
      bucket = Scene.bucketOf(new Date(wall));
      renderToday();
    }
    const ev = C.settle(state, wall);
    if (ev) handle(ev);
    else if (state.session) renderClock();
  }
  // Drawing stops in a hidden tab, so a plain interval keeps the time there.
  window.setInterval(() => {
    const ev = C.settle(state, Date.now());
    if (ev) handle(ev);
  }, 1000);

  function handle(ev) {
    if (!ev) return;
    if (ev.type === 'done') {
      save(true);
      mood = 'cheer';
      moodUntil = 0;
      Audio.stop();
      Audio.sfx('done');
      syncWakeLock();
      syncMedia();
      renderChrome();
      renderWallet();
      renderToday();
      if (document.hidden) {
        pending = ev;
        notify(`${name()} finished knitting`, `Your ${ev.minutes}-minute session is done. Come and collect ${fmt(ev.yarn)} yarn.`);
      } else {
        showResult(ev);
      }
    } else if (ev.type === 'breakDone') {
      save(true);
      Audio.sfx('bell');
      Audio.stop();
      mood = 'wave';
      moodUntil = nowSec() + 2.5;
      renderChrome();
      renderToday();
      say("Break's over. Ready when you are.", 5000);
    } else if (ev.type === 'peek') {
      save();
      mood = 'plead';
      moodUntil = nowSec() + 4;
      Audio.sfx('peek');
      say(peekLine(), 4500);
      renderPeeks();
    }
  }

  // Leaving and coming back are the two moments that matter in a session.
  function onHidden() {
    syncWakeLock();
    Audio.resume();
    if (state.session) {
      C.hidden(state, Date.now());
      save();
    }
    flushPush();
  }
  function onShown() {
    syncWakeLock();
    Audio.resume();
    if (pending) {
      const res = pending;
      pending = null;
      showResult(res);
      return;
    }
    handle(C.shown(state, Date.now()));
    if (!state.session && !readonly && syncMode === 'shared' && Date.now() - lastSyncedAt > 15000) {
      syncNow({ quiet: true });
    }
  }
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) onHidden();
    else onShown();
  });
  // coming back from the back-forward cache
  window.addEventListener('pageshow', (e) => {
    if (e.persisted) handle(C.shown(state, Date.now()));
  });

  /* ---------- one session ---------- */
  function startSession() {
    if (state.session) return;
    const task = $('#task').value.trim();
    state.settings.minutes = duration;
    if (task) state.tasks = [task].concat(state.tasks.filter((x) => x !== task)).slice(0, 6);
    C.start(state, { minutes: duration, task }, Date.now());
    lastYarn = state.session.yarn;
    save(true);
    Audio.unlock();
    Audio.play(state.settings.sound);
    askNotify();
    go('home');
    renderChrome();
    renderToday();
    say(pick(START_LINES), 3200);
    Audio.sfx('start');
    syncWakeLock();
    syncMedia();
  }

  function endEarly() {
    const rule = state.settings.earlyExit;
    workAtStop = Math.round(C.progress(state, Date.now()) * B.MAX_ROWS);
    const res = C.leave(state, Date.now());
    save(true);
    Audio.stop();
    syncWakeLock();
    syncMedia();
    if (rule === 'all') {
      mood = 'wave';
      moodUntil = nowSec() + 2.5;
      Audio.sfx('soft');
    } else {
      mood = 'sad';
      moodUntil = 0;
      moodSince = nowSec();
      Audio.sfx('sad');
    }
    renderChrome();
    renderWallet();
    renderToday();
    openSheet('early', `
      <h2 id="sheetTitle">Ended early</h2>
      <p class="lead">${rule === 'all' ? `<b>${esc(name())}</b> sets the needles down. Nice start.` : `<b>${esc(name())}</b> sighs. The last rows unravel.`}</p>
      <ul class="rewards">
        <li><canvas class="px-icon" data-icon="yarn" width="30" height="30" aria-hidden="true"></canvas><span class="num">+${fmt(res.yarn)}</span><span class="what">yarn kept</span></li>
      </ul>
      <p class="sub">${res.minutes > 0 ? `${res.minutes} minute${res.minutes === 1 ? '' : 's'} still count toward today.` : 'Under a minute, so nothing counts toward today yet.'}</p>
      <div class="row"><button class="btn primary" data-act="continue">Continue</button></div>`);
  }

  function showResult(res) {
    pending = null;
    lastResult = res;
    const why = [];
    if (res.unbroken) why.push('for staying away until the end');
    if (res.milestoneGold) why.push(`for a ${res.streak}-day streak`);
    if (res.goalHit) why.push("for reaching today's goal");
    openSheet('result', `
      <h2 id="sheetTitle">${res.unbroken ? 'Unbroken session!' : 'Session complete'}</h2>
      <p class="lead"><b>${esc(name())}</b> knitted for ${res.minutes} minutes${res.task ? ` while you worked on <b>${esc(res.task)}</b>` : ''}.</p>
      <ul class="rewards">
        <li><canvas class="px-icon" data-icon="yarn" width="30" height="30" aria-hidden="true"></canvas><span class="num">+${fmt(res.yarn)}</span><span class="what">yarn</span></li>
        ${res.gold ? `<li class="gold"><canvas class="px-icon" data-icon="gold" width="30" height="30" aria-hidden="true"></canvas><span class="num">+${res.gold}</span><span class="what">golden yarn</span>${why.length ? `<span class="why">${esc(why.join(' and '))}</span>` : ''}</li>` : ''}
      </ul>
      <p class="line"><b>${res.streak}-day streak</b> · ${res.goalMinutes} of ${state.settings.dailyGoal} minutes today</p>
      <div class="row">
        ${res.breakMinutes ? `<button class="btn primary" data-act="break">Take a ${res.breakMinutes}-minute break</button>` : ''}
        <button class="btn${res.breakMinutes ? '' : ' primary'}" data-act="continue">Continue</button>
      </div>`);
  }

  function onContinue() {
    const kind = sheetKind;
    closeSheet();
    mood = 'idle';
    moodUntil = 0;
    Scene.setZoom(1, nowSec());
    if (kind === 'result' && lastResult) {
      C.declineBreak(state, lastResult.breakLong);
      save();
      mood = 'wave';
      moodUntil = nowSec() + 2;
      say(pick(['Same time tomorrow?', 'That was a good row.', 'I start the next one when you do.']), 3500);
    }
    renderChrome();
    renderToday();
  }

  function peekLine() {
    const s = state.session;
    const distractions = String(state.settings.distractions || '').split(',').map((x) => x.trim()).filter(Boolean);
    if (s && s.peeks > 1) return pick(PEEK_AGAIN);
    if (distractions.length) return `No ${distractions[0]} until the bell, remember?`;
    if (s && s.task) return `Back to ${s.task}. I'll keep the needles going.`;
    return pick(PEEK_LINES);
  }

  /* ---------- sheets ---------- */
  function openSheet(kind, html) {
    sheetKind = kind;
    sheet.innerHTML = html;
    overlay.hidden = false;
    drawIcons(sheet);
    const first = sheet.querySelector('input, .btn.primary, .btn');
    if (first) first.focus({ preventScroll: true });
  }
  function closeSheet() {
    overlay.hidden = true;
    sheet.innerHTML = '';
    sheetKind = '';
  }
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape' || overlay.hidden) return;
    const btn = sheet.querySelector('[data-act="continue"], [data-act="leaveCancel"], [data-act="resetCancel"], [data-act="profileCancel"]');
    if (btn) btn.click();
  });
  sheet.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' || e.target.tagName !== 'INPUT') return;
    e.preventDefault();
    if (sheetKind === 'addProfile') createProfile();
    else if (sheetKind === 'onboard') finishOnboarding();
  });

  function finishOnboarding() {
    const userInput = $('#userNameInput');
    const buddyInput = $('#nameInput');
    state.buddy.name = ((buddyInput && buddyInput.value.trim()) || 'Purl').slice(0, 16);
    state.onboarded = true;
    const profile = Store.claimStarterProfile(book, userInput ? userInput.value : '');
    state = profile.data;
    if (!readonly) {
      Store.saveBook(book);
      if (syncMode === 'shared') queuePush(profile, true);
    }
    closeSheet();
    mood = 'wave';
    moodUntil = nowSec() + 2.5;
    renderPeople();
    renderChrome();
  }

  /* ---------- profiles and sync ---------- */
  function timeStamp(ms) {
    const d = new Date(ms);
    return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
  }

  function renderPeople() {
    const list = $('#peopleList');
    if (list) {
      const profiles = Store.listProfiles(book);
      list.innerHTML = profiles.map((p) => {
        const on = p.id === book.active;
        return `<button type="button" class="person-chip${on ? ' on' : ''}" data-profile="${esc(p.id)}" aria-pressed="${on}"><svg class="ico" aria-hidden="true"><use href="#i-user"/></svg><span>${esc(p.name)}</span></button>`;
      }).join('') + '<button type="button" class="person-chip add" data-act="addProfile"><svg class="ico" aria-hidden="true"><use href="#i-plus"/></svg><span>Add</span></button>';
    }
    const pill = $('#syncPill');
    if (pill) {
      if (readonly || (syncMode === 'local' && !syncing && !syncError)) {
        pill.hidden = true;
      } else {
        pill.hidden = false;
        pill.className = 'sync-pill' + (syncError ? ' err' : syncing ? ' busy' : '');
        pill.textContent = syncError ? 'Sync error' : syncing ? 'Syncing' : 'Synced';
      }
    }
  }

  function renderSync() {
    const cfg = Store.loadConfig();
    const urlEl = $('#sbUrl');
    const keyEl = $('#sbKey');
    if (urlEl && document.activeElement !== urlEl) urlEl.value = cfg.supabaseUrl || '';
    if (keyEl && document.activeElement !== keyEl) keyEl.value = cfg.supabaseKey || '';
    const connected = syncMode === 'shared';
    const connectBtn = $('#syncConnectBtn');
    const nowBtn = $('#syncNowBtn');
    const discBtn = $('#syncDiscBtn');
    if (connectBtn) connectBtn.textContent = connected ? 'Save & reconnect' : 'Connect';
    if (nowBtn) nowBtn.hidden = !connected;
    if (discBtn) discBtn.hidden = !(connected || Store.hasConfig(cfg));
    const status = $('#syncStatus');
    if (status) {
      if (readonly) status.textContent = 'Preview mode leaves the database untouched.';
      else if (syncing) status.textContent = 'Syncing with Supabase…';
      else if (connected) status.textContent = lastSyncedAt ? `Connected. Synced at ${timeStamp(lastSyncedAt)}.` : 'Connected.';
      else status.textContent = 'On this device only.';
    }
    const errEl = $('#syncError');
    if (errEl) {
      errEl.hidden = !syncError;
      errEl.textContent = syncError;
    }
    renderPeople();
  }

  function applyActiveProfile() {
    state = curProfile().data;
    duration = stepsOf5(state.settings.minutes);
    mood = 'idle';
    moodUntil = 0;
    pending = null;
    lastResult = null;
    lastYarn = state.session ? state.session.yarn : C.YARNS[0];
    Audio.setVolume(state.settings.volume);
    Audio.setSfx(state.settings.sfx);
    applyTheme();
    renderPeople();
    renderWallet();
    renderToday();
    renderChrome();
    if (page === 'room') renderShop();
    else if (page === 'buddy') renderBuddy();
    else if (page === 'stats') renderStats();
    else if (page === 'settings') renderSettings();
    Scene.setZoom(page === 'home' && !!state.session ? 2 : 1, nowSec());
  }

  function openAddProfile() {
    if (state.session) return;
    openSheet('addProfile', `
      <h2 id="sheetTitle">Add a person</h2>
      <p class="sub">Each person gets their own buddy, nook, streak and yarn.</p>
      <label class="field">
        <span class="label">Name</span>
        <input class="input" id="newProfileName" maxlength="24" autocomplete="off" placeholder="Surya, Sahi...">
      </label>
      <p class="sheet-err" id="newProfileErr" hidden></p>
      <div class="row">
        <button type="button" class="btn" data-act="profileCancel">Cancel</button>
        <button type="button" class="btn primary" data-act="profileCreate">Create profile</button>
      </div>`);
  }

  function createProfile() {
    const input = $('#newProfileName');
    const err = $('#newProfileErr');
    const res = Store.addProfile(book, input ? input.value : '');
    if (!res.ok) {
      if (err) {
        err.textContent = 'Type a name to create a profile.';
        err.hidden = false;
      }
      if (input) input.focus();
      return;
    }
    if (!readonly) Store.saveBook(book);
    closeSheet();
    applyActiveProfile();
    Audio.sfx('click');
    mood = 'wave';
    moodUntil = nowSec() + 2.5;
    say(res.created ? `Welcome, ${res.profile.name}!` : `Switched to ${res.profile.name}.`, 3000);
    if (!readonly && syncMode === 'shared' && res.created) queuePush(res.profile, true);
  }

  function switchToProfile(id) {
    if (state.session || id === book.active) return;
    flushPush();
    const p = Store.switchProfile(book, id);
    if (!p) return;
    if (!readonly) Store.saveBook(book);
    applyActiveProfile();
    Audio.sfx('click');
    say(`Hi, ${p.name}!`, 2200);
    if (!readonly && syncMode === 'shared' && Date.now() - lastSyncedAt > 15000) {
      syncNow({ quiet: true });
    }
  }

  function queuePush(profile, immediate) {
    if (readonly || syncMode !== 'shared' || !profile || profile.untouched) return;
    pendingPushIds.add(profile.id);
    clearTimeout(pushTimer);
    if (immediate) flushPush();
    else pushTimer = setTimeout(flushPush, 600);
  }

  async function flushPush() {
    clearTimeout(pushTimer);
    pushTimer = 0;
    if (readonly || syncMode !== 'shared' || !pendingPushIds.size) return;
    const ids = Array.from(pendingPushIds);
    pendingPushIds.clear();
    let failed = '';
    for (const id of ids) {
      const p = book.profiles[id];
      if (!p || p.untouched) continue;
      const res = await Store.pushProfile(p);
      if (!res.ok) failed = res.error;
    }
    if (failed) {
      syncError = failed;
    } else {
      syncError = '';
      lastSyncedAt = Date.now();
      Store.saveBook(book);
    }
    renderSync();
  }

  async function syncNow(opts) {
    const o = opts || {};
    if (readonly || syncing) return { ok: false };
    if (!Store.hasConfig()) {
      syncMode = 'local';
      renderSync();
      return { ok: false };
    }
    if (state.session && !o.force) return { ok: false };
    syncing = true;
    renderSync();
    const res = await Store.syncBook(book);
    syncing = false;
    if (!res.ok) {
      syncError = res.error;
      if (o.connecting) syncMode = 'local';
      renderSync();
      return res;
    }
    syncMode = 'shared';
    syncError = '';
    lastSyncedAt = Date.now();
    Store.saveBook(book);
    if (sheetKind === 'onboard' && curProfile().data.onboarded) closeSheet();
    applyActiveProfile();
    renderSync();
    return res;
  }

  async function connectSync() {
    if (readonly) return;
    const urlEl = $('#sbUrl');
    const keyEl = $('#sbKey');
    const cfg = Store.saveConfig({
      supabaseUrl: urlEl ? urlEl.value : '',
      supabaseKey: keyEl ? keyEl.value : '',
    });
    if (urlEl) urlEl.value = cfg.supabaseUrl;
    if (keyEl) keyEl.value = cfg.supabaseKey;
    const res = await syncNow({ connecting: true, force: true });
    if (res.ok) {
      Audio.sfx('soft');
      say('Connected. Profiles are synced.', 3200);
    }
  }

  function disconnectSync() {
    clearTimeout(pushTimer);
    pushTimer = 0;
    pendingPushIds.clear();
    Store.clearConfig();
    syncMode = 'local';
    syncError = '';
    lastSyncedAt = 0;
    renderSync();
  }

  async function applyBundledConfig() {
    if (readonly || !/^https?:$/.test(location.protocol) || Store.hasConfig()) return;
    try {
      const mod = await import('./config.local.js');
      if (mod && mod.supabaseUrl && mod.supabaseKey) {
        Store.saveConfig({ supabaseUrl: mod.supabaseUrl, supabaseKey: mod.supabaseKey });
      }
    } catch (e) {
      // Hosted copies have no config.local.js; Settings accepts a pasted URL and key.
    }
  }

  /* ---------- screens ---------- */
  const PAGES = ['home', 'room', 'buddy', 'stats', 'settings'];
  function go(target) {
    if (!PAGES.includes(target)) return;
    // a session owns the screen until it is over
    if (state.session && target !== 'home') return;
    page = target;
    app.dataset.page = target;
    $$('.page').forEach((el) => { el.hidden = el.dataset.page !== target; });
    $$('.tabs [data-nav]').forEach((tab) => tab.setAttribute('aria-current', tab.dataset.nav === target ? 'page' : 'false'));
    Scene.setZoom(target === 'home' && !!state.session ? 2 : 1, nowSec());
    if (target === 'room') renderShop();
    if (target === 'buddy') renderBuddy();
    if (target === 'stats') renderStats();
    if (target === 'settings') renderSettings();
    window.scrollTo({ top: 0 });
  }

  function renderWallet() {
    out('yarn', fmt(state.wallet.yarn));
    out('gold', fmt(state.wallet.gold));
  }

  function renderToday() {
    const now = Date.now();
    const day = C.rec(state, now);
    const streak = C.streakNow(state, now);
    const goal = state.settings.dailyGoal;
    out('todayMin', day.minutes);
    out('todaySessions', day.sessions);
    out('streak', streak);
    out('streakLabel', streak === 1 ? 'day streak' : 'day streak');
    $('#goalFill').style.width = Math.min(100, (day.minutes / goal) * 100).toFixed(1) + '%';
    out('goalLine', day.minutes >= goal ? "Daily goal reached. A golden yarn is yours." : `${goal - day.minutes} more minutes for today's goal and a golden yarn.`);
  }

  function renderSetup() {
    $('#minutes').textContent = duration + ' min';
    $('#presets').innerHTML = PRESETS.map((m) => `<button type="button" class="chip${m === duration ? ' on' : ''}" data-min="${m}">${m} min</button>`).join('');
    const recent = $('#recent');
    recent.innerHTML = state.tasks.map((t) => `<button type="button" class="chip" data-task="${esc(t)}">${esc(t)}</button>`).join('');
    recent.hidden = state.tasks.length === 0;
  }

  function renderPeeks() {
    const s = state.session;
    const el = $('#peeks');
    if (!s || s.phase !== 'focus') {
      el.textContent = '';
      return;
    }
    el.textContent = s.peeks === 0 ? 'No peeks until the end earns a golden yarn.' : `Peeked ${s.peeks} time${s.peeks === 1 ? '' : 's'}. The knitting goes on.`;
  }

  function renderClock() {
    const s = state.session;
    if (!s) return;
    const wall = Date.now();
    const left = hhmm(C.remaining(state, wall));
    $('#clock').textContent = left;
    const p = s.phase === 'focus' ? C.progress(state, wall) : (wall - s.startedAt) / (s.breakEndAt - s.startedAt);
    $('#barFill').style.width = (Math.max(0, Math.min(1, p)) * 100).toFixed(1) + '%';
    stage.setAttribute('aria-label', `${name()}'s nook. ${$('#sessStatus').textContent} ${left} left.`);
    document.title = s.phase === 'focus' ? `${left} · Focus Nook` : `Break ${left} · Focus Nook`;
    syncMedia(left);
  }

  function renderChrome() {
    const s = state.session;
    const on = !!s;
    app.classList.toggle('focusing', on);
    $('#setup').hidden = on;
    $('#session').hidden = !on;
    $('#today').hidden = on;
    out('buddyName', name());
    if (!on) {
      document.title = 'Focus Nook';
      renderSetup();
      return;
    }
    const focus = s.phase === 'focus';
    $('#sessTask').textContent = focus ? (s.task || 'Focusing') : (s.long ? 'Long break' : 'Break');
    $('#sessStatus').textContent = focus ? `${name()} is knitting.` : s.long ? `${name()} is napping.` : `${name()} is having a tea.`;
    $('#leaveBtn').hidden = !focus;
    $('#skipBtn').hidden = focus;
    $('#pipBtn').hidden = !(NS.pip.supported && finePointer);
    $('#wakeBtn').classList.toggle('on', !!state.settings.keepAwake);
    $('#wakeBtn').setAttribute('aria-pressed', String(!!state.settings.keepAwake));
    renderPeeks();
    syncSoundSelects();
    renderClock();
    Scene.setZoom(2, nowSec());
  }

  /* ---------- shop ---------- */
  const THUMBS = {
    wall: [20, 0, 80, 64, 2], floor: [40, 85, 80, 43, 2], garland: [20, 0, 120, 28, 2], window: [98, 2, 60, 56, 2],
    art: [4, 14, 56, 46, 2], light: [60, 0, 40, 40, 3], plant: [0, 36, 36, 60, 2], seat: [112, 52, 48, 50, 2],
    table: [24, 62, 36, 48, 2], rug: [28, 90, 104, 36, 2], extra: [108, 92, 52, 34, 2], cushion: [54, 88, 52, 22, 2], basket: [96, 76, 24, 32, 3],
  };
  function thumb(canvas, item) {
    const r = THUMBS[item.slot];
    Scene.draw({ mode: 'idle', noBuddy: true, bucket: 'day', lampOn: false, progress: 0, room: Object.assign({}, I.START, { [item.slot]: item.id }) }, 0.3, new Date());
    Scene.grab(canvas, r[0], r[1], r[2], r[3], r[4]);
  }
  function renderShop() {
    $('#slots').innerHTML = I.SLOTS.map((s) => `<button type="button" class="chip${s.id === selectedSlot ? ' on' : ''}" data-slot="${s.id}">${esc(s.name)}</button>`).join('');
    $('#slotTitle').textContent = I.slotById[selectedSlot].name;
    const list = $('#items');
    list.innerHTML = '';
    for (const item of I.itemsIn(selectedSlot)) {
      const owned = state.owned.includes(item.id);
      const placed = state.room[item.slot] === item.id;
      const gold = typeof item.price === 'object';
      const price = gold ? item.price.gold : item.price;
      const afford = gold ? state.wallet.gold >= price : state.wallet.yarn >= price;
      const li = document.createElement('li');
      li.className = 'item' + (placed ? ' placed' : '');
      const side = placed
        ? '<span class="tag">In the room</span>'
        : owned
          ? `<button type="button" class="btn small" data-item="${item.id}">Use</button>`
          : `<button type="button" class="btn small${afford ? '' : ' dim'}" data-item="${item.id}" aria-label="Buy ${esc(item.name)} for ${price} ${gold ? 'golden yarn' : 'yarn'}"><span class="price"><canvas class="px-icon" data-icon="${gold ? 'gold' : 'yarn'}" width="30" height="30" aria-hidden="true"></canvas>${fmt(price)}</span></button>`;
      li.innerHTML = `<canvas class="thumb" aria-hidden="true"></canvas>
        <div class="item-body"><strong>${esc(item.name)}</strong><span class="sub">${esc(item.blurb)}</span></div>
        <div class="item-side">${side}</div>`;
      list.appendChild(li);
      thumb(li.querySelector('.thumb'), item);
    }
    drawIcons(list);
  }
  function useOrBuy(id) {
    const item = I.byId[id];
    const gold = typeof item.price === 'object';
    const res = C.buy(state, id);
    if (!res.ok) {
      Audio.sfx('nope');
      say(`Not enough ${gold ? 'golden yarn' : 'yarn'} yet. Finish a session and we'll see.`, 3800);
      return;
    }
    save(true);
    renderWallet();
    renderShop();
    Audio.sfx(res.bought ? 'buy' : 'click');
    say(res.bought ? pick(BUY_LINES) : 'Back where it belongs.', 3200);
  }

  /* ---------- buddy ---------- */
  function renderBuddy() {
    $('#buddyName').value = state.buddy.name;
    const box = $('#skins');
    box.innerHTML = '';
    for (const skin of B.SKINS) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'skin' + (skin.id === state.buddy.skin ? ' on' : '');
      b.dataset.skin = skin.id;
      b.setAttribute('aria-pressed', String(skin.id === state.buddy.skin));
      b.innerHTML = `<canvas width="90" height="120" aria-hidden="true"></canvas><span>${esc(skin.name)}</span><em>${esc(skin.blurb)}</em>`;
      const ctx = b.querySelector('canvas').getContext('2d');
      ctx.imageSmoothingEnabled = false;
      ctx.scale(3, 3);
      B.draw(new NS.raster.Pen(ctx, 0, 0), { x: 15, y: 37, skin: skin.id, pose: 'sit', face: 'open' });
      box.appendChild(b);
    }
    const n = C.streakNow(state, Date.now());
    $('#scarfLine').textContent = n
      ? `${name()}'s scarf has ${n} stripe${n === 1 ? '' : 's'}, one for each day in a row. Focus again tomorrow to add another.`
      : `${name()} knits one stripe onto the scarf for every day in a row that you focus. Your first stripe is one session away.`;
  }

  /* ---------- stats ---------- */
  function renderStats() {
    const now = Date.now();
    let minutes = 0;
    let sessions = 0;
    let unbroken = 0;
    Object.keys(state.history).forEach((k) => {
      const d = state.history[k];
      minutes += d.minutes || 0;
      sessions += d.sessions || 0;
      unbroken += d.unbroken || 0;
    });
    out('streak2', C.streakNow(state, now));
    out('bestStreak', `best ${state.streak.best}`);
    out('totalHours', (Math.round((minutes / 60) * 10) / 10).toFixed(1));
    out('totalSessions', sessions);
    out('totalUnbroken', unbroken);
    const keys = C.lastKeys(7, new Date(now));
    const top = Math.max(60, state.settings.dailyGoal, ...keys.map((k) => (state.history[k] || {}).minutes || 0));
    $('#week').innerHTML = keys.map((k, i) => {
      const m = (state.history[k] || {}).minutes || 0;
      const day = new Date(k + 'T12:00:00').getDay();
      return `<div class="col${i === 6 ? ' today' : ''}"><span class="min">${m || ''}</span><div class="stack"><div class="fill" style="height:${Math.round((m / top) * 100)}%"></div></div><span class="lab">${'SMTWTFS'[day]}</span></div>`;
    }).join('');
    const log = state.log.slice(0, 12);
    $('#log').innerHTML = log.length
      ? log.map((e) => `<li><span>${esc(e.task || 'Untitled')} <em>${C.dayKey(new Date(e.at)).slice(5)}</em></span><em>${e.minutes} min</em><strong class="${e.kind}">${e.kind === 'done' ? (e.unbroken ? 'Unbroken' : 'Done') : 'Left early'}</strong></li>`).join('')
      : '<li class="empty">Your finished sessions will show up here.</li>';
  }

  /* ---------- settings ---------- */
  function syncSoundSelects() {
    const html = Audio.LIST.map((s) => `<option value="${s.id}">${esc(s.name)}</option>`).join('');
    for (const sel of [$('#soundSelect'), $('#soundSetting')]) {
      if (sel.innerHTML !== html) sel.innerHTML = html;
      sel.value = state.settings.sound;
    }
  }
  function renderSettings() {
    syncSoundSelects();
    $$('[data-set]', $('#settingsForm')).forEach((el) => {
      const v = state.settings[el.dataset.set];
      if (el.type === 'checkbox') el.checked = !!v;
      else el.value = v;
    });
    renderSync();
    renderInstall();
  }
  function setSetting(el) {
    const key = el.dataset.set;
    const set = state.settings;
    let v;
    if (el.type === 'checkbox') v = el.checked;
    else if (el.type === 'number') {
      v = Math.max(Number(el.min), Math.min(Number(el.max), Math.round(Number(el.value) || Number(el.min))));
      el.value = v;
    } else if (el.type === 'range' || key === 'dailyGoal') v = Number(el.value);
    else v = el.value;
    set[key] = v;
    save();
    if (key === 'sound') {
      syncSoundSelects();
      if (state.session) Audio.play(v);
      else {
        Audio.unlock();
        Audio.play(v);
        clearTimeout(setSetting.preview);
        setSetting.preview = setTimeout(() => { if (!state.session) Audio.stop(); }, 6000);
      }
    }
    if (key === 'volume') Audio.setVolume(v);
    if (key === 'sfx') {
      Audio.setSfx(v);
      if (v) Audio.sfx('click');
    }
    if (key === 'notifications' && v) askNotify();
    if (key === 'keepAwake') {
      renderChrome();
      syncWakeLock();
    }
    if (key === 'dailyGoal') renderToday();
    if (key === 'appearance') applyTheme();
  }

  /* ---------- device features ---------- */
  async function askNotify() {
    if (!('Notification' in window) || !state.settings.notifications) return;
    if (Notification.permission !== 'default') return;
    try {
      await Notification.requestPermission();
    } catch (e) {
      // the browser refused to ask; sessions still finish silently
    }
  }
  async function notify(title, body) {
    if (!('Notification' in window) || Notification.permission !== 'granted') return;
    const options = { body, icon: 'icons/icon-192.png', badge: 'icons/icon-192.png', tag: 'nook-session' };
    try {
      const reg = await (navigator.serviceWorker ? navigator.serviceWorker.getRegistration() : null);
      if (reg && reg.showNotification) await reg.showNotification(title, options);
      else {
        const n = new Notification(title, options);
        n.onclick = () => { window.focus(); n.close(); };
      }
    } catch (e) {
      // a notification is a bonus; the result is waiting in the app either way
    }
  }
  async function syncWakeLock() {
    const want = !!state.session && state.session.phase === 'focus' && state.settings.keepAwake && !document.hidden && 'wakeLock' in navigator;
    try {
      if (want && !wakeLock) {
        wakeLock = await navigator.wakeLock.request('screen');
        wakeLock.addEventListener('release', () => { wakeLock = null; });
      } else if (!want && wakeLock) {
        await wakeLock.release();
        wakeLock = null;
      }
    } catch (e) {
      wakeLock = null;
    }
  }
  // The lock is released whenever the page is hidden, so ask again on the way back.
  document.addEventListener('visibilitychange', syncWakeLock);

  function syncMedia(left) {
    if (!('mediaSession' in navigator) || Audio.current() === 'off' || !state.session) return;
    try {
      navigator.mediaSession.metadata = new MediaMetadata({
        title: `${name()} is knitting`,
        artist: left ? `${left} left` : 'Focus Nook',
        album: 'Focus Nook',
        artwork: [{ src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png' }],
      });
      if (!syncMedia.wired) {
        syncMedia.wired = true;
        navigator.mediaSession.setActionHandler('play', () => Audio.play(state.settings.sound));
        navigator.mediaSession.setActionHandler('pause', () => Audio.stop());
      }
    } catch (e) {
      // the lock screen simply shows the usual media controls
    }
  }

  function renderInstall() {
    const btn = $('#installBtn');
    const hint = $('#installHint');
    const standalone = window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;
    if (standalone) {
      btn.hidden = true;
      hint.hidden = true;
      return;
    }
    btn.hidden = !installEvent;
    const ios = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    hint.hidden = !(ios && !installEvent);
    hint.textContent = 'On iPhone or iPad: tap the Share button, then Add to Home Screen.';
  }
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    installEvent = e;
    renderInstall();
  });
  window.addEventListener('appinstalled', () => {
    installEvent = null;
    renderInstall();
  });
  async function install() {
    if (!installEvent) return;
    const e = installEvent;
    installEvent = null;
    e.prompt();
    await e.userChoice;
    renderInstall();
  }

  /* ---------- backup ---------- */
  function exportBackup() {
    const blob = new Blob([Store.exportJson(state)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `focus-nook-backup-${C.dayKey(new Date())}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  }
  function restoreBackup(file) {
    const reader = new FileReader();
    reader.onload = () => {
      try {
        state = Store.parse(String(reader.result));
        curProfile().data = state;
        readonly = false;
        save(true);
        duration = stepsOf5(state.settings.minutes);
        Audio.setVolume(state.settings.volume);
        Audio.setSfx(state.settings.sfx);
        applyTheme();
        go('settings');
        renderSettings();
        renderChrome();
        renderWallet();
        renderToday();
        say('Backup restored. Everything is back.', 4000);
      } catch (e) {
        window.alert('That file could not be read as a Focus Nook backup.');
      }
    };
    reader.onerror = () => window.alert('That file could not be read.');
    reader.readAsText(file);
  }
  function resetAll() {
    state = C.fresh();
    state.onboarded = true;
    curProfile().data = state;
    readonly = false;
    duration = stepsOf5(state.settings.minutes);
    save(true);
    closeSheet();
    mood = 'idle';
    moodUntil = 0;
    lastYarn = C.YARNS[0];
    go('home');
    renderChrome();
    renderWallet();
    renderToday();
  }

  /* ---------- actions ---------- */
  function act(a) {
    switch (a) {
      case 'start': startSession(); break;
      case 'minus': duration = stepsOf5(duration - 5); renderSetup(); Audio.sfx('click'); break;
      case 'plus': duration = stepsOf5(duration + 5); renderSetup(); Audio.sfx('click'); break;
      case 'leave':
        openSheet('leave', `
          <h2 id="sheetTitle">End the session early?</h2>
          <p class="lead">${earlyRuleText()}</p>
          <div class="row">
            <button class="btn" data-act="leaveCancel">Keep focusing</button>
            <button class="btn danger" data-act="leaveConfirm">End early</button>
          </div>`);
        break;
      case 'leaveCancel': closeSheet(); break;
      case 'leaveConfirm': endEarly(); break;
      case 'continue': onContinue(); break;
      case 'break':
        if (lastResult) {
          C.declineBreak(state, lastResult.breakLong);
          C.startBreak(state, Date.now(), lastResult.breakMinutes, lastResult.breakLong);
          save();
          closeSheet();
          mood = 'idle';
          moodUntil = 0;
          renderChrome();
        }
        break;
      case 'skip':
        C.endBreak(state);
        save();
        Audio.sfx('click');
        mood = 'idle';
        renderChrome();
        break;
      case 'keepawake':
        state.settings.keepAwake = !state.settings.keepAwake;
        save();
        renderChrome();
        syncWakeLock();
        break;
      case 'pip':
        Audio.unlock();
        if (NS.pip.isOpen()) NS.pip.close();
        else actPiP().then((ok) => { if (!ok) say('This browser would not open a floating window here.', 3800); });
        break;
      case 'export': exportBackup(); break;
      case 'import': $('#importFile').click(); break;
      case 'reset':
        openSheet('reset', `
          <h2 id="sheetTitle">Start over for ${esc(curProfile().name)}?</h2>
          <p class="lead">Yarn, nook items, streak and session history for <b>${esc(curProfile().name)}</b> will be cleared. Other profiles stay untouched.</p>
          <div class="row">
            <button class="btn" data-act="resetCancel">Keep everything</button>
            <button class="btn danger" data-act="resetConfirm">Erase and start over</button>
          </div>`);
        break;
      case 'resetCancel': closeSheet(); break;
      case 'resetConfirm': resetAll(); break;
      case 'addProfile': openAddProfile(); break;
      case 'profileCancel': closeSheet(); break;
      case 'profileCreate': createProfile(); break;
      case 'syncConnect': connectSync(); break;
      case 'syncNow': syncNow({ force: true }); break;
      case 'syncDisconnect': disconnectSync(); break;
      case 'install': install(); break;
      case 'onboard': finishOnboarding(); break;
    }
  }
  // Opening the floating window has to happen straight from the click, before any await.
  function actPiP() {
    const opening = NS.pip.open();
    opening.then((ok) => { if (!ok) console.warn('Float on top:', NS.pip.lastError()); });
    return opening;
  }
  function earlyRuleText() {
    const n = esc(name());
    if (state.settings.earlyExit === 'none') return `<b>${n}</b> will be very sad, and all of this session's yarn will unravel.`;
    if (state.settings.earlyExit === 'all') return `<b>${n}</b> will set the needles down. You keep the yarn for the minutes you did.`;
    return `<b>${n}</b> will be sad, and half of the yarn for the minutes you did will unravel.`;
  }

  // Every click is resolved from the element that was actually hit, which may be an icon or a label inside a button.
  document.addEventListener('click', (e) => {
    const el = e.target.closest('[data-nav], [data-act], [data-profile], [data-item], [data-skin], [data-slot], [data-min], [data-task]');
    if (!el || el.disabled) return;
    if (el.dataset.nav) {
      go(el.dataset.nav);
      return;
    }
    Audio.unlock();
    if (el.dataset.act) act(el.dataset.act);
    else if (el.dataset.profile) switchToProfile(el.dataset.profile);
    else if (el.dataset.item) useOrBuy(el.dataset.item);
    else if (el.dataset.skin) {
      state.buddy.skin = el.dataset.skin;
      save(true);
      renderBuddy();
      Audio.sfx('click');
    } else if (el.dataset.slot) {
      selectedSlot = el.dataset.slot;
      renderShop();
      Audio.sfx('click');
    } else if (el.dataset.min) {
      duration = Number(el.dataset.min);
      renderSetup();
      Audio.sfx('click');
    } else if (el.dataset.task) {
      $('#task').value = el.dataset.task;
      renderSetup();
    }
  });
  // Tapping a spot in the room picks it for decorating.
  stage.addEventListener('click', (e) => {
    if (page !== 'room' || state.session || !Scene.zoomedOut()) return;
    const p = Scene.point(stage, e.clientX, e.clientY);
    const slot = I.slotAt(p.x, p.y);
    if (!slot) return;
    selectedSlot = slot;
    renderShop();
    Audio.sfx('click');
    $('#slotTitle').scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  });
  $('#task').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      startSession();
    }
  });
  $('#buddyName').addEventListener('input', (e) => {
    state.buddy.name = e.target.value.trim().slice(0, 16) || 'Purl';
    save();
    out('buddyName', name());
  });
  $('#soundSelect').addEventListener('change', (e) => {
    state.settings.sound = e.target.value;
    save();
    Audio.play(e.target.value);
    syncSoundSelects();
  });
  $('#settingsForm').addEventListener('submit', (e) => {
    e.preventDefault();
    const el = document.activeElement;
    if (el && (el.id === 'sbUrl' || el.id === 'sbKey')) connectSync();
  });
  $('#settingsForm').addEventListener('input', (e) => {
    const el = e.target.closest('[data-set]');
    if (el) setSetting(el);
  });
  $('#settingsForm').addEventListener('change', (e) => {
    const el = e.target.closest('select[data-set], input[type="checkbox"][data-set]');
    if (el) setSetting(el);
  });
  $('#importFile').addEventListener('change', (e) => {
    const file = e.target.files && e.target.files[0];
    e.target.value = '';
    if (file) restoreBackup(file);
  });
  ['pointerdown', 'touchend', 'click', 'keydown'].forEach((type) => document.addEventListener(type, () => Audio.unlock(), true));
  window.addEventListener('resize', fitStage);
  window.addEventListener('pagehide', () => flushPush());
  window.addEventListener('online', () => {
    if (!readonly && syncMode === 'shared' && !state.session) syncNow({ quiet: true });
  });

  NS.app = {
    onPipChange() {
      $('#pipBtn').querySelector('span').textContent = NS.pip.isOpen() ? 'Stop floating' : 'Float on top';
    },
  };
  // Demo and fresh modes can hurry a session along, so the flow can be tried without waiting.
  if (readonly) {
    NS.app.debug = {
      finish(ms) {
        const s = state.session;
        if (!s) return false;
        if (s.phase === 'focus') s.endAt = Date.now() + (ms || 1200);
        else s.breakEndAt = Date.now() + (ms || 1200);
        return true;
      },
      look() {
        return JSON.parse(JSON.stringify({ profile: book.active, profiles: book.order, session: state.session, wallet: state.wallet, mood, page, sheet: sheetKind }));
      },
      // the same two steps the browser reports when the page is left and returned to
      hide: onHidden,
      show: onShown,
    };
  }

  /* ---------- start ---------- */
  function boot() {
    applyTheme();
    Audio.setVolume(state.settings.volume);
    Audio.setSfx(state.settings.sfx);
    drawIcons(document);
    bucket = Scene.bucketOf(new Date());
    Scene.mount(stage);
    fitStage();
    go('home');
    renderPeople();
    renderChrome();
    renderWallet();
    renderToday();
    if (!state.onboarded) {
      const p = curProfile();
      openSheet('onboard', `
        <h2 id="sheetTitle">Meet ${esc(name())}</h2>
        <p class="lead">Start a timer and put your phone down. <b>${esc(name())}</b> knits until the time is up, and the yarn you earn furnishes this little nook.</p>
        <p class="sub">Come back before the end and the knitting carries on. End the session early and the work unravels.</p>
        <label class="field"><span class="label">Your name</span><input class="input" id="userNameInput" maxlength="24" autocomplete="off" placeholder="Surya, Sahi..." value="${esc(p.untouched ? '' : p.name)}"></label>
        <label class="field"><span class="label">What should we call your buddy?</span><input class="input" id="nameInput" maxlength="16" autocomplete="off" value="${esc(name())}"></label>
        <div class="row"><button class="btn primary" data-act="onboard">Let's focus</button></div>`);
    } else if (!state.session) {
      mood = 'wave';
      moodUntil = nowSec() + 2.6;
    }
    if (!readonly) {
      applyBundledConfig().then(() => {
        if (Store.hasConfig()) syncNow({ quiet: true });
      });
    }
    if (params.has('selftest')) {
      $('#selftest').hidden = false;
      NS.selftest.run();
      NS.selftest.audio();
    }
    if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol)) {
      navigator.serviceWorker.register('sw.js').catch(() => {});
    }
    requestAnimationFrame(frame);
  }
  boot();
})();
