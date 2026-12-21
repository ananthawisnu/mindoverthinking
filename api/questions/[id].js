'use strict';

const { sbFetch } = require('../_supabase');
const { sendJson, parseJsonBody, requireAdmin } = require('../auth/_utils');

module.exports = async (req, res) => {
  const admin = requireAdmin(req, res);
  if (!admin) return;
  const id = String(req.query?.id || '').trim();
  if (!id) return sendJson(res, 400, { ok: false, error: 'ID soal wajib diisi.' });

  const method = String(req.method || 'GET').toUpperCase();
  try {
    if (method === 'PUT') {
      const body = await parseJsonBody(req);
      const patch = {};
      if (body.category === 'latihan' || body.category === 'cbt') patch.category = body.category;
      if (body.type === 'mc' || body.type === 'essay') patch.type = body.type;
      if (body.prompt !== undefined) patch.prompt = String(body.prompt).trim();
      if (body.points !== undefined) patch.points = Math.max(1, Number(body.points || 20));
      if (body.explanation !== undefined) patch.explanation = String(body.explanation).trim();

      if (patch.type === 'essay') {
        patch.options = [];
        patch.correct_index = 0;
      } else {
        if (body.options !== undefined) {
          const opts = (Array.isArray(body.options) ? body.options : []).map((o) => String(o).trim()).filter(Boolean);
          if (opts.length < 2) return sendJson(res, 400, { ok: false, error: 'Soal pilihan ganda minimal memiliki 2 opsi.' });
          patch.options = opts;
        }
        if (body.correctIndex !== undefined) {
          patch.correct_index = Math.max(0, Number(body.correctIndex || 0));
        }
      }

      const updated = await sbFetch(`app_questions?id=eq.${encodeURIComponent(id)}`, {
        method: 'PATCH',
        prefer: 'return=representation',
        body: patch
      });
      if (!Array.isArray(updated) || updated.length === 0) {
        return sendJson(res, 404, { ok: false, error: 'Soal tidak ditemukan.' });
      }
      const q = updated[0];
      return sendJson(res, 200, {
        ok: true,
        question: {
          id: q.id,
          category: q.category,
          type: q.type,
          prompt: q.prompt,
          options: q.options || [],
          correctIndex: Number(q.correct_index || 0),
          explanation: q.explanation || '',
          points: Number(q.points || 20)
        },
        message: 'Soal diperbarui.'
      });
    }

    if (method === 'DELETE') {
      await sbFetch(`app_questions?id=eq.${encodeURIComponent(id)}`, { method: 'DELETE' });
      return sendJson(res, 200, { ok: true, message: 'Soal dihapus.' });
    }

    return sendJson(res, 405, { ok: false, error: 'Metode HTTP tidak diizinkan.' });
  } catch (err) {
    return sendJson(res, err.status || 500, { ok: false, error: err.message });
  }
};
