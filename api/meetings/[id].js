'use strict';

const { sbFetch } = require('../_supabase');
const { sendJson, parseJsonBody, requireAdmin } = require('../auth/_utils');

module.exports = async (req, res) => {
  const admin = requireAdmin(req, res);
  if (!admin) return;
  const id = String(req.query?.id || '').trim();
  if (!id) return sendJson(res, 400, { ok: false, error: 'ID pertemuan wajib diisi.' });

  const method = String(req.method || 'GET').toUpperCase();
  try {
    if (method === 'PUT') {
      const body = await parseJsonBody(req);
      const patch = {};
      if (body.order !== undefined) patch.order = Number(body.order);
      if (body.title !== undefined) patch.title = String(body.title).trim();
      if (body.summary !== undefined) patch.summary = String(body.summary).trim();
      if (body.objectives !== undefined) patch.objectives = String(body.objectives).trim();
      if (body.content !== undefined) patch.content = String(body.content).trim();
      if (body.attachments !== undefined) patch.attachments = Array.isArray(body.attachments) ? body.attachments : [];

      const updated = await sbFetch(`app_meetings?id=eq.${encodeURIComponent(id)}`, {
        method: 'PATCH',
        prefer: 'return=representation',
        body: patch
      });
      if (!Array.isArray(updated) || updated.length === 0) {
        return sendJson(res, 404, { ok: false, error: 'Pertemuan tidak ditemukan.' });
      }
      return sendJson(res, 200, { ok: true, meeting: updated[0], message: 'Pertemuan diperbarui.' });
    }

    if (method === 'DELETE') {
      await sbFetch(`app_meetings?id=eq.${encodeURIComponent(id)}`, { method: 'DELETE' });
      return sendJson(res, 200, { ok: true, message: 'Pertemuan dihapus.' });
    }

    return sendJson(res, 405, { ok: false, error: 'Metode HTTP tidak diizinkan.' });
  } catch (err) {
    return sendJson(res, err.status || 500, { ok: false, error: err.message });
  }
};
