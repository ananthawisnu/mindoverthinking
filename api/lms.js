'use strict';

const crypto = require('crypto');
const { sbFetch, isSupabaseConfigured } = require('../lib/supabase');
const {
  getSigningSecret,
  sendJson,
  parseJsonBody,
  newPasswordHash,
  verifyPasswordHash,
  signSessionToken,
  verifySessionToken,
  extractToken,
  requireAuth,
  requireAdmin
} = require('../lib/auth_utils');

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

function mapMsgRow(m) {
  return {
    id: m.id,
    channel: m.channel,
    peerUsername: m.peer_username || '',
    senderUsername: m.sender_username,
    senderName: m.sender_name,
    senderRole: m.sender_role,
    text: m.text,
    isAnnouncement: Boolean(m.is_announcement),
    hidden: Boolean(m.hidden),
    createdAt: m.created_at
  };
}

module.exports = async (req, res) => {
  const method = String(req.method || 'GET').toUpperCase();
  const routeParam = String(req.query?.route || '').replace(/^\/+|\/+$/g, '');
  const rawPath = String(req.url || '').split('?')[0].replace(/^\/api\/?/, '').replace(/^\/+|\/+$/g, '');
  const route = routeParam || (rawPath !== 'lms' ? rawPath : '');

  try {
    // 1. AUTH: login
    if (route === 'auth/login' && method === 'POST') {
      if (!isSupabaseConfigured()) return sendJson(res, 500, { ok: false, error: 'Konfigurasi Supabase belum disetel.' });
      const secret = getSigningSecret();
      if (!secret) return sendJson(res, 500, { ok: false, error: 'Konfigurasi secret sesi belum disetel.' });
      const body = await parseJsonBody(req);
      const username = String(body.username || '').trim();
      const password = String(body.password || '');
      if (!username || !password) return sendJson(res, 400, { ok: false, error: 'Username dan password wajib diisi.' });
      const rows = await sbFetch(`app_users?username=eq.${encodeURIComponent(username)}&limit=1`);
      const user = Array.isArray(rows) ? rows[0] : null;
      if (!user || !verifyPasswordHash(password, user.password_hash)) {
        return sendJson(res, 401, { ok: false, error: 'Username atau password tidak sesuai.' });
      }
      const payload = {
        role: user.role,
        username: user.username,
        displayName: user.display_name,
        studentClass: user.student_class || ''
      };
      const token = signSessionToken(payload, secret);
      res.setHeader('Set-Cookie', `admin_session=${encodeURIComponent(token)}; HttpOnly; Path=/; SameSite=Lax; Secure; Max-Age=86400`);
      return sendJson(res, 200, { ok: true, ...payload, token });
    }

    // 2. AUTH: register
    if (route === 'auth/register' && method === 'POST') {
      if (!isSupabaseConfigured()) return sendJson(res, 500, { ok: false, error: 'Konfigurasi Supabase belum disetel.' });
      const secret = getSigningSecret();
      const body = await parseJsonBody(req);
      const username = String(body.username || '').trim();
      const password = String(body.password || '');
      const displayName = String(body.displayName || '').trim();
      const studentClass = String(body.studentClass || '').trim();
      if (!username || !password || !displayName || !studentClass) {
        return sendJson(res, 400, { ok: false, error: 'Username, password, nama lengkap, dan kelas wajib diisi.' });
      }
      if (password.length < 4) return sendJson(res, 400, { ok: false, error: 'Password minimal 4 karakter.' });
      const existing = await sbFetch(`app_users?username=eq.${encodeURIComponent(username)}&limit=1`);
      if (Array.isArray(existing) && existing.length > 0) {
        return sendJson(res, 409, { ok: false, error: 'Username sudah terdaftar. Gunakan username lain.' });
      }
      await sbFetch('app_users', {
        method: 'POST',
        body: {
          username,
          password_hash: newPasswordHash(password),
          role: 'user',
          display_name: displayName,
          student_class: studentClass
        }
      });
      const payload = { role: 'user', username, displayName, studentClass };
      const token = signSessionToken(payload, secret);
      res.setHeader('Set-Cookie', `admin_session=${encodeURIComponent(token)}; HttpOnly; Path=/; SameSite=Lax; Secure; Max-Age=86400`);
      return sendJson(res, 201, { ok: true, ...payload, token });
    }

    // 3. AUTH: session / me
    if (route === 'auth/session' || route === 'auth/me') {
      const sess = verifySessionToken(extractToken(req), getSigningSecret());
      if (!sess) return sendJson(res, 200, { ok: true, authenticated: false, role: 'guest' });
      return sendJson(res, 200, {
        ok: true, authenticated: true,
        role: sess.role, username: sess.username, displayName: sess.displayName, studentClass: sess.studentClass || ''
      });
    }

    // 4. AUTH: logout
    if (route === 'auth/logout' && method === 'POST') {
      res.setHeader('Set-Cookie', 'admin_session=; HttpOnly; Path=/; Max-Age=0; SameSite=Lax; Secure');
      return sendJson(res, 200, { ok: true });
    }

    // 5. VIDEOS (list & interactive pause questions)
    const DEFAULT_COURSE_VIDEO = {
      id: '01c9e029ee274a84ba8837435465d8e6',
      title: 'Mengenal Overthinking',
      filename: '01c9e029ee274a84ba8837435465d8e6.mp4',
      size_mb: 58.36,
      mime_type: 'video/mp4',
      url: '/videos/01c9e029ee274a84ba8837435465d8e6.mp4',
      questions: [
        {
          id: 'vq_1', timeSec: 15,
          prompt: 'Apa tanda paling umum bahwa seseorang sedang mengalami overthinking?',
          options: ['Berpikir terstruktur lalu mengambil tindakan', 'Memutar ulang kekhawatiran yang sama tanpa solusi', 'Beristirahat dengan tenang saat malam', 'Berdiskusi singkat dengan teman'],
          correctIndex: 1,
          explanation: 'Overthinking terjadi ketika pikiran terjebak mengulang kekhawatiran secara berlebihan tanpa menghasilkan langkah nyata.'
        },
        {
          id: 'vq_2', timeSec: 40,
          prompt: 'Langkah pertama yang disarankan saat pikiran mulai penuh adalah...',
          options: ['Menyalahkan diri sendiri', 'Memaksa diri tidak berpikir sama sekali', 'Menarik napas dalam dan menuliskan apa yang dirasakan', 'Mengabaikan masalah selamanya'],
          correctIndex: 2,
          explanation: 'Teknik napas sadar dan menuliskan pikiran membantu menurunkan ketegangan serta membedakan fakta dari asumsi.'
        }
      ]
    };

    if (route === 'videos' && method === 'GET') {
      let rows = [];
      try {
        rows = await sbFetch('app_videos?order=created_at.desc');
      } catch (_) {
        rows = [];
      }
      const videos = (Array.isArray(rows) && rows.length > 0)
        ? rows.map((v) => ({
            id: v.id,
            title: v.title,
            filename: v.filename,
            size_mb: Number(v.size_mb || 0),
            mime_type: v.mime_type || 'video/mp4',
            created_at: v.created_at,
            url: `/videos/${v.filename}`,
            questions: Array.isArray(v.questions) ? v.questions : []
          }))
        : [DEFAULT_COURSE_VIDEO];
      return sendJson(res, 200, { ok: true, max_bytes: 0, max_mb: 0, videos });
    }

    const vidQMatch = route.match(/^videos\/([^/]+)\/questions$/);
    if (vidQMatch && method === 'PUT') {
      const admin = requireAdmin(req, res);
      if (!admin) return;
      const vidId = decodeURIComponent(vidQMatch[1]);
      const body = await parseJsonBody(req);
      const rawQs = Array.isArray(body.questions) ? body.questions : [];
      const cleanQs = rawQs
        .map((q) => {
          const prompt = String(q.prompt || '').trim();
          const opts = (Array.isArray(q.options) ? q.options : []).map((o) => String(o).trim()).filter(Boolean);
          if (!prompt || opts.length < 2) return null;
          let cIdx = Number(q.correctIndex || 0);
          if (cIdx < 0 || cIdx >= opts.length) cIdx = 0;
          return {
            id: String(q.id || '').trim() || ('vq_' + crypto.randomBytes(4).toString('hex')),
            timeSec: Math.max(0, Math.round(Number(q.timeSec || 0) * 10) / 10),
            prompt,
            options: opts,
            correctIndex: cIdx,
            explanation: String(q.explanation || '').trim()
          };
        })
        .filter(Boolean)
        .sort((a, b) => Number(a.timeSec) - Number(b.timeSec));

      let updated = await sbFetch(`app_videos?id=eq.${encodeURIComponent(vidId)}`, {
        method: 'PATCH',
        prefer: 'return=representation',
        body: { questions: cleanQs }
      });
      if (!Array.isArray(updated) || updated.length === 0) {
        if (vidId === DEFAULT_COURSE_VIDEO.id) {
          updated = await sbFetch('app_videos?on_conflict=id', {
            method: 'POST',
            prefer: 'resolution=merge-duplicates,return=representation',
            body: {
              id: DEFAULT_COURSE_VIDEO.id,
              title: DEFAULT_COURSE_VIDEO.title,
              filename: DEFAULT_COURSE_VIDEO.filename,
              size_mb: DEFAULT_COURSE_VIDEO.size_mb,
              mime_type: DEFAULT_COURSE_VIDEO.mime_type,
              questions: cleanQs
            }
          });
        } else {
          return sendJson(res, 404, { ok: false, error: 'Video tidak ditemukan.' });
        }
      }
      return sendJson(res, 200, { ok: true, questions: cleanQs, message: 'Soal interaktif video berhasil disimpan.' });
    }

    // 6. SETTINGS
    if (route === 'settings') {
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
        if (body.cbtDurationMinutes !== undefined) patch.cbt_duration_minutes = Math.max(1, Math.min(180, Number(body.cbtDurationMinutes) || 20));
        if (body.chatForumLocked !== undefined) patch.chat_forum_locked = Boolean(body.chatForumLocked);
        const updated = await sbFetch('app_settings?id=eq.1', { method: 'PATCH', prefer: 'return=representation', body: patch });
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
    }

    // 7. MEETINGS
    if (route === 'meetings') {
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
        const inserted = await sbFetch('app_meetings', { method: 'POST', prefer: 'return=representation', body: rec });
        return sendJson(res, 201, { ok: true, meeting: Array.isArray(inserted) ? inserted[0] : rec, message: 'Pertemuan berhasil ditambahkan.' });
      }
    }

    const meetingMatch = route.match(/^meetings\/([^/]+)$/);
    if (meetingMatch) {
      const admin = requireAdmin(req, res);
      if (!admin) return;
      const id = decodeURIComponent(meetingMatch[1]);
      if (method === 'PUT') {
        const body = await parseJsonBody(req);
        const patch = {};
        if (body.order !== undefined) patch.order = Number(body.order);
        if (body.title !== undefined) patch.title = String(body.title).trim();
        if (body.summary !== undefined) patch.summary = String(body.summary).trim();
        if (body.objectives !== undefined) patch.objectives = String(body.objectives).trim();
        if (body.content !== undefined) patch.content = String(body.content).trim();
        if (body.attachments !== undefined) patch.attachments = Array.isArray(body.attachments) ? body.attachments : [];
        const updated = await sbFetch(`app_meetings?id=eq.${encodeURIComponent(id)}`, { method: 'PATCH', prefer: 'return=representation', body: patch });
        if (!Array.isArray(updated) || updated.length === 0) return sendJson(res, 404, { ok: false, error: 'Pertemuan tidak ditemukan.' });
        return sendJson(res, 200, { ok: true, meeting: updated[0], message: 'Pertemuan diperbarui.' });
      }
      if (method === 'DELETE') {
        await sbFetch(`app_meetings?id=eq.${encodeURIComponent(id)}`, { method: 'DELETE' });
        return sendJson(res, 200, { ok: true, message: 'Pertemuan dihapus.' });
      }
    }

    // 8. QUESTIONS
    if (route === 'questions') {
      if (method === 'GET') {
        const sess = requireAuth(req, res);
        if (!sess) return;
        const cat = String(req.query?.category || '').trim().toLowerCase();
        const filter = (cat === 'latihan' || cat === 'cbt') ? `&category=eq.${encodeURIComponent(cat)}` : '';
        const rows = await sbFetch(`app_questions?order=created_at.asc${filter}`);
        const list = (Array.isArray(rows) ? rows : []).map((q) => mapQuestionRow(q, sess.role !== 'admin' && q.category === 'cbt'));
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
        let options = [], correctIndex = 0;
        if (type === 'mc') {
          options = (Array.isArray(body.options) ? body.options : []).map((o) => String(o).trim()).filter(Boolean);
          if (options.length < 2) return sendJson(res, 400, { ok: false, error: 'Soal pilihan ganda minimal memiliki 2 opsi.' });
          correctIndex = Number(body.correctIndex || 0);
          if (correctIndex < 0 || correctIndex >= options.length) correctIndex = 0;
        }
        const rec = {
          id: 'q_' + crypto.randomBytes(5).toString('hex'),
          category, type, prompt, options,
          correct_index: correctIndex,
          explanation: String(body.explanation || '').trim(),
          points: Math.max(1, Number(body.points || 20))
        };
        const inserted = await sbFetch('app_questions', { method: 'POST', prefer: 'return=representation', body: rec });
        const row = Array.isArray(inserted) ? inserted[0] : rec;
        return sendJson(res, 201, { ok: true, question: mapQuestionRow(row, false), message: 'Soal berhasil ditambahkan.' });
      }
    }

    if (route === 'questions/bulk' && method === 'POST') {
      const admin = requireAdmin(req, res);
      if (!admin) return;
      const body = await parseJsonBody(req);
      const items = Array.isArray(body.questions) ? body.questions : [];
      const recs = [];
      for (const it of items) {
        const prompt = String(it.prompt || '').trim();
        if (!prompt) continue;
        const category = it.category === 'cbt' ? 'cbt' : 'latihan';
        const type = it.type === 'essay' ? 'essay' : 'mc';
        let options = [], correctIndex = 0;
        if (type === 'mc') {
          options = (Array.isArray(it.options) ? it.options : []).map((o) => String(o).trim()).filter(Boolean);
          if (options.length < 2) continue;
          correctIndex = Number(it.correctIndex || 0);
          if (correctIndex < 0 || correctIndex >= options.length) correctIndex = 0;
        }
        recs.push({
          id: 'q_' + crypto.randomBytes(5).toString('hex'),
          category, type, prompt, options,
          correct_index: correctIndex,
          explanation: String(it.explanation || '').trim(),
          points: Math.max(1, Number(it.points || 20))
        });
      }
      if (recs.length === 0) return sendJson(res, 400, { ok: false, error: 'Tidak ada soal valid yang dapat diimpor.' });
      await sbFetch('app_questions', { method: 'POST', body: recs });
      return sendJson(res, 201, { ok: true, added: recs.length, message: `${recs.length} soal berhasil diimpor.` });
    }

    const qMatch = route.match(/^questions\/([^/]+)$/);
    if (qMatch) {
      const admin = requireAdmin(req, res);
      if (!admin) return;
      const id = decodeURIComponent(qMatch[1]);
      if (method === 'PUT') {
        const body = await parseJsonBody(req);
        const patch = {};
        if (body.category === 'latihan' || body.category === 'cbt') patch.category = body.category;
        if (body.type === 'mc' || body.type === 'essay') patch.type = body.type;
        if (body.prompt !== undefined) patch.prompt = String(body.prompt).trim();
        if (body.points !== undefined) patch.points = Math.max(1, Number(body.points || 20));
        if (body.explanation !== undefined) patch.explanation = String(body.explanation).trim();
        if (patch.type === 'essay') {
          patch.options = []; patch.correct_index = 0;
        } else {
          if (body.options !== undefined) {
            const opts = (Array.isArray(body.options) ? body.options : []).map((o) => String(o).trim()).filter(Boolean);
            if (opts.length < 2) return sendJson(res, 400, { ok: false, error: 'Soal pilihan ganda minimal memiliki 2 opsi.' });
            patch.options = opts;
          }
          if (body.correctIndex !== undefined) patch.correct_index = Math.max(0, Number(body.correctIndex || 0));
        }
        const updated = await sbFetch(`app_questions?id=eq.${encodeURIComponent(id)}`, { method: 'PATCH', prefer: 'return=representation', body: patch });
        if (!Array.isArray(updated) || updated.length === 0) return sendJson(res, 404, { ok: false, error: 'Soal tidak ditemukan.' });
        return sendJson(res, 200, { ok: true, question: mapQuestionRow(updated[0], false), message: 'Soal diperbarui.' });
      }
      if (method === 'DELETE') {
        await sbFetch(`app_questions?id=eq.${encodeURIComponent(id)}`, { method: 'DELETE' });
        return sendJson(res, 200, { ok: true, message: 'Soal dihapus.' });
      }
    }

    // 9. ATTEMPTS
    if (route === 'attempts') {
      const sess = requireAuth(req, res);
      if (!sess) return;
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
          if (!cbtOpen) return sendJson(res, 403, { ok: false, error: 'Ujian CBT sedang ditutup oleh Guru BK.' });
          const existing = await sbFetch(`app_attempts?category=eq.cbt&username=eq.${encodeURIComponent(sess.username)}&limit=1`);
          if (Array.isArray(existing) && existing.length > 0) {
            return sendJson(res, 409, { ok: false, error: 'Anda sudah mengerjakan Ujian CBT. Ujian hanya dapat dikerjakan 1 kali.' });
          }
        }
        const answers = body.answers && typeof body.answers === 'object' ? body.answers : {};
        const durationSeconds = Math.max(0, Number(body.durationSeconds || 0));
        const qs = await sbFetch(`app_questions?category=eq.${encodeURIComponent(cat)}`);
        let mcTotal = 0, mcCorrect = 0, mcPointsEarned = 0, mcPointsMax = 0, essayCount = 0, essayPointsMax = 0, totalPointsMax = 0;
        const review = [];
        for (const q of (Array.isArray(qs) ? qs : [])) {
          const pts = Number(q.points || 20);
          totalPointsMax += pts;
          const userAns = answers[q.id];
          if (q.type === 'mc') {
            mcTotal++; mcPointsMax += pts;
            const isCorrect = userAns !== undefined && userAns !== '' && Number(userAns) === Number(q.correct_index);
            if (isCorrect) { mcCorrect++; mcPointsEarned += pts; }
            if (cat === 'latihan') review.push({ id: q.id, type: 'mc', isCorrect, correctIndex: Number(q.correct_index || 0), explanation: q.explanation || '' });
          } else {
            essayCount++; essayPointsMax += pts;
          }
        }
        const status = (essayCount > 0 && cat === 'cbt') ? 'pending_essay' : 'graded';
        const score = mcPointsMax > 0 ? Math.round((mcPointsEarned / mcPointsMax) * 100) : 0;
        const rec = {
          id: 'att_' + crypto.randomBytes(6).toString('hex'),
          username: sess.username, display_name: sess.displayName || sess.username, student_class: sess.studentClass || '',
          category: cat, answers, mc_correct: mcCorrect, mc_total: mcTotal, mc_points_earned: mcPointsEarned, mc_points_max: mcPointsMax,
          essay_count: essayCount, essay_points_max: essayPointsMax, total_points_max: totalPointsMax,
          essay_scores: {}, essay_feedback: {}, score, status, duration_seconds: durationSeconds
        };
        const inserted = await sbFetch('app_attempts', { method: 'POST', prefer: 'return=representation', body: rec });
        const saved = Array.isArray(inserted) && inserted[0] ? mapAttemptRow(inserted[0]) : mapAttemptRow(rec);
        return sendJson(res, 201, {
          ok: true, attempt: saved, review,
          message: status === 'pending_essay' ? 'Ujian CBT tersimpan! Menunggu koreksi soal esai oleh Guru BK.' : 'Jawaban berhasil disimpan.'
        });
      }
    }

    const gradeMatch = route.match(/^attempts\/([^/]+)\/grade$/);
    if (gradeMatch && method === 'PUT') {
      const admin = requireAdmin(req, res);
      if (!admin) return;
      const id = decodeURIComponent(gradeMatch[1]);
      const body = await parseJsonBody(req);
      const essayScores = body.essayScores && typeof body.essayScores === 'object' ? body.essayScores : {};
      const essayFeedback = body.essayFeedback && typeof body.essayFeedback === 'object' ? body.essayFeedback : {};
      const rows = await sbFetch(`app_attempts?id=eq.${encodeURIComponent(id)}&limit=1`);
      const target = Array.isArray(rows) ? rows[0] : null;
      if (!target) return sendJson(res, 404, { ok: false, error: 'Data attempt tidak ditemukan.' });
      const cbtQs = await sbFetch('app_questions?category=eq.cbt&type=eq.essay');
      let earned = Number(target.mc_points_earned || 0), maxPts = Number(target.mc_points_max || 0);
      for (const q of (Array.isArray(cbtQs) ? cbtQs : [])) {
        const qMax = Number(q.points || 20); maxPts += qMax;
        earned += Math.max(0, Math.min(qMax, Number(essayScores[q.id] || 0)));
      }
      const score = maxPts > 0 ? Math.round((earned / maxPts) * 100) : 0;
      const updated = await sbFetch(`app_attempts?id=eq.${encodeURIComponent(id)}`, {
        method: 'PATCH', prefer: 'return=representation',
        body: { essay_scores: essayScores, essay_feedback: essayFeedback, score, status: 'graded', graded_at: new Date().toISOString() }
      });
      return sendJson(res, 200, { ok: true, attempt: Array.isArray(updated) ? updated[0] : target, message: 'Nilai esai & skor akhir CBT diperbarui.' });
    }

    const attDelMatch = route.match(/^attempts\/([^/]+)$/);
    if (attDelMatch && method === 'DELETE') {
      const admin = requireAdmin(req, res);
      if (!admin) return;
      const id = decodeURIComponent(attDelMatch[1]);
      await sbFetch(`app_attempts?id=eq.${encodeURIComponent(id)}`, { method: 'DELETE' });
      return sendJson(res, 200, { ok: true, message: 'Attempt berhasil dihapus / direset.' });
    }

    // 10. PROGRESS
    if (route === 'progress') {
      const sess = requireAuth(req, res);
      if (!sess) return;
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
        await sbFetch('app_progress?on_conflict=username', { method: 'POST', prefer: 'resolution=merge-duplicates', body: upsertRow });
        return sendJson(res, 200, {
          ok: true,
          progress: {
            completedMeetings: upsertRow.completed_meetings, passedCheckpoints: upsertRow.passed_checkpoints,
            completedLevels: upsertRow.completed_levels, xp: upsertRow.xp
          }
        });
      }
    }

    // 11. CHAT
    if (route === 'chat') {
      const sess = requireAuth(req, res);
      if (!sess) return;
      if (method === 'GET') {
        const channel = req.query?.channel === 'private' ? 'private' : 'forum';
        const peer = String(req.query?.peer || '').trim();
        const [sRows, mRows] = await Promise.all([
          sbFetch('app_settings?id=eq.1&limit=1'),
          sbFetch(`app_chat?channel=eq.${encodeURIComponent(channel)}&order=created_at.asc`)
        ]);
        const forumLocked = Array.isArray(sRows) && sRows[0] ? Boolean(sRows[0].chat_forum_locked) : false;
        const allMsgs = (Array.isArray(mRows) ? mRows : []).map(mapMsgRow);
        let out = [];
        if (channel === 'forum') out = allMsgs.filter((m) => !m.hidden || sess.role === 'admin');
        else if (sess.role === 'admin') out = peer ? allMsgs.filter((m) => m.peerUsername === peer) : allMsgs;
        else out = allMsgs.filter((m) => m.peerUsername === sess.username && !m.hidden);
        let threads = [];
        if (sess.role === 'admin') {
          const users = await sbFetch('app_users?role=eq.user&order=display_name.asc');
          const privMsgs = channel === 'private' ? allMsgs : (await sbFetch('app_chat?channel=eq.private&order=created_at.asc')).map(mapMsgRow);
          threads = (Array.isArray(users) ? users : []).map((u) => {
            const uMsgs = privMsgs.filter((m) => m.peerUsername === u.username);
            const last = uMsgs.length ? uMsgs[uMsgs.length - 1] : null;
            return {
              username: u.username, displayName: u.display_name, studentClass: u.student_class || '',
              messageCount: uMsgs.length, lastText: last ? last.text : '', lastAt: last ? last.createdAt : ''
            };
          });
        }
        return sendJson(res, 200, { ok: true, forumLocked, messages: out, threads });
      }
      if (method === 'POST') {
        const body = await parseJsonBody(req);
        const channel = body.channel === 'private' ? 'private' : 'forum';
        const text = String(body.text || '').trim().slice(0, 1000);
        if (!text) return sendJson(res, 400, { ok: false, error: 'Pesan tidak boleh kosong.' });
        const sRows = await sbFetch('app_settings?id=eq.1&limit=1');
        const forumLocked = Array.isArray(sRows) && sRows[0] ? Boolean(sRows[0].chat_forum_locked) : false;
        if (channel === 'forum' && forumLocked && sess.role !== 'admin') {
          return sendJson(res, 403, { ok: false, error: 'Forum kelas sedang dikunci sementara oleh Guru BK.' });
        }
        let peerUsername = '';
        if (channel === 'private') {
          if (sess.role === 'admin') {
            peerUsername = String(body.peerUsername || '').trim();
            if (!peerUsername) return sendJson(res, 400, { ok: false, error: 'Pilih murid tujuan terlebih dahulu.' });
          } else peerUsername = sess.username;
        }
        const rec = {
          id: 'msg_' + crypto.randomBytes(6).toString('hex'),
          channel, peer_username: peerUsername, sender_username: sess.username,
          sender_name: sess.displayName || sess.username, sender_role: sess.role,
          text, is_announcement: Boolean(sess.role === 'admin' && channel === 'forum' && body.isAnnouncement), hidden: false
        };
        const inserted = await sbFetch('app_chat', { method: 'POST', prefer: 'return=representation', body: rec });
        return sendJson(res, 201, { ok: true, message: Array.isArray(inserted) && inserted[0] ? mapMsgRow(inserted[0]) : mapMsgRow(rec) });
      }
    }

    const chatModMatch = route.match(/^chat\/([^/]+)\/moderate$/);
    if (chatModMatch && method === 'PUT') {
      const admin = requireAdmin(req, res);
      if (!admin) return;
      const id = decodeURIComponent(chatModMatch[1]);
      const body = await parseJsonBody(req);
      const patch = {};
      if (body.hidden !== undefined) patch.hidden = Boolean(body.hidden);
      if (body.isAnnouncement !== undefined) patch.is_announcement = Boolean(body.isAnnouncement);
      const updated = await sbFetch(`app_chat?id=eq.${encodeURIComponent(id)}`, { method: 'PATCH', prefer: 'return=representation', body: patch });
      if (!Array.isArray(updated) || updated.length === 0) return sendJson(res, 404, { ok: false, error: 'Pesan tidak ditemukan.' });
      return sendJson(res, 200, { ok: true, message: updated[0] });
    }

    const chatDelMatch = route.match(/^chat\/([^/]+)$/);
    if (chatDelMatch && method === 'DELETE') {
      const admin = requireAdmin(req, res);
      if (!admin) return;
      const id = decodeURIComponent(chatDelMatch[1]);
      await sbFetch(`app_chat?id=eq.${encodeURIComponent(id)}`, { method: 'DELETE' });
      return sendJson(res, 200, { ok: true, message: 'Pesan berhasil dihapus.' });
    }

    // 12. ADMIN: students & users
    if (route === 'admin/students' && method === 'GET') {
      const admin = requireAdmin(req, res);
      if (!admin) return;
      const [users, progRows, attRows, meetRows, vidRows] = await Promise.all([
        sbFetch('app_users?role=eq.user&order=display_name.asc'),
        sbFetch('app_progress'),
        sbFetch('app_attempts?order=submitted_at.desc'),
        sbFetch('app_meetings?select=id'),
        sbFetch('app_videos?select=questions').catch(() => [])
      ]);
      const progMap = {};
      for (const p of (Array.isArray(progRows) ? progRows : [])) progMap[p.username] = p;
      const totalMeetings = Array.isArray(meetRows) ? meetRows.length : 0;
      const totalCheckpoints = (Array.isArray(vidRows) && vidRows.length > 0)
        ? vidRows.reduce((sum, v) => sum + (Array.isArray(v.questions) ? v.questions.length : 0), 0)
        : DEFAULT_COURSE_VIDEO.questions.length;
      const students = (Array.isArray(users) ? users : []).map((u) => {
        const prog = progMap[u.username] || {};
        const cpMap = prog.passed_checkpoints && typeof prog.passed_checkpoints === 'object' ? prog.passed_checkpoints : {};
        let passedCheckpointsCount = 0;
        for (const k of Object.keys(cpMap)) if (Array.isArray(cpMap[k])) passedCheckpointsCount += cpMap[k].length;
        const uAtts = (Array.isArray(attRows) ? attRows : []).filter((a) => a.username === u.username);
        const latihanAtts = uAtts.filter((a) => a.category === 'latihan');
        const cbtRaw = uAtts.find((a) => a.category === 'cbt') || null;
        const bestLatihanScore = latihanAtts.length ? Math.max(...latihanAtts.map((a) => Number(a.score || 0))) : null;
        return {
          username: u.username, displayName: u.display_name, studentClass: u.student_class || '',
          completedMeetings: Array.isArray(prog.completed_meetings) ? prog.completed_meetings : [], totalMeetings,
          completedLevels: Array.isArray(prog.completed_levels) ? prog.completed_levels : [],
          passedCheckpointsCount, totalCheckpoints, xp: Number(prog.xp || 0),
          latihanCount: latihanAtts.length, bestLatihanScore,
          cbtAttempt: cbtRaw ? {
            id: cbtRaw.id, score: Number(cbtRaw.score || 0), status: cbtRaw.status || 'graded',
            mcCorrect: Number(cbtRaw.mc_correct || 0), mcTotal: Number(cbtRaw.mc_total || 0),
            answers: cbtRaw.answers || {}, essayScores: cbtRaw.essay_scores || {}, essayFeedback: cbtRaw.essay_feedback || {}
          } : null
        };
      });
      return sendJson(res, 200, { ok: true, students });
    }

    if (route === 'admin/users' && method === 'POST') {
      const admin = requireAdmin(req, res);
      if (!admin) return;
      const body = await parseJsonBody(req);
      const username = String(body.username || '').trim();
      const password = String(body.password || '');
      const displayName = String(body.displayName || '').trim();
      const studentClass = String(body.studentClass || '').trim();
      if (!username || !password || !displayName || !studentClass) {
        return sendJson(res, 400, { ok: false, error: 'Nama lengkap, kelas, username, dan password wajib diisi.' });
      }
      if (password.length < 4) return sendJson(res, 400, { ok: false, error: 'Password minimal 4 karakter.' });
      const existing = await sbFetch(`app_users?username=eq.${encodeURIComponent(username)}&limit=1`);
      if (Array.isArray(existing) && existing.length > 0) return sendJson(res, 409, { ok: false, error: 'Username sudah terdaftar.' });
      await sbFetch('app_users', {
        method: 'POST',
        body: { username, password_hash: newPasswordHash(password), role: 'user', display_name: displayName, student_class: studentClass }
      });
      return sendJson(res, 201, { ok: true, user: { username, displayName, studentClass, role: 'user' }, message: 'Akun murid berhasil ditambahkan.' });
    }

    const resetVidMatch = route.match(/^admin\/users\/([^/]+)\/reset-video$/);
    if (resetVidMatch && method === 'POST') {
      const admin = requireAdmin(req, res);
      if (!admin) return;
      const username = decodeURIComponent(resetVidMatch[1]);
      await sbFetch('app_progress?on_conflict=username', {
        method: 'POST',
        prefer: 'resolution=merge-duplicates',
        body: {
          username,
          passed_checkpoints: {},
          updated_at: new Date().toISOString()
        }
      });
      return sendJson(res, 200, { ok: true, message: `Progres soal video milik ${username} berhasil direset.` });
    }

    const userDelMatch = route.match(/^admin\/users\/([^/]+)$/);
    if (userDelMatch && method === 'DELETE') {
      const admin = requireAdmin(req, res);
      if (!admin) return;
      const username = decodeURIComponent(userDelMatch[1]);
      await sbFetch(`app_users?username=eq.${encodeURIComponent(username)}&role=eq.user`, { method: 'DELETE' });
      return sendJson(res, 200, { ok: true, message: 'Akun murid berhasil dihapus.' });
    }

    return sendJson(res, 404, { ok: false, error: `Endpoint tidak ditemukan: ${method} /api/${route}` });
  } catch (err) {
    return sendJson(res, err.status || 500, { ok: false, error: err.message || 'Kesalahan server.' });
  }
};
