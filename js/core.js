/* Focus Nook - the rules of a session, written as plain functions on the state
   object and taking the time as an argument, so they can be tested with any clock. */
(function () {
  'use strict';
  const NS = window.FN;
  const I = NS.items;

  const MIN = 60000;
  const YARN_PER_MINUTE = 10;
  const UNBROKEN_BONUS = 0.25;      // extra yarn when you stayed away until the end
  const LEAVE_GRACE = 3000;         // a flicker shorter than this is not a real leave
  const MIN_BREAK_SESSION = 15;     // sessions under this do not offer a break
  const MILESTONES = { 3: 1, 7: 2, 14: 3, 30: 5, 60: 8, 100: 12 };
  const EARLY_EXIT = { half: 0.5, none: 0, all: 1 };
  const APPEARANCE = { system: true, light: true, dark: true };
  const YARNS = ['#E8607A', '#F2C14E', '#6FA8DC', '#7CC67E', '#B98BD8', '#EF8354'];

  const DEFAULTS = {
    minutes: 25,
    breaks: true,
    shortBreak: 5,
    longBreak: 15,
    longEvery: 4,
    earlyExit: 'half',
    dailyGoal: 100,
    notifications: true,
    keepAwake: false,
    sound: 'rain',
    volume: 0.6,
    sfx: true,
    nightTint: true,
    appearance: 'system', // system | light | dark
    distractions: '',
  };

  const STARTERS = I.list.filter((it) => it.price === 0).map((it) => it.id);

  function fresh() {
    return {
      v: 1,
      buddy: { name: 'Purl', skin: 'purl' },
      wallet: { yarn: 0, gold: 0 },
      owned: STARTERS.slice(),
      room: Object.assign({}, I.START),
      settings: Object.assign({}, DEFAULTS),
      history: {},
      log: [],
      tasks: [],             // recent task names, newest first
      streak: { count: 0, lastDay: null, best: 0 },
      run: 0,
      session: null,
      onboarded: false,
    };
  }

  /* ---------- days ---------- */
  // Times are passed around as millisecond numbers and turned into dates here.
  function dayKey(d) {
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  }
  function yesterdayKey(now) {
    const d = new Date(now);
    return dayKey(new Date(d.getFullYear(), d.getMonth(), d.getDate() - 1));
  }
  function rec(state, now) {
    const key = dayKey(new Date(now));
    if (!state.history[key]) {
      state.history[key] = { sessions: 0, minutes: 0, yarn: 0, gold: 0, peeks: 0, left: 0, unbroken: 0 };
    }
    return state.history[key];
  }
  function lastKeys(n, d) {
    const out = [];
    const base = d || new Date();
    for (let i = n - 1; i >= 0; i--) out.push(dayKey(new Date(base.getFullYear(), base.getMonth(), base.getDate() - i)));
    return out;
  }
  // The streak shown now: a streak from before yesterday has already broken.
  function streakNow(state, now) {
    const s = state.streak;
    if (!s.lastDay) return 0;
    const today = dayKey(new Date(now));
    return s.lastDay === today || s.lastDay === yesterdayKey(now) ? s.count : 0;
  }
  function streakAtRisk(state, now) {
    const s = state.streak;
    return s.count > 0 && s.lastDay === yesterdayKey(now);
  }

  /* ---------- a session ---------- */
  function start(state, o, now) {
    const minutes = Math.max(1, Math.min(120, Math.round(Number(o.minutes) || DEFAULTS.minutes)));
    state.session = {
      task: String(o.task || '').trim().slice(0, 60),
      minutes,
      startedAt: now,
      endAt: now + minutes * MIN,
      phase: 'focus',
      peeks: 0,
      hiddenAt: null,
      yarn: YARNS[Math.floor(Math.random() * YARNS.length)],
    };
    return state.session;
  }
  function remaining(state, now) {
    const s = state.session;
    if (!s) return 0;
    return Math.max(0, (s.phase === 'focus' ? s.endAt : s.breakEndAt) - now);
  }
  function progress(state, now) {
    const s = state.session;
    if (!s) return 0;
    return Math.max(0, Math.min(1, (now - s.startedAt) / (s.endAt - s.startedAt)));
  }

  // Called on every tick. Settles a finished session or break exactly once.
  function settle(state, now) {
    const s = state.session;
    if (!s) return null;
    if (s.phase === 'focus' && now >= s.endAt) return complete(state, now);
    if (s.phase === 'break' && now >= s.breakEndAt) {
      state.session = null;
      return { type: 'breakDone', long: s.long };
    }
    return null;
  }

  function hidden(state, now) {
    if (state.session && state.session.phase === 'focus') state.session.hiddenAt = now;
  }

  // Coming back to the page during a session. Returning after the end counts as staying away.
  function shown(state, now) {
    if (!state.session || state.session.phase !== 'focus') return settle(state, now);
    const s = state.session;
    const left = s.hiddenAt;
    s.hiddenAt = null;
    const ev = settle(state, now);
    if (ev) return ev;
    if (left !== null && now - left >= LEAVE_GRACE) {
      s.peeks += 1;
      return { type: 'peek', peeks: s.peeks, away: now - left };
    }
    return null;
  }

  function complete(state, now) {
    const s = state.session;
    const set = state.settings;
    const unbroken = s.peeks === 0;
    const yarn = Math.round(s.minutes * YARN_PER_MINUTE * (unbroken ? 1 + UNBROKEN_BONUS : 1));
    let gold = unbroken ? 1 : 0;
    state.wallet.yarn += yarn;
    state.wallet.gold += gold;

    const day = rec(state, now);
    day.sessions += 1;
    day.minutes += s.minutes;
    day.yarn += yarn;
    day.unbroken += unbroken ? 1 : 0;
    day.peeks += s.peeks;

    // the streak grows once a day
    const key = dayKey(new Date(now));
    const before = streakNow(state, now);
    if (state.streak.lastDay !== key) state.streak.count = before > 0 ? before + 1 : 1;
    state.streak.lastDay = key;
    state.streak.best = Math.max(state.streak.best, state.streak.count);
    const milestoneGold = before < state.streak.count && MILESTONES[state.streak.count] ? MILESTONES[state.streak.count] : 0;

    const goalHit = day.minutes >= set.dailyGoal && day.minutes - s.minutes < set.dailyGoal;
    const goalGold = goalHit ? 1 : 0;
    const allGold = gold + milestoneGold + goalGold;
    state.wallet.gold += milestoneGold + goalGold;
    day.gold += allGold;

    state.run += 1;
    state.log.unshift({ at: now, minutes: s.minutes, task: s.task, kind: 'done', unbroken, yarn, peeks: s.peeks });
    if (state.log.length > 200) state.log.length = 200;
    state.session = null;

    const longDue = state.run >= set.longEvery;
    return {
      type: 'done',
      minutes: s.minutes,
      task: s.task,
      yarn,
      gold: allGold,
      unbroken,
      streak: state.streak.count,
      milestoneGold,
      goalHit,
      goalMinutes: day.minutes,
      breakMinutes: set.breaks && s.minutes >= MIN_BREAK_SESSION ? (longDue ? set.longBreak : set.shortBreak) : 0,
      breakLong: longDue,
    };
  }

  // End a session before the bell. The yarn for the minutes done is kept by the early-exit rule.
  function leave(state, now) {
    const s = state.session;
    if (!s || s.phase !== 'focus') return null;
    const elapsed = Math.max(0, Math.min(now, s.endAt) - s.startedAt);
    const rate = EARLY_EXIT[state.settings.earlyExit];
    const yarn = Math.round((elapsed / MIN) * YARN_PER_MINUTE * (rate === undefined ? 0.5 : rate));
    state.wallet.yarn += yarn;
    const day = rec(state, now);
    day.minutes += Math.floor(elapsed / MIN);
    day.left += 1;
    day.yarn += yarn;
    state.log.unshift({ at: now, minutes: Math.floor(elapsed / MIN), task: s.task, kind: 'left', yarn });
    if (state.log.length > 200) state.log.length = 200;
    state.session = null;
    return { type: 'left', minutes: Math.floor(elapsed / MIN), yarn, kept: rate === undefined ? 0.5 : rate };
  }

  function startBreak(state, now, minutes, long) {
    if (state.session) return null;
    state.session = { phase: 'break', startedAt: now, minutes, long: !!long, breakEndAt: now + minutes * MIN, peeks: 0, hiddenAt: null };
    return state.session;
  }
  function endBreak(state) {
    const s = state.session;
    if (s && s.phase === 'break') state.session = null;
  }
  // A long break counts once it is offered, taken or declined.
  function declineBreak(state, long) {
    if (long) state.run = 0;
  }

  /* ---------- the shop ---------- */
  function buy(state, id) {
    const item = I.byId[id];
    if (!item || !item.draw) return { ok: false, reason: 'unknown' };
    if (state.owned.includes(id)) {
      state.room[item.slot] = id;
      return { ok: true, placed: true };
    }
    const gold = typeof item.price === 'object' ? item.price.gold : 0;
    const yarn = typeof item.price === 'object' ? 0 : item.price;
    if (gold ? state.wallet.gold < gold : state.wallet.yarn < yarn) return { ok: false, reason: 'funds' };
    state.wallet.gold -= gold;
    state.wallet.yarn -= yarn;
    state.owned.push(id);
    state.room[item.slot] = id;
    return { ok: true, bought: true };
  }

  /* ---------- saving ---------- */
  // Fills in anything missing from an older or damaged save.
  function normalize(raw) {
    const base = fresh();
    if (!raw || typeof raw !== 'object') return base;
    const s = Object.assign(base, raw);
    s.buddy = Object.assign(base.buddy, raw.buddy && typeof raw.buddy === 'object' ? raw.buddy : {});
    if (!NS.Buddy.skinById[s.buddy.skin]) s.buddy.skin = 'purl';
    s.buddy.name = String(s.buddy.name || 'Purl').trim().slice(0, 16) || 'Purl';
    s.wallet = { yarn: Math.max(0, Math.floor(Number(raw.wallet && raw.wallet.yarn) || 0)), gold: Math.max(0, Math.floor(Number(raw.wallet && raw.wallet.gold) || 0)) };
    s.settings = Object.assign({}, DEFAULTS, raw.settings && typeof raw.settings === 'object' ? raw.settings : {});
    if (EARLY_EXIT[s.settings.earlyExit] === undefined) s.settings.earlyExit = 'half';
    if (!APPEARANCE[s.settings.appearance]) s.settings.appearance = 'system';
    s.owned = Array.isArray(raw.owned) ? raw.owned.filter((id) => I.byId[id] && I.byId[id].draw) : [];
    STARTERS.forEach((id) => { if (!s.owned.includes(id)) s.owned.push(id); });
    s.room = {};
    I.SLOTS.forEach((slot) => {
      const id = raw.room && raw.room[slot.id];
      s.room[slot.id] = I.byId[id] && s.owned.includes(id) ? id : I.START[slot.id];
    });
    s.history = raw.history && typeof raw.history === 'object' ? raw.history : {};
    s.log = Array.isArray(raw.log) ? raw.log.slice(0, 200) : [];
    s.tasks = Array.isArray(raw.tasks) ? raw.tasks.filter((t) => typeof t === 'string').slice(0, 6) : [];
    s.streak = Object.assign(base.streak, raw.streak && typeof raw.streak === 'object' ? raw.streak : {});
    s.run = Math.max(0, Math.floor(Number(raw.run) || 0));
    s.onboarded = !!raw.onboarded;
    const old = raw.session;
    s.session = null;
    if (old && (old.phase === 'focus' ? Number.isFinite(old.endAt) && Number.isFinite(old.startedAt) : old.phase === 'break' && Number.isFinite(old.breakEndAt))) {
      s.session = old;
    }
    return s;
  }

  NS.Core = {
    fresh, normalize, DEFAULTS, YARN_PER_MINUTE, UNBROKEN_BONUS, LEAVE_GRACE, MILESTONES, EARLY_EXIT, YARNS,
    dayKey, yesterdayKey, lastKeys, rec, streakNow, streakAtRisk,
    start, remaining, progress, settle, hidden, shown, leave, startBreak, endBreak, declineBreak, buy,
  };
})();
