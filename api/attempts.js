'use strict';

const crypto = require('crypto');
const { sbFetch } = require('./_supabase');
const { sendJson, parseJsonBody, requireAuth } = require('./auth/_utils');

function mapAttemptRow(a) {
  return {
    id: a.id,
    username: a.username,
    displayName: a.display_name,
    studentClass: a.student_class || '',
    category: a.category,
    answers: a.answers || {},
    mcCorrect: Number(a.mc_correct || 0),
    mcTotal: Number(a.mc_total || 0),
    mcPointsEarned: Number(a.mc_points_earned || 0),
    mcPointsMax: Number(a.mc_points_max || 0),
    essayCount: Number(a.essay_count || 0),
    essayPointsMax: Number(a.essay_points_max || 0),
    totalPointsMax: Number(a.total_points_max || 0),
    essayScores: a.essay_scores || {},
    essayFeedback: a.essay_feedback || {},
    score: Number(a.score || 0),
    status: a.status || 'graded',
    durationSeconds: Number(a.duration_seconds || 0),
    submittedAt: a.submitted_at,
    gradedAt: a.graded_at || null
  };
}

module.exports = async (req, res) => {
  const sess = requireAuth(req, res);
  if (!sess) return;
  const method = String(req.method || 'GET').toUpperCase();

  try {
    if (method === 'GET') {
      const cat = String(req.query?.category || '').trim().toLowerCase();
      let filter = 'order=submitted_at.desc';
      if (cat === 'latihan' || cat === 'cbt') filter += `&category=eq.${encodeURIComponent(cat)}`;
      if (sess.role !== 'admin') filter += `&username=eq.${encodeURIComponent(sess.username)}`;
      const rows = await sbFetch(`app_attempts?${filter}`);
      return sendJson(res, 200, { ok: true, attempts: (Array.isArray(rows) ? rows : []).map(mapAttemptRow) });
    }

    if (method === 'POST') {
      const body = await parseJsonBody(req);
      const cat = body.category === 'cbt' ? 'cbt' : 'latihan';

      if (cat === 'cbt' && sess.role !== 'admin') {
        const sRows = await sbFetch('app_settings?id=eq.1&limit=1');
        const cbtOpen = Array.isArray(sRows) && sRows[0] ? Boolean(sRows[0].cbt_open) : true;
        if (!cbtOpen) {
          return sendJson(res, 403, { ok: false, error: 'Ujian CBT sedang ditutup oleh Guru BK.' });
        }
        const existing = await sbFetch(
          `app_attempts?category=eq.cbt&username=eq.${encodeURIComponent(sess.username)}&limit=1`
        );
        if (Array.isArray(existing) && existing.length > 0) {
          return sendJson(res, 409, { ok: false, error: 'Anda sudah mengerjakan Ujian CBT. Ujian hanya dapat dikerjakan 1 kali.' });
        }
      }

      const answers = body.answers && typeof body.answers === 'object' ? body.answers : {};
      const durationSeconds = Math.max(0, Number(body.durationSeconds || 0));
      const targetQs = await sbFetch(`app_questions?category=eq.${encodeURIComponent(cat)}`);
      const qs = Array.isArray(targetQs) ? targetQs : [];

      let mcTotal = 0, mcCorrect = 0, mcPointsEarned = 0, mcPointsMax = 0;
      let essayCount = 0, essayPointsMax = 0, totalPointsMax = 0;
      const review = [];

      for (const q of qs) {
        const pts = Number(q.points || 20);
        totalPointsMax += pts;
        const userAns = answers[q.id];
        if (q.type === 'mc') {
          mcTotal++;
          mcPointsMax += pts;
          const isCorrect = userAns !== undefined && userAns !== '' && Number(userAns) === Number(q.correct_index);
          if (isCorrect) { mcCorrect++; mcPointsEarned += pts; }
          if (cat === 'latihan') {
            review.push({
              id: q.id,
              type: 'mc',
              isCorrect,
              correctIndex: Number(q.correct_index || 0),
              explanation: q.explanation || ''
            });
          }
        } else {
          essayCount++;
          essayPointsMax += pts;
        }
      }

      const status = (essayCount > 0 && cat === 'cbt') ? 'pending_essay' : 'graded';
      const score = mcPointsMax > 0 ? Math.round((mcPointsEarned / mcPointsMax) * 100) : 0;

      const rec = {
        id: 'att_' + crypto.randomBytes(6).toString('hex'),
        username: sess.username,
        display_name: sess.displayName || sess.username,
        student_class: sess.studentClass || '',
        category: cat,
        answers,
        mc_correct: mcCorrect,
        mc_total: mcTotal,
        mc_points_earned: mcPointsEarned,
        mc_points_max: mcPointsMax,
        essay_count: essayCount,
        essay_points_max: essayPointsMax,
        total_points_max: totalPointsMax,
        essay_scores: {},
        essay_feedback: {},
        score,
        status,
        duration_seconds: durationSeconds
      };

      const inserted = await sbFetch('app_attempts', {
        method: 'POST',
        prefer: 'return=representation',
        body: rec
      });
      const saved = Array.isArray(inserted) && inserted[0] ? mapAttemptRow(inserted[0]) : mapAttemptRow(rec);

      return sendJson(res, 201, {
        ok: true,
        attempt: saved,
        review,
        message: status === 'pending_essay' ? 'Ujian CBT tersimpan! Menunggu koreksi soal esai oleh Guru BK.' : 'Jawaban berhasil disimpan.'
      });
    }

    return sendJson(res, 405, { ok: false, error: 'Metode HTTP tidak diizinkan.' });
  } catch (err) {
    return sendJson(res, err.status || 500, { ok: false, error: err.message });
  }
};
