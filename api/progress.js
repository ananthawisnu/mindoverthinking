'use strict';

const { sbFetch } = require('./_supabase');
const { sendJson, parseJsonBody, requireAuth } = require('./auth/_utils');

module.exports = async (req, res) => {
  const sess = requireAuth(req, res);
  if (!sess) return;
  const method = String(req.method || 'GET').toUpperCase();

  try {
    if (method === 'GET') {
      const rows = await sbFetch(`app_progress?username=eq.${encodeURIComponent(sess.username)}&limit=1`);
      const p = Array.isArray(rows) && rows[0] ? rows[0] : {};
      return sendJson(res, 200, {
        ok: true,
        progress: {
          completedMeetings: Array.isArray(p.completed_meetings) ? p.completed_meetings : [],
          passedCheckpoints: p.passed_checkpoints && typeof p.passed_checkpoints === 'object' ? p.passed_checkpoints : {},
          completedLevels: Array.isArray(p.completed_levels) ? p.completed_levels : [],
          xp: Number(p.xp || 0)
        }
      });
    }

    if (method === 'PUT') {
      const body = await parseJsonBody(req);
      const rows = await sbFetch(`app_progress?username=eq.${encodeURIComponent(sess.username)}&limit=1`);
      const cur = Array.isArray(rows) && rows[0] ? rows[0] : {};

      const upsertRow = {
        username: sess.username,
        completed_meetings: body.completedMeetings !== undefined ? body.completedMeetings : (cur.completed_meetings || []),
        passed_checkpoints: body.passedCheckpoints !== undefined ? body.passedCheckpoints : (cur.passed_checkpoints || {}),
        completed_levels: body.completedLevels !== undefined ? body.completedLevels : (cur.completed_levels || []),
        xp: body.xp !== undefined ? Number(body.xp || 0) : Number(cur.xp || 0),
        updated_at: new Date().toISOString()
      };

      await sbFetch('app_progress?on_conflict=username', {
        method: 'POST',
        prefer: 'resolution=merge-duplicates,return=representation',
        body: upsertRow
      });

      return sendJson(res, 200, {
        ok: true,
        progress: {
          completedMeetings: upsertRow.completed_meetings,
          passedCheckpoints: upsertRow.passed_checkpoints,
          completedLevels: upsertRow.completed_levels,
          xp: upsertRow.xp
        }
      });
    }

    return sendJson(res, 405, { ok: false, error: 'Metode HTTP tidak diizinkan.' });
  } catch (err) {
    return sendJson(res, err.status || 500, { ok: false, error: err.message });
  }
};
