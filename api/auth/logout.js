'use strict';

const { sendJson } = require('./_utils');

module.exports = async (req, res) => {
  res.setHeader('Set-Cookie', 'admin_session=; HttpOnly; Path=/; Max-Age=0; SameSite=Lax; Secure');
  return sendJson(res, 200, { ok: true });
};
