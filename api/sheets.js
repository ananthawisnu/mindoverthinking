'use strict';

const MAX_STR_LEN = 120;

function trimStr(val, maxLen = MAX_STR_LEN) {
  if (val === undefined || val === null) return '';
  return String(val).trim().slice(0, maxLen);
}

function sendJson(res, status, payload) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(payload));
}

async function parseRequestBody(req) {
  if (req.body !== undefined && req.body !== null) {
    if (typeof req.body === 'string') {
      return req.body.trim() ? JSON.parse(req.body) : {};
    }
    if (typeof req.body === 'object') {
      return req.body;
    }
  }
  const chunks = [];
  for await (const chunk of req) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  }
  const raw = Buffer.concat(chunks).toString('utf8').trim();
  return raw ? JSON.parse(raw) : {};
}

function sanitizePostPayload(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ok: false, message: 'Payload JSON tidak valid.' };
  }

  const studentName = trimStr(raw.studentName || raw.namaSiswa || raw['Nama Siswa'] || raw.nama_siswa || raw.nama || raw.name);
  const studentClass = trimStr(raw.studentClass || raw.kelas || raw['Kelas'] || raw.className || raw.class);
  const scoreRaw = raw.score ?? raw.skor ?? raw['Skor'] ?? raw.nilai;
  const scoreNum = Number(scoreRaw);

  if (!studentName || !studentClass) {
    return { ok: false, message: 'Nama siswa dan kelas wajib diisi.' };
  }
  if (scoreRaw === undefined || scoreRaw === null || scoreRaw === '' || !Number.isFinite(scoreNum) || scoreNum < 0 || scoreNum > 100) {
    return { ok: false, message: 'Skor tidak valid (harus angka 0-100).' };
  }

  const cleaned = {};
  for (const [k, v] of Object.entries(raw)) {
    if (k === 'token') continue;
    if (typeof v === 'string') {
      cleaned[k] = v.trim().slice(0, MAX_STR_LEN);
    } else if (typeof v === 'number' || typeof v === 'boolean') {
      cleaned[k] = v;
    }
  }
  cleaned.studentName = studentName;
  cleaned.studentClass = studentClass;
  cleaned.score = scoreNum;

  return { ok: true, payload: cleaned };
}

module.exports = async (req, res) => {
  const appsScriptUrl = (process.env.APPS_SCRIPT_URL || '').trim();
  const appsScriptToken = (process.env.APPS_SCRIPT_TOKEN || '').trim();
  const teacherReadKey = (process.env.TEACHER_READ_KEY || '').trim();

  if (!appsScriptUrl || !appsScriptToken) {
    return sendJson(res, 500, { ok: false, message: 'Konfigurasi server belum lengkap.' });
  }

  const method = String(req.method || 'GET').toUpperCase();

  if (method === 'POST') {
    let rawBody;
    try {
      rawBody = await parseRequestBody(req);
    } catch (_) {
      return sendJson(res, 400, { ok: false, message: 'Format JSON pada body tidak valid.' });
    }

    const check = sanitizePostPayload(rawBody);
    if (!check.ok) {
      return sendJson(res, 400, { ok: false, message: check.message });
    }

    try {
      const upstream = await fetch(appsScriptUrl, {
        method: 'POST',
        redirect: 'follow',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...check.payload,
          token: appsScriptToken
        })
      });

      const rawText = await upstream.text();
      let parsed;
      try {
        parsed = JSON.parse(rawText);
      } catch (_) {
        return sendJson(res, 502, { ok: false, message: 'Layanan rekap mengembalikan respons tidak valid.' });
      }

      if (!upstream.ok || parsed.ok === false) {
        return sendJson(res, upstream.ok ? 400 : 502, {
          ok: false,
          message: trimStr(parsed.error || parsed.message || 'Gagal menyimpan data ke Google Sheets.')
        });
      }

      return sendJson(res, 200, parsed);
    } catch (_) {
      return sendJson(res, 502, { ok: false, message: 'Gagal terhubung ke layanan Google Sheets.' });
    }
  }

  if (method === 'GET') {
    if (teacherReadKey) {
      const providedKey = String(req.headers['x-teacher-key'] || '').trim();
      if (!providedKey || providedKey !== teacherReadKey) {
        return sendJson(res, 401, { ok: false, message: 'Kode akses guru tidak valid atau belum diisi.' });
      }
    }

    try {
      const sep = appsScriptUrl.includes('?') ? '&' : '?';
      const targetUrl = `${appsScriptUrl}${sep}token=${encodeURIComponent(appsScriptToken)}`;
      const upstream = await fetch(targetUrl, {
        method: 'GET',
        redirect: 'follow'
      });

      const rawText = await upstream.text();
      let parsed;
      try {
        parsed = JSON.parse(rawText);
      } catch (_) {
        return sendJson(res, 502, { ok: false, message: 'Layanan rekap mengembalikan respons tidak valid.' });
      }

      if (!upstream.ok || parsed.ok === false) {
        return sendJson(res, upstream.ok ? 400 : 502, {
          ok: false,
          message: trimStr(parsed.error || parsed.message || 'Gagal mengambil rekap dari Google Sheets.')
        });
      }

      return sendJson(res, 200, parsed);
    } catch (_) {
      return sendJson(res, 502, { ok: false, message: 'Gagal terhubung ke layanan Google Sheets.' });
    }
  }

  return sendJson(res, 405, { ok: false, message: 'Metode HTTP tidak diizinkan.' });
};
