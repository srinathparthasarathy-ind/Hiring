'use strict';
const crypto = require('crypto');
const L = require('./_lib');

// PDFs are stored in Redis as base64 chunks (Vercel request bodies are capped at 4.5 MB).
const MAX_BYTES = 4 * 1024 * 1024;
const CHUNK = 450 * 1024;

module.exports = async (req, res) => {
  try {
    const a = await L.auth(req);
    if (!a) return L.send(res, 401, { error: 'Not signed in' });

    if (req.method === 'GET') {
      const id = String((req.query && req.query.id) || '');
      if (!/^[a-f0-9]{32}$/.test(id)) return L.send(res, 400, { error: 'Bad id' });
      const raw = await L.redis(['GET', 'filemeta:' + id]);
      if (!raw) return L.send(res, 404, { error: 'File not found' });
      const meta = JSON.parse(raw);
      const parts = [];
      for (let i = 0; i < meta.chunks; i++) parts.push(await L.redis(['GET', 'file:' + id + ':' + i]));
      const buf = Buffer.from(parts.join(''), 'base64');
      const safe = String(meta.name || 'file.pdf').replace(/[^\w. -]/g, '_');
      res.statusCode = 200;
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', 'inline; filename="' + safe + '"');
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Cache-Control', 'private, max-age=3600');
      return res.end(buf);
    }

    if (req.method === 'POST') {
      const chunks = [];
      let size = 0;
      for await (const c of req) {
        size += c.length;
        if (size <= MAX_BYTES) chunks.push(c); // keep draining an oversize body so the connection stays clean
      }
      if (size > MAX_BYTES) return L.send(res, 413, { error: 'Attachments can be up to 4 MB.' });
      const buf = Buffer.concat(chunks);
      if (buf.length < 8 || buf.subarray(0, 5).toString('latin1') !== '%PDF-') {
        return L.send(res, 400, { error: 'Attachments must be PDF files.' });
      }
      const id = crypto.randomBytes(16).toString('hex');
      const b64 = buf.toString('base64');
      const n = Math.ceil(b64.length / CHUNK);
      for (let i = 0; i < n; i++) await L.redis(['SET', 'file:' + id + ':' + i, b64.slice(i * CHUNK, (i + 1) * CHUNK)]);
      const name = String((req.query && req.query.name) || 'file.pdf').slice(0, 200);
      await L.redis(['SET', 'filemeta:' + id, JSON.stringify({ name, size: buf.length, chunks: n, by: a.id })]);
      return L.send(res, 200, { id, sizeBytes: buf.length });
    }

    return L.send(res, 405, { error: 'Method not allowed' });
  } catch (e) {
    console.error(e);
    return L.send(res, 500, { error: 'Server error' });
  }
};
module.exports.config = { api: { bodyParser: false } };
