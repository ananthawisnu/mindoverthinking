'use strict';

const crypto = require('crypto');
const { sbFetch } = require('./_supabase');
const { sendJson, parseJsonBody, requireAdmin } = require('./auth/_utils');

module.exports = async (req, res) => {
  const method = String(req.method || 'GET').toUpperCase();
  try {
    if (method === 'GET') {
      const rows = await sbFetch('app_meetings?order=order.asc');
      return sendJson(res, 200, { ok: true, meetings: Array.isArray(rows) ? rows : [] });
    }

    if (method === 'POST') {
      const admin = requireAdmin(req, res);
      if (!admin) return;
      const body = await parseJsonBody(req);
      const title = String(body.title || '').trim();
      if (!title) return sendJson(res, 400, { ok: false, error: 'Judul pertemuan wajib diisi.' });

      const existing = await sbFetch('app_meetings?select=order');
      const maxOrder = (Array.isArray(existing) ? existing : []).reduce((mx, m) => Math.max(mx, Number(m.order || 0)), 0);

      const rec = {
        id: 'm_' + crypto.randomBytes(5).toString('hex'),
        order: Number(body.order || maxOrder + 1),
        title,
        summary: String(body.summary || '').trim(),
        objectives: String(body.objectives || '').trim(),
        content: String(body.content || '').trim(),
        attachments: Array.isArray(body.attachments) ? body.attachments : []
      };
      const inserted = await sbFetch('app_meetings', {
        method: 'POST',
        prefer: 'return=representation',
        body: rec
      });
      return sendJson(res, 201, {
        ok: true,
        meeting: Array.isArray(inserted) ? inserted[0] : rec,
        message: 'Pertemuan berhasil ditambahkan.'
      });
    }

    return sendJson(res, 405, { ok: false, error: 'Metode HTTP tidak diizinkan.' });
  } catch (err) {
    return sendJson(res, err.status || 500, { ok: false, error: err.message });
  }
};
