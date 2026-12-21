'use strict';

const { sbFetch } = require('../_supabase');
const { sendJson, requireAdmin } = require('../auth/_utils');

module.exports = async (req, res) => {
  if (String(req.method || '').toUpperCase() !== 'GET') {
    return sendJson(res, 405, { ok: false, error: 'Metode HTTP tidak diizinkan.' });
  }
  const admin = requireAdmin(req, res);
  if (!admin) return;

  try {
    const [users, progRows, attRows, meetRows] = await Promise.all([
      sbFetch('app_users?role=eq.user&order=display_name.asc'),
      sbFetch('app_progress'),
      sbFetch('app_attempts?order=submitted_at.desc'),
      sbFetch('app_meetings?select=id')
    ]);

    const progMap = {};
    for (const p of (Array.isArray(progRows) ? progRows : [])) {
      progMap[p.username] = p;
    }
    const totalMeetings = Array.isArray(meetRows) ? meetRows.length : 0;

    const students = (Array.isArray(users) ? users : []).map((u) => {
      const prog = progMap[u.username] || {};
      const cpMap = prog.passed_checkpoints && typeof prog.passed_checkpoints === 'object' ? prog.passed_checkpoints : {};
      let passedCheckpointsCount = 0;
      for (const k of Object.keys(cpMap)) {
        if (Array.isArray(cpMap[k])) passedCheckpointsCount += cpMap[k].length;
      }

      const uAtts = (Array.isArray(attRows) ? attRows : []).filter((a) => a.username === u.username);
      const latihanAtts = uAtts.filter((a) => a.category === 'latihan');
      const cbtRaw = uAtts.find((a) => a.category === 'cbt') || null;
      const bestLatihanScore = latihanAtts.length
        ? Math.max(...latihanAtts.map((a) => Number(a.score || 0)))
        : null;

      return {
        username: u.username,
        displayName: u.display_name,
        studentClass: u.student_class || '',
        completedMeetings: Array.isArray(prog.completed_meetings) ? prog.completed_meetings : [],
        totalMeetings,
        completedLevels: Array.isArray(prog.completed_levels) ? prog.completed_levels : [],
        passedCheckpointsCount,
        totalCheckpoints: 0,
        xp: Number(prog.xp || 0),
        latihanCount: latihanAtts.length,
        bestLatihanScore,
        cbtAttempt: cbtRaw ? {
          id: cbtRaw.id,
          score: Number(cbtRaw.score || 0),
          status: cbtRaw.status || 'graded',
          mcCorrect: Number(cbtRaw.mc_correct || 0),
          mcTotal: Number(cbtRaw.mc_total || 0),
          answers: cbtRaw.answers || {},
          essayScores: cbtRaw.essay_scores || {},
          essayFeedback: cbtRaw.essay_feedback || {}
        } : null
      };
    });

    return sendJson(res, 200, { ok: true, students });
  } catch (err) {
    return sendJson(res, err.status || 500, { ok: false, error: err.message });
  }
};
