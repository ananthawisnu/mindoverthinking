'use strict';

const { sbFetch, isSupabaseConfigured } = require('../_supabase');
const {
  getSigningSecret,
  sendJson,
  parseJsonBody,
  verifyPasswordHash,
  signSessionToken
} = require('./_utils');

module.exports = async (req, res) => {
  if (String(req.method || '').toUpperCase() !== 'POST') {
    return sendJson(res, 405, { ok: false, error: 'Metode HTTP tidak diizinkan.' });
  }
  if (!isSupabaseConfigured()) {
    return sendJson(res, 500, { ok: false, error: 'Konfigurasi Supabase belum disetel di server.' });
  }
  const secret = getSigningSecret();
  if (!secret) {
    return sendJson(res, 500, { ok: false, error: 'Konfigurasi secret sesi belum disetel.' });
  }

  let body;
  try {
    body = await parseJsonBody(req);
  } catch (_) {
    return sendJson(res, 400, { ok: false, error: 'Format data login tidak valid.' });
  }

  const username = String(body.username || '').trim();
  const password = String(body.password || '');
  if (!username || !password) {
    return sendJson(res, 400, { ok: false, error: 'Username dan password wajib diisi.' });
  }

  try {
    const rows = await sbFetch(`app_users?username=eq.${encodeURIComponent(username)}&limit=1`);
    const user = Array.isArray(rows) ? rows[0] : null;
    if (!user || !verifyPasswordHash(password, user.password_hash)) {
      return sendJson(res, 401, { ok: false, error: 'Username atau password tidak sesuai.' });
    }

    const sessionPayload = {
      role: user.role,
      username: user.username,
      displayName: user.display_name,
      studentClass: user.student_class || ''
    };
    const token = signSessionToken(sessionPayload, secret);
    res.setHeader(
      'Set-Cookie',
      `admin_session=${encodeURIComponent(token)}; HttpOnly; Path=/; SameSite=Lax; Secure; Max-Age=86400`
    );

    return sendJson(res, 200, {
      ok: true,
      ...sessionPayload,
      token
    });
  } catch (err) {
    return sendJson(res, 500, { ok: false, error: err.message || 'Gagal menghubungi database.' });
  }
};
