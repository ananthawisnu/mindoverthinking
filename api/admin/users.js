'use strict';

const { sbFetch } = require('../_supabase');
const { sendJson, parseJsonBody, requireAdmin, newPasswordHash } = require('../auth/_utils');

module.exports = async (req, res) => {
  if (String(req.method || '').toUpperCase() !== 'POST') {
    return sendJson(res, 405, { ok: false, error: 'Metode HTTP tidak diizinkan.' });
  }
  const admin = requireAdmin(req, res);
  if (!admin) return;

  try {
    const body = await parseJsonBody(req);
    const username = String(body.username || '').trim();
    const password = String(body.password || '');
    const displayName = String(body.displayName || '').trim();
    const studentClass = String(body.studentClass || '').trim();

    if (!username || !password || !displayName || !studentClass) {
      return sendJson(res, 400, { ok: false, error: 'Nama lengkap, kelas, username, dan password wajib diisi.' });
    }
    if (password.length < 4) {
      return sendJson(res, 400, { ok: false, error: 'Password minimal 4 karakter.' });
    }

    const existing = await sbFetch(`app_users?username=eq.${encodeURIComponent(username)}&limit=1`);
    if (Array.isArray(existing) && existing.length > 0) {
      return sendJson(res, 409, { ok: false, error: 'Username sudah terdaftar.' });
    }

    await sbFetch('app_users', {
      method: 'POST',
      body: {
        username,
        password_hash: newPasswordHash(password),
        role: 'user',
        display_name: displayName,
        student_class: studentClass
      }
    });

    return sendJson(res, 201, {
      ok: true,
      user: { username, displayName, studentClass, role: 'user' },
      message: 'Akun murid berhasil ditambahkan.'
    });
  } catch (err) {
    return sendJson(res, err.status || 500, { ok: false, error: err.message });
  }
};
