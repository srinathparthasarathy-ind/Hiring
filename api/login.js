'use strict';
const L = require('./_lib');

module.exports = async (req, res) => {
  if (req.method !== 'POST') return L.send(res, 405, { error: 'Method not allowed' });
  try {
    const b = L.body(req);
    const id = String(b.username || '').trim().toLowerCase();
    const pw = String(b.password || '');
    if (!id || !pw) return L.send(res, 400, { error: 'Enter your username and password.' });

    // Throttle guessing: 10 attempts per 15 minutes per username + IP.
    const rk = 'rl:' + L.ip(req) + ':' + id.slice(0, 100);
    const n = await L.redis(['INCR', rk]);
    if (n === 1) await L.redis(['EXPIRE', rk, 900]);
    if (n > 10) return L.send(res, 429, { error: 'Too many attempts. Try again in 15 minutes.' });

    // First run: create the initial admin from environment variables.
    const adminU = String(process.env.ADMIN_USERNAME || '').trim().toLowerCase();
    const adminP = process.env.ADMIN_PASSWORD;
    if (adminU && adminP && id === adminU && (await L.redis(['HLEN', 'col:users'])) === 0) {
      await L.createUser({ name: 'Administrator', username: adminU, password: adminP, role: 'admin', createdBy: 'setup' });
    }

    const [user, cred] = await Promise.all([L.getUser(id), L.getCred(id)]);
    const ok = L.checkPassword(pw, cred && cred.h); // always hash, so timing doesn't reveal valid usernames
    if (!user || !cred || !ok) return L.send(res, 401, { error: 'Wrong username or password.' });
    if (user.active === false) return L.send(res, 403, { error: 'Your account is disabled. Contact an Admin.' });

    await L.redis(['DEL', rk]);
    L.setSession(res, id, cred.sv);
    return L.send(res, 200, { id, name: user.name, role: user.role });
  } catch (e) {
    console.error(e);
    return L.send(res, 500, { error: 'Sign-in is unavailable right now.' });
  }
};
