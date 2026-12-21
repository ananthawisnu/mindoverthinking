'use strict';

const crypto = require('crypto');

function getSigningSecret() {
  return (
    process.env.AUTH_SECRET ||
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    process.env.APPS_SCRIPT_TOKEN ||
    ''
  ).trim();
}

function sendJson(res, status, payload) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(payload));
}

async function parseJsonBody(req) {
  if (req.body !== undefined && req.body !== null) {
    if (typeof req.body === 'string') {
      return req.body.trim() ? JSON.parse(req.body) : {};
    }
    if (typeof req.body === 'object') return req.body;
  }
  const chunks = [];
  for await (const chunk of req) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  }
  const raw = Buffer.concat(chunks).toString('utf8').trim();
  return raw ? JSON.parse(raw) : {};
}

function safeEqual(a, b) {
  const bufA = Buffer.from(String(a || ''), 'utf8');
  const bufB = Buffer.from(String(b || ''), 'utf8');
  if (bufA.length !== bufB.length || bufA.length === 0) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function newPasswordHash(plainPassword, iterations = 100000) {
  const salt = crypto.randomBytes(16);
  const hash = crypto.pbkdf2Sync(String(plainPassword), salt, iterations, 32, 'sha256');
  return `pbkdf2$${iterations}$${salt.toString('base64')}$${hash.toString('base64')}`;
}

function verifyPasswordHash(plainPassword, storedHash) {
  if (!plainPassword || !storedHash) return false;
  const parts = String(storedHash).split('$');
  if (parts.length !== 4 || parts[0] !== 'pbkdf2') return false;
  const iterations = parseInt(parts[1], 10);
  if (!Number.isFinite(iterations) || iterations < 10000) return false;
  try {
    const salt = Buffer.from(parts[2], 'base64');
    const expected = Buffer.from(parts[3], 'base64');
    const actual = crypto.pbkdf2Sync(String(plainPassword), salt, iterations, expected.length, 'sha256');
    if (actual.length !== expected.length) return false;
    return crypto.timingSafeEqual(actual, expected);
  } catch (_) {
    return false;
  }
}

function signSessionToken(payload, secret) {
  const exp = Date.now() + 24 * 60 * 60 * 1000; // 24 hours
  const body = Buffer.from(JSON.stringify({ ...payload, exp }), 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', secret).update(body).digest('base64url');
  return `${body}.${sig}`;
}

function verifySessionToken(token, secret) {
  if (!token || !secret) return null;
  const parts = String(token).split('.');
  if (parts.length !== 2) return null;
  const [body, sig] = parts;
  const expectedSig = crypto.createHmac('sha256', secret).update(body).digest('base64url');
  if (!safeEqual(sig, expectedSig)) return null;
  try {
    const parsed = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
    if (!parsed || !parsed.username || !parsed.exp || Date.now() > Number(parsed.exp)) {
      return null;
    }
    return parsed;
  } catch (_) {
    return null;
  }
}

function extractToken(req) {
  const auth = String(req.headers['authorization'] || '');
  const m = auth.match(/^\s*Bearer\s+(.+)$/i);
  if (m) return m[1].trim();
  const cookie = String(req.headers['cookie'] || '');
  for (const pair of cookie.split(';')) {
    const idx = pair.indexOf('=');
    if (idx > 0) {
      const k = pair.slice(0, idx).trim();
      const v = pair.slice(idx + 1).trim();
      if (k === 'admin_session') {
        try { return decodeURIComponent(v); } catch (_) { return v; }
      }
    }
  }
  return '';
}

function requireAuth(req, res) {
  const secret = getSigningSecret();
  const token = extractToken(req);
  const sess = verifySessionToken(token, secret);
  if (!sess) {
    sendJson(res, 401, { ok: false, error: 'Silakan login terlebih dahulu (401).' });
    return null;
  }
  return sess;
}

function requireAdmin(req, res) {
  const sess = requireAuth(req, res);
  if (!sess) return null;
  if (sess.role !== 'admin') {
    sendJson(res, 403, { ok: false, error: 'Akses terlarang (403): Khusus Guru / Admin.' });
    return null;
  }
  return sess;
}

module.exports = {
  getSigningSecret,
  sendJson,
  parseJsonBody,
  safeEqual,
  newPasswordHash,
  verifyPasswordHash,
  signSessionToken,
  verifySessionToken,
  extractToken,
  requireAuth,
  requireAdmin
};
