'use strict';

const { sbFetch } = require('../_supabase');
const { sendJson, requireAdmin } = require('../auth/_utils');

module.exports = async (req, res) => {
  if (String(req.method || '').toUpperCase() !== 'DELETE') {
    return sendJson(res, 405, { ok: false, error: 'Metode HTTP tidak diizinkan.' });
  }
  const admin = requireAdmin(req, res);
  if (!admin) return;
  const id = String(req.query?.id || '').trim();
  if (!id) return sendJson(res, 400, { ok: false, error: 'ID attempt wajib diisi.' });

  try {
    await sbFetch(`app_attempts?id=eq.${encodeURIComponent(id)}`, { method: 'DELETE' });
    return sendJson(res, 200, { ok: true, message: 'Attempt berhasil dihapus / direset.' });
  } catch (err) {
    return sendJson(res, err.status || 500, { ok: false, error: err.message });
  }
};
