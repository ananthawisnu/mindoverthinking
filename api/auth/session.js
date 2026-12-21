'use strict';

const { getSigningSecret, sendJson, verifySessionToken, extractToken } = require('./_utils');

module.exports = async (req, res) => {
  const secret = getSigningSecret();
  const token = extractToken(req);
  const sess = verifySessionToken(token, secret);
  if (!sess) {
    return sendJson(res, 200, { ok: true, authenticated: false, role: 'guest' });
  }
  return sendJson(res, 200, {
    ok: true,
    authenticated: true,
    role: sess.role,
    username: sess.username,
    displayName: sess.displayName,
    studentClass: sess.studentClass || ''
  });
};
