'use strict';

const { sendJson } = require('./_utils');

module.exports = async (req, res) => {
  return sendJson(res, 403, {
    ok: false,
    error: 'Pendaftaran akun baru dikelola oleh Guru BK. Silakan gunakan akun yang telah diberikan.'
  });
};
