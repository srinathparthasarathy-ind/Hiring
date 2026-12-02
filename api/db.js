'use strict';
const crypto = require('crypto');
const L = require('./_lib');

const MAX_DOC = 400 * 1024;
const USER_EDITABLE = ['role', 'active', 'name'];

const parse = (raw) => JSON.parse(raw);
const cleanId = (s) => (typeof s === 'string' && /^[A-Za-z0-9_.@+-]{1,200}$/.test(s) ? s : null);

function canWrite(user, col, op) {
  if (col === 'users' || col === 'accounts') return user.role === 'admin';
  if (col === 'audit') return op === 'add';
  return true; // reqs, pipeline: any active signed-in user (the app UI limits who sees the controls)
}
function checkData(d) {
  if (!d || typeof d !== 'object' || Array.isArray(d)) throw new Error('Invalid data');
  if (JSON.stringify(d).length > MAX_DOC) throw new Error('Record is too large');
}

module.exports = async (req, res) => {
  if (req.method !== 'POST') return L.send(res, 405, { error: 'Method not allowed' });
  try {
    const a = await L.auth(req);
    if (!a) return L.send(res, 401, { error: 'Not signed in' });
    const b = L.body(req);
    const col = b.collection;
    if (!L.COLLECTIONS.includes(col)) return L.send(res, 400, { error: 'Unknown collection' });
    const key = 'col:' + col;
    const op = b.op;

    if (op === 'list') {
      const flat = await L.redis(['HGETALL', key]);
      let docs = [];
      for (let i = 0; i < (flat || []).length; i += 2) docs.push(Object.assign({ id: flat[i] }, parse(flat[i + 1])));
      if (b.orderBy && /^[A-Za-z0-9_]{1,40}$/.test(b.orderBy)) {
        const f = b.orderBy, dir = b.dir === 'desc' ? -1 : 1;
        docs.sort((x, y) => String(x[f] ?? '').localeCompare(String(y[f] ?? '')) * dir);
      }
      if (Number.isInteger(b.limit) && b.limit > 0) docs = docs.slice(0, Math.min(b.limit, 1000));
      return L.send(res, 200, { docs });
    }
    if (op === 'get') {
      const id = cleanId(b.id);
      if (!id) return L.send(res, 400, { error: 'Bad id' });
      const raw = await L.redis(['HGET', key, id]);
      return L.send(res, 200, { exists: !!raw, doc: raw ? Object.assign({ id }, parse(raw)) : null });
    }

    if (!['set', 'update', 'delete', 'add'].includes(op)) return L.send(res, 400, { error: 'Unknown operation' });
    if (!canWrite(a.user, col, op)) return L.send(res, 403, { error: 'You do not have permission to do that.' });

    if (col === 'users') {
      // User records are created/reset through /api/admin-users. Here an admin may only edit a few fields.
      if (op !== 'update') return L.send(res, 403, { error: 'Use the Add user form.' });
      const id = cleanId(b.id);
      if (!id) return L.send(res, 400, { error: 'Bad id' });
      if (id === a.id) return L.send(res, 400, { error: 'You cannot change your own role or status.' });
      const raw = await L.redis(['HGET', key, id]);
      if (!raw) return L.send(res, 404, { error: 'User not found' });
      const patch = {};
      for (const k of USER_EDITABLE) if (b.data && k in b.data) patch[k] = b.data[k];
      if ('role' in patch && !L.ROLES.includes(patch.role)) return L.send(res, 400, { error: 'Bad role' });
      if ('active' in patch) patch.active = !!patch.active;
      if ('name' in patch) patch.name = String(patch.name).slice(0, 120);
      await L.redis(['HSET', key, id, JSON.stringify(Object.assign(parse(raw), patch))]);
      return L.send(res, 200, { ok: true });
    }

    if (op === 'add') {
      checkData(b.data);
      const id = crypto.randomBytes(10).toString('hex');
      const d = Object.assign({}, b.data); delete d.id;
      await L.redis(['HSET', key, id, JSON.stringify(d)]);
      return L.send(res, 200, { id });
    }

    const id = cleanId(b.id);
    if (!id) return L.send(res, 400, { error: 'Bad id' });
    if (op === 'delete') {
      await L.redis(['HDEL', key, id]);
      return L.send(res, 200, { ok: true });
    }
    checkData(b.data);
    const d = Object.assign({}, b.data); delete d.id;
    if (op === 'set') {
      await L.redis(['HSET', key, id, JSON.stringify(d)]);
    } else {
      const raw = await L.redis(['HGET', key, id]);
      if (!raw) return L.send(res, 404, { error: 'Record not found' });
      await L.redis(['HSET', key, id, JSON.stringify(Object.assign(parse(raw), d))]);
    }
    return L.send(res, 200, { ok: true });
  } catch (e) {
    console.error(e);
    return L.send(res, 500, { error: 'Server error' });
  }
};
