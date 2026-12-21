'use strict';

const crypto = require('crypto');
const { sbFetch } = require('./_supabase');
const { sendJson, parseJsonBody, requireAuth } = require('./auth/_utils');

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
  const sess = requireAuth(req, res);
  if (!sess) return;
  const method = String(req.method || 'GET').toUpperCase();

  try {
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
      if (channel === 'forum') {
        out = allMsgs.filter((m) => !m.hidden || sess.role === 'admin');
      } else if (sess.role === 'admin') {
        out = peer ? allMsgs.filter((m) => m.peerUsername === peer) : allMsgs;
      } else {
        out = allMsgs.filter((m) => m.peerUsername === sess.username && !m.hidden);
      }

      let threads = [];
      if (sess.role === 'admin') {
        const users = await sbFetch('app_users?role=eq.user&order=display_name.asc');
        const privMsgs = channel === 'private' ? allMsgs : (await sbFetch('app_chat?channel=eq.private&order=created_at.asc')).map(mapMsgRow);
        threads = (Array.isArray(users) ? users : []).map((u) => {
          const uMsgs = privMsgs.filter((m) => m.peerUsername === u.username);
          const last = uMsgs.length ? uMsgs[uMsgs.length - 1] : null;
          return {
            username: u.username,
            displayName: u.display_name,
            studentClass: u.student_class || '',
            messageCount: uMsgs.length,
            lastText: last ? last.text : '',
            lastAt: last ? last.createdAt : ''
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
        } else {
          peerUsername = sess.username;
        }
      }

      const rec = {
        id: 'msg_' + crypto.randomBytes(6).toString('hex'),
        channel,
        peer_username: peerUsername,
        sender_username: sess.username,
        sender_name: sess.displayName || sess.username,
        sender_role: sess.role,
        text,
        is_announcement: Boolean(sess.role === 'admin' && channel === 'forum' && body.isAnnouncement),
        hidden: false
      };

      const inserted = await sbFetch('app_chat', {
        method: 'POST',
        prefer: 'return=representation',
        body: rec
      });
      const saved = Array.isArray(inserted) && inserted[0] ? mapMsgRow(inserted[0]) : mapMsgRow(rec);
      return sendJson(res, 201, { ok: true, message: saved });
    }

    return sendJson(res, 405, { ok: false, error: 'Metode HTTP tidak diizinkan.' });
  } catch (err) {
    return sendJson(res, err.status || 500, { ok: false, error: err.message });
  }
};
