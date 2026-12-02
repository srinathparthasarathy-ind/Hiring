'use strict';
const crypto = require('crypto');

const R_URL = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL;
const R_TOKEN = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;
const SECRET = process.env.SESSION_SECRET;
const COLLECTIONS = ['users', 'accounts', 'reqs', 'pipeline', 'audit'];
const ROLES = ['admin', 'hiring_manager', 'ta'];
const SESSION_DAYS = 7;

async function redis(cmd) {
  if (!R_URL || !R_TOKEN) throw new Error('Database is not configured');
  const r = await fetch(R_URL, {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + R_TOKEN, 'Content-Type': 'application/json' },
    body: JSON.stringify(cmd),
  });
  const j = await r.json();
  if (j.error) throw new Error(j.error);
  return j.result;
}

/* ---------- passwords ---------- */
function hashPassword(pw) {
  const salt = crypto.randomBytes(16);
  const h = crypto.scryptSync(pw, salt, 64);
  return salt.toString('hex') + ':' + h.toString('hex');
}
function checkPassword(pw, stored) {
  const [s, h] = String(stored || 'x:x').split(':');
  const salt = Buffer.from(s || '', 'hex');
  const want = Buffer.from(h || '', 'hex');
  const got = crypto.scryptSync(String(pw), salt, 64);
  return want.length === got.length && crypto.timingSafeEqual(want, got);
}

/* ---------- sessions (signed cookie) ---------- */
function sign(payload) {
  if (!SECRET || SECRET.length < 16) throw new Error('SESSION_SECRET is not configured');
  const body = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const mac = crypto.createHmac('sha256', SECRET).update(body).digest('base64url');
  return body + '.' + mac;
}
function verify(token) {
  if (!SECRET || !token) return null;
  const [body, mac] = String(token).split('.');
  if (!body || !mac) return null;
  const want = crypto.createHmac('sha256', SECRET).update(body).digest();
  let got;
  try { got = Buffer.from(mac, 'base64url'); } catch (e) { return null; }
  if (got.length !== want.length || !crypto.timingSafeEqual(got, want)) return null;
  try {
    const p = JSON.parse(Buffer.from(body, 'base64url').toString());
    return p.exp > Date.now() ? p : null;
  } catch (e) { return null; }
}
function cookieFlags(maxAge) {
  return 'Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=' + maxAge;
}
function setSession(res, id, sv) {
  const exp = Date.now() + SESSION_DAYS * 86400000;
  res.setHeader('Set-Cookie', 'sid=' + sign({ u: id, sv, exp }) + '; ' + cookieFlags(SESSION_DAYS * 86400));
}
function clearSession(res) {
  res.setHeader('Set-Cookie', 'sid=; ' + cookieFlags(0));
}
function readCookie(req, name) {
  const m = String(req.headers.cookie || '').split(/;\s*/).find((c) => c.startsWith(name + '='));
  return m ? m.slice(name.length + 1) : '';
}

/* ---------- users ---------- */
async function getUser(id) {
  const raw = await redis(['HGET', 'col:users', id]);
  return raw ? JSON.parse(raw) : null;
}
async function getCred(id) {
  const raw = await redis(['GET', 'cred:' + id]);
  return raw ? JSON.parse(raw) : null;
}
async function setCred(id, password, sv) {
  await redis(['SET', 'cred:' + id, JSON.stringify({ h: hashPassword(password), sv })]);
}
async function createUser({ name, username, password, role, createdBy }) {
  const id = String(username).toLowerCase();
  const doc = { name, username: id, role, active: true, createdAt: new Date().toISOString(), createdBy };
  await redis(['HSET', 'col:users', id, JSON.stringify(doc)]);
  await setCred(id, password, 1);
  return Object.assign({ id }, doc);
}

// Returns { user, id } for a valid, active session; otherwise null.
async function auth(req) {
  const p = verify(readCookie(req, 'sid'));
  if (!p) return null;
  const [user, cred] = await Promise.all([getUser(p.u), getCred(p.u)]);
  if (!user || user.active === false || !cred || cred.sv !== p.sv) return null;
  return { id: p.u, user: Object.assign({ id: p.u }, user) };
}

/* ---------- http helpers ---------- */
function send(res, status, obj) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(obj));
}
function body(req) {
  if (req.body && typeof req.body === 'object') return req.body;
  try { return JSON.parse(req.body || '{}'); } catch (e) { return {}; }
}
function ip(req) {
  return String(req.headers['x-forwarded-for'] || '').split(',')[0].trim() || 'unknown';
}
function validPassword(pw) {
  return typeof pw === 'string' && pw.length >= 8 && pw.length <= 128;
}
function validUsername(u) {
  return typeof u === 'string' && /^[a-zA-Z0-9._+@-]{3,100}$/.test(u) && (!u.includes('@') || /^[^@]+@[^@]+\.[^@]+$/.test(u));
}

module.exports = {
  redis, COLLECTIONS, ROLES, hashPassword, checkPassword, setSession, clearSession,
  getUser, getCred, setCred, createUser, auth, send, body, ip, validPassword, validUsername,
};
