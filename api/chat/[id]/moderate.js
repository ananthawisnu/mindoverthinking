'use strict';

const { sbFetch } = require('../../_supabase');
const { sendJson, parseJsonBody, requireAdmin } = require('../../auth/_utils');

module.exports = async (req, res) => {
  if (String(req.method || '').toUpperCase() !== 'PUT') {
    return sendJson(res, 405, { ok: false, error: 'Metode HTTP tidak diizinkan.' });
  }
  const admin = requireAdmin(req, res);
  if (!admin) return;
  const id = String(req.query?.id || '').trim();
  if (!id) return sendJson(res, 400, { ok: false, error: 'ID pesan wajib diisi.' });

  try {
    const body = await parseJsonBody(req);
    const patch = {};
    if (body.hidden !== undefined) patch.hidden = Boolean(body.hidden);
    if (body.isAnnouncement !== undefined) patch.is_announcement = Boolean(body.isAnnouncement);

    const updated = await sbFetch(`app_chat?id=eq.${encodeURIComponent(id)}`, {
      method: 'PATCH',
      prefer: 'return=representation',
      body: patch
    });
    if (!Array.isArray(updated) || updated.length === 0) {
      return sendJson(res, 404, { ok: false, error: 'Pesan tidak ditemukan.' });
    }
    return sendJson(res, 200, { ok: true, message: updated[0] });
  } catch (err) {
    return sendJson(res, err.status || 500, { ok: false, error: err.message });
  }
};
