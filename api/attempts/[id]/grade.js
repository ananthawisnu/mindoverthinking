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
  if (!id) return sendJson(res, 400, { ok: false, error: 'ID attempt wajib diisi.' });

  try {
    const body = await parseJsonBody(req);
    const essayScores = body.essayScores && typeof body.essayScores === 'object' ? body.essayScores : {};
    const essayFeedback = body.essayFeedback && typeof body.essayFeedback === 'object' ? body.essayFeedback : {};

    const rows = await sbFetch(`app_attempts?id=eq.${encodeURIComponent(id)}&limit=1`);
    const target = Array.isArray(rows) ? rows[0] : null;
    if (!target) return sendJson(res, 404, { ok: false, error: 'Data attempt tidak ditemukan.' });

    const cbtQs = await sbFetch('app_questions?category=eq.cbt&type=eq.essay');
    let earned = Number(target.mc_points_earned || 0);
    let maxPts = Number(target.mc_points_max || 0);

    for (const q of (Array.isArray(cbtQs) ? cbtQs : [])) {
      const qMax = Number(q.points || 20);
      maxPts += qMax;
      const val = Math.max(0, Math.min(qMax, Number(essayScores[q.id] || 0)));
      earned += val;
    }

    const score = maxPts > 0 ? Math.round((earned / maxPts) * 100) : 0;
    const updated = await sbFetch(`app_attempts?id=eq.${encodeURIComponent(id)}`, {
      method: 'PATCH',
      prefer: 'return=representation',
      body: {
        essay_scores: essayScores,
        essay_feedback: essayFeedback,
        score,
        status: 'graded',
        graded_at: new Date().toISOString()
      }
    });

    return sendJson(res, 200, {
      ok: true,
      attempt: Array.isArray(updated) ? updated[0] : target,
      message: 'Nilai esai & skor akhir CBT berhasil diperbarui.'
    });
  } catch (err) {
    return sendJson(res, err.status || 500, { ok: false, error: err.message });
  }
};
