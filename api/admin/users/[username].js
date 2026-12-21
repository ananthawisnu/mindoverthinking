'use strict';

const { sbFetch } = require('../../_supabase');
const { sendJson, requireAdmin } = require('../../auth/_utils');

module.exports = async (req, res) => {
  if (String(req.method || '').toUpperCase() !== 'DELETE') {
    return sendJson(res, 405, { ok: false, error: 'Metode HTTP tidak diizinkan.' });
  }
  const admin = requireAdmin(req, res);
  if (!admin) return;
  const username = String(req.query?.username || '').trim();
  if (!username) return sendJson(res, 400, { ok: false, error: 'Username wajib diisi.' });

  try {
    await sbFetch(`app_users?username=eq.${encodeURIComponent(username)}&role=eq.user`, { method: 'DELETE' });
    return sendJson(res, 200, { ok: true, message: 'Akun murid berhasil dihapus.' });
  } catch (err) {
    return sendJson(res, err.status || 500, { ok: false, error: err.message });
  }
};
