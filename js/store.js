/* Focus Nook - local profiles and optional Supabase sync. */
(function () {
  'use strict';
  const NS = window.FN;
  const KEY = 'focus-nook';
  const PROFILES_KEY = 'focus-nook-profiles';
  const CONFIG_KEY = 'focus-nook-config';
  const TABLE = 'focus_profiles';

  function available() {
    try {
      const k = '__nook_test';
      localStorage.setItem(k, '1');
      localStorage.removeItem(k);
      return true;
    } catch (e) {
      return false;
    }
  }

  /* ---------- profile names and slugs ---------- */
  function cleanName(raw) {
    return String(raw || '').replace(/\s+/g, ' ').trim().slice(0, 24);
  }
  function slugOf(raw) {
    const name = cleanName(raw).toLowerCase();
    if (!name) return '';
    const ascii = name
      .normalize('NFKD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '');
    if (ascii) return ascii.slice(0, 32);
    // Deterministic slug for names without Latin letters or digits.
    let h = 2166136261;
    for (let i = 0; i < name.length; i++) {
      h ^= name.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return 'u-' + (h >>> 0).toString(36);
  }

  function makeProfile(id, name, data, meta) {
    const m = meta || {};
    return {
      id: String(id),
      name: cleanName(name) || String(id),
      updatedAt: Number.isFinite(Number(m.updatedAt)) ? Number(m.updatedAt) : 0,
      dirty: !!m.dirty,
      untouched: !!m.untouched,
      data: NS.Core.normalize(data),
    };
  }

  function starterBook() {
    return {
      v: 1,
      active: 'me',
      order: ['me'],
      profiles: {
        me: makeProfile('me', 'Me', NS.Core.fresh(), { updatedAt: 0, dirty: false, untouched: true }),
      },
    };
  }

  function normalizeBook(raw) {
    if (!raw || typeof raw !== 'object' || !raw.profiles || typeof raw.profiles !== 'object') {
      return starterBook();
    }
    const profiles = {};
    for (const [key, item] of Object.entries(raw.profiles)) {
      if (!item || typeof item !== 'object') continue;
      const id = String(item.id || key).trim();
      if (!id) continue;
      profiles[id] = makeProfile(id, item.name || id, item.data, item);
    }
    const ids = Object.keys(profiles);
    if (!ids.length) return starterBook();
    const order = [];
    if (Array.isArray(raw.order)) {
      for (const id of raw.order) {
        if (profiles[id] && !order.includes(id)) order.push(id);
      }
    }
    const rest = ids.filter((id) => !order.includes(id))
      .sort((a, b) => profiles[a].name.localeCompare(profiles[b].name));
    order.push(...rest);
    const active = profiles[raw.active] ? raw.active : order[0];
    return { v: 1, active, order, profiles };
  }

  function loadBook() {
    try {
      const stored = localStorage.getItem(PROFILES_KEY);
      if (stored) return normalizeBook(JSON.parse(stored));
    } catch (e) {
      // fall through to migration or fresh starter book
    }
    // Migrate a single-user save from the earlier focus-nook key when present.
    try {
      const legacy = localStorage.getItem(KEY);
      if (legacy) {
        const parsed = JSON.parse(legacy);
        if (parsed && typeof parsed === 'object') {
          const book = {
            v: 1,
            active: 'me',
            order: ['me'],
            profiles: {
              me: makeProfile('me', 'Me', parsed, { updatedAt: Date.now(), dirty: true, untouched: false }),
            },
          };
          saveBook(book);
          localStorage.removeItem(KEY);
          return book;
        }
      }
    } catch (e) {
      // ignore damaged legacy entry
    }
    return starterBook();
  }

  function saveBook(book) {
    try {
      localStorage.setItem(PROFILES_KEY, JSON.stringify(book));
      return true;
    } catch (e) {
      // storage is full or blocked: the app keeps running from memory
      return false;
    }
  }

  function clearBook() {
    try {
      localStorage.removeItem(PROFILES_KEY);
      localStorage.removeItem(KEY);
    } catch (e) {
      // nothing stored
    }
  }

  function listProfiles(book) {
    return book.order.map((id) => book.profiles[id]).filter(Boolean);
  }

  function activeProfile(book) {
    return book.profiles[book.active] || listProfiles(book)[0];
  }

  function addProfile(book, rawName, now) {
    const name = cleanName(rawName);
    if (!name) return { ok: false, reason: 'empty' };
    const id = slugOf(name);
    if (!id) return { ok: false, reason: 'empty' };
    if (book.profiles[id]) {
      book.active = id;
      return { ok: true, created: false, profile: book.profiles[id] };
    }
    const ts = now == null ? Date.now() : now;
    const data = NS.Core.fresh();
    data.onboarded = true;
    // Replace an untouched starter placeholder so no unused "Me" chip lingers beside the first named profile.
    if (book.order.length === 1 && book.profiles.me && book.profiles.me.untouched) {
      delete book.profiles.me;
      book.order = [];
    }
    const profile = makeProfile(id, name, data, { updatedAt: ts, dirty: true, untouched: false });
    book.profiles[id] = profile;
    book.order.push(id);
    book.active = id;
    return { ok: true, created: true, profile };
  }

  function isBlankProgress(data) {
    if (!data) return true;
    const hasHistory = !!(data.history && Object.values(data.history).some(
      (d) => d && (d.sessions > 0 || d.minutes > 0 || d.yarn > 0 || d.gold > 0 || d.left > 0),
    ));
    const hasLog = Array.isArray(data.log) && data.log.length > 0;
    const hasWallet = !!(data.wallet && (data.wallet.yarn > 0 || data.wallet.gold > 0));
    const hasExtraItems = Array.isArray(data.owned) && data.owned.length > NS.items.SLOTS.length;
    const hasSession = !!data.session;
    const hasBuddy = !!(data.buddy && (data.buddy.skin !== 'purl' || data.buddy.name !== 'Purl'));
    return !hasHistory && !hasLog && !hasWallet && !hasExtraItems && !hasSession && !hasBuddy;
  }

  function claimStarterProfile(book, rawName, now) {
    const ts = now == null ? Date.now() : now;
    const cur = activeProfile(book);
    const name = cleanName(rawName);
    if (!name) {
      if (cur.id === 'me' && isBlankProgress(cur.data) && cur.data.buddy.name === 'Purl') {
        cur.untouched = true;
        cur.dirty = false;
        return cur;
      }
      cur.untouched = false;
      cur.dirty = true;
      cur.updatedAt = ts;
      return cur;
    }
    const id = slugOf(name);
    if (id && book.profiles[id] && id !== cur.id) {
      if (cur.id === 'me' && cur.untouched) {
        delete book.profiles.me;
        book.order = book.order.filter((x) => x !== 'me');
      }
      book.active = id;
      return book.profiles[id];
    }
    if (cur.id === 'me' && id && id !== 'me') {
      const moved = makeProfile(id, name, cur.data, { updatedAt: ts, dirty: true, untouched: false });
      delete book.profiles.me;
      book.profiles[id] = moved;
      book.order = book.order.map((x) => (x === 'me' ? id : x));
      if (!book.order.includes(id)) book.order.push(id);
      book.active = id;
      return moved;
    }
    cur.name = name;
    cur.untouched = false;
    cur.dirty = true;
    cur.updatedAt = ts;
    return cur;
  }

  function switchProfile(book, id) {
    if (!book.profiles[id]) return null;
    book.active = id;
    return book.profiles[id];
  }

  function touchActive(book, state, now) {
    const cur = activeProfile(book);
    cur.data = state;
    cur.updatedAt = now == null ? Date.now() : now;
    cur.dirty = true;
    cur.untouched = false;
    return cur;
  }

  /* ---------- single-profile wrappers (kept for compatibility and tests) ---------- */
  function load() {
    return activeProfile(loadBook()).data;
  }
  function save(state) {
    const book = loadBook();
    touchActive(book, state);
    return saveBook(book);
  }
  function clear() {
    clearBook();
  }
  function exportJson(state) {
    return JSON.stringify(state, null, 2);
  }
  function parse(text) {
    return NS.Core.normalize(JSON.parse(text));
  }

  /* ---------- Supabase config ---------- */
  function cleanSupabaseUrl(raw) {
    let url = String(raw || '').replace(/[\u200B-\u200D\uFEFF]/g, '').trim().replace(/\/+$/, '');
    const dash = url.match(/dashboard\/project\/([a-z0-9]+)/i);
    if (dash) url = `https://${dash[1]}.supabase.co`;
    url = url.replace(/\/rest\/v1$/i, '');
    if (url && !/^https?:\/\//i.test(url)) url = `https://${url}`;
    url = url.replace(/^http:\/\//i, 'https://');
    return url;
  }

  function cleanSupabaseKey(raw) {
    return String(raw || '')
      .replace(/[\u200B-\u200D\uFEFF]/g, '')
      .trim()
      .replace(/^bearer\s+/i, '')
      .replace(/\s+/g, '');
  }

  function loadConfig() {
    try {
      return JSON.parse(localStorage.getItem(CONFIG_KEY) || '{}') || {};
    } catch (e) {
      return {};
    }
  }

  function saveConfig(config) {
    const next = {
      supabaseUrl: cleanSupabaseUrl(config && config.supabaseUrl),
      supabaseKey: cleanSupabaseKey(config && config.supabaseKey),
    };
    try {
      localStorage.setItem(CONFIG_KEY, JSON.stringify(next));
    } catch (e) {
      // ignore storage errors
    }
    return next;
  }

  function clearConfig() {
    try {
      localStorage.removeItem(CONFIG_KEY);
    } catch (e) {
      // ignore
    }
  }

  function hasConfig(cfg) {
    const c = cfg || loadConfig();
    return Boolean(c && c.supabaseUrl && c.supabaseKey);
  }

  /* ---------- Supabase REST sync ---------- */
  function explainRemoteError(error) {
    const message = (error && error.message) || String(error || 'Could not reach the database.');
    if (/permission denied|schema cache|PGRST205|42501|does not exist|relation/i.test(message)) {
      return `${message} Run supabase/schema.sql in the Supabase SQL editor, then tap Connect again.`;
    }
    if (/failed to fetch|networkerror|load failed/i.test(message)) {
      const url = loadConfig().supabaseUrl || 'the URL you pasted';
      return `The browser could not reach ${url}. Check that it looks like https://xxxx.supabase.co and the project is running.`;
    }
    return message;
  }

  async function rest(path, opts) {
    const o = opts || {};
    const cfg = o.config || loadConfig();
    const url = cfg.supabaseUrl;
    const key = cfg.supabaseKey;
    if (!url || !key) {
      return { error: { message: 'Paste the project URL and the anon key, then tap Connect.' } };
    }
    if (!/^https:\/\/[a-z0-9.-]+\.[a-z]{2,}$/i.test(url)) {
      return { error: { message: `The Supabase URL is "${url}". It needs to look like https://xxxx.supabase.co with nothing after it.` } };
    }
    const headers = {
      apikey: key,
      Authorization: `Bearer ${key}`,
      'Content-Type': 'application/json',
      Accept: 'application/json',
    };
    if (o.prefer) headers.Prefer = o.prefer;
    let response;
    try {
      response = await fetch(`${url}/rest/v1/${path}`, {
        method: o.method || 'GET',
        headers,
        body: o.body == null ? undefined : JSON.stringify(o.body),
      });
    } catch (err) {
      return { error: { message: (err && err.message) || 'Failed to fetch' } };
    }
    if (!response.ok) {
      let payload = {};
      try { payload = await response.json(); } catch (e) { /* non-JSON error body */ }
      return { error: { message: payload.message || payload.hint || `Supabase returned ${response.status}` } };
    }
    const text = await response.text();
    try {
      return { data: text ? JSON.parse(text) : [] };
    } catch (e) {
      return { error: { message: 'Supabase returned a response the app could not read.' } };
    }
  }

  async function pullRemote(config) {
    const res = await rest(`${TABLE}?select=id,name,data,updated_at&order=name.asc`, { config });
    if (res.error) return { ok: false, error: explainRemoteError(res.error) };
    return { ok: true, rows: Array.isArray(res.data) ? res.data : [] };
  }

  async function pushProfile(profile, config) {
    if (!profile || profile.untouched) return { ok: true };
    const sentAt = profile.updatedAt || Date.now();
    const row = {
      id: profile.id,
      name: profile.name,
      data: profile.data,
      updated_at: new Date(sentAt).toISOString(),
    };
    const res = await rest(TABLE, {
      method: 'POST',
      body: [row],
      prefer: 'resolution=merge-duplicates,return=minimal',
      config,
    });
    if (res.error) return { ok: false, error: explainRemoteError(res.error) };
    if (profile.updatedAt === sentAt) profile.dirty = false;
    return { ok: true };
  }

  function reconcile(book, remoteRows) {
    const rows = Array.isArray(remoteRows) ? remoteRows : [];
    const remoteIds = new Set();
    for (const r of rows) {
      if (!r || !r.id) continue;
      const id = String(r.id);
      remoteIds.add(id);
      const name = cleanName(r.name) || id;
      const remoteTime = typeof r.updated_at === 'number' ? r.updated_at : (Date.parse(r.updated_at) || 0);
      const remoteData = NS.Core.normalize(r.data);
      const local = book.profiles[id];
      const blankLocalOverRealRemote = local && isBlankProgress(local.data) && !isBlankProgress(remoteData);
      if (!local) {
        book.profiles[id] = makeProfile(id, name, remoteData, { updatedAt: remoteTime, dirty: false, untouched: false });
        if (!book.order.includes(id)) book.order.push(id);
      } else if (blankLocalOverRealRemote || !local.dirty || remoteTime > local.updatedAt) {
        local.name = name;
        local.data = remoteData;
        local.updatedAt = remoteTime;
        local.dirty = false;
        local.untouched = false;
      }
    }
    if (remoteIds.size > 0 && book.profiles.me && (book.profiles.me.untouched || isBlankProgress(book.profiles.me.data)) && !remoteIds.has('me')) {
      delete book.profiles.me;
      book.order = book.order.filter((id) => id !== 'me');
      if (book.active === 'me') book.active = book.order[0] || '';
    }
    book.order = book.order.filter((id) => !!book.profiles[id]);
    if (!book.order.length) {
      const fresh = starterBook();
      book.profiles = fresh.profiles;
      book.order = fresh.order;
      book.active = fresh.active;
    } else if (!book.profiles[book.active]) {
      book.active = book.order[0];
    }
    const toPush = [];
    for (const id of book.order) {
      const p = book.profiles[id];
      if (p.untouched) continue;
      if (p.dirty || !remoteIds.has(id)) toPush.push(p);
    }
    return { toPush };
  }

  async function syncBook(book, config) {
    const pulled = await pullRemote(config);
    if (!pulled.ok) return { ok: false, error: pulled.error };
    const { toPush } = reconcile(book, pulled.rows);
    for (const profile of toPush) {
      const sent = await pushProfile(profile, config);
      if (!sent.ok) return { ok: false, error: sent.error };
    }
    return { ok: true, pushed: toPush.length, remoteCount: pulled.rows.length };
  }

  NS.store = {
    KEY, PROFILES_KEY, CONFIG_KEY, TABLE,
    available, cleanName, slugOf,
    starterBook, normalizeBook, loadBook, saveBook, clearBook,
    listProfiles, activeProfile, addProfile, claimStarterProfile, switchProfile, touchActive,
    load, save, clear, exportJson, parse,
    cleanSupabaseUrl, cleanSupabaseKey, loadConfig, saveConfig, clearConfig, hasConfig,
    explainRemoteError, pullRemote, pushProfile, reconcile, syncBook,
  };
})();
