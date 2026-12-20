/* Focus Nook - checks for the session rules and saving. Add ?selftest to the address to run them. */
(function () {
  'use strict';
  const NS = window.FN;
  const results = [];
  let clock = 0;
  const at = (iso) => new Date(iso).getTime();

  function check(name, got, want) {
    results.push({ name, ok: JSON.stringify(got) === JSON.stringify(want), got, want });
  }
  function truthy(name, value) {
    results.push({ name, ok: !!value });
  }
  function throws(name, fn) {
    let threw = false;
    try { fn(); } catch (e) { threw = true; }
    results.push({ name, ok: threw });
  }

  function run() {
    const C = NS.Core;
    const session = (state, minutes, task) => C.start(state, { minutes, task }, clock);
    const finish = (state) => { clock = state.session.endAt + 1; return C.settle(state, clock); };
    let s;
    let ev;

    clock = at('2026-12-13T09:00:00');
    s = C.fresh();
    session(s, 25, '  Essay  ');
    check('start trims the task', s.session.task, 'Essay');
    check('start sets the end from the minutes', s.session.endAt - clock, 25 * 60000);
    check('settle before the end is silent', C.settle(s, clock + 60000), null);

    ev = finish(s);
    check('unbroken yarn is minutes x 10 plus a quarter', ev.yarn, 313);
    check('an unbroken session earns a golden yarn', ev.gold, 1);
    check('completion clears the session', s.session, null);
    check('history records the session', s.history['2026-12-13'], { sessions: 1, minutes: 25, yarn: 313, gold: 1, peeks: 0, left: 0, unbroken: 1 });
    check('the streak starts at one', s.streak, { count: 1, lastDay: '2026-12-13', best: 1 });
    check('the wallet holds the earnings', s.wallet, { yarn: 313, gold: 1 });
    session(s, 25, '');
    finish(s);
    check('a second session keeps the streak', s.streak.count, 1);

    s = C.fresh();
    clock = at('2026-12-13T09:00:00');
    session(s, 25, '');
    C.hidden(s, clock + 60000);
    clock += 65000;
    ev = C.shown(s, clock);
    check('coming back early is a peek', ev.type, 'peek');
    check('the peek is counted', s.session.peeks, 1);
    check('staying visible is not another peek', C.shown(s, clock + 1000), null);
    ev = finish(s);
    check('a peeked session earns plain yarn', ev.yarn, 250);
    check('a peeked session earns no golden yarn', ev.gold, 0);

    s = C.fresh();
    clock = at('2026-12-13T09:00:00');
    session(s, 25, '');
    C.hidden(s, clock);
    check('a two-second flicker is forgiven', C.shown(s, clock + 2000), null);
    C.hidden(s, clock);
    ev = C.shown(s, s.session.endAt + 10);
    check('returning after the end completes the session', ev.type, 'done');
    check('returning after the end stays unbroken', ev.unbroken, true);

    for (const [rule, yarn] of [['half', 63], ['none', 0], ['all', 125]]) {
      s = C.fresh();
      s.settings.earlyExit = rule;
      clock = at('2026-12-13T09:00:00');
      session(s, 25, '');
      ev = C.leave(s, clock + 12.5 * 60000);
      check(`early exit (${rule}) keeps the rule's yarn`, ev.yarn, yarn);
      check(`early exit (${rule}) logs whole minutes`, ev.minutes, 12);
      check(`early exit (${rule}) counts as left`, s.history['2026-12-13'].left, 1);
      check(`early exit (${rule}) completes nothing`, s.history['2026-12-13'].sessions, 0);
    }

    s = C.fresh();
    clock = at('2026-12-10T08:00:00');
    session(s, 10, '');
    finish(s);
    clock = at('2026-12-11T20:00:00');
    session(s, 10, '');
    finish(s);
    check('the next day grows the streak', s.streak.count, 2);
    clock = at('2026-12-13T08:00:00');
    session(s, 10, '');
    finish(s);
    check('a skipped day starts the streak again', s.streak.count, 1);
    check('the best streak is kept', s.streak.best, 2);

    s = C.fresh();
    const ms = [];
    for (const day of ['01', '02', '03', '04']) {
      clock = at(`2026-11-${day}T08:00:00`);
      session(s, 10, '');
      ev = finish(s);
      ms.push(ev.milestoneGold);
    }
    check('the third day pays a milestone bonus once', ms, [0, 0, 1, 0]);

    s = C.fresh();
    s.settings.dailyGoal = 30;
    clock = at('2026-12-13T09:00:00');
    session(s, 15, '');
    ev = finish(s);
    const early = ev.goalHit;
    session(s, 15, '');
    ev = finish(s);
    check('the goal waits for the day to cross it', [early, ev.goalHit, ev.goalMinutes], [false, true, 30]);

    s = C.fresh();
    clock = at('2026-12-13T09:00:00');
    session(s, 25, '');
    ev = finish(s);
    check('a long session offers a short break', [ev.breakMinutes, ev.breakLong], [5, false]);
    for (let i = 0; i < 3; i++) { session(s, 25, ''); ev = finish(s); }
    check('the fourth session offers a long break', [ev.breakMinutes, ev.breakLong], [15, true]);
    C.declineBreak(s, ev.breakLong);
    session(s, 25, '');
    ev = finish(s);
    check('after a long break the cycle starts again', [ev.breakMinutes, ev.breakLong], [5, false]);
    C.startBreak(s, clock, 5, false);
    check('a break has its own end', C.remaining(s, clock), 5 * 60000);
    clock += 5 * 60000;
    ev = C.settle(s, clock);
    check('the break ends by itself', [ev.type, s.session], ['breakDone', null]);
    session(s, 10, '');
    ev = finish(s);
    check('a short session offers no break', ev.breakMinutes, 0);

    s = C.fresh();
    let r = C.buy(s, 'win-round');
    check('buying without yarn fails', r, { ok: false, reason: 'funds' });
    s.wallet.yarn = 300;
    r = C.buy(s, 'win-round');
    check('buying places the item', [r.ok, s.wallet.yarn, s.room.window], [true, 0, 'win-round']);
    r = C.buy(s, 'win-round');
    check('an owned item is placed for free', [r.ok, r.placed, s.wallet.yarn], [true, true, 0]);
    r = C.buy(s, 'rug-sun');
    check('golden items need golden yarn', r, { ok: false, reason: 'funds' });
    s.wallet.gold = 3;
    r = C.buy(s, 'rug-sun');
    check('golden items are bought with golden yarn', [r.ok, s.wallet.gold, s.room.rug], [true, 0, 'rug-sun']);
    check('an unknown item fails', C.buy(s, 'nope').ok, false);
    check('every slot in the starter room is a real starter item', C.fresh().owned.filter((id) => C.fresh().room[NS.items.byId[id].slot] === id).length, NS.items.SLOTS.length);

    s = C.normalize(null);
    check('no save gives a fresh state', [s.wallet.yarn, s.room.window, s.buddy.name], [0, 'win-square', 'Purl']);
    s = C.normalize({ wallet: { yarn: 500 }, room: { window: 'win-stained' }, buddy: { skin: 'nope' }, settings: { earlyExit: 'wat' }, session: { phase: 'focus', endAt: 'x' } });
    check('a damaged save keeps the yarn', s.wallet.yarn, 500);
    check('an unowned room item falls back to the starter', s.room.window, 'win-square');
    check('an unknown skin falls back', s.buddy.skin, 'purl');
    check('an unknown rule falls back', s.settings.earlyExit, 'half');
    check('an unknown appearance falls back', C.normalize({ settings: { appearance: 'neon' } }).settings.appearance, 'system');
    check('a saved appearance is kept', C.normalize({ settings: { appearance: 'dark' } }).settings.appearance, 'dark');
    check('a broken session is dropped', s.session, null);
    s = C.normalize({ session: { phase: 'focus', endAt: 5, startedAt: 1, minutes: 1, task: '', peeks: 0, hiddenAt: null, yarn: '#000' } });
    truthy('a live session survives a reload', s.session && s.session.endAt === 5);

    if (NS.store && NS.store.available()) {
      const S = NS.store;
      const prevProfiles = localStorage.getItem(S.PROFILES_KEY);
      const prevLegacy = localStorage.getItem(S.KEY);
      const prevCfg = localStorage.getItem(S.CONFIG_KEY);
      try {
        S.clearBook();
        const a = C.fresh();
        a.wallet.yarn = 42;
        S.save(a);
        check('saved yarn loads again', S.load().wallet.yarn, 42);
        throws('importing broken text fails loudly', () => S.parse('{oops'));
        const c = C.fresh();
        c.wallet.yarn = 4242;
        c.streak = { count: 3, lastDay: '2026-12-12', best: 5 };
        const back = S.parse(S.exportJson(c));
        check('a backup round trip keeps yarn and streak', [back.wallet.yarn, back.streak.count, back.streak.lastDay], [4242, 3, '2026-12-12']);

        // legacy single-user key migrates into profiles
        S.clearBook();
        const legacy = C.fresh();
        legacy.wallet.yarn = 777;
        localStorage.setItem(S.KEY, JSON.stringify(legacy));
        const migrated = S.loadBook();
        check('a legacy save migrates into the profile book', S.activeProfile(migrated).data.wallet.yarn, 777);
        check('migrated legacy profile is marked dirty for upload', S.activeProfile(migrated).dirty, true);

        // profiles and slugs
        check('slug strips spaces and case', S.slugOf('  Surya Bansal  '), 'surya-bansal');
        truthy('non-Latin names get a stable fallback slug', S.slugOf('सूर्या').startsWith('u-') && S.slugOf('सूर्या') === S.slugOf('सूर्या'));
        const book = S.starterBook();
        check('empty profile name is rejected', S.addProfile(book, '   ').ok, false);
        const r1 = S.addProfile(book, 'Surya', 1000);
        check('first named profile replaces the untouched placeholder', [r1.ok, r1.created, book.order, book.active], [true, true, ['surya'], 'surya']);
        book.profiles.surya.data.wallet.yarn = 300;
        const r2 = S.addProfile(book, 'Sahi', 1100);
        check('second profile keeps its own empty wallet', [r2.ok, r2.created, book.order, S.activeProfile(book).data.wallet.yarn], [true, true, ['surya', 'sahi'], 0]);
        const r3 = S.addProfile(book, '  surya ', 1200);
        check('adding an existing name switches instead of duplicating', [r3.ok, r3.created, book.active, S.activeProfile(book).data.wallet.yarn], [true, false, 'surya', 300]);

        // onboarding claim renames starter me -> surya
        const freshBook = S.starterBook();
        freshBook.profiles.me.data.buddy.name = 'Bean';
        const claimed = S.claimStarterProfile(freshBook, 'Surya', 1500);
        check('onboarding claim renames the starter profile', [claimed.id, claimed.name, freshBook.order, claimed.data.buddy.name], ['surya', 'Surya', ['surya'], 'Bean']);

        // URL and key cleaning
        check('dashboard URL turns into project API URL', S.cleanSupabaseUrl('https://supabase.com/dashboard/project/abc123def/editor'), 'https://abc123def.supabase.co');
        check('anon key strips bearer prefix and whitespace', S.cleanSupabaseKey('  Bearer  abc 123\n'), 'abc123');

        // sync reconciliation
        const dev2 = S.starterBook();
        const remoteRows = [
          { id: 'surya', name: 'Surya', updated_at: '2026-12-13T10:00:00.000Z', data: Object.assign(C.fresh(), { wallet: { yarn: 500, gold: 2 }, onboarded: true }) },
          { id: 'sahi', name: 'Sahi', updated_at: '2026-12-13T10:05:00.000Z', data: Object.assign(C.fresh(), { wallet: { yarn: 250, gold: 1 }, onboarded: true }) },
        ];
        const rec1 = S.reconcile(dev2, remoteRows);
        check('fresh device drops untouched placeholder and loads remote profiles', [dev2.order, dev2.active, rec1.toPush.length], [['surya', 'sahi'], 'surya', 0]);
        check('pulled profiles keep their own yarn', [dev2.profiles.surya.data.wallet.yarn, dev2.profiles.sahi.data.wallet.yarn], [500, 250]);

        // dirty newer local edit wins and queues push
        dev2.profiles.surya.data.wallet.yarn = 820;
        dev2.profiles.surya.updatedAt = Date.parse('2026-12-13T11:00:00.000Z');
        dev2.profiles.surya.dirty = true;
        // dirty older local edit yields to newer remote
        dev2.profiles.sahi.data.wallet.yarn = 100;
        dev2.profiles.sahi.updatedAt = Date.parse('2026-12-13T09:00:00.000Z');
        dev2.profiles.sahi.dirty = true;
        // offline brand-new profile queues push
        S.addProfile(dev2, 'Nonu', Date.parse('2026-12-13T11:10:00.000Z'));
        const rec2 = S.reconcile(dev2, remoteRows);
        check('newer local dirty edit stays and older dirty edit yields to remote', [dev2.profiles.surya.data.wallet.yarn, dev2.profiles.sahi.data.wallet.yarn], [820, 250]);
        check('reconcile queues newer dirty and offline-created profiles for push', rec2.toPush.map((p) => p.id), ['surya', 'nonu']);

        // fresh device typing an existing name during onboarding must not overwrite real cloud progress
        const dev3 = S.starterBook();
        S.claimStarterProfile(dev3, 'Sahi', Date.parse('2026-12-13T12:00:00.000Z'));
        const rec3 = S.reconcile(dev3, remoteRows);
        check('blank newly-onboarded profile takes real remote progress instead of overwriting it', [dev3.profiles.sahi.data.wallet.yarn, rec3.toPush.length], [250, 0]);
        const dev4 = S.starterBook();
        C.rec(dev4.profiles.me.data, Date.parse('2026-12-13T12:00:00.000Z')); // simulates renderToday creating an empty day record
        S.claimStarterProfile(dev4, '', Date.parse('2026-12-13T12:00:00.000Z'));
        const rec4 = S.reconcile(dev4, remoteRows);
        check('dismissing onboarding without a name never pushes a blank Me profile', [dev4.order, rec4.toPush.length], [['surya', 'sahi'], 0]);
      } finally {
        if (prevProfiles == null) localStorage.removeItem(S.PROFILES_KEY);
        else localStorage.setItem(S.PROFILES_KEY, prevProfiles);
        if (prevLegacy == null) localStorage.removeItem(S.KEY);
        else localStorage.setItem(S.KEY, prevLegacy);
        if (prevCfg == null) localStorage.removeItem(S.CONFIG_KEY);
        else localStorage.setItem(S.CONFIG_KEY, prevCfg);
      }
    }

    check('the streak shows zero after a missed day', C.streakNow({ streak: { count: 4, lastDay: '2026-12-10' } }, at('2026-12-13T09:00:00')), 0);
    check('the streak holds through yesterday', C.streakNow({ streak: { count: 4, lastDay: '2026-12-12' } }, at('2026-12-13T09:00:00')), 4);
    check('a streak from yesterday is at risk', C.streakAtRisk({ streak: { count: 4, lastDay: '2026-12-12' } }, at('2026-12-13T09:00:00')), true);
  }

  function report() {
    const pass = results.filter((x) => x.ok).length;
    const fail = results.length - pass;
    window.__selftest = { pass, fail, results };
    const box = document.getElementById('selftest');
    if (box) {
      box.textContent = results
        .map((x) => (x.ok ? `ok   ${x.name}` : `FAIL ${x.name}  (got ${JSON.stringify(x.got)}, want ${JSON.stringify(x.want)})`))
        .join('\n') + `\n${pass} passed, ${fail} failed`;
    }
    return window.__selftest;
  }

  // Sound takes a moment to render, so these checks arrive after the others and the list prints again.
  // The render goes through the same path as the live player, so a soundscape that never fades in fails here.
  async function audio() {
    if (!NS.Audio || !NS.Audio.render) return window.__selftest;
    for (const s of NS.Audio.LIST) {
      if (s.id === 'off') continue;
      const name = `the ${s.id} soundscape reaches the speakers`;
      try {
        const m = await NS.Audio.render(s.id, 2, 0.6);
        results.push({ name, ok: m.rms > 0.01 && m.peak < 1, got: [Number(m.rms.toFixed(3)), Number(m.peak.toFixed(3))], want: 'some sound, below full scale' });
      } catch (e) {
        results.push({ name, ok: false, got: String(e), want: 'some sound, below full scale' });
      }
    }
    return report();
  }

  NS.selftest = {
    run() {
      results.length = 0;
      run();
      return report();
    },
    audio,
  };
})();
