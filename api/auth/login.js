'use strict';

const {
  getSigningSecret,
  sendJson,
  parseJsonBody,
  safeEqual,
  signSessionToken
} = require('./_utils');

module.exports = async (req, res) => {
  if (String(req.method || '').toUpperCase() !== 'POST') {
    return sendJson(res, 405, { ok: false, error: 'Metode HTTP tidak diizinkan.' });
  }

  const secret = getSigningSecret();
  if (!secret) {
    return sendJson(res, 500, { ok: false, error: 'Konfigurasi autentikasi server belum lengkap.' });
  }

  let body;
  try {
    body = await parseJsonBody(req);
  } catch (_) {
    return sendJson(res, 400, { ok: false, error: 'Format data login tidak valid.' });
  }

  const username = String(body.username || '').trim();
  const password = String(body.password || '');
  if (!username || !password) {
    return sendJson(res, 400, { ok: false, error: 'Username dan password wajib diisi.' });
  }

  const teacherUser = (process.env.TEACHER_USERNAME || '').trim();
  const teacherPass = process.env.TEACHER_PASSWORD || '';
  const teacherName = (process.env.TEACHER_DISPLAY_NAME || 'Ibu / Bapak Guru BK').trim();

  const studentUser = (process.env.STUDENT_USERNAME || '').trim();
  const studentPass = process.env.STUDENT_PASSWORD || '';
  const studentName = (process.env.STUDENT_DISPLAY_NAME || 'Siswa').trim();
  const studentClass = (process.env.STUDENT_CLASS || 'X-1').trim();

  let matched = null;
  if (teacherUser && teacherPass && safeEqual(username, teacherUser) && safeEqual(password, teacherPass)) {
    matched = {
      role: 'admin',
      username: teacherUser,
      displayName: teacherName,
      studentClass: ''
    };
  } else if (studentUser && studentPass && safeEqual(username, studentUser) && safeEqual(password, studentPass)) {
    matched = {
      role: 'user',
      username: studentUser,
      displayName: studentName,
      studentClass
    };
  }

  if (!matched) {
    return sendJson(res, 401, { ok: false, error: 'Username atau password tidak sesuai.' });
  }

  const token = signSessionToken(matched, secret);
  res.setHeader(
    'Set-Cookie',
    `admin_session=${encodeURIComponent(token)}; HttpOnly; Path=/; SameSite=Lax; Secure; Max-Age=43200`
  );

  return sendJson(res, 200, {
    ok: true,
    ...matched,
    token
  });
};
