'use strict';
const L = require('./_lib');

// Admin-only: create a user with a username and password, or reset a user's password.
module.exports = async (req, res) => {
  if (req.method !== 'POST') return L.send(res, 405, { error: 'Method not allowed' });
  try {
    const a = await L.auth(req);
    if (!a) return L.send(res, 401, { error: 'Not signed in' });
    if (a.user.role !== 'admin') return L.send(res, 403, { error: 'Admins only' });
    const b = L.body(req);

    if (b.action === 'create') {
      const name = String(b.name || '').trim().slice(0, 120);
      const username = String(b.username || '').trim();
      if (!name) return L.send(res, 400, { error: 'Enter the full name.' });
      if (!L.validUsername(username)) return L.send(res, 400, { error: 'Username can be an email address, or 3-100 letters, numbers, dot, dash or underscore.' });
      if (!L.validPassword(b.password)) return L.send(res, 400, { error: 'Password must be 8 to 128 characters.' });
      if (!L.ROLES.includes(b.role)) return L.send(res, 400, { error: 'Pick a role.' });
      if (await L.getUser(username.toLowerCase())) return L.send(res, 409, { error: 'That username is already taken.' });
      const u = await L.createUser({ name, username, password: b.password, role: b.role, createdBy: a.user.name });
      return L.send(res, 200, { id: u.id });
    }

    if (b.action === 'reset') {
      const id = String(b.id || '').toLowerCase();
      if (!L.validPassword(b.password)) return L.send(res, 400, { error: 'Password must be 8 to 128 characters.' });
      const [u, cred] = await Promise.all([L.getUser(id), L.getCred(id)]);
      if (!u) return L.send(res, 404, { error: 'User not found.' });
      // Bump the session version so the user's existing sign-ins stop working.
      await L.setCred(id, b.password, ((cred && cred.sv) || 1) + 1);
      return L.send(res, 200, { ok: true, self: id === a.id });
    }

    return L.send(res, 400, { error: 'Unknown action' });
  } catch (e) {
    console.error(e);
    return L.send(res, 500, { error: 'Server error' });
  }
};
