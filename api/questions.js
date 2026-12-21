'use strict';

const crypto = require('crypto');
const { sbFetch } = require('./_supabase');
const { sendJson, parseJsonBody, requireAuth, requireAdmin } = require('./auth/_utils');

function mapQuestionRow(q, hideKey) {
  const base = {
    id: q.id,
    category: q.category,
    type: q.type,
    prompt: q.prompt,
    options: Array.isArray(q.options) ? q.options : [],
    points: Number(q.points || 20)
  };
  if (hideKey) return base;
  return {
    ...base,
    correctIndex: Number(q.correct_index || 0),
    explanation: q.explanation || '',
    created_at: q.created_at
  };
}

module.exports = async (req, res) => {
  const method = String(req.method || 'GET').toUpperCase();
  try {
    if (method === 'GET') {
      const sess = requireAuth(req, res);
      if (!sess) return;
      const cat = String(req.query?.category || '').trim().toLowerCase();
      const filter = (cat === 'latihan' || cat === 'cbt') ? `&category=eq.${encodeURIComponent(cat)}` : '';
      const rows = await sbFetch(`app_questions?order=created_at.asc${filter}`);
      const list = (Array.isArray(rows) ? rows : []).map((q) =>
        mapQuestionRow(q, sess.role !== 'admin' && q.category === 'cbt')
      );
      return sendJson(res, 200, { ok: true, questions: list });
    }

    if (method === 'POST') {
      const admin = requireAdmin(req, res);
      if (!admin) return;
      const body = await parseJsonBody(req);
      const prompt = String(body.prompt || '').trim();
      if (!prompt) return sendJson(res, 400, { ok: false, error: 'Pertanyaan wajib diisi.' });
      const category = body.category === 'cbt' ? 'cbt' : 'latihan';
      const type = body.type === 'essay' ? 'essay' : 'mc';

      let options = [];
      let correctIndex = 0;
      if (type === 'mc') {
        options = (Array.isArray(body.options) ? body.options : []).map((o) => String(o).trim()).filter(Boolean);
        if (options.length < 2) return sendJson(res, 400, { ok: false, error: 'Soal pilihan ganda minimal memiliki 2 opsi.' });
        correctIndex = Number(body.correctIndex || 0);
        if (correctIndex < 0 || correctIndex >= options.length) correctIndex = 0;
      }

      const rec = {
        id: 'q_' + crypto.randomBytes(5).toString('hex'),
        category,
        type,
        prompt,
        options,
        correct_index: correctIndex,
        explanation: String(body.explanation || '').trim(),
        points: Math.max(1, Number(body.points || 20))
      };
      const inserted = await sbFetch('app_questions', {
        method: 'POST',
        prefer: 'return=representation',
        body: rec
      });
      const row = Array.isArray(inserted) ? inserted[0] : rec;
      return sendJson(res, 201, {
        ok: true,
        question: mapQuestionRow(row, false),
        message: 'Soal berhasil ditambahkan ke Bank Soal.'
      });
    }

    return sendJson(res, 405, { ok: false, error: 'Metode HTTP tidak diizinkan.' });
  } catch (err) {
    return sendJson(res, err.status || 500, { ok: false, error: err.message });
  }
};
