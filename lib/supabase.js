'use strict';

function getSupabaseConfig() {
  const url = (process.env.SUPABASE_URL || '').trim().replace(/\/+$/, '');
  const key = (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
  return { url, key };
}

function detectSupabaseKeyKind(key) {
  if (!key) return 'missing';
  if (key.startsWith('sb_publishable_')) return 'publishable';
  if (key.startsWith('sb_secret_')) return 'secret';
  const parts = key.split('.');
  if (parts.length === 3) {
    try {
      const payload = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8'));
      return payload.role || 'jwt';
    } catch (_) {}
  }
  return 'unknown';
}

function isSupabaseConfigured() {
  const { url, key } = getSupabaseConfig();
  return Boolean(url && key);
}

async function sbFetch(path, { method = 'GET', body = null, prefer = '' } = {}) {
  const { url, key } = getSupabaseConfig();
  if (!url || !key) {
    const err = new Error('Konfigurasi Supabase (SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY) belum disetel.');
    err.status = 500;
    throw err;
  }

  const keyKind = detectSupabaseKeyKind(key);
  if (keyKind === 'publishable' || keyKind === 'anon') {
    const err = new Error(`Vercel masih memakai key "${keyKind}" di SUPABASE_SERVICE_ROLE_KEY. Ganti dengan secret / service_role key lalu Redeploy.`);
    err.status = 500;
    throw err;
  }

  const headers = {
    apikey: key,
    'Content-Type': 'application/json'
  };
  // Legacy JWT keys (eyJ...) require Authorization: Bearer, while new sb_secret_ keys use apikey header only
  if (!key.startsWith('sb_secret_')) {
    headers['Authorization'] = `Bearer ${key}`;
  }
  if (prefer) headers['Prefer'] = prefer;

  const opts = { method, headers };
  if (body !== null) opts.body = JSON.stringify(body);

  const resp = await fetch(`${url}/rest/v1/${path}`, opts);
  const text = await resp.text();
  let data = null;
  if (text) {
    try {
      data = JSON.parse(text);
    } catch (_) {
      data = text;
    }
  }
  if (!resp.ok) {
    const msg = (data && (data.message || data.hint || data.error)) || `Supabase error (${resp.status})`;
    const err = new Error(msg);
    err.status = resp.status;
    err.data = data;
    throw err;
  }
  return data;
}

module.exports = {
  getSupabaseConfig,
  isSupabaseConfigured,
  sbFetch
};
