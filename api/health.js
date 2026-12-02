'use strict';
const L = require('./_lib');

// Setup check: reports which settings are present (never their values) and whether Redis answers.
module.exports = async (req, res) => {
  const env = (...n) => n.some((k) => !!process.env[k]);
  const out = {
    redisUrl: env('KV_REST_API_URL', 'UPSTASH_REDIS_REST_URL'),
    redisToken: env('KV_REST_API_TOKEN', 'UPSTASH_REDIS_REST_TOKEN'),
    sessionSecret: (process.env.SESSION_SECRET || '').length >= 16,
    adminUsername: env('ADMIN_USERNAME'),
    adminPassword: env('ADMIN_PASSWORD'),
    redisReachable: false,
  };
  try {
    out.redisReachable = (await L.redis(['PING'])) === 'PONG';
    out.users = await L.redis(['HLEN', 'col:users']);
  } catch (e) {
    out.redisError = String(e.message || e).slice(0, 120);
  }
  L.send(res, 200, out);
};
