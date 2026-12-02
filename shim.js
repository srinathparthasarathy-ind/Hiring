/* Replaces the Claude Artifact runtime (window.claude) with this site's own /api backend,
   so the app code can keep using the same db / user / assets / downloads calls. */
(function () {
  'use strict';
  const POLL_MS = 4000;
  const listeners = new Set();
  let me = null;

  async function post(path, body) {
    let r;
    try {
      r = await fetch(path, { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    } catch (e) { throw new Error('Network problem. Check your connection.'); }
    let j = {};
    try { j = await r.json(); } catch (e) {}
    if (r.status === 401 && window.showLogin) window.showLogin('Your session ended. Please sign in again.');
    if (!r.ok) { const err = new Error(j.error || 'Request failed'); err.status = r.status; throw err; }
    return j;
  }
  const snapDoc = (d) => { const id = d.id; const data = Object.assign({}, d); delete data.id; return { id, exists: true, data: () => data }; };

  async function runList(L) {
    const o = L.q.o;
    const j = await post('/api/db', { op: 'list', collection: L.q.col, orderBy: o.orderBy, dir: o.dir, limit: o.limit });
    const sig = JSON.stringify(j.docs);
    if (sig === L.sig) return;
    L.sig = sig;
    L.fn({ docs: j.docs.map(snapDoc), size: j.docs.length, empty: !j.docs.length });
  }
  async function refresh(L) {
    try { await runList(L); L.ok = true; }
    catch (e) { if (!L.ok && L.err) L.err(e); }
  }
  const refreshAll = () => listeners.forEach(refresh);
  setInterval(() => { if (!document.hidden && me) refreshAll(); }, POLL_MS);
  document.addEventListener('visibilitychange', () => { if (!document.hidden && me) refreshAll(); });

  function Query(col, o) { this.col = col; this.o = o || {}; }
  Query.prototype.orderBy = function (f, dir) { return new Query(this.col, Object.assign({}, this.o, { orderBy: f, dir: dir || 'asc' })); };
  Query.prototype.limit = function (n) { return new Query(this.col, Object.assign({}, this.o, { limit: n })); };
  Query.prototype.onSnapshot = function (fn, err) {
    const L = { q: this, fn, err, sig: null, ok: false };
    listeners.add(L); refresh(L);
    return () => listeners.delete(L);
  };
  Query.prototype.get = async function () {
    const j = await post('/api/db', Object.assign({ op: 'list', collection: this.col }, this.o));
    return { docs: j.docs.map(snapDoc), size: j.docs.length, empty: !j.docs.length };
  };

  const write = async (body) => { const j = await post('/api/db', body); refreshAll(); return j; };
  const db = {
    collection(col) {
      const q = new Query(col);
      q.add = async (data) => ({ id: (await write({ op: 'add', collection: col, data })).id });
      q.doc = (id) => db.doc(col + '/' + id);
      return q;
    },
    doc(path) {
      const [col, id] = String(path).split('/');
      return {
        id,
        async get() { const j = await post('/api/db', { op: 'get', collection: col, id }); return j.exists ? snapDoc(j.doc) : { id, exists: false, data: () => undefined }; },
        set: (data) => write({ op: 'set', collection: col, id, data }),
        update: (data) => write({ op: 'update', collection: col, id, data }),
        delete: () => write({ op: 'delete', collection: col, id }),
      };
    },
  };

  const user = {
    async me() { return me; },
    async isOwner() { return false; },
    // Name search over this app's own users (used by the recruiter / manager pickers).
    async search(q) {
      const s = String(q || '').toLowerCase().trim();
      const j = await post('/api/db', { op: 'list', collection: 'users' });
      return j.docs.filter((u) => u.active !== false && (!s || (u.name + ' ' + u.username).toLowerCase().includes(s)))
        .map((u) => ({ id: u.id, name: u.name, email: '' }));
    },
  };

  const assets = {
    async upload(file) {
      const r = await fetch('/api/files?name=' + encodeURIComponent(file.name || 'file.pdf'), {
        method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/pdf' }, body: file,
      });
      let j = {}; try { j = await r.json(); } catch (e) {}
      if (r.status === 401 && window.showLogin) window.showLogin('Your session ended. Please sign in again.');
      if (!r.ok) throw new Error(j.error || 'Upload failed');
      return j;
    },
  };

  const downloads = {
    async save({ filename, data }) {
      const blob = data instanceof Blob ? data : new Blob([data]);
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob); a.download = filename || 'download';
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 10000);
    },
  };

  window.__auth = {
    async check() {
      const r = await fetch('/api/me', { credentials: 'same-origin' });
      if (!r.ok) return false;
      me = await r.json(); return true;
    },
    async login(username, password) {
      const r = await fetch('/api/login', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username, password }) });
      let j = {}; try { j = await r.json(); } catch (e) {}
      if (!r.ok) throw new Error(j.error || 'Sign-in failed');
    },
    async logout() { try { await fetch('/api/logout', { method: 'POST', credentials: 'same-origin' }); } catch (e) {} },
  };

  window.claude = { use: async (n) => ({ db, user, assets, downloads })[n] || null };
})();
