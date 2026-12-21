'use strict';

const { sbFetch, isSupabaseConfigured } = require('../_supabase');
const {
  getSigningSecret,
  sendJson,
  parseJsonBody,
  newPasswordHash,
  signSessionToken
} = require('./_utils');

module.exports = async (req, res) => {
  if (String(req.method || '').toUpperCase() !== 'POST') {
    return sendJson(res, 405, { ok: false, error: 'Metode HTTP tidak diizinkan.' });
  }
  if (!isSupabaseConfigured()) {
    return sendJson(res, 500, { ok: false, error: 'Konfigurasi Supabase belum disetel.' });
  }
  const secret = getSigningSecret();

  let body;
  try {
    body = await parseJsonBody(req);
  } catch (_) {
    return sendJson(res, 400, { ok: false, error: 'Format JSON tidak valid.' });
  }

  const username = String(body.username || '').trim();
  const password = String(body.password || '');
  const displayName = String(body.displayName || '').trim();
  const studentClass = String(body.studentClass || '').trim();

  if (!username || !password || !displayName || !studentClass) {
    return sendJson(res, 400, { ok: false, error: 'Username, password, nama lengkap, dan kelas wajib diisi.' });
  }
  if (password.length < 4) {
    return sendJson(res, 400, { ok: false, error: 'Password minimal 4 karakter.' });
  }

  try {
    const existing = await sbFetch(`app_users?username=eq.${encodeURIComponent(username)}&limit=1`);
    if (Array.isArray(existing) && existing.length > 0) {
      return sendJson(res, 409, { ok: false, error: 'Username sudah terdaftar. Gunakan username lain.' });
    }

    await sbFetch('app_users', {
      method: 'POST',
      prefer: 'return=representation',
      body: {
        username,
        password_hash: newPasswordHash(password),
        role: 'user',
        display_name: displayName,
        student_class: studentClass
      }
    });

    const sessionPayload = { role: 'user', username, displayName, studentClass };
    const token = signSessionToken(sessionPayload, secret);
    res.setHeader(
      'Set-Cookie',
      `admin_session=${encodeURIComponent(token)}; HttpOnly; Path=/; SameSite=Lax; Secure; Max-Age=86400`
    );

    return sendJson(res, 201, { ok: true, ...sessionPayload, token });
  } catch (err) {
    return sendJson(res, 500, { ok: false, error: err.message || 'Pendaftaran gagal.' });
  }
};
