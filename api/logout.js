'use strict';
const L = require('./_lib');
module.exports = (req, res) => { L.clearSession(res); L.send(res, 200, { ok: true }); };
