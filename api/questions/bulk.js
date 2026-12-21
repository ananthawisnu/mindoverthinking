'use strict';

const crypto = require('crypto');
const { sbFetch } = require('../_supabase');
const { sendJson, parseJsonBody, requireAdmin } = require('../auth/_utils');

module.exports = async (req, res) => {
  if (String(req.method || '').toUpperCase() !== 'POST') {
    return sendJson(res, 405, { ok: false, error: 'Metode HTTP tidak diizinkan.' });
  }
  const admin = requireAdmin(req, res);
  if (!admin) return;

  try {
    const body = await parseJsonBody(req);
    const items = Array.isArray(body.questions) ? body.questions : [];
    const recs = [];
    for (const it of items) {
      const prompt = String(it.prompt || '').trim();
      if (!prompt) continue;
      const category = it.category === 'cbt' ? 'cbt' : 'latihan';
      const type = it.type === 'essay' ? 'essay' : 'mc';
      let options = [];
      let correctIndex = 0;
      if (type === 'mc') {
        options = (Array.isArray(it.options) ? it.options : []).map((o) => String(o).trim()).filter(Boolean);
        if (options.length < 2) continue;
        correctIndex = Number(it.correctIndex || 0);
        if (correctIndex < 0 || correctIndex >= options.length) correctIndex = 0;
      }
      recs.push({
        id: 'q_' + crypto.randomBytes(5).toString('hex'),
        category,
        type,
        prompt,
        options,
        correct_index: correctIndex,
        explanation: String(it.explanation || '').trim(),
        points: Math.max(1, Number(it.points || 20))
      });
    }
    if (recs.length === 0) {
      return sendJson(res, 400, { ok: false, error: 'Tidak ada soal valid yang dapat diimpor.' });
    }
    await sbFetch('app_questions', { method: 'POST', body: recs });
    return sendJson(res, 201, { ok: true, added: recs.length, message: `${recs.length} soal berhasil diimpor.` });
  } catch (err) {
    return sendJson(res, err.status || 500, { ok: false, error: err.message });
  }
};
