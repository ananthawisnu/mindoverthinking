'use strict';

const { sbFetch } = require('./_supabase');
const { sendJson, parseJsonBody, requireAdmin } = require('./auth/_utils');

module.exports = async (req, res) => {
  const method = String(req.method || 'GET').toUpperCase();
  try {
    if (method === 'GET') {
      const rows = await sbFetch('app_settings?id=eq.1&limit=1');
      const r = Array.isArray(rows) && rows[0] ? rows[0] : {};
      return sendJson(res, 200, {
        ok: true,
        settings: {
          cbtOpen: r.cbt_open !== undefined ? Boolean(r.cbt_open) : true,
          cbtDurationMinutes: Number(r.cbt_duration_minutes || 20),
          chatForumLocked: Boolean(r.chat_forum_locked)
        }
      });
    }

    if (method === 'PUT') {
      const admin = requireAdmin(req, res);
      if (!admin) return;
      const body = await parseJsonBody(req);
      const patch = { updated_at: new Date().toISOString() };
      if (body.cbtOpen !== undefined) patch.cbt_open = Boolean(body.cbtOpen);
      if (body.cbtDurationMinutes !== undefined) {
        patch.cbt_duration_minutes = Math.max(1, Math.min(180, Number(body.cbtDurationMinutes) || 20));
      }
      if (body.chatForumLocked !== undefined) patch.chat_forum_locked = Boolean(body.chatForumLocked);

      const updated = await sbFetch('app_settings?id=eq.1', {
        method: 'PATCH',
        prefer: 'return=representation',
        body: patch
      });
      const r = Array.isArray(updated) && updated[0] ? updated[0] : {};
      return sendJson(res, 200, {
        ok: true,
        settings: {
          cbtOpen: r.cbt_open !== undefined ? Boolean(r.cbt_open) : true,
          cbtDurationMinutes: Number(r.cbt_duration_minutes || 20),
          chatForumLocked: Boolean(r.chat_forum_locked)
        },
        message: 'Pengaturan disimpan.'
      });
    }

    return sendJson(res, 405, { ok: false, error: 'Metode HTTP tidak diizinkan.' });
  } catch (err) {
    return sendJson(res, err.status || 500, { ok: false, error: err.message });
  }
};
