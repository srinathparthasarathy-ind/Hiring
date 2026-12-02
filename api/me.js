'use strict';
const L = require('./_lib');
module.exports = async (req, res) => {
  try {
    const a = await L.auth(req);
    if (!a) return L.send(res, 401, { error: 'Not signed in' });
    return L.send(res, 200, { id: a.id, name: a.user.name, username: a.user.username, role: a.user.role });
  } catch (e) {
    console.error(e);
    return L.send(res, 500, { error: 'Server error' });
  }
};
